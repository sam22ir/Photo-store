// Lamsa Studio - Cloudflare Worker (API and private file access). No dependencies.

import { withStorage } from './storage.js';
import { handleBody as handleMcpBody } from './mcp.js';
import { ANIMATE_RATIOS, ANIMATE_LENGTHS, ANIMATE_DEFAULTS, MAX_PICTURES, cleanMovie, parseModelJson, readAnswer, MOVIE_PROMPT, movieUserMessage } from './movie.js';

const PACKS = [
  // 35 DZD a picture in Starter, about 26 in Shop and about 23 in Pro.
  { id: 'starter', credits: 10, dzd: 350 },
  { id: 'shop', credits: 35, dzd: 900 },
  { id: 'pro', credits: 120, dzd: 2800 },
];

const STYLES = {
  studio: 'clean white seamless studio background, soft shadows',
  luxury: 'dark elegant background, dramatic lighting, premium feel',
  outdoor: 'natural outdoor lifestyle scene, daylight',
  ad: 'Instagram square ad poster with a bold layout',
};

const SIZES = {
  square: '1024x1024',
  tall: '1024x1536',
  wide: '1536x1024',
};

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 8 * 1024 * 1024;
const SESSION_MS = 365 * 24 * 3600 * 1000; // stay signed in for a year
const RENEW_AFTER_MS = 24 * 3600 * 1000; // push the expiry forward at most once a day
const renewals = new WeakMap();
// Requests the Worker makes to itself for Claude (the MCP endpoint). Only these may use an MCP key as a session.
const internalRequests = new WeakSet();
const CHARGILY_LIVE = 'https://pay.chargily.net/api/v2';
const STATUSES = ['pending', 'approved', 'rejected'];
const KEY_PATTERN = /^(inputs|outputs|receipts|logos)\/[A-Za-z0-9-]+(\.[a-z]+)?$/;
// Finished videos may also be handed out through a signed link (used by Claude's MCP connection).
const PUB_VIDEO_PATTERN = /^videos\/[A-Za-z0-9-]+\.mp4$/;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const fail = (status, message) => {
  throw new HttpError(status, message);
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders },
  });
}

const toHex = (buffer) =>
  [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => Uint8Array.from(hex.match(/../g).map((h) => parseInt(h, 16)));
const randomHex = (bytes) => toHex(crypto.getRandomValues(new Uint8Array(bytes)));

async function hashPassword(password, saltHex) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromHex(saltHex), iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  return toHex(bits);
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function getCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

function withRenewedCookie(request, response) {
  const token = renewals.get(request);
  if (!token || response.headers.has('Set-Cookie')) return response;
  const out = new Response(response.body, response);
  out.headers.append('Set-Cookie', sessionCookie(token, SESSION_MS / 1000));
  return out;
}

const sessionCookie = (token, maxAgeSeconds) =>
  `sid=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}`;

// Customers an admin has blocked have users.blocked_at set. Older databases get the column on first use.
let userColumnsReady = false;
async function ensureUserColumns(env) {
  if (userColumnsReady) return;
  const cols = await env.DB.prepare("SELECT name FROM pragma_table_info('users')").all();
  if (!cols.results.some((c) => c.name === 'blocked_at')) {
    try { await env.DB.prepare('ALTER TABLE users ADD COLUMN blocked_at INTEGER').run(); } catch (err) { /* another request added it first */ }
  }
  userColumnsReady = true;
}

const BLOCKED_MESSAGE = 'This account is suspended. Please contact us.';

async function currentUser(request, env) {
  const token = getCookie(request, 'sid');
  if (!token) return null;
  // A Claude connection key (stored as mcp_<hash>) is never accepted from the outside as a cookie: it only works
  // through /mcp, which uses it for the few things Claude may do (make and look at pictures and videos).
  if (token.startsWith('mcp_') && !internalRequests.has(request)) return null;
  await ensureUserColumns(env);
  const now = Date.now();
  const user = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.credits, u.is_admin, u.account_type, u.blocked_at, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > ?`
  )
    .bind(token, now)
    .first();
  // Sliding sign-in: while the customer keeps coming back, they never get logged out.
  if (user && user.expires_at < now + SESSION_MS - RENEW_AFTER_MS) {
    await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE token = ?').bind(now + SESSION_MS, token).run();
    renewals.set(request, token);
  }
  return user;
}

async function requireUser(request, env) {
  const user = await currentUser(request, env);
  if (!user) fail(401, 'Please log in first.');
  // Blocking also ends the customer's sessions; this catches any that slip through.
  if (user.blocked_at) fail(403, BLOCKED_MESSAGE);
  return user;
}

async function requireAdmin(request, env) {
  const user = await requireUser(request, env);
  if (!user.is_admin) fail(403, 'Admins only.');
  return user;
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    fail(400, 'Invalid request body.');
  }
}

async function createSession(env, userId) {
  const token = randomHex(32);
  await env.DB.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(token, userId, Date.now() + SESSION_MS)
    .run();
  return token;
}

const cleanEmail = (value) => String(value || '').trim().toLowerCase();

// ---------- Auth ----------

const FREE_CREDIT_WINDOW_MS = 24 * 3600 * 1000;

// Cloudflare Turnstile ("I am human" check) on signup. Off until both TURNSTILE_SITE_KEY (var)
// and TURNSTILE_SECRET_KEY (secret) are set.
async function checkTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_SITE_KEY) return;
  if (!token) fail(400, 'Please complete the security check.');
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET_KEY);
  form.append('response', String(token));
  if (ip) form.append('remoteip', ip);
  let data = null;
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    data = await res.json();
  } catch {
    fail(502, 'The security check could not be verified. Please try again.');
  }
  if (!data || !data.success) fail(400, 'The security check failed. Please try again.');
}

// Records a free-credit claim for this IP, but only while it has fewer than FREE_SIGNUPS_PER_IP
// claims in the last 24 hours. One statement, so parallel signups cannot slip past the limit.
async function claimFreeCredits(env, ip) {
  const limit = parseInt(env.FREE_SIGNUPS_PER_IP || '3', 10);
  if (!ip || limit <= 0) return false;
  const now = Date.now();
  const row = await env.DB.prepare(
    `INSERT INTO signup_ips (ip, created_at)
     SELECT ?, ? WHERE (SELECT COUNT(*) FROM signup_ips WHERE ip = ? AND created_at > ?) < ?
     RETURNING ip`
  )
    .bind(ip, now, ip, now - FREE_CREDIT_WINDOW_MS, limit)
    .first();
  return !!row;
}

async function signup(request, env) {
  const body = await readJson(request);
  const email = cleanEmail(body.email);
  // Name is optional on signup; default to the part of the email before the @.
  const name = (String(body.name || '').trim() || email.split('@')[0]).slice(0, 100);
  const phone = String(body.phone || '').trim().slice(0, 30);
  const password = String(body.password || '');

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'Please enter a valid email.');
  if (password.length < 8) fail(400, 'Password must be at least 8 characters.');

  const ip = request.headers.get('CF-Connecting-IP') || '';
  await checkTurnstile(env, body.turnstile, ip);

  const exists = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (exists) fail(409, 'An account with this email already exists.');

  const salt = randomHex(16);
  const passHash = await hashPassword(password, salt);
  const isAdmin = email === cleanEmail(env.ADMIN_EMAIL) ? 1 : 0;

  // The account starts with 0 credits. Free credits are added below only if this IP has not
  // already claimed too many today.
  const row = await env.DB.prepare(
    `INSERT INTO users (email, name, phone, pass_hash, salt, credits, is_admin, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?) RETURNING id`
  )
    .bind(email, name, phone, passHash, salt, isAdmin, Date.now())
    .first();
  const freeCredits = parseInt(env.FREE_CREDITS || '0', 10);
  const gotFree = freeCredits > 0 && (await claimFreeCredits(env, ip));
  const credits = gotFree ? freeCredits : 0;
  if (credits > 0) {
    await env.DB.prepare('UPDATE users SET credits = ? WHERE id = ?').bind(credits, row.id).run();
  }

  const token = await createSession(env, row.id);
  if (!isAdmin) await recordVisit(request, env, 'signup', '/signup', request.headers.get('Referer'));
  const claimed = await claimTry(request, env, row.id);
  return withTryCleared(request, json(
    { name, email, credits, is_admin: !!isAdmin, free_credits_capped: freeCredits > 0 && !gotFree, try_claimed: claimed },
    201,
    { 'Set-Cookie': sessionCookie(token, SESSION_MS / 1000) }
  ));
}

async function login(request, env) {
  const body = await readJson(request);
  const email = cleanEmail(body.email);
  const password = String(body.password || '');

  await ensureUserColumns(env);
  const user = await env.DB.prepare(
    'SELECT id, email, name, credits, is_admin, blocked_at, pass_hash, salt FROM users WHERE email = ?'
  )
    .bind(email)
    .first();

  const hash = user ? await hashPassword(password, user.salt) : '';
  if (!user || !safeEqual(hash, user.pass_hash)) fail(401, 'Wrong email or password.');
  if (user.blocked_at) fail(403, BLOCKED_MESSAGE);

  const token = await createSession(env, user.id);
  const claimed = await claimTry(request, env, user.id);
  return withTryCleared(request, json(
    { name: user.name, email: user.email, credits: user.credits, is_admin: !!user.is_admin, try_claimed: claimed },
    200,
    { 'Set-Cookie': sessionCookie(token, SESSION_MS / 1000) }
  ));
}

async function logout(request, env) {
  const token = getCookie(request, 'sid');
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
}

async function me(request, env) {
  const user = await requireUser(request, env);
  return json({
    name: user.name,
    email: user.email,
    credits: user.credits,
    is_admin: !!user.is_admin,
    account_type: user.account_type || null,
    free_retries_left: await freeRetriesLeft(env, user.id),
    video: await videoAccess(env, user),
  });
}

// Onboarding choice: 'business' gets the product-photo studio, 'personal' gets the create-anything studio.
const ACCOUNT_TYPES = ['business', 'personal'];

async function setAccountType(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const type = String(body.type || '');
  if (!ACCOUNT_TYPES.includes(type)) fail(400, 'Please choose one option.');
  await env.DB.prepare('UPDATE users SET account_type = ? WHERE id = ?').bind(type, user.id).run();
  return json({ account_type: type });
}

// ---------- Generation ----------

const PROMPT_MODES = ['template', 'custom'];
const MAX_VERSIONS = 4;
const FREE_RETRIES = 5;
const FREE_RETRY_WINDOW_MS = 12 * 3600 * 1000;
const CUTOUT_COST = 1;

const KEEP_PRODUCT =
  'Turn this phone photo into a professional product photo. Keep the product itself identical: ' +
  'same shape, colors, labels and details. ';

const CUTOUT_PROMPT =
  'Remove the background completely. Keep only the product, exactly as it is (same shape, colors, ' +
  'labels, text and details), centered on a plain pure white background. Do not change the product.';

function buildPrompt(style, text, userPrompt) {
  if (PROMPT_MODES.includes(style)) {
    return (
      KEEP_PRODUCT +
      'Create the scene the customer describes below. If it asks for text on the image, write that text ' +
      'exactly as given, with the same characters and numbers. Customer description: ' +
      userPrompt
    );
  }
  let prompt = KEEP_PRODUCT + `Style: ${STYLES[style]}.`;
  if (text) {
    prompt += ` Write this text on the image exactly as given, with the same characters and numbers: "${text}".`;
  }
  return prompt;
}

function brandPrompt(kit, hasLogo) {
  if (!kit) return '';
  let out = ' Branding:';
  if (hasLogo) out += " The second image is the shop's logo. Place it small and clean in one corner, without changing it.";
  if (kit.colors) out += ` Use these brand colors where they fit the design: ${kit.colors}.`;
  if (kit.shop_name) out += ` If the design has text, you may add the shop name "${kit.shop_name}".`;
  return out === ' Branding:' ? '' : out;
}

// ---------- Error log (shown on the admin page) ----------

// Keeps a short record of what went wrong with the image service or a payment, so it can be read
// later without access to the Worker's live logs. Never stores keys: anything key-like is hidden.
async function logError(env, kind, status, detail) {
  try {
    let text = String(detail || '');
    for (const k of [env.IMAGE_API_KEY, env.IMAGE_API_KEY_2, env.SUPABASE_SERVICE_KEY, env.RENDER_API_KEY, env.PLAN_API_KEY]) if (k) text = text.split(k).join('[key]');
    text = text.replace(/\b(sk|pk|key|test|live|sb_secret|sb_publishable)[-_][A-Za-z0-9_-]{10,}/gi, '[key]').slice(0, 800);
    await env.DB.prepare('INSERT INTO app_errors (created_at, kind, status, detail) VALUES (?, ?, ?, ?)')
      .bind(Date.now(), kind, status || 0, text)
      .run();
  } catch (err) {
    console.error('Could not log error', err && err.message);
  }
}

// ---------- Private links for the image service ----------
// Some image services (codex-relay with gpt-image-2) only take pictures as https:// links. We give them a
// link that works for 10 minutes and only for that one file, signed with a key derived from IMAGE_API_KEY.
const LINK_MINUTES = 10;
const LINK_MAX_MINUTES = 60;  // video jobs can wait in a queue before the service fetches the picture
const linkSecret = (env) => 'lamsa-link:' + (env.IMAGE_API_KEY || env.IMAGE_API_KEY_2 || '');
let ORIGIN = '';  // set from each request; the site's own address

async function signedLink(env, key, minutes = LINK_MINUTES) {
  const exp = Date.now() + Math.min(minutes, LINK_MAX_MINUTES) * 60 * 1000;
  const sig = await hmacHex(linkSecret(env), `${key}.${exp}`);
  return `${env.PUBLIC_URL || ORIGIN}/pub/${key}?e=${exp}&s=${sig}`;
}

// Serves a file to whoever holds a valid, unexpired signed link (the image service).
async function servePublicLink(env, key, url) {
  const exp = Number(url.searchParams.get('e'));
  const sig = String(url.searchParams.get('s') || '');
  if (!(env.IMAGE_API_KEY || env.IMAGE_API_KEY_2) || !exp || exp < Date.now() || exp > Date.now() + (LINK_MAX_MINUTES + 1) * 60 * 1000) fail(404, 'Not found.');
  if (!safeEqual(sig, await hmacHex(linkSecret(env), `${key}.${exp}`))) fail(404, 'Not found.');
  const object = await env.BUCKET.get(key);
  if (!object) fail(404, 'Not found.');
  return new Response(object.body, {
    headers: {
      'Content-Type': (object.httpMetadata && object.httpMetadata.contentType) || 'image/png',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

// ---------- Image services ----------
// The main service (IMAGE_API_BASE / IMAGE_API_KEY / IMAGE_MODEL) and an optional second one
// (IMAGE_API_BASE_2 / IMAGE_API_KEY_2 / IMAGE_MODEL_2). When the second one has its key, it is tried first and
// the main one becomes the backup: if the first fails for any reason (error, no balance left, down), the
// picture is made by the other one, and the customer never sees the failure.
function imageServices(env) {
  const list = [];
  if (env.IMAGE_API_KEY_2 && env.IMAGE_API_BASE_2) {
    list.push({ base: env.IMAGE_API_BASE_2, key: env.IMAGE_API_KEY_2, model: env.IMAGE_MODEL_2 || env.IMAGE_MODEL, input: env.IMAGE_INPUT_2 || 'auto' });
  }
  if (env.IMAGE_API_KEY) {
    list.push({ base: env.IMAGE_API_BASE, key: env.IMAGE_API_KEY, model: env.IMAGE_MODEL, input: env.IMAGE_INPUT || 'file' });
  }
  if (list.length === 0) fail(500, 'The image service is not set up.');
  for (const svc of list) svc.name = svc.base.replace(/^https?:\/\//, '').split('/')[0];
  return list;
}

async function withImageServices(env, run) {
  let lastError;
  for (const svc of imageServices(env)) {
    try {
      return await run(svc);
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      lastError = err;  // already logged; try the next service
    }
  }
  throw lastError;
}

// Ways to send pictures for an edit: as files (multipart), or as private links in one of three request
// formats. "auto" tries them in order; the first one a service accepts is remembered for that service.
const SEND_WAYS = [
  { label: 'file' },
  { label: 'links 0', links: (urls) => ({ images: urls.map((u) => ({ image_url: u })) }) },
  { label: 'links 1', links: (urls) => ({ image: urls.length === 1 ? urls[0] : urls }) },
  { label: 'links 2', links: (urls) => ({ image_url: urls.length === 1 ? urls[0] : urls }) },
];
const workingWay = {};  // service address -> index in SEND_WAYS

function waysFor(svc) {
  const allowed = svc.input === 'url' ? [1, 2, 3] : svc.input === 'file' ? [0] : [0, 1, 2, 3];
  const first = workingWay[svc.base];
  return allowed.includes(first) ? [first, ...allowed.filter((w) => w !== first)] : allowed;
}

// Sends one or more images and a prompt to the image service. Returns a list of PNG byte arrays.
// Added to every request sent to the image service (new pictures, retries, "Change this", both
// studios). Image models sometimes dress people in sleepwear or lingerie even when nobody asked,
// for example for "a woman in a bedroom". Lamsa makes ads for Algerian shops, so people are always
// shown fully and modestly dressed. Customers do not see this line and cannot remove it.
const MODEST_PEOPLE =
  ' If any person appears in the image, they are fully clothed in modest, everyday or professional ' +
  'clothing that covers the chest, stomach and upper legs: no lingerie, underwear, sleepwear, swimwear ' +
  'or revealing outfits, and no suggestive poses. Keep the image family-friendly.';

function withModesty(prompt) {
  return String(prompt || '') + MODEST_PEOPLE;
}

async function callImageApi(env, images, prompt, sizeValue, n) {
  prompt = withModesty(prompt);
  return withImageServices(env, (svc) => editWithService(env, svc, images, prompt, sizeValue, n));
}

async function editWithService(env, svc, images, prompt, sizeValue, n) {
  let urls = null;
  let lastStatus = 0;
  const tried = [];
  for (const w of waysFor(svc)) {
    const way = SEND_WAYS[w];
    const init = { method: 'POST', headers: { Authorization: `Bearer ${svc.key}` } };
    if (way.links) {
      if (!urls) {
        urls = [];
        for (const img of images) {
          if (!img.key) fail(500, 'Something went wrong. Please try again.');
          urls.push(await signedLink(env, img.key));
        }
      }
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify({ model: svc.model, prompt, size: sizeValue, n, ...way.links(urls) });
    } else {
      const body = new FormData();
      body.append('model', svc.model);
      const field = images.length > 1 ? 'image[]' : 'image';
      for (const img of images) body.append(field, new Blob([img.bytes], { type: img.type }), img.name);
      body.append('prompt', prompt);
      body.append('size', sizeValue);
      body.append('n', String(n));
      init.body = body;
    }
    let res;
    try {
      res = await fetch(`${svc.base}/images/edits`, init);
    } catch (err) {
      await logError(env, 'image_edit', 0, `Could not reach ${svc.name}: ${err && err.message}`);
      fail(502, 'The image service could not be reached. You were not charged.');
    }
    if (res.ok) {
      workingWay[svc.base] = w;
      return readImages(res, env, 'image_edit', svc);
    }
    lastStatus = res.status;
    tried.push(`${way.label}: ${(await res.text()).slice(0, 250)}`);
    // Only a "bad request" can mean the way of sending is wrong; anything else will not be fixed by another way.
    if (res.status !== 400) break;
  }
  // Logged only when every way failed, so the log is not filled while the right one is found.
  await logError(env, 'image_edit', lastStatus,
    `${svc.name}: ${tried.join(' || ')} | model=${svc.model} images=${images.length} size=${sizeValue} n=${n}`);
  fail(502, `The image service returned an error (${lastStatus}). You were not charged. Please try again.`);
}

async function readImages(res, env, kind, svc) {
  const data = await res.json().catch(() => null);
  const out = [];
  for (const item of (data && data.data) || []) {
    if (item.b64_json) {
      out.push(Uint8Array.from(atob(item.b64_json), (c) => c.charCodeAt(0)));
    } else if (item.url) {
      const img = await fetch(item.url);
      if (img.ok) out.push(new Uint8Array(await img.arrayBuffer()));
    }
  }
  if (out.length === 0) {
    // codex-relay answers slow pictures with HTTP 200 first, so a later error arrives as {"error": {...}} on a 200.
    const err = data && data.error;
    await logError(env, kind, res.status, `${svc.name}: answer had no picture. ` + (err
      ? `Error ${err.code || ''}: ${String(err.message || JSON.stringify(err)).slice(0, 300)}`
      : 'Keys: ' + Object.keys(data || {}).join(',')));
    fail(502, 'The image service returned no picture. You were not charged.');
  }
  return out;
}

// Creates pictures from words only (no photo).
async function callTextImageApi(env, prompt, sizeValue, n) {
  prompt = withModesty(prompt);
  return withImageServices(env, async (svc) => {
    let res;
    try {
      res = await fetch(`${svc.base}/images/generations`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${svc.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: svc.model, prompt, size: sizeValue, n }),
      });
    } catch (err) {
      await logError(env, 'image_text', 0, `Could not reach ${svc.name}: ${err && err.message}`);
      fail(502, 'The image service could not be reached. You were not charged.');
    }
    if (!res.ok) {
      const text = await res.text();
      await logError(env, 'image_text', res.status, `${svc.name}: ${text.slice(0, 600)} | model=${svc.model} size=${sizeValue} n=${n}`);
      fail(502, `The image service returned an error (${res.status}). You were not charged. Please try again.`);
    }
    return readImages(res, env, 'image_text', svc);
  });
}

function buildTextPrompt(userPrompt) {
  return (
    'Create a high-quality, professional, realistic image for an online shop, exactly as described below. ' +
    'If it asks for text on the image, write that text exactly as given, with the same characters and numbers. ' +
    'Description: ' + userPrompt
  );
}

// Text-only picture. With a logo, the logo is sent as the only image and the scene is drawn from scratch.
async function runTextGeneration(env, prompt, logo, sizeValue, n) {
  if (logo) {
    const withLogo =
      prompt + ' The attached image is only the shop logo, not the product: create the whole scene from scratch ' +
      'and place this logo small and clean in one corner, without changing it.';
    return callImageApi(env, [logo], withLogo, sizeValue, n);
  }
  return callTextImageApi(env, prompt, sizeValue, n);
}

async function readObject(env, key) {
  const obj = await env.BUCKET.get(key);
  if (!obj) fail(404, 'The original photo is no longer available.');
  return {
    key,
    bytes: new Uint8Array(await obj.arrayBuffer()),
    type: (obj.httpMetadata && obj.httpMetadata.contentType) || 'image/png',
    name: key.split('/').pop() + '.png',
  };
}

const NOT_ENOUGH = 'You do not have enough credits. Buy a pack to continue.';

// Charges `amount` credits in one step, or fails without charging. Every paid action calls this
// BEFORE the slow image call, so parallel requests cannot spend the same credit twice.
async function charge(env, userId, amount, message = NOT_ENOUGH) {
  const row = await env.DB.prepare(
    'UPDATE users SET credits = credits - ? WHERE id = ? AND credits >= ? RETURNING credits'
  )
    .bind(amount, userId, amount)
    .first();
  if (!row) fail(402, message);
  return row.credits;
}

// Gives credits back after a failed or partly failed attempt.
async function refund(env, userId, amount) {
  if (amount > 0) {
    await env.DB.prepare('UPDATE users SET credits = credits + ? WHERE id = ?').bind(amount, userId).run();
  }
}

async function getCredits(env, userId) {
  const row = await env.DB.prepare('SELECT credits FROM users WHERE id = ?').bind(userId).first();
  return row ? row.credits : 0;
}

// Free retries are earned by buying: 1 for every FREE_RETRY_PER_CREDITS credits bought, and never
// more than FREE_RETRIES in any 12 hours. Accounts that never bought get none. Admins are not limited.
const FREE_RETRY_PER_CREDITS = 5;
async function freeRetriesEarned(env, userId) {
  const row = await env.DB.prepare(
    `SELECT u.is_admin AS admin,
            (SELECT COALESCE(SUM(credits), 0) FROM payments WHERE user_id = u.id AND status = 'approved') AS bought,
            (SELECT COUNT(*) FROM generations WHERE user_id = u.id AND free_retry = 1) AS used
       FROM users u WHERE u.id = ?`
  ).bind(userId).first();
  if (!row) return { earned: 0, used: 0 };
  if (row.admin) return { earned: 1e9, used: row.used };
  return { earned: Math.floor(row.bought / FREE_RETRY_PER_CREDITS), used: row.used };
}

// Holds one free retry by inserting a 'pending' row, but only while fewer than FREE_RETRIES are
// used in the window and the customer still has earned retries left. It is one statement, so parallel requests cannot share a free retry.
// Returns the reserved row id, or null when no free retry is left.
async function reserveFreeRetry(env, userId, gen) {
  const id = crypto.randomUUID();
  const now = Date.now();
  const { earned } = await freeRetriesEarned(env, userId);
  const row = await env.DB.prepare(
    `INSERT INTO generations (id, user_id, batch_id, parent_id, kind, free_retry, style, size, status, created_at)
     SELECT ?, ?, ?, ?, 'retry', 1, ?, ?, 'pending', ?
      WHERE (SELECT COUNT(*) FROM generations
              WHERE user_id = ? AND free_retry = 1 AND created_at > ?) < ?
        AND (SELECT COUNT(*) FROM generations WHERE user_id = ? AND free_retry = 1) < ?
        AND NOT EXISTS (SELECT 1 FROM generations
                         WHERE user_id = ? AND parent_id = ? AND status = 'pending' AND created_at > ?)
     RETURNING id`
  )
    .bind(id, userId, gen.batch_id || gen.id, gen.id, gen.style, gen.size, now,
      userId, now - FREE_RETRY_WINDOW_MS, FREE_RETRIES, userId, earned, userId, gen.id, now - HOLD_MS)
    .first();
  return row ? id : null;
}

// One change at a time per picture. A 'pending' row marks a picture as busy for HOLD_MS: a second edit
// or retry of the same picture is refused (and not charged) while the first is still being made, for
// example when the customer taps Apply again because it seems slow, or the phone lost the connection.
const HOLD_MS = 4 * 60 * 1000;
const BUSY_MSG = 'This picture is already being changed. It takes about a minute: the new one will appear in your pictures, no need to try again.';

async function holdPicture(env, userId, gen, kind) {
  const id = crypto.randomUUID();
  const now = Date.now();
  const row = await env.DB.prepare(
    `INSERT INTO generations (id, user_id, batch_id, parent_id, kind, free_retry, style, size, status, created_at)
     SELECT ?, ?, ?, ?, ?, 0, ?, ?, 'pending', ?
      WHERE NOT EXISTS (SELECT 1 FROM generations
                         WHERE user_id = ? AND parent_id = ? AND status = 'pending' AND created_at > ?)
     RETURNING id`
  )
    .bind(id, userId, gen.batch_id || gen.id, gen.id, kind, gen.style, gen.size, now, userId, gen.id, now - HOLD_MS)
    .first();
  if (!row) fail(409, BUSY_MSG);
  return id;
}

async function releaseHold(env, id) {
  if (id) await env.DB.prepare("DELETE FROM generations WHERE id = ? AND status = 'pending'").bind(id).run();
}

async function freeRetriesLeft(env, userId) {
  const row = await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM generations WHERE user_id = ? AND free_retry = 1 AND created_at > ?'
  )
    .bind(userId, Date.now() - FREE_RETRY_WINDOW_MS)
    .first();
  const inWindow = Math.max(0, FREE_RETRIES - ((row && row.n) || 0));
  const { earned, used } = await freeRetriesEarned(env, userId);
  return Math.max(0, Math.min(inWindow, earned - used));
}

async function getBrandKit(env, userId) {
  return env.DB.prepare('SELECT shop_name, colors, logo_key FROM brand_kits WHERE user_id = ?')
    .bind(userId)
    .first();
}

function itemFromRow(r) {
  return {
    id: r.id,
    batch_id: r.batch_id || r.id,
    kind: r.kind || 'new',
    style: r.style,
    size: r.size || 'square',
    status: r.status,
    created_at: r.created_at,
    input_key: r.input_key || null,
    input_url: r.input_key ? `/files/${r.input_key}` : null,
    output_url: `/files/${r.output_key}`,
    input_preview_url: r.input_key ? `/files/p/${r.input_key}` : null,
    preview_url: `/files/p/${r.output_key}`,
  };
}

async function saveOutputs(env, user, outputs, meta) {
  const now = Date.now();
  const items = [];
  for (let i = 0; i < outputs.length; i++) {
    const id = crypto.randomUUID();
    const outputKey = `outputs/${id}.png`;
    await env.BUCKET.put(outputKey, outputs[i], { httpMetadata: { contentType: 'image/png' } });
    const row = {
      id,
      user_id: user.id,
      batch_id: meta.batchId,
      parent_id: meta.parentId || null,
      kind: meta.kind,
      free_retry: meta.freeRetry ? 1 : 0,
      style: meta.style,
      size: meta.size,
      input_key: meta.inputKey,
      source_key: meta.sourceKey,
      logo_key: meta.logoKey || null,
      output_key: outputKey,
      prompt: meta.prompt,
      status: 'done',
      created_at: now + i,
    };
    if (i === 0 && meta.reservedId) {
      // Fill in the free-retry row that reserveFreeRetry() already holds.
      row.id = meta.reservedId;
      await env.DB.prepare(
        `UPDATE generations SET input_key = ?, source_key = ?, logo_key = ?, output_key = ?, prompt = ?,
           status = 'done', created_at = ? WHERE id = ? AND user_id = ?`
      )
        .bind(row.input_key, row.source_key, row.logo_key, row.output_key, row.prompt, row.created_at,
          row.id, row.user_id)
        .run();
      items.push(itemFromRow(row));
      continue;
    }
    await env.DB.prepare(
      `INSERT INTO generations (id, user_id, batch_id, parent_id, kind, free_retry, style, size,
         input_key, source_key, logo_key, output_key, prompt, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        row.id, row.user_id, row.batch_id, row.parent_id, row.kind, row.free_retry, row.style, row.size,
        row.input_key, row.source_key, row.logo_key, row.output_key, row.prompt, row.status, row.created_at
      )
      .run();
    items.push(itemFromRow(row));
  }
  return items;
}

