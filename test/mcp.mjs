// Checks for src/mcp.js (Claude's MCP connection): protocol answers and what each tool sends to the site. Run: node test/mcp.mjs
import assert from 'node:assert/strict';
import { handleBody, handleMessage, TOOLS } from '../src/mcp.js';

let passed = 0;
const queue = [];
const t = (name, fn) => queue.push([name, fn]);

// A fake site: records the calls and answers from a table.
function fakeCtx(answers = {}) {
  const calls = [];
  return {
    calls,
    async api(method, path, opts = {}) {
      calls.push({ method, path, opts });
      const a = answers[`${method} ${path}`];
      return typeof a === 'function' ? a(opts) : a || { ok: false, status: 404, data: { error: 'Not found.' } };
    },
    link: async (key) => `https://site/pub/${key}?s=x`,
    videoLink: async (id) => `https://site/pub/videos/${id}.mp4?s=x`,
    previews: [],
    preview: async function (path) { this.previews.push(path); return { data: 'QUJD', mimeType: 'image/jpeg' }; },
    fetchImage: async (url) => {
      if (url.includes('bad')) throw new Error('it is not a JPG, PNG or WebP picture');
      return new File([new Uint8Array([1, 2, 3])], 'reference.png', { type: 'image/png' });
    },
  };
}
const call = (ctx, name, args, id = 1) => handleMessage({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }, ctx);
const textOf = (r) => r.result.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');

t('initialize answers with a supported version and tools', async () => {
  const r = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, fakeCtx());
  assert.equal(r.result.protocolVersion, '2025-03-26');
  assert.ok(r.result.capabilities.tools);
  assert.equal(r.result.serverInfo.name, 'lamsa-studio');
  const newer = await handleMessage({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2099-01-01' } }, fakeCtx());
  assert.equal(newer.result.protocolVersion, '2025-06-18');
});
t('notifications get no answer (202)', async () => {
  const out = await handleBody({ jsonrpc: '2.0', method: 'notifications/initialized' }, fakeCtx());
  assert.equal(out.status, 202);
  assert.equal(out.body, null);
});
t('tools/list gives every tool a name, description and object schema', async () => {
  const r = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, fakeCtx());
  assert.equal(r.result.tools.length, TOOLS.length);
  const names = new Set();
  for (const tool of r.result.tools) {
    assert.match(tool.name, /^lamsa_[a-z_]+$/);
    assert.ok(tool.description.length > 20);
    assert.equal(tool.inputSchema.type, 'object');
    assert.ok(!names.has(tool.name)); names.add(tool.name);
    for (const req of tool.inputSchema.required || []) assert.ok(tool.inputSchema.properties[req], `${tool.name} requires unknown ${req}`);
  }
});
t('unknown method and unknown tool are protocol errors', async () => {
  assert.equal((await handleMessage({ jsonrpc: '2.0', id: 1, method: 'nope' }, fakeCtx())).error.code, -32601);
  assert.equal((await call(fakeCtx(), 'toString', {})).error.code, -32602);
  assert.equal((await handleMessage({ foo: 1 }, fakeCtx())).error.code, -32600);
});
t('a batch answers each message and skips notifications', async () => {
  const out = await handleBody([
    { jsonrpc: '2.0', id: 1, method: 'ping' },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
  ], fakeCtx());
  assert.equal(out.status, 200);
  assert.deepEqual(out.body.map((m) => m.id), [1, 2]);
});

t('account shows credits and video access', async () => {
  const ctx = fakeCtx({ 'GET /api/me': { ok: true, status: 200, data: { name: 'Samir', email: 's@x.dz', credits: 7, video: 'yes' } } });
  const r = await call(ctx, 'lamsa_account', {});
  assert.ok(!r.result.isError);
  const d = JSON.parse(textOf(r));
  assert.equal(d.credits, 7);
  assert.equal(d.videos, 'available');
});
t('a site error becomes a tool error with the site\'s message', async () => {
  const ctx = fakeCtx({ 'POST /api/generate': { ok: false, status: 402, data: { error: 'Not enough credits.' } } });
  const r = await call(ctx, 'lamsa_generate_image', { prompt: 'a red fox' });
  assert.equal(r.result.isError, true);
  assert.match(textOf(r), /Not enough credits/);
});

