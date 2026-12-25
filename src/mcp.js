// Lamsa Studio MCP server (Model Context Protocol, "Streamable HTTP", JSON answers only).
// It lets Claude make pictures and videos with the customer's own Lamsa account: every tool call goes through the
// same site API as the website (same credits, same safety check, same limits), so nothing here can do more than the
// customer could do in the studio. This file has no Cloudflare code, so it can be tested alone (test/mcp.mjs).
//
// The worker gives `ctx` to handleMcp():
//   api(method, path, { json, form, soft }) -> { ok, status, data, pending }   calls the site API as the customer.
//                                      With `soft` (milliseconds) a slow call is left running in the background and
//                                      comes back as { pending: true } instead of making Claude wait for it.
//   link(key, minutes)                 -> https link to a stored file that works for a while (no sign-in needed)
//   videoLink(id, minutes)             -> https link to a finished video that works for a while
//   preview(path)                      -> { data (base64), mimeType } of a small picture (a site path such as
//                                      /files/p/outputs/<id>.png or /api/videos/<id>/poster), or null
//   fetchImage(url)                    -> File (a reference picture downloaded from an https link)

export const SERVER_INFO = { name: 'lamsa-studio', title: 'Lamsa Studio', version: '1.2.0' };
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const INSTRUCTIONS =
  'Lamsa Studio makes pictures and short videos. Every picture or video costs credits from the signed-in Lamsa account ' +
  '(1 credit = 1 picture). Call lamsa_account first to see the balance. For videos call lamsa_video_options to see the ' +
  'models, prices and which models are up, then lamsa_create_video; if a model is refused as unavailable, try another one instead of repeating it. Videos take a few minutes, so check them later with lamsa_list_videos. ' +
  'Links in the answers work for about one hour.';

const SIZES = ['square', 'tall', 'wide'];
const LINK_MINUTES = 60;
const MAX_REFS = 4;
// Making pictures can take a minute or more. After this long Claude is told "still working" and the work goes on in the
// background (the credits are charged and refunded by the site as usual), so the tool call does not time out.
const SOFT_MS = 40 * 1000;
const MAX_THUMBS = 4;

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const urlList = (description, max) => ({ type: 'array', items: { type: 'string' }, maxItems: max, description });

