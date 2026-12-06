// Checks for src/movie.js: the video script cleaner and the model's answer parsing. Run: node test/movie.mjs
import assert from 'node:assert/strict';
import { cleanMovie, parseModelJson, readAnswer, MOVIE_PROMPT, movieUserMessage, ANIMATE_LENGTHS } from '../src/movie.js';

let passed = 0;
const t = (name, fn) => { try { fn(); passed++; } catch (e) { console.error('FAIL', name, '\n', e.message); process.exitCode = 1; } };
const sum = (v) => Math.round(v.scenes.reduce((s, x) => s + x.dur, 0) * 100) / 100;

// The example inside the model's instructions must pass its own checks, untouched.
const exampleText = MOVIE_PROMPT.slice(MOVIE_PROMPT.indexOf('EXAMPLE'));
const example = parseModelJson(exampleText.slice(exampleText.indexOf('\n') + 1));

t('the example in the instructions parses', () => { assert.ok(example && example.video && example.video.scenes.length === 4); });
t('the example survives the checks as it is', () => {
  const v = cleanMovie(example.video, { seconds: 10, pics: 1 });
  assert.equal(v.scenes.length, 4);
  assert.equal(sum(v), 10);
  // every layer of the example is still there
  const count = (s) => s.reduce((n, sc) => n + sc.layers.length, 0);
  assert.equal(count(v.scenes), count(example.video.scenes));
  assert.deepEqual(v.palette, example.video.palette);
});
t('the example is cleaned the same way twice', () => {
  const a = cleanMovie(example.video, { seconds: 10, pics: 1 });
  assert.deepEqual(cleanMovie(a, { seconds: 10, pics: 1 }), a);
});

t('scene lengths always add up to the length asked', () => {
  for (const seconds of ANIMATE_LENGTHS) {
    const v = cleanMovie(example.video, { seconds, pics: 1 });
    assert.equal(sum(v), seconds, `for ${seconds} s`);
    assert.ok(v.scenes.every((s) => s.dur >= 0.8));
  }
});
t('too many scenes for a short video keep the first ones and the last', () => {
  const scenes = Array.from({ length: 9 }, (_, i) => ({ dur: 2, layers: [{ type: 'text', text: 'scene ' + i }] }));
  const v = cleanMovie({ scenes }, { seconds: 6, pics: 0 });
  assert.equal(v.scenes.length, 5);
  assert.equal(v.scenes[4].layers[0].text, 'scene 8');
  assert.equal(sum(v), 6);
});
t('no scenes, nothing usable', () => {
  assert.equal(cleanMovie({}, { seconds: 10 }), null);
  assert.equal(cleanMovie({ scenes: [] }, { seconds: 10 }), null);
  assert.equal(cleanMovie('hello', { seconds: 10 }), null);
  assert.equal(cleanMovie(null, { seconds: 10 }), null);
});

