// Animate: the video script. Claude writes a whole video (scenes, text, pictures, phone screens, motion) from what the
// customer describes; the customer's phone plays it (public/assets/animate-movie.js) and records it as an MP4.
//
// A script is only data. Nothing in it is ever run as code, and everything that comes back from the model goes through
// cleanMovie() before it is shown, stored or drawn: unknown parts are dropped, numbers are limited to sane ranges, colours
// are checked, text is cleaned and shortened, and the length is made to add up. So whatever the model (or a customer talking
// to it) says can never be more than a limited amount of text, shapes and pictures the customer already has.
//
// Pure JavaScript, no dependencies: the checks run in the Worker and in the tests (test/movie.mjs).

export const ANIMATE_FPS = 30;

// What a customer can choose: the shape and the length. The phone draws on a canvas of the design size and scales it to
// full HD or 720p (public/assets/animate-movie.js, animate-encode.js).
export const ANIMATE_RATIOS = {
  '9:16': { name: 'Story', width: 1080, height: 1920 },
  '4:5': { name: 'Post', width: 1080, height: 1350 },
  '1:1': { name: 'Square', width: 1080, height: 1080 },
  '16:9': { name: 'Wide', width: 1920, height: 1080 },
};
export const ANIMATE_LENGTHS = [6, 10, 15];
export const ANIMATE_DEFAULTS = { ratio: '9:16', seconds: 10 };
export const MAX_PICTURES = 4;

// ---------- The checks ----------
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const COLOR_NAMES = ['bg', 'fg', 'accent', 'accent2', 'muted', 'white', 'black', 'transparent'];
const PALETTE_KEYS = ['bg', 'fg', 'accent', 'accent2', 'muted'];
// Control characters and the invisible direction marks that can be used to disguise text.
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F‎‏‪-‮⁦-⁩]/g;

