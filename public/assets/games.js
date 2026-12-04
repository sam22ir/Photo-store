// Mini games to play while a picture is being made: Snake, Memory and 2048.
// Self-contained: builds its own bottom sheet. The studio calls LamsaGames.open(), LamsaGames.done()
// and LamsaGames.onSee(fn). Works with touch (swipe and big buttons) and the keyboard.
(function () {
  'use strict';

  const TEXT = {
    en: {
      failed: 'Your picture did not work this time. You were not charged.', why: 'See why',
      title: 'Play while you wait', snake: 'Snake', memory: 'Memory', g2048: '2048',
      score: 'Score', best: 'Best', moves: 'Moves', play: 'Play', again: 'Play again', close: 'Close',
      ready: 'Your picture is ready!', see: 'See it', over: 'Game over', won: 'You found them all!',
      snakeHelp: 'Swipe or use the arrows. Eat the dots, avoid the walls and your tail.',
      memoryHelp: 'Find the pairs in as few moves as you can.',
      g2048Help: 'Swipe to slide the tiles. Same numbers join. Reach 2048!',
      up: 'Up', down: 'Down', left: 'Left', right: 'Right', paused: 'Paused',
    },
    fr: {
      failed: 'Votre image n\'a pas fonctionné cette fois. Vous n\'avez pas été débité.', why: 'Voir pourquoi',
      title: 'Jouez en attendant', snake: 'Serpent', memory: 'Mémoire', g2048: '2048',
      score: 'Score', best: 'Record', moves: 'Coups', play: 'Jouer', again: 'Rejouer', close: 'Fermer',
      ready: 'Votre image est prête !', see: 'La voir', over: 'Perdu', won: 'Toutes les paires trouvées !',
      snakeHelp: 'Glissez ou utilisez les flèches. Mangez les points, évitez les murs et votre queue.',
      memoryHelp: 'Trouvez les paires en un minimum de coups.',
      g2048Help: 'Glissez pour déplacer les tuiles. Les mêmes nombres fusionnent. Atteignez 2048 !',
      up: 'Haut', down: 'Bas', left: 'Gauche', right: 'Droite', paused: 'En pause',
    },
    ar: {
      failed: 'لم تنجح صورتك هذه المرة ولم يُخصم منك أي رصيد.', why: 'اعرف السبب',
      title: 'العب أثناء الانتظار', snake: 'الثعبان', memory: 'الذاكرة', g2048: '2048',
      score: 'النقاط', best: 'الأفضل', moves: 'المحاولات', play: 'العب', again: 'العب مجددًا', close: 'إغلاق',
      ready: 'صورتك جاهزة!', see: 'شاهدها', over: 'انتهت اللعبة', won: 'وجدت كل الأزواج!',
      snakeHelp: 'اسحب أو استخدم الأسهم. كُل النقاط وتجنب الجدران وذيلك.',
      memoryHelp: 'اعثر على الأزواج بأقل عدد من المحاولات.',
      g2048Help: 'اسحب لتحريك المربعات. الأرقام المتشابهة تندمج. اوصل إلى 2048!',
      up: 'أعلى', down: 'أسفل', left: 'يسار', right: 'يمين', paused: 'متوقفة',
    },
  };
  const lang = () => {
    const l = (document.documentElement.lang || 'en').slice(0, 2);
    return TEXT[l] ? l : 'en';
  };
  const T = (k) => TEXT[lang()][k] || TEXT.en[k] || k;

  const store = {
    get(k) { try { return parseInt(localStorage.getItem('lamsa_game_' + k), 10) || 0; } catch (e) { return 0; } },
    set(k, v) { try { localStorage.setItem('lamsa_game_' + k, String(v)); } catch (e) { /* private mode */ } },
  };

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    kids.forEach((c) => c && n.append(c));
    return n;
  }

  // Swipe detection on an element: calls fn('up'|'down'|'left'|'right').
  function onSwipe(target, fn) {
    let sx = 0, sy = 0, active = false;
    target.addEventListener('touchstart', (e) => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; active = true; }, { passive: true });
    target.addEventListener('touchmove', (e) => { if (active) e.preventDefault(); }, { passive: false });
    target.addEventListener('touchend', (e) => {
      if (!active) return; active = false;
      const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      fn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    });
  }
  const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };

  function arrowPad(fn) {
    const b = (dir, sym) => el('button', { type: 'button', class: 'gm-arrow gm-' + dir, 'aria-label': T(dir), onclick: () => fn(dir) }, sym);
    return el('div', { class: 'gm-pad' }, b('up', '▲'), b('left', '◀'), b('down', '▼'), b('right', '▶'));
  }

  function scoreBar(items) {
    const bar = el('div', { class: 'gm-scores', 'aria-live': 'polite' });
    const cells = {};
    items.forEach(([key, label]) => {
      const v = el('strong', { text: '0' });
      cells[key] = v;
      bar.append(el('div', { class: 'gm-score' }, el('span', { text: label }), v));
    });
    return { bar, set: (key, val) => { cells[key].textContent = String(val); } };
  }

  // ---------- Snake ----------
  function Snake() {
    const N = 16;
    const root = el('div', { class: 'gm-game' });
    const sb = scoreBar([['score', T('score')], ['best', T('best')]]);
    const canvas = el('canvas', { class: 'gm-canvas', width: 320, height: 320, role: 'img', 'aria-label': T('snake') });
    const cover = el('div', { class: 'gm-cover' });
    const board = el('div', { class: 'gm-board' }, canvas, cover);
    root.append(sb.bar, board, arrowPad(turn), el('p', { class: 'gm-help', text: T('snakeHelp') }));
    const ctx = canvas.getContext('2d');
    let snake, dir, nextDir, food, score, timer = null, running = false, over = false;
    sb.set('best', store.get('snake'));

    function reset() {
      snake = [{ x: 7, y: 8 }, { x: 6, y: 8 }, { x: 5, y: 8 }];
      dir = 'right'; nextDir = 'right'; score = 0; over = false;
      placeFood(); sb.set('score', 0); draw();
    }
    function placeFood() {
      do { food = { x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * N) }; }
      while (snake.some((p) => p.x === food.x && p.y === food.y));
    }
    function turn(d) {
      if (over) return;
      const opp = { up: 'down', down: 'up', left: 'right', right: 'left' };
      if (d !== opp[dir]) nextDir = d;
      if (!running) start();
    }
    function speed() { return Math.max(70, 160 - score * 4); }
    function step() {
      dir = nextDir;
      const h = { ...snake[0] };
      if (dir === 'up') h.y--; else if (dir === 'down') h.y++; else if (dir === 'left') h.x--; else h.x++;
      if (h.x < 0 || h.y < 0 || h.x >= N || h.y >= N || snake.some((p) => p.x === h.x && p.y === h.y)) return end();
      snake.unshift(h);
      if (h.x === food.x && h.y === food.y) {
        score++; sb.set('score', score);
        if (score > store.get('snake')) { store.set('snake', score); sb.set('best', score); }
        placeFood();
      } else snake.pop();
      draw();
      timer = setTimeout(step, speed());
    }
    function draw() {
      const c = canvas.width / N;
      ctx.fillStyle = '#F4F7F5'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#E6ECE8';
      for (let i = 0; i < N; i++) for (let j = (i % 2); j < N; j += 2) ctx.fillRect(i * c, j * c, c, c);
      ctx.fillStyle = '#E0662E';
      ctx.beginPath(); ctx.arc(food.x * c + c / 2, food.y * c + c / 2, c * 0.38, 0, Math.PI * 2); ctx.fill();
      snake.forEach((p, i) => {
        ctx.fillStyle = i === 0 ? '#084C3B' : '#0E8A66';
        const pad = i === 0 ? 1 : 2;
        roundRect(p.x * c + pad, p.y * c + pad, c - pad * 2, c - pad * 2, 4);
      });
    }
    function roundRect(x, y, w, h, r) {
      ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); ctx.fill();
    }
    function showCover(title, btn) {
      cover.innerHTML = '';
      if (title) cover.append(el('strong', { text: title }));
      cover.append(el('button', { type: 'button', class: 'btn btn-primary', onclick: () => { if (over) reset(); start(); } }, btn));
      cover.hidden = false;
    }
    function start() { if (running) return; running = true; cover.hidden = true; timer = setTimeout(step, speed()); }
    function pause() { if (!running) return; running = false; clearTimeout(timer); showCover(T('paused'), T('play')); }
    function end() { running = false; over = true; showCover(`${T('over')} · ${score}`, T('again')); }
    onSwipe(board, turn);
    reset(); showCover('', T('play'));
    return { root, pause, key: (k) => KEYS[k] && turn(KEYS[k]) };
  }

  // ---------- Memory ----------
  function Memory() {
    const ICONS = ['👜', '👟', '⌚', '💄', '🧴', '🕶️', '🎧', '📱'];
    const root = el('div', { class: 'gm-game' });
    const sb = scoreBar([['moves', T('moves')], ['best', T('best')]]);
    const grid = el('div', { class: 'gm-mem' });
    const msg = el('p', { class: 'gm-msg', 'aria-live': 'polite' });
    root.append(sb.bar, grid, msg, el('p', { class: 'gm-help', text: T('memoryHelp') }));
    let open = [], moves = 0, found = 0, lock = false;
    sb.set('best', store.get('memory') || '–');

    function reset() {
      grid.innerHTML = ''; msg.textContent = ''; open = []; moves = 0; found = 0; lock = false; sb.set('moves', 0);
      const deck = ICONS.concat(ICONS).map((v) => ({ v, r: Math.random() })).sort((a, b) => a.r - b.r).map((x) => x.v);
      deck.forEach((v) => {
        const card = el('button', { type: 'button', class: 'gm-card', 'aria-label': '?' },
          el('span', { class: 'gm-face', text: v }));
        card.dataset.v = v;
        card.addEventListener('click', () => flip(card));
        grid.append(card);
      });
    }
    function flip(card) {
      if (lock || card.classList.contains('up') || card.classList.contains('got')) return;
      card.classList.add('up'); card.setAttribute('aria-label', card.dataset.v);
      open.push(card);
      if (open.length < 2) return;
      moves++; sb.set('moves', moves);
      const [a, b] = open; open = [];
      if (a.dataset.v === b.dataset.v) {
        a.classList.add('got'); b.classList.add('got'); found++;
        if (found === ICONS.length) {
          const best = store.get('memory');
          if (!best || moves < best) { store.set('memory', moves); sb.set('best', moves); }
          msg.innerHTML = '';
          msg.append(`${T('won')} (${moves}) `, el('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: reset }, T('again')));
        }
      } else {
        lock = true;
        setTimeout(() => { a.classList.remove('up'); b.classList.remove('up'); a.setAttribute('aria-label', '?'); b.setAttribute('aria-label', '?'); lock = false; }, 750);
      }
    }
    reset();
    return { root, pause() {}, key() {} };
  }

  // ---------- 2048 ----------
  function G2048() {
    const root = el('div', { class: 'gm-game' });
    const sb = scoreBar([['score', T('score')], ['best', T('best')]]);
    const grid = el('div', { class: 'gm-2048', role: 'grid' });
    const cover = el('div', { class: 'gm-cover', hidden: '' });
    const board = el('div', { class: 'gm-board gm-board-2048' }, grid, cover);
    root.append(sb.bar, board, arrowPad(move), el('p', { class: 'gm-help', text: T('g2048Help') }));
    let cells, score, over;
    sb.set('best', store.get('2048'));

    function reset() { cells = Array(16).fill(0); score = 0; over = false; cover.hidden = true; sb.set('score', 0); add(); add(); draw(); }
    function add() {
      const free = cells.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
      if (free.length) cells[free[Math.floor(Math.random() * free.length)]] = Math.random() < 0.9 ? 2 : 4;
    }
    function line(i, dir) {  // indexes of row/column i, in the order tiles slide toward
      const idx = [0, 1, 2, 3].map((k) => (dir === 'left' || dir === 'right') ? i * 4 + k : k * 4 + i);
      return (dir === 'right' || dir === 'down') ? idx.reverse() : idx;
    }
    function move(dir) {
      if (over) return;
      let moved = false;
      for (let i = 0; i < 4; i++) {
        const idx = line(i, dir);
        const vals = idx.map((j) => cells[j]).filter(Boolean);
        const out = [];
        for (let k = 0; k < vals.length; k++) {
          if (vals[k] === vals[k + 1]) { out.push(vals[k] * 2); score += vals[k] * 2; k++; }
          else out.push(vals[k]);
        }
        while (out.length < 4) out.push(0);
        idx.forEach((j, k) => { if (cells[j] !== out[k]) moved = true; cells[j] = out[k]; });
      }
      if (!moved) return;
      add(); draw();
      sb.set('score', score);
      if (score > store.get('2048')) { store.set('2048', score); sb.set('best', score); }
      if (!canMove()) {
        over = true; cover.innerHTML = '';
        cover.append(el('strong', { text: `${T('over')} · ${score}` }), el('button', { type: 'button', class: 'btn btn-primary', onclick: reset }, T('again')));
        cover.hidden = false;
      }
    }
    function canMove() {
      if (cells.includes(0)) return true;
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
        const v = cells[r * 4 + c];
        if ((c < 3 && v === cells[r * 4 + c + 1]) || (r < 3 && v === cells[(r + 1) * 4 + c])) return true;
      }
      return false;
    }
    function draw() {
      grid.innerHTML = '';
      cells.forEach((v) => grid.append(el('div', { class: 'gm-tile' + (v ? ' t' + Math.min(v, 4096) : ''), role: 'gridcell', text: v ? String(v) : '' })));
    }
    onSwipe(board, move);
    reset();
    return { root, pause() {}, key: (k) => KEYS[k] && move(KEYS[k]) };
  }

  // ---------- Sheet ----------
  let sheet = null, current = null, games = {}, seeFn = null, readyBar = null;
  const MAKERS = { snake: Snake, memory: Memory, g2048: G2048 };

  function build() {
    if (sheet) return;
    games = {}; current = null;
    const body = el('div', { class: 'gm-body', dir: 'ltr' });
    const tabs = el('div', { class: 'gm-tabs', role: 'tablist' });
    readyBar = el('div', { class: 'gm-ready', hidden: '', role: 'status' },
      el('span', { class: 'gm-ready-text' }),
      el('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: () => { close(); if (seeFn) seeFn(readyBar.dataset.ok === '1'); } }));
    Object.keys(MAKERS).forEach((k) => {
      tabs.append(el('button', { type: 'button', role: 'tab', class: 'gm-tab', 'data-g': k, 'aria-selected': 'false', onclick: () => show(k) }, T(k)));
    });
    sheet = el('dialog', { class: 'gm-sheet', 'aria-label': T('title') },
      el('div', { class: 'gm-head' },
        el('strong', { text: '🎮 ' + T('title') }),
        el('button', { type: 'button', class: 'gm-x', 'aria-label': T('close'), onclick: close }, '×')),
      readyBar, tabs, body);
    sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });
    sheet.addEventListener('close', () => { if (current && games[current]) games[current].pause(); document.body.classList.remove('gm-open'); });
    sheet.addEventListener('keydown', (e) => {
      if (current && games[current] && KEYS[e.key] && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); games[current].key(e.key); }
    });
    sheet._body = body; sheet._tabs = tabs;
    document.body.append(sheet);
  }
  function show(k) {
    if (current && games[current]) games[current].pause();
    current = k;
    if (!games[k]) games[k] = MAKERS[k]();
    sheet._body.innerHTML = ''; sheet._body.append(games[k].root);
    sheet._tabs.querySelectorAll('.gm-tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.g === k)));
    try { localStorage.setItem('lamsa_game_last', k); } catch (e) { /* ignore */ }
  }
  function open() {
    build();
    if (!sheet.open) sheet.showModal();
    document.body.classList.add('gm-open');
    let last = 'snake';
    try { last = localStorage.getItem('lamsa_game_last') || 'snake'; } catch (e) { /* ignore */ }
    show(MAKERS[last] ? last : 'snake');
  }
  function close() { if (sheet && sheet.open) sheet.close(); }

  // The page's language changed: rebuild in the new language next time it opens.
  document.addEventListener('i18n:change', () => { if (sheet) { close(); sheet.remove(); sheet = null; } });

  window.LamsaGames = {
    open,
    close,
    isOpen: () => !!(sheet && sheet.open),
    // Called when the picture is ready: tell the player without stopping the game.
    done(ok = true) {
      if (!sheet || !sheet.open || !readyBar) return;
      readyBar.dataset.ok = ok ? '1' : '0';
      readyBar.classList.toggle('gm-fail', !ok);
      readyBar.querySelector('.gm-ready-text').textContent = ok ? '✓ ' + T('ready') : T('failed');
      readyBar.querySelector('button').textContent = ok ? T('see') : T('why');
      readyBar.hidden = false;
    },
    reset() { if (readyBar) readyBar.hidden = true; },
    onSee(fn) { seeFn = fn; },
    label: () => T('title'),
  };
})();
