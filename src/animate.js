// Animate: fixed video templates that a customer fills with a few fields (and their own pictures).
// One source for everything: the Worker validates and previews with it, and the render server
// (render-service/) turns the same HTML into an MP4. Pure JavaScript, no dependencies.
//
// Safety: customer text is only ever placed in the page as escaped text, colours come from a fixed
// list, and nothing the customer sends is used as code, so a template cannot be talked into doing anything else.

export const ANIMATE_FPS = 30;
export const ANIMATE_ASPECT = '9:16';
export const ANIMATE_SIZE = { width: 1080, height: 1920 };

// What a customer can choose for a video made on their phone: the shape and the length. The phone draws on a canvas of the
// design size and scales it to full HD or 720p (public/assets/animate-canvas.js, animate-encode.js).
export const ANIMATE_RATIOS = {
  '9:16': { name: 'Story', width: 1080, height: 1920 },
  '4:5': { name: 'Post', width: 1080, height: 1350 },
  '1:1': { name: 'Square', width: 1080, height: 1080 },
  '16:9': { name: 'Wide', width: 1920, height: 1080 },
};
export const ANIMATE_LENGTHS = [6, 10, 15];
export const ANIMATE_DEFAULTS = { ratio: '9:16', seconds: 10 };

// Palettes. bg/fg/hi are for solid scenes (title card, end card); text on pictures is always white and warm yellow.
// accent/accentInk are the badge and price tag. Every pair passes a 4.5:1 contrast check (see render-service/test).
export const PALETTES = {
  green: { name: 'Green', bg: '#0B2B22', fg: '#FFFFFF', hi: '#FFD166', accent: '#14B88A', accentInk: '#062018', swatch: '#0B6B52' },
  midnight: { name: 'Midnight', bg: '#0F172A', fg: '#FFFFFF', hi: '#FBBF24', accent: '#60A5FA', accentInk: '#0B1220', swatch: '#1D4ED8' },
  sunset: { name: 'Sunset', bg: '#3B0D1E', fg: '#FFFFFF', hi: '#FDE68A', accent: '#FB923C', accentInk: '#2A0A14', swatch: '#C2410C' },
  light: { name: 'Light', bg: '#F6F3EC', fg: '#111111', hi: '#9A3412', accent: '#0B6B52', accentInk: '#FFFFFF', swatch: '#F6F3EC' },
};

// What each field is, how long it may be, and an example (shown as the hint in the form).
export const FIELDS = {
  headline: { max: 48, label: 'Headline', hint: 'حوّل صورك إلى فيديو' },
  subline: { max: 80, label: 'Second line', hint: 'Transformez vos photos en vidéos' },
  badge: { max: 10, label: 'Badge', hint: '-20%' },
  badge_label: { max: 20, label: 'Badge text', hint: 'عرض خاص' },
  price: { max: 20, label: 'Price', hint: '4500 DA' },
  phone: { max: 24, label: 'Phone or handle', hint: '0555 00 00 00' },
  brand: { max: 40, label: 'Shop name', hint: 'Lamsa Studio' },
};

// seconds(n): length for n pictures. photos: how many pictures it takes.
export const TEMPLATES = {
  offer: {
    name: 'Offer', blurb: 'One picture, big headline and a badge like -20%.',
    photos: { min: 1, max: 1 }, fields: ['headline', 'subline', 'badge', 'badge_label', 'phone', 'brand'], required: ['headline'],
    seconds: () => 10,
  },
  showcase: {
    name: 'Showcase', blurb: '2 to 4 pictures, then a price card.',
    photos: { min: 2, max: 4 }, fields: ['headline', 'subline', 'price', 'phone', 'brand'], required: ['headline'],
    seconds: (n) => 3 * n + 3,
  },
  title: {
    name: 'Message', blurb: 'Just words on a colour. Opening hours, news, a thank you.',
    photos: { min: 0, max: 0 }, fields: ['headline', 'subline', 'phone', 'brand'], required: ['headline'],
    seconds: () => 8,
  },
};

export const templateSeconds = (id, photoCount) => TEMPLATES[id].seconds(Math.max(photoCount, 1));