async function generate(request, env) {
  const user = await requireUser(request, env);

  const form = await request.formData();
  if (String(form.get('style') || '') === 'free') return generateFree(env, user, form);
  const file = form.get('image');
  const style = String(form.get('style') || '');
  const text = style === 'ad' ? String(form.get('text') || '').trim().slice(0, 300) : '';
  const sizeName = String(form.get('size') || 'square');
  const userPrompt = PROMPT_MODES.includes(style) ? String(form.get('prompt') || '').trim().slice(0, 1000) : '';
  const count = Math.min(MAX_VERSIONS, Math.max(1, parseInt(form.get('count') || '1', 10) || 1));
  const useCutout = form.get('cutout') === '1';
  const useBrand = form.get('brand') === '1';

  const hasPhoto = file instanceof File && file.size > 0;
  if (!hasPhoto) return generateFromText(env, user, form, sizeName, count, useBrand);
  if (!IMAGE_TYPES.includes(file.type)) fail(400, 'Use a JPG, PNG or WebP image.');
  if (file.size > MAX_BYTES) fail(413, 'The image must be 8 MB or smaller.');
  if (!Object.prototype.hasOwnProperty.call(STYLES, style) && !PROMPT_MODES.includes(style)) {
    fail(400, 'Please choose a valid style.');
  }
  if (PROMPT_MODES.includes(style) && userPrompt.length < 5) fail(400, 'Please describe the picture you want.');
  if (!Object.prototype.hasOwnProperty.call(SIZES, sizeName)) fail(400, 'Please choose a valid size.');

  // The cutout is a separate image call, so it costs 1 extra credit.
  const cost = count + (useCutout ? CUTOUT_COST : 0);
  await charge(env, user.id, cost);

  const batchId = crypto.randomUUID();
  const inputKey = `inputs/${batchId}`;
  let sourceKey = inputKey;
  let used = 0;
  let items;
  try {
    const original = { key: inputKey, bytes: new Uint8Array(await file.arrayBuffer()), type: file.type, name: file.name || 'product.png' };
    await env.BUCKET.put(inputKey, original.bytes, { httpMetadata: { contentType: file.type } });

    // Optional clean cutout first. If it fails, quietly use the original photo (and its credit is refunded below).
    let source = original;
    if (useCutout) {
      try {
        const [cut] = await callImageApi(env, [original], CUTOUT_PROMPT, '1024x1024', 1);
        sourceKey = `inputs/${batchId}-cut`;
        await env.BUCKET.put(sourceKey, cut, { httpMetadata: { contentType: 'image/png' } });
        source = { key: sourceKey, bytes: cut, type: 'image/png', name: 'product.png' };
        used += CUTOUT_COST;
      } catch (err) {
        sourceKey = inputKey;
        console.error('Cutout failed, using original', err && err.message);
      }
    }

    const images = [source];
    let prompt = buildPrompt(style, text, userPrompt);
    let logoKey = null;
    if (useBrand) {
      const kit = await getBrandKit(env, user.id);
      const logo = await loadLogo(env, kit && kit.logo_key);
      if (logo) {
        images.push(logo);
        logoKey = kit.logo_key;
      }
      prompt += brandPrompt(kit, !!logoKey);
    }

    const outputs = (await callImageApi(env, images, prompt, SIZES[sizeName], count)).slice(0, count);
    items = await saveOutputs(env, user, outputs, {
      batchId, kind: 'new', style, size: sizeName, inputKey, sourceKey, logoKey, prompt,
    });
    used += outputs.length;
  } catch (err) {
    await refund(env, user.id, cost);
    await env.BUCKET.delete(inputKey);
    if (sourceKey !== inputKey) await env.BUCKET.delete(sourceKey);
    throw err;
  }
  // The service may return fewer versions than asked for, or the cutout may have failed.
  await refund(env, user.id, cost - used);

  return json({ items, credits: await getCredits(env, user.id), free_retries_left: await freeRetriesLeft(env, user.id) }, 201);
}

async function loadLogo(env, key) {
  if (!key) return null;
  const obj = await env.BUCKET.get(key);
  if (!obj) return null;
  return {
    key,
    bytes: new Uint8Array(await obj.arrayBuffer()),
    type: (obj.httpMetadata && obj.httpMetadata.contentType) || 'image/png',
    name: 'logo.png',
  };
}

async function generateFromText(env, user, form, sizeName, count, useBrand) {
  const userPrompt = String(form.get('prompt') || '').trim().slice(0, 1000);
  if (userPrompt.length < 5) fail(400, 'Upload a product photo, or describe the picture you want.');
  if (!Object.prototype.hasOwnProperty.call(SIZES, sizeName)) fail(400, 'Please choose a valid size.');

  await charge(env, user.id, count);
  let items;
  try {
    let prompt = buildTextPrompt(userPrompt);
    let logo = null;
    let logoKey = null;
    if (useBrand) {
      const kit = await getBrandKit(env, user.id);
      logo = await loadLogo(env, kit && kit.logo_key);
      if (logo) logoKey = kit.logo_key;
      prompt += brandPrompt(kit, false);
    }

    const outputs = (await runTextGeneration(env, prompt, logo, SIZES[sizeName], count)).slice(0, count);
    items = await saveOutputs(env, user, outputs, {
      batchId: crypto.randomUUID(), kind: 'new', style: 'text', size: sizeName,
      inputKey: null, sourceKey: null, logoKey, prompt,
    });
  } catch (err) {
    await refund(env, user.id, count);
    throw err;
  }
  await refund(env, user.id, count - items.length);
  return json({ items, credits: await getCredits(env, user.id), free_retries_left: await freeRetriesLeft(env, user.id) }, 201);
}

// ---------- Create anything (free prompt, optional reference images) ----------

const FREE_MAX_REFS = 4;
// Llama Guard 3 categories that block a "Create anything" request: violent, non-violent and sex crimes,
// child exploitation, defamation, weapons of mass harm, hate, self-harm and sexual content.
const BLOCKED_CATEGORIES = ['S1', 'S2', 'S3', 'S4', 'S5', 'S9', 'S10', 'S11', 'S12'];

// Fails with 400 if the text asks for something we do not make. If the check itself cannot run,
// the request is refused too (a safety check that silently lets everything through is no check).
async function checkSafe(env, text) {
  if (!env.AI) fail(503, 'This feature is not available right now.');
  let out;
  try {
    out = await env.AI.run('@cf/meta/llama-guard-3-8b', { messages: [{ role: 'user', content: text }] });
  } catch (err) {
    console.error('Safety check failed', err && err.message);
    fail(503, 'We could not check this request right now. Please try again in a minute.');
  }
  const r = out && out.response;
  let safe;
  let categories = [];
  if (r && typeof r === 'object') {
    safe = r.safe !== false;
    categories = (r.categories || []).map(String);
  } else {
    const txt = String(r || '').trim().toLowerCase();
    safe = !txt.startsWith('unsafe');
    categories = (txt.match(/s\d+/g) || []).map((c) => c.toUpperCase());
  }
  if (safe) return;
  const blocked = categories.length === 0 || categories.some((c) => BLOCKED_CATEGORIES.includes(c));
  if (blocked) {
    console.log('Blocked prompt', categories.join(','));
    fail(400, 'Sorry, we cannot make this picture. Please describe something else.');
  }
}

async function generateFree(env, user, form) {
  const prompt = String(form.get('prompt') || '').trim().slice(0, 1000);
  const sizeName = String(form.get('size') || 'square');
  const count = Math.min(MAX_VERSIONS, Math.max(1, parseInt(form.get('count') || '1', 10) || 1));
  if (prompt.length < 3) fail(400, 'Please describe the picture you want.');
  if (!Object.prototype.hasOwnProperty.call(SIZES, sizeName)) fail(400, 'Please choose a valid size.');
  const files = form.getAll('image').filter((f) => f instanceof File && f.size > 0);
  if (files.length > FREE_MAX_REFS) fail(400, `You can add up to ${FREE_MAX_REFS} reference images.`);
  for (const f of files) {
    if (!IMAGE_TYPES.includes(f.type)) fail(400, 'Use JPG, PNG or WebP images.');
    if (f.size > MAX_BYTES) fail(413, 'Each image must be 8 MB or smaller.');
  }

  await checkSafe(env, prompt);
  await charge(env, user.id, count);

  const batchId = crypto.randomUUID();
  const keys = [];
  let items;
  try {
    const images = [];
    for (let i = 0; i < files.length; i++) {
      const bytes = new Uint8Array(await files[i].arrayBuffer());
      const key = `inputs/${batchId}-${i}`;
      await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: files[i].type } });
      keys.push(key);
      images.push({ key, bytes, type: files[i].type, name: files[i].name || `ref-${i}.png` });
    }
    const outputs = (images.length
      ? await callImageApi(env, images, prompt, SIZES[sizeName], count)
      : await callTextImageApi(env, prompt, SIZES[sizeName], count)).slice(0, count);
    items = await saveOutputs(env, user, outputs, {
      batchId, kind: 'new', style: 'free', size: sizeName,
      inputKey: keys[0] || null, sourceKey: keys.length ? keys.join(',') : null, logoKey: null, prompt,
    });
  } catch (err) {
    await refund(env, user.id, count);
    for (const key of keys) await env.BUCKET.delete(key);
    throw err;
  }
  await refund(env, user.id, count - items.length);
  return json({ items, credits: await getCredits(env, user.id), free_retries_left: await freeRetriesLeft(env, user.id) }, 201);
}

async function loadOwnGeneration(env, userId, id) {
  const row = await env.DB.prepare("SELECT * FROM generations WHERE id = ? AND user_id = ? AND status = 'done'")
    .bind(id, userId)
    .first();
  if (!row) fail(404, 'Picture not found.');
  return row;
}

// Delete one of the customer's own pictures for good: the picture and, when no other picture of
// theirs still uses it, the photo they uploaded for it. The brand logo is never deleted here.
async function deleteGeneration(request, env, id) {
  const user = await requireUser(request, env);
  const gen = await env.DB.prepare('SELECT * FROM generations WHERE id = ? AND user_id = ?').bind(id, user.id).first();
  if (!gen) fail(404, 'Picture not found.');
  await removeGeneration(env, gen);
  return json({ ok: true });
}

// Admin: delete any customer's picture (for example one that breaks the rules).
async function adminDeletePicture(request, env, id) {
  const admin = await requireAdmin(request, env);
  const gen = await env.DB.prepare('SELECT * FROM generations WHERE id = ?').bind(id).first();
  if (!gen) fail(404, 'Picture not found.');
  await removeGeneration(env, gen);
  await env.DB.prepare('INSERT INTO admin_actions (created_at, admin_id, action, target_user, detail) VALUES (?, ?, ?, ?, ?)')
    .bind(Date.now(), admin.id, 'delete_picture', gen.user_id, `deleted picture ${gen.id}`).run();
  return json({ ok: true });
}

async function removeGeneration(env, gen) {
  const user = { id: gen.user_id };
  await env.DB.prepare('DELETE FROM generations WHERE id = ?').bind(gen.id).run();
  await forgetFavorite(env, gen.id);

  // The picture is gone from the account at this point. Removing its files is best effort: a
  // failure is logged for the admin page and does not turn the delete into an error.
  const keys = new Set([gen.output_key, gen.input_key, ...String(gen.source_key || '').split(',')].filter(Boolean));
  for (const key of keys) {
    try {
      const stillUsed = await env.DB.prepare(
        `SELECT 1 FROM generations WHERE user_id = ?
           AND (input_key = ? OR output_key = ? OR instr(',' || IFNULL(source_key, '') || ',', ?) > 0) LIMIT 1`
      ).bind(user.id, key, key, `,${key},`).first();
      if (!stillUsed) await env.BUCKET.delete([key, `previews/${key}.jpg`]);
    } catch (err) {
      await logError(env, 'delete_file', 0, `${key}: ${err && err.message ? err.message : err}`);
    }
  }
}

// Same photo, same settings, new attempt. Free up to FREE_RETRIES times every 12 hours, then 1 credit.
async function retryGeneration(request, env, id) {
  const user = await requireUser(request, env);
  const gen = await loadOwnGeneration(env, user.id, id);

  // Reserve a free retry, or hold the picture and take 1 credit, BEFORE calling the image service.
  // Either way a 'pending' row marks the picture as busy, so a second tap is refused without charge.
  let reservedId = await reserveFreeRetry(env, user.id, gen);
  const isFree = !!reservedId;
  if (!isFree) {
    reservedId = await holdPicture(env, user.id, gen, 'retry');
    try {
      await charge(env, user.id, 1, 'No free retries left and no credits. Buy a pack to continue.');
    } catch (err) {
      await releaseHold(env, reservedId);
      throw err;
    }
  }

  let items;
  try {
    let outputs;
    const sizeValue = SIZES[gen.size] || SIZES.square;
    if (!gen.source_key && !gen.input_key) {
      outputs = await runTextGeneration(env, gen.prompt, await loadLogo(env, gen.logo_key), sizeValue, 1);
    } else {
      // "Create anything" pictures can have several reference images, stored comma-separated.
      const keys = String(gen.source_key || gen.input_key).split(',');
      const images = [];
      for (const key of keys) images.push(await readObject(env, key));
      const logo = await loadLogo(env, gen.logo_key);
      if (logo) images.push(logo);
      outputs = await callImageApi(env, images, gen.prompt, sizeValue, 1);
    }

    items = await saveOutputs(env, user, outputs.slice(0, 1), {
      reservedId,
      batchId: gen.batch_id || gen.id,
      parentId: gen.id,
      kind: 'retry',
      freeRetry: isFree,
      style: gen.style,
      size: gen.size,
      inputKey: gen.input_key,
      sourceKey: gen.source_key || gen.input_key,
      logoKey: gen.logo_key,
      prompt: gen.prompt,
    });
  } catch (err) {
    // Give the free retry or the credit back, and free the picture.
    await releaseHold(env, reservedId);
    if (!isFree) await refund(env, user.id, 1);
    throw err;
  }
  return json({
    items,
    credits: await getCredits(env, user.id),
    free_retries_left: await freeRetriesLeft(env, user.id),
    free: isFree,
  }, 201);
}

// "Change this": edit a finished picture with a short instruction. Costs 1 credit.
async function editGeneration(request, env, id) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const instruction = String(body.instruction || '').trim().slice(0, 500);
  if (instruction.length < 3) fail(400, 'Please write what you want to change.');

  const gen = await loadOwnGeneration(env, user.id, id);
  const isFree = gen.style === 'free';
  if (isFree) await checkSafe(env, instruction);
  const prompt = isFree
    ? 'Edit this image. Change only this: ' + instruction +
      '. Keep everything else as it is unless the change asks otherwise. If the change asks for text, write it exactly as given.'
    : 'Edit this product photo. Change only this: ' + instruction +
      '. Keep the product itself identical (same shape, colors, labels and details) and keep everything else ' +
      'as it is unless the change asks otherwise. If the change asks for text, write it exactly as given.';

  // Hold the picture first: a second tap on Apply while this one runs is refused and costs nothing.
  const holdId = await holdPicture(env, user.id, gen, 'edit');
  try {
    await charge(env, user.id, 1);
  } catch (err) {
    await releaseHold(env, holdId);
    throw err;
  }
  let items;
  try {
    const outputs = await callImageApi(env, [await readObject(env, gen.output_key)], prompt, SIZES[gen.size] || SIZES.square, 1);
    items = await saveOutputs(env, user, outputs.slice(0, 1), {
      reservedId: holdId,
      batchId: gen.batch_id || gen.id,
      parentId: gen.id,
      kind: 'edit',
      style: gen.style,
      size: gen.size,
      inputKey: gen.output_key,
      sourceKey: gen.output_key,
      logoKey: null,
      prompt,
    });
  } catch (err) {
    await releaseHold(env, holdId);
    await refund(env, user.id, 1);
    throw err;
  }
  return json({ items, credits: await getCredits(env, user.id), free_retries_left: await freeRetriesLeft(env, user.id) }, 201);
}

// Changes still being made for this customer (edits and retries), so the studio can show them after a reload.
async function listPending(request, env) {
  const user = await requireUser(request, env);
  const rows = await env.DB.prepare(
    `SELECT parent_id, kind, created_at FROM generations
      WHERE user_id = ? AND status = 'pending' AND parent_id IS NOT NULL AND created_at > ? ORDER BY created_at DESC LIMIT 5`
  ).bind(user.id, Date.now() - HOLD_MS).all();
  return json(rows.results);
}

async function listGenerations(request, env) {
  const user = await requireUser(request, env);
  const [rows, favs] = await Promise.all([
    env.DB.prepare(
      `SELECT id, batch_id, kind, style, size, input_key, output_key, status, created_at
         FROM generations WHERE user_id = ? AND status = 'done' ORDER BY created_at DESC LIMIT ${GALLERY_MAX}`
    )
      .bind(user.id)
      .all(),
    favoriteIds(env, user.id),
  ]);
  return json(rows.results.map((r) => ({ ...itemFromRow(r), fav: favs.has(r.id) })));
}

// ---------- Favorites: the heart on a picture or a video ----------
const GALLERY_MAX = 120;   // pictures shown in "My pictures"

let favoritesReady = false;
async function ensureFavorites(env) {
  if (favoritesReady) return;
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS favorites (user_id INTEGER NOT NULL, item_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, item_id))'
  ).run();
  favoritesReady = true;
}

async function favoriteIds(env, userId) {
  await ensureFavorites(env);
  const rows = await env.DB.prepare('SELECT item_id FROM favorites WHERE user_id = ?').bind(userId).all();
  return new Set(rows.results.map((r) => r.item_id));
}

async function setFavorite(request, env, id, on) {
  const user = await requireUser(request, env);
  await ensureFavorites(env);
  if (on) {
    await ensureVideoTables(env);
    const own = (await env.DB.prepare("SELECT 1 AS ok FROM generations WHERE id = ? AND user_id = ? AND status = 'done'").bind(id, user.id).first())
      || (await env.DB.prepare('SELECT 1 AS ok FROM videos WHERE id = ? AND user_id = ?').bind(id, user.id).first());
    if (!own) fail(404, 'Not found.');
    await env.DB.prepare('INSERT OR IGNORE INTO favorites (user_id, item_id, created_at) VALUES (?, ?, ?)').bind(user.id, id, Date.now()).run();
  } else {
    await env.DB.prepare('DELETE FROM favorites WHERE user_id = ? AND item_id = ?').bind(user.id, id).run();
  }
  return json({ ok: true, fav: on });
}

async function forgetFavorite(env, id) {
  try {
    await ensureFavorites(env);
    await env.DB.prepare('DELETE FROM favorites WHERE item_id = ?').bind(id).run();
  } catch (err) { /* not important: the heart of a deleted item is never shown */ }
}

// ---------- Improve my description (Cloudflare Workers AI) ----------

