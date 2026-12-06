// Animate: plays a video script on a canvas. Claude writes the script from the customer's description (see src/movie.js for
// the format and the checks it passes); this file turns it into pictures, one frame at a time, for any moment t.
// The same code is the live preview and the picture source for the MP4 (animate-encode.js), so what the customer sees is
// what they get.
//
// A script is a list of scenes; a scene is a background plus layers (text, shapes, pictures, phone screens, counters, icons...).
// Everything is a function of the time t, so any frame can be drawn on its own (preview, seek, poster).
//
// Safety: a script is data. It is never run as code, and text is only ever drawn with fillText.
//
// Units: positions x, y are percent of the frame (50, 50 = the middle). Every size is in "u": 1u = 1% of the shorter side, so
// a shape 40u wide is the same on every shape of video. The frame is 100u x 177.8u (9:16), 100u x 125u (4:5), 100u x 100u (1:1)
// and 177.8u x 100u (16:9).
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const FAMILY = 'LamsaCairo, Cairo, "Segoe UI", sans-serif';
  const GEOM = {
    '9:16': { W: 1080, H: 1920 },
    '4:5': { W: 1080, H: 1350 },
    '1:1': { W: 1080, H: 1080 },
    '16:9': { W: 1920, H: 1080 },
  };
  const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;

  // ---------- Small helpers ----------
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = (a, b, p) => a + (b - a) * p;
  const pair = (v, d) => (Array.isArray(v) && v.length >= 2 && isFinite(v[0]) && isFinite(v[1]) ? [Number(v[0]), Number(v[1])] : d);

  const EASE = {
    linear: (p) => p,
    out: (p) => 1 - Math.pow(1 - p, 3),
    in: (p) => p * p * p,
    inout: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
    back: (p) => { const a = 1.70158; const b = a + 1; return 1 + b * Math.pow(p - 1, 3) + a * Math.pow(p - 1, 2); },
    spring: (p) => (p >= 1 ? 1 : 1 - Math.exp(-7 * p) * Math.cos(p * 10)),
    expo: (p) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p)),
  };
  const easeFn = (name, d) => EASE[name] || EASE[d || 'out'];

  // ---------- Fonts ----------
  const RANGES = {
    arabic: 'U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF',
    latin: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
  };
  let fontsReady = null;
  function loadFonts(base) {
    if (fontsReady) return fontsReady;
    fontsReady = Promise.all([['arabic', 700], ['arabic', 800], ['latin', 700], ['latin', 800]].map(async ([set, weight]) => {
      const face = new FontFace('LamsaCairo', `url(${base}cairo-${set}-${weight}-normal.woff2) format("woff2")`, { weight: String(weight), unicodeRange: RANGES[set] });
      await face.load();
      document.fonts.add(face);
    })).then(() => Promise.all([document.fonts.load('700 40px LamsaCairo', 'Aaا'), document.fonts.load('800 40px LamsaCairo', 'Aaا')]))
      .then(() => true, () => false);       // a missing font only changes the look: the video is still made
    return fontsReady;
  }

  // ---------- Colours ----------
  const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
  function rgbOf(c) {
    const m = HEX.exec(String(c || ''));
    if (!m) return null;
    let h = m[1];
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  // Black or white, whichever reads better on this colour.
  function inkOn(c) {
    const rgb = rgbOf(c);
    if (!rgb) return '#FFFFFF';
    const lin = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2] > 0.4 ? '#0B0B0F' : '#FFFFFF';
  }
  const PAL_DEFAULT = { bg: '#0F172A', fg: '#FFFFFF', accent: '#FF8A3D', accent2: '#2DD4BF', muted: '#94A3B8' };
  function palette(p) {
    const out = { ...PAL_DEFAULT };
    if (p && typeof p === 'object') for (const k of Object.keys(PAL_DEFAULT)) if (HEX.test(String(p[k] || ''))) out[k] = p[k];
    out.ink = inkOn(out.accent);
    return out;
  }
  // A colour in a script is a hex colour or a name from the palette.
  function colorOf(R, v, d) {
    if (typeof v !== 'string' || !v) return d;
    if (R.pal[v]) return R.pal[v];
    if (v === 'white') return '#FFFFFF';
    if (v === 'black') return '#000000';
    if (v === 'transparent') return 'rgba(0,0,0,0)';
    return HEX.test(v) ? v : d;
  }

  // ---------- Drawing helpers ----------
  function rr(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  // Shadows are measured in device pixels (the canvas transform does not touch them), so sizes are multiplied by k.
  function shadowOn(ctx, sh, F, R, dflt) {
    if (!sh) return;
    const s = sh === true ? {} : sh;
    ctx.shadowColor = colorOf(R, s.c, (dflt && dflt.c) || 'rgba(0,0,0,.35)');
    ctx.shadowBlur = num(s.blur, (dflt && dflt.blur) || 3) * F.u * R.k;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = num(s.dy, (dflt && dflt.dy) || 1) * F.u * R.k;
  }
  function shadowOff(ctx) { ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; }
  const dims = (img) => [img.naturalWidth || img.width || 0, img.naturalHeight || img.height || 0];

  // Draws a picture inside the box (x, y, w, h): cover (fills, cropped around the focus point) or contain; zoom 1 = no zoom.
  function drawPic(ctx, img, x, y, w, h, fit, zoom, focus) {
    const [iw, ih] = dims(img);
    if (!iw || !ih) return;
    const s = (fit === 'contain' ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih)) * zoom;
    const dw = iw * s;
    const dh = ih * s;
    const fx = focus ? focus[0] : 0.5;
    const fy = focus ? focus[1] : 0.5;
    // the focus point of the picture stays where it is in the box while the picture grows
    const dx = x + (w - dw) * fx;
    const dy = y + (h - dh) * fy;
    ctx.drawImage(img, dx, dy, dw, dh);
  }
  function placeholder(ctx, x, y, w, h, R) {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#6b7280'); g.addColorStop(1, '#1f2937');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }

  // ---------- Text ----------
  let measureCtx = null;
  const mctx = () => measureCtx || (measureCtx = document.createElement('canvas').getContext('2d'));
  const fontOf = (weight, size) => `${weight >= 750 ? 800 : 700} ${size}px ${FAMILY}`;

  // Splits text into words that remember which characters are *highlighted*, wraps them into lines that fit maxW, and
  // measures every piece. A line is a list of runs (same colour); a run is drawn in one piece.
  function layoutText(raw, o, F) {
    const ctx = mctx();
    const dir = o.dir === 'ltr' || o.dir === 'rtl' ? o.dir : RTL.test(raw) ? 'rtl' : 'ltr';
    const paragraphs = [];
    let hi = false;
    let cur = [];
    for (const ch of String(raw)) {
      if (ch === '*') { hi = !hi; continue; }
      if (ch === '\n') { paragraphs.push(cur); cur = []; continue; }
      cur.push({ ch, hi });
    }
    paragraphs.push(cur);
    let size = o.size;
    let result = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      ctx.font = fontOf(o.weight, size);
      ctx.direction = dir;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      const spaceW = ctx.measureText(' ').width;
      const width = (chars) => ctx.measureText(chars.map((c) => c.ch).join('')).width;
      const lines = [];
      for (const para of paragraphs) {
        const words = [];
        let w = [];
        for (const c of para) {
          if (c.ch === ' ') { if (w.length) words.push(w); w = []; } else w.push(c);
        }
        if (w.length) words.push(w);
        if (!words.length) { lines.push([]); continue; }
        let line = [];
        let lineW = 0;
        for (const word of words) {
          const ww = width(word);
          if (line.length && lineW + spaceW + ww > o.maxW) { lines.push(line); line = []; lineW = 0; }
          if (line.length) { line.push({ ch: ' ', hi: line[line.length - 1].hi && word[0].hi }); lineW += spaceW; }
          line.push(...word);
          lineW += ww;
        }
        lines.push(line);
      }
      const out = lines.map((chars) => {
        const runs = [];
        for (const c of chars) {
          const last = runs[runs.length - 1];
          if (last && last.hi === c.hi) last.text += c.ch; else runs.push({ text: c.ch, hi: c.hi, w: 0 });
        }
        let total = 0;
        for (const r of runs) { r.w = ctx.measureText(r.text).width; total += r.w; }
        return { runs, w: total, n: chars.length };
      });
      const widest = Math.max(0, ...out.map((l) => l.w));
      result = { out, widest };
      // A word wider than the whole line (a long number, a web address): make everything a little smaller so it fits.
      if (widest <= o.maxW * 1.01 || size < o.size * 0.5) break;
      size = Math.max(o.size * 0.5, size * (o.maxW / widest) * 0.98);
    }
    const m = ctx.measureText('Hg');
    const asc = m.fontBoundingBoxAscent != null ? m.fontBoundingBoxAscent : size * 0.95;
    const desc = m.fontBoundingBoxDescent != null ? m.fontBoundingBoxDescent : size * 0.45;
    const lineH = size * o.lh;
    return {
      dir, size, weight: o.weight, lines: result.out, lineH, w: result.widest, h: result.out.length * lineH,
      base: (lineH - (asc + desc)) / 2 + asc, chars: result.out.reduce((s, l) => s + l.n, 0),
    };
  }

  const textOpts = (L, F) => ({
    size: clamp(num(L.size, 6), 1, 40) * F.u,
    weight: num(L.weight, 800),
    maxW: clamp(num(L.w, Math.min(84, (F.W / F.u) * 0.84)), 4, 400) * F.u,
    lh: clamp(num(L.lh, 1.25), 0.9, 2),
    dir: L.dir,
  });
  function cachedLayout(L, F, text) {
    const key = `${F.W}x${F.H}x${F.u.toFixed(3)}|${text}`;
    if (L._lay && L._key === key) return L._lay;
    L._lay = layoutText(text, textOpts(L, F), F);
    L._key = key;
    return L._lay;
  }

  const textPad = (L, F, lay) => {
    if (!L.box) return { x: 0, y: 0 };
    const b = L.box === true ? {} : L.box;
    const py = clamp(num(b.pad, 2), 0, 12) * F.u;
    return { x: py * 1.7, y: py, r: clamp(num(b.r, 50), 0, 100) * F.u, c: b.c };
  };

  // How much of a line's text is shown while it types: chars is the number of characters allowed so far.
  function paintLines(ctx, lay, color, hiColor, align, limit, lineFx, R) {
    const rtl = lay.dir === 'rtl';
    ctx.font = fontOf(lay.weight, lay.size);
    ctx.direction = lay.dir;
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.textBaseline = 'alphabetic';
    let left = limit;
    for (let i = 0; i < lay.lines.length; i++) {
      const line = lay.lines[i];
      const fx = lineFx ? lineFx(i) : null;
      if (fx && fx.a <= 0.003) continue;
      const left0 = align === 'center' ? -line.w / 2 : align === 'start' ? (rtl ? lay.w / 2 - line.w : -lay.w / 2) : (rtl ? -lay.w / 2 : lay.w / 2 - line.w);
      let x = rtl ? left0 + line.w : left0;
      const y = -lay.h / 2 + i * lay.lineH + lay.base + (fx ? fx.dy : 0);
      if (fx) { ctx.save(); ctx.globalAlpha *= fx.a; }
      for (const run of line.runs) {
        if (left <= 0) break;
        const chars = [...run.text];
        const text = chars.length <= left ? run.text : chars.slice(0, left).join('');
        left -= chars.length;
        ctx.fillStyle = run.hi ? hiColor : color;
        ctx.fillText(text, x, y);
        x += rtl ? -run.w : run.w;
      }
      if (fx) ctx.restore();
    }
  }

  // ---------- Icons: 24 x 24 grids, drawn with Path2D ----------
  const ICONS = {
    check: 'M20 6 9 17l-5-5',
    x: 'M18 6 6 18M6 6l12 12',
    plus: 'M12 5v14M5 12h14',
    'arrow-right': 'M5 12h14M12 5l7 7-7 7',
    'arrow-left': 'M19 12H5M12 19l-7-7 7-7',
    'arrow-up': 'M12 19V5M5 12l7-7 7 7',
    'arrow-down': 'M12 5v14M19 12l-7 7-7-7',
    star: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
    heart: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z',
    person: 'M12 3a4.2 4.2 0 1 0 0 8.4A4.2 4.2 0 0 0 12 3zM3.5 21.5c0-4.7 3.8-8.5 8.5-8.5s8.5 3.8 8.5 8.5z',
    clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM12 6v6l4 2',
    pin: 'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0zM12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    bag: 'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0',
    cart: 'M9 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM20 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6',
    camera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    bolt: 'M13 2 3 14h9l-1 8 10-12h-9l1-8z',
    gift: 'M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z',
    truck: 'M1 3h15v13H1zM16 8h4l3 3v5h-7zM5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    tag: 'M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82zM7 7h.01',
    percent: 'M19 5 5 19M6.5 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM17.5 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
    chat: 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z',
    mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
    phone: 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z',
    shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
    play: 'M5 3l14 9-14 9V3z',
    sparkle: 'M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10z',
    fire: 'M12 2c1 3.5 4.5 5.5 4.5 10a4.5 4.5 0 0 1-9 0c0-1.7.7-2.9 1.5-3.9.4 1.5 1.1 2.2 1.9 2.4C10.2 7.6 10.8 4.5 12 2z',
    thumb: 'M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3',
    scissors: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12',
    home: 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 22V12h6v10',
    user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  };
  const ICON_PATHS = {};
  const iconPath = (name) => {
    const key = ICONS[name] ? name : 'sparkle';
    return ICON_PATHS[key] || (ICON_PATHS[key] = new Path2D(ICONS[key]));
  };
  // These are solid shapes by default; the rest are outlines.
  const FILLED = { star: 1, heart: 1, person: 1, bolt: 1, play: 1, sparkle: 1, fire: 1 };

  function drawIcon(ctx, name, size, color, style) {
    const s = size / 24;
    ctx.save();
    ctx.scale(s, s);
    ctx.translate(-12, -12);
    const p = iconPath(name);
    const fill = style === 'fill' || (style !== 'stroke' && FILLED[name]);
    if (fill) { ctx.fillStyle = color; ctx.fill(p); } else {
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(p);
    }
    ctx.restore();
  }

  // ---------- Layer types ----------
  // Each type has box(L, F, R) -> { w, h } in pixels, and draw(ctx, L, a) where a = { lt, life, F, R, box, st, pos }.
  // The layer is drawn centred on (0, 0) (abs: true types draw in frame coordinates instead).
  const TYPES = {};

  TYPES.text = {
    box(L, F) {
      const lay = cachedLayout(L, F, String(L.text == null ? '' : L.text));
      const pad = textPad(L, F, lay);
      return { w: lay.w + pad.x * 2, h: lay.h + pad.y * 2 };
    },
    draw(ctx, L, a) {
      const { F, R, lt, st } = a;
      const lay = cachedLayout(L, F, String(L.text == null ? '' : L.text));
      const pad = textPad(L, F, lay);
      const boxColor = pad.c !== undefined || L.box ? colorOf(R, pad.c, R.pal.accent) : null;
      const color = colorOf(R, L.c, boxColor ? inkOn(boxColor) : R.pal.fg);
      const hiColor = colorOf(R, L.hi, R.pal.accent);
      if (L.box) {
        shadowOn(ctx, L.shadow && L.box ? { blur: 3, dy: 1.2 } : null, F, R);
        ctx.fillStyle = boxColor;
        rr(ctx, -(lay.w / 2 + pad.x), -(lay.h / 2 + pad.y), lay.w + pad.x * 2, lay.h + pad.y * 2, pad.r);
        ctx.fill();
        shadowOff(ctx);
      }
      if (L.shadow && !L.box) shadowOn(ctx, L.shadow, F, R, { c: 'rgba(0,0,0,.4)', blur: 2.4, dy: 0.5 });
      const limit = st.reveal < 1 ? Math.floor(st.reveal * lay.chars) : Infinity;
      const align = L.align === 'start' || L.align === 'end' ? L.align : 'center';
      let lineFx = null;
      if (st.lineIn) {
        const li = st.lineIn;
        lineFx = (i) => {
          const p = easeFn('out')(c01((lt - i * 0.2) / li.dur));
          return { a: p, dy: (1 - p) * 4 * F.u };
        };
      }
      if (L.stroke && L.stroke.w > 0) {
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineWidth = clamp(num(L.stroke.w, 0.5), 0, 3) * F.u * 2;
        ctx.strokeStyle = colorOf(R, L.stroke.c, '#000000');
        const rtl = lay.dir === 'rtl';
        ctx.font = fontOf(lay.weight, lay.size); ctx.direction = lay.dir; ctx.textAlign = rtl ? 'right' : 'left'; ctx.textBaseline = 'alphabetic';
        for (let i = 0; i < lay.lines.length; i++) {
          const line = lay.lines[i];
          const x0 = align === 'center' ? -line.w / 2 : align === 'start' ? (rtl ? lay.w / 2 - line.w : -lay.w / 2) : (rtl ? -lay.w / 2 : lay.w / 2 - line.w);
          let x = rtl ? x0 + line.w : x0;
          for (const run of line.runs) { ctx.strokeText(run.text, x, -lay.h / 2 + i * lay.lineH + lay.base); x += rtl ? -run.w : run.w; }
        }
        ctx.restore();
      }
      paintLines(ctx, lay, color, hiColor, align, limit, lineFx, R);
      shadowOff(ctx);
    },
  };

  TYPES.counter = {
    text(L) {
      const dec = clamp(Math.round(num(L.decimals, 0)), 0, 3);
      const fmt = (v) => {
        let s = v.toFixed(dec);
        if (L.sep) { const [i, d] = s.split('.'); s = i.replace(/\B(?=(\d{3})+(?!\d))/g, L.sep) + (d ? `.${d}` : ''); }
        return `${L.prefix || ''}${s}${L.suffix || ''}`;
      };
      return fmt;
    },
    box(L, F) {
      const fmt = TYPES.counter.text(L);
      const lay = cachedLayout(L, F, fmt(num(L.to, 0)));
      return { w: lay.w, h: lay.h };
    },
    draw(ctx, L, a) {
      const { F, R, lt } = a;
      const fmt = TYPES.counter.text(L);
      const dur = clamp(num(L.dur, 1.4), 0.2, 10);
      const p = easeFn('out')(c01((lt - clamp(num(L.delay, 0), 0, 10)) / dur));
      const now = lerp(num(L.from, 0), num(L.to, 0), p);
      const final = cachedLayout(L, F, fmt(num(L.to, 0)));
      const lay = layoutText(fmt(now), { ...textOpts(L, F), dir: 'ltr', maxW: 1e5 }, F);
      ctx.font = fontOf(lay.weight, lay.size);
      ctx.direction = 'ltr';
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = colorOf(R, L.c, R.pal.fg);
      if (L.shadow) shadowOn(ctx, L.shadow, F, R, { c: 'rgba(0,0,0,.4)', blur: 2.4, dy: 0.5 });
      ctx.fillText(lay.lines[0] ? lay.lines[0].runs.map((r) => r.text).join('') : '', -final.w / 2, -final.h / 2 + final.base);
      shadowOff(ctx);
    },
  };

  TYPES.shape = {
    box(L, F) {
      const w = clamp(num(L.w, 20), 0, 400) * F.u;
      const kind = L.kind || 'round';
      const h = clamp(num(L.h, kind === 'circle' ? num(L.w, 20) : 10), 0, 400) * F.u;
      return { w, h };
    },
    draw(ctx, L, a) {
      const { F, R, box } = a;
      const kind = L.kind || 'round';
      const w = box.w; const h = box.h;
      const x = -w / 2; const y = -h / 2;
      const path = () => {
        if (kind === 'circle') { ctx.beginPath(); ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, TAU); }
        else if (kind === 'tri') { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath(); }
        else if (kind === 'rect') { ctx.beginPath(); ctx.rect(x, y, w, h); }
        else if (kind === 'pill') rr(ctx, x, y, w, h, Math.min(w, h) / 2);
        else rr(ctx, x, y, w, h, clamp(num(L.r, 3), 0, 200) * F.u);
      };
      let fill = colorOf(R, L.c, R.pal.accent);
      if (L.grad) {
        const ang = (num(L.grad.angle, 180) * Math.PI) / 180;
        const dx = Math.sin(ang); const dy = -Math.cos(ang);
        const len = Math.abs(w * dx) + Math.abs(h * dy);
        const g = ctx.createLinearGradient(-dx * len / 2, -dy * len / 2, dx * len / 2, dy * len / 2);
        g.addColorStop(0, colorOf(R, L.grad.from, fill));
        g.addColorStop(1, colorOf(R, L.grad.to, fill));
        fill = g;
      }
      if (L.c !== 'transparent') {
        shadowOn(ctx, L.shadow, F, R);
        ctx.fillStyle = fill;
        path(); ctx.fill();
        shadowOff(ctx);
      }
      if (L.stroke && L.stroke.w > 0) {
        ctx.lineWidth = clamp(num(L.stroke.w, 0.5), 0, 20) * F.u;
        ctx.strokeStyle = colorOf(R, L.stroke.c, R.pal.fg);
        path(); ctx.stroke();
      }
    },
  };

  const picOf = (R, i) => R.images[clamp(Math.round(num(i, 1)), 1, 4) - 1] || null;

  TYPES.image = {
    box(L, F, R) {
      const img = picOf(R, L.pic);
      let w = L.w != null ? num(L.w, 60) * F.u : 0;
      let h = L.h != null ? num(L.h, 60) * F.u : 0;
      const [iw, ih] = img ? dims(img) : [4, 3];
      const ar = iw && ih ? iw / ih : 4 / 3;
      if (!w && !h) w = 60 * F.u;
      if (!w) w = h * ar;
      if (!h) h = w / ar;
      return { w, h };
    },
    draw(ctx, L, a) {
      const { F, R, box, lt, life } = a;
      const img = picOf(R, L.pic);
      const w = box.w; const h = box.h;
      const r = clamp(num(L.r, 2.5), 0, 100) * F.u;
      if (L.shadow) {
        shadowOn(ctx, L.shadow, F, R, { c: 'rgba(0,0,0,.35)', blur: 4, dy: 2 });
        ctx.fillStyle = '#000'; rr(ctx, -w / 2, -h / 2, w, h, r); ctx.fill();
        shadowOff(ctx);
      }
      ctx.save();
      rr(ctx, -w / 2, -h / 2, w, h, r); ctx.clip();
      const z = pair(L.zoom, [1, 1]);
      const zoom = lerp(z[0], z[1], c01(lt / Math.max(0.1, life)));
      if (img) drawPic(ctx, img, -w / 2, -h / 2, w, h, L.fit === 'contain' ? 'contain' : 'cover', zoom, pair(L.focus, null));
      else placeholder(ctx, -w / 2, -h / 2, w, h, R);
      ctx.restore();
      if (L.border && L.border.w > 0) {
        ctx.lineWidth = clamp(num(L.border.w, 0.5), 0, 10) * F.u;
        ctx.strokeStyle = colorOf(R, L.border.c, '#FFFFFF');
        rr(ctx, -w / 2, -h / 2, w, h, r); ctx.stroke();
      }
    },
  };

  // A phone with a screen. The screen shows a picture (a screenshot of the customer's app: it scrolls if it is taller than the screen)
  // and/or its own layers, which live in a frame of their own: 100u wide, about 212u tall.
  const PHONE_AR = 0.47;
  TYPES.phone = {
    box(L, F) { const h = clamp(num(L.h, 70), 10, 300) * F.u; return { w: h * PHONE_AR, h }; },
    draw(ctx, L, a) {
      const { F, R, box, lt, life } = a;
      const W = box.w; const H = box.h;
      const out = W * 0.15;
      const bez = W * 0.032;
      // body
      shadowOn(ctx, { c: 'rgba(0,0,0,.42)', blur: 5, dy: 2.4 }, F, R);
      ctx.fillStyle = '#0c0d10';
      rr(ctx, -W / 2, -H / 2, W, H, out); ctx.fill();
      shadowOff(ctx);
      ctx.lineWidth = Math.max(1, W * 0.006);
      ctx.strokeStyle = 'rgba(255,255,255,.2)';
      rr(ctx, -W / 2, -H / 2, W, H, out); ctx.stroke();
      // side buttons
      ctx.fillStyle = '#1a1c22';
      const bw = W * 0.012;
      ctx.fillRect(W / 2 - 0.2, -H * 0.28, bw, H * 0.09);
      ctx.fillRect(-W / 2 - bw + 0.2, -H * 0.3, bw, H * 0.05);
      ctx.fillRect(-W / 2 - bw + 0.2, -H * 0.22, bw, H * 0.07);
      // screen
      const sx = -W / 2 + bez; const sy = -H / 2 + bez; const sw = W - bez * 2; const sh = H - bez * 2;
      ctx.save();
      rr(ctx, sx, sy, sw, sh, out - bez); ctx.clip();
      ctx.fillStyle = colorOf(R, L.screen, '#FFFFFF');
      ctx.fillRect(sx, sy, sw, sh);
      const img = L.pic != null ? picOf(R, L.pic) : null;
      if (img) {
        const [iw, ih] = dims(img);
        if (iw && ih) {
          let s = sw / iw;
          if (ih * s < sh) s = sh / ih;                       // wider than the screen: fill it
          const dw = iw * s; const dh = ih * s;
          const over = Math.max(0, dh - sh);
          const sc = pair(L.scroll, [0, 0]);
          const sat = clamp(num(L.scrollAt, 0.5), 0, 30);
          const sdur = clamp(num(L.scrollDur, Math.max(0.5, life - sat - 0.3)), 0.3, 12);
          const p = easeFn('inout')(c01((lt - sat) / sdur));
          const off = over * lerp(sc[0], sc[1], p);
          ctx.drawImage(img, sx + (sw - dw) / 2, sy - off, dw, dh);
        }
      }
      if (Array.isArray(L.layers) && L.layers.length) {
        ctx.save();
        ctx.translate(sx, sy);
        const F2 = { W: sw, H: sh, u: sw / 100 };
        renderLayers(ctx, L.layers, lt, life, F2, R);
        ctx.restore();
      }
      // taps: a ring that spreads where a finger touches the screen
      if (Array.isArray(L.taps)) {
        for (const tap of L.taps) {
          const q = (lt - num(tap.t, 0)) / 0.7;
          if (q < -0.15 || q > 1) continue;
          const cx = sx + (num(tap.x, 50) / 100) * sw;
          const cy = sy + (num(tap.y, 50) / 100) * sh;
          const rad = sw * 0.07;
          if (q < 0) {
            ctx.fillStyle = 'rgba(20,20,30,.28)';
            ctx.beginPath(); ctx.arc(cx, cy, rad * (0.7 + (q + 0.15) * 2), 0, TAU); ctx.fill();
          } else {
            ctx.strokeStyle = `rgba(20,20,30,${0.45 * (1 - q)})`;
            ctx.lineWidth = Math.max(1, sw * 0.012);
            ctx.beginPath(); ctx.arc(cx, cy, rad * (0.8 + q * 1.8), 0, TAU); ctx.stroke();
            ctx.fillStyle = `rgba(20,20,30,${0.3 * (1 - q)})`;
            ctx.beginPath(); ctx.arc(cx, cy, rad * 0.7, 0, TAU); ctx.fill();
          }
        }
      }
      ctx.restore();
      // camera island
      ctx.fillStyle = '#05060a';
      rr(ctx, -sw * 0.14, sy + sw * 0.035, sw * 0.28, sw * 0.08, sw * 0.04); ctx.fill();
    },
  };

  // Before and after: two pictures with a divider that slides across. labels = ["Before", "After"].
  TYPES.compare = {
    box(L, F) { const w = clamp(num(L.w, 80), 5, 400) * F.u; return { w, h: clamp(num(L.h, num(L.w, 80) * 0.75), 5, 400) * F.u }; },
    draw(ctx, L, a) {
      const { F, R, box, lt } = a;
      const w = box.w; const h = box.h;
      const r = clamp(num(L.r, 3), 0, 100) * F.u;
      const ids = Array.isArray(L.pics) ? L.pics : [1, 2];
      const A = picOf(R, ids[0]); const B = picOf(R, ids[1]);
      const wp = pair(L.wipe, [0.15, 0.85]);
      const wat = clamp(num(L.wipeAt, 0.6), 0, 30);
      const wdur = clamp(num(L.wipeDur, 1.6), 0.3, 12);
      const p = easeFn('inout')(c01((lt - wat) / wdur));
      const split = lerp(wp[0], wp[1], p);
      const dx = -w / 2 + w * split;
      shadowOn(ctx, L.shadow === false ? null : { blur: 4, dy: 2 }, F, R);
      ctx.fillStyle = '#000'; rr(ctx, -w / 2, -h / 2, w, h, r); ctx.fill();
      shadowOff(ctx);
      ctx.save();
      rr(ctx, -w / 2, -h / 2, w, h, r); ctx.clip();
      const draw = (img) => (img ? drawPic(ctx, img, -w / 2, -h / 2, w, h, 'cover', 1, null) : placeholder(ctx, -w / 2, -h / 2, w, h, R));
      ctx.save(); ctx.beginPath(); ctx.rect(-w / 2, -h / 2, dx + w / 2, h); ctx.clip(); draw(A); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.rect(dx, -h / 2, w / 2 - dx, h); ctx.clip(); draw(B); ctx.restore();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(dx - F.u * 0.2, -h / 2, F.u * 0.4, h);
      ctx.restore();
      // handle
      const hr = F.u * 3.4;
      shadowOn(ctx, { blur: 2, dy: 0.6 }, F, R);
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(dx, 0, hr, 0, TAU); ctx.fill();
      shadowOff(ctx);
      ctx.strokeStyle = '#1b1b22'; ctx.lineWidth = F.u * 0.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const ar = hr * 0.38;
      ctx.beginPath(); ctx.moveTo(dx - ar * 0.5, -ar); ctx.lineTo(dx - ar * 1.5, 0); ctx.lineTo(dx - ar * 0.5, ar); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(dx + ar * 0.5, -ar); ctx.lineTo(dx + ar * 1.5, 0); ctx.lineTo(dx + ar * 0.5, ar); ctx.stroke();
      // labels
      const labels = Array.isArray(L.labels) ? L.labels : [];
      labels.slice(0, 2).forEach((txt, i) => {
        if (!txt) return;
        const lay = layoutText(String(txt), { size: F.u * 3.2, weight: 800, maxW: w * 0.4, lh: 1.2, dir: undefined }, F);
        const px = F.u * 1.6; const py = F.u * 0.9;
        const bw = lay.w + px * 2; const bh = lay.h + py * 2;
        const bx = i === 0 ? -w / 2 + F.u * 2 : w / 2 - F.u * 2 - bw;
        const by = -h / 2 + F.u * 2;
        ctx.fillStyle = 'rgba(15,15,20,.78)';
        rr(ctx, bx, by, bw, bh, bh / 2); ctx.fill();
        ctx.save(); ctx.translate(bx + bw / 2, by + bh / 2);
        paintLines(ctx, lay, '#FFFFFF', '#FFFFFF', 'center', Infinity, null, R);
        ctx.restore();
      });
    },
  };

  TYPES.icon = {
    box(L, F) {
      const size = clamp(num(L.size, 8), 1, 100) * F.u;
      const n = clamp(Math.round(num(L.count, 1)), 1, 12);
      const gap = clamp(num(L.gap, 2), 0, 30) * F.u;
      return { w: n * size + (n - 1) * gap, h: size };
    },
    draw(ctx, L, a) {
      const { F, R, lt } = a;
      const size = clamp(num(L.size, 8), 1, 100) * F.u;
      const n = clamp(Math.round(num(L.count, 1)), 1, 12);
      const gap = clamp(num(L.gap, 2), 0, 30) * F.u;
      const stag = clamp(num(L.stagger, 0.12), 0, 1);
      const hi = Array.isArray(L.hi) ? L.hi : [];
      const color = colorOf(R, L.c, R.pal.fg);
      const color2 = colorOf(R, L.c2, R.pal.accent);
      const bg = L.bg ? colorOf(R, L.bg, R.pal.accent) : null;
      const total = n * size + (n - 1) * gap;
      for (let i = 0; i < n; i++) {
        const p = n > 1 ? easeFn('back')(c01((lt - i * stag) / 0.45)) : 1;
        if (p <= 0.003) continue;
        ctx.save();
        ctx.globalAlpha *= c01(p * 2);
        ctx.translate(-total / 2 + size / 2 + i * (size + gap), 0);
        ctx.scale(p, p);
        const mine = hi.includes(i + 1);
        if (bg) {
          ctx.fillStyle = mine ? color2 : bg;
          ctx.beginPath(); ctx.arc(0, 0, size / 2, 0, TAU); ctx.fill();
          drawIcon(ctx, L.name, size * 0.52, mine ? inkOn(color2) : (L.c ? color : inkOn(bg)), L.style);
        } else {
          drawIcon(ctx, L.name, size, mine ? color2 : color, L.style);
        }
        ctx.restore();
      }
    },
  };

  // Numbered dots for "step 1, 2, 3". active is the current step (1 based).
  TYPES.steps = {
    box(L, F) {
      const n = clamp(Math.round(num(L.n, 3)), 2, 6);
      const size = clamp(num(L.size, 5), 2, 30) * F.u;
      const gap = clamp(num(L.gap, 1.6), 0, 20) * F.u;
      return { w: n * size + (n - 1) * gap, h: size };
    },
    draw(ctx, L, a) {
      const { F, R, box } = a;
      const n = clamp(Math.round(num(L.n, 3)), 2, 6);
      const size = clamp(num(L.size, 5), 2, 30) * F.u;
      const gap = clamp(num(L.gap, 1.6), 0, 20) * F.u;
      const active = clamp(Math.round(num(L.active, 1)), 1, n);
      const rtl = L.dir === 'rtl';
      const accent = colorOf(R, L.c, R.pal.accent);
      const muted = colorOf(R, L.c2, R.pal.muted);
      for (let i = 1; i <= n; i++) {
        const slot = rtl ? n - i : i - 1;
        const cx = -box.w / 2 + size / 2 + slot * (size + gap);
        const on = i === active;
        const done = i < active;
        const rad = (on ? 0.5 : 0.42) * size;
        ctx.beginPath(); ctx.arc(cx, 0, rad, 0, TAU);
        ctx.fillStyle = on || done ? accent : 'rgba(0,0,0,0)';
        if (on || done) { ctx.save(); ctx.globalAlpha *= on ? 1 : 0.6; ctx.fill(); ctx.restore(); }
        else { ctx.strokeStyle = muted; ctx.lineWidth = size * 0.06; ctx.stroke(); }
        ctx.font = fontOf(800, size * (on ? 0.5 : 0.44));
        ctx.direction = 'ltr'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = on || done ? inkOn(accent) : muted;
        ctx.fillText(String(i), cx, size * 0.04);
      }
    },
  };

  TYPES.progress = {
    box(L, F) { return { w: clamp(num(L.w, 60), 4, 300) * F.u, h: clamp(num(L.h, 2.4), 0.4, 30) * F.u }; },
    draw(ctx, L, a) {
      const { F, R, box, lt } = a;
      const w = box.w; const h = box.h;
      const f = pair(L.range, [0, 1]);
      const dur = clamp(num(L.dur, 2), 0.2, 20);
      const p = easeFn(L.ease || 'inout')(c01((lt - clamp(num(L.delay, 0), 0, 20)) / dur));
      const v = lerp(f[0], f[1], p);
      ctx.fillStyle = colorOf(R, L.c2, 'rgba(255,255,255,.18)');
      rr(ctx, -w / 2, -h / 2, w, h, h / 2); ctx.fill();
      if (v > 0.003) {
        ctx.fillStyle = colorOf(R, L.c, R.pal.accent);
        const fw = Math.max(h, w * v);
        rr(ctx, -w / 2, -h / 2, fw, h, h / 2); ctx.fill();
      }
    },
  };

  // A line (or an arrow) from (x, y) to (x2, y2), in percent of the frame. in: "wipe" draws it from start to end.
  TYPES.line = {
    abs: true,
    box() { return { w: 0, h: 0 }; },
    draw(ctx, L, a) {
      const { F, R, st } = a;
      const x1 = (num(L.x, 20) / 100) * F.W; const y1 = (num(L.y, 50) / 100) * F.H;
      const x2 = (num(L.x2, 80) / 100) * F.W; const y2 = (num(L.y2, 50) / 100) * F.H;
      const p = c01(st.wipe);
      const ex = lerp(x1, x2, p); const ey = lerp(y1, y2, p);
      const th = clamp(num(L.w, 0.8), 0.1, 20) * F.u;
      ctx.strokeStyle = colorOf(R, L.c, R.pal.accent);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = th; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.stroke();
      if (L.arrow && p > 0.02) {
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const hl = th * 4;
        ctx.beginPath();
        ctx.moveTo(ex + Math.cos(ang - 2.6) * hl, ey + Math.sin(ang - 2.6) * hl);
        ctx.lineTo(ex, ey);
        ctx.lineTo(ex + Math.cos(ang + 2.6) * hl, ey + Math.sin(ang + 2.6) * hl);
        ctx.stroke();
      }
    },
  };

  // Confetti, sparkles or coins thrown from (x, y). The same every time it is drawn (seeded), and a function of t.
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  TYPES.burst = {
    abs: true,
    box() { return { w: 0, h: 0 }; },
    draw(ctx, L, a) {
      const { F, R, lt } = a;
      const kind = L.kind || 'confetti';
      const n = clamp(Math.round(num(L.n, 36)), 4, 90);
      const ox = (num(L.x, 50) / 100) * F.W; const oy = (num(L.y, 50) / 100) * F.H;
      const colors = (Array.isArray(L.colors) && L.colors.length ? L.colors : ['accent', 'accent2', 'fg', 'muted']).map((c) => colorOf(R, c, R.pal.accent));
      const rand = rng(1234 + n);
      const spread = clamp(num(L.spread, kind === 'sparkle' ? TAU : 2.2), 0.3, TAU);
      for (let i = 0; i < n; i++) {
        const delay = rand() * 0.18;
        const ang = kind === 'sparkle' ? rand() * TAU : -Math.PI / 2 + (rand() - 0.5) * spread;
        const speed = (kind === 'sparkle' ? 10 + rand() * 22 : 28 + rand() * 55) * F.u;
        const life = kind === 'sparkle' ? 0.9 + rand() * 0.5 : 1.8 + rand() * 0.8;
        const col = colors[i % colors.length];
        const spin = (rand() - 0.5) * 14; const size = (0.6 + rand() * 0.9) * F.u * (kind === 'sparkle' ? 1.8 : 1);
        const t = lt - delay;
        if (t < 0 || t > life) continue;
        const g = kind === 'sparkle' ? 0 : 95 * F.u;
        const x = ox + Math.cos(ang) * speed * t;
        const y = oy + Math.sin(ang) * speed * t + 0.5 * g * t * t;
        const q = t / life;
        ctx.save();
        ctx.globalAlpha *= q < 0.65 ? 1 : 1 - (q - 0.65) / 0.35;
        ctx.translate(x, y);
        ctx.fillStyle = kind === 'coins' ? '#FFC93C' : col;
        if (kind === 'sparkle') {
          const s = size * (1 - Math.abs(q - 0.4) * 1.1);
          ctx.rotate(spin * t * 0.3);
          ctx.beginPath(); ctx.moveTo(0, -s); ctx.quadraticCurveTo(0, 0, s, 0); ctx.quadraticCurveTo(0, 0, 0, s); ctx.quadraticCurveTo(0, 0, -s, 0); ctx.quadraticCurveTo(0, 0, 0, -s); ctx.fill();
        } else if (kind === 'coins') {
          ctx.scale(Math.abs(Math.cos(spin * t)), 1);
          ctx.beginPath(); ctx.arc(0, 0, size * 0.9, 0, TAU); ctx.fill();
        } else {
          ctx.rotate(spin * t);
          ctx.fillRect(-size * 0.7, -size * 0.35, size * 1.4, size * 0.7);
        }
        ctx.restore();
      }
    },
  };

  // Several layers that move together. The group's x, y is the point it turns and grows around.
  TYPES.group = {
    box() { return { w: 0, h: 0 }; },
    draw(ctx, L, a) {
      const { F, R, lt, life, pos } = a;
      ctx.translate(-pos.cx, -pos.cy);
      renderLayers(ctx, L.layers || [], lt, life, F, R);
    },
  };

  // ---------- Layer state: when it shows, and how it moves ----------
  function stateOf(L, lt, life) {
    const st = { a: clamp(num(L.op, 1), 0, 1), dx: 0, dy: 0, sc: clamp(num(L.s, 1), 0.05, 8), rot: (num(L.rot, 0) * Math.PI) / 180,
      x: null, y: null, reveal: 1, wipe: 1, lineIn: null };
    const inn = L.in || 'none';
    const inDur = clamp(num(L.inDur, 0.5), 0.05, 4);
    if (inn !== 'none') {
      const raw = c01(lt / inDur);
      const p = easeFn(L.ease, 'out')(raw);
      if (L.by === 'line' && L.type === 'text') st.lineIn = { dur: inDur };
      else switch (inn) {
        case 'fade': st.a *= p; break;
        case 'up': st.a *= c01(p * 1.6); st.dy += (1 - p) * 7; break;
        case 'down': st.a *= c01(p * 1.6); st.dy -= (1 - p) * 7; break;
        case 'left': st.a *= c01(p * 1.6); st.dx -= (1 - p) * 16; break;
        case 'right': st.a *= c01(p * 1.6); st.dx += (1 - p) * 16; break;
        case 'pop': st.a *= c01(raw * 3); st.sc *= 0.3 + 0.7 * EASE.back(raw); break;
        case 'zoom': st.a *= p; st.sc *= 1.4 - 0.4 * p; break;
        case 'type': st.reveal = raw; break;
        case 'wipe': st.wipe = p; break;
        default: break;
      }
    }
    const out = L.out || 'none';
    if (out !== 'none' && isFinite(life)) {
      const outDur = clamp(num(L.outDur, 0.35), 0.05, 4);
      const q = easeFn('in')(c01((lt - (life - outDur)) / outDur));
      switch (out) {
        case 'fade': case 'wipe': st.a *= 1 - q; break;
        case 'up': st.a *= 1 - q; st.dy -= q * 7; break;
        case 'down': st.a *= 1 - q; st.dy += q * 7; break;
        case 'left': st.a *= 1 - q; st.dx -= q * 16; break;
        case 'right': st.a *= 1 - q; st.dx += q * 16; break;
        case 'pop': st.a *= 1 - q; st.sc *= 1 - 0.5 * q; break;
        case 'zoom': st.a *= 1 - q; st.sc *= 1 + 0.3 * q; break;
        default: break;
      }
    }
    switch (L.loop) {
      case 'float': st.dy += Math.sin(lt * 2.2) * 1.1; break;
      case 'pulse': st.sc *= 1 + 0.045 * Math.sin(lt * 5.5); break;
      case 'spin': st.rot += lt * (TAU / 6); break;
      case 'wiggle': st.rot += Math.sin(lt * 9) * 0.05; break;
      case 'blink': st.a *= 0.55 + 0.45 * Math.sin(lt * 7); break;
      default: break;
    }
    // Key frames: x, y (percent), s (grows the layer), rot (degrees) and op (opacity) at times t (seconds after the layer appears).
    if (Array.isArray(L.keys) && L.keys.length) {
      for (const prop of ['x', 'y', 's', 'rot', 'op']) {
        const ks = L.keys.filter((k) => k && typeof k[prop] === 'number' && typeof k.t === 'number').sort((p, q) => p.t - q.t);
        if (!ks.length) continue;
        let v;
        if (lt <= ks[0].t) v = ks[0][prop];
        else if (lt >= ks[ks.length - 1].t) v = ks[ks.length - 1][prop];
        else {
          let i = 0;
          while (i < ks.length - 1 && lt > ks[i + 1].t) i++;
          const k0 = ks[i]; const k1 = ks[i + 1];
          v = lerp(k0[prop], k1[prop], easeFn(k1.e, 'inout')(c01((lt - k0.t) / Math.max(0.001, k1.t - k0.t))));
        }
        if (prop === 'x') st.x = v; else if (prop === 'y') st.y = v;
        else if (prop === 's') st.sc *= v; else if (prop === 'rot') st.rot += (v * Math.PI) / 180; else st.a *= clamp(v, 0, 1);
      }
    }
    return st;
  }

  const ANCHOR = { c: [0, 0], t: [0, 1], b: [0, -1], l: [1, 0], r: [-1, 0], tl: [1, 1], tr: [-1, 1], bl: [1, -1], br: [-1, -1] };

  function renderLayers(ctx, layers, t, sceneLife, F, R) {
    for (const L of layers) {
      if (!L || typeof L !== 'object') continue;
      const T = TYPES[L.type];
      if (!T) continue;
      const at = clamp(num(L.at, 0), 0, 600);
      const until = L.until != null ? num(L.until, sceneLife) : sceneLife;
      if (t < at - 1e-6 || t > until + 1e-6) continue;
      const lt = t - at;
      const life = Math.max(0.05, until - at);
      const st = stateOf(L, lt, life);
      if (st.a <= 0.002 || st.sc <= 0.002) continue;
      const box = T.box(L, F, R);
      const a = { lt, life, F, R, box, st, pos: { cx: 0, cy: 0 } };
      ctx.save();
      try {
        ctx.globalAlpha *= st.a;
        if (T.abs) {
          T.draw(ctx, L, a);
        } else {
          const X = ((st.x != null ? st.x : num(L.x, 50)) / 100) * F.W;
          const Y = ((st.y != null ? st.y : num(L.y, 50)) / 100) * F.H;
          const an = ANCHOR[L.anchor] || ANCHOR.c;
          const cx = X + (an[0] * box.w) / 2;
          const cy = Y + (an[1] * box.h) / 2;
          a.pos = { cx, cy };
          ctx.translate(cx + st.dx * F.u, cy + st.dy * F.u);
          if (st.rot) ctx.rotate(st.rot);
          if (st.sc !== 1) ctx.scale(st.sc, st.sc);
          if (st.wipe < 1 && box.w > 0) {
            const rtl = L.dir === 'rtl' || (L.type === 'text' && L.dir !== 'ltr' && RTL.test(String(L.text || '')));
            const pad = F.u * 6;
            ctx.beginPath();
            if (rtl) ctx.rect(box.w / 2 - box.w * st.wipe, -box.h / 2 - pad, box.w * st.wipe + pad, box.h + pad * 2);
            else ctx.rect(-box.w / 2 - pad, -box.h / 2 - pad, box.w * st.wipe + pad, box.h + pad * 2);
            ctx.clip();
          }
          T.draw(ctx, L, a);
        }
      } finally { ctx.restore(); }
    }
  }

  // ---------- Backgrounds, camera, scenes ----------
  function drawBg(ctx, bg, tl, dur, F, R) {
    const W = F.W; const H = F.H;
    if (typeof bg === 'string' || bg == null) {
      ctx.fillStyle = colorOf(R, bg, R.pal.bg);
      ctx.fillRect(-2, -2, W + 4, H + 4);
      return;
    }
    if (bg.type === 'gradient') {
      const ang = (num(bg.angle, 160) * Math.PI) / 180;
      const dx = Math.sin(ang); const dy = -Math.cos(ang);
      const len = Math.abs(W * dx) + Math.abs(H * dy);
      const g = ctx.createLinearGradient(W / 2 - (dx * len) / 2, H / 2 - (dy * len) / 2, W / 2 + (dx * len) / 2, H / 2 + (dy * len) / 2);
      g.addColorStop(0, colorOf(R, bg.from, R.pal.bg));
      g.addColorStop(1, colorOf(R, bg.to, R.pal.accent));
      ctx.fillStyle = g;
      ctx.fillRect(-2, -2, W + 4, H + 4);
    } else if (bg.type === 'radial') {
      const cx = (num(bg.x, 50) / 100) * W; const cy = (num(bg.y, 40) / 100) * H;
      const r = clamp(num(bg.r, 90), 10, 400) * F.u;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, colorOf(R, bg.c1, R.pal.accent));
      g.addColorStop(1, colorOf(R, bg.c2, R.pal.bg));
      ctx.fillStyle = g;
      ctx.fillRect(-2, -2, W + 4, H + 4);
    } else if (bg.type === 'image') {
      ctx.fillStyle = R.pal.bg; ctx.fillRect(-2, -2, W + 4, H + 4);
      const img = picOf(R, bg.pic);
      const z = pair(bg.zoom, [1, 1.12]);
      if (img) drawPic(ctx, img, 0, 0, W, H, 'cover', lerp(z[0], z[1], c01(tl / Math.max(0.1, dur))), pair(bg.focus, null));
      const veil = clamp(num(bg.veil, 0.45), 0, 1);
      if (veil > 0) { ctx.save(); ctx.globalAlpha *= veil; ctx.fillStyle = colorOf(R, bg.vc, '#000000'); ctx.fillRect(-2, -2, W + 4, H + 4); ctx.restore(); }
    } else {
      ctx.fillStyle = R.pal.bg;
      ctx.fillRect(-2, -2, W + 4, H + 4);
    }
  }

  function drawScene(ctx, sc, tl, F, R) {
    ctx.save();
    try {
      const cam = sc.cam;
      if (cam) {
        const z = pair(cam.zoom, [1, 1]); const pan = pair(cam.pan, [0, 0]);
        const p = c01(tl / Math.max(0.1, sc.dur));
        const zoom = Math.max(1, lerp(z[0], z[1], p));
        ctx.translate(F.W / 2 + pan[0] * p * F.u, F.H / 2 + pan[1] * p * F.u);
        ctx.scale(zoom, zoom);
        ctx.translate(-F.W / 2, -F.H / 2);
      }
      drawBg(ctx, sc.bg, tl, sc.dur, F, R);
      renderLayers(ctx, sc.layers || [], tl, sc.dur, F, R);
    } finally { ctx.restore(); }
  }

  // How a scene comes in over the one before it. Both are drawn while it lasts: the old scene frozen on its last picture.
  function drawTransition(ctx, kind, p, prev, sc, tl, F, R) {
    const e = EASE.inout(p);
    const W = F.W; const H = F.H;
    const old = () => drawScene(ctx, prev, Math.max(0, prev.dur - 0.001), F, R);
    switch (kind) {
      case 'slide-left': case 'slide-right': {
        const dir = kind === 'slide-left' ? -1 : 1;           // slide-left: the new scene comes in from the right
        ctx.save(); ctx.translate(dir * e * W, 0); old(); ctx.restore();
        ctx.save(); ctx.translate(-dir * (1 - e) * W, 0); drawScene(ctx, sc, tl, F, R); ctx.restore();
        break;
      }
      case 'slide-up': case 'slide-down': {
        const dir = kind === 'slide-up' ? -1 : 1;
        ctx.save(); ctx.translate(0, dir * e * H); old(); ctx.restore();
        ctx.save(); ctx.translate(0, -dir * (1 - e) * H); drawScene(ctx, sc, tl, F, R); ctx.restore();
        break;
      }
      case 'zoom': {
        old();
        ctx.save(); ctx.globalAlpha *= e;
        ctx.translate(W / 2, H / 2); ctx.scale(1.35 - 0.35 * e, 1.35 - 0.35 * e); ctx.translate(-W / 2, -H / 2);
        drawScene(ctx, sc, tl, F, R); ctx.restore();
        break;
      }
      case 'wipe': {
        old();
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W * e, H); ctx.clip();
        drawScene(ctx, sc, tl, F, R); ctx.restore();
        break;
      }
      default: {                                              // fade
        old();
        ctx.save(); ctx.globalAlpha *= e; drawScene(ctx, sc, tl, F, R); ctx.restore();
      }
    }
  }

  // script: the cleaned video script. opts: { ratio: '9:16' | '4:5' | '1:1' | '16:9', images: [Image...] (pic 1, pic 2, ...) }
  // Returns { W, H, seconds, poster, draw(ctx, t, k) } like the old templates did: W x H is the design size, k how many
  // pixels wide the canvas is per design unit, poster is a good moment for a still picture.
  function compile(script, opts) {
    const o = opts || {};
    const geom = GEOM[o.ratio || '9:16'];
    if (!geom) throw new Error('Unknown shape');
    if (!script || !Array.isArray(script.scenes) || !script.scenes.length) throw new Error('The video has no scenes.');
    const F = { W: geom.W, H: geom.H, u: Math.min(geom.W, geom.H) / 100 };
    const pal = palette(script.palette);
    const scenes = [];
    let start = 0;
    script.scenes.forEach((s, i) => {
      const dur = clamp(num(s.dur, 2), 0.3, 30);
      scenes.push({ ...s, dur, start, trIn: i === 0 ? 'cut' : (s.in || 'fade'), tr: Math.min(clamp(num(s.tr, 0.45), 0.05, 1.5), dur * 0.5) });
      start += dur;
    });
    const seconds = start;
    const first = scenes[0];
    const poster = clamp(num(script.poster, first.dur - 0.15), 0.2, Math.max(0.2, seconds - 0.2));
    return {
      W: F.W, H: F.H, seconds, poster,
      draw(ctx, t, k) {
        const R = { pal, images: o.images || [], k };
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.globalAlpha = 1;
        shadowOff(ctx);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.textBaseline = 'alphabetic';
        let i = scenes.length - 1;
        while (i > 0 && t < scenes[i].start) i--;
        const sc = scenes[i];
        const tl = clamp(t - sc.start, 0, sc.dur);
        if (i > 0 && sc.trIn !== 'cut' && tl < sc.tr) drawTransition(ctx, sc.trIn, tl / sc.tr, scenes[i - 1], sc, tl, F, R);
        else drawScene(ctx, sc, tl, F, R);
      },
    };
  }

  window.LamsaMovie = { GEOM, ICONS: Object.keys(ICONS), compile, loadFonts };
})();
