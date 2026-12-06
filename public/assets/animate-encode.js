// Animate on the phone: turns a scene (animate-canvas.js) into an MP4 file inside the browser, then uploads it.
// Frames are drawn one by one and given to the browser's own H.264 encoder (WebCodecs); the MP4 box around them is
// written by the small mp4-muxer library (assets/animate/mp4-muxer.min.js). Nothing is sent anywhere until the file is done.
(function () {
  'use strict';

  const FPS = 30;
  // From sharpest to lightest. short: the length of the short side of the picture (1080 = full HD). The first one the phone's
  // encoder accepts is used; if it fails half way, the next is tried. A 1080 x 1920 and a 1920 x 1080 picture are the same size to H.264.
  const LADDER = [
    { short: 1080, bitrate: 5000000, codecs: ['avc1.64002A', 'avc1.640028', 'avc1.4D0028', 'avc1.42E028'] },
    { short: 720, bitrate: 3000000, codecs: ['avc1.64001F', 'avc1.640028', 'avc1.4D001F', 'avc1.42E01F'] },
  ];
  const even = (n) => Math.round(n / 2) * 2;
  // The pixel size for a scene (design size W x H) at one step of the ladder.
  const sizeFor = (design, short) => { const k = short / Math.min(design.W, design.H); return { width: even(design.W * k), height: even(design.H * k) }; };
  const NINE_SIXTEEN = { W: 1080, H: 1920 };

  const hasApi = () => typeof VideoEncoder === 'function' && typeof VideoFrame === 'function'
    && typeof Mp4Muxer !== 'undefined' && window.isSecureContext !== false;

  // Phones with a strong processor start at full HD; the rest at 720p (smaller file, quicker, fewer failures).
  const strong = () => (navigator.hardwareConcurrency || 4) >= 6 && (navigator.deviceMemory || 4) >= 4;

  const probes = new Map();
  // The encoder settings this phone can use for a scene of this design size, best first. An empty list means it cannot make videos.
  function configs(design) {
    const d = design || NINE_SIXTEEN;
    const key = `${d.W}x${d.H}`;
    if (!probes.has(key)) {
      probes.set(key, (async () => {
        if (!hasApi()) return [];
        const out = [];
        for (const step of LADDER.slice(strong() ? 0 : 1)) {
          const { width, height } = sizeFor(d, step.short);
          for (const codec of step.codecs) {
            const cfg = { codec, width, height, bitrate: step.bitrate, framerate: FPS, avc: { format: 'avc' }, latencyMode: 'quality' };
            try {
              const r = await VideoEncoder.isConfigSupported(cfg);
              if (r && r.supported) { out.push(cfg); break; }
            } catch (e) { /* try the next codec */ }
          }
        }
        return out;
      })());
    }
    return probes.get(key);
  }
  const supported = async () => (await configs()).length > 0;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Lets the page draw its progress bar. Works with the screen off too (animation frames stop then, messages do not).
  const breathe = () => new Promise((resolve) => {
    if (document.hidden) {
      const c = new MessageChannel();
      c.port1.onmessage = () => { c.port1.close(); resolve(); };
      c.port2.postMessage(0);
    } else {
      requestAnimationFrame(() => resolve());
      setTimeout(resolve, 120);
    }
  });
  const aborted = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' });

  async function wake() {
    try { return navigator.wakeLock ? await navigator.wakeLock.request('screen') : null; } catch (e) { return null; }
  }

  // Draws and encodes every frame of the scene with one encoder setting. Returns the MP4 as a Blob.
  async function encode(scene, cfg, onProgress, signal) {
    const canvas = document.createElement('canvas');
    canvas.width = cfg.width; canvas.height = cfg.height;
    const ctx = canvas.getContext('2d', { alpha: false });
    const k = cfg.width / scene.W;
    const total = Math.round(scene.seconds * FPS);
    const muxer = new Mp4Muxer.Muxer({
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: { codec: 'avc', width: cfg.width, height: cfg.height, frameRate: FPS },
      fastStart: 'in-memory',               // the file starts with its index, so it plays while it downloads
      firstTimestampBehavior: 'offset',
    });
    let failure = null;
    const enc = new VideoEncoder({
      output: (chunk, meta) => { try { muxer.addVideoChunk(chunk, meta); } catch (e) { failure = failure || e; } },
      error: (e) => { failure = failure || e; },
    });
    try {
      enc.configure(cfg);
      for (let i = 0; i < total; i++) {
        if (signal && signal.aborted) throw aborted();
        if (failure) throw failure;
        scene.draw(ctx, i / FPS, k);
        const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
        try { enc.encode(frame, { keyFrame: i % FPS === 0 }); } finally { frame.close(); }
        // Do not let frames pile up in memory: wait while the encoder is behind.
        while (enc.encodeQueueSize > 4 && !failure) {
          await Promise.race([new Promise((r) => enc.addEventListener('dequeue', r, { once: true })), sleep(30)]);
        }
        if (i % 4 === 3 || i === total - 1) { if (onProgress) onProgress((i + 1) / total); await breathe(); }
      }
      await enc.flush();
      if (failure) throw failure;
      muxer.finalize();
      const bytes = muxer.target.buffer;
      if (!bytes || bytes.byteLength < 1000) throw new Error('The encoder made an empty file.');
      return new Blob([bytes], { type: 'video/mp4' });
    } finally {
      try { enc.close(); } catch (e) { /* already closed */ }
    }
  }

  // Makes the video. Tries the sharpest setting this phone supports; if that fails, the next one. Throws if all fail.
  // makeScene(): builds a fresh scene (pictures are loaded once by the caller). Returns { blob, width, height, ms }.
  async function make(scene, { onProgress, signal } = {}) {
    const list = await configs(scene);
    if (!list.length) throw new Error('This browser cannot make videos.');
    const lock = await wake();
    const began = Date.now();
    let last = null;
    try {
      for (const cfg of list) {
        try {
          const blob = await encode(scene, cfg, onProgress, signal);
          return { blob, width: cfg.width, height: cfg.height, ms: Date.now() - began };
        } catch (err) {
          if (err && err.name === 'AbortError') throw err;
          last = err;
        }
      }
      throw last || new Error('The video could not be made.');
    } finally {
      if (lock) { try { await lock.release(); } catch (e) { /* ignore */ } }
    }
  }

  // Sends the file to the server (PUT) and reports progress 0..1. Resolves with the server's answer.
  function upload(url, blob, onProgress, signal, headers) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('PUT', url);
      x.withCredentials = true;
      x.setRequestHeader('Content-Type', (blob && blob.type) || 'video/mp4');
      for (const [name, value] of Object.entries(headers || {})) x.setRequestHeader(name, String(value));
      if (x.upload) x.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
      x.onload = () => {
        let data = null;
        try { data = JSON.parse(x.responseText); } catch (e) { data = null; }
        if (x.status >= 200 && x.status < 300) { resolve(data); return; }
        const err = new Error((data && data.error) || `Upload failed (${x.status})`);
        err.status = x.status;
        reject(err);
      };
      x.onerror = () => reject(Object.assign(new Error('Network problem'), { network: true }));
      x.ontimeout = x.onerror;
      x.timeout = 5 * 60 * 1000;
      if (signal) signal.addEventListener('abort', () => { x.abort(); reject(aborted()); });
      x.send(blob);
    });
  }

  // A small still picture of the video (a JPEG), shown in "My videos" before the video itself is opened. null if the phone cannot.
  // Its short side is 360 pixels long.
  function poster(scene) {
    return new Promise((resolve) => {
      try {
        const k = 360 / Math.min(scene.W, scene.H);
        const c = document.createElement('canvas');
        c.width = Math.round(scene.W * k);
        c.height = Math.round(scene.H * k);
        scene.draw(c.getContext('2d'), Math.min(scene.poster || 2, scene.seconds - 0.2), c.width / scene.W);
        c.toBlob((b) => resolve(b && b.type === 'image/jpeg' ? b : null), 'image/jpeg', 0.82);
      } catch (e) { resolve(null); }
    });
  }

  window.LamsaAnimateEncode = { FPS, supported, configs, make, upload, poster };
})();