t('generate_image sends the free-prompt form and returns previews and links', async () => {
  const ctx = fakeCtx({
    'POST /api/generate': { ok: true, status: 201, data: { items: [{ id: 'a1', size: 'tall', output_url: '/files/outputs/a1.png' }], credits: 9 } },
  });
  const r = await call(ctx, 'lamsa_generate_image', { prompt: ' a red fox in snow ', size: 'tall', count: 9, reference_image_urls: ['https://x/y.png'] });
  assert.ok(!r.result.isError);
  const form = ctx.calls[0].opts.form;
  assert.equal(form.get('style'), 'free');
  assert.equal(form.get('prompt'), 'a red fox in snow');
  assert.equal(form.get('size'), 'tall');
  assert.equal(form.get('count'), '4');                    // capped at 4
  assert.ok(form.get('image') instanceof File);
  assert.equal(r.result.content.filter((c) => c.type === 'image').length, 1);
  assert.match(textOf(r), /https:\/\/site\/pub\/outputs\/a1\.png/);
  assert.match(textOf(r), /Credits left: 9/);
});
t('generate_image refuses a bad prompt and a bad reference link before calling the site', async () => {
  const ctx = fakeCtx();
  assert.equal((await call(ctx, 'lamsa_generate_image', { prompt: ' ' })).result.isError, true);
  const bad = await call(ctx, 'lamsa_generate_image', { prompt: 'a cat', reference_image_urls: ['https://bad/x'] });
  assert.equal(bad.result.isError, true);
  assert.equal(ctx.calls.length, 0);
});
t('generate_image falls back to square for an unknown size', async () => {
  const ctx = fakeCtx({ 'POST /api/generate': { ok: true, status: 201, data: { items: [], credits: 1 } } });
  await call(ctx, 'lamsa_generate_image', { prompt: 'a cat', size: 'huge' });
  assert.equal(ctx.calls[0].opts.form.get('size'), 'square');
});
t('edit_image posts the instruction to the picture and rejects odd ids', async () => {
  const ctx = fakeCtx({
    'POST /api/generations/abc-1/edit': { ok: true, status: 201, data: { items: [{ id: 'e1', output_url: '/files/outputs/e1.png' }], credits: 3 } },
  });
  assert.equal((await call(ctx, 'lamsa_edit_image', { image_id: '../admin', instruction: 'x y z' })).result.isError, true);
  const r = await call(ctx, 'lamsa_edit_image', { image_id: 'abc-1', instruction: 'make the sky pink' });
  assert.ok(!r.result.isError);
  assert.deepEqual(ctx.calls[0].opts.json, { instruction: 'make the sky pink' });
});
t('list_images limits and shows links; get_image finds one', async () => {
  const items = Array.from({ length: 5 }, (_, i) => ({ id: 'p' + i, size: 'square', output_url: `/files/outputs/p${i}.png`, created_at: 1765900000000 + i }));
  const ctx = fakeCtx({ 'GET /api/generations': { ok: true, status: 200, data: items } });
  const list = JSON.parse(textOf(await call(ctx, 'lamsa_list_images', { limit: 2 })));
  assert.equal(list.length, 2);
  assert.match(list[0].link, /pub\/outputs\/p0\.png/);
  const one = await call(ctx, 'lamsa_get_image', { image_id: 'p3' });
  assert.equal(one.result.content.filter((c) => c.type === 'image').length, 1);
  assert.equal((await call(ctx, 'lamsa_get_image', { image_id: 'nope' })).result.isError, true);
});

