// Animate on the phone: draws one frame of a video template onto a canvas.
// The same code is the live preview and the picture source for the MP4 (animate-encode.js), so what the customer
// sees is what they get. It follows the HTML templates in src/animate.js (positions, sizes, colours, timing, easing);
// fonts, palettes and font sizes come from /api/animate/options, so there is one list of each.
//
// Everything is drawn from numbers and text with fillText: customer words are never placed in a page as markup.
(function () {
  'use strict';

  const W = 1080;
  const H = 1920;
  const LH = 1.28;                                   // line height of the text lines
  const FAMILY = 'LamsaCairo, Cairo, sans-serif';
  const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
  const dirOf = (s) => (RTL.test(s) ? 'rtl' : 'ltr');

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
    })).then(() => Promise.all([document.fonts.load('700 40px LamsaCairo', 'Aa\u0627'), document.fonts.load('800 40px LamsaCairo', 'Aa\u0627')]))
      .then(() => true, () => false);       // a missing font only changes the look: the video is still made
    return fontsReady;
  }

  // ---------- Motion: the same curves as the HTML templates (GSAP) ----------
  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const EASE = {
    none: (p) => p,
    out2: (p) => 1 - (1 - p) * (1 - p),                                     // power1.out, GSAP's default
    in2: (p) => p * p,                                                       // power1.in
    out4: (p) => 1 - Math.pow(1 - p, 4),                                     // power3.out
    inOut4: (p) => (p < 0.5 ? 8 * Math.pow(p, 4) : 1 - 8 * Math.pow(1 - p, 4)),   // power3.inOut
    back: (p) => { const s = 1.8; p -= 1; return p * p * ((s + 1) * p + s) + 1; },   // back.out(1.8)
  };
  // Where an animation that starts at `at` and lasts `dur` is at time t: 0 before it, 1 after it.
  const prog = (t, at, dur, ease) => ease(clamp01((t - at) / dur));
  const rise = (t, at, dist) => { const p = prog(t, at, 0.8, EASE.out4); return { a: p, dy: dist * (1 - p) }; };

  // ---------- Text ----------
  let measureCtx = null;
  const mctx = () => measureCtx || (measureCtx = document.createElement('canvas').getContext('2d'));
  const fit = (text, steps) => {
    const n = [...text].length;
    for (const [limit, size] of steps) if (n <= limit) return size;
    return steps[steps.length - 1][1];
  };

  function setFont(ctx, o) {
    ctx.font = `${o.weight} ${o.size}px ${FAMILY}`;
    ctx.direction = o.dir;
    if ('letterSpacing' in ctx) ctx.letterSpacing = o.letter && o.dir === 'ltr' ? `${o.letter}px` : '0px';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
  }

  // Cuts a text into lines: at spaces, and (anywhere: true) inside a word that is wider than a whole line.
  function wrap(ctx, str, maxW, anywhere) {
    const lines = [];
    let cur = '';
    const width = (s) => ctx.measureText(s).width;
    for (const word of str.split(' ')) {
      const test = cur ? `${cur} ${word}` : word;
      if (width(test) <= maxW) { cur = test; continue; }
      if (cur) { lines.push(cur); cur = ''; }
      if (width(word) <= maxW || !anywhere) { cur = word; continue; }
      for (const ch of [...word]) {
        if (!cur || width(cur + ch) <= maxW) cur += ch;
        else { lines.push(cur); cur = ch; }
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  // A piece of text with its size worked out: lines, height, and where the baseline sits in each line box.
  function block(str, o) {
    const ctx = mctx();
    const opts = { weight: 700, lh: LH, width: 920, anywhere: true, dir: dirOf(str), ...o };
    setFont(ctx, opts);
    const lines = wrap(ctx, str, opts.width, opts.anywhere);
    const m = ctx.measureText('Hg');
    const asc = m.fontBoundingBoxAscent != null ? m.fontBoundingBoxAscent : opts.size;
    const desc = m.fontBoundingBoxDescent != null ? m.fontBoundingBoxDescent : opts.size * 0.5;
    const lineH = opts.size * opts.lh;
    return {
      o: opts, lines, lineH, h: lines.length * lineH,
      base: (lineH - (asc + desc)) / 2 + asc,          // the browser centres the glyphs' box in the line box
      widest: Math.max(0, ...lines.map((l) => ctx.measureText(l).width)),
    };
  }

  function paint(ctx, b, cx, top, color, k, shadow) {
    setFont(ctx, b.o);
    ctx.fillStyle = color;
    if (shadow) { ctx.shadowColor = shadow.c; ctx.shadowBlur = shadow.blur * k; ctx.shadowOffsetY = shadow.dy * k; }
    for (let i = 0; i < b.lines.length; i++) ctx.fillText(b.lines[i], cx, top + i * b.lineH + b.base);
    if (shadow) { ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
  }

  // Text that fades and moves: a = opacity, dy = shift, sc = scale around the middle of its box.
  function paintAnim(ctx, b, top, color, k, shadow, st) {
    if (!b || st.a <= 0.003) return;
    ctx.save();
    ctx.globalAlpha = st.a;
    if (st.sc != null && st.sc !== 1) {
      const cy = top + b.h / 2;
      ctx.translate(W / 2, cy + (st.dy || 0)); ctx.scale(st.sc, st.sc); ctx.translate(-W / 2, -cy);
      paint(ctx, b, W / 2, top, color, k, shadow);
    } else {
      paint(ctx, b, W / 2, top + (st.dy || 0), color, k, shadow);
    }
    ctx.restore();
  }

  const SH_LINE = { c: 'rgba(0,0,0,.55)', blur: 20, dy: 2 };       // words on a picture
  const SH_HEAD = { c: 'rgba(0,0,0,.35)', blur: 30, dy: 4 };       // the headline

  // ---------- Layout: a column like the page's flex container ----------
  // items: { h, mt, mb, auto, center }. auto = "margin-top: auto", center = "margin: auto 0": they take the free space,
  // so the item sits in the middle of what is left. justify: 'start' | 'between' (used when nothing has auto margins).
  function column(items, top, height, justify) {
    let used = 0;
    let slots = 0;
    for (const i of items) {
      used += i.h + (i.mt || 0) + (i.mb || 0);
      slots += i.center ? 2 : i.auto ? 1 : 0;
    }
    const free = height - used;
    const slot = slots && free > 0 ? free / slots : 0;
    const between = !slots && justify === 'between' && items.length > 1 && free > 0 ? free / (items.length - 1) : 0;
    let y = top;
    const out = {};
    for (const i of items) {
      y += i.mt || 0;
      if (i.auto || i.center) y += slot;
      out[i.key] = y;
      y += i.h + (i.mb || 0) + (i.center ? slot : 0) + between;
    }
    return out;
  }
  const STACK = { top: 130, height: 1920 - 130 - 150 };

  // ---------- Pictures ----------
  const dims = (img) => [img.naturalWidth || img.width, img.naturalHeight || img.height];
  // The picture fills the frame (cropped, like object-fit: cover) and zooms around (ox, oy).
  function drawPhoto(ctx, img, sc, ox, oy) {
    const [iw, ih] = dims(img);
    if (!iw || !ih) return;
    const s = Math.max(W / iw, H / ih);
    const dw = iw * s;
    const dh = ih * s;
    ctx.save();
    ctx.translate(ox * W, oy * H); ctx.scale(sc, sc); ctx.translate(-ox * W, -oy * H);
    ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    ctx.restore();
  }
  // A dark veil on the picture, tinted with the palette, so white words can be read on any picture.
  function veil(ctx, rgb) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `rgba(${rgb},.84)`);
    g.addColorStop(0.22, `rgba(${rgb},.62)`);
    g.addColorStop(0.46, `rgba(${rgb},.14)`);
    g.addColorStop(0.62, `rgba(${rgb},.1)`);
    g.addColorStop(1, `rgba(${rgb},.9)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  function pill(ctx, x, y, w, h) {
    const r = Math.min(h / 2, w / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function wash(ctx, color, alpha) {
    if (alpha <= 0.003) return;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }
  const endFade = (ctx, t, D, color) => wash(ctx, color, prog(t, D - 0.5, 0.5, EASE.in2));

  function start(ctx, k, pal) {
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.globalAlpha = 1;
    ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);
  }

  // The round badge ("-20%") that pops in with a little turn.
  function badgeParts(f) {
    if (!f.badge) return null;
    const main = block(f.badge, { size: 120, weight: 800, lh: 1, width: 360, dir: 'ltr', anywhere: false });
    const label = f.badge_label ? block(f.badge_label, { size: 46, weight: 700, lh: 1.2, width: 360, anywhere: false }) : null;
    return { main, label };
  }
  function drawBadge(ctx, parts, pal, cy, t, at, k) {
    const p = prog(t, at, 0.7, EASE.back);
    if (p <= 0.003) return;
    const rot = (-10 * (1 - p) * Math.PI) / 180;
    ctx.save();
    ctx.translate(W / 2, cy); ctx.rotate(rot); ctx.scale(p, p);
    ctx.shadowColor = 'rgba(0,0,0,.35)';
    ctx.shadowBlur = 80 * k * p;
    ctx.shadowOffsetX = -30 * p * k * Math.sin(rot);
    ctx.shadowOffsetY = 30 * p * k * Math.cos(rot);
    ctx.fillStyle = pal.accent;
    ctx.beginPath(); ctx.arc(0, 0, 180, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
    const total = parts.main.h + (parts.label ? 6 + parts.label.h : 0);
    let y = -total / 2;
    paint(ctx, parts.main, 0, y, pal.accentInk, k, null);
    if (parts.label) paint(ctx, parts.label, 0, y + parts.main.h + 6, pal.accentInk, k, null);
    ctx.restore();
  }

  // ---------- The templates ----------
  const BUILD = {
    // One picture with a slow zoom, headline, badge.
    offer(S) {
      const { f, pal, sizes, images } = S;
      const D = 10;
      const head = block(f.headline, { size: fit(f.headline, sizes.offer.head), weight: 800 });
      const sub = f.subline ? block(f.subline, { size: fit(f.subline, sizes.offer.sub) }) : null;
      const brand = f.brand ? block(f.brand, { size: 46, letter: 0.92 }) : null;
      const phone = f.phone ? block(f.phone, { size: 64, weight: 800, dir: 'ltr' }) : null;
      const badge = badgeParts(f);
      const items = [];
      if (brand) items.push({ key: 'brand', h: brand.h });
      items.push({ key: 'mid', h: head.h + (sub ? 36 + sub.h : 0), mt: 80 });
      items.push({ key: 'low', h: badge ? 360 : 0, mb: 70, auto: true });
      if (phone) items.push({ key: 'phone', h: phone.h });
      const at = column(items, STACK.top, STACK.height, 'start');
      return {
        seconds: D,
        poster: 3.5,
        draw(ctx, t, k) {
          start(ctx, k, pal);
          drawPhoto(ctx, images[0], 1 + 0.16 * clamp01(t / D), 0.5, 0.5);
          veil(ctx, pal.scrim);
          if (brand) paintAnim(ctx, brand, at.brand, '#FFFFFF', k, SH_LINE, rise(t, 0.2, -24));
          paintAnim(ctx, head, at.mid, '#FFFFFF', k, SH_HEAD, rise(t, 0.7, 60));
          if (sub) paintAnim(ctx, sub, at.mid + head.h + 36, '#FFD166', k, SH_LINE, rise(t, 1.6, 40));
          if (badge) drawBadge(ctx, badge, pal, at.low + 180, t, 3.0, k);
          if (phone) paintAnim(ctx, phone, at.phone, '#FFFFFF', k, SH_LINE, rise(t, 4.2, 40));
          endFade(ctx, t, D, pal.bg);
        },
      };
    },

    // 2-4 pictures in turn (3 seconds each), then a card with the price.
    showcase(S) {
      const { f, pal, sizes, images } = S;
      const n = images.length;
      const D = 3 * n + 3;
      const end = 3 * n;
      const head = block(f.headline, { size: fit(f.headline, sizes.showcase.head), weight: 800 });
      const sub = f.subline ? block(f.subline, { size: fit(f.subline, sizes.showcase.sub) }) : null;
      const endHead = block(f.headline, { size: fit(f.headline, sizes.showcase.endHead), weight: 800 });
      const brand = f.brand ? block(f.brand, { size: 46, letter: 0.92 }) : null;
      const phone = f.phone ? block(f.phone, { size: 64, weight: 800, dir: 'ltr' }) : null;
      let tag = null;
      if (f.price) {
        const one = block(f.price, { size: 112, weight: 800, lh: 1.2, width: 100000, dir: 'ltr', anywhere: false });
        const text = one.widest + 140 <= 920 ? one : block(f.price, { size: 112, weight: 800, lh: 1.2, width: 780, dir: 'ltr', anywhere: false });
        tag = { text, w: one.widest + 140 <= 920 ? one.widest + 140 : 920, h: text.h + 52 };
      }
      const top = column([{ key: 'head', h: head.h }, ...(sub ? [{ key: 'sub', h: sub.h, mt: 36 }] : [])], 150, 1920 - 150 - 150, 'start');
      const midH = endHead.h + (tag ? 36 + tag.h : 0);
      const items = [];
      if (brand) items.push({ key: 'brand', h: brand.h });
      items.push({ key: 'mid', h: midH, center: true });
      if (phone) items.push({ key: 'phone', h: phone.h });
      const card = column(items, STACK.top, STACK.height, 'between');
      return {
        seconds: D,
        poster: 2.4,
        draw(ctx, t, k) {
          start(ctx, k, pal);
          for (let i = 0; i < n; i++) {
            const a0 = 3 * i;
            const last = i === n - 1;
            let o = prog(t, a0 === 0 ? 0 : a0 - 0.25, 0.5, EASE.none);
            if (!last && t > a0 + 3) o = 1 - prog(t, a0 + 3, 0.01, EASE.out2);
            if (o <= 0.003) continue;
            const odd = i % 2 === 1;
            const z = prog(t, a0, 3.6, EASE.none);
            const sc = odd ? 1.18 - 0.18 * z : 1 + 0.18 * z;
            ctx.globalAlpha = o;
            drawPhoto(ctx, images[i], sc, odd ? 0.6 : 0.4, odd ? 0.4 : 0.6);
            ctx.globalAlpha = 1;
          }
          veil(ctx, pal.scrim);
          // The headline over the pictures goes away shortly before the price card.
          const gone = 1 - prog(t, end - 0.5, 0.4, EASE.out2);
          const h = rise(t, 0.4, 50);
          paintAnim(ctx, head, top.head, '#FFFFFF', k, SH_HEAD, { a: h.a * gone, dy: h.dy });
          if (sub) { const s = rise(t, 1.1, 40); paintAnim(ctx, sub, top.sub, '#FFD166', k, SH_LINE, { a: s.a * gone, dy: s.dy }); }
          wash(ctx, pal.bg, prog(t, end - 0.3, 0.5, EASE.none));
          if (brand) paintAnim(ctx, brand, card.brand, pal.hi, k, null, rise(t, end + 0.1, -24));
          paintAnim(ctx, endHead, card.mid, pal.fg, k, null, rise(t, end + 0.2, 50));
          if (tag) {
            const p = prog(t, end + 0.8, 0.7, EASE.back);
            if (p > 0.003) {
              const cx = W / 2;
              const cy = card.mid + endHead.h + 36 + tag.h / 2;
              ctx.save();
              ctx.translate(cx, cy); ctx.scale(p, p);
              ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 80 * k * p; ctx.shadowOffsetY = 30 * k * p;
              ctx.fillStyle = pal.accent;
              pill(ctx, -tag.w / 2, -tag.h / 2, tag.w, tag.h); ctx.fill();
              ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
              paint(ctx, tag.text, 0, -tag.h / 2 + 26, pal.accentInk, k, null);
              ctx.restore();
            }
          }
          if (phone) paintAnim(ctx, phone, card.phone, pal.fg, k, null, rise(t, end + 1.3, 40));
          endFade(ctx, t, D, pal.bg);
        },
      };
    },

    // Words on a colour.
    title(S) {
      const { f, pal, sizes } = S;
      const D = 8;
      const head = block(f.headline, { size: fit(f.headline, sizes.title.head), weight: 800 });
      const sub = f.subline ? block(f.subline, { size: fit(f.subline, sizes.title.sub) }) : null;
      const brand = f.brand ? block(f.brand, { size: 46, letter: 0.92 }) : null;
      const phone = f.phone ? block(f.phone, { size: 64, weight: 800, dir: 'ltr' }) : null;
      const items = [];
      if (brand) items.push({ key: 'brand', h: brand.h });
      items.push({ key: 'mid', h: head.h + (sub ? 44 + sub.h : 0), center: true });
      if (phone) items.push({ key: 'phone', h: phone.h });
      const at = column(items, STACK.top, STACK.height, 'between');
      return {
        seconds: D,
        poster: 3.4,
        draw(ctx, t, k) {
          start(ctx, k, pal);
          // The coloured bar grows, then moves up to sit above the words.
          const grow = prog(t, 0.2, 0.8, EASE.out4);
          const up = -330 * prog(t, 1.0, 0.8, EASE.inOut4);
          if (grow > 0.003) {
            ctx.save();
            ctx.translate(W / 2, H / 2 + up); ctx.scale(grow, 1);
            ctx.fillStyle = pal.hi;
            pill(ctx, -130, -7, 260, 14); ctx.fill();
            ctx.restore();
          }
          if (brand) paintAnim(ctx, brand, at.brand, pal.hi, k, null, rise(t, 0.4, -24));
          const p = prog(t, 1.1, 0.9, EASE.out4);
          paintAnim(ctx, head, at.mid, pal.fg, k, null, { a: p, dy: 70 * (1 - p), sc: 0.94 + 0.06 * p });
          if (sub) paintAnim(ctx, sub, at.mid + head.h + 44, pal.hi, k, null, rise(t, 2.0, 40));
          if (phone) paintAnim(ctx, phone, at.phone, pal.fg, k, null, rise(t, 3.0, 40));
          endFade(ctx, t, D, pal.bg);
        },
      };
    },
  };

  // A stand-in picture for the preview before the customer adds one.
  let placeholder = null;
  function stand() {
    if (placeholder) return placeholder;
    const c = document.createElement('canvas');
    c.width = 90; c.height = 160;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 90, 160);
    gr.addColorStop(0, '#6b7280'); gr.addColorStop(1, '#1f2937');
    g.fillStyle = gr; g.fillRect(0, 0, 90, 160);
    return (placeholder = c);
  }

  // spec: { template, palette: {bg, fg, hi, accent, accentInk, scrim}, fields, images: [Image...], sizes }
  // Returns { seconds, poster, draw(ctx, t, k) }: k is how many pixels wide the canvas is, over 1080; poster is the moment
  // (in seconds) that makes a good still picture of the video.
  function build(spec) {
    const make = BUILD[spec.template];
    if (!make) throw new Error('Unknown template');
    const images = (spec.images || []).slice();
    const wanted = spec.template === 'showcase' ? Math.max(images.length, 2) : spec.template === 'offer' ? 1 : 0;
    while (images.length < wanted) images.push(stand());
    return make({ f: spec.fields, pal: spec.palette, sizes: spec.sizes, images });
  }

  window.LamsaAnimateCanvas = { W, H, build, loadFonts };
})();
