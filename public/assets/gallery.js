// Lamsa Studio gallery pieces shared by "My pictures" (app.html) and "My videos" (video.js):
// bottom sheets (menu, confirm, ask), toasts, date groups, filter chips and the full-screen viewer
// (swipe, arrow keys, the phone's back button). Everything here is plain DOM, no libraries.
(function () {
  'use strict';

  const TEXT = {
    en: {
      all: 'All', favorites: 'Favorites', select: 'Select', done: 'Done', selected: '{n} selected',
      today: 'Today', yesterday: 'Yesterday', this_week: 'This week', just_now: 'Just now',
      close: 'Close', previous: 'Previous', next: 'Next', more: 'More', cancel: 'Cancel', delete: 'Delete',
      fav_add: 'Add to favorites', fav_del: 'Remove from favorites',
      no_favs_pic: 'No favorites yet. Tap the heart on a picture to keep it here.',
      no_favs_vid: 'No favorites yet. Tap the heart on a video to keep it here.',
      open_pic: 'Open picture', open_vid: 'Play video', result: 'Result', compare: 'Compare',
      del_pics: 'Delete {n} pictures for good? The photos you uploaded for them are deleted too. This cannot be undone.',
      deleted_n: '{n} deleted', failed_n: '{n} could not be deleted', preparing: 'Preparing…',
      change_title: 'Change this picture', change_note: 'Describe what you want different. This uses 1 credit.',
      v_again: 'Make another video', v_play: 'Play', v_pause: 'Pause', v_mute: 'Mute', v_unmute: 'Sound on', v_full: 'Full screen',
      v_failed: 'Could not be made', v_failed_sub: 'Credits returned', v_making: 'Making…',
      v_del: 'Delete this video for good?', sel_pick: 'Tap pictures to select them', link_copied: 'Copied',
      v_seek: 'Position in the video', sel_vid: 'Tap videos to select them', del_vids: 'Delete {n} videos for good? This cannot be undone.',
    },
    fr: {
      all: 'Tout', favorites: 'Favoris', select: 'Sélectionner', done: 'Terminé', selected: '{n} sélectionné(s)',
      today: "Aujourd'hui", yesterday: 'Hier', this_week: 'Cette semaine', just_now: "À l'instant",
      close: 'Fermer', previous: 'Précédent', next: 'Suivant', more: 'Plus', cancel: 'Annuler', delete: 'Supprimer',
      fav_add: 'Ajouter aux favoris', fav_del: 'Retirer des favoris',
      no_favs_pic: "Aucun favori. Touchez le cœur d'une image pour la garder ici.",
      no_favs_vid: "Aucun favori. Touchez le cœur d'une vidéo pour la garder ici.",
      open_pic: "Ouvrir l'image", open_vid: 'Lire la vidéo', result: 'Résultat', compare: 'Comparer',
      del_pics: "Supprimer définitivement {n} images ? Les photos envoyées pour elles sont supprimées aussi. Impossible d'annuler.",
      deleted_n: '{n} supprimée(s)', failed_n: '{n} non supprimée(s)', preparing: 'Préparation…',
      change_title: 'Modifier cette image', change_note: 'Décrivez ce que vous voulez changer. Cela utilise 1 crédit.',
      v_again: 'Faire une autre vidéo', v_play: 'Lire', v_pause: 'Pause', v_mute: 'Couper le son', v_unmute: 'Activer le son', v_full: 'Plein écran',
      v_failed: 'Échec de la création', v_failed_sub: 'Crédits remboursés', v_making: 'Création…',
      v_del: 'Supprimer cette vidéo définitivement ?', sel_pick: 'Touchez les images pour les sélectionner', link_copied: 'Copié',
      v_seek: 'Position dans la vidéo', sel_vid: 'Touchez les vidéos pour les sélectionner', del_vids: 'Supprimer définitivement {n} vidéos ? Impossible d\'annuler.',
    },
    ar: {
      all: 'الكل', favorites: 'المفضلة', select: 'تحديد', done: 'تم', selected: 'تم تحديد {n}',
      today: 'اليوم', yesterday: 'أمس', this_week: 'هذا الأسبوع', just_now: 'الآن',
      close: 'إغلاق', previous: 'السابق', next: 'التالي', more: 'المزيد', cancel: 'إلغاء', delete: 'حذف',
      fav_add: 'أضف إلى المفضلة', fav_del: 'أزل من المفضلة',
      no_favs_pic: 'لا توجد مفضلة بعد. اضغط على القلب في أي صورة لتبقى هنا.',
      no_favs_vid: 'لا توجد مفضلة بعد. اضغط على القلب في أي فيديو ليبقى هنا.',
      open_pic: 'افتح الصورة', open_vid: 'شغّل الفيديو', result: 'النتيجة', compare: 'قارن',
      del_pics: 'حذف {n} صور نهائيًا؟ ستُحذف أيضًا الصور التي رفعتها لها. لا يمكن التراجع.',
      deleted_n: 'تم حذف {n}', failed_n: 'تعذّر حذف {n}', preparing: 'جارٍ التحضير…',
      change_title: 'عدّل هذه الصورة', change_note: 'اكتب ما تريد تغييره. يستهلك رصيدًا واحدًا.',
      v_again: 'اصنع فيديو آخر', v_play: 'تشغيل', v_pause: 'إيقاف مؤقت', v_mute: 'كتم الصوت', v_unmute: 'تشغيل الصوت', v_full: 'ملء الشاشة',
      v_failed: 'تعذّر إنشاء الفيديو', v_failed_sub: 'أُعيد رصيدك', v_making: 'جارٍ الإنشاء…',
      v_del: 'حذف هذا الفيديو نهائيًا؟', sel_pick: 'اضغط على الصور لتحديدها', link_copied: 'تم النسخ',
      v_seek: 'موضع الفيديو', sel_vid: 'اضغط على الفيديوهات لتحديدها', del_vids: 'حذف {n} فيديوهات نهائيًا؟ لا يمكن التراجع.',
    },
  };
  const lang = () => { const l = (document.documentElement.lang || 'en').slice(0, 2); return TEXT[l] ? l : 'en'; };
  const loc = () => ({ en: 'en', fr: 'fr', ar: 'ar-u-nu-latn' })[lang()];
  const T = (k, vars) => {
    let s = TEXT[lang()][k] || TEXT.en[k] || k;
    if (vars) for (const [a, b] of Object.entries(vars)) s = s.split('{' + a + '}').join(String(b));
    return s;
  };

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => c != null && c !== false && n.append(c));
    return n;
  }

  // Line icons (fixed markup, never user text).
  const PATHS = {
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    sparkle: '<path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>',
    shuffle: '<path d="M16 4h4v4M20 4l-6.5 6.5M4 20l16-16M16 20h4v-4M20 20l-5.2-5.2M4 4l5 5"/>',
    left: '<path d="M14.5 6l-6 6 6 6"/>',
    right: '<path d="M9.5 6l6 6-6 6"/>',
    heart: '<path d="M12 20.3s-7.6-4.7-9.3-9.5C1.5 7.4 3.6 4.4 6.9 4.4c2 0 3.5 1 5.1 2.9 1.6-1.9 3.1-2.9 5.1-2.9 3.3 0 5.4 3 4.2 6.4-1.7 4.8-9.3 9.5-9.3 9.5z"/>',
    share: '<path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M5 20h14"/>',
    more: '<g fill="currentColor" stroke="none"><circle cx="5.5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18.5" cy="12" r="1.5"/></g>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    wand: '<path d="M4 20L15 9"/><path d="M14 4v3M12.5 5.5h3M19 9v3M17.5 10.5h3M18 3.5l1 1"/><path d="M13.5 8.5l2 2"/>',
    retry: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4h-4"/>',
    video: '<rect x="2.5" y="6" width="13.5" height="12" rx="2.5"/><path d="M16 10.2l5.5-3.2v10l-5.5-3.2z"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    play: '<path d="M8 5.2v13.6a.6.6 0 0 0 .9.5l11-6.8a.6.6 0 0 0 0-1L8.9 4.7a.6.6 0 0 0-.9.5z" fill="currentColor" stroke="none"/>',
    pause: '<g fill="currentColor" stroke="none"><rect x="6" y="4.5" width="4.2" height="15" rx="1.2"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2"/></g>',
    volume: '<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    muted: '<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
    expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    compare: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M12 5v14"/>',
    select: '<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.9 2.9 5.1-5.7"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8.5 8"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.2v.1"/>',
  };
  function icon(name, size) {
    const n = document.createElement('span');
    n.className = 'lx-ico' + (name === 'heart' ? ' lx-heart' : '');
    n.setAttribute('aria-hidden', 'true');
    n.innerHTML = `<svg viewBox="0 0 24 24" width="${size || 20}" height="${size || 20}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${PATHS[name] || ''}</svg>`;
    return n;
  }

  // ---------- Time ----------
  function ago(ms) {
    const s = Math.round((Date.now() - ms) / 1000);
    if (s < 60) return T('just_now');
    let rtf;
    try { rtf = new Intl.RelativeTimeFormat(loc(), { numeric: 'auto' }); } catch (e) { rtf = null; }
    const m = Math.round(s / 60);
    const h = Math.round(m / 60);
    const d = Math.round(h / 24);
    if (rtf && m < 60) return rtf.format(-m, 'minute');
    if (rtf && h < 24) return rtf.format(-h, 'hour');
    if (rtf && d < 7) return rtf.format(-d, 'day');
    try { return new Intl.DateTimeFormat(loc(), { day: 'numeric', month: 'short' }).format(ms); } catch (e) { return new Date(ms).toLocaleDateString(); }
  }

  // Newest first in, groups out: Today, Yesterday, This week, then one group per month.
  function groupByDay(list, get) {
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const DAY = 864e5;
    const groups = [];
    const seen = new Map();
    list.forEach((it) => {
      const t = get(it);
      let key; let label;
      if (t >= startToday) { key = 'today'; label = T('today'); }
      else if (t >= startToday - DAY) { key = 'yesterday'; label = T('yesterday'); }
      else if (t >= startToday - 6 * DAY) { key = 'week'; label = T('this_week'); }
      else {
        const d = new Date(t);
        key = d.getFullYear() + '-' + d.getMonth();
        try { label = new Intl.DateTimeFormat(loc(), { month: 'long', year: 'numeric' }).format(d); } catch (e) { label = key; }
      }
      if (!seen.has(key)) { const g = { key, label, items: [] }; seen.set(key, g); groups.push(g); }
      seen.get(key).items.push(it);
    });
    return groups;
  }

  // ---------- Small pieces ----------
  let toastTimer = null;
  function toast(msg) {
    let n = document.querySelector('.lx-toast');
    if (!n) { n = el('div', { class: 'lx-toast', role: 'status' }); document.body.append(n); }
    n.textContent = msg;
    requestAnimationFrame(() => n.classList.add('lx-on'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => n.classList.remove('lx-on'), 2600);
  }

  // Filter chips: defs = [{ id, label, count?, icon? }].
  function chips(defs, active, onPick) {
    return el('div', { class: 'gx-chips', role: 'group' }, defs.map((d) => el('button', {
      type: 'button', class: 'gx-chip', 'aria-pressed': String(d.id === active), onclick: () => onPick(d.id),
    }, d.icon ? icon(d.icon, 16) : null, el('span', { text: d.label }), d.count != null ? el('span', { class: 'gx-n', text: String(d.count) }) : null)));
  }

  // A thumbnail picture: the whole picture over a soft blurred copy of itself, so any shape fills the frame.
  function thumb(url) {
    const common = { src: url, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false' };
    return [el('img', { ...common, class: 'gx-bg', 'aria-hidden': 'true' }), el('img', { ...common, class: 'gx-img' })];
  }
  // Shimmer while it loads, a "tap to retry" state when it fails.
  function watch(frame, img) {
    frame.classList.add('is-loading');
    const ok = () => frame.classList.remove('is-loading', 'is-broken');
    img.addEventListener('load', ok);
    img.addEventListener('error', () => { frame.classList.remove('is-loading'); frame.classList.add('is-broken'); });
    if (img.complete && img.naturalWidth) ok();
  }
  function reload(frame) {
    frame.classList.remove('is-broken');
    frame.classList.add('is-loading');
    frame.querySelectorAll('img').forEach((im) => { const s = im.src; im.src = ''; im.src = s; });
  }

  function favorite(id, on) {
    return api('/api/favorites/' + encodeURIComponent(id), { method: on ? 'PUT' : 'DELETE' });
  }

  // ---------- Bottom sheets ----------
  const sheets = [];
  const closeSheets = () => sheets.slice().forEach((c) => c(null));

  function openSheet(build, label) {
    return new Promise((resolve) => {
      const prev = document.activeElement;
      const back = el('div', { class: 'lx-back' });
      const sheet = el('div', { class: 'lx-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': label || '' });
      let finished = false;
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); return; }
        if (e.key !== 'Tab') return;
        const f = [...sheet.querySelectorAll('button:not(:disabled), a[href], input, textarea')];
        if (!f.length) return;
        const first = f[0]; const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      };
      function close(value) {
        if (finished) return;
        finished = true;
        document.removeEventListener('keydown', onKey, true);
        const i = sheets.indexOf(close);
        if (i > -1) sheets.splice(i, 1);
        back.classList.remove('lx-on');
        sheet.classList.remove('lx-on');
        setTimeout(() => { back.remove(); sheet.remove(); }, 220);
        try { if (prev && prev.isConnected) prev.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        resolve(value);
      }
      sheets.push(close);
      build(sheet, close);
      back.addEventListener('click', () => close(null));
      document.body.append(back, sheet);
      document.addEventListener('keydown', onKey, true);
      requestAnimationFrame(() => {
        back.classList.add('lx-on');
        sheet.classList.add('lx-on');
        const f = sheet.querySelector('[data-first]') || sheet.querySelector('button, input, textarea, a');
        if (f) f.focus({ preventScroll: true });
      });
    });
  }

  // items: [{ id, icon, label, hint?, danger?, disabled?, href? }] -> resolves the chosen id (or null).
  function menu({ title, items }) {
    return openSheet((sheet, close) => {
      sheet.append(el('span', { class: 'lx-grab', 'aria-hidden': 'true' }));
      if (title) sheet.append(el('div', { class: 'lx-sh-title', dir: 'auto', text: title }));
      const rows = el('div', { class: 'lx-rows' });
      items.filter(Boolean).forEach((it) => {
        const kids = [icon(it.icon, 20), el('span', { class: 'lx-row-t' }, el('span', { text: it.label }), it.hint ? el('small', { text: it.hint }) : null)];
        const cls = 'lx-row' + (it.danger ? ' is-danger' : '');
        rows.append(it.href
          ? el('a', { class: cls, href: it.href }, kids)
          : el('button', { type: 'button', class: cls, disabled: it.disabled, onclick: () => close(it.id) }, kids));
      });
      sheet.append(rows);
    }, title);
  }

  function dialogHead(sheet, title, text) {
    sheet.classList.add('lx-dlg');
    sheet.append(el('span', { class: 'lx-grab', 'aria-hidden': 'true' }), el('h3', { class: 'lx-dlg-t', text: title }));
    if (text) sheet.append(el('p', { class: 'lx-dlg-p', text }));
  }

  // -> true / false
  function confirmBox({ title, text, yes, no, danger }) {
    return openSheet((sheet, close) => {
      dialogHead(sheet, title, text);
      sheet.append(el('div', { class: 'lx-dlg-btns' },
        el('button', { type: 'button', class: 'btn btn-ghost', 'data-first': danger ? '' : null, text: no || T('cancel'), onclick: () => close(false) }),
        el('button', { type: 'button', class: 'btn ' + (danger ? 'lx-btn-danger' : 'btn-primary'), 'data-first': danger ? null : '', text: yes, onclick: () => close(true) })));
    }, title).then((v) => v === true);
  }

  // -> the typed text, or null when cancelled
  function ask({ title, text, placeholder, value, yes, max }) {
    return openSheet((sheet, close) => {
      dialogHead(sheet, title, text);
      const ta = el('textarea', { class: 'input lx-ta', rows: '3', maxlength: String(max || 500), placeholder: placeholder || '', 'aria-label': title, 'data-first': '' });
      ta.value = value || '';
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); close(ta.value); }
      });
      sheet.append(ta, el('div', { class: 'lx-dlg-btns' },
        el('button', { type: 'button', class: 'btn btn-ghost', text: T('cancel'), onclick: () => close(null) }),
        el('button', { type: 'button', class: 'btn btn-primary', text: yes, onclick: () => close(ta.value) })));
    }, title);
  }

  // ---------- Full-screen viewer ----------
  // cfg: { items, index, label, title(item), sub(item), render(item, slide, ctl) -> cleanup?, preload(item),
  //        sub(item) may return a string or a list of pieces, actions(item, ctl) -> [{ id, icon, label, primary?, pressed?, disabled?, onClick }], onClose }
  // ctl:  { root, state, index, item(), refresh() (title + buttons), redraw() (the whole slide), remove(id), close() }
  let current = null;
  function viewer(cfg) {
    if (current) current.close(true);
    const list = cfg.items.slice();
    let index = Math.max(0, Math.min(cfg.index || 0, list.length - 1));
    let cleanup = null;
    let closed = false;
    const state = {};
    const prevFocus = document.activeElement;

    const root = el('div', { class: 'lx-view', role: 'dialog', 'aria-modal': 'true', 'aria-label': cfg.label || '' });
    const stage = el('div', { class: 'lx-stage', dir: 'ltr' });
    const titleEl = el('div', { class: 'lx-title' });
    const countEl = el('span', { class: 'lx-count' });
    const closeBtn = el('button', { type: 'button', class: 'lx-x', 'aria-label': T('close'), onclick: () => close() }, icon('close', 22));
    const prev = el('button', { type: 'button', class: 'lx-nav lx-prev', 'aria-label': T('previous'), onclick: () => go(-1) }, icon('left', 24));
    const next = el('button', { type: 'button', class: 'lx-nav lx-next', 'aria-label': T('next'), onclick: () => go(1) }, icon('right', 24));
    const bar = el('div', { class: 'lx-bar' });
    root.append(stage, el('div', { class: 'lx-top' }, closeBtn, titleEl, countEl), prev, next, bar);

    function paint() {
      const it = list[index];
      const keep = bar.contains(document.activeElement) ? document.activeElement.getAttribute('data-act') : null;
      // The title is the customer's own words (any language); the line under it may be a list of pieces ("720p", "9:16"),
      // each kept in its own bidi island so Arabic text cannot shuffle them.
      const sub = cfg.sub ? cfg.sub(it) : '';
      const small = el('small', { dir: 'auto' });
      if (Array.isArray(sub)) sub.filter(Boolean).forEach((tk, i) => { if (i) small.append(' · '); small.append(el('bdi', { text: tk })); });
      else small.textContent = sub;
      titleEl.replaceChildren(el('strong', { dir: 'auto', text: cfg.title ? cfg.title(it) : '' }), small);
      countEl.textContent = `${index + 1} / ${list.length}`;
      prev.disabled = index === 0;
      next.disabled = index === list.length - 1;
      bar.replaceChildren(...(cfg.actions(it, ctl) || []).filter(Boolean).map((a) => el('button', {
        type: 'button', class: 'lx-act' + (a.primary ? ' is-primary' : ''), 'data-act': a.id, 'aria-label': a.label,
        'aria-pressed': a.pressed === undefined ? null : String(!!a.pressed), disabled: a.disabled, onclick: () => a.onClick(),
      }, a.icon ? icon(a.icon, 22) : null, a.primary ? el('span', { text: a.label }) : null)));
      if (keep) { const b = bar.querySelector(`[data-act="${keep}"]`); if (b) b.focus({ preventScroll: true }); }
    }

    function show(i, dir) {
      if (cleanup) { try { cleanup(); } catch (e) { /* ignore */ } cleanup = null; }
      index = i;
      const slide = el('div', { class: 'lx-slide' + (dir ? ' lx-from-' + dir : '') });
      stage.replaceChildren(slide);
      cleanup = cfg.render(list[index], slide, ctl) || null;
      paint();
      if (cfg.preload) [list[index - 1], list[index + 1]].forEach((x) => x && cfg.preload(x));
    }
    function go(d) {
      const n = index + d;
      if (n < 0 || n >= list.length) return;
      show(n, d > 0 ? 'next' : 'prev');
    }

    // Swipe left or right on the picture; the compare slider and video controls keep their own drags.
    let sx = 0; let sy = 0; let dx = 0; let dragging = false; let axis = null;
    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-noswipe]') || (e.pointerType === 'mouse' && e.button !== 0)) return;
      sx = e.clientX; sy = e.clientY; dx = 0; dragging = true; axis = null;
    });
    stage.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (!axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) axis = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'x' : 'y';
      const slide = stage.firstElementChild;
      if (axis === 'x' && slide) {
        const edge = (dx > 0 && index === 0) || (dx < 0 && index === list.length - 1);
        slide.style.transition = 'none';
        slide.style.transform = `translateX(${edge ? dx / 4 : dx}px)`;
      }
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      const slide = stage.firstElementChild;
      if (axis === 'x' && Math.abs(dx) > 60) {
        const d = dx < 0 ? 1 : -1;
        if (index + d >= 0 && index + d < list.length) { go(d); return; }
      }
      if (slide) { slide.style.transition = 'transform .2s ease'; slide.style.transform = ''; }
    };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);

    function onKey(e) {
      if (sheets.length || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
    }
    // The phone's back button closes the viewer instead of leaving the page.
    const onPop = () => close(true);

    function close(fromPop) {
      if (closed) return;
      closed = true;
      closeSheets();
      if (cleanup) { try { cleanup(); } catch (e) { /* ignore */ } cleanup = null; }
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', onPop);
      document.body.classList.remove('lx-lock');
      root.classList.remove('lx-on');
      setTimeout(() => root.remove(), 200);
      if (current === ctl) current = null;
      if (fromPop !== true && history.state && history.state.lxv) history.back();
      try { if (prevFocus && prevFocus.isConnected) prevFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      if (cfg.onClose) cfg.onClose();
    }

    const ctl = {
      root, state,
      get index() { return index; },
      item: () => list[index],
      refresh: paint,
      redraw() { show(index); },
      close,
      remove(id) {
        const i = list.findIndex((x) => x.id === id);
        if (i < 0) return;
        list.splice(i, 1);
        if (!list.length) { close(); return; }
        if (i === index) show(Math.min(index, list.length - 1), 'next');
        else { if (i < index) index -= 1; paint(); }
      },
    };
    current = ctl;

    document.body.append(root);
    document.body.classList.add('lx-lock');
    try { history.pushState({ lxv: 1 }, ''); } catch (e) { /* ignore */ }
    window.addEventListener('popstate', onPop);
    document.addEventListener('keydown', onKey);
    show(index);
    requestAnimationFrame(() => root.classList.add('lx-on'));
    closeBtn.focus({ preventScroll: true });
    return ctl;
  }

  // ---------- Recent prompts (kept on this device only) ----------
  // recent('img') -> { list(), add(text), clear() }: the last few things the customer asked for, newest first.
  function recent(key, max) {
    const k = 'lamsa_recent_' + key;
    const cap = max || 6;
    const read = () => { try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch (e) { return []; } };
    const write = (v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
    return {
      list: read,
      add(text) {
        const t = String(text || '').trim().slice(0, 400);
        if (t.length < 3) return;
        write([t, ...read().filter((x) => x !== t)].slice(0, cap));
      },
      clear() { write([]); },
    };
  }

  // A row of small pills: items = [{ label, onclick, icon?, title? }]. Used for ideas and recent prompts.
  function pills(items, cls) {
    return el('div', { class: 'gx-pills ' + (cls || ''), role: 'group' }, items.map((d) => el('button', {
      type: 'button', class: 'gx-pill', title: d.title || '', onclick: d.onclick,
    }, d.icon ? icon(d.icon, 15) : null, el('span', { dir: 'auto', text: d.label }))));
  }

  window.LamsaUI = { T, el, icon, ago, groupByDay, toast, chips, thumb, watch, reload, favorite, menu, confirm: confirmBox, ask, viewer, recent, pills, sheet: openSheet };
})();
