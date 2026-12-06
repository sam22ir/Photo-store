// Every palette pair must be readable (WCAG 4.5:1). Run: node render-service/test/contrast.mjs
import { PALETTES } from '../../src/animate.js';
const lum = (hex) => { const c = hex.slice(1).match(/../g).map((h) => parseInt(h, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
let bad = 0;
for (const [id, p] of Object.entries(PALETTES)) {
  for (const [name, a, b] of [['fg on bg', p.fg, p.bg], ['hi on bg', p.hi, p.bg], ['accentInk on accent', p.accentInk, p.accent]]) {
    const r = ratio(a, b); const ok = r >= 4.5; if (!ok) bad++;
    console.log(`${ok ? 'ok ' : 'LOW'} ${id.padEnd(9)} ${name.padEnd(20)} ${r.toFixed(2)}`);
  }
}
for (const [name, a, b] of [['white on photo shade (worst case, 50% grey)', '#FFFFFF', '#7F7F7F']]) console.log('info', name, ratio(a, b).toFixed(2));
process.exit(bad ? 1 : 0);