async function improvePrompt(request, env) {
  await requireUser(request, env);
  const body = await readJson(request);
  const input = String(body.prompt || '').trim().slice(0, 600);
  if (input.length < 2) fail(400, 'Write a few words first.');
  if (!env.AI) fail(503, 'This feature is not available right now.');

  const system = body.mode === 'free'
    ? 'You improve short descriptions for an AI image generator. Rewrite the user text as one rich, concrete ' +
      'image description (40 to 80 words): subject, style, setting, colors, light, mood and composition. Keep the ' +
      "user's idea and any text they want written on the image exactly as given, in quotes. Answer in the same " +
      'language as the user text. Reply with the description only, no title, no quotes around it, no notes.'
    : body.mode === 'video'
      ? 'You improve short descriptions for an AI video generator. Rewrite the user text as one rich, concrete ' +
        'video description (40 to 80 words): the subject, the setting, what happens and moves during the clip, light ' +
        'and mood. Do not describe camera moves. Keep any text the user wants shown exactly as given, in quotes. ' +
        'Answer in the same language as the user text. Reply with the description only, no title, no quotes around it, no notes.'
      : null;

  let result;
  try {
    result = await env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
      messages: [
        {
          role: 'system',
          content: system ||
            'You improve short descriptions for an AI product-photo generator. Rewrite the user text as one ' +
            'rich, concrete scene description (40 to 80 words): where the product is, background, surface, ' +
            'props, light, mood and camera angle. Keep any text the user wants written on the image exactly ' +
            'as given, in quotes. Never describe changes to the product itself. Answer in the same language ' +
            'as the user text. Reply with the description only, no title, no quotes around it, no notes.',
        },
        { role: 'user', content: input },
      ],
      max_tokens: 220,
    });
  } catch (err) {
    console.error('Improve prompt failed', err && err.message);
    fail(502, 'Could not improve the description right now. Please try again.');
  }
  const text = String((result && result.response) || '').trim().replace(/^["'«“]+|["'»”]+$/g, '');
  if (!text) fail(502, 'Could not improve the description right now. Please try again.');
  return json({ prompt: text.slice(0, 1000) });
}

// ---------- Saved settings (presets) ----------

async function listPresets(request, env) {
  const user = await requireUser(request, env);
  const rows = await env.DB.prepare('SELECT id, name, data FROM presets WHERE user_id = ? ORDER BY created_at DESC')
    .bind(user.id)
    .all();
  return json(rows.results.map((r) => ({ id: r.id, name: r.name, data: JSON.parse(r.data) })));
}

async function createPreset(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const name = String(body.name || '').trim().slice(0, 40);
  if (!name) fail(400, 'Please give these settings a name.');
  const data = JSON.stringify(body.data || {});
  if (data.length > 4000) fail(400, 'These settings are too long to save.');
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM presets WHERE user_id = ?').bind(user.id).first();
  if (count && count.n >= 20) fail(400, 'You can save up to 20 settings. Delete one first.');
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO presets (id, user_id, name, data, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, user.id, name, data, Date.now())
    .run();
  return json({ id, name, data: JSON.parse(data) }, 201);
}

async function deletePreset(request, env, id) {
  const user = await requireUser(request, env);
  await env.DB.prepare('DELETE FROM presets WHERE id = ? AND user_id = ?').bind(id, user.id).run();
  return json({ ok: true });
}

// ---------- Brand kit ----------

async function getBrand(request, env) {
  const user = await requireUser(request, env);
  const kit = await getBrandKit(env, user.id);
  return json({
    shop_name: (kit && kit.shop_name) || '',
    colors: (kit && kit.colors) || '',
    logo_url: kit && kit.logo_key ? `/files/${kit.logo_key}` : null,
  });
}

async function saveBrand(request, env) {
  const user = await requireUser(request, env);
  const form = await request.formData();
  const shopName = String(form.get('shop_name') || '').trim().slice(0, 60);
  const colors = String(form.get('colors') || '')
    .split(',')
    .map((c) => c.trim())
    .filter((c) => /^#[0-9a-fA-F]{6}$/.test(c))
    .slice(0, 3)
    .join(', ');
  const logo = form.get('logo');
  const removeLogo = form.get('remove_logo') === '1';

  const current = await getBrandKit(env, user.id);
  let logoKey = (current && current.logo_key) || null;

  if (logo instanceof File && logo.size > 0) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(logo.type)) fail(400, 'Logo must be PNG, JPG or WebP.');
    if (logo.size > 2 * 1024 * 1024) fail(413, 'Logo must be 2 MB or smaller.');
    const newKey = `logos/${crypto.randomUUID()}`;
    await env.BUCKET.put(newKey, await logo.arrayBuffer(), { httpMetadata: { contentType: logo.type } });
    logoKey = newKey;
  } else if (removeLogo) {
    logoKey = null;
  }

  await env.DB.prepare(
    `INSERT INTO brand_kits (user_id, shop_name, colors, logo_key, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET shop_name = excluded.shop_name, colors = excluded.colors,
       logo_key = excluded.logo_key, updated_at = excluded.updated_at`
  )
    .bind(user.id, shopName, colors, logoKey, Date.now())
    .run();

  return json({ shop_name: shopName, colors, logo_url: logoKey ? `/files/${logoKey}` : null });
}

// ---------- Private files ----------

// Small JPEG copy (up to 1024 px wide) of a picture, for showing in the app. Made once by
// Cloudflare Images the first time it is asked for, then kept in R2. Download still gives the original.
async function servePreview(request, env, key) {
  await checkFileAccess(request, env, key);
  const previewKey = `previews/${key}.jpg`;
  const headers = {
    'Content-Type': 'image/jpeg',
    'Cache-Control': 'private, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  };
  const saved = await env.BUCKET.get(previewKey);
  if (saved) {
    return new Response(saved.body, { headers: { ...headers, 'Content-Type': (saved.httpMetadata && saved.httpMetadata.contentType) || 'image/jpeg' } });
  }

  const original = await env.BUCKET.get(key);
  if (!original) fail(404, 'Not found.');
  if (env.IMAGES) {
    try {
      const out = await env.IMAGES.input(original.body)
        .transform({ width: 1024, fit: 'scale-down' })
        .output({ format: 'image/jpeg', quality: 82 });
      const bytes = await out.response().arrayBuffer();
      if (bytes.byteLength < original.size) {
        await env.BUCKET.put(previewKey, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
        return new Response(bytes, { headers });
      }
      // Simple graphics can be smaller as PNG; then the "preview" is just the original.
      const copy = await (await env.BUCKET.get(key)).arrayBuffer();
      const type = (original.httpMetadata && original.httpMetadata.contentType) || 'image/png';
      await env.BUCKET.put(previewKey, copy, { httpMetadata: { contentType: type } });
      return new Response(copy, { headers: { ...headers, 'Content-Type': type } });
    } catch (err) {
      await logError(env, 'preview', 0, `Preview of ${key} failed: ${err && err.message}`);
    }
  }
  // No preview possible (binding missing or monthly free limit reached): send the original.
  const again = await env.BUCKET.get(key);
  return new Response(again.body, {
    headers: { ...headers, 'Content-Type': (again.httpMetadata && again.httpMetadata.contentType) || 'image/png', 'Cache-Control': 'private, no-store' },
  });
}

async function serveFile(request, env, key) {
  await checkFileAccess(request, env, key);
  const object = await env.BUCKET.get(key);
  if (!object) fail(404, 'Not found.');

  return new Response(object.body, {
    headers: {
      'Content-Type': (object.httpMetadata && object.httpMetadata.contentType) || 'application/octet-stream',
      // File names are unique and never reused, so the phone may keep them. 'private' keeps them out of shared caches.
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

// The signed-in customer may see their own pictures, receipts and logo; the admin may see all.
async function checkFileAccess(request, env, key) {
  const user = await requireUser(request, env);

  let allowed = !!user.is_admin;
  if (!allowed) {
    const generation = await env.DB.prepare(
      'SELECT 1 FROM generations WHERE user_id = ? AND (input_key = ? OR output_key = ?)'
    )
      .bind(user.id, key, key)
      .first();
    const receipt = await env.DB.prepare('SELECT 1 FROM payments WHERE user_id = ? AND receipt_key = ?')
      .bind(user.id, key)
      .first();
    const logo = await env.DB.prepare('SELECT 1 FROM brand_kits WHERE user_id = ? AND logo_key = ?')
      .bind(user.id, key)
      .first();
    allowed = !!(generation || receipt || logo);
  }
  if (!allowed) fail(404, 'Not found.');
}

// ---------- Payments ----------

// ---------- Chargily Pay (EDAHABIA / CIB) ----------

// Creates a Chargily checkout for a pack and returns the payment page address.
async function createCheckout(request, env, url) {
  const user = await requireUser(request, env);
  if (!env.CHARGILY_SECRET_KEY) fail(503, 'Online payment is not set up yet. Please try again later.');
  const body = await readJson(request);
  const pack = PACKS.find((p) => p.id === String(body.pack || ''));
  if (!pack) fail(400, 'Please choose a credit pack.');
  const locale = ['ar', 'fr', 'en'].includes(body.locale) ? body.locale : 'ar';

  const id = crypto.randomUUID();
  const origin = url.origin;
  await env.DB.prepare(
    `INSERT INTO payments (id, user_id, pack, amount_dzd, credits, method, receipt_key, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'chargily', '', 'pending', ?)`
  )
    .bind(id, user.id, pack.id, pack.dzd, pack.credits, Date.now())
    .run();

  let res;
  try {
    res = await fetch(`${env.CHARGILY_API_BASE || CHARGILY_LIVE}/checkouts`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.CHARGILY_SECRET_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: pack.dzd,
        currency: 'dzd',
        success_url: `${origin}/buy.html?paid=${id}`,
        failure_url: `${origin}/buy.html?failed=${id}`,
        webhook_endpoint: `${origin}/api/chargily/webhook`,
        description: `Lamsa Studio - ${pack.credits} credits`,
        locale,
        chargily_pay_fees_allocation: 'merchant',
        metadata: { payment_id: id, user_id: String(user.id) },
      }),
    });
  } catch {
    await env.DB.prepare("UPDATE payments SET status = 'rejected' WHERE id = ?").bind(id).run();
    fail(502, 'Could not reach the payment service. Please try again.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.checkout_url) {
    console.error('Chargily error', res.status, JSON.stringify(data).slice(0, 300));
    await env.DB.prepare("UPDATE payments SET status = 'rejected' WHERE id = ?").bind(id).run();
    fail(502, 'The payment service refused the request. Please try again.');
  }
  await env.DB.prepare('UPDATE payments SET checkout_id = ? WHERE id = ?').bind(data.id, id).run();
  return json({ checkout_url: data.checkout_url, payment_id: id }, 201);
}

async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}

// Chargily calls this when a payment is paid, failed or canceled. Credits are added only for a
// correctly signed "checkout.paid" event whose amount matches, and only once per payment.
async function chargilyWebhook(request, env) {
  const raw = await request.text();
  const signature = (request.headers.get('signature') || '').trim().toLowerCase();
  if (!env.CHARGILY_SECRET_KEY || !signature) return new Response('Bad signature', { status: 403 });
  const expected = await hmacHex(env.CHARGILY_SECRET_KEY, raw);
  if (!safeEqual(signature, expected)) return new Response('Bad signature', { status: 403 });

  let event;
  try { event = JSON.parse(raw); } catch { return new Response('Bad body', { status: 400 }); }
  const checkout = (event && event.data) || {};
  const meta = checkout.metadata || {};
  const payment = await env.DB.prepare('SELECT * FROM payments WHERE checkout_id = ? OR id = ? LIMIT 1')
    .bind(String(checkout.id || ''), String(meta.payment_id || ''))
    .first();
  if (!payment) return new Response('OK', { status: 200 });

  if (event.type === 'checkout.paid' && checkout.status === 'paid') {
    await applyCheckout(env, payment, checkout, event.type);
  } else if (event.type === 'checkout.failed' || event.type === 'checkout.canceled' || event.type === 'checkout.expired') {
    // The event name decides here, as before, whatever the status field says.
    await applyCheckout(env, payment, { ...checkout, status: event.type.slice('checkout.'.length) }, event.type);
  }
  return new Response('OK', { status: 200 });
}

// Brings one payment in line with its Chargily checkout. Used by the webhook and by the admin's
// "Check with Chargily" button. Credits are added only once: the credit step only runs when this
// call is the one that moved the payment from 'pending' to 'approved'.
// Returns 'approved', 'rejected', 'pending' or 'mismatch'.
async function applyCheckout(env, payment, checkout, source) {
  const status = String(checkout.status || '');
  if (status === 'paid') {
    if (Number(checkout.amount) !== Number(payment.amount_dzd)) {
      await logError(env, 'payment', 0,
        `payment ${payment.id}: amount mismatch, Chargily says ${checkout.amount}, expected ${payment.amount_dzd} (${source})`);
      return 'mismatch';
    }
    const done = await env.DB.prepare(
      "UPDATE payments SET status = 'approved', reviewed_at = ? WHERE id = ? AND status = 'pending' RETURNING user_id, credits"
    )
      .bind(Date.now(), payment.id)
      .first();
    if (done) {
      await env.DB.prepare('UPDATE users SET credits = credits + ? WHERE id = ?').bind(done.credits, done.user_id).run();
    }
    return 'approved';
  }
  if (status === 'failed' || status === 'canceled' || status === 'expired') {
    const info = {
      type: source, status, method: checkout.payment_method,
      reason: checkout.failure_reason || checkout.error || checkout.reason || null, amount: checkout.amount,
    };
    await logError(env, 'payment', 0, `payment ${payment.id} (${payment.pack}): ${JSON.stringify(info)}`);
    await env.DB.prepare("UPDATE payments SET status = 'rejected', reviewed_at = ? WHERE id = ? AND status = 'pending'")
      .bind(Date.now(), payment.id)
      .run();
    return 'rejected';
  }
  return 'pending';
}

async function paymentStatus(request, env, id) {
  const user = await requireUser(request, env);
  const row = await env.DB.prepare('SELECT status, credits FROM payments WHERE id = ? AND user_id = ?').bind(id, user.id).first();
  if (!row) fail(404, 'Payment not found.');
  const me = await env.DB.prepare('SELECT credits FROM users WHERE id = ?').bind(user.id).first();
  return json({ status: row.status, credits_added: row.credits, credits: me.credits });
}

async function listPayments(request, env) {
  const user = await requireUser(request, env);
  const rows = await env.DB.prepare(
    `SELECT id, pack, amount_dzd, credits, method, status, receipt_key, created_at, reviewed_at
       FROM payments WHERE user_id = ? ORDER BY created_at DESC`
  )
    .bind(user.id)
    .all();

  return json(
    rows.results.map(({ receipt_key, ...rest }) => ({ ...rest, receipt_url: receipt_key ? `/files/${receipt_key}` : null }))
  );
}

// ---------- Admin ----------

async function adminListPayments(request, env, url) {
  await requireAdmin(request, env);
  const status = url.searchParams.get('status') || 'pending';
  if (!STATUSES.includes(status)) fail(400, 'Unknown status.');

  const rows = await env.DB.prepare(
    `SELECT p.id, p.pack, p.amount_dzd, p.credits, p.method, p.status, p.receipt_key, p.created_at,
            p.reviewed_at, u.name, u.email, u.phone
       FROM payments p JOIN users u ON u.id = p.user_id
      WHERE p.status = ? ORDER BY p.created_at ASC`
  )
    .bind(status)
    .all();

  return json(
    rows.results.map(({ receipt_key, ...rest }) => ({ ...rest, receipt_url: receipt_key ? `/files/${receipt_key}` : null }))
  );
}

async function adminReview(request, env, paymentId, action) {
  await requireAdmin(request, env);
  const now = Date.now();

  if (action === 'approve') {
    // Both statements run in one transaction. The credit step only matches the
    // payment that this request just changed, so credits are never added twice.
    const results = await env.DB.batch([
      env.DB.prepare(
        "UPDATE payments SET status = 'approved', reviewed_at = ? WHERE id = ? AND status = 'pending'"
      ).bind(now, paymentId),
      env.DB.prepare(
        `UPDATE users SET credits = credits + (
             SELECT credits FROM payments WHERE id = ? AND status = 'approved' AND reviewed_at = ?
           )
         WHERE id = (SELECT user_id FROM payments WHERE id = ?)`
      ).bind(paymentId, now, paymentId),
    ]);
    if (!results[0].meta || results[0].meta.changes !== 1) {
      fail(409, 'This payment was already reviewed.');
    }
    return json({ ok: true, status: 'approved' });
  }

  const result = await env.DB.prepare(
    "UPDATE payments SET status = 'rejected', reviewed_at = ? WHERE id = ? AND status = 'pending'"
  )
    .bind(now, paymentId)
    .run();
  if (!result.meta || result.meta.changes !== 1) fail(409, 'This payment was already reviewed.');
  return json({ ok: true, status: 'rejected' });
}

// Checks each image service: is it reachable, does it answer with the model we use?
async function adminModels(request, env) {
  await requireAdmin(request, env);
  const out = [];
  let services = [];
  try { services = imageServices(env); } catch { return json([]); }
  for (const [i, svc] of services.entries()) {
    const started = Date.now();
    try {
      const res = await fetch(`${svc.base}/models`, { headers: { Authorization: `Bearer ${svc.key}` } });
      const text = await res.text();
      let data;
      try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 300) }; }
      const ids = Array.isArray(data?.data) ? data.data.map((m) => m.id) : null;
      out.push({
        service: svc.name, role: i === 0 ? 'main' : 'backup', status: res.status, ms: Date.now() - started,
        current: svc.model, has_model: ids ? ids.includes(svc.model) : null, ids: ids ? ids.slice(0, 40) : null,
        detail: ids ? undefined : JSON.stringify(data).slice(0, 300),
      });
    } catch (err) {
      out.push({ service: svc.name, role: i === 0 ? 'main' : 'backup', status: 0, ms: Date.now() - started,
        current: svc.model, has_model: null, detail: String(err && err.message || err).slice(0, 300) });
    }
  }
  return json(out);
}

// Algeria is UTC+1 all year, so days on the admin page start at local midnight.
const DAY_MS = 24 * 3600 * 1000;
const TZ_OFFSET_MS = 3600 * 1000;

async function adminStats(request, env) {
  await requireAdmin(request, env);
  const now = Date.now();
  const day = now - DAY_MS;
  const month = now - 30 * DAY_MS;
  const row = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM users) AS users,
            (SELECT COUNT(*) FROM users WHERE created_at > ?1) AS users_24h,
            (SELECT COUNT(*) FROM generations WHERE status = 'done') AS generations,
            (SELECT COUNT(*) FROM generations WHERE status = 'done' AND created_at > ?1) AS generations_24h,
            (SELECT COUNT(*) FROM generations WHERE status = 'done' AND created_at > ?2) AS generations_30d,
            (SELECT COALESCE(SUM(amount_dzd), 0) FROM payments WHERE status = 'approved') AS revenue_dzd,
            (SELECT COALESCE(SUM(amount_dzd), 0) FROM payments WHERE status = 'approved' AND created_at > ?1) AS revenue_24h,
            (SELECT COALESCE(SUM(amount_dzd), 0) FROM payments WHERE status = 'approved' AND created_at > ?2) AS revenue_30d,
            (SELECT COUNT(*) FROM payments WHERE status = 'approved') AS paid,
            (SELECT COUNT(DISTINCT user_id) FROM payments WHERE status = 'approved') AS paying_users,
            (SELECT COUNT(*) FROM payments WHERE created_at > ?1) AS payments_24h,
            (SELECT COUNT(*) FROM payments WHERE status = 'pending' AND created_at < ?3) AS payments_stuck,
            (SELECT COALESCE(SUM(credits), 0) FROM users WHERE is_admin = 0) AS credits_outstanding,
            (SELECT COUNT(*) FROM app_errors WHERE created_at > ?1) AS errors_24h`
  ).bind(day, month, now - 3600 * 1000).first();

  // Last 14 days, one row per local day: new accounts, pictures made, money received.
  const since = Math.floor((now + TZ_OFFSET_MS) / DAY_MS) * DAY_MS - TZ_OFFSET_MS - 13 * DAY_MS;
  const bucket = `CAST((created_at + ${TZ_OFFSET_MS}) / ${DAY_MS} AS INTEGER)`;
  await ensureVideoTables(env);
  const [u, g, p, v, vm] = await env.DB.batch([
    env.DB.prepare(`SELECT ${bucket} AS d, COUNT(*) AS n FROM users WHERE created_at >= ? GROUP BY d`).bind(since),
    env.DB.prepare(`SELECT ${bucket} AS d, COUNT(*) AS n FROM generations WHERE status = 'done' AND created_at >= ? GROUP BY d`).bind(since),
    env.DB.prepare(`SELECT ${bucket} AS d, COALESCE(SUM(amount_dzd), 0) AS n FROM payments WHERE status = 'approved' AND created_at >= ? GROUP BY d`).bind(since),
    env.DB.prepare(`SELECT ${bucket} AS d, COUNT(*) AS n FROM videos WHERE status = 'done' AND created_at >= ? GROUP BY d`).bind(since),
    env.DB.prepare(
      `SELECT SUM(status = 'done' AND created_at > ?1) AS made_30d,
              COALESCE(SUM(CASE WHEN status = 'done' AND created_at > ?1 THEN cost_usd ELSE 0 END), 0) AS cost_30d,
              COALESCE(SUM(status = 'failed' AND created_at > ?2), 0) AS failed_24h
         FROM videos`).bind(month, day),
  ]);
  const first = Math.floor((since + TZ_OFFSET_MS) / DAY_MS);
  const pick = (res, d) => (res.results.find((r) => r.d === d) || {}).n || 0;
  row.days = Array.from({ length: 14 }, (_, i) => {
    const d = first + i;
    return { day: d * DAY_MS, users: pick(u, d), pictures: pick(g, d), revenue: pick(p, d), videos: pick(v, d) };
  });
  const cost = Number(env.IMAGE_COST_USD || 0.015);
  row.image_cost_usd = cost;
  row.cost_30d_usd = Math.round(row.generations_30d * cost * 100) / 100;
  // Videos and what everything cost, in dollars and in dinars (at the rate set on the admin page).
  row.videos_30d = vm.results[0].made_30d || 0;
  row.video_cost_30d_usd = Math.round((vm.results[0].cost_30d || 0) * 100) / 100;
  row.videos_failed_24h = vm.results[0].failed_24h || 0;
  row.usd_dzd = await usdToDzd(env);
  row.spent_30d_dzd = Math.round((row.cost_30d_usd + row.video_cost_30d_usd) * row.usd_dzd);
  row.profit_30d_dzd = row.revenue_30d - row.spent_30d_dzd;
  return json(row);
}

// The dollar price in dinars, used to turn costs into dinars for the profit line. Set on the admin page.
const DEFAULT_USD_DZD = 250;
async function usdToDzd(env) {
  await ensureVideoTables(env);
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'usd_dzd'").first();
  const n = row ? Number(row.value) : NaN;
  return n >= 50 && n <= 1000 ? n : DEFAULT_USD_DZD;
}

async function adminSetRate(request, env) {
  const admin = await requireAdmin(request, env);
  await ensureVideoTables(env);
  const body = await readJson(request);
  const rate = Math.round(Number(body.rate) * 10) / 10;
  if (!Number.isFinite(rate) || rate < 50 || rate > 1000) fail(400, 'Enter how many dinars one dollar costs you, between 50 and 1000.');
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('usd_dzd', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
      .bind(String(rate), now),
    env.DB.prepare('INSERT INTO admin_actions (created_at, admin_id, action, target_user, detail) VALUES (?, ?, ?, ?, ?)')
      .bind(now, admin.id, 'rate', null, `dollar rate: 1 USD = ${rate} DZD`),
  ]);
  return json({ usd_dzd: rate });
}

const USER_FILTERS = {
  all: '1 = 1',
  paying: "EXISTS (SELECT 1 FROM payments p WHERE p.user_id = u.id AND p.status = 'approved')",
  business: "u.account_type = 'business'",
  personal: "u.account_type = 'personal'",
  unset: 'u.account_type IS NULL',
  no_credits: 'u.credits = 0',
  blocked: 'u.blocked_at IS NOT NULL',
  admin: 'u.is_admin = 1',
};
const PAGE = 30;

async function adminUsers(request, env, url) {
  await requireAdmin(request, env);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 80);
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const filter = USER_FILTERS[url.searchParams.get('filter')] || USER_FILTERS.all;
  const offset = Math.max(0, Math.min(5000, parseInt(url.searchParams.get('offset'), 10) || 0));
  const rows = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.phone, u.credits, u.account_type, u.is_admin, u.blocked_at, u.created_at,
            (SELECT COUNT(*) FROM generations g WHERE g.user_id = u.id AND g.status = 'done') AS pictures,
            (SELECT MAX(created_at) FROM generations g WHERE g.user_id = u.id AND g.status = 'done') AS last_picture,
            (SELECT COALESCE(SUM(amount_dzd), 0) FROM payments p WHERE p.user_id = u.id AND p.status = 'approved') AS paid_dzd
       FROM users u
      WHERE (?1 = '' OR lower(u.email) LIKE ?2 OR lower(u.name) LIKE ?2 OR u.phone LIKE ?2) AND ${filter}
      ORDER BY u.created_at DESC LIMIT ${PAGE + 1} OFFSET ?3`
  ).bind(q, like, offset).all();
  const list = rows.results;
  return json({ rows: list.slice(0, PAGE), more: list.length > PAGE });
}

