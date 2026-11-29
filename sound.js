/* SoundEngine: процедурный звук на чистом Web Audio API, без аудиофайлов.
   AudioContext разблокируется при первом касании (pointerdown / touchstart). */
const SoundEngine = (() => {
  'use strict';
  const KEY = 'tasks:sound';
  let enabled = localStorage.getItem(KEY) !== '0';
  let ctx = null, master = null, verbIn = null;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4;
    master = ctx.createGain();
    master.gain.value = 0.6;
    master.connect(comp); comp.connect(ctx.destination);

    // реверб: синтезированный импульсный отклик (затухающий шум)
    const verb = ctx.createConvolver();
    verb.buffer = impulseResponse(2.2, 3);
    const verbLP = ctx.createBiquadFilter();
    verbLP.type = 'lowpass'; verbLP.frequency.value = 4200;
    const verbOut = ctx.createGain(); verbOut.gain.value = 0.55;
    verbIn = ctx.createGain();
    verbIn.connect(verb); verb.connect(verbLP); verbLP.connect(verbOut); verbOut.connect(master);
    return ctx;
  }

  function impulseResponse(sec, decay) {
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  function unlock() {
    const c = ensure();
    if (!c) return;
    if (c.state !== 'running') c.resume().catch(() => {});
    // «тихий» буфер окончательно разблокирует аудио на мобильных
    const src = c.createBufferSource();
    src.buffer = c.createBuffer(1, 1, 22050);
    src.connect(c.destination);
    src.start(0);
  }
  ['pointerdown', 'touchstart', 'keydown'].forEach((ev) =>
    window.addEventListener(ev, unlock, { passive: true, capture: true }));

  function ready() {
    if (!enabled) return null;
    const c = ensure();
    if (!c) return null;
    if (c.state !== 'running') c.resume().catch(() => {});
    return c;
  }

  // Мягкая нота с экспоненциальным затуханием
  function note(c, { freq, type = 'sine', start, dur, gain, attack = 0.008, send = 0, detune = 0 }) {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    o.detune.value = detune;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(gain, start + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g); g.connect(master);
    if (send) { const s = c.createGain(); s.gain.value = send; g.connect(s); s.connect(verbIn); }
    o.start(start); o.stop(start + dur + 0.05);
  }

  /** Клик / тумблер / шторка: суб-щелчок, sine + LPF 800→120 Гц, 35 мс */
  function click() {
    const c = ready(); if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    const lp = c.createBiquadFilter();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(240, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.035);
    lp.type = 'lowpass'; lp.Q.value = 0.8;
    lp.frequency.setValueAtTime(800, t);
    lp.frequency.exponentialRampToValueAtTime(120, t + 0.035);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.55, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    o.connect(lp); lp.connect(g); g.connect(master);
    o.start(t); o.stop(t + 0.05);
  }

  /** Выполнение задачи: кристальный аккорд, высота растёт с комбо (+1 полутон за задачу) */
  function complete(combo = 1) {
    const c = ready(); if (!c) return;
    const t = c.currentTime + 0.005;
    const step = Math.min(Math.max(combo - 1, 0), 12);
    const root = 523.25 * Math.pow(2, step / 12); // C5 и выше
    note(c, { freq: root,       type: 'sine',     start: t,         dur: 0.35, gain: 0.20, send: 0.25 });
    note(c, { freq: root * 1.5, type: 'sine',     start: t + 0.012, dur: 0.34, gain: 0.12, send: 0.3, detune: 4 });
    note(c, { freq: root * 2,   type: 'triangle', start: t + 0.024, dur: 0.32, gain: 0.05, send: 0.35, detune: -5 });
    note(c, { freq: root / 2,   type: 'sine',     start: t,         dur: 0.30, gain: 0.10 });
  }

  /** Закрытие дня / конец таймера: восходящее арпеджио с реверб-хвостом (~800 мс) */
  function cosmic() {
    const c = ready(); if (!c) return;
    const t = c.currentTime + 0.01;
    const base = 261.63; // C4
    [0, 4, 7, 11, 14, 19].forEach((semi, i) => {
      const f = base * Math.pow(2, semi / 12);
      const st = t + i * 0.075;
      note(c, { freq: f,     type: 'sine',     start: st, dur: 0.62, gain: 0.14, attack: 0.015, send: 0.6 });
      note(c, { freq: f * 2, type: 'triangle', start: st, dur: 0.45, gain: 0.03, attack: 0.02,  send: 0.7, detune: 6 });
    });
    // глубокий суб-подклад
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(55, t);
    o.frequency.exponentialRampToValueAtTime(82.4, t + 0.8);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
    o.connect(g); g.connect(master);
    const s = c.createGain(); s.gain.value = 0.3; g.connect(s); s.connect(verbIn);
    o.start(t); o.stop(t + 0.9);
  }

  /** Удаление: глухой нисходящий импульс 180→60 Гц, 120 мс */
  function remove() {
    const c = ready(); if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(60, t + 0.12);
    lp.type = 'lowpass'; lp.frequency.value = 500;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.6, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(lp); lp.connect(g); g.connect(master);
    o.start(t); o.stop(t + 0.14);
  }

  /** Разблокировка личной награды: щелчок замка + золотисто-изумрудный мажорный перелив */
  function reward(combo = 1) {
    const c = ready(); if (!c) return;
    const t = c.currentTime + 0.005;
    // Мягкий механический «щелчок открытого замка»
    note(c, { freq: 420, type: 'triangle', start: t, dur: 0.045, gain: 0.18, attack: 0.003 });
    note(c, { freq: 680, type: 'sine',     start: t + 0.032, dur: 0.06, gain: 0.22, attack: 0.003 });
    // Сияющий восходящий аккорд (D5 -> F#5 -> A5 -> C#6 -> D6)
    const step = Math.min(Math.max(combo - 1, 0), 8);
    const base = 587.33 * Math.pow(2, step / 24);
    [0, 4, 7, 11, 12].forEach((semi, i) => {
      const f = base * Math.pow(2, semi / 12);
      const st = t + 0.06 + i * 0.055;
      note(c, { freq: f,       type: 'sine',     start: st, dur: 0.55, gain: 0.16, attack: 0.01, send: 0.55 });
      note(c, { freq: f * 1.5, type: 'triangle', start: st + 0.01, dur: 0.42, gain: 0.045, attack: 0.015, send: 0.65, detune: 5 });
    });
    // Тёплый басовый фундамент
    note(c, { freq: base / 2, type: 'sine', start: t + 0.05, dur: 0.55, gain: 0.14, attack: 0.02, send: 0.25 });
  }

  function setEnabled(v) {
    enabled = !!v;
    localStorage.setItem(KEY, enabled ? '1' : '0');
  }

  return { click, complete, cosmic, remove, reward, setEnabled, isEnabled: () => enabled, unlock };
})();
