// Videos from a product picture. Only loaded into use for accounts the server allows (see /api/me
// "video"); for everyone else nothing here appears. The server decides the price; the panel shows it
// live and asks for confirmation before anything is charged.
(function () {
  'use strict';

  const TEXT = {
    en: {
      btn: 'Video', title: 'Make a video', motion: 'Motion', level: 'Quality', length: 'Length', shape: 'Shape',
      sound: 'Background music', note: 'Extra instruction (admin only)',
      m_orbit: 'Turn around', m_push: 'Move closer', m_light: 'Light sweep', m_reveal: 'Reveal',
      l_test: 'Test 480p', l_standard: 'Standard 720p', l_premium: 'Premium 1080p',
      s_916: 'TikTok / Reels', s_11: 'Square', s_169: 'Wide', s_34: 'Portrait',
      price: '{c} credits', approx: '≈ {a}–{b} DA', have: 'You have {n} → {m} left', short: 'You need {n} more credits.',
      admin_free: 'Free for admins · costs you about ${usd} at the video service',
      make: 'Make video', buy: 'Buy credits', cancel: 'Cancel', confirm_title: 'Make this video?',
      confirm_yes: 'Yes, make it', confirm_used: '{c} credits will be used (you will have {m} left).',
      confirm_wait: 'It takes a few minutes. You can leave the page. If it fails, your credits come back.',
      changed: 'The price changed. Please check it and confirm again.',
      mine: 'My videos', making: 'Making your video…', making_hint: 'Usually 2–10 minutes. You can leave this page.',
      failed: 'This video could not be made. Your credits were given back.', download: 'Download', del: 'Delete',
      del_q: 'Delete this video for good?', started: 'Your video is being made. It will appear in "My videos".',
      paid_only: 'Videos are for customers who have bought a pack.', play: 'Play while you wait', secs: '{n} s',
    },
    fr: {
      btn: 'Vidéo', title: 'Créer une vidéo', motion: 'Mouvement', level: 'Qualité', length: 'Durée', shape: 'Format',
      sound: 'Musique de fond', note: 'Instruction en plus (admin)',
      m_orbit: 'Tour du produit', m_push: 'Rapprochement', m_light: 'Balayage de lumière', m_reveal: 'Révélation',
      l_test: 'Test 480p', l_standard: 'Standard 720p', l_premium: 'Premium 1080p',
      s_916: 'TikTok / Reels', s_11: 'Carré', s_169: 'Large', s_34: 'Portrait',
      price: '{c} crédits', approx: '≈ {a}–{b} DA', have: 'Vous avez {n} → il restera {m}', short: 'Il vous manque {n} crédits.',
      admin_free: 'Gratuit pour les admins · vous coûte environ ${usd} au service vidéo',
      make: 'Créer la vidéo', buy: 'Acheter des crédits', cancel: 'Annuler', confirm_title: 'Créer cette vidéo ?',
      confirm_yes: 'Oui, créer', confirm_used: '{c} crédits seront utilisés (il vous en restera {m}).',
      confirm_wait: 'Cela prend quelques minutes. Vous pouvez quitter la page. En cas d\'échec, vos crédits sont rendus.',
      changed: 'Le prix a changé. Vérifiez-le et confirmez à nouveau.',
      mine: 'Mes vidéos', making: 'Création de votre vidéo…', making_hint: 'En général 2 à 10 minutes. Vous pouvez quitter la page.',
      failed: 'Cette vidéo n\'a pas pu être créée. Vos crédits ont été rendus.', download: 'Télécharger', del: 'Supprimer',
      del_q: 'Supprimer définitivement cette vidéo ?', started: 'Votre vidéo est en cours. Elle apparaîtra dans « Mes vidéos ».',
      paid_only: 'Les vidéos sont réservées aux clients ayant acheté un pack.', play: 'Jouez en attendant', secs: '{n} s',
    },
    ar: {
      btn: 'فيديو', title: 'إنشاء فيديو', motion: 'الحركة', level: 'الجودة', length: 'المدة', shape: 'الشكل',
      sound: 'موسيقى خلفية', note: 'تعليمات إضافية (للمشرف فقط)',
      m_orbit: 'دوران حول المنتج', m_push: 'اقتراب', m_light: 'مرور الضوء', m_reveal: 'كشف تدريجي',
      l_test: 'تجربة 480p', l_standard: 'عادي 720p', l_premium: 'ممتاز 1080p',
      s_916: 'تيك توك / ريلز', s_11: 'مربع', s_169: 'عريض', s_34: 'طولي',
      price: '{c} رصيد', approx: '≈ {a}–{b} دج', have: 'لديك {n} ← يتبقى {m}', short: 'تحتاج {n} رصيد إضافي.',
      admin_free: 'مجاني للمشرف · يكلفك حوالي ${usd} لدى خدمة الفيديو',
      make: 'إنشاء الفيديو', buy: 'شراء رصيد', cancel: 'إلغاء', confirm_title: 'إنشاء هذا الفيديو؟',
      confirm_yes: 'نعم، أنشئه', confirm_used: 'سيُستخدم {c} رصيد (يتبقى لك {m}).',
      confirm_wait: 'يستغرق بضع دقائق. يمكنك مغادرة الصفحة. إذا فشل، يُعاد رصيدك.',
      changed: 'تغيّر السعر. تحقق منه وأكّد مرة أخرى.',
      mine: 'فيديوهاتي', making: 'جارٍ إنشاء الفيديو…', making_hint: 'عادة من 2 إلى 10 دقائق. يمكنك مغادرة الصفحة.',
      failed: 'تعذّر إنشاء هذا الفيديو. أُعيد إليك رصيدك.', download: 'تحميل', del: 'حذف',
      del_q: 'حذف هذا الفيديو نهائيًا؟', started: 'جارٍ إنشاء الفيديو. سيظهر في «فيديوهاتي».',
      paid_only: 'الفيديوهات متاحة للزبائن الذين اشتروا باقة.', play: 'العب أثناء الانتظار', secs: '{n} ث',
    },
  };
  const lang = () => { const l = (document.documentElement.lang || 'en').slice(0, 2); return TEXT[l] ? l : 'en'; };
  const T = (k, vars) => {
    let s = TEXT[lang()][k] || TEXT.en[k] || k;
    if (vars) for (const [a, b] of Object.entries(vars)) s = s.split('{' + a + '}').join(String(b));
    return s;
  };
  const ASPECT_LABEL = { '9:16': 's_916', '1:1': 's_11', '16:9': 's_169', '3:4': 's_34' };
  const ICON = { orbit: '⟳', push: '⤢', light: '☀', reveal: '◎' };

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    kids.forEach((c) => c != null && n.append(c));
    return n;
  }

  let opts = null;          // from /api/videos/options
  let access = null;        // 'yes' | 'buy'
  let hooks = {};           // { getCredits, setCredits, list (element) }
  let videos = [];
  let pollTimer = null;
  let sheet = null;
  let choice = null;
  let current = null;       // picture being animated

  function load(key, fallback) { try { return JSON.parse(localStorage.getItem('lamsa_video_' + key)) || fallback; } catch (e) { return fallback; } }
  function save(key, v) { try { localStorage.setItem('lamsa_video_' + key, JSON.stringify(v)); } catch (e) { /* private mode */ } }

  // ---------- Price ----------
  function quote() {
    const lvl = opts.levels.find((l) => l.id === choice.level) || opts.levels[0];
    return Math.ceil(lvl.credits_per_second * choice.seconds);
  }
  const USD = { test: 0.0411, standard: 0.0822, premium: 0.1644 };
  const round10 = (n) => Math.round(n / 10) * 10;

  // ---------- Panel ----------
  function chips(name, items, value, onPick) {
    const row = el('div', { class: 'vd-chips', role: 'radiogroup', 'aria-label': name });
    items.forEach(([v, label, icon]) => {
      row.append(el('button', {
        type: 'button', role: 'radio', class: 'vd-chip', 'aria-checked': String(v === value), 'data-v': v,
        onclick: () => { row.querySelectorAll('.vd-chip').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === v))); onPick(v); },
      }, icon ? el('span', { class: 'vd-ico', 'aria-hidden': 'true', text: icon }) : null, el('span', { text: label })));
    });
    return row;
  }

  function priceBox() {
    const box = el('div', { class: 'vd-price', 'aria-live': 'polite' });
    const credits = hooks.getCredits();
    const c = quote();
    if (opts.admin) {
      const usd = (USD[choice.level] * choice.seconds).toFixed(2);
      box.append(el('strong', { text: T('price', { c }) }), el('span', { class: 'hint', text: T('admin_free', { usd }) }));
      return { box, ok: true };
    }
    box.append(
      el('strong', { text: T('price', { c }) }),
      el('span', { class: 'hint', text: T('approx', { a: round10(c * opts.dzd_per_credit.low), b: round10(c * opts.dzd_per_credit.high) }) }),
    );
    const ok = credits >= c;
    box.append(el('span', { class: ok ? 'hint' : 'vd-short', text: ok ? T('have', { n: credits, m: credits - c }) : T('short', { n: c - credits }) }));
    box.classList.toggle('vd-price-short', !ok);
    return { box, ok };
  }

  function renderForm(message) {
    const body = sheet.querySelector('.vd-body');
    body.innerHTML = '';
    if (access === 'buy') {
      body.append(el('p', { class: 'vd-msg', text: T('paid_only') }), el('a', { class: 'btn btn-primary btn-block', href: 'buy.html', text: T('buy') }));
      return;
    }
    if (message) body.append(el('div', { class: 'alert vd-alert', role: 'alert', text: message }));
    if (current && current.preview_url) body.append(el('img', { class: 'vd-thumb', src: current.preview_url, alt: '' }));

    body.append(el('h3', { class: 'vd-h', text: T('motion') }),
      chips(T('motion'), opts.motions.map((m) => [m, T('m_' + m), ICON[m]]), choice.motion, (v) => { choice.motion = v; remember(); }));
    body.append(el('h3', { class: 'vd-h', text: T('level') }),
      chips(T('level'), opts.levels.map((l) => [l.id, T('l_' + l.id)]), choice.level, (v) => { choice.level = v; remember(); refreshPrice(); }));

    const val = el('strong', { class: 'vd-len', text: T('secs', { n: choice.seconds }) });
    const slider = el('input', {
      type: 'range', min: opts.seconds.min, max: opts.seconds.max, step: 1, value: choice.seconds, class: 'vd-range',
      'aria-label': T('length'), 'aria-valuetext': T('secs', { n: choice.seconds }),
    });
    slider.addEventListener('input', () => {
      choice.seconds = parseInt(slider.value, 10);
      val.textContent = T('secs', { n: choice.seconds });
      slider.setAttribute('aria-valuetext', val.textContent);
      remember(); refreshPrice();
    });
    body.append(el('div', { class: 'vd-h vd-h-row' }, el('span', { text: T('length') }), val), slider,
      el('div', { class: 'vd-range-ends', 'aria-hidden': 'true' }, el('span', { text: T('secs', { n: opts.seconds.min }) }), el('span', { text: T('secs', { n: opts.seconds.max }) })));

    body.append(el('h3', { class: 'vd-h', text: T('shape') }),
      chips(T('shape'), opts.aspects.map((a) => [a, `${a} · ${T(ASPECT_LABEL[a] || a)}`]), choice.aspect, (v) => { choice.aspect = v; remember(); }));

    const sw = el('input', { type: 'checkbox', class: 'vd-switch', id: 'vdSound' });
    sw.checked = choice.sound;
    sw.addEventListener('change', () => { choice.sound = sw.checked; remember(); });
    body.append(el('label', { class: 'vd-sound', for: 'vdSound' }, sw, el('span', { text: T('sound') })));

    if (opts.admin) {
      const note = el('textarea', { class: 'input vd-note', rows: 2, maxlength: 500, placeholder: T('note') });
      note.value = choice.note || '';
      note.addEventListener('input', () => { choice.note = note.value; });
      body.append(note);
    }

    const priceSlot = el('div', { class: 'vd-price-slot' });
    const go = el('button', { type: 'button', class: 'btn btn-primary btn-block vd-go' });
    body.append(priceSlot, go);
    function refreshPrice() {
      const { box, ok } = priceBox();
      priceSlot.innerHTML = ''; priceSlot.append(box);
      if (ok) { go.textContent = T('make'); go.onclick = renderConfirm; }
      else { go.textContent = T('buy'); go.onclick = () => { location.href = 'buy.html'; }; }
    }
    refreshPrice();
  }

  function remember() { save('choice', { motion: choice.motion, level: choice.level, seconds: choice.seconds, aspect: choice.aspect, sound: choice.sound }); }

  function renderConfirm() {
    const body = sheet.querySelector('.vd-body');
    const c = quote();
    const credits = hooks.getCredits();
    const lvl = T('l_' + choice.level);
    body.innerHTML = '';
    const yes = el('button', { type: 'button', class: 'btn btn-primary', text: T('confirm_yes') });
    body.append(
      el('h3', { class: 'vd-confirm-title', text: T('confirm_title') }),
      el('p', { class: 'vd-summary', text: `${lvl} · ${T('secs', { n: choice.seconds })} · ${choice.aspect} · ${T('m_' + choice.motion)}` }),
      el('p', { class: 'vd-confirm-price' }, el('strong', { text: T('price', { c }) }),
        opts.admin ? null : document.createTextNode(' ' + T('approx', { a: round10(c * opts.dzd_per_credit.low), b: round10(c * opts.dzd_per_credit.high) }))),
      opts.admin ? el('p', { class: 'hint', text: T('admin_free', { usd: (USD[choice.level] * choice.seconds).toFixed(2) }) })
        : el('p', { text: T('confirm_used', { c, m: credits - c }) }),
      el('p', { class: 'hint', text: T('confirm_wait') }),
      el('div', { class: 'vd-confirm-actions' }, el('button', { type: 'button', class: 'btn btn-ghost', text: T('cancel'), onclick: () => renderForm() }), yes),
    );
    yes.addEventListener('click', async () => {
      // Lock at once: a second tap cannot start a second video.
      if (yes.disabled) return;
      yes.disabled = true;
      yes.textContent = '…';
      try {
        const r = await api('/api/videos', {
          method: 'POST',
          body: { generation_id: current.id, level: choice.level, seconds: choice.seconds, aspect: choice.aspect, motion: choice.motion, sound: choice.sound, credits: c, note: choice.note || '' },
        });
        hooks.setCredits(r.credits);
        videos.unshift(r.video);
        close();
        renderList(T('started'));
        schedulePoll();
        if (hooks.list) hooks.list.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (err) {
        renderForm(err.status === 409 ? T('changed') : err.message);
      }
    });
  }

  function buildSheet() {
    if (sheet) return;
    sheet = el('dialog', { class: 'vd-sheet', 'aria-labelledby': 'vdTitle' },
      el('div', { class: 'vd-head' }, el('h2', { id: 'vdTitle', text: T('title') }),
        el('button', { type: 'button', class: 'vd-x', 'aria-label': T('cancel'), onclick: () => close() }, '×')),
      el('div', { class: 'vd-body', dir: 'auto' }));
    sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });
    sheet.addEventListener('close', () => document.body.classList.remove('vd-open'));
    document.body.append(sheet);
  }
  function close() { if (sheet && sheet.open) sheet.close(); }

  async function open(g) {
    current = g;
    if (!opts) {
      try { opts = await api('/api/videos/options'); } catch (err) { alert(err.message); return; }
    }
    const saved = load('choice', {});
    const lvlIds = opts.levels.map((l) => l.id);
    choice = {
      motion: opts.motions.includes(saved.motion) ? saved.motion : opts.motions[0],
      level: lvlIds.includes(saved.level) ? saved.level : (lvlIds.includes('standard') ? 'standard' : lvlIds[0]),
      seconds: Math.min(opts.seconds.max, Math.max(opts.seconds.min, saved.seconds || 5)),
      aspect: opts.aspects.includes(saved.aspect) ? saved.aspect : '9:16',
      sound: saved.sound !== false,
      note: '',
    };
    buildSheet();
    renderForm();
    sheet.showModal();
    document.body.classList.add('vd-open');
  }

  // ---------- My videos ----------
  function fmtTime(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function renderList(note) {
    const box = hooks.list;
    if (!box) return;
    box.innerHTML = '';
    box.hidden = videos.length === 0;
    if (!videos.length) return;
    box.append(el('h2', { class: 'vd-list-title', text: T('mine') }));
    if (note) box.append(el('div', { class: 'alert ok', role: 'status', text: note }));
    const grid = el('div', { class: 'vd-grid' });
    videos.forEach((v) => {
      const card = el('article', { class: 'vd-card vd-' + v.status, 'data-id': v.id });
      const meta = `${T('l_' + v.level)} · ${T('secs', { n: v.seconds })} · ${v.aspect}`;
      if (v.status === 'done') {
        const vid = el('video', { class: 'vd-video', controls: true, playsinline: true, preload: 'metadata', src: v.video_url, poster: v.preview_url || undefined });
        vid.style.aspectRatio = v.aspect.replace(':', '/');
        card.append(vid, el('div', { class: 'vd-meta' }, el('span', { class: 'hint', text: meta }),
          el('div', { class: 'vd-actions' },
            el('a', { class: 'btn btn-primary btn-sm', href: v.video_url + '?download=1', download: '', text: T('download') }),
            el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: T('del'), onclick: () => remove(v) }))));
      } else if (v.status === 'failed') {
        card.append(el('div', { class: 'vd-wait vd-fail' }, el('strong', { text: T('failed') }), el('span', { class: 'hint', text: meta })),
          el('div', { class: 'vd-actions' }, el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: T('del'), onclick: () => remove(v) })));
      } else {
        const wait = el('div', { class: 'vd-wait', role: 'status' });
        if (v.preview_url) wait.style.backgroundImage = `url("${v.preview_url}")`;
        const play = window.LamsaGames ? el('button', { type: 'button', class: 'btn btn-ghost btn-sm vd-play', text: '🎮 ' + T('play'), onclick: () => LamsaGames.open() }) : null;
        wait.append(el('div', { class: 'vd-wait-in' }, el('span', { class: 'vd-spin', 'aria-hidden': 'true' }),
          el('strong', { text: T('making') }), el('span', { class: 'vd-timer', 'data-start': v.created_at, text: fmtTime(Date.now() - v.created_at) }),
          el('small', { text: T('making_hint') }), play));
        card.append(wait, el('div', { class: 'vd-meta' }, el('span', { class: 'hint', text: meta })));
      }
      grid.append(card);
    });
    box.append(grid);
  }

  async function remove(v) {
    if (!confirm(T('del_q'))) return;
    try {
      await api(`/api/videos/${v.id}`, { method: 'DELETE' });
      videos = videos.filter((x) => x.id !== v.id);
      renderList();
    } catch (err) { alert(err.message); }
  }

  async function refresh() {
    try {
      const r = await api('/api/videos');
      const wasBusy = videos.filter((v) => v.status === 'running' || v.status === 'starting' || v.status === 'saving').map((v) => v.id);
      videos = r.videos;
      hooks.setCredits(r.credits);
      renderList();
      // Someone playing a game while waiting: tell them when a video is done.
      const finished = videos.filter((v) => wasBusy.includes(v.id) && (v.status === 'done' || v.status === 'failed'));
      if (finished.length && window.LamsaGames) LamsaGames.done(finished.some((v) => v.status === 'done'));
    } catch (e) { /* offline: try again later */ }
    schedulePoll();
  }

  function schedulePoll() {
    clearTimeout(pollTimer);
    const busy = videos.some((v) => v.status === 'running' || v.status === 'starting' || v.status === 'saving');
    if (busy) pollTimer = setTimeout(() => { if (!document.hidden) refresh(); else schedulePoll(); }, 10000);
  }
  setInterval(() => {
    document.querySelectorAll('.vd-timer').forEach((t) => { t.textContent = fmtTime(Date.now() - Number(t.dataset.start)); });
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && videos.some((v) => v.status === 'running')) refresh(); });
  document.addEventListener('i18n:change', () => { renderList(); if (sheet) { sheet.remove(); sheet = null; } });

  window.LamsaVideo = {
    // Called by the studio once it knows the account may see videos.
    async init(a, h) {
      access = a; hooks = h || {};
      await refresh();
    },
    enabled: () => !!access,
    // The 🎬 button for a picture card (product pictures only), or null.
    cardButton(g) {
      if (!access || g.style === 'free') return null;
      return el('button', {
        type: 'button', class: 'btn btn-ghost btn-sm vd-card-btn', title: T('title'), 'aria-label': T('title'),
        onclick: () => open(g),
      }, el('span', { 'aria-hidden': 'true', text: '🎬' }), el('span', { text: ' ' + T('btn') }));
    },
  };
})();