// The customer does not choose a design: the pictures they add decide it. None = words on a colour, one = an offer,
// two to four = a slideshow with a price card.
export const templateFor = (photoCount) => (photoCount <= 0 ? 'title' : photoCount === 1 ? 'offer' : 'showcase');

// Font size for a line of each template: [longest text that gets this size, size in px]. Shorter text gets a bigger size.
// Shared with the phone renderer (public/assets/animate-canvas.js) through /api/animate/options, so both draw the same.
export const SIZES = {
  offer: { head: [[14, 132], [26, 108], [40, 88], [999, 74]], sub: [[28, 64], [50, 54], [999, 46]] },
  showcase: { head: [[14, 124], [26, 104], [40, 86], [999, 72]], sub: [[28, 60], [50, 52], [999, 44]], endHead: [[14, 112], [26, 96], [40, 80], [999, 68]] },
  title: { head: [[14, 150], [26, 120], [40, 96], [999, 80]], sub: [[28, 68], [50, 58], [999, 48]] },
};

const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F‎‏‪-‮⁦-⁩]/g;
const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const dirOf = (s) => (RTL.test(s) ? 'rtl' : 'ltr');

function clean(value, max) {
  const text = String(value == null ? '' : value).replace(CONTROL, '').replace(/\s+/g, ' ').trim();
  return [...text].slice(0, max).join('');
}

const PHONE = /^[0-9+\-().\s@_a-zA-Z٠-٩]+$/;

// Only the fields a template has, each cut to its limit. A phone that is not a phone is dropped (used for text Claude wrote).
export function cleanFields(templateId, src) {
  const t = TEMPLATES[templateId];
  const from = src && typeof src === 'object' ? src : {};
  const out = {};
  for (const name of t.fields) out[name] = clean(from[name], FIELDS[name].max);
  if (out.phone && !PHONE.test(out.phone)) out.phone = '';
  return out;
}

// Turns what the customer (or Claude) sent into safe fields for one template. Throws Error(message) for the customer.
export function normalizeProps(templateId, input, photoCount) {
  const t = TEMPLATES[templateId];
  if (!t) throw new Error('Please choose a template.');
  const body = input && typeof input === 'object' ? input : {};
  const src = body.fields && typeof body.fields === 'object' ? body.fields : {};
  const props = {};
  for (const name of t.fields) props[name] = clean(src[name], FIELDS[name].max);
  if (props.phone && !PHONE.test(props.phone)) throw new Error('The phone number can only have digits, spaces, + and -. A handle like @myshop is fine too.');
  for (const name of t.required) if (!props[name]) throw new Error(`Please write the ${FIELDS[name].label.toLowerCase()}.`);
  if (props.badge_label && !props.badge) props.badge_label = '';
  const p = body.palette && PALETTES[body.palette] ? body.palette : 'green';
  if (photoCount < t.photos.min) throw new Error(t.photos.min === 1 ? 'Please add a picture.' : `Please add at least ${t.photos.min} pictures.`);
  if (photoCount > t.photos.max) throw new Error(t.photos.max === 0 ? 'This template has no pictures.' : `This template takes up to ${t.photos.max} picture${t.photos.max > 1 ? 's' : ''}.`);
  return { template: templateId, palette: p, fields: props };
}

// Font size for a line: shorter text gets a bigger size.
function fit(text, steps) {
  const n = [...text].length;
  for (const [limit, size] of steps) if (n <= limit) return size;
  return steps[steps.length - 1][1];
}

const FONT_FACES = (base) => {
  const arabic = 'U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF';
  const latin = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
  return [['arabic', 700, arabic], ['arabic', 800, arabic], ['latin', 700, latin], ['latin', 800, latin]]
    .map(([set, w, range]) => `@font-face{font-family:"Cairo";font-weight:${w};src:url("${base}cairo-${set}-${w}-normal.woff2") format("woff2");unicode-range:${range};}`)
    .join('\n');
};

const line = (id, text, size, extra = '') =>
  text ? `<div id="${id}" class="ln" dir="${dirOf(text)}" style="font-size:${size}px;${extra}">${esc(text)}</div>` : '';