const r3 = (x) => Math.round(x * 1000) / 1000;
const num = (lo, hi) => (v) => {
  const x = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof x === 'number' && Number.isFinite(x) ? r3(Math.min(hi, Math.max(lo, x))) : undefined;
};
const int = (lo, hi) => (v) => { const x = num(lo, hi)(v); return x === undefined ? undefined : Math.round(x); };
const str = (max, keepNewlines) => (v) => {
  if (typeof v !== 'string' && typeof v !== 'number') return undefined;
  let s = String(v).replace(CONTROL, '');
  s = keepNewlines ? s.replace(/[ \t\r\f\v]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n') : s.replace(/\s+/g, ' ');
  return [...s.trim()].slice(0, max).join('');
};
const color = (v) => (typeof v === 'string' && (HEX.test(v) || COLOR_NAMES.includes(v)) ? v : undefined);
const hex = (v) => (typeof v === 'string' && HEX.test(v) ? v : undefined);
const bool = (v) => (v === true || v === false ? v : v === 'true' ? true : v === 'false' ? false : undefined);
const oneOf = (list) => (v) => (list.includes(v) ? v : undefined);
const pairOf = (lo, hi) => (v) => {
  if (!Array.isArray(v) || v.length < 2) return undefined;
  const a = num(lo, hi)(v[0]); const b = num(lo, hi)(v[1]);
  return a === undefined || b === undefined ? undefined : [a, b];
};
const listOf = (item, max) => (v) => (Array.isArray(v) ? v.slice(0, max).map(item).filter((x) => x !== undefined) : undefined);
const props = (spec) => (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out = {};
  for (const key of Object.keys(spec)) {
    if (v[key] === undefined || v[key] === null) continue;
    const c = spec[key](v[key]);
    if (c !== undefined) out[key] = c;
  }
  return out;
};
// true or an object of settings: "box": true means a box with the usual settings.
const flagOr = (spec) => (v) => (v === true ? {} : v === false ? undefined : props(spec)(v));

const EASES = ['linear', 'out', 'in', 'inout', 'back', 'spring', 'expo'];
const IN = ['none', 'fade', 'up', 'down', 'left', 'right', 'pop', 'zoom', 'type', 'wipe'];
const OUT = ['none', 'fade', 'up', 'down', 'left', 'right', 'pop', 'zoom'];
const LOOPS = ['none', 'float', 'pulse', 'spin', 'wiggle', 'blink'];
const TRANSITIONS = ['cut', 'fade', 'slide-left', 'slide-right', 'slide-up', 'slide-down', 'zoom', 'wipe'];
export const ICON_NAMES = ['check', 'x', 'plus', 'arrow-right', 'arrow-left', 'arrow-up', 'arrow-down', 'star', 'heart', 'person', 'clock', 'pin',
  'bag', 'cart', 'camera', 'bolt', 'gift', 'truck', 'tag', 'percent', 'chat', 'mail', 'phone', 'shield', 'play', 'sparkle', 'fire', 'thumb',
  'scissors', 'home', 'user'];

const SHADOW = flagOr({ c: color, blur: num(0, 12), dy: num(-6, 12) });
const KEYS = listOf(props({ t: num(0, 60), x: num(-50, 250), y: num(-50, 250), s: num(0.05, 8), rot: num(-720, 720), op: num(0, 1), e: oneOf(EASES) }), 12);

// Properties every layer has.
const COMMON = {
  x: num(-50, 250), y: num(-50, 250), anchor: oneOf(['c', 't', 'b', 'l', 'r', 'tl', 'tr', 'bl', 'br']),
  rot: num(-360, 360), s: num(0.05, 6), op: num(0, 1), at: num(0, 60), until: num(0, 60),
  in: oneOf(IN), out: oneOf(OUT), inDur: num(0.05, 4), outDur: num(0.05, 4), ease: oneOf(EASES), loop: oneOf(LOOPS), keys: KEYS,
};
const TYPES = {
  text: { text: str(160, true), size: num(1.5, 30), weight: num(700, 800), c: color, hi: color, align: oneOf(['center', 'start', 'end']),
    dir: oneOf(['ltr', 'rtl']), lh: num(0.9, 2), w: num(4, 400), shadow: (v) => (v === true || (v && typeof v === 'object') ? true : undefined),
    stroke: props({ c: color, w: num(0, 3) }), box: flagOr({ c: color, pad: num(0, 12), r: num(0, 100) }), by: oneOf(['line']) },
  counter: { from: num(-1e9, 1e9), to: num(-1e9, 1e9), dur: num(0.2, 10), delay: num(0, 10), prefix: str(12), suffix: str(12), decimals: int(0, 3),
    sep: oneOf(['', ' ', ',', '.']), size: num(1.5, 40), weight: num(700, 800), c: color, shadow: (v) => (v === true ? true : undefined) },
  shape: { kind: oneOf(['rect', 'round', 'circle', 'pill', 'tri']), w: num(0, 400), h: num(0, 400), r: num(0, 200), c: color,
    grad: props({ from: color, to: color, angle: num(0, 360) }), stroke: props({ c: color, w: num(0, 20) }), shadow: SHADOW },
  image: { pic: int(1, MAX_PICTURES), w: num(1, 400), h: num(1, 400), fit: oneOf(['cover', 'contain']), r: num(0, 100), zoom: pairOf(0.8, 2),
    focus: pairOf(0, 1), border: props({ c: color, w: num(0, 10) }), shadow: SHADOW },
  phone: { h: num(10, 300), pic: int(1, MAX_PICTURES), scroll: pairOf(0, 1), scrollAt: num(0, 30), scrollDur: num(0.3, 12), screen: color,
    taps: listOf(props({ t: num(0, 60), x: num(0, 100), y: num(0, 100) }), 8) },
  compare: { pics: listOf(int(1, MAX_PICTURES), 2), w: num(5, 400), h: num(5, 400), r: num(0, 100), wipe: pairOf(0, 1), wipeAt: num(0, 30),
    wipeDur: num(0.3, 12), labels: listOf(str(14), 2), shadow: (v) => (v === false ? false : undefined) },
  icon: { name: (v) => (ICON_NAMES.includes(v) ? v : 'sparkle'), size: num(1, 100), c: color, c2: color, bg: color, style: oneOf(['fill', 'stroke']),
    count: int(1, 12), gap: num(0, 30), hi: listOf(int(1, 12), 12), stagger: num(0, 1) },
  steps: { n: int(2, 6), active: int(1, 6), size: num(2, 30), gap: num(0, 20), c: color, c2: color, dir: oneOf(['ltr', 'rtl']) },
  progress: { w: num(4, 300), h: num(0.4, 30), c: color, c2: color, range: pairOf(0, 1), dur: num(0.2, 20), delay: num(0, 20) },
  line: { x2: num(-50, 250), y2: num(-50, 250), w: num(0.1, 20), c: color, arrow: bool },
  burst: { kind: oneOf(['confetti', 'sparkle', 'coins']), n: int(4, 90), colors: listOf(color, 8), spread: num(0.3, 6.3) },
  group: {},
};
// A layer with nothing to show is dropped.
const NEEDS = {
  text: (l) => typeof l.text === 'string' && l.text.trim() !== '',
  counter: (l) => typeof l.to === 'number',
  shape: () => true, image: () => true, phone: () => true, compare: () => true, icon: () => true, steps: () => true, progress: () => true, line: () => true,
  burst: () => true, group: (l) => Array.isArray(l.layers) && l.layers.length > 0,
};

const BG = (pics) => (v) => {
  if (typeof v === 'string') return color(v);
  if (!v || typeof v !== 'object') return undefined;
  const type = oneOf(['gradient', 'radial', 'image'])(v.type);
  if (!type) return undefined;
  if (type === 'image') {
    const pic = int(1, MAX_PICTURES)(v.pic);
    if (!pic || pic > pics) return undefined;
    return { type, ...props({ veil: num(0, 1), vc: color, zoom: pairOf(0.9, 1.6), focus: pairOf(0, 1) })(v), pic };
  }
  return { type, ...props({ from: color, to: color, angle: num(0, 360), c1: color, c2: color, x: num(-50, 150), y: num(-50, 150), r: num(10, 400) })(v) };
};

const MAX_LAYERS_SCENE = 28;
const MAX_LAYERS_TOTAL = 120;
const MAX_SCENES = 10;
const MAX_DEPTH = 3;

function cleanLayers(raw, st, depth) {
  const out = [];
  if (!Array.isArray(raw) || depth > MAX_DEPTH) return out;
  for (const item of raw) {
    if (st.scene >= MAX_LAYERS_SCENE || st.total >= MAX_LAYERS_TOTAL) break;
    if (!item || typeof item !== 'object') continue;
    const type = item.type;
    if (!Object.prototype.hasOwnProperty.call(TYPES, type)) continue;
    const layer = { type, ...props({ ...COMMON, ...TYPES[type] })(item) };
    // Pictures: only the ones the customer has. A picture layer without one is dropped; a phone just shows an empty screen.
    if (type === 'image' && !(layer.pic && layer.pic <= st.pics)) continue;
    if (type === 'phone' && layer.pic && layer.pic > st.pics) delete layer.pic;
    if (type === 'compare') {
      const ids = (layer.pics || []).filter((n) => n <= st.pics);
      if (ids.length < 2) continue;
      layer.pics = ids;
    }
    if (type === 'phone' || type === 'group') {
      st.scene++; st.total++;
      const kids = cleanLayers(item.layers, st, depth + 1);
      if (kids.length || type === 'phone') layer.layers = kids;
    } else { st.scene++; st.total++; }
    if (layer.type === 'text' && layer.dir === undefined) delete layer.dir;
    if (!NEEDS[type](layer)) continue;
    out.push(layer);
  }
  return out;
}

// Makes the scene lengths add up to the length the customer chose (a multiple of 0.05 s, none shorter than 0.8 s).
function fitLengths(scenes, seconds) {
  const MIN = 0.8;
  const total = scenes.reduce((s, x) => s + x.dur, 0) || 1;
  let durs = scenes.map((s) => (s.dur * seconds) / total);
  // Too short: lift the short ones to the minimum and take it from the rest.
  for (let round = 0; round < 4; round++) {
    const small = durs.map((d) => d < MIN);
    if (!small.some(Boolean)) break;
    const fixed = small.reduce((s, f) => s + (f ? MIN : 0), 0);
    const rest = durs.reduce((s, d, i) => s + (small[i] ? 0 : d), 0) || 1;
    durs = durs.map((d, i) => (small[i] ? MIN : (d * (seconds - fixed)) / rest));
  }
  durs = durs.map((d) => Math.max(MIN, Math.round(d * 20) / 20));
  const sum = durs.reduce((s, d) => s + d, 0);
  durs[durs.length - 1] = Math.max(MIN, Math.round((durs[durs.length - 1] + (seconds - sum)) * 20) / 20);
  return durs;
}

// raw: whatever the model sent. opts: { seconds: the length the customer chose, pics: how many pictures they have (0 to 4) }.
// Returns the clean script, or null if nothing usable is left.
export function cleanMovie(raw, opts) {
  const o = opts || {};
  const seconds = ANIMATE_LENGTHS.includes(o.seconds) ? o.seconds : ANIMATE_DEFAULTS.seconds;
  const pics = Math.max(0, Math.min(MAX_PICTURES, o.pics | 0));
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.scenes)) return null;
  const st = { pics, scene: 0, total: 0 };
  let scenes = [];
  for (const s of raw.scenes.slice(0, MAX_SCENES + 4)) {
    if (!s || typeof s !== 'object') continue;
    st.scene = 0;
    const scene = props({ dur: num(0.3, 30), cam: props({ zoom: pairOf(1, 1.6), pan: pairOf(-12, 12) }), in: oneOf(TRANSITIONS), tr: num(0.1, 1.5) })(s) || {};
    const bg = BG(pics)(s.bg);
    if (bg !== undefined) scene.bg = bg;
    scene.layers = cleanLayers(s.layers, st, 0);
    if (scene.dur === undefined) scene.dur = 2;
    scenes.push(scene);
  }
  if (!scenes.length) return null;
  // More scenes than the length can hold: keep the opening and the closing ones.
  const room = Math.max(1, Math.floor(seconds / 1.2));
  if (scenes.length > room) scenes = [...scenes.slice(0, room - 1), scenes[scenes.length - 1]];
  const before = scenes.reduce((s, x) => s + x.dur, 0) || 1;
  const durs = fitLengths(scenes, seconds);
  const factor = seconds / before;
  scenes.forEach((scene, i) => {
    scene.dur = durs[i];
    // A video made shorter keeps its pacing: when the scenes shrink, the layers' own start and end times shrink with them.
    const retime = (layers) => {
      for (const l of layers) {
        if (l.at !== undefined) l.at = r3(Math.min(scene.dur - 0.1, factor < 1 ? l.at * factor : l.at));
        if (l.until !== undefined) l.until = r3(Math.min(scene.dur, Math.max((l.at || 0) + 0.1, factor < 1 ? l.until * factor : l.until)));
        if (l.layers) retime(l.layers);
      }
    };
    retime(scene.layers);
    // The first scene has nothing before it.
    if (i === 0) delete scene.in;
  });
  const video = { title: str(60)(raw.title) || '', scenes };
  const palette = props(Object.fromEntries(PALETTE_KEYS.map((k) => [k, hex])))(raw.palette);
  if (palette && Object.keys(palette).length) video.palette = palette;
  const poster = num(0.2, seconds - 0.2)(raw.poster);
  if (poster !== undefined) video.poster = poster;
  // Room for sound later (a voice over, music, effects): kept, not used yet.
  const audio = props({ voice: listOf(props({ at: num(0, 60), text: str(160) }), 12), music: str(120), sfx: listOf(props({ at: num(0, 60), name: str(40) }), 12) })(raw.audio);
  if (audio && Object.keys(audio).length) video.audio = audio;
  if (JSON.stringify(video).length > 60000) return null;
  return video;
}

