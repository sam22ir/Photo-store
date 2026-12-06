// Animate on the phone: draws one frame of a video template onto a canvas.
// The same code is the live preview and the picture source for the MP4 (animate-encode.js), so what the customer
// sees is what they get. It follows the HTML templates in src/animate.js (positions, sizes, colours, timing, easing);
// fonts, palettes and font sizes come from /api/animate/options, so there is one list of each.
//
// Everything is drawn from numbers and text with fillText: customer words are never placed in a page as markup.
//
// Shapes: the video can be 9:16, 4:5, 1:1 or 16:9. Each is drawn on a "design" canvas (G.W x G.H, 1080 wide or 1920 wide)
// and scaled to whatever pixel size is wanted (the k that draw() gets is pixels per design unit). Text that does not fit
// the shape is made a little smaller until it does.
(function () {
  'use strict';

  // top/bottom: space kept free above and below the words; textW: how wide a line of words may be.
  const GEOM = {
    '9:16': { W: 1080, H: 1920, top: 130, bottom: 150, textW: 920 },
    '4:5': { W: 1080, H: 1350, top: 90, bottom: 100, textW: 920 },
    '1:1': { W: 1080, H: 1080, top: 70, bottom: 80, textW: 920 },
    '16:9': { W: 1920, H: 1080, top: 70, bottom: 80, textW: 1500 },
  };
  let G = GEOM['9:16'];                              // the shape of the scene being drawn (set again at every draw)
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
    const opts = { weight: 700, lh: LH, width: G.textW, anywhere: true, dir: dirOf(str), ...o };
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
      ctx.translate(G.W / 2, cy + (st.dy || 0)); ctx.scale(st.sc, st.sc); ctx.translate(-G.W / 2, -cy);
      paint(ctx, b, G.W / 2, top, color, k, shadow);
    } else {
      paint(ctx, b, G.W / 2, top + (st.dy || 0), color, k, shadow);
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
  const usedOf = (items) => items.reduce((sum, i) => sum + i.h + (i.mt || 0) + (i.mb || 0), 0);
  // Builds the layout with full-size text first, then a little smaller each time (down to half) until it fits the frame.
  function fitScale(make) {
    let L;
    for (let i = 0; i <= 10; i++) { L = make(1 - i * 0.05); if (L.ok) break; }
    return L;
  }

  // ---------- Pictures ----------
  const dims = (img) => [img.naturalWidth || img.width, img.naturalHeight || img.height];
  // The picture fills the frame (cropped, like object-fit: cover) and zooms around (ox, oy).
  function drawPhoto(ctx, img, sc, ox, oy) {
    const [iw, ih] = dims(img);
    if (!iw || !ih) return;
    const s = Math.max(G.W / iw, G.H / ih);
    const dw = iw * s;
    const dh = ih * s;
    ctx.save();
    ctx.translate(ox * G.W, oy * G.H); ctx.scale(sc, sc); ctx.translate(-ox * G.W, -oy * G.H);
    ctx.drawImage(img, (G.W - dw) / 2, (G.H - dh) / 2, dw, dh);
    ctx.restore();
  }
  // A dark veil on the picture, tinted with the palette, so white words can be read on any picture.
  function veil(ctx, rgb) {
    const g = ctx.createLinearGradient(0, 0, 0, G.H);
    g.addColorStop(0, `rgba(${rgb},.84)`);
    g.addColorStop(0.22, `rgba(${rgb},.62)`);
    g.addColorStop(0.46, `rgba(${rgb},.14)`);
    g.addColorStop(0.62, `rgba(${rgb},.1)`);
    g.addColorStop(1, `rgba(${rgb},.9)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, G.W, G.H);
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
    ctx.fillRect(0, 0, G.W, G.H);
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
    ctx.fillRect(0, 0, G.W, G.H);
  }

  // The round badge ("-20%") that pops in with a little turn.
  function badgeParts(f, s) {
    if (!f.badge) return null;
    const main = block(f.badge, { size: Math.round(120 * s), weight: 800, lh: 1, width: 360 * s, dir: 'ltr', anywhere: false });
    const label = f.badge_label ? block(f.badge_label, { size: Math.round(46 * s), weight: 700, lh: 1.2, width: 360 * s, anywhere: false }) : null;
    return { main, label, r: 180 * s, h: 360 * s, gap: 6 * s };
  }
  function drawBadge(ctx, parts, pal, cy, t, at, k) {
    const p = prog(t, at, 0.7, EASE.back);
    if (p <= 0.003) return;
    const rot = (-10 * (1 - p) * Math.PI) / 180;
    ctx.save();
    ctx.translate(G.W / 2, cy); ctx.rotate(rot); ctx.scale(p, p);
    ctx.shadowColor = 'rgba(0,0,0,.35)';
    ctx.shadowBlur = 80 * k * p;
    ctx.shadowOffsetX = -30 * p * k * Math.sin(rot);
    ctx.shadowOffsetY = 30 * p * k * Math.cos(rot);
    ctx.fillStyle = pal.accent;
    ctx.beginPath(); ctx.arc(0, 0, parts.r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
    const total = parts.main.h + (parts.label ? parts.gap + parts.label.h : 0);
    let y = -total / 2;
    paint(ctx, parts.main, 0, y, pal.accentInk, k, null);
    if (parts.label) paint(ctx, parts.label, 0, y + parts.main.h + parts.gap, pal.accentInk, k, null);
    ctx.restore();
  }

  // ---------- The templates ----------
  // Each one takes S = { f: words, pal, sizes, images, seconds } and returns { seconds, poster, draw }.
  const BUILD = {
    // One picture with a slow zoom, headline, badge.
    offer(S) {
      const { f, pal, sizes, images } = S;
      const D = S.seconds || 10;
      const height = G.H - G.top - G.bottom;
      const L = fitScale((s) => {
        const head = block(f.headline, { size: Math.round(fit(f.headline, sizes.offer.head) * s), weight: 800 });
        const sub = f.subline ? block(f.subline, { size: Math.round(fit(f.subline, sizes.offer.sub) * s) }) : null;
        const brand = f.brand ? block(f.brand, { size: Math.round(46 * s), letter: 0.92 }) : null;
        const phone = f.phone ? block(f.phone, { size: Math.round(64 * s), weight: 800, dir: 'ltr' }) : null;
        const badge = badgeParts(f, s);
        const gap = Math.round(36 * s);
        const items = [];
        if (brand) items.push({ key: 'brand', h: brand.h });
        items.push({ key: 'mid', h: head.h + (sub ? gap + sub.h : 0), mt: Math.round(80 * s) });
        items.push({ key: 'low', h: badge ? badge.h : 0, mb: Math.round(70 * s), auto: true });
        if (phone) items.push({ key: 'phone', h: phone.h });
        return { head, sub, brand, phone, badge, gap, items, ok: usedOf(items) <= height };
      });
      const { head, sub, brand, phone, badge, gap } = L;
      const at = column(L.items, G.top, height, 'start');
      const g = G;
      return {
        seconds: D,
        poster: Math.min(3.5, D * 0.6),
        draw(ctx, t, k) {
          G = g;
          start(ctx, k, pal);
          drawPhoto(ctx, images[0], 1 + 0.16 * clamp01(t / D), 0.5, 0.5);
          veil(ctx, pal.scrim);
          if (brand) paintAnim(ctx, brand, at.brand, '#FFFFFF', k, SH_LINE, rise(t, 0.2, -24));
          paintAnim(ctx, head, at.mid, '#FFFFFF', k, SH_HEAD, rise(t, 0.7, 60));
          if (sub) paintAnim(ctx, sub, at.mid + head.h + gap, '#FFD166', k, SH_LINE, rise(t, 1.6, 40));
          if (badge) drawBadge(ctx, badge, pal, at.low + badge.r, t, 3.0, k);
          if (phone) paintAnim(ctx, phone, at.phone, '#FFFFFF', k, SH_LINE, rise(t, 4.2, 40));
          endFade(ctx, t, D, pal.bg);
        },
      };
    },

    // 2-4 pictures in turn, then a card with the price. The card takes the last 2.4 to 3 seconds, the pictures share the rest.
    showcase(S) {
      const { f, pal, sizes, images } = S;
      const n = images.length;
      const D = S.seconds || 3 * n + 3;
      // The card takes the last 3 seconds of the design's own length; in a length the customer chose, a quarter of it (2.4 to 3 s).
      const cardLen = S.seconds ? Math.max(2.4, Math.min(3, D * 0.25)) : 3;
      const end = D - cardLen;                 // when the price card starts
      const slide = end / n;                   // how long each picture stays
      const height = G.H - G.top - G.bottom;
      const topY = G.top + 20;
      const L = fitScale((s) => {
        const head = block(f.headline, { size: Math.round(fit(f.headline, sizes.showcase.head) * s), weight: 800 });
        const sub = f.subline ? block(f.subline, { size: Math.round(fit(f.subline, sizes.showcase.sub) * s) }) : null;
        const endHead = block(f.headline, { size: Math.round(fit(f.headline, sizes.showcase.endHead) * s), weight: 800 });
        const brand = f.brand ? block(f.brand, { size: Math.round(46 * s), letter: 0.92 }) : null;
        const phone = f.phone ? block(f.phone, { size: Math.round(64 * s), weight: 800, dir: 'ltr' }) : null;
        let tag = null;
        if (f.price) {
          const size = Math.round(112 * s);
          const pad = 140 * s;
          const one = block(f.price, { size, weight: 800, lh: 1.2, width: 100000, dir: 'ltr', anywhere: false });
          const fits = one.widest + pad <= G.textW;
          const text = fits ? one : block(f.price, { size, weight: 800, lh: 1.2, width: G.textW - 140, dir: 'ltr', anywhere: false });
          tag = { text, w: fits ? one.widest + pad : G.textW, h: text.h + 52 * s, pad: 26 * s };
        }
        const gap = Math.round(36 * s);
        const topItems = [{ key: 'head', h: head.h }, ...(sub ? [{ key: 'sub', h: sub.h, mt: gap }] : [])];
        const cardItems = [];
        if (brand) cardItems.push({ key: 'brand', h: brand.h });
        cardItems.push({ key: 'mid', h: endHead.h + (tag ? gap + tag.h : 0), center: true });
        if (phone) cardItems.push({ key: 'phone', h: phone.h });
        return { head, sub, endHead, brand, phone, tag, gap, topItems, cardItems,
          ok: usedOf(topItems) <= G.H - topY - G.bottom && usedOf(cardItems) <= height };
      });
      const { head, sub, endHead, brand, phone, tag, gap } = L;
      const top = column(L.topItems, topY, G.H - topY - G.bottom, 'start');
      const card = column(L.cardItems, G.top, height, 'between');
      const g = G;
      return {
        seconds: D,
        poster: Math.min(2.4, D * 0.3),
        draw(ctx, t, k) {
          G = g;
          start(ctx, k, pal);
          for (let i = 0; i < n; i++) {
            const a0 = slide * i;
            const last = i === n - 1;
            let o = prog(t, a0 === 0 ? 0 : a0 - 0.25, 0.5, EASE.none);
            if (!last && t > a0 + slide) o = 1 - prog(t, a0 + slide, 0.01, EASE.out2);
            if (o <= 0.003) continue;
            const odd = i % 2 === 1;
            const z = prog(t, a0, slide + 0.6, EASE.none);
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
          if (sub) { const s2 = rise(t, 1.1, 40); paintAnim(ctx, sub, top.sub, '#FFD166', k, SH_LINE, { a: s2.a * gone, dy: s2.dy }); }
          wash(ctx, pal.bg, prog(t, end - 0.3, 0.5, EASE.none));
          if (brand) paintAnim(ctx, brand, card.brand, pal.hi, k, null, rise(t, end + 0.1, -24));
          paintAnim(ctx, endHead, card.mid, pal.fg, k, null, rise(t, end + 0.2, 50));
          if (tag) {
            const p = prog(t, end + 0.8, 0.7, EASE.back);
            if (p > 0.003) {
              const cx = G.W / 2;
              const cy = card.mid + endHead.h + gap + tag.h / 2;
              ctx.save();
              ctx.translate(cx, cy); ctx.scale(p, p);
              ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 80 * k * p; ctx.shadowOffsetY = 30 * k * p;
              ctx.fillStyle = pal.accent;
              pill(ctx, -tag.w / 2, -tag.h / 2, tag.w, tag.h); ctx.fill();
              ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
              paint(ctx, tag.text, 0, -tag.h / 2 + tag.pad, pal.accentInk, k, null);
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
      const D = S.seconds || 8;
      const height = G.H - G.top - G.bottom;
      const L = fitScale((s) => {
        const head = block(f.headline, { size: Math.round(fit(f.headline, sizes.title.head) * s), weight: 800 });
        const sub = f.subline ? block(f.subline, { size: Math.round(fit(f.subline, sizes.title.sub) * s) }) : null;
        const brand = f.brand ? block(f.brand, { size: Math.round(46 * s), letter: 0.92 }) : null;
        const phone = f.phone ? block(f.phone, { size: Math.round(64 * s), weight: 800, dir: 'ltr' }) : null;
        const gap = Math.round(44 * s);
        const items = [];
        if (brand) items.push({ key: 'brand', h: brand.h });
        items.push({ key: 'mid', h: head.h + (sub ? gap + sub.h : 0), center: true });
        if (phone) items.push({ key: 'phone', h: phone.h });
        return { head, sub, brand, phone, gap, items, ok: usedOf(items) <= height };
      });
      const { head, sub, brand, phone, gap } = L;
      const at = column(L.items, G.top, height, 'between');
      // The coloured bar starts in the middle of the frame and moves up to sit just above the words.
      const barUp = Math.min(0, Math.max(G.top + 30, at.mid - 70) - G.H / 2);
      const g = G;
      return {
        seconds: D,
        poster: Math.min(3.4, D * 0.45),
        draw(ctx, t, k) {
          G = g;
          start(ctx, k, pal);
          const grow = prog(t, 0.2, 0.8, EASE.out4);
          const up = barUp * prog(t, 1.0, 0.8, EASE.inOut4);
          if (grow > 0.003) {
            ctx.save();
            ctx.translate(G.W / 2, G.H / 2 + up); ctx.scale(grow, 1);
            ctx.fillStyle = pal.hi;
            pill(ctx, -130, -7, 260, 14); ctx.fill();
            ctx.restore();
          }
          if (brand) paintAnim(ctx, brand, at.brand, pal.hi, k, null, rise(t, 0.4, -24));
          const p = prog(t, 1.1, 0.9, EASE.out4);
          paintAnim(ctx, head, at.mid, pal.fg, k, null, { a: p, dy: 70 * (1 - p), sc: 0.94 + 0.06 * p });
          if (sub) paintAnim(ctx, sub, at.mid + head.h + gap, pal.hi, k, null, rise(t, 2.0, 40));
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

  // spec: { template, palette: {bg, fg, hi, accent, accentInk, scrim}, fields, images: [Image...], sizes,
  //         ratio: '9:16' | '4:5' | '1:1' | '16:9' (default 9:16), seconds: how long (default: the design's own length) }
  // Returns { W, H, seconds, poster, draw(ctx, t, k) }: W x H is the design size, k is how many pixels wide the canvas
  // is, over W; poster is the moment (in seconds) that makes a good still picture of the video.
  function build(spec) {
    const make = BUILD[spec.template];
    if (!make) throw new Error('Unknown template');
    const geom = GEOM[spec.ratio || '9:16'];
    if (!geom) throw new Error('Unknown shape');
    G = geom;
    const images = (spec.images || []).slice();
    const wanted = spec.template === 'showcase' ? Math.max(images.length, 2) : spec.template === 'offer' ? 1 : 0;
    while (images.length < wanted) images.push(stand());
    const scene = make({ f: spec.fields, pal: spec.palette, sizes: spec.sizes, images, seconds: spec.seconds });
    return { W: geom.W, H: geom.H, ...scene };
  }

  window.LamsaAnimateCanvas = { GEOM, build, loadFonts };
})();
