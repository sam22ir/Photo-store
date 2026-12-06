// Animate: the customer picks a template, adds a few words (or has Claude write them from one line) and pictures,
// watches a live preview, and the phone draws the video and uploads the MP4 (animate-canvas.js, animate-encode.js).
// Lives in the "Animate" tab of the video studio.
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
    preview_hint: 'This is how your video will look. It plays again and again.',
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
    confirm_text: (price, sec, onPhone) => `${price ? TXT.credits(price) : 'No credits'} · ${sec} seconds. ${onPhone ? 'Your phone makes it in about a minute. Keep this page open.' : 'It usually takes about a minute and appears in My videos.'}`,
    confirm_yes: 'Yes, make it',
    started: 'Your video is being made.',
    need_pic: (n) => (n === 1 ? 'Add a picture first.' : `Add at least ${n} pictures first.`),
    need_headline: 'Write the headline first.',
    reading: 'Reading the picture…',
    not_pic: 'Please choose a picture file.',
    unavailable: 'Animate is not switched on yet. Please try again later.',
    no_support: 'This browser cannot make videos. Please open Lamsa in the latest Chrome or Safari.',
    making_title: 'Making your video',
    making_keep: 'Keep this page open and the screen on until it is done.',
    step_pics: 'Opening your pictures…',
    step_draw: 'Drawing your video…',
    step_send: 'Saving your video…',
    cancel: 'Cancel',
    cancelled: 'Cancelled. Your credits were given back.',
    failed: 'The video could not be made on this phone. Your credits were given back. Please try again.',
    failed_offline: 'The connection was lost. Your credits will be given back in a few minutes if the video was not saved.',
    maybe_ready: 'Your video may already be saved. Please check My videos.',
    ready: 'Your video is ready.',
    pic_fail: 'A picture could not be opened. Please choose it again.',
    changed: 'The price changed. Please check it and try again.',
    secs: (n) => `${n} s`,
  };

  const S = { opts: null, tpl: 'offer', palette: 'green', fields: {}, slots: [], idea: '', myPictures: null, planBusy: false, makeBusy: false, phone: false };
  let hooks = {};
  let root = null;
  let previewTimer = null;
  let canvasEl = null;

  const tpl = () => S.opts.templates.find((t) => t.id === S.tpl);
  const slotsNeeded = () => tpl().photos.max;
  const usedSlots = () => S.slots.filter(Boolean).slice(0, slotsNeeded());
  const photoCount = () => usedSlots().length;
  const lengthNow = () => {
    const t = tpl();
    if (t.id === 'showcase') return 3 * Math.max(photoCount(), t.photos.min) + 3;
    return t.seconds[0];
  };

  // ---------- Text, the same cleaning as the server ----------
  const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F‎‏‪-‮⁦-⁩]/g;
  const PHONE = /^[0-9+\-().\s@_a-zA-Z٠-٩]+$/;
  const cleanText = (v, max) => [...String(v == null ? '' : v).replace(CONTROL, '').replace(/\s+/g, ' ').trim()].slice(0, max).join('');
  // The words for the video. For the preview, empty required fields show the example text.
  function words(forPreview) {
    const t = tpl();
    const out = {};
    for (const name of t.fields) out[name] = cleanText(S.fields[name], S.opts.fields[name].max);
    if (out.phone && !PHONE.test(out.phone)) out.phone = '';
    if (out.badge_label && !out.badge) out.badge_label = '';
    if (forPreview) for (const name of t.required) if (!out[name]) out[name] = S.opts.fields[name].hint;
    return out;
  }
  const palette = () => S.opts.palettes.find((p) => p.id === S.palette) || S.opts.palettes[0];

  // ---------- Pictures as images ----------
  const imgCache = new Map();
  function loadImg(url) {
    if (!imgCache.has(url)) {
      imgCache.set(url, new Promise((resolve, reject) => {
        const im = new Image();
        im.decoding = 'async';
        im.onload = () => resolve(im);
        im.onerror = () => { imgCache.delete(url); reject(new Error(TXT.pic_fail)); };
        im.src = url;
      }));
    }
    return imgCache.get(url);
  }

  // ---------- Live preview: the same drawing code as the real video ----------
  const PV = { ctx: null, scene: null, start: 0, raf: 0, on: false, seq: 0 };
  const FONTS = '/assets/animate/';
  async function rebuildPreview() {
    const seq = ++PV.seq;
    let images = [];
    try { images = await Promise.all(usedSlots().map((s) => loadImg(s.url))); } catch (e) { images = []; }
    await window.LamsaAnimateCanvas.loadFonts(FONTS);
    if (seq !== PV.seq || !PV.on) return;
    try {
      PV.scene = window.LamsaAnimateCanvas.build({ template: S.tpl, palette: palette(), sizes: S.opts.sizes, images, fields: words(true) });
      PV.start = performance.now();
    } catch (e) { /* keep the picture that is showing */ }
  }
  function startPreview() {
    stopPreview();
    if (!canvasEl || !window.LamsaAnimateCanvas) return;
    PV.ctx = canvasEl.getContext('2d', { alpha: false });
    PV.on = true;
    const mine = canvasEl;
    const tick = () => {
      if (!PV.on || mine !== canvasEl || !mine.isConnected) { PV.on = false; return; }
      if (PV.scene && !document.hidden) PV.scene.draw(PV.ctx, ((performance.now() - PV.start) / 1000) % PV.scene.seconds, mine.width / 1080);
      PV.raf = requestAnimationFrame(tick);
    };
    PV.raf = requestAnimationFrame(tick);
    rebuildPreview();
  }
  function stopPreview() { PV.on = false; PV.seq++; cancelAnimationFrame(PV.raf); }
  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => { if (PV.on) rebuildPreview(); }, 150);
  }
  function previewCard() {
    canvasEl = el('canvas', { class: 'an-canvas', width: '540', height: '960', 'aria-hidden': 'true' });
    const phoneBox = el('div', { class: 'an-phone' }, canvasEl);
    requestAnimationFrame(startPreview);
    return el('div', { class: 'an-side' }, el('h3', { class: 'vd-h an-h', text: TXT.t_preview }), phoneBox, el('p', { class: 'hint an-note', text: TXT.preview_hint }));
  }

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
      grid.append(el('button', { type: 'button', class: 'vd-pick', onclick: () => { S.slots[i] = { gen: g.id, url: g.preview_url, full: g.output_url }; renderForm(); } },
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
          if (item.file && item.url) { URL.revokeObjectURL(item.url); imgCache.delete(item.url); }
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
    if (!S.phone && !S.opts.server) go.disabled = true;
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
    const ok = await UI.confirm({ title: lt(TXT.confirm_title), text: lt(TXT.confirm_text(S.opts.price, lengthNow(), S.phone)), yes: TXT.confirm_yes });
    if (!ok) return;
    S.makeBusy = true; go.disabled = true; go.textContent = '…';
    try {
      if (S.phone) await makeOnPhone();
      else await makeOnServer();
    } catch (err) {
      if (err.status === 409) { try { S.opts = await api('/api/animate/options'); } catch (e) { /* keep the old numbers */ } UI.toast(lt(TXT.changed)); }
      else UI.toast(lt(err.message));
    } finally {
      S.makeBusy = false;
      renderForm();
    }
  }

  function startForm() {
    const form = new FormData();
    form.append('template', S.tpl);
    form.append('palette', S.palette);
    form.append('fields', JSON.stringify(words(false)));
    form.append('credits', String(S.opts.price));
    return form;
  }

  // The render server draws it (used only when this phone cannot): pictures go up, the video is ready in My videos later.
  async function makeOnServer() {
    const form = startForm();
    usedSlots().forEach((item, i) => {
      if (item.file) form.append('img' + i, item.file, item.file.name || 'picture.jpg');
      else if (item.gen) form.append('img' + i + '_gen', item.gen);
    });
    const r = await api('/api/animate', { method: 'POST', form });
    hooks.setCredits(r.credits);
    if (window.LamsaVideo && LamsaVideo.added) LamsaVideo.added(r.video);
    UI.toast(lt(TXT.started));
    if (hooks.onStarted) hooks.onStarted();
  }

  // The progress box that covers the page while the phone draws the video.
  function progressView() {
    const fill = el('span', { class: 'an-bar-fill' });
    const bar = el('div', { class: 'an-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, fill);
    const step = el('p', { class: 'an-r-step', 'aria-live': 'polite', text: '' });
    const cancel = el('button', { type: 'button', class: 'btn btn-ghost', text: TXT.cancel });
    const box = el('div', { class: 'an-render', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': TXT.making_title },
      el('div', { class: 'an-r-card', dir: 'auto' }, el('h3', { class: 'an-r-title', text: TXT.making_title }), step, bar,
        el('p', { class: 'hint', text: TXT.making_keep }), cancel));
    document.body.append(box);
    cancel.focus();
    return {
      cancel,
      set(text, p) {
        step.textContent = text;
        const pct = Math.max(0, Math.min(100, Math.round(p * 100)));
        fill.style.width = `${pct}%`;
        bar.setAttribute('aria-valuenow', String(pct));
      },
      close() { box.remove(); },
    };
  }

  // Sends the finished file. A bad mobile connection is retried; anything else the server says is final.
  async function sendFile(id, blob, ms, onProgress, signal) {
    let last;
    for (let attempt = 0; attempt < 3; attempt++) {
      try { return await LamsaAnimateEncode.upload(`/api/animate/${id}/file`, blob, onProgress, signal, { 'X-Render-Ms': ms }); } catch (err) {
        last = err;
        if (!err.network) throw err;
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
    throw last;
  }

  // The phone draws the video and uploads it. The credits are taken when it starts and given back if anything goes wrong.
  async function makeOnPhone() {
    const items = usedSlots();
    const fields = words(false);
    const form = startForm();
    form.append('render', 'phone');
    form.append('photos', String(items.length));
    const r = await api('/api/animate', { method: 'POST', form });
    hooks.setCredits(r.credits);
    const id = r.video.id;
    stopPreview();
    const ui = progressView();
    const stop = new AbortController();
    ui.cancel.addEventListener('click', () => stop.abort());
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    let saved = null;
    try {
      ui.set(TXT.step_pics, 0.02);
      const images = await Promise.all(items.map((it) => loadImg(it.full || it.url)));
      await window.LamsaAnimateCanvas.loadFonts(FONTS);
      const scene = window.LamsaAnimateCanvas.build({ template: S.tpl, palette: palette(), sizes: S.opts.sizes, images, fields });
      ui.set(TXT.step_draw, 0.05);
      const made = await LamsaAnimateEncode.make(scene, { signal: stop.signal, onProgress: (p) => ui.set(TXT.step_draw, 0.05 + 0.85 * p) });
      const still = await LamsaAnimateEncode.poster(scene);
      ui.set(TXT.step_send, 0.9);
      saved = await sendFile(id, made.blob, made.ms, (p) => ui.set(TXT.step_send, 0.9 + 0.1 * p), stop.signal);
      // The little picture for "My videos". The video is already saved, so a failure here changes nothing (the tile then shows the video's first frame).
      if (still) {
        try {
          const sent = await Promise.race([
            LamsaAnimateEncode.upload(`/api/animate/${id}/poster`, still, null, stop.signal),
            new Promise((resolve) => setTimeout(() => resolve(null), 15000)),
          ]);
          if (sent && sent.video) saved.video = sent.video;
        } catch (e) { /* ignore */ }
      }
    } catch (err) {
      const cancelled = !!(err && err.name === 'AbortError');
      let message = cancelled ? TXT.cancelled : TXT.failed;
      try {
        const res = await api(`/api/animate/${id}/fail`, { method: 'POST', body: { cancelled, reason: String((err && err.message) || err) } });
        hooks.setCredits(res.credits);
      } catch (e2) {
        if (e2.status === 409) { message = TXT.maybe_ready; if (hooks.onStarted) hooks.onStarted(); } else message = TXT.failed_offline;
      }
      UI.toast(lt(message));
    } finally {
      window.removeEventListener('beforeunload', warn);
      ui.close();
    }
    if (saved) {
      hooks.setCredits(saved.credits);
      if (window.LamsaVideo && LamsaVideo.added) LamsaVideo.added(saved.video);
      UI.toast(lt(TXT.ready));
      if (hooks.onStarted) hooks.onStarted();
    }
  }

  // ---------- The whole tab ----------
  function renderForm() {
    if (!S.opts) return;
    clearTimeout(previewTimer);
    stopPreview();
    canvasEl = null;
    if (!S.opts.available) {
      root.replaceChildren(el('p', { class: 'hint', text: TXT.unavailable }));
      return;
    }
    const keepScroll = window.scrollY;
    const main = el('div', { class: 'an-main' }, ideaSection(), picturesSection(), wordsSection(), colourSection());
    root.replaceChildren(
      el('p', { class: 'hint an-intro', text: TXT.intro }),
      S.phone || S.opts.server ? null : el('p', { class: 'hint an-warn', role: 'alert', text: TXT.no_support }),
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
      // Can this phone draw and encode the video itself? (Needs the page's own H.264 encoder.)
      try { S.phone = !!(window.LamsaAnimateEncode && window.LamsaAnimateCanvas && await LamsaAnimateEncode.supported()); } catch (e) { S.phone = false; }
      renderForm();
      return true;
    },
    // Credits changed somewhere else (a video was made or refunded): redraw the price bar.
    creditsChanged() { if (S.opts && S.opts.available && root && !root.hidden) { const old = root.querySelector('.vd-bar'); if (old) old.replaceWith(barView()); } },
    tabChanged(on) { if (on) startPreview(); else stopPreview(); },
  };
})();
