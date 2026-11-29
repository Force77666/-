/* Визуальные эффекты: фоновое поле частиц, ударные волны, искры, супернова.
   Анимация НЕ зависит от prefers-reduced-motion (иначе на Android с «убрать анимации» фон замирает)
   и имеет сторож, который перезапускает цикл, если браузер его остановил. */
const FX = (() => {
  'use strict';
  const field = document.getElementById('field');
  const fctx = field.getContext('2d');
  const over = document.getElementById('fx');
  const octx = over.getContext('2d');

  let W = 0, H = 0, DPR = 1;
  let particles = [], shocks = [], sparks = [];
  let anchor = null;
  const pointer = { x: -9999, y: -9999 };
  const rand = (a, b) => a + Math.random() * (b - a);

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    const nw = window.innerWidth, nh = window.innerHeight;
    const rebuild = !particles.length || Math.abs(nw - W) > 80;
    W = nw; H = nh;
    for (const [cv, cx] of [[field, fctx], [over, octx]]) {
      cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
      cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    if (rebuild) build();
  }

  function build() {
    const count = Math.round(Math.min(700, Math.max(420, (W * H) / 1800)));
    particles = [];
    for (let i = 0; i < count; i++) {
      const dot = Math.random() < 0.18;
      particles.push({
        a: rand(0, Math.PI * 2),
        rn: dot ? rand(0.15, 1.5) : 0.42 + Math.pow(Math.random(), 0.7) * 0.95,
        dot,
        len: dot ? 0 : rand(2.5, 6),
        w: dot ? rand(0.8, 1.4) : rand(1.6, 2.4),
        hue: rand(222, 248),
        light: rand(52, 64),
        tilt: rand(-0.5, 0.5),
        phase: rand(0, Math.PI * 2),
        ox: 0, oy: 0, vx: 0, vy: 0
      });
    }
  }

  function center() {
    if (!anchor) return { x: W / 2, y: H * 0.3 };
    const r = anchor.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function drawField(now, dt) {
    fctx.clearRect(0, 0, W, H);
    const c = center();
    const portrait = W < H;
    const R = portrait ? W * 0.72 : Math.min(W * 0.42, 680);
    const yScale = portrait ? 1.2 : 0.86;
    const time = now * 0.001;

    // волны: обновить и нарисовать кольца
    shocks = shocks.filter((s) => now - s.t0 < s.life);
    for (const s of shocks) {
      const age = (now - s.t0) / s.life;
      s.r = ((now - s.t0) / 1000) * s.speed;
      const a = (1 - age) * s.glow;
      fctx.strokeStyle = `hsla(238, 92%, 62%, ${a * 0.35})`;
      fctx.lineWidth = 1.5 + s.power * 0.6 * (1 - age);
      fctx.beginPath(); fctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); fctx.stroke();
    }

    fctx.lineCap = 'round';
    for (const p of particles) {
      p.a += (0.0009 + 0.0007 / p.rn) * (p.dot ? 0.6 : 1) * dt;
      const rr = p.rn * R * (1 + Math.sin(time * 0.6 + p.phase) * 0.025);
      const bx = c.x + Math.cos(p.a) * rr;
      const by = c.y + Math.sin(p.a) * rr * yScale;

      let fx = 0, fy = 0, glow = 0;
      // палец / курсор
      let dx = bx + p.ox - pointer.x, dy = by + p.oy - pointer.y;
      let d2 = dx * dx + dy * dy;
      if (d2 < 19600) {
        const d = Math.sqrt(d2) || 1, f = (1 - d / 140) * 1.4;
        fx += (dx / d) * f; fy += (dy / d) * f;
      }
      // гравитационные волны
      for (const s of shocks) {
        dx = bx - s.x; dy = by - s.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const diff = Math.abs(d - s.r);
        if (diff < s.band) {
          const age = (now - s.t0) / s.life;
          const k = (1 - diff / s.band) * s.power * (1 - age);
          fx += (dx / d) * k; fy += (dy / d) * k;
          glow += k * 0.35 * s.glow;
        }
      }
      p.vx = (p.vx + fx * dt - p.ox * 0.045 * dt) * Math.pow(0.86, dt);
      p.vy = (p.vy + fy * dt - p.oy * 0.045 * dt) * Math.pow(0.86, dt);
      p.ox += p.vx * dt; p.oy += p.vy * dt;

      const x = bx + p.ox, y = by + p.oy;
      if (x < -12 || x > W + 12 || y < -12 || y > H + 12) continue;

      if (p.dot) {
        fctx.fillStyle = `rgba(32, 33, 36, ${Math.min(1, 0.55 + glow)})`;
        fctx.fillRect(x, y, p.w, p.w);
        continue;
      }
      glow = Math.min(glow, 1.5);
      const alpha = Math.min(1, Math.max(0.25, (p.rn - 0.35) * 1.4) + glow);
      const len = p.len * (1 + glow * 0.8);
      const ang = p.a + p.tilt + 0.24;
      const hx = Math.cos(ang) * len / 2, hy = Math.sin(ang) * len / 2;
      fctx.strokeStyle = `hsla(${p.hue + glow * 30}, 92%, ${p.light}%, ${alpha})`;
      fctx.lineWidth = p.w;
      fctx.beginPath(); fctx.moveTo(x - hx, y - hy); fctx.lineTo(x + hx, y + hy); fctx.stroke();
    }
  }

  function drawSparks(dt) {
    octx.clearRect(0, 0, W, H);
    if (!sparks.length) return;
    octx.lineCap = 'round';
    sparks = sparks.filter((s) => s.life > 0);
    for (const s of sparks) {
      const px = s.x, py = s.y;
      s.vx *= Math.pow(0.955, dt); s.vy = s.vy * Math.pow(0.955, dt) + 0.12 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.life -= dt;
      const a = Math.max(0, s.life / s.max);
      octx.strokeStyle = `hsla(${s.hue}, 100%, ${s.l}%, ${a})`;
      octx.shadowColor = `hsla(${s.hue}, 100%, 60%, ${a})`;
      octx.shadowBlur = 10;
      octx.lineWidth = s.w * (0.4 + a * 0.6);
      octx.beginPath(); octx.moveTo(px, py); octx.lineTo(s.x, s.y); octx.stroke();
    }
    octx.shadowBlur = 0;
  }

  // ---------- цикл + сторож ----------
  let raf = 0, last = 0, lastFrame = 0;
  function loop(now) {
    raf = requestAnimationFrame(loop);          // планируем заранее: ошибка кадра не убьёт цикл
    const dt = Math.min(3, Math.max(0.2, (now - last) / 16.667));
    last = now; lastFrame = performance.now();
    drawField(now, dt);
    drawSparks(dt);
  }
  function start() {
    cancelAnimationFrame(raf);
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }
  setInterval(() => {
    if (!document.hidden && performance.now() - lastFrame > 1200) start();
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) start(); });
  window.addEventListener('pageshow', start);
  window.addEventListener('focus', start);
  window.addEventListener('resize', resize);

  window.addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });
  window.addEventListener('pointerdown', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });
  const reset = () => { pointer.x = pointer.y = -9999; };
  window.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') reset(); }, { passive: true });
  window.addEventListener('pointercancel', reset, { passive: true });
  document.addEventListener('mouseleave', reset);

  // ---------- публичное API ----------
  function shock(x, y, combo = 1, opts = {}) {
    const c = Math.min(combo, 12);
    shocks.push({
      x, y, t0: performance.now(), r: 0,
      speed: opts.speed || 700 + c * 90,
      life: opts.life || 900 + c * 70,
      power: opts.power || 1.6 + c * 0.45,
      band: opts.band || 50 + c * 6,
      glow: opts.glow || Math.min(2.2, 0.6 + c * 0.16)
    });
  }

  function burst(x, y, n = 25, combo = 1, palette = null) {
    const boost = 1 + Math.min(combo, 12) * 0.06;
    const hues = palette || [222, 240, 262, 285, 320];
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(3, 9) * boost;
      const life = rand(35, 65);
      sparks.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2,
        life, max: life, w: rand(1.6, 3.2),
        hue: hues[i % hues.length] + rand(-7, 7), l: rand(52, 68)
      });
    }
  }

  /** Всплеск золотых и изумрудных частиц при разблокировке личной награды */
  function rewardBurst(x, y, combo = 1) {
    shock(x, y, combo + 3, { speed: 920, life: 1150, power: 3.4, band: 80, glow: 1.9 });
    burst(x, y, 42, combo + 2, [42, 48, 54, 152, 165]); // золото + изумруд
  }

  function supernova() {
    const c = { x: W / 2, y: H * 0.42 };
    const el = document.createElement('div');
    el.className = 'nova';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1600);
    shock(c.x, c.y, 12, { speed: 1500, life: 1500, power: 7, band: 140, glow: 2.5 });
    setTimeout(() => shock(c.x, c.y, 12, { speed: 1100, life: 1400, power: 4, band: 100, glow: 2 }), 180);
    burst(c.x, c.y, 60, 12);
    setTimeout(() => burst(c.x, c.y, 40, 8), 220);
    document.body.classList.remove('kick'); void document.body.offsetWidth;
    document.body.classList.add('kick');
  }

  function init(anchorEl) { anchor = anchorEl; resize(); start(); }

  return { init, shock, burst, rewardBurst, supernova };
})();