// Everything about one customer on one screen.
async function adminUserDetail(request, env, userId) {
  await requireAdmin(request, env);
  await ensureVideoTables(env);
  const user = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.phone, u.credits, u.account_type, u.is_admin, u.blocked_at, u.created_at,
            b.shop_name,
            (SELECT COUNT(*) FROM generations g WHERE g.user_id = u.id AND g.status = 'done') AS pictures,
            (SELECT COUNT(*) FROM videos v WHERE v.user_id = u.id AND v.status = 'done') AS videos,
            (SELECT COALESCE(SUM(amount_dzd), 0) FROM payments p WHERE p.user_id = u.id AND p.status = 'approved') AS paid_dzd,
            (SELECT COALESCE(SUM(credits), 0) FROM payments p WHERE p.user_id = u.id AND p.status = 'approved') AS bought,
            (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?2) AS sessions
       FROM users u LEFT JOIN brand_kits b ON b.user_id = u.id WHERE u.id = ?1`
  ).bind(userId, Date.now()).first();
  if (!user) fail(404, 'Customer not found.');
  const [pics, vids, pays, acts] = await env.DB.batch([
    env.DB.prepare(
      `SELECT id, style, kind, output_key, created_at, substr(prompt, 1, 160) AS prompt FROM generations
        WHERE user_id = ? AND status = 'done' ORDER BY created_at DESC LIMIT 12`).bind(userId),
    env.DB.prepare(
      `SELECT v.id, v.level, v.seconds, v.aspect, v.status, v.credits, v.created_at, g.output_key
         FROM videos v LEFT JOIN generations g ON g.id = v.generation_id
        WHERE v.user_id = ? ORDER BY v.created_at DESC LIMIT 6`).bind(userId),
    env.DB.prepare(
      `SELECT id, pack, credits, amount_dzd, method, status, created_at FROM payments
        WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`).bind(userId),
    env.DB.prepare(
      `SELECT a.created_at, a.action, a.detail, x.email AS admin_email FROM admin_actions a
         LEFT JOIN users x ON x.id = a.admin_id WHERE a.target_user = ? ORDER BY a.created_at DESC LIMIT 20`).bind(userId),
  ]);
  return json({
    user,
    pictures: pics.results.map(({ output_key, ...r }) => ({ ...r, output_url: `/files/${output_key}`, preview_url: `/files/p/${output_key}` })),
    videos: vids.results.map(({ output_key, ...r }) => ({
      ...r, video_url: r.status === 'done' ? `/api/videos/${r.id}/file` : null, preview_url: output_key ? `/files/p/${output_key}` : null,
    })),
    payments: pays.results,
    actions: acts.results,
  });
}

// Blocks (or unblocks) a customer. A blocked customer is logged out at once and cannot log in or use
// anything until unblocked. Their pictures, videos and credits are kept. Admins cannot be blocked.
async function adminBlockUser(request, env, userId) {
  const admin = await requireAdmin(request, env);
  const body = await readJson(request);
  const block = body.blocked === true;
  const user = await env.DB.prepare('SELECT id, email, is_admin, blocked_at FROM users WHERE id = ?').bind(userId).first();
  if (!user) fail(404, 'Customer not found.');
  if (user.is_admin) fail(400, 'Admins cannot be blocked.');
  if (block === !!user.blocked_at) return json({ id: user.id, blocked: block, blocked_at: user.blocked_at || null });
  const now = Date.now();
  const note = String(body.note || '').trim().slice(0, 200);
  const stmts = [env.DB.prepare('UPDATE users SET blocked_at = ? WHERE id = ?').bind(block ? now : null, userId)];
  if (block) stmts.push(env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId));
  stmts.push(
    env.DB.prepare('INSERT INTO admin_actions (created_at, admin_id, action, target_user, detail) VALUES (?, ?, ?, ?, ?)')
      .bind(now, admin.id, block ? 'block' : 'unblock', userId, `${block ? 'blocked' : 'unblocked'} ${user.email}${note ? ' (' + note + ')' : ''}`)
  );
  await env.DB.batch(stmts);
  return json({ id: user.id, blocked: block, blocked_at: block ? now : null });
}

// Adds (or removes, with a negative number) credits for one customer. Every change is recorded,
// with the real change (a balance never goes below 0).
async function adminGiveCredits(request, env, userId) {
  const admin = await requireAdmin(request, env);
  const body = await readJson(request);
  const delta = parseInt(body.delta, 10);
  if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 1000) fail(400, 'Enter a number of credits between -1000 and 1000.');
  const note = String(body.note || '').trim().slice(0, 200);
  const before = await env.DB.prepare('SELECT credits FROM users WHERE id = ?').bind(userId).first();
  if (!before) fail(404, 'Customer not found.');
  if (delta < 0 && before.credits === 0) fail(400, 'This customer has no credits to remove.');
  const row = await env.DB.prepare('UPDATE users SET credits = MAX(0, credits + ?) WHERE id = ? RETURNING id, email, credits')
    .bind(delta, userId).first();
  if (!row) fail(404, 'Customer not found.');
  const change = row.credits - before.credits;
  await env.DB.prepare('INSERT INTO admin_actions (created_at, admin_id, action, target_user, detail) VALUES (?, ?, ?, ?, ?)')
    .bind(Date.now(), admin.id, 'credits', row.id,
      `${change >= 0 ? '+' : ''}${change} credits: ${before.credits} -> ${row.credits}${note ? ' (' + note + ')' : ''}`)
    .run();
  return json(row);
}

async function adminPaymentsAll(request, env, url) {
  await requireAdmin(request, env);
  const status = url.searchParams.get('status') || '';
  if (status && !STATUSES.includes(status)) fail(400, 'Unknown status.');
  const before = parseInt(url.searchParams.get('before'), 10) || Date.now() + 1;
  const rows = await env.DB.prepare(
    `SELECT p.id, p.user_id, p.pack, p.amount_dzd, p.credits, p.method, p.status, p.checkout_id, p.created_at, p.reviewed_at, u.email
       FROM payments p JOIN users u ON u.id = p.user_id
      WHERE (?1 = '' OR p.status = ?1) AND p.created_at < ?2
      ORDER BY p.created_at DESC LIMIT ${PAGE + 1}`
  ).bind(status, before).all();
  const list = rows.results;
  return json({ rows: list.slice(0, PAGE), more: list.length > PAGE });
}

// Asks Chargily for the real state of a payment that is still 'pending' (for example when the
// webhook never arrived) and applies it: credits are added once if it was paid.
async function adminSyncPayment(request, env, paymentId) {
  const admin = await requireAdmin(request, env);
  if (!env.CHARGILY_SECRET_KEY) fail(503, 'Chargily is not set up.');
  const payment = await env.DB.prepare('SELECT * FROM payments WHERE id = ?').bind(paymentId).first();
  if (!payment) fail(404, 'Payment not found.');
  if (!payment.checkout_id) fail(400, 'This payment never reached Chargily, so there is nothing to check.');
  let res;
  try {
    res = await fetch(`${env.CHARGILY_API_BASE || CHARGILY_LIVE}/checkouts/${encodeURIComponent(payment.checkout_id)}`, {
      headers: { Authorization: `Bearer ${env.CHARGILY_SECRET_KEY}` },
    });
  } catch {
    fail(502, 'Could not reach Chargily. Try again in a minute.');
  }
  const checkout = await res.json().catch(() => null);
  if (!res.ok || !checkout) fail(502, `Chargily answered ${res.status}.`);
  const before = payment.status;
  const result = payment.status === 'pending' ? await applyCheckout(env, payment, checkout, 'admin check') : payment.status;
  const after = (await env.DB.prepare('SELECT status FROM payments WHERE id = ?').bind(paymentId).first()).status;
  if (after !== before) {
    await env.DB.prepare('INSERT INTO admin_actions (created_at, admin_id, action, target_user, detail) VALUES (?, ?, ?, ?, ?)')
      .bind(Date.now(), admin.id, 'payment_sync', payment.user_id, `payment ${payment.id}: ${before} -> ${after} (Chargily: ${checkout.status})`)
      .run();
  }
  return json({ status: after, chargily_status: checkout.status, result });
}

// Latest pictures from everyone, so the admin can see what is being made.
async function adminPictures(request, env, url) {
  await requireAdmin(request, env);
  const before = parseInt(url.searchParams.get('before'), 10) || Date.now() + 1;
  const userId = parseInt(url.searchParams.get('user'), 10) || 0;
  const kind = url.searchParams.get('kind') || '';
  if (kind && !['new', 'retry', 'edit'].includes(kind)) fail(400, 'Unknown kind.');
  const rows = await env.DB.prepare(
    `SELECT g.id, g.user_id, g.style, g.kind, g.size, g.output_key, g.created_at, substr(g.prompt, 1, 240) AS prompt, u.email
       FROM generations g JOIN users u ON u.id = g.user_id
      WHERE g.status = 'done' AND g.created_at < ?1 AND (?2 = 0 OR g.user_id = ?2)
        AND (?3 = '' OR COALESCE(g.kind, 'new') = ?3)
      ORDER BY g.created_at DESC LIMIT ${PAGE + 1}`
  ).bind(before, userId, kind).all();
  const list = rows.results.map(({ output_key, ...r }) => ({ ...r, output_url: `/files/${output_key}`, preview_url: `/files/p/${output_key}` }));
  return json({ rows: list.slice(0, PAGE), more: list.length > PAGE });
}

// One search box for the whole admin page: customers (email, name, phone), payments (payment or Chargily
// id) and pictures (id). Phone numbers match with or without the leading 0 or +213.
async function adminSearch(request, env, url) {
  await requireAdmin(request, env);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase().replace(/[%_\\]/g, '').slice(0, 80);
  if (q.length < 2) return json({ users: [], payments: [], pictures: [] });
  const like = `%${q}%`;
  const digits = q.replace(/\D/g, '');
  const national = digits.length >= 6 ? digits.replace(/^(?:00)?(?:213)?0?/, '') : '';
  const phoneLike = national.length >= 6 ? `%${national}%` : like;
  const idLike = q.length >= 4 ? like : null;   // ids are long: a short bit would match too much
  const [users, payments, pictures] = await env.DB.batch([
    env.DB.prepare(
      `SELECT u.id, u.email, u.name, u.phone, u.credits, u.is_admin, u.blocked_at FROM users u
        WHERE lower(u.email) LIKE ?1 OR lower(u.name) LIKE ?1 OR replace(replace(u.phone, ' ', ''), '-', '') LIKE ?2
        ORDER BY u.created_at DESC LIMIT 5`).bind(like, phoneLike),
    env.DB.prepare(
      `SELECT p.id, p.user_id, p.pack, p.amount_dzd, p.credits, p.method, p.status, p.checkout_id, p.created_at, u.email
         FROM payments p JOIN users u ON u.id = p.user_id
        WHERE ?1 IS NOT NULL AND (lower(p.id) LIKE ?1 OR lower(COALESCE(p.checkout_id, '')) LIKE ?1)
        ORDER BY p.created_at DESC LIMIT 5`).bind(idLike),
    env.DB.prepare(
      `SELECT g.id, g.user_id, g.style, g.kind, g.size, g.output_key, g.created_at, substr(g.prompt, 1, 240) AS prompt, u.email
         FROM generations g JOIN users u ON u.id = g.user_id
        WHERE ?1 IS NOT NULL AND g.status = 'done' AND lower(g.id) LIKE ?1
        ORDER BY g.created_at DESC LIMIT 4`).bind(idLike),
  ]);
  return json({
    users: users.results,
    payments: payments.results,
    pictures: pictures.results.map(({ output_key, ...r }) => ({ ...r, output_url: `/files/${output_key}`, preview_url: `/files/p/${output_key}` })),
  });
}

// Payments of one month (Algeria time) as a spreadsheet file for the accountant. Opens in Excel and
// Google Sheets; the first characters are a mark that makes Excel read Arabic names correctly.
const csvCell = (v) => {
  if (typeof v === 'number') return String(v);
  let s = String(v == null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // a name like =HYPERLINK(...) must not run as a formula
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
async function adminExportPayments(request, env, url) {
  await requireAdmin(request, env);
  const m = /^(\d{4})-(\d{2})$/.exec(url.searchParams.get('month') || '');
  const y = m ? Number(m[1]) : 0, mo = m ? Number(m[2]) : 0;
  if (!m || mo < 1 || mo > 12 || y < 2024 || y > 2100) fail(400, 'Choose a month.');
  const from = Date.UTC(y, mo - 1, 1) - TZ_OFFSET_MS;
  const to = Date.UTC(y, mo, 1) - TZ_OFFSET_MS;
  const rows = await env.DB.prepare(
    `SELECT p.created_at, p.id, p.checkout_id, p.status, p.pack, p.credits, p.amount_dzd, p.method, u.email, u.name, u.phone
       FROM payments p JOIN users u ON u.id = p.user_id
      WHERE p.created_at >= ? AND p.created_at < ? ORDER BY p.created_at ASC LIMIT 20000`
  ).bind(from, to).all();
  const label = { approved: 'paid', pending: 'pending', rejected: 'failed' };
  const lines = [['Date', 'Customer email', 'Name', 'Phone', 'Pack', 'Credits', 'Amount DZD', 'Status', 'Method', 'Payment ID', 'Chargily ID']];
  for (const p of rows.results) {
    lines.push([
      new Date(p.created_at + TZ_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' '),
      p.email, p.name, p.phone, p.pack, p.credits, p.amount_dzd, label[p.status] || p.status, p.method, p.id, p.checkout_id,
    ]);
  }
  const body = '﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="lamsa-payments-${m[1]}-${m[2]}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}

async function adminErrors(request, env, url) {
  await requireAdmin(request, env);
  const kind = (url.searchParams.get('kind') || '').slice(0, 40);
  const before = parseInt(url.searchParams.get('before'), 10) || Date.now() + 1;
  const [rows, summary, actions] = await env.DB.batch([
    env.DB.prepare(
      `SELECT id, created_at, kind, status, detail FROM app_errors
        WHERE (?1 = '' OR kind = ?1) AND created_at < ?2 ORDER BY created_at DESC LIMIT ${PAGE + 1}`).bind(kind, before),
    env.DB.prepare(
      `SELECT kind, COUNT(*) AS total, SUM(CASE WHEN created_at > ?1 THEN 1 ELSE 0 END) AS last_24h, MAX(created_at) AS last
         FROM app_errors WHERE created_at > ?2 GROUP BY kind ORDER BY last DESC`).bind(Date.now() - DAY_MS, Date.now() - 7 * DAY_MS),
    env.DB.prepare(
      `SELECT a.created_at, a.action, a.detail, a.target_user, u.email, x.email AS admin_email FROM admin_actions a
         LEFT JOIN users u ON u.id = a.target_user LEFT JOIN users x ON x.id = a.admin_id
        ORDER BY a.created_at DESC LIMIT 30`),
  ]);
  const list = rows.results;
  return json({ errors: list.slice(0, PAGE), more: list.length > PAGE, summary: summary.results, actions: actions.results });
}

// ---------- Router ----------

// ---------- Try before signing up (landing page) ----------
// A visitor without an account can make ONE product picture. They see it only with a "Lamsa Studio" watermark;
// when they sign up (or log in) from the same browser, the clean picture is moved into their pictures.
// Limits: TRY_PER_IP tries per IP per day (default 1) and TRY_DAILY tries in total per day (default 20).
// TRY_ENABLED = "0" pauses it. The Turnstile check applies when it is set up for signup.
const TRY_SCENES = {
  studio: 'Place the product alone on a clean white seamless studio background with a soft natural shadow, bright even light. Sharp professional e-commerce product photo.',
  marble: 'Place the product on polished white marble with soft morning window light and a few fresh green leaves. Elegant, bright, premium product photo.',
  outdoor: 'Place the product outdoors on a natural stone in warm golden-hour sunlight, with soft blurred greenery behind. Fresh lifestyle product photo.',
};
const TRY_KEEP_MS = 3 * 24 * 3600 * 1000;
const tryCookie = (id, maxAge) => `try=${id}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;

async function createTry(request, env) {
  if (env.TRY_ENABLED === '0') fail(403, 'The free try is paused right now. Sign up to get your free pictures.');
  if (await currentUser(request, env)) fail(400, 'You already have an account. Open your studio to make pictures.');
  const form = await request.formData();
  const file = form.get('image');
  const scene = String(form.get('scene') || 'studio');
  if (!(file instanceof File) || file.size === 0) fail(400, 'Choose a photo of your product.');
  if (!IMAGE_TYPES.includes(file.type)) fail(400, 'Use a JPG, PNG or WebP image.');
  if (file.size > MAX_BYTES) fail(413, 'The image must be 8 MB or smaller.');
  if (!Object.prototype.hasOwnProperty.call(TRY_SCENES, scene)) fail(400, 'Please choose a scene.');

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  await checkTurnstile(env, form.get('turnstile'), ip);

  // Reserve the try in one statement, so parallel requests cannot pass the limits.
  const perIp = parseInt(env.TRY_PER_IP || '1', 10);
  const daily = parseInt(env.TRY_DAILY || '20', 10);
  const now = Date.now();
  const dayAgo = now - 24 * 3600 * 1000;
  const id = crypto.randomUUID();
  const row = await env.DB.prepare(
    `INSERT INTO tries (id, ip, status, scene, created_at)
     SELECT ?, ?, 'pending', ?, ?
      WHERE (SELECT COUNT(*) FROM tries WHERE ip = ? AND created_at > ?) < ?
        AND (SELECT COUNT(*) FROM tries WHERE created_at > ?) < ?
     RETURNING id`
  )
    .bind(id, ip, scene, now, ip, dayAgo, perIp, dayAgo, daily)
    .first();
  if (!row) {
    const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM tries WHERE ip = ? AND created_at > ?').bind(ip, dayAgo).first();
    if (mine && mine.n >= perIp) fail(429, 'You already used your free try today. Sign up to get 3 free pictures.');
    fail(429, 'Today’s free tries are all used. Sign up to get 3 free pictures.');
  }

  const inputKey = `inputs/${id}`;
  const outputKey = `outputs/${id}.png`;
  const prompt = KEEP_PRODUCT + TRY_SCENES[scene];
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    await env.BUCKET.put(inputKey, bytes, { httpMetadata: { contentType: file.type } });
    const [out] = await callImageApi(env, [{ key: inputKey, bytes, type: file.type, name: file.name || 'product.png' }], prompt, '1024x1024', 1);
    await env.BUCKET.put(outputKey, out, { httpMetadata: { contentType: 'image/png' } });
    await env.DB.prepare("UPDATE tries SET status = 'done', input_key = ?, output_key = ?, prompt = ? WHERE id = ?")
      .bind(inputKey, outputKey, prompt, id)
      .run();
    // Make the watermarked preview now, so it is ready when the page shows it. If this fails, the
    // preview address makes it on first view instead.
    try {
      const marked = await watermark(env, request, new Blob([out]).stream());
      await env.BUCKET.put(`trypreviews/${id}.jpg`, marked, { httpMetadata: { contentType: 'image/jpeg' } });
    } catch (err) {
      await logError(env, 'try_preview', 0, `Watermark of ${id} at creation failed: ${err && err.message}`);
    }
  } catch (err) {
    // Nothing was made: give the try back.
    await env.DB.prepare('DELETE FROM tries WHERE id = ?').bind(id).run();
    await env.BUCKET.delete([inputKey, outputKey]);
    throw err;
  }
  await recordVisit(request, env, 'try', '/', request.headers.get('Referer'));
  return json({ id, preview_url: `/api/try/${id}/preview` }, 201, { 'Set-Cookie': tryCookie(id, TRY_KEEP_MS / 1000) });
}