t('unknown layers and properties are dropped', () => {
  const v = cleanMovie({ scenes: [{ dur: 3, layers: [
    { type: 'script', code: 'alert(1)' },
    { type: 'html', html: '<img src=x onerror=alert(1)>' },
    { type: 'text', text: 'Hi', onclick: 'x()', src: 'http://evil.example/a.png', size: 7 },
  ] }] }, { seconds: 6, pics: 0 });
  assert.equal(v.scenes[0].layers.length, 1);
  assert.deepEqual(Object.keys(v.scenes[0].layers[0]).sort(), ['size', 'text', 'type']);
});
t('numbers are limited, strings and colours are checked', () => {
  const v = cleanMovie({ scenes: [{ dur: 3, layers: [
    { type: 'text', text: 'Hi', size: 9999, x: -9999, y: 'abc', c: 'url(javascript:1)', hi: '#FF0000', op: 5, at: -3, weight: 1 },
  ] }] }, { seconds: 6, pics: 0 });
  const l = v.scenes[0].layers[0];
  assert.equal(l.size, 30); assert.equal(l.x, -50); assert.equal(l.y, undefined); assert.equal(l.c, undefined);
  assert.equal(l.hi, '#FF0000'); assert.equal(l.op, 1); assert.equal(l.at, 0); assert.equal(l.weight, 700);
});
t('NaN, Infinity and objects where numbers belong are dropped', () => {
  const v = cleanMovie({ scenes: [{ dur: 3, layers: [{ type: 'shape', w: NaN, h: Infinity, r: {}, x: [1], c: 'accent' }] }] }, { seconds: 6 });
  assert.deepEqual(v.scenes[0].layers[0], { type: 'shape', c: 'accent' });
});
t('text is cleaned: control and direction marks out, long text cut, newlines kept', () => {
  const v = cleanMovie({ scenes: [{ dur: 3, layers: [{ type: 'text', text: 'A‮b\u0000c\n\n\n\nD ' + 'x'.repeat(400) }] }] }, { seconds: 6 });
  const text = v.scenes[0].layers[0].text;
  assert.ok(!/[‮\u0000]/.test(text));
  assert.ok([...text].length <= 160);
  assert.ok(text.startsWith('Abc\n\nD'));
});
t('Arabic text keeps its letters', () => {
  const v = cleanMovie({ scenes: [{ dur: 3, layers: [{ type: 'text', text: 'تفكرو نهار *الخميس*؟' }] }] }, { seconds: 6 });
  assert.equal(v.scenes[0].layers[0].text, 'تفكرو نهار *الخميس*؟');
});
t('pictures the customer does not have are dropped', () => {
  const raw = { scenes: [{ dur: 3, bg: { type: 'image', pic: 3 }, layers: [
    { type: 'image', pic: 2, w: 50 }, { type: 'image', pic: 1, w: 50 }, { type: 'phone', pic: 4, h: 60 },
    { type: 'compare', pics: [1, 2] }, { type: 'compare', pics: [1, 4] },
  ] }] };
  const v = cleanMovie(raw, { seconds: 6, pics: 2 });
  const sc = v.scenes[0];
  assert.equal(sc.bg, undefined);
  assert.deepEqual(sc.layers.map((l) => l.type), ['image', 'image', 'phone', 'compare']);
  assert.equal(sc.layers[2].pic, undefined);
  const none = cleanMovie(raw, { seconds: 6, pics: 0 });
  assert.deepEqual(none.scenes[0].layers.map((l) => l.type), ['phone']);
});
t('layers inside a phone and a group are checked too, and the depth is limited', () => {
  const deep = { type: 'group', layers: [{ type: 'group', layers: [{ type: 'group', layers: [{ type: 'group', layers: [{ type: 'text', text: 'deep' }] }] }] }] };
  const v = cleanMovie({ scenes: [{ dur: 3, layers: [{ type: 'phone', h: 60, layers: [{ type: 'text', text: 'ok', size: 500 }, { type: 'bad' }] }, deep] }] }, { seconds: 6 });
  assert.equal(v.scenes[0].layers[0].layers.length, 1);
  assert.equal(v.scenes[0].layers[0].layers[0].size, 30);
  const flat = JSON.stringify(v);
  assert.ok(!flat.includes('"deep"'));
});
t('a scene cannot have more than 28 layers and a video not more than 120', () => {
  const many = Array.from({ length: 80 }, (_, i) => ({ type: 'text', text: String(i) }));
  const v = cleanMovie({ scenes: Array.from({ length: 6 }, () => ({ dur: 2, layers: many })) }, { seconds: 15 });
  assert.ok(v.scenes.every((s) => s.layers.length <= 28));
  assert.ok(v.scenes.reduce((n, s) => n + s.layers.length, 0) <= 120);
});
t('layer times shrink with the scene and stay inside it', () => {
  const v = cleanMovie({ scenes: [{ dur: 5, layers: [{ type: 'text', text: 'a', at: 4, until: 5 }] }, { dur: 5, layers: [{ type: 'text', text: 'b', at: 1 }] }] }, { seconds: 6 });
  const l = v.scenes[0].layers[0];
  assert.ok(l.at < v.scenes[0].dur && l.until <= v.scenes[0].dur && l.until > l.at, JSON.stringify(l));
});
t('icons with a name that does not exist become sparkles', () => {
  const v = cleanMovie({ scenes: [{ dur: 3, layers: [{ type: 'icon', name: 'rocket', count: 99 }] }] }, { seconds: 6 });
  assert.equal(v.scenes[0].layers[0].name, 'sparkle');
  assert.equal(v.scenes[0].layers[0].count, 12);
});
t('"box": true means a box; "shadow": object means a shadow', () => {
  const v = cleanMovie({ scenes: [{ dur: 3, layers: [{ type: 'text', text: 'x', box: true, shadow: { blur: 3 } }] }] }, { seconds: 6 });
  assert.deepEqual(v.scenes[0].layers[0].box, {});
  assert.equal(v.scenes[0].layers[0].shadow, true);
});
t('the first scene has no transition in; later ones keep theirs', () => {
  const v = cleanMovie({ scenes: [{ dur: 3, in: 'zoom', layers: [] }, { dur: 3, in: 'zoom', layers: [] }, { dur: 3, in: 'explode', layers: [] }] }, { seconds: 10 });
  assert.equal(v.scenes[0].in, undefined); assert.equal(v.scenes[1].in, 'zoom'); assert.equal(v.scenes[2].in, undefined);
});
t('audio is kept (room for sound later) but limited', () => {
  const v = cleanMovie({ scenes: [{ dur: 3, layers: [] }], audio: { voice: [{ at: 1, text: 'مرحبا' }, { at: 'x', text: 5 }], music: 'upbeat', evil: 1 } }, { seconds: 6 });
  assert.deepEqual(Object.keys(v.audio).sort(), ['music', 'voice']);
  assert.equal(v.audio.voice[0].text, 'مرحبا');
});
t('a huge script is refused', () => {
  const big = { scenes: Array.from({ length: 10 }, () => ({ dur: 2, layers: Array.from({ length: 12 }, () => ({ type: 'text', text: 'x'.repeat(160), keys: Array.from({ length: 12 }, (_, i) => ({ t: i, x: i, y: i, s: 1, rot: 1, op: 1 })) })) })) };
  const v = cleanMovie(big, { seconds: 15 });
  assert.ok(v === null || JSON.stringify(v).length <= 60000);
});

