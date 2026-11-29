(() => {
  'use strict';

  const KEY = 'ag-tasks:v1';
  const STATS_KEY = 'tasks:stats';
  const AUTO_KEY = 'tasks:autotasks';
  const AUTO_PAUSE_KEY = 'tasks:autopaused';
  const DEFAULT_TIMER_MIN = 5;
  const FOCUS_MAX = 3;
  const FREEZE_MAX = 2;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  const els = {
    form: $('#addForm'), input: $('#taskInput'), list: $('#list'), empty: $('#empty'),
    headline: $('#headline'), sub: $('#sub'), bar: $('#barFill'),
    left: $('#leftCount'), clear: $('#clearDone'), today: $('#today'),
    toast: $('#toast'), install: $('#installBtn'),
    streak: $('#streak'), streakNum: $('#streakNum'),
    freezeBadge: $('#freezeBadge'), freezeNum: $('#freezeNum'),
    focusToggle: $('#focusToggle'), focusCount: $('#focusCount'),
    rewardToggle: $('#rewardToggle'), rewardToggleDot: $('#rewardToggleDot'),
    rewardDrawer: $('#rewardDrawer'), rewardInput: $('#rewardInput'), rewardClear: $('#rewardClear'),
    rewardPopup: $('#rewardPopup'), rpText: $('#rpText'), rpClaim: $('#rpClaim'),
    autoBtn: $('#autoBtn'), autoCountBadge: $('#autoCountBadge'),
    autoBackdrop: $('#autoBackdrop'), autoSheet: $('#autoSheet'),
    autoListView: $('#autoListView'), autoFormView: $('#autoFormView'),
    autoNewBtn: $('#autoNewBtn'), autoCloseBtn: $('#autoCloseBtn'),
    autoPauseSwitch: $('#autoPauseSwitch'), presetsGrid: $('#presetsGrid'),
    tplList: $('#tplList'), tplTotalCount: $('#tplTotalCount'),
    tplFormTitle: $('#tplFormTitle'), tplCancelBtn: $('#tplCancelBtn'),
    tplId: $('#tplId'), tplTitle: $('#tplTitle'), tplNote: $('#tplNote'),
    tplReward: $('#tplReward'), tplTag: $('#tplTag'),
    tplTimerBtns: $('#tplTimerBtns'), tplCustomTimerWrap: $('#tplCustomTimerWrap'), tplCustomTimer: $('#tplCustomTimer'),
    tplFocus: $('#tplFocus'), tplSchedModes: $('#tplSchedModes'),
    schedWeekdays: $('#schedWeekdays'), dowBtns: $('#dowBtns'),
    schedInterval: $('#schedInterval'), tplIntervalDays: $('#tplIntervalDays'),
    schedMonthday: $('#schedMonthday'), tplMonthDay: $('#tplMonthDay'), tplMonthLast: $('#tplMonthLast'),
    tplMissBtns: $('#tplMissBtns'),
    settingsBtn: $('#settingsBtn'), sheet: $('#sheet'), backdrop: $('#sheetBackdrop'),
    sheetClose: $('#sheetClose'), soundSwitch: $('#soundSwitch'),
    statStreak: $('#statStreak'), statBest: $('#statBest'), statFreeze: $('#statFreeze'), statToday: $('#statToday'),
    exportBtn: $('#exportBtn'), importBtn: $('#importBtn'), importFile: $('#importFile')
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
  const lastDayOfMonth = (d = new Date()) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();

  // ---------- Хранилище ----------
  const loadJSON = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
  let tasks = loadJSON(KEY, []);
  let autotasks = loadJSON(AUTO_KEY, []);
  let autoPaused = localStorage.getItem(AUTO_PAUSE_KEY) === '1';
  const savedStats = loadJSON(STATS_KEY, {});
  let stats = Object.assign(
    { streak: 0, best: 0, last: null, freezeCount: 1, frozenOn: null, combo: { date: null, n: 0 }, undo: null },
    savedStats
  );
  if (typeof stats.freezeCount !== 'number' || Number.isNaN(stats.freezeCount)) stats.freezeCount = 1;
  stats.freezeCount = Math.min(FREEZE_MAX, Math.max(0, Math.floor(stats.freezeCount)));

  const save = () => localStorage.setItem(KEY, JSON.stringify(tasks));
  const saveStats = () => localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  const saveAuto = () => {
    localStorage.setItem(AUTO_KEY, JSON.stringify(autotasks));
    localStorage.setItem(AUTO_PAUSE_KEY, autoPaused ? '1' : '0');
  };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  let filter = 'all';
  let focusOn = false;
  let rewardOpen = false;
  let toastTimer = null;
  let rewardPopupTimer = null;
  let renderTimer = null;
  let currentDayStamp = ymd();

  function plural(n, forms) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return forms[0];
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return forms[1];
    return forms[2];
  }
  const vibrate = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

  // ---------- Пресеты дисциплины ----------
  const DISCIPLINE_PRESETS = {
    morning: {
      title: 'Утренний старт (вода + кровать)',
      note: 'Стакан воды • Заправить кровать • Свет в окно',
      reward: 'Можно проверить телефон и соцсети',
      tag: 'Утро',
      timerMin: 5,
      focus: true,
      schedule: { mode: 'daily', days: [1, 2, 3, 4, 5, 6, 0], interval: 2, monthDay: 1, monthLast: false },
      missPolicy: 'replace'
    },
    skill: {
      title: '15 мин главного навыка',
      note: 'Чистый фокус без уведомлений',
      reward: 'Перерыв 10 мин / музыка',
      tag: 'Навык',
      timerMin: 15,
      focus: true,
      schedule: { mode: 'daily', days: [1, 2, 3, 4, 5, 6, 0], interval: 2, monthDay: 1, monthLast: false },
      missPolicy: 'replace'
    },
    body: {
      title: 'Физический минимум дня',
      note: 'Разминка / отжимания / прогулка',
      reward: 'Свободный вечер за ПК',
      tag: 'Здоровье',
      timerMin: 15,
      focus: false,
      schedule: { mode: 'daily', days: [1, 2, 3, 4, 5, 6, 0], interval: 2, monthDay: 1, monthLast: false },
      missPolicy: 'replace'
    },
    evening: {
      title: 'Вечерняя зачистка (5 мин)',
      note: 'Убрать стол и подготовить вещи на завтра',
      reward: 'Чистый отдых перед сном',
      tag: 'Дом',
      timerMin: 5,
      focus: false,
      schedule: { mode: 'daily', days: [1, 2, 3, 4, 5, 6, 0], interval: 2, monthDay: 1, monthLast: false },
      missPolicy: 'replace'
    }
  };

  // ---------- Движок автозадач ----------
  function isTemplateDue(tpl, dateObj = new Date(), todayStr = ymd(dateObj)) {
    const s = tpl.schedule || { mode: 'daily' };
    if (s.mode === 'daily') return true;
    if (s.mode === 'weekdays') {
      const dow = dateObj.getDay(); // 0=Вс .. 6=Сб
      return Array.isArray(s.days) && s.days.includes(dow);
    }
    if (s.mode === 'interval') {
      const step = Math.max(2, Number(s.interval) || 2);
      const anchor = tpl.anchorDate || tpl.createdDate || todayStr;
      const diff = daysBetween(anchor, todayStr);
      return diff >= 0 && diff % step === 0;
    }
    if (s.mode === 'monthday') {
      const dom = dateObj.getDate();
      if (s.monthLast) return dom === lastDayOfMonth(dateObj);
      return dom === Math.min(lastDayOfMonth(dateObj), Math.max(1, Number(s.monthDay) || 1));
    }
    return true;
  }

  function formatScheduleLabel(tpl) {
    const s = tpl.schedule || { mode: 'daily' };
    if (s.mode === 'daily') return 'Ежедневно';
    if (s.mode === 'weekdays') {
      const days = s.days || [];
      if (days.length === 7) return 'Ежедневно';
      if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) return 'Будни (Пн–Пт)';
      if (days.length === 2 && days.includes(0) && days.includes(6)) return 'Выходные';
      const map = { 1: 'Пн', 2: 'Вт', 3: 'Ср', 4: 'Чт', 5: 'Пт', 6: 'Сб', 0: 'Вс' };
      return [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d)).map((d) => map[d]).join(', ');
    }
    if (s.mode === 'interval') return `Каждые ${s.interval || 2} дн.`;
    if (s.mode === 'monthday') return s.monthLast ? 'Последний день мес.' : `${s.monthDay || 1}-е число мес.`;
    return 'Ежедневно';
  }

  function spawnFromTemplate(tpl, todayStr = ymd()) {
    const policy = tpl.missPolicy || 'replace';
    const openSame = tasks.filter((t) => !t.done && t.autoId === tpl.id);

    if (policy === 'replace') {
      if (openSame.length > 0) {
        // Обновляем существующую невыполненную задачу на сегодня без накопления дублей
        const main = openSame[0];
        main.text = tpl.title;
        main.note = tpl.note || '';
        main.reward = tpl.reward || '';
        main.tag = tpl.tag || '';
        main.timerMin = Number(tpl.timerMin) || 0;
        main.spawnDate = todayStr;
        main.isDebt = false;
        // Лишние старые дубли (если были) убираем
        for (let i = 1; i < openSame.length; i++) {
          const idx = tasks.indexOf(openSame[i]);
          if (idx >= 0) tasks.splice(idx, 1);
        }
        tpl.lastSpawnDate = todayStr;
        return false;
      }
    } else if (policy === 'debt') {
      // Оставляем прошлые невыполненные как долг (макс. 2 шт. всего: 1 старый долг + 1 новая, либо 2 долга)
      openSame.forEach((t) => {
        if (t.spawnDate && t.spawnDate !== todayStr) t.isDebt = true;
      });
      // Если уже есть сегодняшняя задача этого шаблона — не дублируем
      if (openSame.some((t) => t.spawnDate === todayStr)) {
        tpl.lastSpawnDate = todayStr;
        return false;
      }
      // Ограничиваем старые долги максимум до 1, чтобы вместе с новой задачей было не более 2 шт.
      const debts = openSame.filter((t) => t.spawnDate !== todayStr);
      while (debts.length >= 2) {
        const oldest = debts.pop();
        const idx = tasks.indexOf(oldest);
        if (idx >= 0) tasks.splice(idx, 1);
      }
    }

    const focusCount = tasks.filter((t) => t.focus && !t.done).length;
    const putInFocus = !!tpl.focus && focusCount < FOCUS_MAX;

    tasks.unshift({
      id: uid(),
      text: tpl.title,
      note: tpl.note || '',
      reward: tpl.reward || '',
      tag: tpl.tag || '',
      timerMin: Number(tpl.timerMin) || 0,
      done: false,
      focus: putInFocus,
      created: Date.now(),
      doneAt: null,
      timerEnd: null,
      timerTotalMs: null,
      autoId: tpl.id,
      spawnDate: todayStr,
      isDebt: false
    });
    tpl.lastSpawnDate = todayStr;
    return true;
  }

  function runAutotasks(silent = false) {
    if (autoPaused) return 0;
    const now = new Date();
    const todayStr = ymd(now);
    let spawned = 0;
    let touched = false;

    for (const tpl of autotasks) {
      if (!tpl.enabled) continue;
      if (tpl.lastSpawnDate === todayStr) continue;
      if (!isTemplateDue(tpl, now, todayStr)) continue;
      const added = spawnFromTemplate(tpl, todayStr);
      touched = true;
      if (added) spawned++;
    }
    if (touched) {
      save();
      saveAuto();
      render();
      if (!silent && spawned > 0) {
        showToast(`Автозадачи на сегодня: +${spawned} ↻`, { ms: 2800 });
      }
    }
    return spawned;
  }

  // ---------- Стрик (loss aversion + Streak Freeze) ----------
  function checkDay() {
    const today = ymd();
    currentDayStamp = today;
    let freezeUsed = 0;
    if (stats.last && stats.last !== today) {
      const missed = daysBetween(stats.last, today) - 1;
      if (missed > 0) {
        if (stats.streak > 0 && stats.freezeCount >= missed) {
          stats.freezeCount -= missed;
          stats.last = yesterday();
          stats.frozenOn = today;
          freezeUsed = missed;
        } else {
          stats.streak = 0;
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
    runAutotasks(true);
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
      stats.streak = stats.undo.streak;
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

  const taskTimerMinutes = (t) => {
    if (typeof t.timerMin === 'number') return t.timerMin;
    return DEFAULT_TIMER_MIN;
  };

  const progress = (t) => {
    const total = t.timerTotalMs || (taskTimerMinutes(t) || DEFAULT_TIMER_MIN) * 60000;
    return Math.min(100, Math.max(0, (1 - (t.timerEnd - Date.now()) / total) * 100));
  };

  function itemEl(t) {
    const li = document.createElement('li');
    const running = !!t.timerEnd && !t.done;
    const tMin = taskTimerMinutes(t);
    const showTimerBtn = !t.done && tMin > 0;
    li.className = 'item' + (t.done ? ' done' : '') + (t.focus && !t.done ? ' focus' : '') + (running ? ' timing' : '');
    li.dataset.id = t.id;

    li.innerHTML = `
      <div class="row">
        <button class="check" data-action="toggle" aria-label="Отметить">${ICONS.check}</button>
        <div class="item-main">
          <div class="text"><span class="t"></span></div>
          <div class="task-note" hidden></div>
          <div class="task-meta" hidden></div>
          <div class="reward-badge" hidden></div>
        </div>
        ${showTimerBtn ? `<button class="timer-btn" data-action="timer" aria-label="Таймер ${tMin} минут">${running ? '■ ' + fmt(t.timerEnd - Date.now()) : `▶ ${tMin}м`}</button>` : ''}
        <button class="del" data-action="delete" aria-label="Удалить">${ICONS.del}</button>
      </div>
      <div class="tbar"><span></span></div>`;

    li.querySelector('.t').textContent = t.text;

    if (t.note) {
      const noteEl = li.querySelector('.task-note');
      noteEl.textContent = t.note;
      noteEl.hidden = false;
    }

    if (t.tag || t.autoId || t.isDebt) {
      const metaEl = li.querySelector('.task-meta');
      metaEl.hidden = false;
      if (t.autoId) {
        const b = document.createElement('span');
        b.className = 'meta-auto';
        b.textContent = '↻ Авто';
        metaEl.appendChild(b);
      }
      if (t.isDebt) {
        const b = document.createElement('span');
        b.className = 'meta-debt';
        b.textContent = 'Долг';
        metaEl.appendChild(b);
      }
      if (t.tag) {
        const b = document.createElement('span');
        b.className = 'meta-tag';
        b.textContent = t.tag;
        metaEl.appendChild(b);
      }
    }

    if (t.reward) {
      const rb = li.querySelector('.reward-badge');
      rb.hidden = false;
      rb.classList.toggle('unlocked', !!t.done);
      rb.textContent = t.done
        ? `🔓 Награда разблокирована: ${t.reward}`
        : `🔒 Награда: ${t.reward}`;
    }

    if (running) li.querySelector('.tbar span').style.width = progress(t) + '%';
    return li;
  }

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

    // автозадачи в шапке
    const activeAuto = autotasks.filter((a) => a.enabled).length;
    els.autoCountBadge.textContent = autoPaused ? '⏸' : activeAuto;
    els.autoBtn.classList.toggle('has-active', activeAuto > 0 && !autoPaused);
    els.autoBtn.classList.toggle('paused', autoPaused);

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

  // ---------- Тосты и Всплывающее окно награды ----------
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

  function showRewardPopup(rewardText) {
    clearTimeout(rewardPopupTimer);
    els.rpText.textContent = rewardText;
    els.rewardPopup.hidden = false;
    requestAnimationFrame(() => els.rewardPopup.classList.add('show'));
    rewardPopupTimer = setTimeout(hideRewardPopup, 5600);
  }

  function hideRewardPopup() {
    clearTimeout(rewardPopupTimer);
    els.rewardPopup.classList.remove('show');
    setTimeout(() => {
      if (!els.rewardPopup.classList.contains('show')) els.rewardPopup.hidden = true;
    }, 300);
  }

  els.rpClaim.addEventListener('click', () => {
    SoundEngine.click();
    vibrate(14);
    hideRewardPopup();
  });

  // ---------- Фокус и Личная награда в форме создания ----------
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

  function updateRewardToggleState() {
    const hasVal = els.rewardInput.value.trim().length > 0;
    els.rewardToggle.classList.toggle('active', rewardOpen);
    els.rewardToggle.classList.toggle('has-val', hasVal);
    els.rewardToggle.setAttribute('aria-expanded', String(rewardOpen));
    els.rewardToggleDot.hidden = !hasVal;
    els.rewardClear.hidden = !hasVal;
  }

  els.rewardToggle.addEventListener('click', () => {
    rewardOpen = !rewardOpen;
    els.rewardDrawer.hidden = !rewardOpen;
    updateRewardToggleState();
    SoundEngine.click(); vibrate(8);
    if (rewardOpen) setTimeout(() => els.rewardInput.focus(), 40);
  });

  els.rewardInput.addEventListener('input', updateRewardToggleState);
  els.rewardClear.addEventListener('click', () => {
    els.rewardInput.value = '';
    updateRewardToggleState();
    SoundEngine.click();
    els.rewardInput.focus();
  });

  // Быстрые чипсы для полей награды и тега
  document.addEventListener('click', (e) => {
    const chip = e.target.closest('.r-chip[data-val]');
    if (!chip) return;
    const wrap = chip.closest('[data-target]');
    if (!wrap) return;
    const input = document.getElementById(wrap.dataset.target);
    if (!input) return;
    input.value = chip.dataset.val;
    input.dispatchEvent(new Event('input'));
    SoundEngine.click(); vibrate(6);
  });

  // ---------- Добавление обычной задачи ----------
  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = els.input.value.trim();
    if (!text) return;
    const reward = els.rewardInput.value.trim();
    const focusCount = tasks.filter((t) => t.focus && !t.done).length;
    tasks.unshift({
      id: uid(),
      text,
      note: '',
      reward,
      tag: '',
      timerMin: DEFAULT_TIMER_MIN,
      done: false,
      focus: focusOn && focusCount < FOCUS_MAX,
      created: Date.now(),
      doneAt: null,
      timerEnd: null,
      timerTotalMs: null
    });
    save();
    els.input.value = '';
    els.rewardInput.value = '';
    rewardOpen = false;
    els.rewardDrawer.hidden = true;
    updateRewardToggleState();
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

      const r = btn.getBoundingClientRect();
      const x = e.clientX || r.left + r.width / 2;
      const y = e.clientY || r.top + r.height / 2;
      const hasReward = !!(t.reward && t.reward.trim());

      vibrate(hasReward ? [18, 28, 55, 25, 40] : [15, 30, 45]);
      if (hasReward) {
        SoundEngine.reward(combo);
        FX.rewardBurst(x, y, combo);
      } else {
        SoundEngine.complete(combo);
        FX.shock(x, y, combo);
        FX.burst(x, y, 25, combo);
      }

      li.classList.add('done', 'just-done');
      li.classList.remove('focus', 'timing');
      btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
      li.querySelector('.timer-btn')?.remove();

      // Мгновенно меняем замок 🔒 на открытый 🔓 на самой карточке
      if (hasReward) {
        const rb = li.querySelector('.reward-badge');
        if (rb) {
          rb.hidden = false;
          rb.classList.add('unlocked');
          rb.textContent = `🔓 Награда разблокирована: ${t.reward}`;
        }
        showRewardPopup(t.reward);
      }

      if (combo >= 2) showComboBadge(x, y, combo);
      if (earnedFreeze) {
        showToast('Получена заморозка стрика ❄️', { neon: true, ms: 4000 });
      }
      renderStats();

      const allDone = tasks.length > 0 && tasks.every((x) => x.done);
      if (allDone) setTimeout(dayClosed, earnedFreeze ? 1600 : 420);
      scheduleRender(allDone ? 950 : 780);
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

  // ---------- Таймер в карточке ----------
  function toggleTimer(t) {
    if (t.timerEnd) {
      t.timerEnd = null;
      t.timerTotalMs = null;
    } else {
      tasks.forEach((x) => { x.timerEnd = null; x.timerTotalMs = null; });
      const mins = Math.max(1, taskTimerMinutes(t) || DEFAULT_TIMER_MIN);
      t.timerTotalMs = mins * 60000;
      t.timerEnd = Date.now() + t.timerTotalMs;
      showToast(`${mins} мин. Просто начните ✨`, { ms: 2000 });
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
    const mins = taskTimerMinutes(t) || DEFAULT_TIMER_MIN;
    showToast(`${mins} минут позади — вы в потоке! Продолжайте 🚀`, { neon: true, ms: 4000 });
  }

  setInterval(() => {
    // Проверка смены календарного дня YYYY-MM-DD в реальном времени
    const nowDay = ymd();
    if (nowDay !== currentDayStamp) {
      checkDay();
      setDate();
      render();
    }

    let changed = false;
    for (const t of tasks) {
      if (!t.timerEnd) continue;
      const left = t.timerEnd - Date.now();
      if (left <= 0) {
        const stale = left < -10000;
        t.timerEnd = null;
        t.timerTotalMs = null;
        changed = true;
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
    $$('.filters .pill').forEach((c) => c.classList.toggle('active', c.dataset.filter === f));
    if (!silent) { SoundEngine.click(); vibrate(6); }
    render();
  }
  $$('.filters .pill').forEach((c) => c.addEventListener('click', () => setFilter(c.dataset.filter)));

  els.clear.addEventListener('click', () => {
    const backup = tasks.slice();
    const n = tasks.filter((t) => t.done).length;
    if (!n) return;
    tasks = tasks.filter((t) => !t.done);
    save(); render();
    SoundEngine.remove();
    showToast(`Удалено: ${n}`, { undo: () => { tasks = backup; save(); render(); } });
  });

  // ================== Шторка «Конструктор автозадач» ==================
  function openAutoSheet() {
    showAutoListView();
    els.autoBackdrop.hidden = false;
    requestAnimationFrame(() => {
      els.autoBackdrop.classList.add('show');
      els.autoSheet.classList.add('open');
    });
    els.autoSheet.setAttribute('aria-hidden', 'false');
    SoundEngine.click(); vibrate(8);
  }

  function closeAutoSheet() {
    els.autoBackdrop.classList.remove('show');
    els.autoSheet.classList.remove('open');
    els.autoSheet.setAttribute('aria-hidden', 'true');
    setTimeout(() => { els.autoBackdrop.hidden = true; }, 300);
    SoundEngine.click();
  }

  function showAutoListView() {
    els.autoFormView.hidden = true;
    els.autoListView.hidden = false;
    els.autoPauseSwitch.checked = autoPaused;
    renderTemplatesList();
    renderStats();
  }

  function renderTemplatesList() {
    els.tplTotalCount.textContent = autotasks.length;
    els.tplList.innerHTML = '';
    if (!autotasks.length) {
      const empty = document.createElement('div');
      empty.className = 'tpl-empty';
      empty.textContent = 'Шаблонов пока нет. Выберите быстрый пресет выше или создайте свой.';
      els.tplList.appendChild(empty);
      return;
    }

    for (const tpl of autotasks) {
      const card = document.createElement('div');
      card.className = 'tpl-card' + (tpl.enabled ? '' : ' off');
      card.dataset.id = tpl.id;
      const tMin = Number(tpl.timerMin) || 0;
      card.innerHTML = `
        <div class="tpl-info">
          <div class="tpl-title"></div>
          ${tpl.note ? '<div class="tpl-note"></div>' : ''}
          <div class="tpl-badges">
            <span class="tpl-b sched">${formatScheduleLabel(tpl)}</span>
            ${tpl.focus ? '<span class="tpl-b focus">★ Фокус</span>' : ''}
            ${tpl.tag ? `<span class="tpl-b">${tpl.tag}</span>` : ''}
            ${tMin > 0 ? `<span class="tpl-b">⏱ ${tMin}м</span>` : ''}
            <span class="tpl-b">${tpl.missPolicy === 'debt' ? 'Долг до 2 шт.' : 'Без дублей'}</span>
            ${tpl.reward ? `<span class="tpl-b reward">🔒 ${tpl.reward}</span>` : ''}
          </div>
        </div>
        <div class="tpl-actions">
          <input type="checkbox" class="switch tpl-toggle" data-tpl-action="toggle" ${tpl.enabled ? 'checked' : ''} aria-label="Вкл/Выкл шаблон">
          <button type="button" class="tpl-btn" data-tpl-action="edit" title="Редактировать" aria-label="Редактировать">✎</button>
          <button type="button" class="tpl-btn" data-tpl-action="delete" title="Удалить" aria-label="Удалить">✕</button>
        </div>`;
      card.querySelector('.tpl-title').textContent = tpl.title;
      if (tpl.note) card.querySelector('.tpl-note').textContent = tpl.note;
      els.tplList.appendChild(card);
    }
  }

  els.autoBtn.addEventListener('click', openAutoSheet);
  els.autoBackdrop.addEventListener('click', closeAutoSheet);
  els.autoCloseBtn.addEventListener('click', closeAutoSheet);

  els.autoPauseSwitch.addEventListener('change', () => {
    autoPaused = els.autoPauseSwitch.checked;
    saveAuto();
    SoundEngine.click(); vibrate(10);
    if (!autoPaused) runAutotasks(false);
    renderStats();
  });

  // Добавление пресета дисциплины в 1 тап
  els.presetsGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset]');
    if (!btn) return;
    const p = DISCIPLINE_PRESETS[btn.dataset.preset];
    if (!p) return;

    // Если такой шаблон уже есть — просто включаем его
    let existing = autotasks.find((a) => a.title.toLowerCase() === p.title.toLowerCase());
    const todayStr = ymd();
    if (existing) {
      existing.enabled = true;
    } else {
      existing = {
        id: uid(),
        title: p.title,
        note: p.note,
        reward: p.reward,
        tag: p.tag,
        timerMin: p.timerMin,
        focus: p.focus,
        schedule: JSON.parse(JSON.stringify(p.schedule)),
        missPolicy: p.missPolicy,
        enabled: true,
        createdDate: todayStr,
        anchorDate: todayStr,
        lastSpawnDate: null
      };
      autotasks.unshift(existing);
    }
    if (!autoPaused && isTemplateDue(existing, new Date(), todayStr)) {
      spawnFromTemplate(existing, todayStr);
      save();
    }
    saveAuto();
    SoundEngine.complete(2);
    vibrate([12, 25, 35]);
    renderTemplatesList();
    render();
    showToast(`Добавлено: «${p.title}» ↻`, { neon: true, ms: 3000 });
  });

  // Действия со списком шаблонов (вкл/выкл, редактировать, удалить)
  els.tplList.addEventListener('click', (e) => {
    const ctrl = e.target.closest('[data-tpl-action]');
    if (!ctrl) return;
    const card = ctrl.closest('.tpl-card');
    const tpl = autotasks.find((a) => a.id === card?.dataset.id);
    if (!tpl) return;
    const act = ctrl.dataset.tplAction;

    if (act === 'toggle') {
      tpl.enabled = ctrl.checked;
      if (tpl.enabled && !autoPaused && isTemplateDue(tpl)) {
        spawnFromTemplate(tpl, ymd());
        save();
      }
      saveAuto();
      SoundEngine.click(); vibrate(8);
      renderTemplatesList();
      render();
    } else if (act === 'edit') {
      SoundEngine.click();
      openTemplateEditor(tpl);
    } else if (act === 'delete') {
      const idx = autotasks.indexOf(tpl);
      if (idx >= 0) autotasks.splice(idx, 1);
      saveAuto();
      SoundEngine.remove(); vibrate(12);
      renderTemplatesList();
      renderStats();
      showToast('Шаблон удалён', {
        undo: () => {
          autotasks.splice(Math.min(idx, autotasks.length), 0, tpl);
          saveAuto(); renderTemplatesList(); renderStats();
        }
      });
    }
  });

  // ---------- Редактор шаблона автозадачи ----------
  let editorTimerSelection = '5';
  let editorSchedMode = 'daily';
  let editorMissPolicy = 'replace';

  function setTimerUI(timerMin) {
    const presets = [0, 5, 15, 25];
    const isPreset = presets.includes(Number(timerMin));
    editorTimerSelection = isPreset ? String(timerMin) : 'custom';
    $$('#tplTimerBtns .seg-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.min === editorTimerSelection));
    els.tplCustomTimerWrap.hidden = editorTimerSelection !== 'custom';
    if (!isPreset) els.tplCustomTimer.value = Math.max(1, Number(timerMin) || 10);
  }

  function setSchedModeUI(mode) {
    editorSchedMode = mode || 'daily';
    $$('#tplSchedModes .seg-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.mode === editorSchedMode));
    els.schedWeekdays.hidden = editorSchedMode !== 'weekdays';
    els.schedInterval.hidden = editorSchedMode !== 'interval';
    els.schedMonthday.hidden = editorSchedMode !== 'monthday';
  }

  function setDowUI(days = [1, 2, 3, 4, 5]) {
    $$('#dowBtns .dow-btn').forEach((b) =>
      b.classList.toggle('active', days.includes(Number(b.dataset.d))));
  }

  function setMissPolicyUI(policy = 'replace') {
    editorMissPolicy = policy;
    $$('#tplMissBtns .miss-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.miss === editorMissPolicy));
  }

  function openTemplateEditor(tpl = null) {
    els.autoListView.hidden = true;
    els.autoFormView.hidden = false;
    if (tpl) {
      els.tplFormTitle.textContent = 'Редактировать шаблон';
      els.tplId.value = tpl.id;
      els.tplTitle.value = tpl.title || '';
      els.tplNote.value = tpl.note || '';
      els.tplReward.value = tpl.reward || '';
      els.tplTag.value = tpl.tag || '';
      setTimerUI(tpl.timerMin ?? 5);
      els.tplFocus.checked = !!tpl.focus;
      const s = tpl.schedule || { mode: 'daily' };
      setSchedModeUI(s.mode || 'daily');
      setDowUI(Array.isArray(s.days) && s.days.length ? s.days : [1, 2, 3, 4, 5]);
      els.tplIntervalDays.value = s.interval || 2;
      els.tplMonthDay.value = s.monthDay || 1;
      els.tplMonthLast.checked = !!s.monthLast;
      els.tplMonthDay.disabled = !!s.monthLast;
      setMissPolicyUI(tpl.missPolicy || 'replace');
    } else {
      els.tplFormTitle.textContent = 'Новый шаблон';
      els.tplId.value = '';
      els.tplTitle.value = '';
      els.tplNote.value = '';
      els.tplReward.value = '';
      els.tplTag.value = '';
      setTimerUI(5);
      els.tplFocus.checked = false;
      setSchedModeUI('daily');
      setDowUI([1, 2, 3, 4, 5]);
      els.tplIntervalDays.value = 2;
      els.tplMonthDay.value = new Date().getDate();
      els.tplMonthLast.checked = false;
      els.tplMonthDay.disabled = false;
      setMissPolicyUI('replace');
    }
    setTimeout(() => els.tplTitle.focus(), 50);
  }

  els.autoNewBtn.addEventListener('click', () => {
    SoundEngine.click(); vibrate(8);
    openTemplateEditor(null);
  });
  els.tplCancelBtn.addEventListener('click', () => {
    SoundEngine.click();
    showAutoListView();
  });

  els.tplTimerBtns.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (!b) return;
    editorTimerSelection = b.dataset.min;
    $$('#tplTimerBtns .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    els.tplCustomTimerWrap.hidden = editorTimerSelection !== 'custom';
    SoundEngine.click(); vibrate(6);
  });

  els.tplSchedModes.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (!b) return;
    setSchedModeUI(b.dataset.mode);
    SoundEngine.click(); vibrate(6);
  });

  els.dowBtns.addEventListener('click', (e) => {
    const b = e.target.closest('.dow-btn');
    if (!b) return;
    b.classList.toggle('active');
    // Минимум 1 день должен оставаться выбранным
    if (!$$('#dowBtns .dow-btn.active').length) b.classList.add('active');
    SoundEngine.click(); vibrate(6);
  });

  els.schedWeekdays.addEventListener('click', (e) => {
    const p = e.target.closest('[data-dow]');
    if (!p) return;
    const kind = p.dataset.dow;
    if (kind === 'weekdays') setDowUI([1, 2, 3, 4, 5]);
    else if (kind === 'weekends') setDowUI([6, 0]);
    else if (kind === 'all') setDowUI([1, 2, 3, 4, 5, 6, 0]);
    SoundEngine.click(); vibrate(6);
  });

  els.tplMonthLast.addEventListener('change', () => {
    els.tplMonthDay.disabled = els.tplMonthLast.checked;
    SoundEngine.click();
  });

  els.tplMissBtns.addEventListener('click', (e) => {
    const b = e.target.closest('.miss-btn');
    if (!b) return;
    setMissPolicyUI(b.dataset.miss);
    SoundEngine.click(); vibrate(6);
  });

  els.autoFormView.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = els.tplTitle.value.trim();
    if (!title) return;
    const todayStr = ymd();
    const timerMin = editorTimerSelection === 'custom'
      ? Math.max(1, Math.min(180, Number(els.tplCustomTimer.value) || 10))
      : Number(editorTimerSelection);
    const days = $$('#dowBtns .dow-btn.active').map((b) => Number(b.dataset.d));
    const schedule = {
      mode: editorSchedMode,
      days: days.length ? days : [1, 2, 3, 4, 5],
      interval: Math.max(2, Math.min(90, Number(els.tplIntervalDays.value) || 2)),
      monthDay: Math.max(1, Math.min(31, Number(els.tplMonthDay.value) || 1)),
      monthLast: els.tplMonthLast.checked
    };

    const existingId = els.tplId.value;
    let tpl = existingId ? autotasks.find((a) => a.id === existingId) : null;
    if (tpl) {
      tpl.title = title;
      tpl.note = els.tplNote.value.trim();
      tpl.reward = els.tplReward.value.trim();
      tpl.tag = els.tplTag.value.trim();
      tpl.timerMin = timerMin;
      tpl.focus = els.tplFocus.checked;
      tpl.schedule = schedule;
      tpl.missPolicy = editorMissPolicy;
      tpl.enabled = true;
    } else {
      tpl = {
        id: uid(),
        title,
        note: els.tplNote.value.trim(),
        reward: els.tplReward.value.trim(),
        tag: els.tplTag.value.trim(),
        timerMin,
        focus: els.tplFocus.checked,
        schedule,
        missPolicy: editorMissPolicy,
        enabled: true,
        createdDate: todayStr,
        anchorDate: todayStr,
        lastSpawnDate: null
      };
      autotasks.unshift(tpl);
    }

    if (!autoPaused && isTemplateDue(tpl, new Date(), todayStr)) {
      spawnFromTemplate(tpl, todayStr);
      save();
    }
    saveAuto();
    SoundEngine.complete(2);
    vibrate([12, 25, 35]);
    showAutoListView();
    render();
    showToast('Шаблон сохранён ↻', { ms: 2600 });
  });

  // ---------- Шторка настроек и JSON Бэкап ----------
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

  // Экспорт и импорт JSON бэкапа (включая автозадачи, награды и стрик)
  els.exportBtn.addEventListener('click', () => {
    const payload = {
      version: 5,
      exportedAt: new Date().toISOString(),
      tasks,
      autotasks,
      autoPaused,
      stats,
      sound: SoundEngine.isEnabled()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tasks-backup-${ymd()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    SoundEngine.click();
    showToast('Бэкап сохранён в JSON');
  });

  els.importBtn.addEventListener('click', () => {
    SoundEngine.click();
    els.importFile.click();
  });

  els.importFile.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (Array.isArray(data.tasks)) tasks = data.tasks;
        if (Array.isArray(data.autotasks)) autotasks = data.autotasks;
        if (typeof data.autoPaused === 'boolean') autoPaused = data.autoPaused;
        if (data.stats && typeof data.stats === 'object') {
          stats = Object.assign(stats, data.stats);
        }
        if (typeof data.sound === 'boolean') {
          SoundEngine.setEnabled(data.sound);
          els.soundSwitch.checked = data.sound;
        }
        save(); saveAuto(); saveStats();
        checkDay();
        render();
        SoundEngine.complete(3);
        showToast('Бэкап успешно загружен ✨', { neon: true });
      } catch {
        showToast('Ошибка чтения JSON файла');
      }
      els.importFile.value = '';
    };
    reader.readAsText(file);
  });

  // свайп шторки настроек вниз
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
    if (e.key === AUTO_KEY) autotasks = loadJSON(AUTO_KEY, []);
    if (e.key === AUTO_PAUSE_KEY) autoPaused = localStorage.getItem(AUTO_PAUSE_KEY) === '1';
    if (e.key === STATS_KEY) stats = Object.assign(stats, loadJSON(STATS_KEY, {}));
    render();
  });

  checkDay();
  setDate();
  render();
  FX.init(els.headline);
})();