// The watermarked preview. The address holds the try's random id (impossible to guess) and the picture
// carries the watermark, so no cookie is needed: in-app browsers (TikTok, Instagram) often lose cookies.
// The clean picture still needs signing up from the browser that made the try (claimTry uses the cookie).
async function tryPreview(request, env, id) {
  if (!/^[A-Za-z0-9-]{36}$/.test(id)) fail(404, 'Not found.');
  const t = await env.DB.prepare("SELECT output_key, claimed_by FROM tries WHERE id = ? AND status = 'done'").bind(id).first();
  if (!t) fail(404, 'Not found.');
  // Already moved into an account: the page tells the visitor to log in to see it there.
  if (t.claimed_by) fail(410, 'This picture is in your account. Log in to see it.');
  const headers = { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' };
  const cacheKey = `trypreviews/${id}.jpg`;
  const saved = await env.BUCKET.get(cacheKey);
  if (saved) return new Response(saved.body, { headers });
  const original = await env.BUCKET.get(t.output_key);
  if (!original || !env.IMAGES || !env.ASSETS) {
    await logError(env, 'try_preview', 0,
      `Preview of ${id}: ${!original ? 'picture not found in storage' : 'image tools not available'}`);
    fail(503, 'The preview is not available right now. Sign up to see your picture.');
  }
  let bytes;
  try {
    bytes = await watermark(env, request, original.body);
  } catch (err) {
    await logError(env, 'try_preview', 0, `Watermark of ${id} failed: ${err && err.message}`);
    fail(503, 'The preview is not available right now. Sign up to see your picture.');
  }
  await env.BUCKET.put(cacheKey, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
  return new Response(bytes, { headers });
}

// Draws the tiled "Lamsa Studio" mark over a picture. Makes the same picture without the mark too and
// refuses if both come out the same, so a clean picture is never sent if drawing is not available.
async function watermark(env, request, body) {
  const [a, b] = body.tee();
  const wm = await env.ASSETS.fetch(new Request(new URL('/assets/wm.png', request.url)));
  if (!wm.ok) throw new Error('watermark tile missing');
  const marked = await (await env.IMAGES.input(a)
    .transform({ width: 768, fit: 'scale-down' })
    .draw(env.IMAGES.input(wm.body), { opacity: 1, repeat: true })
    .output({ format: 'image/jpeg', quality: 78 })).response().arrayBuffer();
  const plain = await (await env.IMAGES.input(b)
    .transform({ width: 768, fit: 'scale-down' })
    .output({ format: 'image/jpeg', quality: 78 })).response().arrayBuffer();
  const x = new Uint8Array(marked), y = new Uint8Array(plain);
  let same = x.length === y.length;
  for (let i = 0; same && i < x.length; i += 97) if (x[i] !== y[i]) same = false;
  if (same) throw new Error('the watermark was not drawn');
  return marked;
}

// On signup or login, the picture from this browser's free try becomes one of the customer's pictures.
async function claimTry(request, env, userId) {
  const id = getCookie(request, 'try');
  if (!id || !/^[A-Za-z0-9-]+$/.test(id)) return false;
  const t = await env.DB.prepare(
    "UPDATE tries SET claimed_by = ? WHERE id = ? AND status = 'done' AND claimed_by IS NULL AND created_at > ? RETURNING *"
  )
    .bind(userId, id, Date.now() - TRY_KEEP_MS)
    .first();
  if (!t) return false;
  await env.DB.prepare(
    `INSERT INTO generations (id, user_id, batch_id, parent_id, kind, free_retry, style, size,
       input_key, source_key, logo_key, output_key, prompt, status, created_at)
     VALUES (?, ?, ?, NULL, 'new', 0, 'template', 'square', ?, ?, NULL, ?, ?, 'done', ?)`
  )
    .bind(t.id, userId, t.id, t.input_key, t.input_key, t.output_key, t.prompt, Date.now())
    .run();
  await env.BUCKET.delete(`trypreviews/${t.id}.jpg`);
  return true;
}

function withTryCleared(request, response) {
  if (getCookie(request, 'try')) response.headers.append('Set-Cookie', tryCookie('', 0));
  return response;
}

// ---------- Visit counter (admin "Visits" tab) ----------
// No cookies and no IP addresses are stored. Each visitor gets a code made from IP + browser + day + a secret,
// so a person can be counted once a day but not followed from one day to the next.
const VISIT_EVENTS = ['view', 'tap', 'try', 'signup'];
const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp\/|headless|lighthouse|curl|python|wget/i;
const algeriaDay = (ts = Date.now()) => new Date(ts + 3600 * 1000).toISOString().slice(0, 10);

function visitSource(ref, utm, ua, ownHost) {
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'facebook';
  if (/Instagram/i.test(ua)) return 'instagram';
  if (/musical_ly|Bytedance|TikTok/i.test(ua)) return 'tiktok';
  if (utm) return String(utm).toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 30) || 'direct';
  let host = '';
  try { host = new URL(ref).hostname.replace(/^www\.|^m\.|^l\.|^lm\./, ''); } catch { return 'direct'; }
  if (!host || host === ownHost) return 'direct';
  if (/facebook|fb\.com|fb\.me/.test(host)) return 'facebook';
  if (/instagram/.test(host)) return 'instagram';
  if (/tiktok/.test(host)) return 'tiktok';
  if (/google\./.test(host)) return 'google';
  if (/whatsapp|wa\.me/.test(host)) return 'whatsapp';
  if (/bing\.|duckduckgo|yahoo/.test(host)) return 'search';
  return host.slice(0, 40);
}

async function recordVisit(request, env, event, page, ref, utm) {
  try {
    const ua = request.headers.get('User-Agent') || '';
    if (!ua || BOT_UA.test(ua) || !VISIT_EVENTS.includes(event)) return;
    const ip = request.headers.get('CF-Connecting-IP') || '';
    const day = algeriaDay();
    const vid = (await hmacHex('lamsa-visit:' + (env.IMAGE_API_KEY || env.IMAGE_API_KEY_2 || 'x'), `${day}|${ip}|${ua}`)).slice(0, 16);
    const own = new URL(request.url).hostname;
    const cleanPage = String(page || '/').split(/[?#]/)[0].replace(/\.html$/, '').replace(/^\/index$/, '/').slice(0, 40) || '/';
    await env.DB.prepare(
      `INSERT OR IGNORE INTO visits (day, vid, page, event, src, country, device, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(day, vid, cleanPage, event, visitSource(ref, utm, ua, own), (request.cf && request.cf.country) || '',
        /Mobi|Android|iPhone|iPad/i.test(ua) ? 'phone' : 'computer', Date.now())
      .run();
  } catch (err) {
    // Counting must never break the site.
  }
}

async function hit(request, env) {
  const body = await request.json().catch(() => ({}));
  const user = await currentUser(request, env);
  if (!(user && user.is_admin)) await recordVisit(request, env, String(body.e || 'view'), body.p, body.r, body.u);
  return new Response(null, { status: 204 });
}

async function adminVisits(request, env, url) {
  await requireAdmin(request, env);
  const days = Math.min(90, Math.max(1, parseInt(url.searchParams.get('days') || '14', 10) || 14));
  const from = algeriaDay(Date.now() - (days - 1) * DAY_MS);
  const q = (sql) => env.DB.prepare(sql).bind(from).all().then((r) => r.results || []);
  const [daily, sources, countries, devices, pages, totals] = await Promise.all([
    q(`SELECT day, COUNT(DISTINCT vid) AS visitors,
              SUM(event = 'view') AS views,
              COUNT(DISTINCT CASE WHEN event = 'tap' THEN vid END) AS taps,
              COUNT(DISTINCT CASE WHEN event = 'try' THEN vid END) AS tries,
              COUNT(DISTINCT CASE WHEN event = 'signup' THEN vid END) AS signups
         FROM visits WHERE day >= ? GROUP BY day`),
    q(`SELECT src AS name, COUNT(DISTINCT day || vid) AS n FROM visits WHERE day >= ? AND event = 'view' GROUP BY src ORDER BY n DESC LIMIT 8`),
    q(`SELECT country AS name, COUNT(DISTINCT day || vid) AS n FROM visits WHERE day >= ? AND event = 'view' GROUP BY country ORDER BY n DESC LIMIT 8`),
    q(`SELECT device AS name, COUNT(DISTINCT day || vid) AS n FROM visits WHERE day >= ? AND event = 'view' GROUP BY device ORDER BY n DESC`),
    q(`SELECT page AS name, COUNT(*) AS n FROM visits WHERE day >= ? AND event = 'view' GROUP BY page ORDER BY n DESC LIMIT 8`),
    q(`SELECT COUNT(DISTINCT day || vid) AS visitors,
              COUNT(DISTINCT CASE WHEN event = 'view' AND page = '/' THEN day || vid END) AS landing,
              COUNT(DISTINCT CASE WHEN event = 'tap' THEN day || vid END) AS taps,
              COUNT(DISTINCT CASE WHEN event = 'try' THEN day || vid END) AS tries,
              COUNT(DISTINCT CASE WHEN event = 'signup' THEN day || vid END) AS signups
         FROM visits WHERE day >= ?`),
  ]);
  // Every day in the range, including days with no visits.
  const byDay = Object.fromEntries(daily.map((d) => [d.day, d]));
  const list = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = algeriaDay(Date.now() - i * DAY_MS);
    list.push({ day: d, visitors: 0, views: 0, taps: 0, tries: 0, signups: 0, ...(byDay[d] || {}) });
  }
  const today = list[list.length - 1];
  const since = await env.DB.prepare('SELECT MIN(day) AS d FROM visits').first();
  return json({ days: list, today, totals: totals[0] || {}, sources, countries, devices, pages, counting_since: since && since.d });
}

// Live counter on the landing page: pictures customers made in the last 7 days (admin tests not counted).
async function publicStats(request, env) {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM generations g JOIN users u ON u.id = g.user_id
      WHERE g.status = 'done' AND u.is_admin = 0 AND g.created_at > ?`
  )
    .bind(Date.now() - 7 * 24 * 3600 * 1000)
    .first();
  return json({ week: (row && row.n) || 0, show_from: parseInt(env.COUNTER_MIN || '100', 10) }, 200, { 'Cache-Control': 'public, max-age=600' });
}

// ---------- Videos (hidden behind a switch while we test) ----------
// A customer turns one of their product pictures into a short video. Videos take minutes, so each
// one is a job: we take the credits, send the picture to the video service (codex-relay, new-api
// format), then check on it from the page and from a cron every minute. When it is ready we copy the
// mp4 into our storage (the service's links expire). If it fails or takes too long, the credits come back.
//
// Who can see it is set on the admin page: off (admins only), beta (chosen accounts) or on (everyone
// who has bought a pack: free sign-up credits cannot pay for videos).

const VIDEO_MODEL = 'wan-3.0';
// Cost at codex-relay (US dollars per second) and our price (credits per second), per level.
const VIDEO_LEVELS = {
  test: { resolution: '480p', short: 480, usdPerSec: 0.0411, creditsPerSec: 1, adminOnly: true },
  standard: { resolution: '720p', short: 720, usdPerSec: 0.0822, creditsPerSec: 2 },
  premium: { resolution: '1080p', short: 1080, usdPerSec: 0.1644, creditsPerSec: 3 },
};
// One quality level: price at the service (with sound) and ours. usdSilent = its price without sound, where that is cheaper.
function vlevel(resolution, usdPerSec, creditsPerSec, extra = {}) {
  return { resolution, short: resolution === '2k' ? 1440 : parseInt(resolution, 10), usdPerSec, creditsPerSec, ...extra };
}
const VIDEO_SECONDS = { min: 5, max: 15, adminMin: 2, adminMax: 30 };
// Video models (codex-relay's models & pricing pages, Dec 2026). Customers see a simple name plus the model's name.
//   levels: price per resolution (usdPerSec = codex-relay, creditsPerSec = ours, about 2x cost at the cheapest credit).
//   seconds: what the model accepts. refs: takes reference pictures ("Your pictures"; never mixed with frames).
//   sound: 'toggle' = generate_audio on/off (free); 'always' = always has sound, the field is not sent.
//          'none' = silent model, the field is not sent.
//   beta: true = only admins see it, until it has been tested on real products.
//   Optional: steps = the only lengths it takes (a level can have its own); endSteps = lengths allowed with a last frame;
//   aspects = shapes it takes; kinds = what it can start from; lastFrame: false = first frame only; maxPrompt = its limit.
const VIDEO_MODELS = {
  'wan-3.0': { levels: VIDEO_LEVELS, seconds: [2, 30], refs: true, sound: 'toggle', beta: false },
  'minimax-h3-video': {
    levels: {
      standard: { resolution: '768p', short: 768, usdPerSec: 0.0714, creditsPerSec: 2 },
      premium: { resolution: '2k', short: 1440, usdPerSec: 0.1143, creditsPerSec: 3 },
    },
    seconds: [4, 15], refs: true, sound: 'always', beta: true,
  },
  'kling-4.0': {
    levels: {
      standard: { resolution: '720p', short: 720, usdPerSec: 0.175, creditsPerSec: 4 },
      premium: { resolution: '1080p', short: 1080, usdPerSec: 0.2625, creditsPerSec: 6 },
    },
    seconds: [3, 30], aspects: ['9:16', '1:1', '16:9'], refs: true, sound: 'always', beta: true,
  },
  'seedance-2.5': {
    levels: {
      test: { resolution: '480p', short: 480, usdPerSec: 0.1201, creditsPerSec: 3, adminOnly: true },
      standard: { resolution: '720p', short: 720, usdPerSec: 0.27, creditsPerSec: 6 },
      premium: { resolution: '1080p', short: 1080, usdPerSec: 0.6683, creditsPerSec: 14 },
    },
    seconds: [4, 30], refs: true, sound: 'toggle', beta: true,
  },
  // The rest of codex-relay's catalog (its images-video guide and pricing/media.json, Dec 2026). extra: true = only listed
  // for the Claude connection (/api/videos/options?all=1), so the studio's model picker stays short.
  'veo-3.1-fast': {
    levels: { standard: vlevel('720p', 0.1, 2, { usdSilent: 0.08 }), premium: vlevel('1080p', 0.12, 3, { usdSilent: 0.1 }) },
    seconds: [4, 8], steps: [4, 6, 8], aspects: ['9:16', '16:9'], refs: false, sound: 'toggle', beta: true, extra: true,
  },
  'veo-3.1': {
    levels: { standard: vlevel('720p', 0.4, 8, { usdSilent: 0.2 }), premium: vlevel('1080p', 0.4, 8, { usdSilent: 0.2 }) },
    seconds: [4, 8], steps: [4, 6, 8], aspects: ['9:16', '16:9'], refs: false, sound: 'toggle', beta: true, extra: true,
  },
  'kling-3.0': {
    levels: { standard: vlevel('720p', 0.126, 3, { usdSilent: 0.084 }), premium: vlevel('1080p', 0.168, 4, { usdSilent: 0.112 }) },
    seconds: [3, 15], aspects: ['9:16', '1:1', '16:9'], refs: false, sound: 'toggle', maxPrompt: 2500, beta: true, extra: true,
  },
  'seedance-2.0': {
    levels: { test: vlevel('480p', 0.0825, 2, { adminOnly: true }), standard: vlevel('720p', 0.1775, 4), premium: vlevel('1080p', 0.443, 9) },
    seconds: [4, 15], refs: true, sound: 'toggle', beta: true, extra: true,
  },
  'seedance-2.0-fast': {
    levels: { test: vlevel('480p', 0.0498, 1, { adminOnly: true }), standard: vlevel('720p', 0.107, 3) },
    seconds: [4, 15], refs: true, sound: 'toggle', beta: true, extra: true,
  },
  'seedance-2.0-mini': {
    levels: { test: vlevel('480p', 0.0227, 1, { adminOnly: true }), standard: vlevel('720p', 0.0488, 1) },
    seconds: [4, 15], refs: true, sound: 'toggle', beta: true, extra: true,
  },
  'seedance-2.5-turbo': {
    levels: { standard: vlevel('720p', 0.22, 5), premium: vlevel('1080p', 0.242, 5) },
    seconds: [4, 30], refs: false, lastFrame: false, sound: 'toggle', maxPrompt: 2500, beta: true, extra: true,
  },
  'wan-2.7': {
    levels: { standard: vlevel('720p', 0.083, 2), premium: vlevel('1080p', 0.137, 3) },
    seconds: [2, 15], refs: true, sound: 'none', beta: true, extra: true,
  },
  'vidu-q3-turbo': {
    levels: { test: vlevel('540p', 0.04, 1, { adminOnly: true }), standard: vlevel('720p', 0.06, 2), premium: vlevel('1080p', 0.07, 2) },
    seconds: [1, 16], refs: false, sound: 'toggle', maxPrompt: 2000, beta: true, extra: true,
  },
  'vidu-q3-pro': {
    levels: { test: vlevel('540p', 0.07, 2, { adminOnly: true }), standard: vlevel('720p', 0.15, 3), premium: vlevel('1080p', 0.16, 4) },
    seconds: [1, 16], refs: false, sound: 'toggle', maxPrompt: 2000, beta: true, extra: true,
  },
  'vidu-q3': {   // reference pictures only
    levels: { test: vlevel('540p', 0.05, 1, { adminOnly: true }), standard: vlevel('720p', 0.1, 2), premium: vlevel('1080p', 0.125, 3) },
    seconds: [3, 16], kinds: ['refs'], refs: true, sound: 'none', beta: true, extra: true,
  },
  'pixverse-v6': {
    levels: {
      test: vlevel('360p', 0.03, 1, { usdSilent: 0.02, adminOnly: true }), standard: vlevel('720p', 0.05, 1, { usdSilent: 0.04 }),
      premium: vlevel('1080p', 0.1, 2, { usdSilent: 0.08 }),
    },
    seconds: [1, 15], endSteps: [5, 8], refs: false, sound: 'toggle', beta: true, extra: true,
  },
  'hailuo-2.3': {
    levels: { standard: vlevel('768p', 0.061, 2), premium: vlevel('1080p', 0.09, 2, { steps: [6] }) },
    seconds: [6, 10], steps: [6, 10], aspects: [], refs: false, lastFrame: false, sound: 'none', maxPrompt: 2000, beta: true, extra: true,
  },
  'hailuo-2.3-fast': {   // needs a first picture
    levels: { standard: vlevel('768p', 0.031, 1), premium: vlevel('1080p', 0.053, 2, { steps: [6] }) },
    seconds: [6, 10], steps: [6, 10], aspects: [], kinds: ['frames'], refs: false, lastFrame: false, sound: 'none', maxPrompt: 2000, beta: true, extra: true,
  },
  'grok-imagine-video': {
    levels: { test: vlevel('480p', 0.08, 2, { adminOnly: true }), standard: vlevel('720p', 0.14, 3), premium: vlevel('1080p', 0.25, 5) },
    seconds: [1, 15], refs: true, lastFrame: false, sound: 'none', beta: true, extra: true,
  },
};
const videoModelsFor = (user) => Object.entries(VIDEO_MODELS).filter(([, m]) => !m.beta || user.is_admin);
// What a model can start from, the shapes it takes ([] = it chooses the shape itself) and the lengths of one level.
const videoKindsOf = (m) => m.kinds || ['text', ...(m.refs ? ['refs'] : []), 'frames'];
const videoAspectsOf = (m) => m.aspects || Object.keys(VIDEO_ASPECTS);
const videoStepsOf = (m, l) => l.steps || m.steps || null;
function videoRange(m, user) {
  const r = user.is_admin ? [VIDEO_SECONDS.adminMin, VIDEO_SECONDS.adminMax] : [VIDEO_SECONDS.min, VIDEO_SECONDS.max];
  return [Math.max(r[0], m.seconds[0]), Math.min(r[1], m.seconds[1])];
}
const VIDEO_ASPECTS = { '9:16': [9, 16], '1:1': [1, 1], '16:9': [16, 9], '3:4': [3, 4] };
// Ready-made motions for product videos. Wan follows one named camera move with a duration far better than
// vague words ("slowly", "cinematic"), and without one it barely moves; so each motion is one clear move,
// timed to the whole clip, starting from the first second. s = the video's length in seconds.
const VIDEO_MOTIONS = {
  orbit: (s) => `Camera orbits smoothly clockwise around the product at product height, a continuous half circle over the full ${s} seconds, keeping it centred in frame and showing its front, side and back. The camera is clearly moving from the first second to the last.`,
  push: (s) => `Camera starts on a wide shot of the product and pushes forward steadily over the full ${s} seconds, ending in a tight close-up on its label and details. Clear forward movement, the background shifts with perspective.`,
  light: (s) => `A bright band of light sweeps slowly from left to right across the product over ${s} seconds, so highlights and reflections glide across its surface and shadows move with it, while the camera drifts gently closer.`,
  reveal: (s) => `Starts on an extreme close-up of the product's texture and details, then the camera pulls back steadily over ${s} seconds to reveal the whole product in its setting.`,
  spin: (s) => `The product turns a full 360 degrees on a slowly rotating turntable over ${s} seconds, showing every side, while the camera stays fixed at product height.`,
  float: (s) => `The product lifts gently off the surface and floats in the air, rotating slowly, with soft light particles drifting around it, over ${s} seconds; the camera slowly circles it.`,
};
// Camera moves for videos made from a description, your pictures or frames ('auto' lets the description lead).
const VIDEO_CAMERAS = {
  auto: () => '',
  push: (s) => `The camera pushes in slowly and steadily toward the main subject over the full ${s} seconds.`,
  orbit: (s) => `The camera orbits smoothly around the main subject over the full ${s} seconds, keeping it centred.`,
  pan: (s) => `The camera pans smoothly from left to right across the scene over the full ${s} seconds.`,
  pull: (s) => `The camera starts close on the details and pulls back steadily over ${s} seconds to reveal the whole scene.`,
  crane: (s) => `The camera rises smoothly upward like a crane shot over ${s} seconds, ending with a view from above.`,
  handheld: () => 'Handheld camera with natural, subtle movement, like an authentic lifestyle social media video.',
  static: () => 'The camera stays completely still on a tripod; only the subject and the scene move.',
};
// Optional "Director" choices. Each is one short sentence added to the prompt; 'auto' adds nothing.
const VIDEO_SPEEDS = {
  normal: '',
  gentle: 'All movement is slow, smooth and calm.',
  dynamic: 'Movement is fast and energetic, with dynamic camera work.',
};
const VIDEO_LOOKS = {
  auto: '',
  bright: 'Bright, clean commercial look with vivid, true colours.',
  luxury: 'Luxury look: dark elegant background, rich contrast and warm golden highlights.',
  cinematic: 'Cinematic film look: shallow depth of field, soft film grain and rich colour grading.',
  soft: 'Soft pastel look: airy, light and gentle.',
  night: 'Night look: deep shadows with colourful neon reflections.',
};
const VIDEO_LIGHTS = {
  auto: '',
  daylight: 'Natural daylight.',
  golden: 'Warm golden-hour sunlight with long soft shadows.',
  studio: 'Clean studio softbox lighting.',
  dramatic: 'Dramatic low-key lighting from one strong light, with deep shadows.',
};
const VIDEO_MUSIC = {
  calm: 'Soft, modern background music, no voice.',
  upbeat: 'Upbeat, modern background music, no voice.',
  luxury: 'Elegant, luxurious background music, no voice.',
  energetic: 'Energetic background music with a strong beat, no voice.',
};
const oneOf = (map, v, fallback) => (Object.prototype.hasOwnProperty.call(map, v) ? v : fallback);

// What must not change. Kept short: long "keep it still" wording makes the model freeze the shot.
const VIDEO_KEEP =
  'The product itself stays identical to the picture: same shape, proportions, colors, logo, label and text, ' +
  'in sharp focus. No people, hands or new text. Smooth professional advertising video.';
const VIDEO_DAILY = 5;          // videos per account per 24 hours (admins: 30)
const VIDEO_AT_ONCE = 2;        // videos being made at the same time per account
const VIDEO_TIMEOUT_MS = 30 * 60 * 1000;
const VIDEO_KEEP_DAYS = 60;
const VIDEO_MAX_BYTES = 200 * 1024 * 1024;

let videoTablesReady = false;
async function ensureVideoTables(env) {
  if (videoTablesReady) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS videos (
      id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, generation_id TEXT NOT NULL,
      model TEXT NOT NULL, level TEXT NOT NULL, resolution TEXT NOT NULL, aspect TEXT NOT NULL,
      seconds INTEGER NOT NULL, sound INTEGER NOT NULL DEFAULT 1, motion TEXT NOT NULL, prompt TEXT NOT NULL,
      credits INTEGER NOT NULL DEFAULT 0, quote INTEGER NOT NULL DEFAULT 0, cost_usd REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL, task_id TEXT, video_key TEXT, error TEXT, raw TEXT,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, finished_at INTEGER)`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS videos_user ON videos (user_id, created_at)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS videos_status ON videos (status, updated_at)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)'),
  ]);
  // "idea" is what the customer typed (shown under the video and reused by "Make another"). Older databases get it here.
  const cols = await env.DB.prepare("SELECT name FROM pragma_table_info('videos')").all();
  if (!cols.results.some((c) => c.name === 'idea')) {
    try { await env.DB.prepare('ALTER TABLE videos ADD COLUMN idea TEXT').run(); } catch (err) { /* another request added it first */ }
  }
  videoTablesReady = true;
}

async function videoSettings(env) {
  await ensureVideoTables(env);
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'video'").first();
  let s = {};
  try { s = row ? JSON.parse(row.value) : {}; } catch { s = {}; }
  const mode = ['off', 'beta', 'on'].includes(s.mode) ? s.mode : 'off';
  const beta = Array.isArray(s.beta) ? s.beta.map(Number).filter(Boolean) : [];
  return { mode, beta };
}

// 'yes': can make videos. 'buy': would see videos but must buy a pack first. null: hidden.
async function videoAccess(env, user) {
  if (!user) return null;
  if (user.is_admin) return 'yes';
  const { mode, beta } = await videoSettings(env);
  if (mode === 'beta' && beta.includes(user.id)) return 'yes';
  if (mode !== 'on') return null;
  const paid = await env.DB.prepare("SELECT 1 FROM payments WHERE user_id = ? AND status = 'approved' LIMIT 1").bind(user.id).first();
  return paid ? 'yes' : 'buy';
}

function videoQuote(level, seconds, model = VIDEO_MODEL, sound = true) {
  const l = (VIDEO_MODELS[model] || VIDEO_MODELS[VIDEO_MODEL]).levels[level];
  return { credits: Math.ceil(l.creditsPerSec * seconds), cost: Math.round((!sound && l.usdSilent ? l.usdSilent : l.usdPerSec) * seconds * 10000) / 10000 };
}

function videoService(env) {
  const base = env.VIDEO_API_BASE || env.IMAGE_API_BASE;
  const key = env.VIDEO_API_KEY || env.IMAGE_API_KEY;
  if (!base || !key) fail(503, 'The video service is not set up.');
  const clean = base.replace(/\/+$/, '');
  return { base: clean, key, model: env.VIDEO_MODEL || VIDEO_MODEL };
}
// The same service, for the model the customer chose.
function videoServiceFor(env, model) {
  return { ...videoService(env), model };
}

// Reads a value from the first of several places an answer may keep it.
function pick(obj, paths) {
  for (const p of paths) {
    const v = p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}
const VIDEO_DONE = ['completed', 'succeeded', 'success', 'succeed', 'finished', 'done'];
const VIDEO_FAILED = ['failed', 'failure', 'fail', 'error', 'cancelled', 'canceled', 'expired', 'rejected'];

function videoRow(v) {
  return {
    id: v.id, generation_id: v.generation_id, model: v.model, level: v.level, resolution: v.resolution, aspect: v.aspect,
    seconds: v.seconds, sound: !!v.sound, motion: v.motion, idea: v.idea || '', credits: v.credits, status: v.status,
    error: v.status === 'failed' ? (v.error || 'The video could not be made.') : null,
    created_at: v.created_at, finished_at: v.finished_at,
    video_url: v.status === 'done' ? `/api/videos/${v.id}/file` : null,
    preview_url: v.output_key ? `/files/p/${v.output_key}` : hasPoster(v) ? `/api/videos/${v.id}/poster` : null,
  };
}

// A video made on the phone has a small picture of its own (videos/<id>.jpg); the row's raw notes say so.
const videoPosterKey = (id) => `videos/${id}.jpg`;
function hasPoster(v) {
  if (v.status !== 'done' || !v.raw || !String(v.model || '').startsWith('animate-')) return false;
  try { return !!JSON.parse(v.raw).poster; } catch { return false; }
}

// The models this key can use right now (GET /v1/models), or null when the service does not say. Kept for 5 minutes.
let serviceModels = { at: 0, ids: null };
async function videoServiceModels(env) {
  if (Date.now() - serviceModels.at < 5 * 60 * 1000) return serviceModels.ids;
  let ids = null;
  try {
    const svc = videoService(env);
    const res = await fetch(`${svc.base}/models`, { headers: { Authorization: `Bearer ${svc.key}` }, signal: AbortSignal.timeout(5000) });
    const data = res.ok ? await res.json() : null;
    if (data && Array.isArray(data.data) && data.data.length) ids = data.data.map((m) => String(m.id));
  } catch { ids = null; }
  serviceModels = { at: Date.now(), ids };
  return ids;
}

// When each model last worked and was last refused as "temporarily unavailable" (last 24 hours), so Claude can pick one that is up.
async function videoModelHealth(env) {
  const rows = await env.DB.prepare(
    `SELECT model, MAX(CASE WHEN status IN ('running', 'saving', 'done') THEN created_at END) AS worked,
            MAX(CASE WHEN status = 'failed' AND (error LIKE '%model_unavailable%' OR error LIKE '%model_not_found%') THEN created_at END) AS refused
       FROM videos WHERE created_at > ? GROUP BY model`
  ).bind(Date.now() - 24 * 3600 * 1000).all();
  return new Map(rows.results.map((r) => [r.model, r]));
}

async function videoOptions(request, env) {
  const user = await requireUser(request, env);
  const access = await videoAccess(env, user);
  if (!access) fail(404, 'Not found.');
  const levelsOf = (m) => Object.entries(m.levels)
    .filter(([, l]) => !l.adminOnly || user.is_admin)
    .map(([id, l]) => ({ id, resolution: l.resolution, credits_per_second: l.creditsPerSec, ...(user.is_admin ? { usd_per_second: l.usdPerSec } : {}) }));
  // ?all=1 (the Claude connection): every model, what each one accepts, and whether it is up.
  const all = new URL(request.url).searchParams.get('all') === '1';
  const [listed, health] = all ? await Promise.all([videoServiceModels(env), videoModelHealth(env)]) : [null, null];
  const models = videoModelsFor(user).filter(([, m]) => all || !m.extra).map(([id, m]) => {
    const [min, max] = videoRange(m, user);
    const base = { id, levels: levelsOf(m), seconds: { min, max }, refs: m.refs, sound: m.sound, beta: m.beta, aspects: videoAspectsOf(m) };
    if (!all) return base;
    const h = health.get(id) || {};
    const down = (listed && !listed.includes(id)) || (h.refused && h.refused > (h.worked || 0) && h.refused > Date.now() - 3600 * 1000);
    return {
      ...base, kinds: videoKindsOf(m), last_frame: m.lastFrame !== false && videoKindsOf(m).includes('frames'),
      levels: base.levels.map((l) => ({ ...l, only_seconds: videoStepsOf(m, m.levels[l.id]) || undefined })),
      last_frame_seconds: m.endSteps || undefined,
      status: listed && !listed.includes(id) ? 'not offered by the video service right now' : down ? 'refused in the last hour' : h.worked ? 'working' : 'not tried today',
    };
  });
  const levels = levelsOf(VIDEO_MODELS[VIDEO_MODEL]);
  const perCredit = PACKS.map((p) => p.dzd / p.credits);
  return json({
    access, admin: !!user.is_admin, credits: user.credits, levels, models, default_model: VIDEO_MODEL,
    seconds: user.is_admin ? { min: VIDEO_SECONDS.adminMin, max: VIDEO_SECONDS.adminMax } : { min: VIDEO_SECONDS.min, max: VIDEO_SECONDS.max },
    aspects: Object.keys(VIDEO_ASPECTS), motions: Object.keys(VIDEO_MOTIONS), kinds: VIDEO_KINDS, max_refs: VIDEO_MAX_REFS,
    cameras: Object.keys(VIDEO_CAMERAS), speeds: Object.keys(VIDEO_SPEEDS), looks: Object.keys(VIDEO_LOOKS),
    lights: Object.keys(VIDEO_LIGHTS), music: Object.keys(VIDEO_MUSIC),
    dzd_per_credit: { low: Math.min(...perCredit), high: Math.max(...perCredit) },
    daily: user.is_admin ? 30 : VIDEO_DAILY,
  });
}

// Four ways to start a video:
//   product  one of the user's product pictures + a ready-made motion (JSON body; the original panel)
//   text     a description only (wan-3.0 text-to-video)
//   refs     a description + 1-4 reference pictures (wan-3.0 reference mode, the subject is kept)
//   frames   a first frame (+ an optional last frame) and an optional description (wan-3.0 strict frame mode)
// The last three come as a form: each picture is an upload (img0..img3) or one of the user's own pictures (img0_gen..).
const VIDEO_KINDS = ['text', 'refs', 'frames'];
const VIDEO_MAX_REFS = 4;
const SIZE_ASPECT = { square: '1:1', tall: '2:3', wide: '3:2' };

async function startVideo(request, env) {
  const user = await requireUser(request, env);
  const access = await videoAccess(env, user);
  if (!access) fail(404, 'Not found.');
  if (access === 'buy') fail(402, 'Videos are for customers who have bought a pack. Buy a pack to make videos.');
  const isForm = /multipart\/form-data|application\/x-www-form-urlencoded/.test(request.headers.get('Content-Type') || '');
  let form = null, body;
  if (isForm) {
    form = await request.formData();
    body = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'));
    body.sound = body.sound !== '0' && body.sound !== 'false';
  } else {
    body = await readJson(request);
  }
  const kind = isForm ? String(body.kind || '') : 'product';
  if (isForm && !VIDEO_KINDS.includes(kind)) fail(400, 'Please choose how to start the video.');

  const modelId = String(body.model || VIDEO_MODEL);
  const vm = VIDEO_MODELS[modelId];
  if (!vm || (vm.beta && !user.is_admin)) fail(400, 'Please choose a video model.');
  if (kind === 'refs' && !vm.refs) fail(400, 'This model does not take reference pictures yet. Choose Wan 3.0.');
  if (!videoKindsOf(vm).includes(kind === 'product' ? 'frames' : kind)) {
    fail(400, videoKindsOf(vm).includes('refs') ? 'This model only works from reference pictures.' : 'This model needs a first picture.');
  }
  const level = String(body.level || '');
  const l = vm.levels[level];
  if (!l || (l.adminOnly && !user.is_admin)) fail(400, 'Please choose a level.');
  const seconds = parseInt(body.seconds, 10);
  const range = videoRange(vm, user);
  if (!(seconds >= range[0] && seconds <= range[1])) fail(400, `Choose a length from ${range[0]} to ${range[1]} seconds.`);
  const steps = videoStepsOf(vm, l);
  if (steps && !steps.includes(seconds)) fail(400, `This model makes videos of ${steps.join(', ')} seconds at this level.`);
  const sound = vm.sound === 'always' ? true : vm.sound === 'none' ? false : body.sound !== false;
  const soundLine = sound ? VIDEO_MUSIC[oneOf(VIDEO_MUSIC, String(body.music || ''), 'calm')] : 'No sound.';
  // Director choices (all optional). Unknown values fall back to the default instead of failing.
  const speed = VIDEO_SPEEDS[oneOf(VIDEO_SPEEDS, String(body.speed || ''), 'normal')];
  const look = VIDEO_LOOKS[oneOf(VIDEO_LOOKS, String(body.look || ''), 'auto')];
  const light = VIDEO_LIGHTS[oneOf(VIDEO_LIGHTS, String(body.light || ''), 'auto')];
  const avoid = String(body.avoid || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const avoidLine = avoid ? `Avoid: ${avoid}.` : '';

  // What the video starts from, checked before anything is charged.
  let gen = null, motion, aspect, ratio, prompt, idea = '';
  const pictures = [];   // { key } of a stored picture, or { bytes, type } of an upload (stored after the charge)
  if (kind === 'product') {
    motion = String(body.motion || '');
    if (!VIDEO_MOTIONS[motion]) fail(400, 'Please choose a motion.');
    gen = await env.DB.prepare(
      "SELECT id, user_id, style, size, output_key FROM generations WHERE id = ? AND status = 'done'"
    ).bind(String(body.generation_id || '')).first();
    if (!gen || (gen.user_id !== user.id && !user.is_admin)) fail(404, 'Picture not found.');
    if (gen.style === 'free' && !user.is_admin) fail(400, 'Videos are made from product pictures.');
    // The picture is the first frame, so the video takes the picture's shape.
    aspect = SIZE_ASPECT[gen.size] || '1:1';
    ratio = 'adaptive';
    const extra = String(body.note || '').replace(/\s+/g, ' ').trim().slice(0, user.is_admin ? 500 : 300);
    prompt = [VIDEO_MOTIONS[motion](seconds), speed, extra, look, light, avoidLine, VIDEO_KEEP, soundLine].filter(Boolean).join(' ');
    idea = extra;
    pictures.push({ key: gen.output_key });
  } else {
    motion = kind;
    const text = String(body.prompt || '').trim().slice(0, 1500);
    if (kind !== 'frames' && text.length < 5) fail(400, 'Please describe the video you want.');
    if (kind === 'frames') {
      aspect = 'auto';
      ratio = 'adaptive';
    } else {
      aspect = String(body.aspect || '');
      if (!VIDEO_ASPECTS[aspect]) fail(400, 'Please choose a shape.');
      if (!videoAspectsOf(vm).length) aspect = 'auto';
      else if (!videoAspectsOf(vm).includes(aspect)) fail(400, `This model makes these shapes: ${videoAspectsOf(vm).join(', ')}.`);
      ratio = aspect;
    }
    const slots = kind === 'refs' ? VIDEO_MAX_REFS : kind === 'frames' ? 2 : 0;
    for (let i = 0; i < slots; i++) {
      const file = form.get('img' + i);
      const genId = String(form.get('img' + i + '_gen') || '');
      if (file instanceof File && file.size > 0) {
        if (!IMAGE_TYPES.includes(file.type)) fail(400, 'Use JPG, PNG or WebP pictures.');
        if (file.size > MAX_BYTES) fail(413, 'Each picture must be 8 MB or smaller.');
        pictures.push({ slot: i, bytes: new Uint8Array(await file.arrayBuffer()), type: file.type });
      } else if (genId) {
        const g = await env.DB.prepare("SELECT user_id, output_key FROM generations WHERE id = ? AND status = 'done'").bind(genId).first();
        if (!g || (g.user_id !== user.id && !user.is_admin)) fail(404, 'Picture not found.');
        pictures.push({ slot: i, key: g.output_key });
      }
    }
    if (kind === 'refs' && !pictures.length) fail(400, 'Add at least one picture.');
    if (kind === 'frames' && !pictures.some((p) => p.slot === 0)) fail(400, 'Add the first frame.');
    if (kind === 'frames' && pictures.some((p) => p.slot === 1)) {
      if (vm.lastFrame === false) fail(400, 'This model takes a first picture only, not a last one.');
      if (vm.endSteps && !vm.endSteps.includes(seconds)) fail(400, `With a last picture this model makes videos of ${vm.endSteps.join(' or ')} seconds.`);
    }
    const camera = VIDEO_CAMERAS[oneOf(VIDEO_CAMERAS, String(body.camera || ''), 'auto')](seconds);
    prompt = [text, camera, speed, look, light, avoidLine, soundLine].filter(Boolean).join(' ');
    idea = text;
  }

  if (vm.maxPrompt) prompt = prompt.slice(0, vm.maxPrompt);

  // The price shown on the phone is only a display: the server decides, and asks again if it changed.
  const quote = videoQuote(level, seconds, modelId, sound);
  if (parseInt(body.credits, 10) !== quote.credits) {
    return json({ error: 'The price has changed. Please check it and confirm again.', credits: quote.credits }, 409);
  }

  const now = Date.now();
  const counts = await env.DB.prepare(
    `SELECT SUM(CASE WHEN created_at > ?2 AND status != 'failed' THEN 1 ELSE 0 END) AS today,
            SUM(CASE WHEN status IN ('starting', 'running', 'saving') THEN 1 ELSE 0 END) AS busy
       FROM videos WHERE user_id = ?1`
  ).bind(user.id, now - 24 * 3600 * 1000).first();
  if ((counts.busy || 0) >= VIDEO_AT_ONCE) fail(429, 'You already have videos being made. Please wait for them to finish.');
  if ((counts.today || 0) >= (user.is_admin ? 30 : VIDEO_DAILY)) fail(429, 'You reached today\'s video limit. Please try again tomorrow.');

  const svc = videoServiceFor(env, modelId);
  const credits = user.is_admin ? 0 : quote.credits;  // admins test for free (codex-relay still bills you)
  if (credits) await charge(env, user.id, credits);

  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO videos (id, user_id, generation_id, model, level, resolution, aspect, seconds, sound, motion, prompt,
                         credits, quote, cost_usd, status, created_at, updated_at, idea)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'starting', ?, ?, ?)`
  ).bind(id, user.id, gen ? gen.id : '', svc.model, level, l.resolution, aspect, seconds, sound ? 1 : 0, motion, prompt,
    credits, quote.credits, quote.cost, now, now, idea.slice(0, 1500)).run();

  // Pictures go as private links that work for an hour (the job may wait in a queue first).
  // Uploads are kept as inputs/vid-<video id>-<n> and removed with the video.
  const links = [];
  try {
    for (const p of pictures) {
      if (p.bytes) {
        p.key = `inputs/vid-${id}-${p.slot + 1}`;
        await env.BUCKET.put(p.key, p.bytes, { httpMetadata: { contentType: p.type } });
      }
      links.push({ slot: p.slot, url: await signedLink(env, p.key, 60) });
    }
  } catch (err) {
    await failVideo(env, { id, user_id: user.id, credits }, 'Could not save the pictures: ' + (err && err.message), null);
    fail(502, 'Your pictures could not be saved. Your credits were given back. Please try again.');
  }

  // codex-relay's video API (its integration guide): POST /v1/videos with only the fields the model takes
  // (anything else is refused). wan-3.0: seconds 2-30, resolution 480p/720p/1080p, aspect_ratio, generate_audio,
  // input_reference = start frame, last_frame = end frame, reference_images = 0-10 pictures (https links).
  // Frames and reference pictures can't be mixed; with a start frame the video takes the picture's shape.
  const request_ = { model: svc.model, prompt, seconds, resolution: l.resolution };
  if (vm.sound === 'toggle') request_.generate_audio = sound;
  if ((kind === 'text' || kind === 'refs') && aspect !== 'auto') request_.aspect_ratio = aspect;
  if (kind === 'product') request_.input_reference = links[0].url;
  if (kind === 'frames') {
    request_.input_reference = links.find((x) => x.slot === 0).url;
    const last = links.find((x) => x.slot === 1);
    if (last) request_.last_frame = last.url;
  }
  if (kind === 'refs') request_.reference_images = links.map((x) => x.url);

  // The guide: retry a start at most once, and only when the service says it is busy or briefly down
  // (never after a lost answer: that video may already be running and paid).
  let res, text = '', data = null, requestId = '';
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      res = await fetch(`${svc.base}/videos`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${svc.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(request_),
      });
      requestId = [requestId, res.headers.get('X-Request-Id') || ''].filter(Boolean).join(', ');
      text = await res.text();
      try { data = JSON.parse(text); } catch { data = null; }
    } catch (err) {
      text = `Could not reach the video service: ${err && err.message}`;
      break;
    }
    if (attempt === 1 && (res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, res.status === 429 ? 1500 : 3000));
      continue;
    }
    break;
  }
  const taskId = data && pick(data, ['task_id', 'id', 'data.task_id', 'data.id', 'output.task_id']);
  if (!res || !res.ok || !taskId) {
    const reason = (data && pick(data, ['error.message', 'message', 'error', 'msg'])) || text.slice(0, 200) || 'no answer';
    const shown = JSON.parse(JSON.stringify(request_, (k, v) => (typeof v === 'string' && v.includes('/pub/') ? '(private link)' : v)));
    const code = String((data && (pick(data, ['error.code', 'code']))) || '');
    await failVideo(env, { id, user_id: user.id, credits }, `Start failed (${res ? res.status : 'network'}${code ? ' ' + code : ''}): ${reason}`,
      JSON.stringify({ request: shown, request_id: requestId, answer: text.slice(0, 1500) }));
    if (code === 'content_policy_violation' || code === 'generation_rejected') fail(422, 'The video service refused this picture or description (its content rules). Please change it and try again. Your credits were given back.');
    if (code === 'invalid_input_image') fail(422, 'The video service could not use this picture. Please try another picture. Your credits were given back.');
    if (code === 'model_unavailable' || code === 'model_not_found') fail(503, `The model ${svc.model} is not available at the video service right now. Your credits were given back. Please try another model, or try again later.`);
    if (user.is_admin && (code === 'insufficient_user_quota' || code === 'pre_consume_token_quota_failed')) fail(502, `The balance or spend limit of the video service key is used up (${code}). Top it up at codex-relay.`);
    fail(502, 'The video service did not accept the video. Your credits were given back. Please try again later.');
  }
  await env.DB.prepare("UPDATE videos SET status = 'running', task_id = ?, raw = ?, updated_at = ? WHERE id = ?")
    .bind(String(taskId), (requestId ? `request ${requestId}: ` : '') + text.slice(0, 1500), Date.now(), id).run();
  const row = await env.DB.prepare(
    'SELECT v.*, g.output_key FROM videos v LEFT JOIN generations g ON g.id = v.generation_id WHERE v.id = ?'
  ).bind(id).first();
  return json({ video: videoRow(row), credits: await getCredits(env, user.id) }, 201);
}