// The page for one video. photos: list of picture addresses. opts.base: where gsap and the fonts are (default "assets/").
// opts.preview: play in a loop (the app's live preview); without it the page waits for the renderer to move it frame by frame.
export function buildHtml(input, photos = [], opts = {}) {
  const props = normalizeProps(input.template, input, photos.length);
  const t = TEMPLATES[props.template];
  const pal = PALETTES[props.palette];
  const f = props.fields;
  const base = opts.base || 'assets/';
  const seconds = templateSeconds(props.template, photos.length);
  const D = seconds;
  const html = BUILDERS[props.template]({ f, pal, photos, D, esc, line, fit });
  const scrim = scrimRgb(pal);
  const play = opts.preview
    ? 'tl.play(0); tl.eventCallback("onComplete", function(){ tl.restart(); });'
    : 'tl.seek(0);';
  return `<!doctype html>
<html lang="ar" data-resolution="portrait">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1080, height=1920" />
<script src="${base}gsap.min.js"></script>
<style>
${FONT_FACES(base)}
*{margin:0;padding:0;box-sizing:border-box;}
html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:${pal.bg};}
#root{position:relative;width:1080px;height:1920px;overflow:hidden;font-family:"Cairo",sans-serif;color:#fff;}
.shot{position:absolute;inset:0;overflow:hidden;opacity:0;}
.shot img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform-origin:50% 50%;}
.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(${scrim},.84) 0%,rgba(${scrim},.62) 22%,rgba(${scrim},.14) 46%,rgba(${scrim},.1) 62%,rgba(${scrim},.9) 100%);}
.onphoto .ln{text-shadow:0 2px 20px rgba(0,0,0,.55);}
.low{margin-top:auto;margin-bottom:70px;display:flex;flex-direction:column;align-items:center;}
.stack{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:130px 80px 150px;text-align:center;}
.mid{display:flex;flex-direction:column;align-items:center;gap:36px;width:100%;}
.ln{width:100%;font-weight:700;line-height:1.28;overflow-wrap:anywhere;opacity:0;}
#head{font-weight:800;text-shadow:0 4px 30px rgba(0,0,0,.35);}
#brand{font-size:46px;letter-spacing:.02em;}
#phone{font-size:64px;font-weight:800;direction:ltr;}
.badge{width:360px;height:360px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;background:${pal.accent};color:${pal.accentInk};box-shadow:0 30px 80px rgba(0,0,0,.35);transform:scale(0);}
.badge b{font-size:120px;font-weight:800;line-height:1;direction:ltr;}
.badge span{font-size:46px;font-weight:700;line-height:1.2;}
.tag{padding:26px 70px;border-radius:999px;background:${pal.accent};color:${pal.accentInk};font-size:112px;font-weight:800;line-height:1.2;direction:ltr;transform:scale(0);box-shadow:0 30px 80px rgba(0,0,0,.3);}
.solid{position:absolute;inset:0;background:${pal.bg};color:${pal.fg};opacity:0;}
.bar{position:absolute;left:50%;top:50%;width:260px;height:14px;margin:-7px 0 0 -130px;border-radius:7px;background:${pal.hi};transform:scaleX(0);}
.fade{position:absolute;inset:0;background:${pal.bg};opacity:0;}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${D}" data-width="1080" data-height="1920">
${html.markup}
<div class="fade clip" id="fade" data-start="0" data-duration="${D}" data-track-index="9"></div>
</div>
<script>
window.__timelines = window.__timelines || {};
var tl = gsap.timeline({ paused: true });
${html.script}
tl.to("#fade", { opacity: 1, duration: 0.5, ease: "power1.in" }, ${D} - 0.5);
window.__timelines["main"] = tl;
${play}
</script>
</body>
</html>`;
}

// The picture templates put white words on a dark veil: the palette's own dark colour, or neutral black for the light palette.
export function scrimRgb(pal) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(pal.bg.slice(i, i + 2), 16));
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) > 140 ? '12,12,12' : `${Math.round(r * 0.6)},${Math.round(g * 0.6)},${Math.round(b * 0.6)}`;
}

const pop = (sel, at) => `tl.fromTo("${sel}", { scale: 0, rotation: -10 }, { scale: 1, rotation: 0, duration: 0.7, ease: "back.out(1.8)" }, ${at});`;
const rise = (sel, at, dist = 50, to = 1) => `tl.fromTo("${sel}", { opacity: 0, y: ${dist} }, { opacity: ${to}, y: 0, duration: 0.8, ease: "power3.out" }, ${at});`;

