// Animate: the customer describes a video (and adds pictures); Claude writes the whole video from scratch: the story, the words,
// the motion. The phone plays it as a live preview, the customer asks for changes in a chat, and when they like it the phone
// records the video and uploads the MP4 (animate-movie.js draws it, animate-encode.js records it). No templates.
// Lives in the "Animate" tab of the video studio.
// English only for now (the tab is admin/beta only); every string is in TXT so it can be translated later.
(function () {
  'use strict';
  const UI = window.LamsaUI;
  const el = UI.el;

  // The page may be Arabic (right to left): keep each English sentence in one piece so punctuation stays at its end.
  const lt = (s) => `⁦${s}⁩`;
  const TXT = {
    tab: 'Animate',
    intro: 'Describe the video you want. Claude writes it for you: the story, the words and the motion. Then tell Claude what to change.',
    t_prompt: 'Your video',
    prompt_ph: 'Example: a 10 second ad for my perfume shop. Summer offer -20%, free delivery to all wilayas, call 0555 00 00 00. In Darija.',
    prompt_hint: 'Say what it is for, the offer, the language and the mood. Give a phone number or handle if you want it shown.',
    t_pics: 'Pictures and screenshots (optional)',
    pics_hint: 'Claude can show them in a phone, as before and after, or behind the words. Tell Claude what they are.',
    t_length: 'Length',
    t_ratio: 'Shape',
    write: 'Write my video',
    writing: 'Writing…',
    need_prompt: 'Describe your video first.',
    t_preview: 'Preview',
    play: 'Play',
    pause: 'Pause',
    preview_hint: 'Tap the picture to pause. Drag the line to look at any moment.',
    preview_failed: 'The preview could not be drawn. Try asking Claude to change something.',
    t_chat: 'Ask Claude to change something',
    chat_ph: 'Example: use blue, add the price',
    send: 'Send',
    me: 'You',
    claude: 'Claude',
    status: ['Reading your idea…', 'Planning the story…', 'Choosing colours and pictures…', 'Designing the scenes…', 'Timing the motion…', 'Checking every word…', 'Almost there…'],
    quick: [
      ['Fewer words', 'Use fewer words on every screen.'],
      ['More energy', 'Make it more energetic: faster, bolder and with more movement.'],
      ['Other colours', 'Change the colours to a different palette that still suits my business.'],
      ['New opening', 'Write a stronger, different first scene.'],
      ['Stronger ending', 'Make the last scene a stronger call to action.'],
    ],
    undo: 'Undo last change',
    undone: 'Done, I went back one step.',
    again: 'Start over',
    again_title: 'Start again?',
    again_text: 'Your video and this chat will be cleared.',
    again_yes: 'Start over',
    shape_ask: (name, id) => `Make the video ${name} (${id}). Keep the same story, words and colours, and arrange everything for this shape.`,
    length_ask: (n) => `Make the video ${n} seconds long. Keep the same story, words and colours; re-time it.`,
    shape_label: (name, id) => `Shape: ${name} ${id}`,
    length_label: (n) => `Length: ${n} seconds`,
    pics_label: (n) => (n === 1 ? 'Using 1 picture' : n ? `Using ${n} pictures` : 'No pictures'),
    pics_ask: (n) => (n ? `I changed my pictures. I have ${n} now. Use them in the video.` : 'I took out my pictures. Make the video without them.'),
    pics_note: 'You changed your pictures.',
    pics_use: 'Use my pictures',
    pics_first: 'Tap “Use my pictures” first, so Claude can use them.',
    failed_chat: 'I could not do that this time. Please try again.',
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
    make: 'Make the video',
    buy: 'Buy credits',
    free: 'Free (admin)',
    credits: (n) => (n === 1 ? '1 credit' : `${n} credits`),
    confirm_title: 'Make this video?',
    confirm_text: (price, sec, shape) => `${price ? TXT.credits(price) : 'No credits'} · ${sec} seconds · ${shape}. Your phone makes it in about a minute. Keep this page open.`,
    confirm_yes: 'Yes, make it',
    reading: 'Reading the picture…',
    not_pic: 'Please choose a picture file.',
    unavailable: 'Animate is not switched on yet. Please try again later.',
    no_planner: 'Claude is not connected for videos yet.',
    no_support: 'This browser cannot make videos. You can still write and preview one. To make the file, open Lamsa in the latest Chrome or Safari.',
    making_title: 'Making your video',
    making_keep: 'Keep this page open and the screen on until it is done.',
    step_pics: 'Opening your pictures…',
    step_draw: 'Recording your video…',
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
  const FONTS = '/assets/animate/';
  // idea: the first thing the customer wrote. turns: everything they asked Claude, oldest first. chat: what the chat shows.
  // script: the video as it is now, made for scriptRatio and scriptSeconds. history: earlier versions, for "Undo".
  const S = { opts: null, slots: [], idea: '', ratio: '9:16', seconds: 10, script: null, scriptRatio: '9:16', scriptSeconds: 10,
    turns: [], chat: [], history: [], busy: false, status: '', picsPending: false, makeBusy: false, myPictures: null, phone: false };
  let hooks = {};
  let root = null;

  const usedSlots = () => S.slots.filter(Boolean).slice(0, MAX_PICS);
  const ratioInfo = (id) => S.opts.ratios.find((r) => r.id === (id || S.ratio)) || S.opts.ratios[0];

  // ---------- Pictures as images ----------
  const imgCache = new Map();
  function loadImg(url) {
    if (!imgCache.has(url)) {
      imgCache.set(url, new Promise((resolve, reject) => {
        const im = new Image();
        im.decoding = 'async';
        im.crossOrigin = 'anonymous';
        im.onload = () => resolve(im);
        im.onerror = () => { imgCache.delete(url); reject(new Error(TXT.pic_fail)); };
        im.src = url;
      }));
    }
    return imgCache.get(url);
  }
  const loadAll = (full) => Promise.all(usedSlots().map((s) => loadImg(full ? (s.full || s.url) : s.url)));

  // A long request (Claude writing a whole video takes up to a minute or two).
  async function post(path, body, ms) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms || 200000);
    try {
      const res = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
      let data = null;
      try { data = await res.json(); } catch (e) { data = null; }
      if (!res.ok) { const err = new Error((data && data.error) || `Request failed (${res.status})`); err.status = res.status; throw err; }
      return data;
    } catch (err) {
      if (err && err.name === 'AbortError') throw new Error('Claude took too long. Please try again.');
      throw err;
    } finally { clearTimeout(timer); }
  }

  // ---------- Live preview ----------
  // The same drawing code as the recording. It plays in a loop; the line below it lets the customer look at any moment.
  const PV = { scene: null, t: 0, playing: true, last: 0, raf: 0, on: false, seq: 0, canvas: null, ctx: null, slider: null, time: null, play: null };
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  function sizeCanvas() {
    if (!PV.canvas) return;
    const r = ratioInfo();
    const k = 540 / Math.min(r.width, r.height);
    PV.canvas.width = Math.round(r.width * k);
    PV.canvas.height = Math.round(r.height * k);
    const box = PV.canvas.parentNode;
    if (box) { box.dataset.ratio = r.id; box.style.setProperty('--ar', `${r.width} / ${r.height}`); }
  }
  async function rebuildPreview(keepTime) {
    if (!S.script) return;
    const seq = ++PV.seq;
    let images = [];
    try { images = await loadAll(false); } catch (e) { images = []; }
    await window.LamsaMovie.loadFonts(FONTS);
    if (seq !== PV.seq) return;
    try {
      PV.scene = window.LamsaMovie.compile(S.script, { ratio: S.ratio, images });
      if (!keepTime) PV.t = 0;
      PV.t = Math.min(PV.t, PV.scene.seconds - 0.01);
      if (PV.slider) PV.slider.max = String(Math.round(PV.scene.seconds * 100));
    } catch (e) { PV.scene = null; UI.toast(lt(TXT.preview_failed)); }
  }
  function startPreview() {
    stopPreview();
    if (!PV.canvas || !window.LamsaMovie) return;
    PV.ctx = PV.canvas.getContext('2d', { alpha: false });
    PV.on = true;
    PV.last = performance.now();
    const mine = PV.canvas;
    const tick = (now) => {
      if (!PV.on || mine !== PV.canvas || !mine.isConnected) { PV.on = false; return; }
      const dt = Math.min(0.1, (now - PV.last) / 1000);
      PV.last = now;
      if (PV.scene) {
        if (PV.playing && !document.hidden) { PV.t += dt; if (PV.t >= PV.scene.seconds) PV.t = 0; }
        try { PV.scene.draw(PV.ctx, PV.t, mine.width / PV.scene.W); } catch (e) { /* keep the last picture */ }
        if (PV.slider && document.activeElement !== PV.slider) PV.slider.value = String(Math.round(PV.t * 100));
        if (PV.time) PV.time.textContent = `${clock(PV.t)} / ${clock(PV.scene.seconds)}`;
      }
      PV.raf = requestAnimationFrame(tick);
    };
    PV.raf = requestAnimationFrame(tick);
    rebuildPreview(false);
  }
  function stopPreview() { PV.on = false; PV.seq++; cancelAnimationFrame(PV.raf); }
  function setPlaying(on) {
    PV.playing = on;
    if (PV.play) { PV.play.textContent = on ? '❚❚' : '▶'; PV.play.setAttribute('aria-label', on ? TXT.pause : TXT.play); }
  }
  function previewCard() {
    PV.canvas = el('canvas', { class: 'an-canvas', 'aria-hidden': 'true' });
    const box = el('div', { class: 'an-phone' }, PV.canvas, el('div', { class: 'an-wait', hidden: true }));
    PV.canvas.addEventListener('click', () => setPlaying(!PV.playing));
    PV.play = el('button', { type: 'button', class: 'an-play', onclick: () => setPlaying(!PV.playing) });
    PV.slider = el('input', { type: 'range', class: 'an-seek', min: '0', max: '1000', value: '0', 'aria-label': TXT.t_preview });
    PV.slider.addEventListener('input', () => { setPlaying(false); if (PV.scene) PV.t = Math.min(PV.scene.seconds - 0.01, Number(PV.slider.value) / 100); });
    PV.time = el('span', { class: 'an-time hint', text: '0:00 / 0:00' });
    const controls = el('div', { class: 'an-controls' }, PV.play, PV.slider, PV.time);
    sizeCanvas();
    setPlaying(true);
    requestAnimationFrame(startPreview);
    return el('div', { class: 'an-side' }, el('h3', { class: 'vd-h an-h', text: TXT.t_preview }), box, controls, el('p', { class: 'hint an-note', text: TXT.preview_hint }));
  }
  // A veil on the preview while Claude is working on the video.
  function previewBusy() {
    const wait = root && root.querySelector('.an-wait');
    if (!wait) return;
    wait.hidden = !(S.busy && S.script);
    wait.replaceChildren(...(S.busy && S.script ? [el('span', { class: 'vd-spin', 'aria-hidden': 'true' }), el('span', { text: S.status })] : []));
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
  // The pictures changed. If a video exists already, Claude has to be told before the video can use them.
  function picturesChanged() {
    if (S.script) S.picsPending = true;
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
    stopPreview();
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
    return el('section', { class: 'vd-sec', 'data-sec': 'pictures' },
      el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_pics })),
      el('div', { class: 'vd-slots' }, tiles),
      el('p', { class: 'hint an-blurb', text: TXT.pics_hint }));
  }
  // After a video exists: pictures changed, and Claude has not used them yet.
  function picsNote() {
    if (!(S.script && S.picsPending)) return null;
    const btn = el('button', { type: 'button', class: 'btn btn-primary btn-sm', text: TXT.pics_use, disabled: S.busy });
    btn.addEventListener('click', usePictures);
    return el('div', { class: 'an-pics-note', role: 'status' }, el('span', { text: TXT.pics_note }), btn);
  }
  async function usePictures() {
    const ok = await askClaude(TXT.pics_ask(usedSlots().length), TXT.pics_label(usedSlots().length));
    if (ok) { S.picsPending = false; renderStudioParts(); }
  }

  // ---------- Length and shape ----------
  function chipRow(label, items, current, pick) {
    const row = el('div', { class: 'an-chips', role: 'radiogroup', 'aria-label': label });
    items.forEach((it) => {
      const b = el('button', { type: 'button', role: 'radio', class: 'an-chip', 'aria-checked': String(current === it.id), disabled: S.busy || null },
        it.shape ? el('span', { class: 'an-chip-shape', style: `--ar:${it.shape}`, 'aria-hidden': 'true' }) : null,
        el('span', { text: it.text }));
      b.addEventListener('click', () => { if (it.id !== current) pick(it.id); });
      row.append(b);
    });
    return row;
  }
  function lengthSection() {
    const items = S.opts.lengths.map((n) => ({ id: n, text: TXT.secs(n) }));
    return el('section', { class: 'vd-sec', 'data-sec': 'length' }, el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_length })),
      chipRow(TXT.t_length, items, S.seconds, setLength));
  }
  function shapeSection() {
    const items = S.opts.ratios.map((r) => ({ id: r.id, text: `${r.name} ${r.id}`, shape: `${r.width} / ${r.height}` }));
    return el('section', { class: 'vd-sec', 'data-sec': 'shape' }, el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_ratio })),
      chipRow(TXT.t_ratio, items, S.ratio, setShape));
  }
  function refreshChips() {
    ['length', 'shape'].forEach((name) => {
      const old = root.querySelector(`[data-sec="${name}"]`);
      if (old) old.replaceWith(name === 'length' ? lengthSection() : shapeSection());
    });
    const bar = root.querySelector('.vd-bar');
    if (bar) bar.replaceWith(barView());
  }
  // Before there is a video the chips only set what will be asked for. After, Claude reworks the video for the new length or shape;
  // if that fails, everything goes back to how it was.
  async function setLength(n) {
    const before = S.seconds;
    S.seconds = n;
    if (!S.script) { refreshChips(); return; }
    refreshChips();
    const ok = await askClaude(TXT.length_ask(n), TXT.length_label(n));
    if (!ok) S.seconds = before;
    refreshChips();
  }
  async function setShape(id) {
    const before = S.ratio;
    S.ratio = id;
    sizeCanvas();
    if (!S.script) { refreshChips(); return; }
    refreshChips();
    if (PV.scene) rebuildPreview(true);
    const r = ratioInfo(id);
    const ok = await askClaude(TXT.shape_ask(r.name, id), TXT.shape_label(r.name, id));
    if (!ok) { S.ratio = before; sizeCanvas(); rebuildPreview(true); }
    refreshChips();
  }

  // ---------- Talking to Claude ----------
  function pushChat(who, text, kind) { S.chat.push({ who, text, kind }); }
  function chatMessages() {
    const items = S.chat.map((m) => el('div', { class: `an-msg an-${m.who}${m.kind ? ` an-${m.kind}` : ''}`, dir: 'auto' },
      el('span', { class: 'an-who', text: m.who === 'me' ? TXT.me : TXT.claude }), el('span', { class: 'an-text', text: m.text })));
    if (S.busy && S.script) {
      items.push(el('div', { class: 'an-msg an-claude an-typing' }, el('span', { class: 'an-who', text: TXT.claude }),
        el('span', { class: 'an-text' }, el('span', { class: 'vd-spin', 'aria-hidden': 'true' }), ` ${S.status}`)));
    }
    return items;
  }
  function refreshChat() {
    const list = root && root.querySelector('.an-chat-list');
    if (list) { list.replaceChildren(...chatMessages()); list.scrollTop = list.scrollHeight; }
    const tools = root && root.querySelector('.an-tools');
    if (tools) tools.replaceWith(toolsView());
    previewBusy();
    const ta = root && root.querySelector('.an-ask-ta');
    const send = root && root.querySelector('.an-ask-send');
    if (ta) ta.disabled = S.busy;
    if (send) send.disabled = S.busy;
    root && root.querySelectorAll('.an-quick button, .an-pics-note button, .an-undo, .an-again').forEach((b) => { b.disabled = S.busy; });
    root && root.querySelectorAll('.an-chip').forEach((b) => { b.disabled = S.busy; });
    const go = root && root.querySelector('.vd-go');
    if (go) go.disabled = S.busy || S.makeBusy;
  }

  // A small copy of each picture, for Claude to look at (only when the server says its model can see pictures).
  async function thumbnails(images) {
    if (!S.opts.vision) return undefined;
    const out = [];
    for (const img of images) {
      const k = Math.min(1, 640 / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((img.naturalWidth || img.width) * k));
      c.height = Math.max(1, Math.round((img.naturalHeight || img.height) * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      out.push(c.toDataURL('image/jpeg', 0.7));
    }
    return out;
  }

  let statusTimer = 0;
  function startStatus() {
    let i = 0;
    S.status = TXT.status[0];
    clearInterval(statusTimer);
    statusTimer = setInterval(() => {
      i = Math.min(i + 1, TXT.status.length - 1);
      S.status = TXT.status[i];
      const typing = root && root.querySelector('.an-typing .an-text');
      if (typing) typing.lastChild.textContent = ` ${S.status}`;
      const wait = root && root.querySelector('.an-wait span:last-child');
      if (wait) wait.textContent = S.status;
      const first = root && root.querySelector('.an-write-status');
      if (first) first.textContent = S.status;
    }, 6000);
  }

  // Sends one request to Claude (the first description, or a change). Returns true when it worked.
  async function askClaude(text, label) {
    if (S.busy) return false;
    const instruction = String(text || '').trim();
    if ([...instruction].length < 3) return false;
    S.busy = true;
    S.turns.push(instruction);
    if (label) pushChat('me', label, 'auto'); else pushChat('me', instruction);
    startStatus();
    refreshChat();
    try {
      let images = [];
      try { images = await loadAll(false); } catch (e) { images = []; }
      const r = await post('/api/animate/script', {
        turns: S.turns, script: S.script, fromSeconds: S.scriptSeconds, ratio: S.ratio, seconds: S.seconds,
        pictures: images.map((im) => ({ w: im.naturalWidth || im.width, h: im.naturalHeight || im.height })),
        thumbs: await thumbnails(images),
      });
      if (r.script) {
        if (S.script) { S.history.push({ script: S.script, seconds: S.scriptSeconds, ratio: S.scriptRatio, turns: S.turns.length - 1, chat: S.chat.length - 1 }); if (S.history.length > 10) S.history.shift(); }
        S.script = r.script; S.scriptSeconds = S.seconds; S.scriptRatio = S.ratio;
        rebuildPreview(false);
        setPlaying(true);
      }
      pushChat('claude', r.reply || (r.script ? '✓' : TXT.failed_chat));
      return !!r.script || !!r.reply;
    } catch (err) {
      S.turns.pop();
      pushChat('claude', err.message || TXT.failed_chat, 'err');
      return false;
    } finally {
      S.busy = false;
      clearInterval(statusTimer);
      refreshChat();
    }
  }

  // The first description: leaves the form and opens the studio (preview, chat).
  async function writeVideo(btn, ta) {
    const idea = ta.value.trim();
    S.idea = idea;
    if ([...idea].length < 3) { UI.toast(lt(TXT.need_prompt)); ta.focus(); return; }
    if (S.busy) return;
    S.turns = []; S.chat = []; S.history = [];
    btn.disabled = true; btn.textContent = TXT.writing;
    const status = root.querySelector('.an-write-status');
    if (status) { status.hidden = false; status.textContent = TXT.status[0]; }
    const ok = await askClaude(idea);
    if (ok && S.script) {
      S.picsPending = false;
      renderForm();
      const side = root.querySelector('.an-side');
      if (side) side.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      // Claude could not write it: the customer stays on the form, and sees why.
      const why = S.chat.length ? S.chat[S.chat.length - 1].text : TXT.failed_chat;
      S.chat = []; S.turns = [];
      UI.toast(lt(why));
      btn.disabled = false; btn.textContent = TXT.write;
      if (status) status.hidden = true;
    }
  }

  function undo() {
    const last = S.history.pop();
    if (!last || S.busy) return;
    S.script = last.script; S.scriptSeconds = last.seconds; S.scriptRatio = last.ratio;
    S.seconds = last.seconds; S.ratio = last.ratio;
    S.turns = S.turns.slice(0, last.turns);
    pushChat('claude', TXT.undone);
    sizeCanvas();
    rebuildPreview(false);
    renderStudioParts();
  }

  async function startOver() {
    const ok = await UI.confirm({ title: lt(TXT.again_title), text: lt(TXT.again_text), yes: TXT.again_yes });
    if (!ok) return;
    stopPreview();
    S.script = null; S.turns = []; S.chat = []; S.history = []; S.picsPending = false;
    PV.scene = null;
    renderForm();
  }

  // ---------- The studio: preview, chat ----------
  function toolsView() {
    return el('div', { class: 'an-tools' },
      S.history.length ? el('button', { type: 'button', class: 'btn btn-ghost btn-sm an-undo', text: TXT.undo, onclick: undo }) : null,
      el('button', { type: 'button', class: 'btn btn-ghost btn-sm an-again', text: TXT.again, onclick: startOver }));
  }
  function chatView() {
    const list = el('div', { class: 'an-chat-list', 'aria-live': 'polite' }, ...chatMessages());
    const ta = el('textarea', { class: 'input an-ask-ta', rows: '2', maxlength: '500', dir: 'auto', placeholder: TXT.chat_ph, 'aria-label': TXT.t_chat });
    const send = el('button', { type: 'button', class: 'btn btn-primary an-ask-send', text: TXT.send });
    const submit = async () => {
      const v = ta.value.trim();
      if (!v || S.busy) return;
      if (S.picsPending) { UI.toast(lt(TXT.pics_first)); return; }
      ta.value = '';
      await askClaude(v);
    };
    send.addEventListener('click', submit);
    const quick = el('div', { class: 'an-quick' }, TXT.quick.map(([label, ask]) => {
      const b = el('button', { type: 'button', class: 'an-q', text: label });
      b.addEventListener('click', () => { if (S.picsPending) UI.toast(lt(TXT.pics_first)); else askClaude(ask); });
      return b;
    }));
    const box = el('section', { class: 'vd-sec an-chat' }, el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_chat })), list, quick,
      el('div', { class: 'an-ask' }, ta, send), toolsView());
    requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; });
    return box;
  }
  // Redraws what changes after a version: the chat and the notes, not the preview.
  function renderStudioParts() {
    const chat = root.querySelector('.an-chat');
    if (chat) chat.replaceWith(chatView());
    const note = root.querySelector('.an-pics-note');
    const fresh = picsNote();
    if (note) { if (fresh) note.replaceWith(fresh); else note.remove(); } else if (fresh) { const sec = root.querySelector('[data-sec="pictures"]'); if (sec) sec.before(fresh); }
    refreshChips();
    refreshChat();
  }

  // ---------- Price bar, start ----------
  function barView() {
    const price = S.opts.price;
    const have = hooks.getCredits();
    const short = price > have;
    const priceBox = el('div', { class: 'vd-price' },
      el('strong', { text: S.opts.admin ? TXT.free : TXT.credits(price) }),
      el('span', { class: 'hint', text: `${TXT.secs(S.scriptSeconds)} · ${S.scriptRatio}` }));
    const go = el('button', { type: 'button', class: 'btn btn-primary vd-go', text: short ? TXT.buy : TXT.make });
    if (!S.phone) go.disabled = true;
    go.addEventListener('click', () => {
      if (short) { location.href = 'buy.html'; return; }
      if (S.picsPending) { UI.toast(lt(TXT.pics_first)); return; }
      confirmStart(go);
    });
    return el('div', { class: 'vd-bar' }, el('div', { class: 'vd-bar-price' }, priceBox), go);
  }
  async function confirmStart(go) {
    if (S.makeBusy || S.busy) return;
    const r = ratioInfo(S.scriptRatio);
    const ok = await UI.confirm({ title: lt(TXT.confirm_title), text: lt(TXT.confirm_text(S.opts.price, S.scriptSeconds, `${r.name} ${r.id}`)), yes: TXT.confirm_yes });
    if (!ok) return;
    S.makeBusy = true; go.disabled = true; go.textContent = '…';
    try {
      await makeOnPhone();
    } catch (err) {
      if (err.status === 409) { try { S.opts = await api('/api/animate/options'); } catch (e) { /* keep the old numbers */ } UI.toast(lt(TXT.changed)); }
      else UI.toast(lt(err.message));
    } finally {
      S.makeBusy = false;
      const bar = root.querySelector('.vd-bar');
      if (bar) bar.replaceWith(barView());
    }
  }

  // The progress box that covers the page while the phone records the video.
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

  // The phone records the video and uploads it. The credits are taken when it starts and given back if anything goes wrong.
  async function makeOnPhone() {
    const items = usedSlots();
    const script = S.script;
    const r = await api('/api/animate', { method: 'POST', body: {
      script, ratio: S.scriptRatio, seconds: S.scriptSeconds, pictures: items.length, idea: S.idea, credits: S.opts.price,
    } });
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
      await window.LamsaMovie.loadFonts(FONTS);
      const scene = window.LamsaMovie.compile(script, { ratio: S.scriptRatio, images });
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
      if (S.script) startPreview();
    }
    if (saved) {
      hooks.setCredits(saved.credits);
      if (window.LamsaVideo && LamsaVideo.added) LamsaVideo.added(saved.video);
      UI.toast(lt(TXT.ready));
      if (hooks.onStarted) hooks.onStarted();
    }
  }

  // ---------- The whole tab ----------
  function composeView() {
    const ta = el('textarea', { class: 'input an-idea', rows: '4', maxlength: '500', dir: 'auto', placeholder: TXT.prompt_ph, 'aria-label': TXT.t_prompt });
    ta.value = S.idea;
    const btn = el('button', { type: 'button', class: 'btn btn-primary an-write', text: TXT.write });
    btn.addEventListener('click', () => writeVideo(btn, ta));
    return el('div', { class: 'an-main' },
      el('section', { class: 'vd-sec' }, el('h3', { class: 'vd-h' }, el('span', { text: TXT.t_prompt })), ta, el('p', { class: 'hint an-blurb', text: TXT.prompt_hint })),
      picturesSection(), lengthSection(), shapeSection(),
      el('div', { class: 'vd-sec an-write-row' }, btn, el('p', { class: 'hint an-write-status', role: 'status', hidden: true })));
  }
  function studioView() {
    return el('div', { class: 'an-grid' },
      el('div', { class: 'an-main' }, picsNote(), chatView(), lengthSection(), shapeSection(), picturesSection()),
      previewCard());
  }
  function renderForm() {
    if (!S.opts) return;
    stopPreview();
    PV.canvas = null; PV.slider = null; PV.time = null; PV.play = null;
    if (!S.opts.available) { root.replaceChildren(el('p', { class: 'hint', text: TXT.unavailable })); return; }
    const keepScroll = window.scrollY;
    // replaceChildren turns a null into the text "null", so empty parts are left out first.
    root.replaceChildren(...[
      S.script ? null : el('p', { class: 'hint an-intro', text: TXT.intro }),
      S.opts.planner ? null : el('p', { class: 'hint an-warn', role: 'alert', text: TXT.no_planner }),
      S.phone ? null : el('p', { class: 'hint an-warn', role: 'alert', text: TXT.no_support }),
      S.script ? studioView() : composeView(),
      S.script ? barView() : null,
    ].filter(Boolean));
    if (S.script) refreshChat();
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
      S.scriptRatio = S.ratio; S.scriptSeconds = S.seconds;
      // Can this phone record the video itself? (Needs the page's own H.264 encoder.)
      try { S.phone = !!(window.LamsaAnimateEncode && window.LamsaMovie && await LamsaAnimateEncode.supported()); } catch (e) { S.phone = false; }
      renderForm();
      return true;
    },
    // Credits changed somewhere else (a video was made or refunded): redraw the price bar.
    creditsChanged() { if (S.opts && S.opts.available && root && !root.hidden) { const old = root.querySelector('.vd-bar'); if (old) old.replaceWith(barView()); } },
    tabChanged(on) { if (on) { if (S.script) startPreview(); } else stopPreview(); },
  };
})();