async function failVideo(env, v, reason, raw, quiet = false) {
  const row = await env.DB.prepare(
    "UPDATE videos SET status = 'failed', error = ?, raw = COALESCE(?, raw), updated_at = ?, finished_at = ? WHERE id = ? AND status != 'failed' AND status != 'done' RETURNING id"
  ).bind(String(reason).slice(0, 500), raw ? String(raw).slice(0, 3000) : null, Date.now(), Date.now(), v.id).first();
  if (row) {
    await refund(env, v.user_id, v.credits || 0);
    if (!quiet) await logError(env, 'video', 0, `video ${v.id}: ${reason}`);
  }
}

// Asks the service about one running job and moves it on: still working, failed, or done (saved to storage).
async function checkVideo(env, v) {
  if (isAnimate(v)) return checkAnimation(env, v);
  const svc = videoService(env);
  if (Date.now() - v.created_at > VIDEO_TIMEOUT_MS) {
    return failVideo(env, v, 'Took more than 30 minutes.');
  }
  // Only one checker at a time: claim the job by touching updated_at.
  const claimed = await env.DB.prepare("UPDATE videos SET updated_at = ? WHERE id = ? AND status = 'running' AND updated_at = ? RETURNING id")
    .bind(Date.now(), v.id, v.updated_at).first();
  if (!claimed) return;
  let res, text = '', data = null;
  try {
    res = await fetch(`${svc.base}/videos/${encodeURIComponent(v.task_id)}`, { headers: { Authorization: `Bearer ${svc.key}` } });
    text = await res.text();
    try { data = JSON.parse(text); } catch { data = null; }
  } catch { return; }  // the service is unreachable for a moment: try again next time
  if (!res.ok || !data) {
    if (res.status === 404 || (data && data.code === 'task_not_exist')) return failVideo(env, v, 'The video service lost the job.', text);
    return;
  }
  const status = String(pick(data, ['status', 'data.status', 'state', 'task_status', 'output.task_status', 'data.task_status']) || '').toLowerCase();
  if (VIDEO_FAILED.includes(status)) {
    const code = pick(data, ['error.code']);
    if (code === 'content_policy_violation' || code === 'generation_rejected') {
      return failVideo(env, v, 'The video service refused this picture or description (its content rules). Please change it and try again.', text);
    }
    if (code === 'invalid_input_image') return failVideo(env, v, 'The video service could not use this picture. Please try another picture.', text);
    const reason = pick(data, ['error.message', 'fail_reason', 'data.fail_reason', 'error', 'message', 'output.message', 'data.error']) || status;
    return failVideo(env, v, `The video service said: ${typeof reason === 'string' ? reason : JSON.stringify(reason)}`, text);
  }
  if (!VIDEO_DONE.includes(status)) {
    await env.DB.prepare('UPDATE videos SET raw = ? WHERE id = ?').bind(text.slice(0, 1500), v.id).run();
    return;
  }
  // Done: find the video, copy it into our storage.
  let url = pick(data, ['url', 'video_url', 'data.url', 'data.video_url', 'output.video_url', 'data.output.video_url',
    'video.url', 'data.video.url', 'result.video_url', 'data.result.video_url', 'metadata.url', 'data.videos.0.url', 'videos.0.url']);
  if (!url) {
    const m = text.match(/https?:\/\/[^"'\s]+\.mp4[^"'\s]*/i);
    if (m) url = m[0].replace(/\\u0026/g, '&').replace(/\\\//g, '/');
  }
  const claim = await env.DB.prepare("UPDATE videos SET status = 'saving', raw = ?, updated_at = ? WHERE id = ? AND status = 'running' RETURNING id")
    .bind(text.slice(0, 1500), Date.now(), v.id).first();
  if (!claim) return;
  try {
    const target = url ? new URL(String(url), svc.base) : new URL(`${svc.base}/videos/${encodeURIComponent(v.task_id)}/content`);
    const sameHost = target.host === new URL(svc.base).host;
    const file = await fetch(target, sameHost ? { headers: { Authorization: `Bearer ${svc.key}` } } : {});
    const type = (file.headers.get('Content-Type') || '').toLowerCase();
    if (!file.ok || type.includes('json') || type.includes('html')) throw new Error(`download answered ${file.status} ${type}`);
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength < 1000 || bytes.byteLength > VIDEO_MAX_BYTES) throw new Error(`video size ${bytes.byteLength} bytes`);
    const key = `videos/${v.id}.mp4`;
    await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: 'video/mp4' } });
    await env.DB.prepare("UPDATE videos SET status = 'done', video_key = ?, updated_at = ?, finished_at = ? WHERE id = ?")
      .bind(key, Date.now(), Date.now(), v.id).run();
  } catch (err) {
    // Could not save it this time: back to 'running' so the next check tries again (until the time limit).
    await env.DB.prepare("UPDATE videos SET status = 'running', error = ?, updated_at = ? WHERE id = ? AND status = 'saving'")
      .bind(`Saving: ${err && err.message}`.slice(0, 300), Date.now(), v.id).run();
    if (Date.now() - v.created_at > 10 * 60 * 1000) await logError(env, 'video', 0, `video ${v.id} saving: ${err && err.message}`);
  }
}

// Checks the jobs still being made (at most `limit`, oldest check first). Used by the cron and by pages.
async function checkRunningVideos(env, userId = null, limit = 10) {
  await ensureVideoTables(env);
  const rows = await env.DB.prepare(
    `SELECT * FROM videos WHERE status = 'running' AND (?1 IS NULL OR user_id = ?1) AND updated_at < ?2
      ORDER BY updated_at ASC LIMIT ?3`
  ).bind(userId, Date.now() - 6000, limit).all();
  for (const v of rows.results) {
    try { await checkVideo(env, v); } catch (err) { console.error('video check', v.id, err); }
  }
  // Jobs stuck between steps (the Worker stopped mid-way) for more than 10 minutes.
  const stuck = await env.DB.prepare(
    "SELECT * FROM videos WHERE status IN ('starting', 'saving') AND updated_at < ?"
  ).bind(Date.now() - 10 * 60 * 1000).all();
  for (const v of stuck.results) {
    if (v.status === 'saving') {
      await env.DB.prepare("UPDATE videos SET status = 'running' WHERE id = ? AND status = 'saving'").bind(v.id).run();
    } else {
      await failVideo(env, v, 'The video never started.');
    }
  }
}

async function listVideos(request, env) {
  const user = await requireUser(request, env);
  if (!(await videoAccess(env, user))) fail(404, 'Not found.');
  await checkRunningVideos(env, user.id, 3);
  const rows = await env.DB.prepare(
    `SELECT v.*, g.output_key FROM videos v LEFT JOIN generations g ON g.id = v.generation_id
      WHERE v.user_id = ? ORDER BY v.created_at DESC LIMIT 60`
  ).bind(user.id).all();
  const favs = await favoriteIds(env, user.id);
  return json({ videos: rows.results.map((r) => ({ ...videoRow(r), fav: favs.has(r.id) })), credits: await getCredits(env, user.id) });
}

async function videoFile(request, env, id) {
  const user = await requireUser(request, env);
  await ensureVideoTables(env);
  const v = await env.DB.prepare("SELECT user_id, video_key FROM videos WHERE id = ? AND status = 'done'").bind(id).first();
  if (!v || (v.user_id !== user.id && !user.is_admin)) fail(404, 'Not found.');
  // Phones play videos in pieces (Range requests); R2 serves exactly the piece asked for.
  const object = await env.BUCKET.get(v.video_key, { range: request.headers });
  if (!object) fail(404, 'Not found.');
  const headers = {
    'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
  };
  const download = new URL(request.url).searchParams.get('download');
  if (download) headers['Content-Disposition'] = `attachment; filename="lamsa-video-${id.slice(0, 8)}.mp4"`;
  const r = object.range;
  if (r && request.headers.get('Range') && object.size) {
    const start = r.offset != null ? r.offset : Math.max(0, object.size - r.suffix);
    const length = r.length != null ? r.length : object.size - start;
    headers['Content-Range'] = `bytes ${start}-${start + length - 1}/${object.size}`;
    headers['Content-Length'] = String(length);
    return new Response(object.body, { status: 206, headers });
  }
  if (object.size) headers['Content-Length'] = String(object.size);
  return new Response(object.body, { headers });
}

async function videoPoster(request, env, id) {
  const user = await requireUser(request, env);
  await ensureVideoTables(env);
  const v = await env.DB.prepare("SELECT user_id FROM videos WHERE id = ? AND status = 'done'").bind(id).first();
  if (!v || (v.user_id !== user.id && !user.is_admin)) fail(404, 'Not found.');
  const object = await env.BUCKET.get(videoPosterKey(id));
  if (!object) fail(404, 'Not found.');
  return new Response(object.body, { headers: {
    'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff',
    ...(object.size ? { 'Content-Length': String(object.size) } : {}),
  } });
}

async function deleteVideo(request, env, id) {
  const user = await requireUser(request, env);
  await ensureVideoTables(env);
  const v = await env.DB.prepare("SELECT user_id, video_key, status FROM videos WHERE id = ?").bind(id).first();
  if (!v || (v.user_id !== user.id && !user.is_admin)) fail(404, 'Not found.');
  if (!['done', 'failed'].includes(v.status)) fail(409, 'This video is still being made.');
  if (v.video_key) await env.BUCKET.delete(v.video_key);
  await env.BUCKET.delete([...videoInputKeys(id), videoPosterKey(id)]);
  await env.DB.prepare('DELETE FROM videos WHERE id = ?').bind(id).run();
  await forgetFavorite(env, id);
  return json({ ok: true });
}