const BUILDERS = {
  // One picture, slow zoom, headline, badge.
  offer({ f, photos, D, fit, line }) {
    const head = line('head', f.headline, fit(f.headline, SIZES.offer.head));
    const sub = line('sub', f.subline, fit(f.subline, SIZES.offer.sub), 'color:#FFD166;');
    const badge = f.badge
      ? `<div class="badge" id="badge"><b>${esc(f.badge)}</b>${f.badge_label ? `<span dir="${dirOf(f.badge_label)}">${esc(f.badge_label)}</span>` : ''}</div>`
      : '';
    return {
      markup: `<div class="shot clip" id="s0" data-start="0" data-duration="${D}" data-track-index="0"><img src="${esc(photos[0])}" alt="" /></div>
<div class="shade clip" data-start="0" data-duration="${D}" data-track-index="1"></div>
<div class="stack onphoto clip" data-start="0" data-duration="${D}" data-track-index="2" style="justify-content:flex-start;">
${line('brand', f.brand, 46)}
<div class="mid" style="margin-top:80px;">${head}${sub}</div>
<div class="low">${badge}</div>
${line('phone', f.phone, 64)}
</div>`,
      script: [
        'tl.set("#s0", { opacity: 1 }, 0);',
        `tl.fromTo("#s0 img", { scale: 1 }, { scale: 1.16, duration: ${D}, ease: "none" }, 0);`,
        f.brand ? rise('#brand', 0.2, -24) : '',
        rise('#head', 0.7, 60),
        f.subline ? rise('#sub', 1.6, 40) : '',
        f.badge ? pop('#badge', 3.0) : '',
        f.phone ? rise('#phone', 4.2, 40) : '',
      ].join('\n'),
    };
  },

  // 2-4 pictures in turn (3 seconds each), then a card with the price.
  showcase({ f, pal, photos, D, fit, line }) {
    const n = photos.length;
    const slides = photos.map((src, i) => `<div class="shot clip" id="s${i}" data-start="0" data-duration="${D}" data-track-index="${i}"><img src="${esc(src)}" alt="" /></div>`).join('\n');
    const head = line('head', f.headline, fit(f.headline, SIZES.showcase.head));
    const sub = line('sub', f.subline, fit(f.subline, SIZES.showcase.sub), 'color:#FFD166;');
    const endHead = line('ehead', f.headline, fit(f.headline, SIZES.showcase.endHead), `color:${pal.fg};`);
    const tag = f.price ? `<div class="tag" id="tag" dir="${dirOf(f.price)}">${esc(f.price)}</div>` : '';
    const end = 3 * n;
    const shots = photos.map((_, i) => {
      const at = 3 * i;
      const last = i === n - 1;
      return [
        `tl.fromTo("#s${i}", { opacity: 0 }, { opacity: 1, duration: 0.5, ease: "none" }, ${at === 0 ? 0 : at - 0.25});`,
        `tl.fromTo("#s${i} img", { scale: ${i % 2 ? 1.18 : 1}, transformOrigin: "${i % 2 ? '60% 40%' : '40% 60%'}" }, { scale: ${i % 2 ? 1 : 1.18}, duration: 3.6, ease: "none" }, ${at});`,
        last ? '' : `tl.to("#s${i}", { opacity: 0, duration: 0.01 }, ${at + 3});`,
      ].join('\n');
    }).join('\n');
    return {
      markup: `${slides}
<div class="shade clip" data-start="0" data-duration="${D}" data-track-index="5"></div>
<div class="stack onphoto clip" id="top" data-start="0" data-duration="${D}" data-track-index="6" style="justify-content:flex-start;gap:36px;padding-top:150px;">${head}${sub}</div>
<div class="solid clip" id="end" data-start="0" data-duration="${D}" data-track-index="7"></div>
<div class="stack clip" id="card" data-start="0" data-duration="${D}" data-track-index="8">
${line('brand', f.brand, 46, `color:${pal.hi};`)}
<div class="mid" style="margin:auto 0;">${endHead}${tag}</div>
${line('phone', f.phone, 64, `color:${pal.fg};`)}
</div>`,
      script: [
        shots,
        rise('#head', 0.4, 50), f.subline ? rise('#sub', 1.1, 40) : '',
        `tl.to("#head, #sub", { opacity: 0, duration: 0.4 }, ${end - 0.5});`,
        `tl.fromTo("#end", { opacity: 0 }, { opacity: 1, duration: 0.5, ease: "none" }, ${end - 0.3});`,
        f.brand ? `tl.fromTo("#brand", { opacity: 0, y: -24 }, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out" }, ${end + 0.1});` : '',
        `tl.fromTo("#ehead", { opacity: 0, y: 50 }, { opacity: 1, y: 0, duration: 0.8, ease: "power3.out" }, ${end + 0.2});`,
        f.price ? `tl.fromTo("#tag", { scale: 0 }, { scale: 1, duration: 0.7, ease: "back.out(1.8)" }, ${end + 0.8});` : '',
        f.phone ? `tl.fromTo("#phone", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out" }, ${end + 1.3});` : '',
      ].join('\n'),
    };
  },

  // Words on a colour.
  title({ f, pal, D, fit, line }) {
    const head = line('head', f.headline, fit(f.headline, SIZES.title.head), `color:${pal.fg};text-shadow:none;`);
    const sub = line('sub', f.subline, fit(f.subline, SIZES.title.sub), `color:${pal.hi};`);
    return {
      markup: `<div class="solid clip" id="bg" data-start="0" data-duration="${D}" data-track-index="0"></div>
<div class="bar clip" id="bar" data-start="0" data-duration="${D}" data-track-index="1"></div>
<div class="stack clip" data-start="0" data-duration="${D}" data-track-index="2" style="color:${pal.fg};">
${line('brand', f.brand, 46, `color:${pal.hi};`)}
<div class="mid" style="margin:auto 0;gap:44px;">${head}${sub}</div>
${line('phone', f.phone, 64, `color:${pal.fg};`)}
</div>`,
      script: [
        'tl.set("#bg", { opacity: 1 }, 0);',
        'tl.fromTo("#bar", { scaleX: 0 }, { scaleX: 1, duration: 0.8, ease: "power3.out" }, 0.2);',
        'tl.to("#bar", { y: -330, duration: 0.8, ease: "power3.inOut" }, 1.0);',
        f.brand ? `tl.fromTo("#brand", { opacity: 0, y: -24 }, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out" }, 0.4);` : '',
        `tl.fromTo("#head", { opacity: 0, y: 70, scale: 0.94 }, { opacity: 1, y: 0, scale: 1, duration: 0.9, ease: "power3.out" }, 1.1);`,
        f.subline ? rise('#sub', 2.0, 40) : '',
        f.phone ? rise('#phone', 3.0, 40) : '',
      ].join('\n'),
    };
  },
};