export const TOOLS = [
  {
    name: 'lamsa_account',
    description: 'Shows the connected Lamsa account: name, credits left (1 credit = 1 picture) and whether videos are available.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'Lamsa account', readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'lamsa_generate_image',
    description:
      'Makes 1 to 4 pictures from a description ("Create anything"). Costs 1 credit per picture and takes about a minute. ' +
      'Optionally add up to 4 reference pictures (https links) that the new picture should follow. ' +
      'Returns a preview of each picture and a download link. If it takes longer than about 40 seconds it says it is still being made: then do not start it again, check lamsa_list_images later.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: str('What the picture should show. Be specific about subject, style, light and colors. Any language.', { minLength: 3, maxLength: 1000 }),
        size: str('Shape of the picture: square (1:1), tall (2:3) or wide (3:2). Default square.', { enum: SIZES }),
        count: { type: 'integer', minimum: 1, maximum: 4, description: 'How many versions to make (each costs 1 credit). Default 1.' },
        reference_image_urls: urlList('Optional https links to reference pictures (JPG, PNG or WebP, up to 8 MB each).', MAX_REFS),
      },
      required: ['prompt'],
      additionalProperties: false,
    },
    annotations: { title: 'Make a picture', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  {
    name: 'lamsa_edit_image',
    description: 'Changes one of the account\'s own pictures with a short instruction (for example "make the sky pink"). Costs 1 credit. Use an id from lamsa_generate_image or lamsa_list_images.',
    inputSchema: {
      type: 'object',
      properties: {
        image_id: str('The id of the picture to change.'),
        instruction: str('What to change, in one or two sentences.', { minLength: 3, maxLength: 500 }),
      },
      required: ['image_id', 'instruction'],
      additionalProperties: false,
    },
    annotations: { title: 'Edit a picture', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  {
    name: 'lamsa_list_images',
    description: 'Lists the latest pictures in the account (newest first) with their ids and download links.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 30, description: 'How many to list. Default 10.' },
        favorites_only: { type: 'boolean', description: 'List only pictures marked as favorites.' },
      },
      additionalProperties: false,
    },
    annotations: { title: 'My pictures', readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'lamsa_get_image',
    description: 'Shows one of the account\'s pictures (a preview Claude can look at) and its download link.',
    inputSchema: {
      type: 'object',
      properties: { image_id: str('The id of the picture.') },
      required: ['image_id'],
      additionalProperties: false,
    },
    annotations: { title: 'Look at a picture', readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'lamsa_video_options',
    description: 'Shows every video model this account can use (Wan, Kling, Seedance, Veo, Vidu, PixVerse, Hailuo and more): quality levels, lengths, shapes, what it can start from, the credit price per second, and whether it was working or refused lately. Call this before lamsa_create_video.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'Video options and prices', readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'lamsa_create_video',
    description:
      'Starts a video. It takes a few minutes: this only starts it, then use lamsa_list_videos to see when it is ready. ' +
      'Costs credits (see lamsa_video_options: credits per second x seconds; refunded if it fails). ' +
      'mode "text" = from a description only; "refs" = from a description plus 1 to 4 reference pictures that stay in the video; ' +
      '"frames" = starts from a first picture and can end on a last picture. Pictures are https links (image_urls) or ids of the ' +
      'account\'s own pictures (image_ids).',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: str('What happens in the video: subject, action, camera, mood. Required for text and refs; optional for frames.', { maxLength: 1500 }),
        mode: str('How the video starts. Default: "text", or "refs" if pictures are given.', { enum: ['text', 'refs', 'frames'] }),
        model: str('Video model id from lamsa_video_options (default: the site default).'),
        level: str('Quality level from lamsa_video_options, usually "standard" or "premium". Default standard.'),
        seconds: { type: 'integer', minimum: 2, maximum: 30, description: 'Length in seconds (the allowed range depends on the model; usually 5 to 15).' },
        aspect: str('Shape for text and refs videos: 9:16 (phone), 1:1, 16:9 or 3:4. Default 9:16. Frames videos take the shape of the first picture.', { enum: ['9:16', '1:1', '16:9', '3:4'] }),
        sound: { type: 'boolean', description: 'Generate sound, for models that allow turning it off. Default true.' },
        image_urls: urlList('https links to pictures: for refs up to 4; for frames the first is the first frame and the second the last frame.', MAX_REFS),
        image_ids: { type: 'array', items: { type: 'string' }, maxItems: MAX_REFS, description: 'Ids of the account\'s own pictures, used like image_urls (after them).' },
        camera: str('Optional camera move id from lamsa_video_options (for example orbit or push).'),
        speed: str('Optional speed id from lamsa_video_options.'),
        look: str('Optional look id from lamsa_video_options.'),
        light: str('Optional lighting id from lamsa_video_options.'),
        music: str('Optional music mood id from lamsa_video_options (only when sound is on).'),
        avoid: str('Optional things to keep out of the video.', { maxLength: 200 }),
      },
      additionalProperties: false,
    },
    annotations: { title: 'Make a video', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  {
    name: 'lamsa_set_favorite',
    description: 'Marks a picture or video as a favorite (the heart in the studio), or removes the mark. Use an id from the lists.',
    inputSchema: {
      type: 'object',
      properties: {
        id: str('The id of the picture or video.'),
        favorite: { type: 'boolean', description: 'true to mark as favorite (default), false to remove the mark.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { title: 'Favorite', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'lamsa_delete',
    description: 'Permanently deletes one picture or video from the account. It cannot be undone and credits are not refunded. Only use it when the person clearly asked to delete this item. A video that is still being made cannot be deleted.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: str('"image" or "video".', { enum: ['image', 'video'] }),
        id: str('The id of the picture or video.'),
      },
      required: ['kind', 'id'],
      additionalProperties: false,
    },
    annotations: { title: 'Delete forever', readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'lamsa_list_videos',
    description: 'Lists the latest videos with their status (starting, running, saving, done, failed) and, when done, a download link and a small preview picture. Pass video_id to check one video.',
    inputSchema: {
      type: 'object',
      properties: {
        video_id: str('Check only this video.'),
        limit: { type: 'integer', minimum: 1, maximum: 30, description: 'How many to list. Default 10.' },
        favorites_only: { type: 'boolean', description: 'List only videos marked as favorites.' },
      },
      additionalProperties: false,
    },
    annotations: { title: 'My videos', readOnlyHint: true, openWorldHint: false },
  },
];

// ---------- helpers ----------

const text = (t) => ({ type: 'text', text: t });
const fail = (message) => ({ content: [text(message)], isError: true });
const ok = (blocks) => ({ content: blocks });
const keyOf = (item) => String(item.output_url || '').replace(/^\/files\//, '');
const asText = (obj) => text(JSON.stringify(obj, null, 2));
// The site answers with { error: "..." } (or { error, credits } when a price changed).
const pendingNote = (what) => ok([text(
  `${what} is still being made. It was started and the credits are taken (the site gives them back if it fails). ` +
  'Do not start it again: check lamsa_list_images in a minute or two and it will be the newest picture.'
)]);
const problem = (res, what) => fail(`${what} failed (${res.status}): ${(res.data && res.data.error) || 'no answer from the site'}`);

async function pictureBlocks(ctx, items, withImages) {
  const out = [];
  const summary = [];
  for (const item of items) {
    const key = keyOf(item);
    summary.push({ id: item.id, size: item.size, link: key ? await ctx.link(key, LINK_MINUTES) : null });
    if (withImages && key) {
      const p = await ctx.preview('/files/p/' + key).catch(() => null);
      if (p) out.push({ type: 'image', data: p.data, mimeType: p.mimeType });
    }
  }
  return { images: out, summary };
}

// ---------- tools ----------

async function account(ctx) {
  const res = await ctx.api('GET', '/api/me');
  if (!res.ok) return problem(res, 'Reading the account');
  const d = res.data;
  return ok([asText({
    name: d.name, email: d.email, credits: d.credits,
    videos: d.video === 'yes' ? 'available' : d.video === 'buy' ? 'available after buying a credit pack' : 'not available on this account',
  })]);
}

async function generateImage(ctx, a) {
  const prompt = String(a.prompt || '').trim();
  if (prompt.length < 3) return fail('Please describe the picture you want.');
  const size = SIZES.includes(a.size) ? a.size : 'square';
  const count = Math.min(4, Math.max(1, parseInt(a.count, 10) || 1));
  const refs = Array.isArray(a.reference_image_urls) ? a.reference_image_urls.slice(0, MAX_REFS) : [];
  const form = new FormData();
  form.set('style', 'free');
  form.set('prompt', prompt);
  form.set('size', size);
  form.set('count', String(count));
  for (const url of refs) {
    try { form.append('image', await ctx.fetchImage(url)); } catch (err) { return fail(`Could not use the reference picture ${url}: ${err.message}`); }
  }
  const res = await ctx.api('POST', '/api/generate', { form, soft: SOFT_MS });
  if (res.pending) return pendingNote('The picture');
  if (!res.ok) return problem(res, 'Making the picture');
  const { images, summary } = await pictureBlocks(ctx, res.data.items || [], true);
  return ok([
    text(`Made ${summary.length} picture${summary.length === 1 ? '' : 's'}. Credits left: ${res.data.credits}.\n` + JSON.stringify(summary, null, 2)),
    ...images,
  ]);
}

async function editImage(ctx, a) {
  const id = String(a.image_id || '');
  if (!/^[A-Za-z0-9-]+$/.test(id)) return fail('Please give the id of the picture to change.');
  const res = await ctx.api('POST', `/api/generations/${id}/edit`, { json: { instruction: String(a.instruction || '') }, soft: SOFT_MS });
  if (res.pending) return pendingNote('The changed picture');
  if (!res.ok) return problem(res, 'Changing the picture');
  const { images, summary } = await pictureBlocks(ctx, res.data.items || [], true);
  return ok([text(`Changed the picture. Credits left: ${res.data.credits}.\n` + JSON.stringify(summary, null, 2)), ...images]);
}

async function listImages(ctx, a) {
  const limit = Math.min(30, Math.max(1, parseInt(a.limit, 10) || 10));
  const res = await ctx.api('GET', '/api/generations');
  if (!res.ok) return problem(res, 'Listing pictures');
  let items = Array.isArray(res.data) ? res.data : [];
  if (a.favorites_only) items = items.filter((x) => x.fav);
  items = items.slice(0, limit);
  const { summary } = await pictureBlocks(ctx, items, false);
  const rows = summary.map((s, i) => ({ ...s, favorite: !!items[i].fav, created_at: new Date(items[i].created_at).toISOString() }));
  return ok([text(rows.length ? JSON.stringify(rows, null, 2) : a.favorites_only ? 'No favorite pictures yet.' : 'No pictures yet.')]);
}

async function getImage(ctx, a) {
  const id = String(a.image_id || '');
  const res = await ctx.api('GET', '/api/generations');
  if (!res.ok) return problem(res, 'Finding the picture');
  const item = (Array.isArray(res.data) ? res.data : []).find((x) => x.id === id);
  if (!item) return fail('Picture not found in this account.');
  const { images, summary } = await pictureBlocks(ctx, [item], true);
  return ok([text(JSON.stringify(summary[0], null, 2)), ...images]);
}

async function videoOptions(ctx) {
  const res = await ctx.api('GET', '/api/videos/options?all=1');
  if (res.status === 404) return fail('Videos are not available on this account yet.');
  if (!res.ok) return problem(res, 'Reading video options');
  const d = res.data;
  return ok([asText({
    access: d.access === 'buy' ? 'needs a credit pack first' : 'ready',
    credits: d.credits,
    default_model: d.default_model,
    models: (d.models || []).map((m) => ({
      id: m.id,
      status: m.status,
      levels: m.levels.map((l) => ({ id: l.id, resolution: l.resolution, credits_per_second: l.credits_per_second, only_seconds: l.only_seconds })),
      seconds: m.seconds, modes: m.kinds, last_picture: m.last_frame, last_picture_seconds: m.last_frame_seconds,
      aspects: m.aspects && !m.aspects.length ? 'chosen by the model' : m.aspects, sound: m.sound,
    })),
    aspects: d.aspects, cameras: d.cameras, speeds: d.speeds, looks: d.looks, lights: d.lights, music: d.music,
    videos_per_day: d.daily,
  })]);
}

async function createVideo(ctx, a) {
  const urls = Array.isArray(a.image_urls) ? a.image_urls.slice(0, MAX_REFS) : [];
  const ids = Array.isArray(a.image_ids) ? a.image_ids.map(String).slice(0, MAX_REFS) : [];
  const pics = urls.length + ids.length;
  const mode = ['text', 'refs', 'frames'].includes(a.mode) ? a.mode : pics ? 'refs' : 'text';
  const prompt = String(a.prompt || '').trim();
  if (mode !== 'frames' && prompt.length < 5) return fail('Please describe the video you want (at least a few words).');
  if (mode === 'refs' && !pics) return fail('Mode "refs" needs at least one picture (image_urls or image_ids).');
  if (mode === 'frames' && !pics) return fail('Mode "frames" needs a first picture (image_urls or image_ids).');
  if (mode === 'frames' && pics > 2) return fail('Mode "frames" takes a first picture and at most one last picture.');
  if (mode === 'text' && pics) return fail('Mode "text" takes no pictures. Use "refs" or "frames".');

  // The site asks for the exact price and refuses if it differs, so work it out from its own price list.
  const opt = await ctx.api('GET', '/api/videos/options?all=1');
  if (opt.status === 404) return fail('Videos are not available on this account yet.');
  if (!opt.ok) return problem(opt, 'Reading video prices');
  const model = (opt.data.models || []).find((m) => m.id === (a.model || opt.data.default_model));
  if (!model) return fail(`Unknown video model. Choose one of: ${(opt.data.models || []).map((m) => m.id).join(', ')}.`);
  const level = model.levels.find((l) => l.id === (a.level || 'standard'));
  if (!level) return fail(`Unknown level for ${model.id}. Choose one of: ${model.levels.map((l) => l.id).join(', ')}.`);
  const only = level.only_seconds || (mode === 'frames' && pics === 2 && model.last_frame_seconds) || null;
  const seconds = parseInt(a.seconds, 10) || (only
    ? only.reduce((x, n) => (Math.abs(n - 5) < Math.abs(x - 5) ? n : x))
    : Math.max(model.seconds.min, Math.min(model.seconds.max, 5)));
  if (seconds < model.seconds.min || seconds > model.seconds.max) return fail(`${model.id} makes videos from ${model.seconds.min} to ${model.seconds.max} seconds.`);
  if (only && !only.includes(seconds)) return fail(`${model.id} makes videos of ${only.join(' or ')} seconds with these choices.`);
  if (model.kinds && !model.kinds.includes(mode)) return fail(`${model.id} does not work in mode "${mode}". It takes: ${model.kinds.join(', ')}.`);
  if (mode === 'frames' && pics === 2 && model.last_frame === false) return fail(`${model.id} takes a first picture only, not a last one.`);
  const shapes = model.aspects || ['9:16', '1:1', '16:9', '3:4'];
  if (mode !== 'frames' && a.aspect && shapes.length && !shapes.includes(a.aspect)) return fail(`${model.id} makes these shapes: ${shapes.join(', ')}.`);
  const credits = Math.ceil(level.credits_per_second * seconds);

  const form = new FormData();
  form.set('kind', mode);
  form.set('model', model.id);
  form.set('level', level.id);
  form.set('seconds', String(seconds));
  form.set('credits', String(credits));
  form.set('prompt', prompt);
  form.set('aspect', ['9:16', '1:1', '16:9', '3:4'].includes(a.aspect) ? a.aspect : '9:16');
  form.set('sound', a.sound === false ? '0' : '1');
  for (const k of ['camera', 'speed', 'look', 'light', 'music', 'avoid']) if (a[k]) form.set(k, String(a[k]));
  let slot = 0;
  for (const url of urls) {
    try { form.set('img' + slot++, await ctx.fetchImage(url)); } catch (err) { return fail(`Could not use the picture ${url}: ${err.message}`); }
  }
  for (const id of ids) form.set('img' + slot++ + '_gen', id);

  const res = await ctx.api('POST', '/api/videos', { form });
  if (!res.ok) return problem(res, 'Starting the video');
  const v = res.data.video;
  return ok([text(
    `Video started (${model.id}, ${level.resolution}, ${seconds}s). It costs ${credits} credits (${res.data.credits} left) and takes a few minutes.\n` +
    `Video id: ${v.id}. Check it with lamsa_list_videos (video_id).`
  )]);
}

async function listVideos(ctx, a) {
  const limit = Math.min(30, Math.max(1, parseInt(a.limit, 10) || 10));
  const res = await ctx.api('GET', '/api/videos');
  if (res.status === 404) return fail('Videos are not available on this account yet.');
  if (!res.ok) return problem(res, 'Listing videos');
  let videos = res.data.videos || [];
  if (a.video_id) videos = videos.filter((v) => v.id === String(a.video_id));
  if (a.favorites_only) videos = videos.filter((v) => v.fav);
  videos = videos.slice(0, limit);
  if (!videos.length) return ok([text(a.video_id ? 'Video not found in this account.' : a.favorites_only ? 'No favorite videos yet.' : 'No videos yet.')]);
  const rows = [];
  const thumbs = [];
  for (const v of videos) {
    // A small still of each finished video (the first few), so Claude can show what it looks like.
    if (v.status === 'done' && v.preview_url && thumbs.length < MAX_THUMBS) {
      const p = await ctx.preview(v.preview_url).catch(() => null);
      if (p) thumbs.push({ type: 'image', data: p.data, mimeType: p.mimeType });
    }
    rows.push({
      id: v.id, status: v.status, model: v.model, seconds: v.seconds, resolution: v.resolution, idea: v.idea || undefined,
      favorite: !!v.fav, thumbnail: v.status === 'done' && !!v.preview_url && thumbs.length > 0 ? 'shown below' : undefined,
      error: v.error || undefined,
      download_link: v.status === 'done' ? await ctx.videoLink(v.id, LINK_MINUTES) : undefined,
      created_at: new Date(v.created_at).toISOString(),
    });
  }
  return ok([asText({ credits: res.data.credits, videos: rows }), ...thumbs]);
}

async function setFavorite(ctx, a) {
  const id = String(a.id || '');
  if (!/^[A-Za-z0-9-]+$/.test(id)) return fail('Please give the id of the picture or video.');
  const on = a.favorite !== false;
  const res = await ctx.api(on ? 'PUT' : 'DELETE', `/api/favorites/${id}`);
  if (!res.ok) return problem(res, on ? 'Adding the favorite' : 'Removing the favorite');
  return ok([text(on ? 'Marked as a favorite.' : 'Removed from favorites.')]);
}

async function deleteItem(ctx, a) {
  const id = String(a.id || '');
  if (!/^[A-Za-z0-9-]+$/.test(id)) return fail('Please give the id of the picture or video.');
  if (a.kind !== 'image' && a.kind !== 'video') return fail('Say whether it is an "image" or a "video".');
  const res = await ctx.api('DELETE', a.kind === 'image' ? `/api/generations/${id}` : `/api/videos/${id}`);
  if (!res.ok) return problem(res, 'Deleting');
  return ok([text(`The ${a.kind} was deleted for good.`)]);
}

const HANDLERS = {
  lamsa_set_favorite: setFavorite,
  lamsa_delete: deleteItem,
  lamsa_account: account,
  lamsa_generate_image: generateImage,
  lamsa_edit_image: editImage,
  lamsa_list_images: listImages,
  lamsa_get_image: getImage,
  lamsa_video_options: videoOptions,
  lamsa_create_video: createVideo,
  lamsa_list_videos: listVideos,
};

// ---------- JSON-RPC ----------

const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

// Answers one JSON-RPC message. Returns null for notifications (nothing to send back).
export async function handleMessage(msg, ctx) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return rpcError(msg && msg.id, -32600, 'Invalid request.');
  const isNotification = msg.id === undefined || msg.id === null;
  if (isNotification) return null;
  const id = msg.id;
  switch (msg.method) {
    case 'initialize': {
      const wanted = msg.params && msg.params.protocolVersion;
      return {
        jsonrpc: '2.0', id,
        result: {
          protocolVersion: PROTOCOLS.includes(wanted) ? wanted : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        },
      };
    }
    case 'ping': return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list': return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
    case 'tools/call': {
      const name = msg.params && msg.params.name;
      const handler = Object.prototype.hasOwnProperty.call(HANDLERS, name) ? HANDLERS[name] : null;
      if (!handler) return rpcError(id, -32602, `Unknown tool: ${name}`);
      try {
        return { jsonrpc: '2.0', id, result: await handler(ctx, (msg.params && msg.params.arguments) || {}) };
      } catch (err) {
        // A tool problem is shown to Claude as a tool result, not as a protocol error.
        return { jsonrpc: '2.0', id, result: fail(`Something went wrong: ${(err && err.message) || err}`) };
      }
    }
    case 'resources/list': return { jsonrpc: '2.0', id, result: { resources: [] } };
    case 'prompts/list': return { jsonrpc: '2.0', id, result: { prompts: [] } };
    default: return rpcError(id, -32601, `Method not found: ${msg.method}`);
  }
}

// Handles a request body (one message or a batch). Returns { status, body } where body is null for "accepted, nothing to say".
export async function handleBody(payload, ctx) {
  if (Array.isArray(payload)) {
    if (!payload.length) return { status: 400, body: rpcError(null, -32600, 'Empty batch.') };
    const out = (await Promise.all(payload.map((m) => handleMessage(m, ctx)))).filter(Boolean);
    return out.length ? { status: 200, body: out } : { status: 202, body: null };
  }
  const reply = await handleMessage(payload, ctx);
  return reply ? { status: 200, body: reply } : { status: 202, body: null };
}