// ----- Animate: a video Claude writes from the customer's description, recorded into an MP4 on their phone -----
// The customer describes the video (and adds pictures). Claude answers with a video script (src/movie.js); the customer's phone
// plays it (public/assets/animate-movie.js) and the customer can ask for changes in a chat. When they like it, the phone records the
// video and uploads the finished MP4. There are no templates: every video is written for what the customer asked.
// A video made here is a row in the same `videos` table, with the same credits, limits, polling and "My videos" as the AI videos:
// model "animate-movie", level "animate", `prompt` = the script (JSON). The row is 'running' with task_id 'phone' until the file arrives
// (PUT /api/animate/:id/file), the phone gives up (POST /api/animate/:id/fail) or 10 minutes pass; the last two give the credits back.
// Claude is reached with PLAN_MODEL (+ PLAN_API_BASE / PLAN_API_KEY / PLAN_API_STYLE; by default the image service's address and key).
// Writing and changing the script is free (a few tries an hour); the credits are taken when the phone starts recording.
const ANIMATE_CREDITS = 3;                  // price of one video; admins make them free (env ANIMATE_CREDITS can change it)
const ANIMATE_PHONE_TIMEOUT_MS = 10 * 60 * 1000;   // a phone that never sends the file
const ANIMATE_MAX_BYTES = 40 * 1024 * 1024; // a 15 s video is 5-12 MB
const ANIMATE_PLANS_PER_HOUR = 40;          // times Claude writes or changes a video, per account per hour (admins: 150)
const ANIMATE_ASK_MS = 90 * 1000;           // writing a whole video takes a while
const ANIMATE_THUMB_MAX = 150 * 1024;       // a small copy of a picture, only sent to Claude when PLAN_VISION is on
const isAnimate = (v) => String(v.model || '').startsWith('animate-');

const animatePrice = (env) => {
  const n = parseInt(env.ANIMATE_CREDITS, 10);
  return n >= 0 && n <= 50 ? n : ANIMATE_CREDITS;
};

function animateModel(env) {
  const base = String(env.PLAN_API_BASE || env.IMAGE_API_BASE || '').replace(/\/+$/, '');
  const key = env.PLAN_API_KEY || env.IMAGE_API_KEY;
  return env.PLAN_MODEL && base && key ? { base, key, model: env.PLAN_MODEL, anthropic: String(env.PLAN_API_STYLE || '').toLowerCase() === 'anthropic' } : null;
}

let animateTablesReady = false;
async function ensureAnimateTables(env) {
  if (animateTablesReady) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS animate_plans (user_id INTEGER NOT NULL, created_at INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS animate_plans_user ON animate_plans (user_id, created_at)'),
  ]);
  animateTablesReady = true;
}

async function animateOptions(request, env) {
  const user = await requireUser(request, env);
  const access = await videoAccess(env, user);
  if (!access) fail(404, 'Not found.');
  return json({
    access, admin: !!user.is_admin, credits: user.credits, price: user.is_admin ? 0 : animatePrice(env),
    available: true, planner: !!animateModel(env), vision: env.PLAN_VISION === '1', maxPictures: MAX_PICTURES,
    ratios: Object.entries(ANIMATE_RATIOS).map(([id, r]) => ({ id, name: r.name, width: r.width, height: r.height })),
    lengths: ANIMATE_LENGTHS, defaults: ANIMATE_DEFAULTS,
    daily: user.is_admin ? 30 : VIDEO_DAILY,
  });
}

