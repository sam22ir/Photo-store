// Animate: the customer picks a template, adds a few words (or has Claude write them from one line) and pictures,
// watches a live preview, and the server turns it into an MP4. Lives in the "Animate" tab of the video studio.
// English only for now (the tab is admin/beta only); every string is in TXT so it can be translated later.
(function () {
  'use strict';
  const UI = window.LamsaUI;
  const el = UI.el;

  // The page may be Arabic (right to left): keep each English sentence in one piece so punctuation stays at its end.
  const lt = (s) => `\u2066${s}\u2069`;
  const TXT = {
    tab: 'Animate',
    intro: 'Make a short promo video from your pictures and a few words. Ready in about a minute.',
    t_template: '1. Choose a style',
    t_idea: 'Describe it in one line',
    idea_ph: 'Example: summer perfume, 20% off, delivery to all wilayas',
    idea_btn: 'Fill it for me',
    idea_busy: 'Writing…',
    idea_hint: 'Claude writes the words below from your line. You can change anything after.',
    t_pics: '2. Pictures',
    t_words: '3. Words',
    t_colour: '4. Colour',
    t_preview: 'Preview',
    preview_hint: 'The real video is sharper and has a fade at the end.',
    pic: 'Picture',
    pic_add: 'Add picture',
    pic_sub: 'Camera · phone · my pictures',
    take: 'Take a photo',
    device: 'From my phone',
    mine: 'My pictures',
    pick_title: 'Choose a picture',
    pick_empty: 'You have no pictures yet.',
    back: 'Back',
    remove: 'Remove',
    required: 'required',
    make: 'Make the video',
    buy: 'Buy credits',
    free: 'Free (admin)',
    credits: (n) => (n === 1 ? '1 credit' : `${n} credits`),
    confirm_title: 'Make this video?',
    confirm_text: (price, sec) => `${price ? TXT.credits(price) : 'No credits'} · ${sec} seconds. It usually takes about a minute and appears in My videos.`,
    confirm_yes: 'Yes, make it',
    started: 'Your video is being made.',
    need_pic: (n) => (n === 1 ? 'Add a picture first.' : `Add at least ${n} pictures first.`),
    need_headline: 'Write the headline first.',
    reading: 'Reading the picture…',
    not_pic: 'Please choose a picture file.',
    unavailable: 'Animate is not switched on yet. Please try again later.',
    changed: 'The price changed. Please check it and try again.',
    secs: (n) => `${n} s`,
  };

  const S = { opts: null, tpl: 'offer', palette: 'green', fields: {}, slots: [], idea: '', myPictures: null, planBusy: false, makeBusy: false };
  let hooks = {};
  let root = null;
  let previewTimer = null;
  let previewSeq = 0;
  let frameEl = null;
  let phoneEl = null;

  const tpl = () => S.opts.templates.find((t) => t.id === S.tpl);
  const slotsNeeded = () => tpl().photos.max;
  const usedSlots = () => S.slots.filter(Boolean).slice(0, slotsNeeded());
  const photoCount = () => usedSlots().length;
  const lengthNow = () => {
    const t = tpl();
    if (t.id === 'showcase') return 3 * Math.max(photoCount(), t.photos.min) + 3;
    return t.seconds[0];
  };

  // ---------- Live preview ----------
  function fitFrame() {
    if (!phoneEl || !frameEl) return;
    const w = phoneEl.clientWidth;
    if (w) frameEl.style.transform = `scale(${w / 1080})`;
  }
  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(drawPreview, 450);
  }
  async function drawPreview() {
    if (!frameEl) return;
    const seq = ++previewSeq;
    try {
      const r = await api('/api/animate/preview', {
        method: 'POST',
        body: { template: S.tpl, palette: S.palette, fields: S.fields, photos: usedSlots().map((s) => s.url) },
      });
      if (seq !== previewSeq || !frameEl) return;
      frameEl.srcdoc = r.html;
    } catch (e) { /* the preview is only a help */ }
  }
  function previewCard() {
    phoneEl = el('div', { class: 'an-phone' });
    frameEl = el('iframe', { class: 'an-frame', title: TXT.t_preview, tabindex: '-1', 'aria-hidden': 'true', width: '1080', height: '1920' });
    phoneEl.append(frameEl);
    requestAnimationFrame(() => { fitFrame(); drawPreview(); });
    return el('div', { class: 'an-side' }, el('h3', { class: 'vd-h an-h', text: TXT.t_preview }), phoneEl, el('p', { class: 'hint an-note', text: TXT.preview_hint }));
  }
  if (window.ResizeObserver) new ResizeObserver(() => fitFrame()).observe(document.documentElement);

  // ---------- Pictures ----------
  async function shrink(file) {
    if (!/^image\//.test(file.type)) throw new Error(TXT.not_pic);
    if (file.size <= 3 * 1024 * 1024 && /^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error(TXT.not_pic));
      im.src = URL.createObjectURL(file);
    });
    const scale = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(img.src);
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.9));
    return new File([blob], 'picture.jpg', { type: 'image/jpeg' });
  }
  async function takeFile(i, f) {
    UI.toast(TXT.reading);
    try {
      const file = await shrink(f);
      S.slots[i] = { file, url: URL.createObjectURL(file) };
      renderForm();
    } catch (err) { UI.toast(err.message); }
  }
  function addPicture(i) {
    UI.sheet((sheet, close) => {
      sheet.append(el('span', { class: 'lx-grab', 'aria-hidden': 'true' }), el('div', { class: 'lx-sh-title', dir: 'auto', text: `${TXT.pic} ${i + 1}` }));
      const fileRow = (label, camera) => {
        const f = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
        if (camera) f.setAttribute('capture', 'environment');
        f.addEventListener('change', () => { const file = f.files && f.files[0]; close(null); if (file) takeFile(i, file); });
        return el('label', { class: 'lx-row' }, el('span', { class: 'lx-row-t' }, el('span', { text: label })), f);
      };
      sheet.append(el('div', { class: 'lx-rows' },
        fileRow(TXT.take, true),
        fileRow(TXT.device, false),
        el('button', { type: 'button', class: 'lx-row', onclick: () => close('mine') }, el('span', { class: 'lx-row-t' }, el('span', { text: TXT.mine })))));
    }, TXT.pic).then((v) => { if (v === 'mine') renderPicker(i); });
  }
  async function renderPicker(i) {
    root.replaceChildren(el('div', { class: 'vd-pick-head' },
      el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => renderForm() }, el('span', { text: TXT.back })),
      el('h3', { class: 'vd-h', text: TXT.pick_title })));
    const grid = el('div', { class: 'vd-pick-grid' }, el('span', { class: 'vd-spin', 'aria-hidden': 'true' }));
    root.append(grid);
    root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    let list;
    try {
      if (!S.myPictures) S.myPictures = await api('/api/generations');
      list = S.myPictures;
    } catch (err) { UI.toast(err.message); renderForm(); return; }
    grid.replaceChildren();
    if (!list.length) grid.append(el('p', { class: 'hint', text: TXT.pick_empty }));
    list.forEach((g) => {
      grid.append(el('button', { type: 'button', class: 'vd-pick', onclick: () => { S.slots[i] = { gen: g.id, url: g.preview_url }; renderForm(); } },
        el('img', { src: g.preview_url, alt: '', loading: 'lazy' })));
    });
  }
  function slotView(i) {
    const item = S.slots[i];
    const title = `${TXT.pic} ${i + 1}`;
    if (item) {
      return el('div', { class: 'vd-slot vd-slot-full' },
        el('span', { class: 'vd-slot-title', text: title }),
        el('img', { class: 'vd-slot-img', src: item.url, alt: title }),
        el('button', { type: 'button', class: 'vd-slot-x', 'aria-label': `${TXT.remove} · ${title}`, text: '×', onclick: () => {
          if (item.file && item.url) URL.revokeObjectURL(item.url);
          S.slots.splice(i, 1);
          renderForm();
        } }));
    }
    return el('button', { type: 'button', class: 'vd-slot vd-slot-add', onclick: () => addPicture(i) },
      el('span', { class: 'vd-slot-title', text: title }),
      el('span', { class: 'vd-slot-plus', 'aria-hidden': 'true', text: '+' }),
      el('strong', { text: TXT.pic_add }),
      el('small', { text: TXT.pic_sub }));
  }
  function picturesSection() {
    const t = tpl();
    if (!t.photos.max) return null;
    const filled = S.slots.filter(Boolean).length;
    const shown = Math.min(t.photos.max, Math.max(t.photos.min, filled + 1));
    const tiles = [];
    // Filled slots keep their place; the first empty one comes right after them.
    const compact = S.slots.filter(Boolean);
    S.slots = compact;
    for (let i = 0; i < shown; i++) tiles.push(slotView(i));
    return el('section', { class: 'vd-sec' }, el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_pics })), el('div', { class: 'vd-slots' }, tiles));
  }

  // ---------- Words ----------
  async function fillForMe(btn, ta) {
    const idea = ta.value.trim();
    S.idea = idea;
    if (idea.length < 3) { UI.toast('Write your idea first.'); ta.focus(); return; }
    if (S.planBusy) return;
    S.planBusy = true; btn.disabled = true; btn.textContent = TXT.idea_busy;
    try {
      const r = await api('/api/animate/plan', { method: 'POST', body: { template: S.tpl, idea } });
      S.fields = { ...S.fields, ...r.fields };
      renderForm();
    } catch (err) {
      UI.toast(lt(err.message));
      btn.disabled = false; btn.textContent = TXT.idea_btn;
    } finally { S.planBusy = false; }
  }
  function ideaSection() {
    if (!S.opts.planner) return null;
    const ta = el('textarea', { class: 'input an-idea', rows: '2', maxlength: '400', dir: 'auto', placeholder: TXT.idea_ph, 'aria-label': TXT.t_idea });
    ta.value = S.idea;
    ta.addEventListener('input', () => { S.idea = ta.value; });
    const btn = el('button', { type: 'button', class: 'btn btn-ghost an-fill', text: TXT.idea_btn });
    btn.addEventListener('click', () => fillForMe(btn, ta));
    return el('section', { class: 'vd-sec' }, el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_idea })), ta,
      el('div', { class: 'an-fill-row' }, btn, el('small', { class: 'hint', text: TXT.idea_hint })));
  }
  function wordsSection() {
    const t = tpl();
    const rows = t.fields.map((name) => {
      const def = S.opts.fields[name];
      const input = el('input', { class: 'input', type: 'text', dir: 'auto', maxlength: String(def.max), placeholder: def.hint, 'data-field': name,
        autocomplete: 'off', 'aria-required': t.required.includes(name) ? 'true' : null });
      input.value = S.fields[name] || '';
      input.addEventListener('input', () => { S.fields[name] = input.value; schedulePreview(); });
      const label = el('span', { class: 'vd-field-label', text: def.label + (t.required.includes(name) ? ` (${TXT.required})` : '') });
      return el('label', { class: 'vd-field' }, label, input);
    });
    return el('section', { class: 'vd-sec' }, el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_words })), ...rows);
  }
  function colourSection() {
    const row = el('div', { class: 'an-colours', role: 'radiogroup', 'aria-label': TXT.t_colour });
    S.opts.palettes.forEach((p) => {
      row.append(el('button', {
        type: 'button', role: 'radio', class: 'an-sw', 'aria-checked': String(S.palette === p.id), title: p.name, 'aria-label': p.name,
        style: `--sw:${p.swatch}`,
        onclick: () => { S.palette = p.id; row.querySelectorAll('.an-sw').forEach((b) => b.setAttribute('aria-checked', String(b.title === p.name))); schedulePreview(); },
      }, el('span', { class: 'an-sw-dot' }), el('span', { class: 'an-sw-name', text: p.name })));
    });
    return el('section', { class: 'vd-sec' }, el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_colour })), row);
  }

  // ---------- Style cards, price bar, start ----------
  function styleCards() {
    const grid = el('div', { class: 'vd-kinds an-kinds', role: 'radiogroup', 'aria-label': TXT.t_template });
    S.opts.templates.forEach((t) => {
      grid.append(el('button', {
        type: 'button', role: 'radio', class: 'vd-kind', 'aria-checked': String(S.tpl === t.id),
        onclick: () => { if (S.tpl !== t.id) { S.tpl = t.id; renderForm(); } },
      }, el('strong', { text: t.name }), el('small', { text: t.seconds.length > 1 ? `${t.seconds[0]}-${t.seconds[t.seconds.length - 1]} s` : `${t.seconds[0]} s` })));
    });
    return el('section', { class: 'vd-sec' }, el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_template })), grid, el('p', { class: 'hint an-blurb', text: tpl().blurb }));
  }
  function problem() {
    const t = tpl();
    if (photoCount() < t.photos.min) return TXT.need_pic(t.photos.min);
    if (!(S.fields.headline || '').trim()) return TXT.need_headline;
    return '';
  }
  function barView() {
    const price = S.opts.price;
    const have = hooks.getCredits();
    const short = price > have;
    const priceBox = el('div', { class: 'vd-price' },
      el('strong', { text: S.opts.admin ? TXT.free : TXT.credits(price) }),
      el('span', { class: 'hint', text: `${TXT.secs(lengthNow())} · 9:16` }));
    const go = el('button', { type: 'button', class: 'btn btn-primary vd-go', text: short ? TXT.buy : TXT.make });
    go.addEventListener('click', () => {
      if (short) { location.href = 'buy.html'; return; }
      const p = problem();
      if (p) { UI.toast(lt(p)); const first = root.querySelector('[data-field="headline"]'); if (first && p === TXT.need_headline) first.focus(); return; }
      confirmStart(go);
    });
    return el('div', { class: 'vd-bar' }, el('div', { class: 'vd-bar-price' }, priceBox), go);
  }
  async function confirmStart(go) {
    if (S.makeBusy) return;
    const ok = await UI.confirm({ title: lt(TXT.confirm_title), text: lt(TXT.confirm_text(S.opts.price, lengthNow())), yes: TXT.confirm_yes });
    if (!ok) return;
    S.makeBusy = true; go.disabled = true; go.textContent = '…';
    const form = new FormData();
    form.append('template', S.tpl);
    form.append('palette', S.palette);
    const t = tpl();
    form.append('fields', JSON.stringify(Object.fromEntries(t.fields.map((n) => [n, (S.fields[n] || '').trim()]))));
    form.append('credits', String(S.opts.price));
    usedSlots().forEach((item, i) => {
      if (item.file) form.append('img' + i, item.file, item.file.name || 'picture.jpg');
      else if (item.gen) form.append('img' + i + '_gen', item.gen);
    });
    try {
      const r = await api('/api/animate', { method: 'POST', form });
      hooks.setCredits(r.credits);
      if (window.LamsaVideo && LamsaVideo.added) LamsaVideo.added(r.video);
      UI.toast(lt(TXT.started));
      if (hooks.onStarted) hooks.onStarted();
    } catch (err) {
      if (err.status === 409) { try { S.opts = await api('/api/animate/options'); } catch (e) { /* keep the old numbers */ } UI.toast(lt(TXT.changed)); }
      else UI.toast(lt(err.message));
    } finally {
      S.makeBusy = false;
      renderForm();
    }
  }

  // ---------- The whole tab ----------
  function renderForm() {
    if (!S.opts) return;
    clearTimeout(previewTimer);
    frameEl = null; phoneEl = null;
    if (!S.opts.available) {
      root.replaceChildren(el('p', { class: 'hint', text: TXT.unavailable }));
      return;
    }
    const keepScroll = window.scrollY;
    const main = el('div', { class: 'an-main' }, ideaSection(), picturesSection(), wordsSection(), colourSection());
    root.replaceChildren(
      el('p', { class: 'hint an-intro', text: TXT.intro }),
      styleCards(),
      el('div', { class: 'an-grid' }, main, previewCard()),
      barView());
    if (document.activeElement === document.body) window.scrollTo({ top: keepScroll });
  }

  window.LamsaAnimate = {
    TXT,
    async init(panel, h) {
      root = panel; hooks = h || {};
      try {
        S.opts = await api('/api/animate/options');
      } catch (err) {
        return false;   // this account cannot use Animate: no tab
      }
      renderForm();
      return true;
    },
    // Credits changed somewhere else (a video was made or refunded): redraw the price bar.
    creditsChanged() { if (S.opts && S.opts.available && root && !root.hidden) { const old = root.querySelector('.vd-bar'); if (old) old.replaceWith(barView()); } },
    tabChanged(on) { if (on) { fitFrame(); drawPreview(); } },
  };
})();
