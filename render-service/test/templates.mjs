// Fast checks that need no browser: every template x palette builds, customer text is escaped, bad input is refused.
// Run: node render-service/test/templates.mjs
import { TEMPLATES, PALETTES, FIELDS, buildHtml, normalizeProps, templateSeconds, plannerPrompt } from '../../src/animate.js';

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ' -> ' + detail}`); };
const throwsWith = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(String(e.message)); } };

const sample = { headline: 'عطر الصيف وصل', subline: 'Livraison 58 wilayas', badge: '-20%', badge_label: 'عرض خاص', price: '4500 DA', phone: '0555 00 00 00', brand: 'Boutique Nour' };
const photosFor = (n) => Array.from({ length: n }, (_, i) => `assets/photo-${i + 1}.jpg`);

for (const [tid, t] of Object.entries(TEMPLATES)) {
  const n = t.photos.max;
  for (const pid of Object.keys(PALETTES)) {
    let html = '';
    try { html = buildHtml({ template: tid, palette: pid, fields: sample }, photosFor(n)); } catch (e) { check(`${tid}/${pid} builds`, false, e.message); continue; }
    check(`${tid}/${pid} builds`, html.includes('data-composition-id="main"') && html.includes('window.__timelines["main"]'));
  }
}

// The length of each video matches what the price and the server expect.
check('offer is 10 s', templateSeconds('offer', 1) === 10);
check('title is 8 s', templateSeconds('title', 0) === 8);
check('showcase is 3n+3 s', [2, 3, 4].every((n) => templateSeconds('showcase', n) === 3 * n + 3));

// Customer words are text, never markup.
const evil = '<img src=x onerror=alert(1)></style><script>alert(2)</script>';
const html = buildHtml({ template: 'title', palette: 'green', fields: { headline: evil, subline: evil, brand: evil } }, []);
check('markup in a field is escaped', !html.includes('<script>alert(2)') && !html.includes('<img src=x') && html.includes('&lt;'));

// Bad input is refused with a sentence the customer can read.
check('unknown template refused', throwsWith(() => normalizeProps('nope', { palette: 'green', fields: { headline: 'x' } }, 0), /./));
check('missing headline refused', throwsWith(() => normalizeProps('title', { palette: 'green', fields: {} }, 0), /./));
check('too many photos refused', throwsWith(() => normalizeProps('showcase', { palette: 'green', fields: { headline: 'x' } }, 9), /./));
check('no photo refused for offer', throwsWith(() => normalizeProps('offer', { palette: 'green', fields: { headline: 'x' } }, 0), /./));
check('markup in the phone field is refused', throwsWith(() => normalizeProps('title', { palette: 'green', fields: { headline: 'x', phone: '<b>1</b>' } }, 0), /phone/i));
check('a colour that is not in the list falls back to green', normalizeProps('title', { palette: '#ff0000', fields: { headline: 'x' } }, 0).palette === 'green');
check('long text is cut to the field limit', (() => { const p = normalizeProps('title', { palette: 'green', fields: { headline: 'ا'.repeat(500) } }, 0); return p.fields.headline.length <= FIELDS.headline.max; })());

check('planner prompt names the fields', Object.keys(TEMPLATES).every((id) => TEMPLATES[id].fields.every((f) => plannerPrompt(id).includes(f))));

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
