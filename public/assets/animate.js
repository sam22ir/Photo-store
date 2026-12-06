// Animate: the customer describes the video in a few words, optionally adds pictures, and chooses how long it is and what
// shape. Claude writes the words and picks the colours from the description; the number of pictures decides the design.
// A live preview shows the result; the phone then draws the video and uploads the MP4 (animate-canvas.js, animate-encode.js).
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
    intro: 'Describe the video you want. Add pictures if you have them, then choose how long it is and what shape.',
    t_prompt: 'Your video',
    prompt_ph: 'Example: summer perfume, 20% off, free delivery to all wilayas. Call 0555 00 00 00',
    prompt_hint: 'Say what it is about, the offer, and a phone number if you want one shown. Arabic, French or English.',
    t_pics: 'Pictures (optional)',
    pics_hint: 'No picture: words on a colour. One picture: an offer. Two to four: a slideshow with a price card.',
    t_length: 'Length',
    t_ratio: 'Shape',
    write: 'Write my video',
    write_again: 'Write again',
    writing: 'Writing…',
    stale: 'You changed something. Tap “Write my video” to update the preview.',
    need_prompt: 'Describe your video first.',
    need_write: 'Tap “Write my video” first.',
    t_words: 'Words',
    length_off: 'A short video cannot show this many pictures.',
    preview_sample: 'This is a sample. Tap “Write my video” to see yours.',
    plan_failed: 'Could not write the words this time. You can write them yourself under “Edit words”.',
    t_preview: 'Preview',
    preview_hint: 'This is how your video will look. It plays again and again.',
    edit_words: 'Edit words',
    t_colour: 'Colour',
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
    confirm_text: (price, sec, shape, onPhone) => `${price ? TXT.credits(price) : 'No credits'} · ${sec} seconds · ${shape}. ${onPhone ? 'Your phone makes it in about a minute. Keep this page open.' : 'It usually takes about a minute and appears in My videos.'}`,
    confirm_yes: 'Yes, make it',
    started: 'Your video is being made.',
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

  const MAX_PICS = 4;
  // idea: what the customer typed. planned: Claude wrote the words; planFor / planTpl: the description and the design they were
  // written for. edit: the "Edit words" box is open.
  const S = { opts: null, palette: 'green', fields: {}, slots: [], idea: '', ratio: '9:16', seconds: 10, planned: false, planFor: '', planTpl: '',
    edit: false, myPictures: null, planBusy: false, makeBusy: false, phone: false };
  let hooks = {};
  let root = null;
  let previewTimer = null;
  let canvasEl = null;

  const usedSlots = () => S.slots.filter(Boolean).slice(0, MAX_PICS);
  const photoCount = () => usedSlots().length;
  // The design follows the pictures (the same rule as the server's templateFor).
  const tplId = () => { const n = photoCount(); return n <= 0 ? 'title' : n === 1 ? 'offer' : 'showcase'; };
  const tpl = () => S.opts.templates.find((t) => t.id === tplId());
  // The render server only makes 9:16 at the design's own length; a phone makes what the customer picked.
  const choosable = () => S.phone;
  const ratioInfo = () => S.opts.ratios.find((r) => r.id === S.ratio) || S.opts.ratios[0];
  const lengthNow = () => {
    if (S.phone) return S.seconds;
    const t = tpl();
    return t.id === 'showcase' ? 3 * Math.max(photoCount(), t.photos.min) + 3 : t.seconds[0];
  };
  const hasWords = () => !!String(S.fields.headline || '').trim();
  // Claude wrote the words for one description and one design; they are out of date when either changes.
  const isStale = () => S.planned && (S.idea.trim() !== S.planFor || S.planTpl !== tplId());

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
  // The render server only makes 9:16 at the design's own length; a phone makes what the customer picked.
  const shapeNow = () => (S.phone ? S.ratio : '9:16');
  const secondsNow = () => (S.phone ? S.seconds : undefined);
  const sceneSpec = (images, preview) => ({ template: tplId(), palette: palette(), sizes: S.opts.sizes, images, fields: words(preview), ratio: shapeNow(), seconds: secondsNow() });

  async function rebuildPreview() {
    const seq = ++PV.seq;
    let images = [];
    try { images = await Promise.all(usedSlots().map((s) => loadImg(s.url))); } catch (e) { images = []; }
    await window.LamsaAnimateCanvas.loadFonts(FONTS);
    if (seq !== PV.seq || !PV.on) return;
    try {
      PV.scene = window.LamsaAnimateCanvas.build(sceneSpec(images, true));
      PV.start = performance.now();
    } catch (e) { /* keep the picture that is showing */ }
  }
  // The preview box has the shape of the chosen video.
  function sizeCanvas() {
    if (!canvasEl) return;
    const r = S.opts.ratios.find((x) => x.id === shapeNow()) || S.opts.ratios[0];
    const k = 540 / Math.min(r.width, r.height);
    canvasEl.width = Math.round(r.width * k);
    canvasEl.height = Math.round(r.height * k);
    const box = canvasEl.parentNode;
    if (box) { box.dataset.ratio = r.id; box.style.setProperty('--ar', `${r.width} / ${r.height}`); }
  }
  function startPreview() {
    stopPreview();
    if (!canvasEl || !window.LamsaAnimateCanvas) return;
    PV.ctx = canvasEl.getContext('2d', { alpha: false });
    PV.on = true;
    const mine = canvasEl;
    const tick = () => {
      if (!PV.on || mine !== canvasEl || !mine.isConnected) { PV.on = false; return; }
      if (PV.scene && !document.hidden) PV.scene.draw(PV.ctx, ((performance.now() - PV.start) / 1000) % PV.scene.seconds, mine.width / PV.scene.W);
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
  let noteEl = null;
  const noteText = () => (hasWords() ? TXT.preview_hint : TXT.preview_sample);
  function previewCard() {
    canvasEl = el('canvas', { class: 'an-canvas', 'aria-hidden': 'true' });
    const phoneBox = el('div', { class: 'an-phone' }, canvasEl);
    sizeCanvas();
    noteEl = el('p', { class: 'hint an-note', text: noteText() });
    requestAnimationFrame(startPreview);
    return el('div', { class: 'an-side' }, el('h3', { class: 'vd-h an-h', text: TXT.t_preview }), phoneBox, noteEl);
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
  // The pictures changed: the design may change with them, and a short video may no longer fit them all.
  function picturesChanged() {
    if (!lengthOk(S.seconds)) S.seconds = S.opts.defaults.seconds;
    renderForm();
  }
  async function takeFile(i, f) {
    UI.toast(TXT.reading);
    try {
      const file = await shrink(f);
      S.slots[i] = { file, url: URL.createObjectURL(file) };
      picturesChanged();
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
      grid.append(el('button', { type: 'button', class: 'vd-pick', onclick: () => { S.slots[i] = { gen: g.id, url: g.preview_url, full: g.output_url }; picturesChanged(); } },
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
          picturesChanged();
        } }));
    }
    return el('button', { type: 'button', class: 'vd-slot vd-slot-add', onclick: () => addPicture(i) },
      el('span', { class: 'vd-slot-title', text: title }),
      el('span', { class: 'vd-slot-plus', 'aria-hidden': 'true', text: '+' }),
      el('strong', { text: TXT.pic_add }),
      el('small', { text: TXT.pic_sub }));
  }
  function picturesSection() {
    S.slots = S.slots.filter(Boolean);   // filled ones keep their order; the empty tile comes right after them
    const filled = S.slots.length;
    const tiles = [];
    for (let i = 0; i < Math.min(MAX_PICS, filled + 1); i++) tiles.push(slotView(i));
    return el('section', { class: 'vd-sec' },
      el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_pics })),
      el('div', { class: 'vd-slots' }, tiles),
      el('p', { class: 'hint an-blurb', text: TXT.pics_hint }));
  }

  // ---------- Length and shape ----------
  // A slideshow gives each picture a share of the length; below this many seconds a picture goes by too fast to see.
  const MIN_SLIDE = 1.5;
  function lengthOk(sec) {
    if (tplId() !== 'showcase') return true;
    const card = Math.max(2.4, Math.min(3, sec * 0.25));
    return (sec - card) / photoCount() >= MIN_SLIDE;
  }
  function chipRow(label, items, current, pick) {
    const row = el('div', { class: 'an-chips', role: 'radiogroup', 'aria-label': label });
    items.forEach((it) => {
      const b = el('button', { type: 'button', role: 'radio', class: 'an-chip', 'aria-checked': String(current === it.id), disabled: it.disabled },
        it.shape ? el('span', { class: 'an-chip-shape', style: `--ar:${it.shape}`, 'aria-hidden': 'true' }) : null,
        el('span', { text: it.text }));
      b.addEventListener('click', () => pick(it.id));
      row.append(b);
    });
    return row;
  }
  function lengthSection() {
    const items = S.opts.lengths.map((n) => ({ id: n, text: TXT.secs(n), disabled: !lengthOk(n) }));
    const off = items.some((it) => it.disabled);
    return el('section', { class: 'vd-sec', 'data-sec': 'length' }, el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_length })),
      chipRow(TXT.t_length, items, S.seconds, (n) => { S.seconds = n; refreshOptions(); }),
      off ? el('p', { class: 'hint an-blurb', text: TXT.length_off }) : null);
  }
  function shapeSection() {
    const items = S.opts.ratios.map((r) => ({ id: r.id, text: `${r.name} ${r.id}`, shape: `${r.width} / ${r.height}` }));
    return el('section', { class: 'vd-sec', 'data-sec': 'shape' }, el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_ratio })),
      chipRow(TXT.t_ratio, items, S.ratio, (id) => { S.ratio = id; refreshOptions(); }));
  }
  // A length or shape was chosen: redraw the two rows, the preview and the price line, nothing else.
  function refreshOptions() {
    ['length', 'shape'].forEach((name) => {
      const old = root.querySelector(`[data-sec="${name}"]`);
      if (old) old.replaceWith(name === 'length' ? lengthSection() : shapeSection());
    });
    sizeCanvas();
    if (PV.on) rebuildPreview();
    const bar = root.querySelector('.vd-bar');
    if (bar) bar.replaceWith(barView());
  }

  // ---------- Words ----------
  async function writeVideo(btn, ta) {
    const idea = ta.value.trim();
    S.idea = idea;
    if ([...idea].length < 3) { UI.toast(lt(TXT.need_prompt)); ta.focus(); return; }
    if (S.planBusy) return;
    S.planBusy = true; btn.disabled = true; btn.textContent = TXT.writing;
    try {
      const r = await api('/api/animate/plan', { method: 'POST', body: { idea, photos: photoCount() } });
      S.fields = { ...r.fields };
      if (S.opts.palettes.some((p) => p.id === r.palette)) S.palette = r.palette;
      S.planned = true; S.planFor = idea; S.planTpl = r.template || tplId();
      renderForm();
      const side = root.querySelector('.an-side');
      if (side) side.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) {
      UI.toast(lt(err.message || TXT.plan_failed));
      S.edit = true;   // let the customer write the words by hand
      renderForm();
    } finally { S.planBusy = false; }
  }
  function promptSection() {
    const ta = el('textarea', { class: 'input an-idea', rows: '3', maxlength: '500', dir: 'auto', placeholder: TXT.prompt_ph, 'aria-label': TXT.t_prompt });
    ta.value = S.idea;
    const stale = el('p', { class: 'hint an-stale', role: 'status', text: TXT.stale });
    stale.hidden = !isStale();
    ta.addEventListener('input', () => { S.idea = ta.value; stale.hidden = !isStale(); });
    const btn = el('button', { type: 'button', class: `btn ${hasWords() ? 'btn-ghost' : 'btn-primary'} an-write`, text: hasWords() ? TXT.write_again : TXT.write });
    btn.addEventListener('click', () => writeVideo(btn, ta));
    return {
      box: el('section', { class: 'vd-sec' }, el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_prompt })), ta,
        el('p', { class: 'hint an-blurb', text: TXT.prompt_hint })),
      write: el('div', { class: 'vd-sec an-write-row' }, btn, stale),
    };
  }
  function wordsFields() {
    const t = tpl();
    return t.fields.map((name) => {
      const def = S.opts.fields[name];
      const input = el('input', { class: 'input', type: 'text', dir: 'auto', maxlength: String(def.max), placeholder: def.hint, 'data-field': name,
        autocomplete: 'off', 'aria-required': t.required.includes(name) ? 'true' : null });
      input.value = S.fields[name] || '';
      input.addEventListener('input', () => {
        S.fields[name] = input.value;
        if (noteEl) noteEl.textContent = noteText();
        schedulePreview();
      });
      const label = el('span', { class: 'vd-field-label', text: def.label + (t.required.includes(name) ? ` (${TXT.required})` : '') });
      return el('label', { class: 'vd-field', 'data-name': name }, label, input);
    });
  }
  function colourRow() {
    const row = el('div', { class: 'an-colours', role: 'radiogroup', 'aria-label': TXT.t_colour });
    S.opts.palettes.forEach((p) => {
      row.append(el('button', {
        type: 'button', role: 'radio', class: 'an-sw', 'aria-checked': String(S.palette === p.id), title: p.name, 'aria-label': p.name,
        style: `--sw:${p.swatch}`,
        onclick: () => { S.palette = p.id; row.querySelectorAll('.an-sw').forEach((b) => b.setAttribute('aria-checked', String(b.title === p.name))); schedulePreview(); },
      }, el('span', { class: 'an-sw-dot' }), el('span', { class: 'an-sw-name', text: p.name })));
    });
    return row;
  }
  // The words and the colour, for the customer who wants to change what Claude wrote: behind a small "Edit words" link.
  function editWords() {
    if (!S.opts.planner) {
      // Nothing writes the words here, so the customer does.
      return el('section', { class: 'vd-sec an-edit-open' }, el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_words })), ...wordsFields(),
        el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_colour })), colourRow());
    }
    if (!hasWords() && !S.edit) return null;
    const box = el('details', { class: 'an-edit' }, el('summary', { text: TXT.edit_words }),
      el('div', { class: 'an-edit-body' }, ...wordsFields(), el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_colour })), colourRow()));
    box.open = !!S.edit;
    box.addEventListener('toggle', () => { S.edit = box.open; });
    return box;
  }

  // ---------- Price bar, start ----------
  function problem() {
    if (hasWords()) return '';
    return S.opts.planner && !S.edit ? TXT.need_write : TXT.need_headline;
  }
  function barView() {
    const price = S.opts.price;
    const have = hooks.getCredits();
    const short = price > have;
    const priceBox = el('div', { class: 'vd-price' },
      el('strong', { text: S.opts.admin ? TXT.free : TXT.credits(price) }),
      el('span', { class: 'hint', text: `${TXT.secs(lengthNow())} · ${shapeNow()}` }));
    const go = el('button', { type: 'button', class: 'btn btn-primary vd-go', text: short ? TXT.buy : TXT.make });
    if (!S.phone && !S.opts.server) go.disabled = true;
    go.addEventListener('click', () => {
      if (short) { location.href = 'buy.html'; return; }
      const p = problem();
      if (p) {
        UI.toast(lt(p));
        const first = root.querySelector('[data-field="headline"]');
        if (first && p === TXT.need_headline) first.focus();
        return;
      }
      confirmStart(go);
    });
    return el('div', { class: 'vd-bar' }, el('div', { class: 'vd-bar-price' }, priceBox), go);
  }
  async function confirmStart(go) {
    if (S.makeBusy) return;
    const r = ratioInfo();
    const shape = S.phone ? `${r.name} ${r.id}` : '9:16';
    const ok = await UI.confirm({ title: lt(TXT.confirm_title), text: lt(TXT.confirm_text(S.opts.price, lengthNow(), shape, S.phone)), yes: TXT.confirm_yes });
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
    form.append('template', tplId());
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
    form.append('ratio', S.ratio);
    form.append('seconds', String(S.seconds));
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
      const scene = window.LamsaAnimateCanvas.build({ ...sceneSpec(images, false), fields });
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
    const prompt = S.opts.planner ? promptSection() : null;
    const main = el('div', { class: 'an-main' },
      prompt && prompt.box,
      picturesSection(),
      choosable() ? lengthSection() : null,
      choosable() ? shapeSection() : null,
      prompt && prompt.write);
    // replaceChildren turns a null into the text "null", so empty parts are left out first.
    root.replaceChildren(...[
      el('p', { class: 'hint an-intro', text: TXT.intro }),
      S.phone || S.opts.server ? null : el('p', { class: 'hint an-warn', role: 'alert', text: TXT.no_support }),
      el('div', { class: 'an-grid' }, main, previewCard()),
      editWords(),
      barView(),
    ].filter(Boolean));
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
      S.ratio = S.opts.defaults.ratio; S.seconds = S.opts.defaults.seconds;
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
