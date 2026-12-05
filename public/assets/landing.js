// Lamsa Studio landing page: tap-to-touch hero, "I sell…" switcher, feed preview, free try,
// price calculator, seasonal banner and live counter.
(function () {
  const t = (k) => window.i18n.t(k);
  const $ = (id) => document.getElementById(id);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  const numFmt = () => new Intl.NumberFormat(window.i18n.lang === 'en' ? 'en-US' : 'fr-FR');
  const fmt = (n) => numFmt().format(Math.round(n));
  const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

  // ---------- Products by category: the phone photo, then what Lamsa made from it ----------
  const A = 'assets/';
  const CATS = {
    perfume: { before: A + 'showcase/b-perfume-before.webp', scenes: [['studio', A + 'showcase/b-perfume-after.webp'], ['marble', A + 'cats/c-perfume-marble.webp'], ['sale', A + 'cats/c-perfume-sale.webp']], feed: 1, price: 4500 },
    clothes: { before: A + 'cats/c-clothes-before.webp', scenes: [['studio', A + 'cats/c-clothes-studio.webp'], ['life', A + 'cats/c-clothes-life.webp'], ['sale', A + 'cats/c-clothes-sale.webp']], feed: 1, price: 3200 },
    beauty: { before: A + 'cats/c-beauty-before.webp', scenes: [['studio', A + 'cats/c-beauty-studio.webp'], ['flatlay', A + 'cats/c-beauty-flatlay.webp']], feed: 1, price: 2400 },
    food: { before: A + 'cats/c-food-before.webp', scenes: [['studio', A + 'cats/c-food-studio.webp'], ['ramadan', A + 'cats/c-food-ramadan.webp']], feed: 1, price: 1800 },
    bags: { before: A + 'cats/c-bag-before.webp', scenes: [['studio', A + 'cats/c-bag-studio.webp'], ['marble', A + 'cats/c-bag-marble.webp']], feed: 1, price: 6500 },
    watches: { before: A + 'cats/c-access-before.webp', scenes: [['studio', A + 'cats/c-access-studio.webp'], ['dark', A + 'cats/c-access-dark.webp']], feed: 1, price: 8900 },
  };
  const CAT_ORDER = ['perfume', 'clothes', 'beauty', 'food', 'bags', 'watches'];
  const frames = (c) => [{ src: CATS[c].before, key: 'sc_phone' }].concat(CATS[c].scenes.map(([k, src]) => ({ src, key: 'sc_' + k })));

  // ---------- Seasons (lunar dates are the expected ones; update them each year) ----------
  const SEASONS = [
    { id: 'ramadan', from: '2027-01-25', to: '2027-03-08', cat: 'food', img: A + 'cats/c-food-ramadan.webp' },
    { id: 'eid', from: '2027-03-09', to: '2027-03-15', cat: 'perfume', img: A + 'cats/c-perfume-marble.webp' },
    { id: 'adha', from: '2027-05-05', to: '2027-05-19', cat: 'food', img: A + 'cats/c-food-studio.webp' },
    { id: 'ramadan', from: '2028-01-14', to: '2028-02-25', cat: 'food', img: A + 'cats/c-food-ramadan.webp' },
    { id: 'eid', from: '2028-02-26', to: '2028-03-03', cat: 'perfume', img: A + 'cats/c-perfume-marble.webp' },
    { id: 'adha', from: '2028-04-24', to: '2028-05-08', cat: 'food', img: A + 'cats/c-food-studio.webp' },
    // Every year (month-day):
    { id: 'summer', md: ['06-15', '08-20'], cat: 'beauty', img: A + 'cats/c-beauty-flatlay.webp' },
    { id: 'school', md: ['08-21', '09-30'], cat: 'bags', img: A + 'cats/c-bag-studio.webp' },
    { id: 'blackfriday', md: ['11-20', '11-30'], cat: 'watches', img: A + 'cats/c-access-dark.webp' },
    { id: 'winter', md: ['12-01', '01-31'], cat: 'clothes', img: A + 'cats/c-clothes-sale.webp' },
  ];
  function currentSeason() {
    const forced = new URLSearchParams(location.search).get('season');
    if (forced) return SEASONS.find((s) => s.id === forced) || null;
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const ymd = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const md = ymd.slice(5);
    for (const s of SEASONS) {
      if (s.from && ymd >= s.from && ymd <= s.to) return s;
      if (s.md) {
        const [a, b] = s.md;
        if (a <= b ? md >= a && md <= b : md >= a || md <= b) return s;
      }
    }
    return null;
  }
  const season = currentSeason();

  function renderSeason() {
    const box = $('season');
    if (!season || sessionStorage.getItem('lamsa_season_hide') === season.id) { box.hidden = true; return; }
    box.hidden = false;
    $('seasonImg').src = season.img;
    $('seasonTitle').textContent = t(`ss_${season.id}_t`);
    $('seasonText').textContent = t(`ss_${season.id}_d`);
  }
  $('seasonClose').addEventListener('click', () => {
    try { sessionStorage.setItem('lamsa_season_hide', season.id); } catch (e) {}
    $('season').hidden = true;
  });

  // ---------- Hero: tap the picture, it ripples into the next version ----------
  let cat = store.get('lamsa_cat');
  if (!CATS[cat]) cat = season ? season.cat : 'perfume';
  let idx = 0;
  const stage = $('stage');

  function renderSell() {
    const box = $('sellChips');
    box.replaceChildren(...CAT_ORDER.map((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lp-cat';
      b.textContent = t('cat_' + c);
      b.setAttribute('aria-pressed', String(c === cat));
      b.addEventListener('click', () => setCat(c, true));
      return b;
    }));
    const on = box.querySelector('[aria-pressed="true"]');
    if (on) box.scrollLeft += on.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - on.offsetWidth) / 2;
  }

  function renderStageMeta() {
    const fr = frames(cat);
    $('stageTag').textContent = t(fr[idx].key);
    $('stageDots').replaceChildren(...fr.map((f, i) => {
      const d = document.createElement('i');
      if (i === idx) d.className = 'on';
      return d;
    }));
  }

  function preload(c) { frames(c).forEach((f) => { const i = new Image(); i.src = f.src; }); }

  function showFrame(x, y, animate) {
    const fr = frames(cat)[idx];
    const img = document.createElement('img');
    img.alt = '';
    img.src = fr.src;
    img.decoding = 'async';
    const old = [...stage.querySelectorAll('img')];
    if (!animate || reduce) {
      old.forEach((o) => o.remove());
      stage.prepend(img);
    } else {
      img.className = 'in';
      img.style.setProperty('--x', x + '%');
      img.style.setProperty('--y', y + '%');
      const last = old[old.length - 1];
      if (last) last.after(img); else stage.prepend(img);
      const done = () => old.forEach((o) => o.remove());
      img.addEventListener('transitionend', done, { once: true });
      setTimeout(done, 1100);
      const go = () => requestAnimationFrame(() => requestAnimationFrame(() => img.classList.add('go')));
      if (img.complete) go(); else { img.onload = go; img.onerror = go; }
      ripple(x, y);
    }
    renderStageMeta();
  }

  function ripple(x, y) {
    if (reduce) return;
    const r = document.createElement('span');
    r.className = 'lp-ripple';
    r.style.left = x + '%';
    r.style.top = y + '%';
    stage.append(r);
    setTimeout(() => r.remove(), 1000);
  }

  function next(x = 50, y = 50) {
    idx = (idx + 1) % frames(cat).length;
    showFrame(x, y, true);
  }

  function setCat(c, byUser) {
    cat = c;
    idx = 0;
    if (byUser) store.set('lamsa_cat', c);
    preload(c);
    renderSell();
    showFrame(50, 50, false);
    renderFeed();
    renderDemo();
    restartAuto();
  }

  stage.addEventListener('click', (e) => {
    const r = stage.getBoundingClientRect();
    const fromPointer = e.detail > 0 && e.clientX;
    const x = fromPointer ? ((e.clientX - r.left) / r.width) * 100 : 50;
    const y = fromPointer ? ((e.clientY - r.top) / r.height) * 100 : 50;
    if (!stage.classList.contains('touched') && window.lamsaHit) window.lamsaHit('tap');
    stage.classList.add('touched');
    next(x, y);
    restartAuto();
  });

  // Moves on by itself until the visitor touches it, but only while it is on screen.
  let auto = null;
  let onScreen = true;
  function restartAuto() {
    clearInterval(auto);
    if (reduce) return;
    auto = setInterval(() => {
      if (!document.hidden && onScreen) next(30 + Math.random() * 40, 30 + Math.random() * 40);
    }, stage.classList.contains('touched') ? 6000 : 3200);
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((es) => { onScreen = es[0].isIntersecting; }).observe(stage);
  }

  // ---------- Live counter (shown only once the number is worth showing) ----------
  let counter = null;
  fetch('/api/public-stats')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d && d.week >= d.show_from) { counter = d.week; renderCounter(); }
    })
    .catch(() => {});
  function renderCounter() {
    if (counter == null) return;
    $('counter').hidden = false;
    $('counterText').textContent = fill(t('l3_counter'), { n: fmt(counter) });
  }

  // ---------- See it in the feed ----------
  let feedKind = 'post';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ICON = {
    heart: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    chat: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M20 12a8 8 0 0 1-11.7 7.1L4 20l1-4A8 8 0 1 1 20 12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    send: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M21 3L10 14M21 3l-7 18-4-7-7-4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    save: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  };
  function renderFeed() {
    document.querySelectorAll('[data-feed]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.feed === feedKind)));
    const c = CATS[cat];
    const img = esc(c.scenes[c.feed][1]);
    const name = esc(t('fdn_' + cat));
    const price = `${fmt(c.price)} ${esc(t('fd_dzd'))}`;
    const shop = esc(t('fd_shop'));
    const avatar = '<span class="fd-av"><span class="logo-mark"></span></span>';
    let html;
    if (feedKind === 'post') {
      html = `<div class="fd-post">
        <div class="fd-head">${avatar}<div><b>${shop}</b><small>${esc(t('fd_city'))}</small></div></div>
        <img src="${img}" alt="">
        <div class="fd-acts">${ICON.heart}${ICON.chat}${ICON.send}<span class="fd-sp"></span>${ICON.save}</div>
        <p class="fd-cap"><b>${shop}</b> ${esc(t('fd_new'))} ${name} · ${price}</p>
      </div>`;
    } else if (feedKind === 'status') {
      html = `<div class="fd-status">
        <div class="fd-bars"><i class="on"></i><i></i><i></i></div>
        <div class="fd-head">${avatar}<div><b>${shop}</b><small>${esc(t('fd_now'))}</small></div></div>
        <div class="fd-st-img" style="--bg:url('${img}')"><img src="${img}" alt=""></div>
        <p class="fd-st-cap">${name} · ${price}</p>
        <div class="fd-reply">${esc(t('fd_reply'))}</div>
      </div>`;
    } else {
      html = `<div class="fd-market">
        <img src="${img}" alt="">
        <div class="fd-m-body">
          <p class="fd-price">${price}</p>
          <p class="fd-title">${name}</p>
          <p class="fd-city">${esc(t('fd_city'))}</p>
          <span class="btn btn-primary btn-sm fd-btn">${esc(t('fd_msg'))}</span>
        </div>
      </div>`;
    }
    $('feedScreen').innerHTML = html;
  }
  document.querySelectorAll('[data-feed]').forEach((b) => {
    b.addEventListener('click', () => { feedKind = b.dataset.feed; renderFeed(); });
  });

  // ---------- Before / after slider follows the chosen category ----------
  function renderDemo() {
    const box = $('demoCompare');
    box.innerHTML = '';
    const c = CATS[cat];
    if (window.createCompare) box.append(window.createCompare(c.before, c.scenes[0][1], { beforeLabel: t('cmp_before'), afterLabel: t('cmp_after') }));
  }

  // ---------- Free try (no account) ----------
  let tryFile = null;
  let tsId = null;
  const tryState = (s) => { $('tryForm').hidden = s !== 'form'; $('tryWork').hidden = s !== 'work'; $('tryResult').hidden = s !== 'result'; };
  const tryError = (msg) => { const e = $('tryError'); e.textContent = msg || ''; e.hidden = !msg; };

  async function shrink(file) {
    // Phone photos can be 5+ MB: send at most 1600 px, which is plenty for the image service.
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      if (scale === 1 && file.size < 2.5 * 1024 * 1024) return file;
      const cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * scale);
      cv.height = Math.round(bmp.height * scale);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.9));
      return blob || file;
    } catch (e) {
      return file;
    }
  }

  $('tryFile').addEventListener('change', async (e) => {
    tryError('');
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { tryError(t('try_bad_file')); return; }
    tryFile = await shrink(f);
    const prev = $('tryPreview');
    if (prev.dataset.url) URL.revokeObjectURL(prev.dataset.url);
    prev.dataset.url = URL.createObjectURL(tryFile);
    prev.src = prev.dataset.url;
    prev.hidden = false;
    $('tryDrop').classList.add('has');
  });

  function setupTurnstile() {
    fetch('/api/config').then((r) => (r.ok ? r.json() : null)).then((cfg) => {
      if (!cfg || !cfg.turnstile_site_key) return;
      const box = $('tryTs');
      box.hidden = false;
      window.onTryTurnstile = () => {
        tsId = window.turnstile.render(box, { sitekey: cfg.turnstile_site_key, language: window.i18n.lang });
      };
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTryTurnstile&render=explicit';
      s.async = true;
      document.head.append(s);
    }).catch(() => {});
  }

  let tick = null;
  $('tryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    tryError('');
    if (!tryFile) { tryError(t('try_need_file')); return; }
    const fd = new FormData();
    fd.append('image', tryFile, 'product.jpg');
    fd.append('scene', (document.querySelector('input[name="tryScene"]:checked') || {}).value || 'studio');
    if (tsId !== null) fd.append('turnstile', window.turnstile.getResponse(tsId) || '');
    tryState('work');
    const start = Date.now();
    $('tryTime').textContent = '0 s';
    tick = setInterval(() => { $('tryTime').textContent = Math.round((Date.now() - start) / 1000) + ' s'; }, 1000);
    try {
      const res = await fetch('/api/try', { method: 'POST', body: fd, credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = res.status === 429 ? (/already used/i.test(data.error || '') ? t('try_limit') : t('try_full')) : (data.error || t('try_err'));
        throw new Error(msg);
      }
      store.set('lamsa_try', JSON.stringify({ url: data.preview_url, at: Date.now() }));
      showTryResult(data.preview_url);
    } catch (err) {
      tryState('form');
      tryError(err.message || t('try_err'));
      if (tsId !== null) window.turnstile.reset(tsId);
    } finally {
      clearInterval(tick);
    }
  });

  // Shows the watermarked picture. Loads it with fetch so we know why it fails, tries a few times
  // (the preview can take a few seconds to be ready), and never leaves an empty box.
  let previewUrl = '';
  let previewObj = '';
  async function loadPreview() {
    const img = $('tryOut');
    const msg = $('tryPrevMsg');
    const retry = $('tryPrevRetry');
    img.hidden = true;
    $('tryNoPrev').hidden = false;
    retry.hidden = true;
    msg.dataset.i18n = 'try_prev_wait';
    msg.textContent = t('try_prev_wait');
    const waits = [0, 2000, 4000, 8000];
    for (const wait of waits) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      let res;
      try {
        res = await fetch(previewUrl, { credentials: 'same-origin', cache: 'no-store' });
      } catch (e) { continue; }  // offline for a moment: try again
      if (res.ok) {
        const blob = await res.blob();
        if (previewObj) URL.revokeObjectURL(previewObj);
        previewObj = URL.createObjectURL(blob);
        img.src = previewObj;
        img.hidden = false;
        $('tryNoPrev').hidden = true;
        return;
      }
      if (res.status === 410) {  // already moved into an account
        msg.dataset.i18n = 'try_claimed';
        msg.textContent = t('try_claimed');
        return;
      }
      if (res.status === 404) break;  // gone: no point waiting
    }
    msg.dataset.i18n = 'try_prev_fail';
    msg.textContent = t('try_prev_fail');
    retry.hidden = false;
  }
  $('tryPrevRetry').addEventListener('click', loadPreview);

  function showTryResult(url) {
    previewUrl = url;
    tryState('result');
    loadPreview();
  }

  // A try made earlier from this browser (kept 3 days) is shown again instead of the form.
  function restoreTry() {
    let saved = null;
    try { saved = JSON.parse(store.get('lamsa_try') || 'null'); } catch (e) {}
    if (saved && saved.url && Date.now() - saved.at < 3 * 24 * 3600 * 1000) showTryResult(saved.url);
    else { store.del('lamsa_try'); tryState('form'); setupTurnstile(); }
  }

  // ---------- Price calculator ----------
  let PACKS = [{ id: 'starter', credits: 10, dzd: 350 }, { id: 'shop', credits: 35, dzd: 900 }, { id: 'pro', credits: 120, dzd: 2800 }];
  const PACK_NAMES = { starter: 'Starter', shop: 'Shop', pro: 'Pro' };
  fetch('/api/packs').then((r) => (r.ok ? r.json() : null)).then((p) => { if (Array.isArray(p) && p.length) { PACKS = p; renderCalc(); } }).catch(() => {});
  let perProduct = 3;

  // Cheapest mix of packs giving at least `need` credits.
  function cheapest(need) {
    const max = need + Math.max(...PACKS.map((p) => p.credits));
    const cost = new Array(max + 1).fill(Infinity);
    const pick = new Array(max + 1).fill(-1);
    cost[0] = 0;
    for (let i = 1; i <= max; i++) {
      for (let j = 0; j < PACKS.length; j++) {
        const c = cost[Math.max(0, i - PACKS[j].credits)] + PACKS[j].dzd;
        if (c < cost[i]) { cost[i] = c; pick[i] = j; }
      }
    }
    let best = need;
    for (let i = need; i <= max; i++) if (cost[i] < cost[best]) best = i;
    const count = {};
    for (let i = best; i > 0;) { const j = pick[i]; count[PACKS[j].id] = (count[PACKS[j].id] || 0) + 1; i = Math.max(0, i - PACKS[j].credits); }
    return { dzd: cost[best], count };
  }

  function renderCalc() {
    const products = +$('calcProducts').value;
    const price = Math.max(0, +$('calcPrice').value || 0);
    const pics = products * perProduct;
    $('calcProductsOut').textContent = fmt(products);
    document.querySelectorAll('[data-per]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.per === perProduct)));
    const photog = pics * price;
    const mix = cheapest(pics);
    const max = Math.max(photog, mix.dzd, 1);
    $('calcPics').textContent = fill(t('calc_pics'), { n: fmt(pics) });
    $('calcPhotog').textContent = `${fmt(photog)} ${t('fd_dzd')}`;
    $('calcLamsa').textContent = `${fmt(mix.dzd)} ${t('fd_dzd')}`;
    $('calcBarP').style.width = (photog / max) * 100 + '%';
    $('calcBarL').style.width = Math.max(2, (mix.dzd / max) * 100) + '%';
    const save = photog > mix.dzd ? Math.round((1 - mix.dzd / photog) * 100) : 0;
    $('calcSave').hidden = save <= 0;
    $('calcSave').textContent = fill(t('calc_save'), { p: save });
    $('calcMix').textContent = t('calc_packs') + ' ' + PACKS.filter((p) => mix.count[p.id]).map((p) => `${mix.count[p.id]} × ${PACK_NAMES[p.id] || p.id}`).join(' + ');
  }
  $('calcProducts').addEventListener('input', renderCalc);
  $('calcPrice').addEventListener('input', renderCalc);
  document.querySelectorAll('[data-per]').forEach((b) => b.addEventListener('click', () => { perProduct = +b.dataset.per; renderCalc(); }));

  // ---------- Signed in? Calls to action go to the studio, and the free try is hidden ----------
  fetch('/api/me', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((user) => {
      if (!user) { restoreTry(); return; }
      document.body.classList.add('signed-in');
      document.querySelectorAll('a[href^="login.html"]').forEach((a) => { a.href = 'app.html'; });
      $('navAuth').hidden = true;
      const start = $('navStart');
      start.dataset.i18n = 'my_studio';
      start.textContent = t('my_studio');
      document.querySelectorAll('[data-try-only]').forEach((el) => { el.hidden = true; });
      // The free try button is gone, so the studio button becomes the main one.
      const heroSignup = $('heroSignup');
      if (heroSignup) heroSignup.classList.replace('btn-ghost', 'btn-primary');
    })
    .catch(() => restoreTry());

  // ---------- Language ----------
  function renderAll() {
    renderSeason();
    renderSell();
    renderStageMeta();
    renderCounter();
    renderFeed();
    renderDemo();
    renderCalc();
    stage.setAttribute('aria-label', t('l3_stage_label'));
    $('seasonClose').setAttribute('aria-label', t('ss_close'));
  }
  let first = true;
  document.addEventListener('i18n:change', () => {
    renderAll();
    if (first) { first = false; preload(cat); showFrame(50, 50, false); restartAuto(); }
  });
})();