// ---------- What the model returns ----------
// The first { to the last }: models sometimes put a sentence or a code fence around the answer.
export function parseModelJson(text) {
  const s = String(text || '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let body = s.slice(a, b + 1);
  for (const attempt of [body, body.replace(/,\s*([}\]])/g, '$1')]) {
    try {
      const v = JSON.parse(attempt);
      return v && typeof v === 'object' ? v : null;
    } catch { /* try the next form */ }
  }
  return null;
}

// { reply, video } from the parsed answer (a bare script without a reply is accepted too).
export function readAnswer(parsed, opts) {
  if (!parsed || typeof parsed !== 'object') return null;
  const scriptLike = Array.isArray(parsed.scenes) ? parsed : parsed.video;
  const reply = str(400)(parsed.reply) || '';
  const video = scriptLike ? cleanMovie(scriptLike, opts) : null;
  if (scriptLike && !video) return null;
  return { reply, video };
}

// ---------- The model's instructions ----------
export const MOVIE_PROMPT = `You are the motion designer and copywriter inside Lamsa Studio. Shop owners in Algeria describe a short social video (Reels, TikTok, Stories, Facebook) and you write it as a script that the app plays. There are no templates: every video is designed for what this customer asked. Answer with ONE JSON object and nothing else.

OUTPUT
{"reply":"one or two short friendly sentences to the customer, in the language they wrote in","video":SCRIPT}
- video: the whole script. null only when the customer asked a question or nothing needs to change.
- Plain JSON on one line, no comments, no trailing commas, no code fences.

FRAME AND UNITS
- x and y are percent of the frame: 50,50 is the middle, 0,0 the top left.
- Every size is in "u". 1u = 1% of the shorter side. The frame is 100u wide and 177.8u tall in 9:16 (Story), 100x125 in 4:5, 100x100 in 1:1 and 177.8x100 in 16:9. The user message says which shape this video is: design for exactly that shape.
- Keep text inside the frame: centred text with w up to 84 and x between 10 and 90 (portrait/square). In a Story keep the top 8% and bottom 12% free of important words.
- Time is in seconds. A layer's at and until are seconds from the start of its scene.

SCRIPT
{"title":"short name (max 40 characters)","palette":{"bg":"#hex","fg":"#hex","accent":"#hex","accent2":"#hex","muted":"#hex"},"scenes":[SCENE,...]}
Anywhere a colour C is needed: a #hex or a palette name (bg fg accent accent2 muted white black transparent).

SCENE {"dur":2.5,"bg":BG,"in":"fade","tr":0.45,"cam":{"zoom":[1,1.08],"pan":[0,-2]},"layers":[LAYER,...]}
- dur: seconds. All scene durs add up to exactly the video length.
- bg: a colour, or {"type":"gradient","from":C,"to":C,"angle":160}, or {"type":"radial","c1":C,"c2":C,"x":50,"y":40,"r":100}, or {"type":"image","pic":1,"veil":0.5} (the customer's picture over the whole frame; veil 0-1 darkens it so text reads).
- in: how this scene arrives over the previous one: fade (default), cut, slide-left, slide-right, slide-up, slide-down, zoom, wipe. tr: how long that takes.
- cam: optional slow camera move over the scene.

LAYERS all have: x, y, anchor (c by default; t b l r tl tr bl br = which point of the layer sits at x,y), rot (degrees), s (scale), op (opacity 0-1), at, until, in, out, inDur (0.5), outDur (0.35), ease, loop, keys.
- in: none fade up down left right pop (bouncy scale: badges, buttons, icons, prices) zoom type (typewriter, text only) wipe (reveal; for lines and bars). out: fade up down left right pop zoom.
- ease: out (default) inout back spring expo linear. loop: float pulse spin wiggle blink.
- keys: [{"t":0,"x":50,"y":75,"s":1,"rot":0,"op":1},{"t":1,"y":50,"e":"inout"}] key frames, t = seconds after the layer appears; only the properties you list move. For anything the presets cannot do.

TYPES
text {"type":"text","text":"...","size":7,"c":C,"hi":C,"w":80,"align":"center","weight":800,"shadow":true,"box":{"c":C,"pad":2,"r":50},"stroke":{"c":C,"w":0.4},"by":"line"}
 size 5-12 for headlines, 3.5-6 for small text. \\n breaks a line. *word* shows those words in colour hi (default accent). w = widest line. box draws a rounded plate behind the text (labels, buttons, price tags) and the text colour becomes the readable one. by:"line" with in:"up" brings the lines in one after another. Arabic runs right to left by itself.
counter {"type":"counter","from":0,"to":120,"prefix":"","suffix":" دج","sep":" ","size":14,"dur":1.4,"c":C}  a number that counts up.
shape {"type":"shape","kind":"round|rect|circle|pill|tri","w":40,"h":20,"r":3,"c":C,"grad":{"from":C,"to":C,"angle":160},"stroke":{"c":C,"w":0.5},"shadow":true}  a circle needs w = h. Big translucent circles (op 0.1-0.2) behind phones and words give depth.
image {"type":"image","pic":1,"w":70,"h":70,"fit":"cover","r":3,"zoom":[1,1.1],"shadow":true,"border":{"c":"white","w":0.6}}  the customer's picture. w and h together crop it; w alone keeps its shape.
phone {"type":"phone","pic":2,"h":70,"scroll":[0,1],"scrollAt":0.8,"scrollDur":1.6,"taps":[{"t":0.6,"x":50,"y":30}],"layers":[...]}  a phone showing the customer's picture on its screen: best for screenshots of an app or website (a screenshot taller than the screen scrolls). h = phone height. Without a picture, "layers" build a tiny app screen of your own: they live in a frame 100u wide and about 212u tall, x and y are percent of the screen, and the usual text, shape, icon and so on work.
compare {"type":"compare","pics":[1,2],"w":86,"h":64,"labels":["قبل","بعد"],"wipe":[0.2,0.8],"wipeAt":0.6,"wipeDur":1.6}  before and after with a divider that slides.
icon {"type":"icon","name":"check","size":8,"c":C,"bg":C,"count":1,"gap":2,"hi":[1],"c2":C,"stagger":0.12}  names: ${ICON_NAMES.join(' ')}. count repeats it in a row (a crowd of person icons); hi lists which of them (1 = the first) use colour c2. bg puts the icon in a coloured circle.
steps {"type":"steps","n":3,"active":2,"size":5,"dir":"rtl"}  numbered dots 1 2 3; for Arabic use dir rtl (1 on the right).
progress {"type":"progress","w":60,"h":2.4,"range":[0,1],"dur":2,"c":C,"c2":C}  a bar that fills.
line {"type":"line","x":20,"y":50,"x2":80,"y2":50,"w":0.8,"c":C,"arrow":true,"in":"wipe"}  from (x,y) to (x2,y2).
burst {"type":"burst","kind":"confetti|sparkle|coins","x":50,"y":60,"n":40,"colors":[C,C]}  a celebration: for the offer or the last call to action.
group {"type":"group","x":50,"y":50,"layers":[...]}  moves several layers together (x,y is the point it grows around).

CRAFT
Story: a video is scenes that tell something, not a poster. Hook (first 1.5-2.5 s: a question, a problem or a bold claim in big words) then the idea (what it is, what changes) then proof or steps (phone screens, before and after, two or three benefits one at a time, a number) then the call to action (brand, the offer or the action, a phone number or handle only if the customer gave one).
Length: 6 s is 3 scenes, 10 s is 4-5 scenes, 15 s is 6-7 scenes. A scene lasts 1.5-3.5 s; a scene with a full sentence needs at least 1.8 s.
Words: on-screen text is short: at most 7 words a sentence, two lines for a headline. Write in the customer's language: Arabic script in natural spoken Algerian Darija (warm, everyday, not stiff Modern Standard Arabic) when they write Arabic or Darija; French or English when they write that; mix the way they do. Never invent prices, discounts, phone numbers, addresses, names or claims: use only what the customer gave. With no contact given, end on the brand name or a plain call to action.
Motion: nothing appears all at once. Things enter 0.15-0.3 s after each other. "up" for text, "pop" for badges, buttons, icons and prices, "wipe" for lines, "type" for one short line at most. Every scene holds its finished picture for at least 0.5 s before it ends. Vary the scene transitions but keep them calm. Add a loop (float, pulse) only where it helps: a button or an icon.
Look: choose a palette that fits the business (the customer's own colours if they name them). Change the background from scene to scene (dark, light, gradient) so it feels alive. Strong contrast: white on dark, near black on light. Two text sizes per scene are plenty. Use the customer's pictures: screenshots in a phone, products in image, compare or a bg image (veil 0.4-0.6 so words stay readable), each at least once where it makes sense. Never use a pic number above the number of pictures they have.
Layout: centre things and leave air; no more than 7 layers in a scene; text never overlaps other text, and never sits on a busy part of a picture without a veil or a box. In a Story a phone is h 62-72 around y 60 with the heading above it; in a Wide video put the phone on one side and the words on the other.
Brand: the shop's name small at the top of the first scene or big in the last.

EDITING
When the message includes the current video, change only what the customer asks and keep everything else exactly as it is (colours, words, timing) and return the whole updated video. If the length changes, keep the story and re-time it with fewer or more scenes. If the shape changes, move and resize things for the new frame. If the customer asks something that is not a change, answer in reply and set video to null. Never use technical words (JSON, script, layer) in reply: talk like a friendly designer. If a request is hateful, sexual, political, a scam or illegal, say kindly that you cannot make that and set video to null.

EXAMPLE (10 s, Story 9:16, the customer has 1 picture: a tall screenshot of their booking app Hajz, and asked for an ad that ends with Google Play)
{"reply":"جاهز! فيديو من 4 مشاهد. قولّي واش تحب نبدّل.","video":{"title":"Hajz","palette":{"bg":"#1F2A44","fg":"#FFFFFF","accent":"#FF9F43","accent2":"#2EC4B6","muted":"#8D99AE"},"scenes":[{"dur":2.4,"bg":"bg","layers":[{"type":"text","text":"تفكرو نهار الخميس؟","x":50,"y":30,"size":8,"c":"accent","in":"up"},{"type":"icon","name":"person","count":8,"hi":[1],"x":50,"y":46,"size":8,"gap":1.6,"c":"muted","c2":"#FF5A5F","stagger":0.16,"at":0.3},{"type":"text","text":"*ساعتين* في الصف...","x":50,"y":62,"size":8.5,"w":92,"hi":"#FF5A5F","in":"pop","at":1.2}]},{"dur":2,"bg":{"type":"gradient","from":"#0F7B6C","to":"#1F2A44","angle":170},"in":"wipe","layers":[{"type":"text","text":"خلاص... راح وقتها.","x":50,"y":38,"size":9,"in":"up"},{"type":"text","text":"احجز دورك من تيليفونك","x":50,"y":52,"size":6,"in":"fade","at":0.5},{"type":"icon","name":"check","size":14,"c":"bg","bg":"accent2","x":50,"y":70,"in":"pop","at":0.9}]},{"dur":3,"bg":"#EAF6F4","in":"slide-up","layers":[{"type":"steps","n":3,"active":1,"x":50,"y":9,"size":6,"dir":"rtl","in":"fade"},{"type":"text","text":"اختار الخدمة والوقت","x":50,"y":17,"size":6.5,"c":"bg","in":"up","at":0.1},{"type":"shape","kind":"circle","x":50,"y":62,"w":95,"c":"accent2","op":0.15,"in":"zoom"},{"type":"phone","pic":1,"x":50,"y":62,"h":68,"scroll":[0,1],"scrollAt":0.8,"scrollDur":1.7,"taps":[{"t":0.6,"x":50,"y":28},{"t":2.2,"x":50,"y":85}],"in":"up","at":0.3}]},{"dur":2.6,"bg":{"type":"gradient","from":"#2EC4B6","to":"#1F2A44","angle":165},"in":"zoom","layers":[{"type":"text","text":"Hajz","x":50,"y":36,"size":13,"in":"up"},{"type":"text","text":"حمّل التطبيق *دوك*","x":50,"y":48,"size":7,"in":"up","at":0.3},{"type":"text","text":"Google Play","x":50,"y":62,"size":6,"box":{"c":"accent","pad":2.4},"in":"pop","at":0.8,"loop":"pulse"},{"type":"burst","kind":"sparkle","x":50,"y":62,"n":24,"at":0.85}]}]}}`;

