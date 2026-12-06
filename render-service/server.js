// Lamsa render service: turns an Animate job (template + fields + pictures) into an MP4.
// A Worker cannot run Chrome and FFmpeg, so this small server does it. It runs anywhere that runs Docker.
//
//   POST   /jobs            start a job   {id, template, palette, fields, photos:[https links]}
//   GET    /jobs/:id        status        {id, status: queued|running|done|failed, error?}
//   GET    /jobs/:id/file   the MP4 (when done)
//   DELETE /jobs/:id        forget a job and its files
//   GET    /health          is it up
//
// Settings (environment): RENDER_API_KEY (required), PORT, ALLOWED_ASSET_HOSTS (hosts pictures may come from),
// MAX_CONCURRENT (default 1: a render uses all the CPU it can get), JOB_TTL_MIN, RENDER_TIMEOUT_MS, RENDER_STALL_MS.
import http from 'node:http';
import { mkdir, writeFile, rm, readdir, stat, copyFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { spawn } from 'node:child_process';
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHtml, normalizeProps, templateSeconds, TEMPLATES } from '../src/animate.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.resolve(HERE, '../public/assets/animate');   // gsap + fonts (the fonts are the ones the phone renderer uses too)
const PROJECT = path.join(HERE, 'project');
const HF = path.join(HERE, 'node_modules/.bin/hyperframes');
const WORK = process.env.WORK_DIR || '/tmp/lamsa-render';
const PORT = parseInt(process.env.PORT || '8788', 10);
const KEY = process.env.RENDER_API_KEY || '';
const HOSTS = (process.env.ALLOWED_ASSET_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
const MAX_CONCURRENT = Math.max(1, parseInt(process.env.MAX_CONCURRENT || '1', 10));
const TTL_MS = Math.max(5, parseInt(process.env.JOB_TTL_MIN || '60', 10)) * 60 * 1000;
const RENDER_STALL_MS = parseInt(process.env.RENDER_STALL_MS || String(60 * 1000), 10);
const RENDER_TIMEOUT_MS = parseInt(process.env.RENDER_TIMEOUT_MS || String(4 * 60 * 1000), 10);
const MAX_QUEUE = parseInt(process.env.MAX_QUEUE || '30', 10);
const MAX_PICTURE_BYTES = 15 * 1024 * 1024;
const ID = /^[A-Za-z0-9-]{8,64}$/;

if (!KEY) { console.error('RENDER_API_KEY is not set. Refusing to start.'); process.exit(1); }

const jobs = new Map();   // id -> { id, status, error, created, started, finished, seconds, spec, dir }
const queue = [];
let running = 0;
const log = (event, data = {}) => console.log(JSON.stringify({ t: new Date().toISOString(), event, ...data }));

const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const send = (res, status, body, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(body)); };

// Runs a program in its own process group, so a timeout (or a stall: no output for `stall` ms) also stops Chrome and ffmpeg.
function run(cmd, args, { timeout = 60000, cwd, stall = 0, env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, env: env || process.env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let out = '', done = false, idle;
    const stop = (why) => {
      if (done) return;
      done = true; clearTimeout(timer); clearTimeout(idle);
      try { process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch { /* already gone */ } }
      reject(new Error(`${path.basename(cmd)} ${why}${out ? ": " + out.slice(-300) : ""}`));
    };
    const poke = () => { if (stall) { clearTimeout(idle); idle = setTimeout(() => stop(`stalled (no progress for ${Math.round(stall / 1000)} seconds)`), stall); } };
    const grab = (d) => { out = (out + d).slice(-4000); poke(); };
    child.stdout.on('data', grab); child.stderr.on('data', grab);
    const timer = setTimeout(() => stop(`took more than ${Math.round(timeout / 1000)} seconds`), timeout);
    poke();
    child.on('error', (e) => { if (done) return; done = true; clearTimeout(timer); clearTimeout(idle); reject(e); });
    child.on('close', (code) => {
      if (done) return;
      done = true; clearTimeout(timer); clearTimeout(idle);
      try { process.kill(-child.pid, 'SIGKILL'); } catch { /* nothing left */ }
      code === 0 ? resolve(out) : reject(new Error(`${path.basename(cmd)} stopped with code ${code}: ${out.slice(-600)}`));
    });
  });
}