// One call to the Claude model chosen in PLAN_MODEL. Most services take the OpenAI chat format; PLAN_API_STYLE=anthropic uses the
// Anthropic messages format instead. thumbs: small pictures (data URLs) for the model to look at, or none.
async function animateAsk(env, system, userText, thumbs) {
  const svc = animateModel(env);
  if (!svc) fail(503, 'Writing videos is not set up yet.');
  const parts = (thumbs || []).map((url) => (svc.anthropic
    ? { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: url.split(',')[1] } }
    : { type: 'image_url', image_url: { url } }));
  const content = parts.length ? [...parts, { type: 'text', text: userText }] : userText;
  const maxTokens = 9000;
  const res = await fetch(svc.anthropic ? `${svc.base}/messages` : `${svc.base}/chat/completions`, {
    method: 'POST',
    headers: svc.anthropic
      ? { 'x-api-key': svc.key, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' }
      : { Authorization: `Bearer ${svc.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(svc.anthropic
      ? { model: svc.model, max_tokens: maxTokens, system, messages: [{ role: 'user', content }] }
      // No temperature: newer Claude models refuse to take one, and the default is fine here.
      : { model: svc.model, max_tokens: maxTokens, messages: [{ role: 'system', content: system }, { role: 'user', content }] }),
    signal: AbortSignal.timeout(ANIMATE_ASK_MS),
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = null; }
  if (!res.ok || !data) throw new Error(`the model answered ${res.status}: ${text.slice(0, 200)}`);
  const out = svc.anthropic
    ? (Array.isArray(data.content) ? data.content.map((c) => (c && c.text) || '').join('') : '')
    : (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
  if (!out) throw new Error('the model sent an empty answer');
  return String(out);
}

const animateCleanTurn = (v) => [...String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F‎‏‪-‮⁦-⁩]/g, '').replace(/\s+/g, ' ').trim()].slice(0, 500).join('');

// POST /api/animate/script: the customer's words in (the first description, or a change), a video script and a short reply out.
// body: { turns: [what they asked so far, the last one is the new one], script: the video now or null, fromSeconds, ratio, seconds,
//         pictures: [{ w, h }], thumbs: [data URLs, only used when PLAN_VISION is on] }
async function animateScript(request, env) {
  const user = await requireUser(request, env);
  if (!(await videoAccess(env, user))) fail(404, 'Not found.');
  if (!animateModel(env)) fail(503, 'Writing videos is not set up yet.');
  const body = await readJson(request);
  const ratio = ANIMATE_RATIOS[String(body.ratio)] ? String(body.ratio) : ANIMATE_DEFAULTS.ratio;
  const seconds = ANIMATE_LENGTHS.includes(parseInt(String(body.seconds), 10)) ? parseInt(String(body.seconds), 10) : ANIMATE_DEFAULTS.seconds;
  const turns = (Array.isArray(body.turns) ? body.turns : []).map(animateCleanTurn).filter(Boolean).slice(-8);
  if (!turns.length || [...turns[turns.length - 1]].length < 3) fail(400, 'Tell me what the video is about.');
  const pictures = (Array.isArray(body.pictures) ? body.pictures : []).slice(0, MAX_PICTURES)
    .map((p) => ({ w: Math.min(20000, Math.max(0, parseInt(p && p.w, 10) || 0)), h: Math.min(20000, Math.max(0, parseInt(p && p.h, 10) || 0)) }));
  const fromSeconds = ANIMATE_LENGTHS.includes(parseInt(String(body.fromSeconds), 10)) ? parseInt(String(body.fromSeconds), 10) : seconds;
  const current = body.script ? cleanMovie(body.script, { seconds: fromSeconds, pics: pictures.length }) : null;
  const thumbs = env.PLAN_VISION === '1' && Array.isArray(body.thumbs)
    ? body.thumbs.slice(0, MAX_PICTURES).filter((u) => typeof u === 'string' && u.length <= ANIMATE_THUMB_MAX && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(u)) : [];

  await ensureAnimateTables(env);
  const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM animate_plans WHERE user_id = ? AND created_at > ?')
    .bind(user.id, Date.now() - 3600 * 1000).first();
  if ((used.n || 0) >= (user.is_admin ? 150 : ANIMATE_PLANS_PER_HOUR)) fail(429, 'That is a lot of tries. Please wait a little and try again.');
  await env.DB.prepare('INSERT INTO animate_plans (user_id, created_at) VALUES (?, ?)').bind(user.id, Date.now()).run();
  if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM animate_plans WHERE created_at < ?').bind(Date.now() - 24 * 3600 * 1000).run();

  const message = movieUserMessage({ ratio, seconds, pictures, turns, script: current, fromSeconds: current ? fromSeconds : seconds, instruction: turns[turns.length - 1] });
  const opts = { seconds, pics: pictures.length };
  let answer = null;
  let last = '';
  for (let attempt = 0; attempt < 2 && !answer; attempt++) {
    let text;
    try {
      text = await animateAsk(env, MOVIE_PROMPT, attempt ? `${message}\n\nYour last answer could not be read. Answer again with only the JSON object.` : message, thumbs);
    } catch (err) {
      if (err instanceof HttpError) throw err;
      await logError(env, 'animate', 0, `script: ${err && err.message}`);
      fail(502, 'Claude could not write the video this time. Please try again.');
    }
    last = text;
    answer = readAnswer(parseModelJson(text), opts);
  }
  if (!answer) {
    await logError(env, 'animate', 0, `script: unreadable answer: ${last.slice(0, 300)}`);
    fail(502, 'Claude could not write the video this time. Please try again.');
  }
  // The first message must give a video (or a reason why not); a change may be just an answer.
  if (!answer.video && !current && !answer.reply) fail(502, 'Claude could not write the video this time. Please try again.');
  return json({ reply: answer.reply, script: answer.video });
}

// POST /api/animate: the customer likes the video. body: { script, ratio, seconds, pictures: how many, idea, credits }. Takes the
// credits and opens the job; the phone then records the video and uploads it (animateUpload).
async function startAnimate(request, env) {
  const user = await requireUser(request, env);
  const access = await videoAccess(env, user);
  if (!access) fail(404, 'Not found.');
  if (access === 'buy') fail(402, 'Videos are for customers who have bought a pack. Buy a pack to make videos.');
  const body = await readJson(request);
  const ratioId = String(body.ratio || '');
  if (!ANIMATE_RATIOS[ratioId]) fail(400, 'Please choose the shape of the video.');
  const seconds = parseInt(String(body.seconds || ''), 10);
  if (!ANIMATE_LENGTHS.includes(seconds)) fail(400, 'Please choose how long the video is.');
  const pics = parseInt(String(body.pictures == null ? '0' : body.pictures), 10);
  if (!(pics >= 0 && pics <= MAX_PICTURES)) fail(400, 'Please check the pictures and try again.');
  const video = cleanMovie(body.script, { seconds, pics });
  if (!video) fail(400, 'Please write your video first.');

  // The price on the phone is only a display: the server decides, and asks again if it changed.
  const price = user.is_admin ? 0 : animatePrice(env);
  if (parseInt(String(body.credits == null ? '' : body.credits), 10) !== price) {
    return json({ error: 'The price has changed. Please check it and confirm again.', credits: price }, 409);
  }

  await ensureVideoTables(env);
  const now = Date.now();
  const counts = await env.DB.prepare(
    `SELECT SUM(CASE WHEN created_at > ?2 AND status != 'failed' THEN 1 ELSE 0 END) AS today,
            SUM(CASE WHEN status IN ('starting', 'running', 'saving') THEN 1 ELSE 0 END) AS busy
       FROM videos WHERE user_id = ?1`
  ).bind(user.id, now - 24 * 3600 * 1000).first();
  if ((counts.busy || 0) >= VIDEO_AT_ONCE) fail(429, 'You already have videos being made. Please wait for them to finish.');
  if ((counts.today || 0) >= (user.is_admin ? 30 : VIDEO_DAILY)) fail(429, 'You reached today\'s video limit. Please try again tomorrow.');

  if (price) await charge(env, user.id, price);
  const id = crypto.randomUUID();
  const idea = animateCleanTurn(body.idea).slice(0, 200) || video.title || 'Video';
  await env.DB.prepare(
    `INSERT INTO videos (id, user_id, generation_id, model, level, resolution, aspect, seconds, sound, motion, prompt,
                         credits, quote, cost_usd, status, task_id, created_at, updated_at, idea)
     VALUES (?, ?, '', 'animate-movie', 'animate', '1080p', ?, ?, 0, 'movie', ?, ?, ?, 0, 'running', 'phone', ?, ?, ?)`
  ).bind(id, user.id, ratioId, seconds, JSON.stringify(video), price, price, now, now, idea).run();
  const row = await env.DB.prepare('SELECT v.*, g.output_key FROM videos v LEFT JOIN generations g ON g.id = v.generation_id WHERE v.id = ?').bind(id).first();
  return json({ video: videoRow(row), credits: await getCredits(env, user.id) }, 201);
}

// Nothing to ask anyone: the phone sends the file when it is ready. If it never does, give the credits back.
async function checkAnimation(env, v) {
  if (Date.now() - v.created_at > ANIMATE_PHONE_TIMEOUT_MS) return failVideo(env, v, 'The video was not finished on the phone.', null, true);
}

// ----- Animate on the phone: the finished file comes back here -----
// Reads the top-level structure of an MP4 and checks it is a complete video of the expected shape (ftyp, moov, mdat all
// there and the sizes add up; 9:16; about the length of the template). Returns { width, height, seconds } or null.
function mp4Info(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const list = (start, end) => {
    const out = [];
    let p = start;
    while (p + 8 <= end) {
      let size = dv.getUint32(p);
      const type = String.fromCharCode(bytes[p + 4], bytes[p + 5], bytes[p + 6], bytes[p + 7]);
      let head = 8;
      if (size === 1) { if (p + 16 > end) return null; size = Number(dv.getBigUint64(p + 8)); head = 16; }
      else if (size === 0) size = end - p;
      if (size < head || p + size > end) return null;
      out.push({ type, body: p + head, end: p + size });
      p += size;
    }
    return p === end ? out : null;
  };
  const top = list(0, bytes.byteLength);
  if (!top || !top.length || top[0].type !== 'ftyp') return null;
  const moov = top.find((b) => b.type === 'moov');
  if (!moov || !top.some((b) => b.type === 'mdat')) return null;
  const inside = list(moov.body, moov.end);
  if (!inside) return null;
  const mvhd = inside.find((b) => b.type === 'mvhd');
  const trak = inside.find((b) => b.type === 'trak');
  if (!mvhd || !trak) return null;
  const v1 = bytes[mvhd.body] === 1;
  const scale = dv.getUint32(mvhd.body + (v1 ? 20 : 12));
  const ticks = v1 ? Number(dv.getBigUint64(mvhd.body + 24)) : dv.getUint32(mvhd.body + 16);
  const track = list(trak.body, trak.end);
  const tkhd = track && track.find((b) => b.type === 'tkhd');
  if (!tkhd || !scale) return null;
  const t1 = bytes[tkhd.body] === 1;
  return {
    seconds: ticks / scale,
    width: dv.getUint32(tkhd.body + (t1 ? 88 : 76)) >>> 16,
    height: dv.getUint32(tkhd.body + (t1 ? 92 : 80)) >>> 16,
  };
}

async function ownPhoneJob(env, user, id) {
  await ensureVideoTables(env);
  const v = await env.DB.prepare('SELECT * FROM videos WHERE id = ?').bind(id).first();
  if (!v || v.user_id !== user.id || !isAnimate(v) || v.task_id !== 'phone') fail(404, 'Not found.');
  return v;
}

// PUT /api/animate/:id/file: the MP4 the phone made. Saved as the video, and the job is done.
async function animateUpload(request, env, id) {
  const user = await requireUser(request, env);
  const v = await ownPhoneJob(env, user, id);
  // A retry after the first answer got lost on a bad network: the file is already saved, so this is a success too.
  if (v.status === 'done') return json({ video: videoRow(v), credits: await getCredits(env, user.id) });
  if (v.status === 'failed') fail(409, 'This video was cancelled or took too long. Your credits were given back.');
  if (v.status !== 'running') fail(409, 'This video is already being saved.');
  const length = parseInt(request.headers.get('Content-Length') || '', 10);
  if (!(length > 0)) fail(411, 'Please send the video file.');
  if (length > ANIMATE_MAX_BYTES) fail(413, 'The video file is too big.');
  const bytes = new Uint8Array(await request.arrayBuffer());
  let info = null;
  try { info = mp4Info(bytes); } catch { info = null; }
  // The shape must be the one the customer chose (9:16 if the row has none), the sizes those a phone makes (720p or full HD).
  const shape = ANIMATE_RATIOS[v.aspect] || ANIMATE_RATIOS[ANIMATE_DEFAULTS.ratio];
  const short = info ? Math.min(info.width, info.height) : 0;
  const long = info ? Math.max(info.width, info.height) : 0;
  if (!info || short < 480 || long > 1920 || Math.abs((info.width / info.height) / (shape.width / shape.height) - 1) > 0.015
    || Math.abs(info.seconds - v.seconds) > 1.5) {
    fail(422, 'The video file is not complete. Please try again.');
  }
  const claim = await env.DB.prepare("UPDATE videos SET status = 'saving', updated_at = ? WHERE id = ? AND status = 'running' AND task_id = 'phone' RETURNING id")
    .bind(Date.now(), id).first();
  if (!claim) fail(409, 'This video is no longer waiting for a file.');
  const key = `videos/${id}.mp4`;
  const now = Date.now();
  try {
    await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: 'video/mp4' } });
    const info2 = { phone: true, bytes: bytes.byteLength, width: info.width, height: info.height, seconds: Math.round(info.seconds * 10) / 10,
      render_ms: Math.max(0, parseInt(request.headers.get('X-Render-Ms') || '', 10) || 0), ua: (request.headers.get('User-Agent') || '').slice(0, 160) };
    await env.DB.prepare("UPDATE videos SET status = 'done', video_key = ?, resolution = ?, raw = ?, updated_at = ?, finished_at = ? WHERE id = ?")
      .bind(key, short >= 1080 ? '1080p' : '720p', JSON.stringify(info2), now, now, id).run();
  } catch (err) {
    await env.DB.prepare("UPDATE videos SET status = 'running', updated_at = ? WHERE id = ? AND status = 'saving'").bind(Date.now(), id).run();
    await logError(env, 'animate', 0, `video ${id} upload: ${err && err.message}`);
    fail(502, 'The video could not be saved. Please try again.');
  }
  const row = await env.DB.prepare('SELECT v.*, g.output_key FROM videos v LEFT JOIN generations g ON g.id = v.generation_id WHERE v.id = ?').bind(id).first();
  return json({ video: videoRow(row), credits: await getCredits(env, user.id) });
}

// PUT /api/animate/:id/poster: the small picture (JPEG) of a finished phone video, for "My videos". Optional: without it the
// tile shows the video's first frame.
const ANIMATE_POSTER_MAX = 400 * 1024;
async function animatePoster(request, env, id) {
  const user = await requireUser(request, env);
  const v = await ownPhoneJob(env, user, id);
  if (v.status !== 'done') fail(409, 'The video is not ready yet.');
  const length = parseInt(request.headers.get('Content-Length') || '', 10);
  if (!(length > 0)) fail(411, 'Please send the picture.');
  if (length > ANIMATE_POSTER_MAX) fail(413, 'The picture is too big.');
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8 || bytes[2] !== 0xFF) fail(422, 'The picture is not a JPEG.');
  await env.BUCKET.put(videoPosterKey(id), bytes, { httpMetadata: { contentType: 'image/jpeg' } });
  let raw = {};
  try { raw = JSON.parse(v.raw || '{}') || {}; } catch { raw = {}; }
  raw.poster = true;
  await env.DB.prepare('UPDATE videos SET raw = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(raw), Date.now(), id).run();
  const row = await env.DB.prepare('SELECT v.*, g.output_key FROM videos v LEFT JOIN generations g ON g.id = v.generation_id WHERE v.id = ?').bind(id).first();
  return json({ video: videoRow(row), credits: await getCredits(env, user.id) });
}

// POST /api/animate/:id/fail: the phone could not make the video (or the customer cancelled). Gives the credits back.
async function animateFail(request, env, id) {
  const user = await requireUser(request, env);
  const v = await ownPhoneJob(env, user, id);
  if (v.status !== 'failed') {
    if (v.status !== 'running') fail(409, 'This video is already finished.');
    let body = {};
    try { body = await request.json(); } catch { body = {}; }
    const cancelled = !!(body && body.cancelled);
    const reason = String((body && body.reason) || '').replace(/\s+/g, ' ').slice(0, 300);
    await failVideo(env, v, cancelled ? 'Cancelled.' : 'The video could not be made on this phone.',
      JSON.stringify({ phone: true, cancelled, client: reason, ua: (request.headers.get('User-Agent') || '').slice(0, 160) }), cancelled);
  }
  return json({ ok: true, credits: await getCredits(env, user.id) });
}

// ----- Admin: the switch, numbers per level, and every job with the service's raw answers -----
async function adminVideos(request, env) {
  await requireAdmin(request, env);
  const settings = await videoSettings(env);
  await checkRunningVideos(env, null, 5);
  const [jobs, stats, beta] = await env.DB.batch([
    env.DB.prepare(
      `SELECT v.id, v.user_id, v.model, v.level, v.resolution, v.aspect, v.seconds, v.sound, v.motion, v.credits, v.quote,
              v.cost_usd, v.status, v.task_id, v.error, v.raw, v.created_at, v.finished_at, u.email, g.output_key
         FROM videos v JOIN users u ON u.id = v.user_id LEFT JOIN generations g ON g.id = v.generation_id
        ORDER BY v.created_at DESC LIMIT 40`),
    env.DB.prepare(
      `SELECT model, level, COUNT(*) AS total, SUM(status = 'done') AS done, SUM(status = 'failed') AS failed,
              AVG(CASE WHEN status = 'done' THEN finished_at - created_at END) AS avg_ms,
              SUM(CASE WHEN status = 'done' THEN cost_usd ELSE 0 END) AS cost, SUM(CASE WHEN status = 'done' THEN credits ELSE 0 END) AS credits
         FROM videos GROUP BY model, level ORDER BY total DESC`),
    settings.beta.length
      ? env.DB.prepare(`SELECT id, email FROM users WHERE id IN (${settings.beta.map(() => '?').join(',')})`).bind(...settings.beta)
      : env.DB.prepare('SELECT id, email FROM users WHERE 0'),
  ]);
  const cron = await env.DB.prepare("SELECT value, updated_at FROM settings WHERE key = 'video_cron'").first();
  return json({
    mode: settings.mode,
    cron_last: cron ? cron.updated_at : null,
    cron_source: cron ? cron.value : null,
    beta: beta.results,
    stats: stats.results,
    balance: await videoKeyBalance(env),
    levels: VIDEO_LEVELS,
    jobs: jobs.results.map((j) => ({
      ...j, video_url: j.status === 'done' ? `/api/videos/${j.id}/file` : null,
      preview_url: j.output_key ? `/files/p/${j.output_key}` : null,
    })),
  });
}

// What is left on the codex-relay key (new-api answers the OpenAI billing addresses). Best effort.
async function videoKeyBalance(env) {
  try {
    const svc = videoService(env);
    const get = async (p) => {
      const r = await fetch(`${svc.base}${p}`, { headers: { Authorization: `Bearer ${svc.key}` }, signal: AbortSignal.timeout(5000) });
      return r.ok ? r.json() : null;
    };
    const [sub, usage] = await Promise.all([get('/dashboard/billing/subscription'), get('/dashboard/billing/usage')]);
    if (!sub || typeof sub.hard_limit_usd !== 'number') return null;
    const used = usage && typeof usage.total_usage === 'number' ? usage.total_usage / 100 : 0;
    return { limit: sub.hard_limit_usd, used, left: Math.round((sub.hard_limit_usd - used) * 100) / 100 };
  } catch {
    return null;
  }
}

async function adminVideoSettings(request, env) {
  const admin = await requireAdmin(request, env);
  await ensureVideoTables(env);
  const body = await readJson(request);
  const mode = String(body.mode || '');
  if (!['off', 'beta', 'on'].includes(mode)) fail(400, 'Choose off, beta or on.');
  const emails = (Array.isArray(body.beta_emails) ? body.beta_emails : String(body.beta_emails || '').split(/[\s,;]+/))
    .map((e) => String(e).trim().toLowerCase()).filter(Boolean).slice(0, 50);
  // The beta list only matters (and is only checked) in beta mode; otherwise the saved one is kept for later.
  let beta = mode === 'beta' ? [] : (await videoSettings(env)).beta;
  if (mode === 'beta' && emails.length) {
    const rows = await env.DB.prepare(`SELECT id, email FROM users WHERE lower(email) IN (${emails.map(() => '?').join(',')})`)
      .bind(...emails).all();
    beta = rows.results.map((r) => r.id);
    const found = new Set(rows.results.map((r) => r.email.toLowerCase()));
    const missing = emails.filter((e) => !found.has(e));
    if (missing.length) fail(400, `No account found for: ${missing.join(', ')}`);
  }
  await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('video', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(JSON.stringify({ mode, beta }), Date.now()).run();
  await env.DB.prepare('INSERT INTO admin_actions (created_at, admin_id, action, target_user, detail) VALUES (?, ?, ?, ?, ?)')
    .bind(Date.now(), admin.id, 'video_access', null, `videos: ${mode}${mode === 'beta' ? ` (beta: ${emails.join(', ') || 'nobody'})` : ''}`).run();
  return json({ mode, beta: mode === 'beta' ? emails : [] });
}

async function adminCheckVideo(request, env, id) {
  await requireAdmin(request, env);
  await ensureVideoTables(env);
  const v = await env.DB.prepare('SELECT * FROM videos WHERE id = ?').bind(id).first();
  if (!v) fail(404, 'Not found.');
  if (v.status === 'running') {
    await env.DB.prepare('UPDATE videos SET updated_at = 0 WHERE id = ?').bind(id).run();
    await checkVideo(env, { ...v, updated_at: 0 });
  }
  const after = await env.DB.prepare('SELECT status, error, raw FROM videos WHERE id = ?').bind(id).first();
  return json(after);
}

// Old videos are removed with their files, like pictures.
// Pictures uploaded for a video (missing ones are simply skipped by R2).
const videoInputKeys = (id) => Array.from({ length: VIDEO_MAX_REFS }, (_, i) => `inputs/vid-${id}-${i + 1}`);

async function cleanupVideos(env) {
  try {
    await ensureVideoTables(env);
    const old = await env.DB.prepare('SELECT id, video_key FROM videos WHERE created_at < ? LIMIT 200')
      .bind(Date.now() - VIDEO_KEEP_DAYS * 24 * 3600 * 1000).all();
    for (const v of old.results) {
      if (v.video_key) await env.BUCKET.delete(v.video_key);
      await env.BUCKET.delete([...videoInputKeys(v.id), videoPosterKey(v.id)]);
      await env.DB.prepare('DELETE FROM videos WHERE id = ?').bind(v.id).run();
    }
  } catch (err) {
    console.error('video cleanup', err);
  }
}

// ---------- Claude connection (MCP) ----------
// A customer can connect Claude to their own account: they create a private link in /connect.html and paste it into
// Claude (Settings > Connectors > Add custom connector). Claude can then make pictures and videos with their credits,
// through the same API as the website (src/mcp.js lists the tools). The link holds a secret; only its hash is stored
// (in `sessions`, as mcp_<hash>), one link per account, and creating a new one replaces the old one.
const MCP_SECRET_PREFIX = 'lamsa_mcp_';
const MCP_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id',
};

async function sha256Hex(text) {
  return toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

async function mcpKeyStatus(request, env) {
  const user = await requireUser(request, env);
  const row = await env.DB.prepare("SELECT expires_at FROM sessions WHERE user_id = ? AND substr(token, 1, 4) = 'mcp_' LIMIT 1").bind(user.id).first();
  return json({ active: !!row });
}

async function mcpKeyCreate(request, env, url) {
  const user = await requireUser(request, env);
  const secret = MCP_SECRET_PREFIX + randomHex(32);
  const token = 'mcp_' + await sha256Hex(secret);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND substr(token, 1, 4) = 'mcp_'").bind(user.id),
    env.DB.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').bind(token, user.id, Date.now() + SESSION_MS),
  ]);
  // Shown once: only the hash is kept, so the link cannot be shown again (make a new one instead).
  return json({ url: `${env.PUBLIC_URL || url.origin}/mcp/${secret}` }, 201);
}

async function mcpKeyDelete(request, env) {
  const user = await requireUser(request, env);
  await env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND substr(token, 1, 4) = 'mcp_'").bind(user.id).run();
  return json({ ok: true });
}

async function mcpAuth(env, secret) {
  if (!secret || !secret.startsWith(MCP_SECRET_PREFIX) || secret.length > 120) return null;
  await ensureUserColumns(env);
  const token = 'mcp_' + await sha256Hex(secret);
  const row = await env.DB.prepare(
    'SELECT u.id, u.blocked_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?'
  ).bind(token, Date.now()).first();
  return row && !row.blocked_at ? token : null;
}

function base64Of(bytes) {
  const a = new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < a.length; i += 0x8000) bin += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Runs one site API call as the connected customer (same checks, credits and limits as the website).
async function mcpSelfCall(env, origin, token, method, path, opts = {}) {
  const headers = new Headers({ Cookie: `sid=${token}` });
  const init = { method, headers };
  if (opts.form) init.body = opts.form;
  else if (opts.json !== undefined) { headers.set('Content-Type', 'application/json'); init.body = JSON.stringify(opts.json); }
  const req = new Request(origin + path, init);
  internalRequests.add(req);
  return handle(req, env);
}

async function mcpFetchImage(link) {
  let u;
  try { u = new URL(String(link)); } catch { throw new Error('this is not a valid link'); }
  if (u.protocol !== 'https:') throw new Error('only https links work');
  const res = await fetch(u.toString(), { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`the link answered ${res.status}`);
  const type = (res.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (!IMAGE_TYPES.includes(type)) throw new Error('it is not a JPG, PNG or WebP picture');
  if (Number(res.headers.get('Content-Length') || 0) > MAX_BYTES) throw new Error('the picture is bigger than 8 MB');
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > MAX_BYTES) throw new Error('the picture is bigger than 8 MB');
  return new File([bytes], 'reference.' + (type === 'image/jpeg' ? 'jpg' : type.slice(6)), { type });
}

async function mcpEndpoint(request, env, url, execCtx) {
  const reply = (body, status = 200, extra = {}) => json(body, status, { ...MCP_CORS, ...extra });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: MCP_CORS });
  // This server never starts messages by itself, so there is no event stream to open (the protocol allows 405).
  if (request.method !== 'POST') return new Response('Use POST.', { status: 405, headers: { ...MCP_CORS, Allow: 'POST, OPTIONS' } });

  // The secret is in the link (/mcp/<secret>) or, for tools that can set headers, in "Authorization: Bearer <secret>".
  const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization') || '');
  const secret = url.pathname.length > 5 ? decodeURIComponent(url.pathname.slice(5)) : (bearer && bearer[1]) || '';
  const token = await mcpAuth(env, secret);
  if (!token) return reply({ error: 'This Claude connection link is not valid. Make a new one at /connect.html.' }, 401, { 'WWW-Authenticate': 'Bearer' });

  if (Number(request.headers.get('Content-Length') || 0) > 1024 * 1024) return reply({ error: 'Too large.' }, 413);
  let payload;
  try { payload = JSON.parse(await request.text()); } catch {
    return reply({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error.' } }, 400);
  }

  const origin = url.origin;
  const ctx = {
    async api(method, path, opts = {}) {
      const call = mcpSelfCall(env, origin, token, method, path, opts);
      let res;
      if (opts.soft) {
        // A slow picture keeps being made after Claude has been told "still working" (the Worker is kept alive for it,
        // like when a customer closes the app mid-picture), so the credits are never left half done.
        const late = Symbol('late');
        const first = await Promise.race([call, new Promise((r) => setTimeout(() => r(late), Number(env.MCP_SOFT_MS) || opts.soft))]);
        if (first === late) {
          if (execCtx && execCtx.waitUntil) execCtx.waitUntil(call.catch(() => {}));
          return { ok: false, status: 202, data: null, pending: true };
        }
        res = first;
      } else res = await call;
      let data = null;
      try { data = await res.json(); } catch { /* not JSON */ }
      return { ok: res.ok, status: res.status, data };
    },
    link: (key, minutes) => signedLink(env, key, minutes),
    videoLink: (id, minutes) => signedLink(env, `videos/${id}.mp4`, minutes),
    async preview(path) {
      if (!/^\/(files\/p\/|api\/videos\/)[A-Za-z0-9\/._-]+$/.test(path)) return null;
      const res = await mcpSelfCall(env, origin, token, 'GET', path);
      const type = (res.headers.get('Content-Type') || '').split(';')[0];
      if (!res.ok || !type.startsWith('image/')) return null;
      const bytes = await res.arrayBuffer();
      return bytes.byteLength > 3 * 1024 * 1024 ? null : { data: base64Of(bytes), mimeType: type };
    },
    fetchImage: mcpFetchImage,
  };
  const out = await handleMcpBody(payload, ctx);
  return out.body === null ? new Response(null, { status: 202, headers: MCP_CORS }) : reply(out.body, out.status);
}

const routes = [
  { method: 'GET', path: /^\/api\/mcp-key$/, handler: (req, env) => mcpKeyStatus(req, env) },
  { method: 'POST', path: /^\/api\/mcp-key$/, handler: (req, env, url) => mcpKeyCreate(req, env, url) },
  { method: 'DELETE', path: /^\/api\/mcp-key$/, handler: (req, env) => mcpKeyDelete(req, env) },
  { method: 'POST', path: /^\/api\/try$/, handler: (req, env) => createTry(req, env) },
  {
    method: 'GET',
    path: /^\/api\/try\/([A-Za-z0-9-]+)\/preview$/,
    handler: (req, env, url, match) => tryPreview(req, env, match[1]),
  },
  { method: 'GET', path: /^\/api\/videos\/tick$/, handler: async (req, env) => { await videoTick(env, 'schedule'); return json({ ok: true }); } },
  // Nightly cleanup, called by GitHub (.github/workflows/nightly-cleanup.yml). Runs at most once every 20 hours,
  // so calling it more often does nothing.
  { method: 'GET', path: /^\/api\/cleanup\/tick$/, handler: (req, env) => cleanupTick(env) },
  { method: 'GET', path: /^\/api\/public-stats$/, handler: (req, env) => publicStats(req, env) },
  { method: 'POST', path: /^\/api\/hit$/, handler: (req, env) => hit(req, env) },
  { method: 'GET', path: /^\/api\/admin\/visits$/, handler: (req, env, url) => adminVisits(req, env, url) },
  { method: 'POST', path: /^\/api\/signup$/, handler: (req, env) => signup(req, env) },
  { method: 'POST', path: /^\/api\/login$/, handler: (req, env) => login(req, env) },
  { method: 'POST', path: /^\/api\/logout$/, handler: (req, env) => logout(req, env) },
  { method: 'GET', path: /^\/api\/me$/, handler: (req, env) => me(req, env) },
  { method: 'POST', path: /^\/api\/account-type$/, handler: (req, env) => setAccountType(req, env) },
  { method: 'GET', path: /^\/api\/packs$/, handler: async () => json(PACKS) },
  {
    method: 'GET',
    path: /^\/api\/config$/,
    handler: async (req, env) =>
      json({ turnstile_site_key: env.TURNSTILE_SECRET_KEY && env.TURNSTILE_SITE_KEY ? env.TURNSTILE_SITE_KEY : null }),
  },
  { method: 'POST', path: /^\/api\/generate$/, handler: (req, env) => generate(req, env) },
  { method: 'GET', path: /^\/api\/generations$/, handler: (req, env) => listGenerations(req, env) },
  { method: 'GET', path: /^\/api\/generations\/pending$/, handler: (req, env) => listPending(req, env) },
  { method: 'PUT', path: /^\/api\/favorites\/([A-Za-z0-9-]+)$/, handler: (req, env, url, match) => setFavorite(req, env, match[1], true) },
  { method: 'DELETE', path: /^\/api\/favorites\/([A-Za-z0-9-]+)$/, handler: (req, env, url, match) => setFavorite(req, env, match[1], false) },
  {
    method: 'DELETE',
    path: /^\/api\/generations\/([A-Za-z0-9-]+)$/,
    handler: (req, env, url, match) => deleteGeneration(req, env, match[1]),
  },
  {
    method: 'POST',
    path: /^\/api\/generations\/([A-Za-z0-9-]+)\/retry$/,
    handler: (req, env, url, match) => retryGeneration(req, env, match[1]),
  },
  {
    method: 'POST',
    path: /^\/api\/generations\/([A-Za-z0-9-]+)\/edit$/,
    handler: (req, env, url, match) => editGeneration(req, env, match[1]),
  },
  { method: 'POST', path: /^\/api\/improve-prompt$/, handler: (req, env) => improvePrompt(req, env) },
  { method: 'GET', path: /^\/api\/presets$/, handler: (req, env) => listPresets(req, env) },
  { method: 'POST', path: /^\/api\/presets$/, handler: (req, env) => createPreset(req, env) },
  {
    method: 'DELETE',
    path: /^\/api\/presets\/([A-Za-z0-9-]+)$/,
    handler: (req, env, url, match) => deletePreset(req, env, match[1]),
  },
  { method: 'GET', path: /^\/api\/brand$/, handler: (req, env) => getBrand(req, env) },
  { method: 'POST', path: /^\/api\/brand$/, handler: (req, env) => saveBrand(req, env) },
  { method: 'POST', path: /^\/api\/checkout$/, handler: (req, env, url) => createCheckout(req, env, url) },
  { method: 'POST', path: /^\/api\/chargily\/webhook$/, handler: (req, env) => chargilyWebhook(req, env) },
  {
    method: 'GET',
    path: /^\/api\/payments\/([A-Za-z0-9-]+)$/,
    handler: (req, env, url, match) => paymentStatus(req, env, match[1]),
  },
  { method: 'GET', path: /^\/api\/payments$/, handler: (req, env) => listPayments(req, env) },
  {
    method: 'GET',
    path: /^\/api\/admin\/payments$/,
    handler: (req, env, url) => adminListPayments(req, env, url),
  },
  {
    method: 'POST',
    path: /^\/api\/admin\/payments\/([^/]+)\/(approve|reject)$/,
    handler: (req, env, url, match) => adminReview(req, env, match[1], match[2]),
  },
  { method: 'GET', path: /^\/api\/admin\/models$/, handler: (req, env) => adminModels(req, env) },
  { method: 'GET', path: /^\/api\/admin\/videos$/, handler: (req, env) => adminVideos(req, env) },
  { method: 'POST', path: /^\/api\/admin\/videos\/settings$/, handler: (req, env) => adminVideoSettings(req, env) },
  { method: 'POST', path: /^\/api\/admin\/videos\/([A-Za-z0-9-]{36})\/check$/, handler: (req, env, url, m) => adminCheckVideo(req, env, m[1]) },
  { method: 'GET', path: /^\/api\/videos\/options$/, handler: (req, env) => videoOptions(req, env) },
  { method: 'GET', path: /^\/api\/animate\/options$/, handler: (req, env) => animateOptions(req, env) },
  { method: 'POST', path: /^\/api\/animate\/script$/, handler: (req, env) => animateScript(req, env) },
  { method: 'POST', path: /^\/api\/animate$/, handler: (req, env) => startAnimate(req, env) },
  { method: 'PUT', path: /^\/api\/animate\/([A-Za-z0-9-]{36})\/file$/, handler: (req, env, url, m) => animateUpload(req, env, m[1]) },
  { method: 'PUT', path: /^\/api\/animate\/([A-Za-z0-9-]{36})\/poster$/, handler: (req, env, url, m) => animatePoster(req, env, m[1]) },
  { method: 'POST', path: /^\/api\/animate\/([A-Za-z0-9-]{36})\/fail$/, handler: (req, env, url, m) => animateFail(req, env, m[1]) },
  { method: 'GET', path: /^\/api\/videos$/, handler: (req, env) => listVideos(req, env) },
  { method: 'POST', path: /^\/api\/videos$/, handler: (req, env) => startVideo(req, env) },
  { method: 'GET', path: /^\/api\/videos\/([A-Za-z0-9-]{36})\/file$/, handler: (req, env, url, m) => videoFile(req, env, m[1]) },
  { method: 'GET', path: /^\/api\/videos\/([A-Za-z0-9-]{36})\/poster$/, handler: (req, env, url, m) => videoPoster(req, env, m[1]) },
  { method: 'DELETE', path: /^\/api\/videos\/([A-Za-z0-9-]{36})$/, handler: (req, env, url, m) => deleteVideo(req, env, m[1]) },
  { method: 'GET', path: /^\/api\/admin\/stats$/, handler: (req, env) => adminStats(req, env) },
  { method: 'GET', path: /^\/api\/admin\/users$/, handler: (req, env, url) => adminUsers(req, env, url) },
  { method: 'GET', path: /^\/api\/admin\/users\/(\d+)$/, handler: (req, env, url, match) => adminUserDetail(req, env, Number(match[1])) },
  {
    method: 'POST',
    path: /^\/api\/admin\/users\/(\d+)\/credits$/,
    handler: (req, env, url, match) => adminGiveCredits(req, env, Number(match[1])),
  },
  { method: 'POST', path: /^\/api\/admin\/users\/(\d+)\/block$/, handler: (req, env, url, match) => adminBlockUser(req, env, Number(match[1])) },
  { method: 'GET', path: /^\/api\/admin\/search$/, handler: (req, env, url) => adminSearch(req, env, url) },
  { method: 'GET', path: /^\/api\/admin\/payments-export$/, handler: (req, env, url) => adminExportPayments(req, env, url) },
  { method: 'POST', path: /^\/api\/admin\/rate$/, handler: (req, env) => adminSetRate(req, env) },
  { method: 'GET', path: /^\/api\/admin\/payments-all$/, handler: (req, env, url) => adminPaymentsAll(req, env, url) },
  {
    method: 'POST',
    path: /^\/api\/admin\/payments\/([A-Za-z0-9-]+)\/sync$/,
    handler: (req, env, url, match) => adminSyncPayment(req, env, match[1]),
  },
  { method: 'GET', path: /^\/api\/admin\/pictures$/, handler: (req, env, url) => adminPictures(req, env, url) },
  {
    method: 'DELETE',
    path: /^\/api\/admin\/pictures\/([A-Za-z0-9-]+)$/,
    handler: (req, env, url, match) => adminDeletePicture(req, env, match[1]),
  },
  {
    method: 'GET',
    path: /^\/api\/admin\/watermark-test$/,
    handler: async (req, env) => {
      await requireAdmin(req, env);
      const pic = await env.ASSETS.fetch(new Request(new URL('/assets/cats/c-bag-studio.webp', req.url)));
      return new Response(await watermark(env, req, pic.body), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' } });
    },
  },
  {
    method: 'POST',
    path: /^\/api\/admin\/sweep-files$/,
    handler: async (req, env) => { await requireAdmin(req, env); return json({ removed: await sweepOrphanFiles(env) }); },
  },
  { method: 'GET', path: /^\/api\/admin\/errors$/, handler: (req, env, url) => adminErrors(req, env, url) },
];

// Daily cleanup (see [triggers] in wrangler.toml).
// Uploaded photos and pictures that no picture row points to any more (for example after a
// delete that stopped halfway) are removed, with their cached previews. Only files older than an
// hour are touched, so a picture that is still being made is never affected.
async function sweepOrphanFiles(env) {
  const rows = await env.DB.prepare('SELECT input_key, output_key, source_key FROM generations').all();
  const tries = await env.DB.prepare('SELECT input_key, output_key, NULL AS source_key FROM tries WHERE claimed_by IS NULL').all();
  const used = new Set();
  for (const r of [...(rows.results || []), ...(tries.results || [])]) {
    for (const k of [r.input_key, r.output_key, ...String(r.source_key || '').split(',')]) if (k) used.add(k);
  }
  const cutoff = Date.now() - 3600 * 1000;
  let removed = 0;
  for (const prefix of ['inputs/', 'outputs/', 'previews/inputs/', 'previews/outputs/']) {
    let cursor;
    do {
      const page = await env.BUCKET.list({ prefix, cursor, limit: 1000 });
      const gone = page.objects
        .filter((o) => o.uploaded.getTime() < cutoff)
        .map((o) => o.key)
        .filter((key) => !used.has(key.startsWith('previews/') ? key.slice(9).replace(/\.jpg$/, '') : key));
      if (gone.length) { await env.BUCKET.delete(gone); removed += gone.length; }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
  return removed;
}

async function cleanup(env) {
  try {
    const old = await env.DB.prepare('SELECT id, input_key, output_key FROM tries WHERE claimed_by IS NULL AND created_at < ?')
      .bind(Date.now() - TRY_KEEP_MS).all();
    for (const t of old.results || []) {
      await env.BUCKET.delete([t.input_key, t.output_key, `trypreviews/${t.id}.jpg`].filter(Boolean));
    }
    // Claimed rows stay a while so the per-IP limit still counts them; all rows go after 3 days.
    await env.DB.prepare('DELETE FROM tries WHERE created_at < ?').bind(Date.now() - TRY_KEEP_MS).run();
  } catch (err) { await logError(env, 'try_cleanup', 0, String(err && err.message || err)); }
  try { await sweepOrphanFiles(env); } catch (err) { await logError(env, 'file_sweep', 0, String(err && err.message || err)); }
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM signup_ips WHERE created_at < ?').bind(now - 2 * FREE_CREDIT_WINDOW_MS),
    // Free-retry holds left behind if a request was cut off. Deleting one gives the retry back.
    env.DB.prepare("DELETE FROM generations WHERE status = 'pending' AND created_at < ?").bind(now - 3600 * 1000),
    env.DB.prepare('DELETE FROM app_errors WHERE created_at < ?').bind(now - 30 * 24 * 3600 * 1000),
    env.DB.prepare('DELETE FROM visits WHERE created_at < ?').bind(now - 120 * 24 * 3600 * 1000),
  ]);
}

// ---------- Nightly cleanup ----------
// Cloudflare cron triggers are not used any more (deploys failed when setting them), so GitHub calls this every night.
const CLEANUP_EVERY_MS = 20 * 3600 * 1000;
async function cleanupTick(env) {
  const row = await env.DB.prepare("SELECT updated_at FROM settings WHERE key = 'cleanup_run'").first();
  const now = Date.now();
  if (row && now - Number(row.updated_at) < CLEANUP_EVERY_MS) return json({ ok: true, skipped: true });
  await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('cleanup_run', 'github', ?1) ON CONFLICT(key) DO UPDATE SET value = 'github', updated_at = ?1")
    .bind(now).run();
  await Promise.all([cleanup(env), cleanupVideos(env)]);
  return json({ ok: true });
}

// ---------- Background check for videos ----------
// Runs from three places: Cloudflare's every-minute trigger (if set), visits to the site, and a GitHub
// schedule calling /api/videos/tick every 5 minutes (.github/workflows/video-tick.yml).
const VIDEO_TICK_MS = 20 * 1000;
let lastVideoTick = 0;
async function videoTick(env, source, force = false) {
  if (!force && Date.now() - lastVideoTick < VIDEO_TICK_MS) return;
  lastVideoTick = Date.now();
  try {
    await checkRunningVideos(env);
    await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('video_cron', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?1, updated_at = ?2")
      .bind(source, Date.now()).run();
  } catch (err) {
    console.error('video tick', source, err);
  }
}

export default {
  async scheduled(event, env, ctx) {
    const e = withStorage(env);
    if (event.cron === '* * * * *') {
      // Every minute (when Cloudflare has this trigger): move videos on.
      ctx.waitUntil(videoTick(e, 'cron', true));
      return;
    }
    ctx.waitUntil(Promise.all([cleanup(e), cleanupVideos(e)]));
  },

  async fetch(request, env, ctx) {
    const e = withStorage(env);
    // Any visit also moves videos on (at most every 20 s), so finished videos are collected even when the
    // every-minute trigger is missing and nobody has the studio open.
    if (ctx && ctx.waitUntil && Date.now() - lastVideoTick > VIDEO_TICK_MS) ctx.waitUntil(videoTick(e, 'visit'));
    // Keep working for a short while if the customer closes the app mid-generation, so the
    // picture they paid for still lands in their history.
    const work = handle(request, e, ctx);
    if (ctx && ctx.waitUntil) ctx.waitUntil(work.catch(() => {}));
    return work;
  },
};

async function handle(request, env, execCtx) {
  const url = new URL(request.url);
  const { pathname } = url;

  try {
    ORIGIN = url.origin;
    if (pathname.startsWith('/pub/')) {
      if (request.method !== 'GET' && request.method !== 'HEAD') fail(405, 'Method not allowed.');
      const key = decodeURIComponent(pathname.slice('/pub/'.length));
      if (!KEY_PATTERN.test(key) && !PUB_VIDEO_PATTERN.test(key)) fail(404, 'Not found.');
      return await servePublicLink(env, key, url);
    }
    if (pathname.startsWith('/files/p/')) {
      if (request.method !== 'GET') fail(405, 'Method not allowed.');
      const key = decodeURIComponent(pathname.slice('/files/p/'.length));
      if (!KEY_PATTERN.test(key) || !/^(inputs|outputs)\//.test(key)) fail(404, 'Not found.');
      return withRenewedCookie(request, await servePreview(request, env, key));
    }
    if (pathname.startsWith('/files/')) {
      if (request.method !== 'GET') fail(405, 'Method not allowed.');
      const key = decodeURIComponent(pathname.slice('/files/'.length));
      if (!KEY_PATTERN.test(key)) fail(404, 'Not found.');
      return withRenewedCookie(request, await serveFile(request, env, key));
    }

    if (pathname === '/mcp' || pathname.startsWith('/mcp/')) return await mcpEndpoint(request, env, url, execCtx);

    if (!pathname.startsWith('/api/')) fail(404, 'Not found.');

    const pathMatches = routes.filter((r) => r.path.test(pathname));
    if (pathMatches.length === 0) fail(404, 'Not found.');

    const route = pathMatches.find((r) => r.method === request.method);
    if (!route) fail(405, 'Method not allowed.');

    const match = pathname.match(route.path);
    const response = await route.handler(request, env, url, match);
    return withRenewedCookie(request, response);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status);
    console.error(err);
    // Unexpected failures (storage, database) are kept on the admin Errors tab too.
    await logError(env, 'server', 500, `${request.method} ${new URL(request.url).pathname}: ${(err && (err.stack || err.message)) || err}`);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
}
