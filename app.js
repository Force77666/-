(() => {
  'use strict';

  const KEY = 'ag-tasks:v1';
  const STATS_KEY = 'tasks:stats';
  const TIMER_MS = 5 * 60 * 1000;
  const FOCUS_MAX = 3;
  const FREEZE_MAX = 2;
  const $ = (s) => document.querySelector(s);

  const els = {
    form: $('#addForm'), input: $('#taskInput'), list: $('#list'), empty: $('#empty'),
    headline: $('#headline'), sub: $('#sub'), bar: $('#barFill'),
    left: $('#leftCount'), clear: $('#clearDone'), today: $('#today'),
    toast: $('#toast'), install: $('#installBtn'),
    streak: $('#streak'), streakNum: $('#streakNum'),
    freezeBadge: $('#freezeBadge'), freezeNum: $('#freezeNum'),
    focusToggle: $('#focusToggle'), focusCount: $('#focusCount'),
    settingsBtn: $('#settingsBtn'), sheet: $('#sheet'), backdrop: $('#sheetBackdrop'),
    sheetClose: $('#sheetClose'), soundSwitch: $('#soundSwitch'),
    statStreak: $('#statStreak'), statBest: $('#statBest'), statFreeze: $('#statFreeze'), statToday: $('#statToday')
  };

  // ---------- Даты ----------
  const ymd = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return ymd(d); };
  const daysBetween = (a, b) => {
    const [ay, am, ad] = a.split('-').map(Number);
    const [by, bm, bd] = b.split('-').map(Number);
    return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
  };

  // ---------- Хранилище ----------
  const loadJSON = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
  let tasks = loadJSON(KEY, []);
  const savedStats = loadJSON(STATS_KEY, {});
  let stats = Object.assign(
    { streak: 0, best: 0, last: null, freezeCount: 1, frozenOn: null, combo: { date: null, n: 0 }, undo: null },
    savedStats
  );
  // Гарантируем валидное число заморозок (0..2), при первом запуске — 1 стартовая
  if (typeof stats.freezeCount !== 'number' || Number.isNaN(stats.freezeCount)) stats.freezeCount = 1;
  stats.freezeCount = Math.min(FREEZE_MAX, Math.max(0, Math.floor(stats.freezeCount)));
  const save = () => localStorage.setItem(KEY, JSON.stringify(tasks));
  const saveStats = () => localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  let filter = 'all';
  let focusOn = false;
  let toastTimer = null;
  let renderTimer = null;

  function plural(n, forms) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return forms[0];
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return forms[1];
    return forms[2];
  }
  const vibrate = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

  // ---------- Стрик (loss aversion + Streak Freeze) ----------
  function checkDay() {
    const today = ymd();
    let freezeUsed = 0;
    if (stats.last && stats.last !== today) {
      const missed = daysBetween(stats.last, today) - 1; // сколько полных дней пропущено между last и сегодня
      if (missed > 0) {
        if (stats.streak > 0 && stats.freezeCount >= missed) {
          // Заморозки спасают серию: закрываем пропущенные дни до вчерашнего
          stats.freezeCount -= missed;
          stats.last = yesterday();
          stats.frozenOn = today;
          freezeUsed = missed;
        } else {
          stats.streak = 0; // заморозок не хватило — серия сгорела
          stats.frozenOn = null;
        }
      }
    }
    if (stats.combo.date !== today) stats.combo = { date: today, n: 0 };
    if (stats.undo && stats.undo.date !== today) stats.undo = null;
    saveStats();
    if (freezeUsed > 0) {
      setTimeout(() => {
        showToast(`Заморозка спасла серию (${stats.streak} дн.) ❄️`, { neon: true, ms: 4200 });
      }, 350);
    }
  }

  function onComplete() {
    const today = ymd();
    if (stats.combo.date !== today) stats.combo = { date: today, n: 0 };
    stats.combo.n += 1;
    let earnedFreeze = false;
    if (stats.last !== today) {
      stats.undo = {
        date: today,
        streak: stats.streak,
        last: stats.last,
        freezeCount: stats.freezeCount,
        frozenOn: stats.frozenOn
      };
      stats.streak = stats.last === yesterday() ? stats.streak + 1 : 1;
      stats.last = today;
      stats.best = Math.max(stats.best, stats.streak);
      // Начисление: за каждые 7 дней активного стрика подряд +1 заморозка (макс. 2)
      if (stats.streak > 0 && stats.streak % 7 === 0 && stats.freezeCount < FREEZE_MAX) {
        stats.freezeCount = Math.min(FREEZE_MAX, stats.freezeCount + 1);
        earnedFreeze = true;
      }
    }
    saveStats();
    return { combo: stats.combo.n, earnedFreeze };
  }

  function onUncomplete(task) {
    const today = ymd();
    if (task.doneAt === today && stats.combo.n > 0) stats.combo.n -= 1;
    const doneToday = tasks.filter((t) => t.done && t.doneAt === today).length;
    if (doneToday === 0 && stats.last === today && stats.undo && stats.undo.date === today) {
      stats.streak = stats.undo.streak;   // откатываем сегодняшний прирост и выданную заморозку
      stats.last = stats.undo.last;
      if (typeof stats.undo.freezeCount === 'number') stats.freezeCount = stats.undo.freezeCount;
      stats.frozenOn = stats.undo.frozenOn ?? null;
      stats.undo = null;
    }
    saveStats();
  }

  // ---------- Рендер ----------
  const ICONS = {
    check: '<svg viewBox="0 0 24 24" width="13" height="13"><path d="M5 12.5l4.2 4.2L19 7" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    del: '<svg viewBox="0 0 24 24" width="17" height="17"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
  };

  const fmt = (ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  function itemEl(t) {
    const li = document.createElement('li');
    const running = !!t.timerEnd && !t.done;
    li.className = 'item' + (t.done ? ' done' : '') + (t.focus && !t.done ? ' focus' : '') + (running ? ' timing' : '');
    li.dataset.id = t.id;
    li.innerHTML = `
      <div class="row">
        <button class="check" data-action="toggle" aria-label="Отметить">${ICONS.check}</button>
        <span class="text"><span class="t"></span></span>
        ${t.done ? '' : `<button class="timer-btn" data-action="timer" aria-label="Таймер 5 минут">${running ? '■ ' + fmt(t.timerEnd - Date.now()) : '▶ 5м'}</button>`}
        <button class="del" data-action="delete" aria-label="Удалить">${ICONS.del}</button>
      </div>
      <div class="tbar"><span></span></div>`;
    li.querySelector('.t').textContent = t.text;
    if (running) li.querySelector('.tbar span').style.width = progress(t) + '%';
    return li;
  }

  const progress = (t) => Math.min(100, Math.max(0, (1 - (t.timerEnd - Date.now()) / TIMER_MS) * 100));

  function section(title, items, extra = '') {
    if (!items.length) return null;
    const wrap = document.createElement('section');
    wrap.className = 'group';
    wrap.innerHTML = `<h3 class="group-title">${title}${extra ? ` <span>${extra}</span>` : ''}</h3>`;
    const ul = document.createElement('ul');
    ul.className = 'list';
    items.forEach((t) => ul.appendChild(itemEl(t)));
    wrap.appendChild(ul);
    return wrap;
  }

  function renderList() {
    clearTimeout(renderTimer);
    const focus = tasks.filter((t) => !t.done && t.focus);
    const rest = tasks.filter((t) => !t.done && !t.focus);
    const done = tasks.filter((t) => t.done);
    const groups = [];
    if (filter !== 'done') {
      groups.push(section('Фокус дня', focus, `${focus.length}/${FOCUS_MAX}`));
      groups.push(section(focus.length ? 'Остальные задачи' : 'Задачи', rest));
    }
    if (filter !== 'active') groups.push(section('Выполнено', done));
    els.list.innerHTML = '';
    groups.filter(Boolean).forEach((g) => els.list.appendChild(g));
    els.empty.hidden = !!els.list.children.length || tasks.length === 0;
  }

  function renderStats() {
    const today = ymd();
    const total = tasks.length;
    const done = tasks.filter((t) => t.done).length;
    const left = total - done;
    const doneToday = tasks.filter((t) => t.done && t.doneAt === today).length;

    if (!total) {
      els.headline.innerHTML = 'Ваш день<br>начинается здесь';
      els.sub.textContent = 'Добавьте первую задачу';
    } else if (!left) {
      els.headline.innerHTML = 'Всё готово.<br>Можно взлетать';
      els.sub.textContent = `Выполнено ${done} из ${total}`;
    } else {
      els.headline.innerHTML = `${left} ${plural(left, ['задача', 'задачи', 'задач'])}<br>на сегодня`;
      els.sub.textContent = `Выполнено ${done} из ${total}`;
    }
    els.bar.style.width = (total ? (done / total) * 100 : 0) + '%';
    els.left.textContent = total ? `${left} ${plural(left, ['осталась', 'осталось', 'осталось'])}` : '';
    els.clear.hidden = done === 0;

    // стрик + заморозки
    els.streakNum.textContent = stats.streak;
    const lit = stats.last === today;
    const frozenToday = !lit && stats.frozenOn === today;
    els.streak.classList.toggle('lit', lit);
    els.streak.classList.toggle('frozen', frozenToday);
    els.streak.classList.toggle('warn', !lit && !frozenToday);
    els.streak.title = lit
      ? `Серия продлена сегодня • Заморозок: ${stats.freezeCount}/${FREEZE_MAX}`
      : frozenToday
        ? `Серия спасена заморозкой • Закройте задачу сегодня (заморозок: ${stats.freezeCount}/${FREEZE_MAX})`
        : `Закройте задачу, чтобы не потерять серию • Заморозок: ${stats.freezeCount}/${FREEZE_MAX}`;
    els.freezeNum.textContent = stats.freezeCount;
    els.freezeBadge.classList.toggle('empty', stats.freezeCount === 0);

    // фокус
    const focusCount = tasks.filter((t) => t.focus && !t.done).length;
    els.focusCount.textContent = `${focusCount}/${FOCUS_MAX}`;
    const full = focusCount >= FOCUS_MAX;
    if (full && focusOn) setFocusToggle(false);
    els.focusToggle.classList.toggle('full', full);

    // статистика в настройках
    els.statStreak.textContent = `${stats.streak} дн.`;
    els.statBest.textContent = `${stats.best} дн.`;
    els.statFreeze.textContent = `${stats.freezeCount} / ${FREEZE_MAX}`;
    els.statToday.textContent = doneToday;
  }

  function render() { renderList(); renderStats(); }
  function scheduleRender(ms) { clearTimeout(renderTimer); renderTimer = setTimeout(render, ms); }

  // ---------- Тосты ----------
  function showToast(msg, { undo, neon = false, ms = 3500 } = {}) {
    clearTimeout(toastTimer);
    els.toast.innerHTML = '';
    els.toast.classList.toggle('neon', neon);
    const span = document.createElement('span');
    span.textContent = msg;
    els.toast.appendChild(span);
    if (undo) {
      const b = document.createElement('button');
      b.textContent = 'Отменить';
      b.onclick = () => { SoundEngine.click(); undo(); els.toast.classList.remove('show'); };
      els.toast.appendChild(b);
    }
    els.toast.classList.remove('show'); void els.toast.offsetWidth;
    els.toast.classList.add('show');
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), ms);
  }

  // ---------- Фокус-переключатель ----------
  function setFocusToggle(v) {
    focusOn = v;
    els.focusToggle.setAttribute('aria-pressed', String(v));
    els.focusToggle.classList.toggle('on', v);
  }
  els.focusToggle.addEventListener('click', () => {
    const count = tasks.filter((t) => t.focus && !t.done).length;
    if (!focusOn && count >= FOCUS_MAX) {
      SoundEngine.click(); vibrate([10, 40, 10]);
      showToast('В Фокусе дня уже 3 задачи — закройте одну');
      return;
    }
    setFocusToggle(!focusOn);
    SoundEngine.click(); vibrate(8);
  });

  // ---------- Добавление ----------
  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = els.input.value.trim();
    if (!text) return;
    const focusCount = tasks.filter((t) => t.focus && !t.done).length;
    tasks.unshift({ id: uid(), text, done: false, focus: focusOn && focusCount < FOCUS_MAX, created: Date.now(), doneAt: null, timerEnd: null });
    save();
    els.input.value = '';
    setFocusToggle(false);
    SoundEngine.click();
    vibrate(10);
    if (filter === 'done') setFilter('all', true); else render();
  });

  // ---------- Действия в карточках ----------
  els.list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const li = btn.closest('.item');
    const t = tasks.find((x) => x.id === li.dataset.id);
    if (!t) return;
    const action = btn.dataset.action;
    if (action === 'toggle') toggle(t, li, btn, e);
    else if (action === 'timer') toggleTimer(t);
    else if (action === 'delete') removeTask(t, li);
  });

  function toggle(t, li, btn, e) {
    if (!t.done) {
      t.done = true;
      t.doneAt = ymd();
      t.timerEnd = null;
      save();
      const { combo, earnedFreeze } = onComplete();

      // JUICE
      const r = btn.getBoundingClientRect();
      const x = e.clientX || r.left + r.width / 2;
      const y = e.clientY || r.top + r.height / 2;
      vibrate([15, 30, 45]);
      SoundEngine.complete(combo);
      FX.shock(x, y, combo);
      FX.burst(x, y, 25, combo);
      li.classList.add('done', 'just-done');
      li.classList.remove('focus', 'timing');
      btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
      li.querySelector('.timer-btn')?.remove();
      if (combo >= 2) showComboBadge(x, y, combo);
      if (earnedFreeze) {
        showToast('Получена заморозка стрика ❄️', { neon: true, ms: 4000 });
      }
      renderStats();

      const allDone = tasks.length > 0 && tasks.every((x) => x.done);
      if (allDone) setTimeout(dayClosed, earnedFreeze ? 1600 : 380);
      scheduleRender(allDone ? 900 : 750);
    } else {
      t.done = false;
      onUncomplete(t);
      t.doneAt = null;
      save();
      SoundEngine.click();
      vibrate(8);
      render();
    }
  }

  function showComboBadge(x, y, combo) {
    const b = document.createElement('div');
    b.className = 'combo';
    b.textContent = `×${combo}`;
    b.style.left = x + 'px';
    b.style.top = y + 'px';
    b.style.setProperty('--s', Math.min(1 + combo * 0.08, 1.9));
    document.body.appendChild(b);
    setTimeout(() => b.remove(), 900);
  }

  function dayClosed() {
    FX.supernova();
    SoundEngine.cosmic();
    vibrate([30, 60, 30, 60, 220]);
    showToast(`День закрыт • Стрик: ${stats.streak} дн. 🔥`, { neon: true, ms: 4500 });
  }

  function removeTask(t, li) {
    li.classList.add('removing');
    SoundEngine.remove();
    vibrate(14);
    setTimeout(() => {
      const idx = tasks.indexOf(t);
      if (idx < 0) return;
      tasks.splice(idx, 1);
      save(); render();
      showToast('Задача удалена', {
        undo: () => { tasks.splice(Math.min(idx, tasks.length), 0, t); save(); render(); }
      });
    }, 200);
  }

  // ---------- Таймер быстрого старта (5 минут) ----------
  function toggleTimer(t) {
    if (t.timerEnd) {
      t.timerEnd = null;
    } else {
      tasks.forEach((x) => { x.timerEnd = null; });   // один таймер за раз
      t.timerEnd = Date.now() + TIMER_MS;
      showToast('5 минут. Просто начните ✨', { ms: 2000 });
    }
    save();
    SoundEngine.click();
    vibrate(12);
    render();
  }

  function timerFinished(t) {
    const li = els.list.querySelector(`[data-id="${t.id}"]`);
    const r = li ? li.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    vibrate([80, 50, 80, 50, 220]);
    SoundEngine.cosmic();
    FX.shock(x, y, 8, { power: 4, band: 90, glow: 2 });
    FX.burst(x, y, 25, 6);
    showToast('5 минут позади — вы в потоке! Продолжайте 🚀', { neon: true, ms: 4000 });
  }

  setInterval(() => {
    let changed = false;
    for (const t of tasks) {
      if (!t.timerEnd) continue;
      const left = t.timerEnd - Date.now();
      if (left <= 0) {
        const stale = left < -10000;   // закончился, пока приложение было закрыто
        t.timerEnd = null; changed = true;
        if (!stale) timerFinished(t);
        continue;
      }
      const li = els.list.querySelector(`[data-id="${t.id}"]`);
      if (li) {
        const b = li.querySelector('.timer-btn');
        if (b) b.textContent = '■ ' + fmt(left);
        li.querySelector('.tbar span').style.width = progress(t) + '%';
      }
    }
    if (changed) { save(); render(); }
  }, 250);

  // ---------- Фильтры ----------
  function setFilter(f, silent) {
    filter = f;
    document.querySelectorAll('.filters .pill').forEach((c) => c.classList.toggle('active', c.dataset.filter === f));
    if (!silent) { SoundEngine.click(); vibrate(6); }
    render();
  }
  document.querySelectorAll('.filters .pill').forEach((c) => c.addEventListener('click', () => setFilter(c.dataset.filter)));

  els.clear.addEventListener('click', () => {
    const backup = tasks.slice();
    const n = tasks.filter((t) => t.done).length;
    if (!n) return;
    tasks = tasks.filter((t) => !t.done);
    save(); render();
    SoundEngine.remove();
    showToast(`Удалено: ${n}`, { undo: () => { tasks = backup; save(); render(); } });
  });

  // ---------- Шторка настроек ----------
  function openSheet() {
    els.backdrop.hidden = false;
    requestAnimationFrame(() => { els.backdrop.classList.add('show'); els.sheet.classList.add('open'); });
    els.sheet.setAttribute('aria-hidden', 'false');
    els.soundSwitch.checked = SoundEngine.isEnabled();
    renderStats();
    SoundEngine.click(); vibrate(8);
  }
  function closeSheet() {
    els.backdrop.classList.remove('show');
    els.sheet.classList.remove('open');
    els.sheet.setAttribute('aria-hidden', 'true');
    setTimeout(() => { els.backdrop.hidden = true; }, 300);
    SoundEngine.click();
  }
  els.settingsBtn.addEventListener('click', openSheet);
  els.backdrop.addEventListener('click', closeSheet);
  els.sheetClose.addEventListener('click', closeSheet);
  els.soundSwitch.addEventListener('change', () => {
    SoundEngine.setEnabled(els.soundSwitch.checked);
    SoundEngine.click();
    vibrate(10);
  });

  // свайп шторки вниз
  (() => {
    let y0 = null;
    els.sheet.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
    els.sheet.addEventListener('touchmove', (e) => {
      if (y0 === null) return;
      const dy = Math.max(0, e.touches[0].clientY - y0);
      els.sheet.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    els.sheet.addEventListener('touchend', (e) => {
      const dy = e.changedTouches[0].clientY - (y0 ?? 0);
      els.sheet.style.transform = '';
      y0 = null;
      if (dy > 80) closeSheet();
    });
  })();

  // ---------- Установка PWA ----------
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    els.install.hidden = false;
  });
  els.install.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    els.install.hidden = true;
  });
  window.addEventListener('appinstalled', () => { els.install.hidden = true; showToast('Приложение установлено'); });

  // ---------- Старт ----------
  function setDate() {
    const s = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
    els.today.textContent = s.charAt(0).toUpperCase() + s.slice(1);
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { checkDay(); setDate(); render(); }
  });
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) tasks = loadJSON(KEY, []);
    if (e.key === STATS_KEY) stats = Object.assign(stats, loadJSON(STATS_KEY, {}));
    render();
  });

  checkDay();
  setDate();
  render();
  FX.init(els.headline);
})();