// Downloads one picture and makes it a plain 9:16 JPEG a bit larger than the frame (room for the slow zoom).
// Anything that is not a real picture fails here, so the render only ever sees clean files.
function checkPictureLink(link) {
  let url;
  try { url = new URL(link); } catch { throw new Error('A picture link is not valid.'); }
  if (!HOSTS.includes(url.host.toLowerCase())) throw new Error('A picture comes from a place this server does not accept.');
  if (url.protocol !== 'https:' && !(process.env.ALLOW_HTTP === '1' && url.protocol === 'http:')) throw new Error('A picture link must be https.');
  return url;
}

async function fetchPicture(link, dir, n) {
  const url = checkPictureLink(link);
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`A picture could not be downloaded (${res.status}).`);
  const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) throw new Error('A picture is not a JPEG, PNG or WebP image.');
  const chunks = []; let size = 0;
  for await (const chunk of res.body) { size += chunk.length; if (size > MAX_PICTURE_BYTES) throw new Error('A picture is too large.'); chunks.push(chunk); }
  const raw = path.join(dir, `raw-${n}`);
  await writeFile(raw, Buffer.concat(chunks));
  const out = path.join(dir, 'assets', `photo-${n}.jpg`);
  await run('ffmpeg', ['-y', '-v', 'error', '-i', raw, '-frames:v', '1',
    '-vf', 'scale=1296:2304:force_original_aspect_ratio=increase,crop=1296:2304', '-q:v', '3', out], { timeout: 30000 });
  await rm(raw, { force: true });
  return `assets/photo-${n}.jpg`;
}

async function runJob(job) {
  const dir = path.join(WORK, job.id);
  job.dir = dir;
  await rm(dir, { recursive: true, force: true });
  await mkdir(path.join(dir, 'assets'), { recursive: true });
  for (const f of await readdir(ASSETS)) await copyFile(path.join(ASSETS, f), path.join(dir, 'assets', f));
  for (const f of ['hyperframes.json', 'meta.json']) await copyFile(path.join(PROJECT, f), path.join(dir, f));
  const photos = [];
  for (let i = 0; i < job.spec.photos.length; i++) photos.push(await fetchPicture(job.spec.photos[i], dir, i + 1));
  await writeFile(path.join(dir, 'index.html'), buildHtml(job.spec.input, photos, { base: 'assets/' }));
  const out = path.join(dir, 'out.mp4');
  // Chrome sometimes hangs on start-up (no frame is ever drawn). The render prints progress all the time,
  // so no output for RENDER_STALL_MS means it is stuck: stop it and try again (up to 3 times). Only one render runs at a time here, so hyperframes' own render lock is switched off.
  for (let attempt = 1; ; attempt++) {
    try {
      await run(HF, ['render', dir, '-o', out, '--fps', '30'], { timeout: RENDER_TIMEOUT_MS, stall: RENDER_STALL_MS, cwd: dir, env: { ...process.env, HYPERFRAMES_RENDER_LOCK: 'off' } });
      break;
    } catch (err) {
      if (attempt >= 3 || !/stalled/.test(String(err.message))) throw err;
      log('retry', { id: job.id, reason: err.message });
      await rm(out, { force: true });
    }
  }
  const info = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out], { timeout: 15000 });
  const length = parseFloat(info);
  const bytes = (await stat(out)).size;
  if (!(bytes > 20000) || !(Math.abs(length - job.seconds) < 0.6)) throw new Error(`The video came out wrong (${bytes} bytes, ${length}s, expected ${job.seconds}s).`);
  job.bytes = bytes;
}

async function pump() {
  while (running < MAX_CONCURRENT && queue.length) {
    const job = queue.shift();
    if (job.status !== 'queued') continue;
    running++;
    job.status = 'running'; job.started = Date.now();
    runJob(job).then(() => {
      job.status = 'done';
      log('done', { id: job.id, template: job.spec.input.template, ms: Date.now() - job.started, bytes: job.bytes });
    }).catch((err) => {
      job.status = 'failed'; job.error = String(err && err.message || err).slice(0, 500);
      log('failed', { id: job.id, error: job.error });
    }).finally(() => { job.finished = Date.now(); running--; pump(); });
  }
}