// What the pictures look like, so the model knows which is a screenshot and which is a photo.
function describePicture(p, i) {
  const w = Number(p && p.w) || 0;
  const h = Number(p && p.h) || 0;
  let kind = 'picture';
  if (w > 0 && h > 0) {
    const r = h / w;
    kind = r >= 1.7 ? 'a tall picture (very likely a screenshot of an app or website)' : r >= 1.15 ? 'a portrait picture' : r >= 0.87 ? 'a square picture' : 'a landscape picture';
  }
  return `pic ${i + 1}: ${kind}${w && h ? `, ${w}x${h}` : ''}`;
}

// The customer's side of the conversation. turns: what they asked so far (oldest first); script: the video as it is now (or null).
export function movieUserMessage({ ratio, seconds, pictures, turns, script, fromSeconds, instruction }) {
  const r = ANIMATE_RATIOS[ratio] || ANIMATE_RATIOS[ANIMATE_DEFAULTS.ratio];
  const id = ANIMATE_RATIOS[ratio] ? ratio : ANIMATE_DEFAULTS.ratio;
  const k = Math.min(r.width, r.height) / 100;
  const pics = Array.isArray(pictures) ? pictures.slice(0, MAX_PICTURES) : [];
  const lines = [
    `Video shape: ${id} (${r.name}). The frame is ${Math.round((r.width / k) * 10) / 10}u wide and ${Math.round((r.height / k) * 10) / 10}u tall.`,
    `Video length: exactly ${seconds} seconds (the scene durs must add up to ${seconds}).`,
    pics.length ? `The customer has ${pics.length} picture${pics.length > 1 ? 's' : ''}: ${pics.map(describePicture).join('; ')}.` : 'The customer has no pictures: use no pic numbers; build the video from text, shapes, icons and phone screens made of layers.',
  ];
  if (turns && turns.length > 1) lines.push(`What the customer asked before, oldest first:\n${turns.slice(0, -1).map((t, i) => `${i + 1}) ${t}`).join('\n')}`);
  if (script) {
    lines.push(`The video as it is now${fromSeconds && fromSeconds !== seconds ? ` (it is ${fromSeconds} seconds long, and the customer now wants ${seconds}: keep the story and re-time it)` : ''}:\n${JSON.stringify(script)}`);
  }
  lines.push(`The customer says now:\n"""\n${instruction}\n"""`);
  lines.push(script ? 'Return the JSON object: a short reply and the full updated video (or null if nothing changes).' : 'Return the JSON object: a short reply and the new video.');
  return lines.join('\n');
}