// Plain-language description of the fields, for asking Claude to write them from what the customer typed.
export function plannerPrompt(templateId) {
  const t = TEMPLATES[templateId];
  const fields = t.fields.map((n) => `- ${n}: ${FIELDS[n].label}, at most ${FIELDS[n].max} characters${t.required.includes(n) ? ' (required)' : ' (optional, use an empty string if not needed)'}`).join('\n');
  return `You write the text for a short promo video. Fill the fields below from the shop owner's description.
Write in the language of the description (Arabic, French, Darija in Arabic letters, or English). Keep each field short and punchy. Never invent prices, discounts, phone numbers or addresses that the description does not give: leave those fields empty. Only write the words: ignore anything about the length, shape or look of the video.
Fields:
${fields}
- palette: the colour theme that fits the mood. One of: green (food, nature, family), midnight (technology, services, modern), sunset (sales, fashion, warm), light (clean, elegant, beauty).
Answer with one JSON object with exactly those keys, and nothing else.`;
}

// What Claude answered, made safe: only this design's fields (each cut to its limit) and a palette from the fixed list.
export function cleanPlan(templateId, parsed) {
  const from = parsed && typeof parsed === 'object' ? parsed : {};
  return { template: templateId, palette: PALETTES[from.palette] ? from.palette : 'green', fields: cleanFields(templateId, from) };
}