const readBody = (req) => new Promise((resolve, reject) => {
  let size = 0; const chunks = [];
  req.on('data', (c) => { size += c.length; if (size > 64 * 1024) { reject(new Error('too big')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  req.on('error', reject);
});

const publicJob = (j) => ({ id: j.id, status: j.status, error: j.error || undefined, seconds: j.seconds, ms: j.finished && j.started ? j.finished - j.started : undefined, position: j.status === 'queued' ? queue.indexOf(j) + 1 : undefined });

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, running, queued: queue.length, templates: Object.keys(TEMPLATES) });
    if (!same(req.headers.authorization || '', `Bearer ${KEY}`)) return send(res, 401, { error: 'Not allowed.' });

    if (req.method === 'POST' && url.pathname === '/jobs') {
      let body;
      try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: 'Bad request.' }); }
      const id = String(body.id || '');
      if (!ID.test(id)) return send(res, 400, { error: 'Bad job id.' });
      if (jobs.has(id)) return send(res, 200, publicJob(jobs.get(id)));   // a repeated request is not a second job
      const photos = Array.isArray(body.photos) ? body.photos.map(String) : [];
      let input;
      try { input = normalizeProps(String(body.template || ''), body, photos.length); photos.forEach(checkPictureLink); } catch (err) { return send(res, 422, { error: err.message }); }
      if (queue.length >= MAX_QUEUE) return send(res, 503, { error: 'The render server is busy. Please try again in a minute.' }, { 'Retry-After': '60' });
      const job = { id, status: 'queued', created: Date.now(), seconds: templateSeconds(input.template, photos.length), spec: { input: { template: input.template, palette: input.palette, fields: input.fields }, photos } };
      jobs.set(id, job); queue.push(job);
      log('queued', { id, template: input.template, photos: photos.length });
      pump();
      return send(res, 202, publicJob(job));
    }

    const m = url.pathname.match(/^\/jobs\/([A-Za-z0-9-]{8,64})(\/file)?$/);
    if (m) {
      const job = jobs.get(m[1]);
      if (!job) return send(res, 404, { error: 'Unknown job.' });
      if (req.method === 'GET' && !m[2]) return send(res, 200, publicJob(job));
      if (req.method === 'GET' && m[2]) {
        if (job.status !== 'done') return send(res, 409, { error: 'Not ready.' });
        res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': job.bytes });
        return createReadStream(path.join(job.dir, 'out.mp4')).pipe(res);
      }
      if (req.method === 'DELETE' && !m[2]) {
        if (job.status === 'running') return send(res, 409, { error: 'Still running.' });
        jobs.delete(job.id); const i = queue.indexOf(job); if (i >= 0) queue.splice(i, 1);
        await rm(path.join(WORK, job.id), { recursive: true, force: true });
        return send(res, 200, { ok: true });
      }
    }
    send(res, 404, { error: 'Not found.' });
  } catch (err) {
    log('error', { error: String(err && err.message || err) });
    if (!res.headersSent) send(res, 500, { error: 'Something went wrong.' });
  }
});

// Old jobs go away (the app saves the video within a minute or two of it being ready).
setInterval(async () => {
  for (const job of [...jobs.values()]) {
    if (job.status === 'running' || job.status === 'queued') continue;
    if (Date.now() - (job.finished || job.created) > TTL_MS) { jobs.delete(job.id); await rm(path.join(WORK, job.id), { recursive: true, force: true }).catch(() => {}); }
  }
}, 5 * 60 * 1000).unref();

await mkdir(WORK, { recursive: true });
// Jobs from before a restart are gone from memory, so their folders are too.
for (const d of await readdir(WORK)) await rm(path.join(WORK, d), { recursive: true, force: true });
server.listen(PORT, () => log('listening', { port: PORT, hosts: HOSTS, concurrent: MAX_CONCURRENT }));