const OPTIONS = {
  'GET /api/videos/options?all=1': {
    ok: true, status: 200,
    data: {
      access: 'yes', credits: 100, default_model: 'wan-3.0', daily: 5, aspects: ['9:16'], cameras: ['auto'], speeds: ['normal'], looks: ['auto'], lights: ['auto'], music: ['calm'],
      models: [
        { id: 'wan-3.0', levels: [{ id: 'standard', resolution: '720p', credits_per_second: 2 }], seconds: { min: 5, max: 15 }, refs: true, sound: 'toggle', aspects: ['9:16', '1:1', '16:9', '3:4'], kinds: ['text', 'refs', 'frames'], last_frame: true, status: 'refused in the last hour' },
        { id: 'veo-3.1-fast', levels: [{ id: 'standard', resolution: '720p', credits_per_second: 2, only_seconds: [4, 6, 8] }], seconds: { min: 4, max: 8 }, refs: false, sound: 'toggle', aspects: ['9:16', '16:9'], kinds: ['text', 'frames'], last_frame: true, status: 'working' },
        { id: 'pixverse-v6', levels: [{ id: 'standard', resolution: '720p', credits_per_second: 1 }], seconds: { min: 2, max: 15 }, refs: false, sound: 'toggle', aspects: ['9:16'], kinds: ['text', 'frames'], last_frame: true, last_frame_seconds: [5, 8] },
        { id: 'hailuo-2.3-fast', levels: [{ id: 'standard', resolution: '768p', credits_per_second: 1, only_seconds: [6, 10] }], seconds: { min: 6, max: 10 }, refs: false, sound: 'none', aspects: [], kinds: ['frames'], last_frame: false },
      ],
    },
  },
};
t('video_options summarises models and prices', async () => {
  const d = JSON.parse(textOf(await call(fakeCtx(OPTIONS), 'lamsa_video_options', {})));
  assert.equal(d.default_model, 'wan-3.0');
  assert.equal(d.models[0].levels[0].credits_per_second, 2);
  assert.equal(d.models[0].status, 'refused in the last hour');
  assert.deepEqual(d.models[1].levels[0].only_seconds, [4, 6, 8]);
  assert.equal(d.models[3].aspects, 'chosen by the model');
});
t('create_video quotes the exact price the site expects and sends a text video', async () => {
  const ctx = fakeCtx({ ...OPTIONS, 'POST /api/videos': { ok: true, status: 201, data: { video: { id: 'v1' }, credits: 90 } } });
  const r = await call(ctx, 'lamsa_create_video', { prompt: 'waves at sunset', seconds: 7, sound: false });
  assert.ok(!r.result.isError, textOf(r));
  const f = ctx.calls[1].opts.form;
  assert.equal(f.get('kind'), 'text');
  assert.equal(f.get('credits'), '14');                    // 2 credits a second x 7 seconds
  assert.equal(f.get('sound'), '0');
  assert.equal(f.get('aspect'), '9:16');
  assert.match(textOf(r), /Video id: v1/);
});
t('create_video with pictures uses refs and the numbered picture fields', async () => {
  const ctx = fakeCtx({ ...OPTIONS, 'POST /api/videos': { ok: true, status: 201, data: { video: { id: 'v2' }, credits: 80 } } });
  await call(ctx, 'lamsa_create_video', { prompt: 'the product rotating', image_urls: ['https://x/a.png'], image_ids: ['gen-1', 'gen-2'], seconds: 5 });
  const f = ctx.calls[1].opts.form;
  assert.equal(f.get('kind'), 'refs');
  assert.ok(f.get('img0') instanceof File);
  assert.equal(f.get('img1_gen'), 'gen-1');
  assert.equal(f.get('img2_gen'), 'gen-2');
});
t('create_video frames mode: first picture needed, prompt optional, at most two pictures', async () => {
  const ctx = fakeCtx({ ...OPTIONS, 'POST /api/videos': { ok: true, status: 201, data: { video: { id: 'v3' }, credits: 80 } } });
  assert.equal((await call(ctx, 'lamsa_create_video', { mode: 'frames' })).result.isError, true);
  assert.equal((await call(ctx, 'lamsa_create_video', { mode: 'frames', image_ids: ['a', 'b', 'c'] })).result.isError, true);
  const ok = await call(ctx, 'lamsa_create_video', { mode: 'frames', image_ids: ['a', 'b'], seconds: 5 });
  assert.ok(!ok.result.isError, textOf(ok));
});
t('create_video checks model, level, length and pictures before spending anything', async () => {
  const ctx = fakeCtx(OPTIONS);
  for (const args of [
    { prompt: 'waves at sunset', model: 'nope' },
    { prompt: 'waves at sunset', level: 'ultra' },
    { prompt: 'waves at sunset', seconds: 29 },
    { prompt: 'hi' },
    { prompt: 'waves at sunset', mode: 'refs' },
    { prompt: 'waves at sunset', mode: 'text', image_ids: ['x'] },
  ]) assert.equal((await call(ctx, 'lamsa_create_video', args)).result.isError, true, JSON.stringify(args));
  assert.ok(!ctx.calls.some((c) => c.method === 'POST'));
});
t('create_video follows what each model accepts, before anything is sent', async () => {
  const site = () => fakeCtx({ ...OPTIONS, 'POST /api/videos': { ok: true, status: 201, data: { video: { id: 'v4' }, credits: 80 } } });
  for (const args of [
    { model: 'veo-3.1-fast', prompt: 'waves at sunset', seconds: 5 },                           // only 4, 6, 8
    { model: 'veo-3.1-fast', prompt: 'waves at sunset', aspect: '1:1' },
    { model: 'veo-3.1-fast', prompt: 'waves at sunset', image_ids: ['a'] },                     // no reference pictures
    { model: 'pixverse-v6', mode: 'frames', image_ids: ['a', 'b'], seconds: 6 },                // 5 or 8 with a last picture
    { model: 'hailuo-2.3-fast', prompt: 'waves at sunset' },                                    // needs a first picture
    { model: 'hailuo-2.3-fast', mode: 'frames', image_ids: ['a', 'b'] },                        // no last picture
  ]) {
    const ctx = site();
    assert.equal((await call(ctx, 'lamsa_create_video', args)).result.isError, true, JSON.stringify(args));
    assert.ok(!ctx.calls.some((c) => c.method === 'POST'));
  }
  const ctx = site();
  const r = await call(ctx, 'lamsa_create_video', { model: 'veo-3.1-fast', prompt: 'waves at sunset' });
  assert.ok(!r.result.isError, textOf(r));
  assert.equal(ctx.calls[1].opts.form.get('seconds'), '4');                                    // nearest allowed length to 5
  assert.ok(!(await call(site(), 'lamsa_create_video', { model: 'hailuo-2.3-fast', mode: 'frames', image_ids: ['a'] })).result.isError);
  assert.ok(!(await call(site(), 'lamsa_create_video', { model: 'pixverse-v6', prompt: 'waves at sunset', seconds: 3 })).result.isError);
});
t('create_video when videos are off for the account', async () => {
  const r = await call(fakeCtx(), 'lamsa_create_video', { prompt: 'waves at sunset' });
  assert.equal(r.result.isError, true);
  assert.match(textOf(r), /not available/);
});
t('list_videos gives links only for finished videos and can pick one', async () => {
  const videos = [
    { id: 'v1', status: 'done', model: 'wan-3.0', seconds: 5, resolution: '720p', created_at: 1765900000000, preview_url: '/api/videos/v1/poster', fav: true },
    { id: 'v2', status: 'running', model: 'wan-3.0', seconds: 5, resolution: '720p', created_at: 1765900001000 },
    { id: 'v3', status: 'failed', model: 'wan-3.0', seconds: 5, resolution: '720p', error: 'Took more than 30 minutes.', created_at: 1765900002000 },
  ];
  const ctx = fakeCtx({ 'GET /api/videos': { ok: true, status: 200, data: { videos, credits: 5 } } });
  const all = JSON.parse(textOf(await call(ctx, 'lamsa_list_videos', {})));
  assert.match(all.videos[0].download_link, /videos\/v1\.mp4/);
  assert.equal(all.videos[1].download_link, undefined);
  assert.equal(all.videos[2].error, 'Took more than 30 minutes.');
  const one = JSON.parse(textOf(await call(ctx, 'lamsa_list_videos', { video_id: 'v2' })));
  assert.equal(one.videos.length, 1);
});
t('list_videos shows a small picture for finished videos, the favorite mark, and can list favorites only', async () => {
  const videos = [
    ...Array.from({ length: 6 }, (_, i) => ({ id: 'd' + i, status: 'done', model: 'wan-3.0', seconds: 5, resolution: '720p', created_at: 1765900000000 + i, preview_url: `/files/p/outputs/d${i}.png`, fav: i === 4 })),
    { id: 'r1', status: 'running', model: 'wan-3.0', seconds: 5, resolution: '720p', created_at: 1765900009000, preview_url: '/files/p/outputs/r1.png' },
  ];
  const ctx = fakeCtx({ 'GET /api/videos': { ok: true, status: 200, data: { videos, credits: 5 } } });
  const r = await call(ctx, 'lamsa_list_videos', { limit: 30 });
  assert.equal(r.result.content.filter((c) => c.type === 'image').length, 4);          // at most 4 pictures
  assert.deepEqual(ctx.previews, ['/files/p/outputs/d0.png', '/files/p/outputs/d1.png', '/files/p/outputs/d2.png', '/files/p/outputs/d3.png']);
  assert.equal(JSON.parse(textOf(r)).videos.find((v) => v.id === 'd4').favorite, true);
  const fav = JSON.parse(textOf(await call(fakeCtx({ 'GET /api/videos': { ok: true, status: 200, data: { videos, credits: 5 } } }), 'lamsa_list_videos', { favorites_only: true })));
  assert.deepEqual(fav.videos.map((v) => v.id), ['d4']);
});
t('list_images marks favorites and can list favorites only', async () => {
  const items = [{ id: 'a', output_url: '/files/outputs/a.png', created_at: 1, fav: false }, { id: 'b', output_url: '/files/outputs/b.png', created_at: 2, fav: true }];
  const ctx = fakeCtx({ 'GET /api/generations': { ok: true, status: 200, data: items } });
  const all = JSON.parse(textOf(await call(ctx, 'lamsa_list_images', {})));
  assert.deepEqual(all.map((x) => x.favorite), [false, true]);
  const only = JSON.parse(textOf(await call(ctx, 'lamsa_list_images', { favorites_only: true })));
  assert.deepEqual(only.map((x) => x.id), ['b']);
  assert.equal(textOf(await call(fakeCtx({ 'GET /api/generations': { ok: true, status: 200, data: [] } }), 'lamsa_list_images', { favorites_only: true })), 'No favorite pictures yet.');
});
t('set_favorite uses PUT to add and DELETE to remove', async () => {
  const ctx = fakeCtx({ 'PUT /api/favorites/x1': { ok: true, status: 200, data: { ok: true } }, 'DELETE /api/favorites/x1': { ok: true, status: 200, data: { ok: true } } });
  await call(ctx, 'lamsa_set_favorite', { id: 'x1' });
  await call(ctx, 'lamsa_set_favorite', { id: 'x1', favorite: false });
  assert.deepEqual(ctx.calls.map((c) => c.method), ['PUT', 'DELETE']);
  assert.equal((await call(ctx, 'lamsa_set_favorite', { id: '../x' })).result.isError, true);
});
t('delete picks the right route by kind and refuses a bad kind or id', async () => {
  const ctx = fakeCtx({ 'DELETE /api/generations/g1': { ok: true, status: 200, data: { ok: true } }, 'DELETE /api/videos/v9': { ok: false, status: 409, data: { error: 'This video is still being made.' } } });
  assert.ok(!(await call(ctx, 'lamsa_delete', { kind: 'image', id: 'g1' })).result.isError);
  const busy = await call(ctx, 'lamsa_delete', { kind: 'video', id: 'v9' });
  assert.equal(busy.result.isError, true);
  assert.match(textOf(busy), /still being made/);
  assert.equal((await call(ctx, 'lamsa_delete', { kind: 'other', id: 'g1' })).result.isError, true);
  assert.equal((await call(ctx, 'lamsa_delete', { kind: 'image', id: 'a/b' })).result.isError, true);
  assert.equal(TOOLS.find((x) => x.name === 'lamsa_delete').annotations.destructiveHint, true);
});
t('a slow picture is reported as still being made, not as an error, and asks the site to wait in the background', async () => {
  const ctx = fakeCtx({ 'POST /api/generate': { ok: false, status: 202, data: null, pending: true }, 'POST /api/generations/p1/edit': { ok: false, status: 202, data: null, pending: true } });
  const g = await call(ctx, 'lamsa_generate_image', { prompt: 'a red fox', count: 4 });
  assert.ok(!g.result.isError);
  assert.match(textOf(g), /still being made/);
  assert.match(textOf(g), /Do not start it again/);
  assert.ok(ctx.calls[0].opts.soft > 0);
  const e = await call(ctx, 'lamsa_edit_image', { image_id: 'p1', instruction: 'make it blue' });
  assert.ok(!e.result.isError);
  assert.ok(ctx.calls[1].opts.soft > 0);
});
t('a tool that throws becomes a tool error, not a crash', async () => {
  const ctx = fakeCtx();
  ctx.api = async () => { throw new Error('boom'); };
  const r = await call(ctx, 'lamsa_account', {});
  assert.equal(r.result.isError, true);
  assert.match(textOf(r), /boom/);
});

for (const [name, fn] of queue) {
  try { await fn(); passed++; } catch (e) { console.error('FAIL', name, '\n', e.message); process.exitCode = 1; }
}
console.log(`${passed}/${queue.length} passed`);