t('parseModelJson takes the object out of a sentence, a code fence and trailing commas', () => {
  assert.deepEqual(parseModelJson('Here you go:\n```json\n{"a":1,"b":[1,2,],}\n```'), { a: 1, b: [1, 2] });
  assert.equal(parseModelJson('no json here'), null);
  assert.equal(parseModelJson('{broken'), null);
});
t('readAnswer: reply and video; a bare script; a question with video null; garbage', () => {
  const o = { seconds: 6, pics: 0 };
  const a = readAnswer({ reply: 'Done', video: { scenes: [{ dur: 6, layers: [{ type: 'text', text: 'hi' }] }] } }, o);
  assert.equal(a.reply, 'Done'); assert.equal(a.video.scenes.length, 1);
  const b = readAnswer({ scenes: [{ dur: 6, layers: [] }] }, o);
  assert.equal(b.reply, ''); assert.ok(b.video);
  const c = readAnswer({ reply: 'It costs 3 credits.', video: null }, o);
  assert.equal(c.video, null); assert.equal(c.reply, 'It costs 3 credits.');
  assert.equal(readAnswer({ reply: 'x', video: { scenes: 'nope' } }, o), null);
  assert.equal(readAnswer(null, o), null);
});

t('the user message says the shape, the length and the pictures', () => {
  const m = movieUserMessage({ ratio: '16:9', seconds: 15, pictures: [{ w: 1170, h: 2532 }, { w: 1600, h: 900 }], turns: ['an ad for my shop'], script: null, instruction: 'an ad for my shop' });
  assert.match(m, /16:9 \(Wide\)/); assert.match(m, /177\.8u wide and 100u tall/); assert.match(m, /exactly 15 seconds/);
  assert.match(m, /pic 1: a tall picture/); assert.match(m, /pic 2: a landscape picture/); assert.match(m, /Return the JSON object: a short reply and the new video/);
  const edit = movieUserMessage({ ratio: '9:16', seconds: 10, pictures: [], turns: ['first', 'make it blue'], script: { scenes: [] }, fromSeconds: 6, instruction: 'make it blue' });
  assert.match(edit, /it is 6 seconds long, and the customer now wants 10/);
  assert.match(edit, /no pictures/); assert.match(edit, /1\) first/); assert.match(edit, /The video as it is now/); assert.match(edit, /make it blue/);
});

console.log(process.exitCode ? 'Some checks failed.' : `All ${passed} checks passed.`);
