'use strict';

/* Typing SNOWFALL on any page darkens it, drops realistic snow and plays snowfall.mp3. */
(() => {
  const WORD = 'SNOWFALL';
  let overlay = null;
  let canvas = null;
  let ctx = null;
  let music = null;
  let keys = '';
  let flakes = [];
  let sprites = [];
  let rafId = 0;
  let lastTime = 0;
  let wind = 0;
  let windTarget = 0;
  let windTimer = 0;
  let active = false;
  let hideTimer = 0;
  let width = 0;
  let height = 0;
  let dpr = 1;

  const style = document.createElement('style');
  style.textContent = `
    .snowfall-overlay { position: fixed; inset: 0; z-index: 1090; pointer-events: none; opacity: 0; transition: opacity 1.8s ease; }
    .snowfall-overlay.is-active { opacity: 1; }
    .snowfall-veil { position: absolute; inset: 0;
      background:
        radial-gradient(ellipse at 50% 35%, rgba(18, 28, 52, 0.75) 0%, rgba(4, 8, 20, 0.95) 100%),
        rgba(3, 6, 16, 0.75); }
    .snowfall-canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  `;
  document.head.appendChild(style);

  // Soft pre-rendered flake sprites (sharp and blurry) are far cheaper than per-frame gradients.
  function buildSprites() {
    sprites = [];
    [0, 0.35, 0.7, 1].forEach(blur => {
      const size = 64;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      const core = size * (0.12 + (1 - blur) * 0.1);
      const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(Math.min(0.95, core / (size / 2) + blur * 0.3), `rgba(240,247,255,${0.85 - blur * 0.45})`);
      grad.addColorStop(1, 'rgba(230,240,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      sprites.push(c);
    });
  }

  function makeFlake(initial) {
    // depth 0 = far (small, slow, sharp-ish) .. 1 = near (large, fast, blurry)
    const depth = Math.pow(Math.random(), 1.6);
    return {
      x: Math.random() * width,
      y: initial ? Math.random() * height : -20 - Math.random() * 60,
      depth,
      size: 2 + depth * 16,
      speed: 28 + depth * 110 + Math.random() * 25,
      phase: Math.random() * Math.PI * 2,
      sway: 8 + Math.random() * 26,
      swaySpeed: 0.4 + Math.random() * 0.9,
      alpha: 0.35 + Math.random() * 0.45 + depth * 0.2,
      sprite: depth > 0.8 ? 3 : depth > 0.55 ? 2 : depth > 0.25 ? 1 : 0,
    };
  }

  function resize() {
    if (!canvas) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const target = Math.round(Math.min(520, Math.max(160, (width * height) / 3600)));
    while (flakes.length < target) flakes.push(makeFlake(true));
    flakes.length = Math.min(flakes.length, target);
  }

  function frame(time) {
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (time - lastTime) / 1000 || 0.016);
    lastTime = time;
    wind += (windTarget - wind) * Math.min(1, dt * 0.6);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (const f of flakes) {
      f.phase += f.swaySpeed * dt;
      f.y += f.speed * dt;
      f.x += (Math.sin(f.phase) * f.sway * 0.6 + wind * (0.4 + f.depth)) * dt;
      if (f.y - f.size > height || f.x < -60 || f.x > width + 60) {
        if (!active) { f.dead = true; continue; }
        Object.assign(f, makeFlake(false));
        if (wind > 0 && Math.random() < 0.5) f.x = -20 - Math.random() * 40;
        else if (wind < 0 && Math.random() < 0.5) f.x = width + 20 + Math.random() * 40;
      }
      ctx.globalAlpha = f.alpha;
      const s = f.size;
      ctx.drawImage(sprites[f.sprite], f.x - s, f.y - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
  }

  function scheduleWind() {
    windTarget = (Math.random() - 0.5) * 70;
    windTimer = setTimeout(scheduleWind, 3000 + Math.random() * 5000);
  }

  function ensureOverlay() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.className = 'snowfall-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = '<div class="snowfall-veil"></div><canvas class="snowfall-canvas"></canvas>';
    document.body.appendChild(overlay);
    canvas = overlay.querySelector('canvas');
    ctx = canvas.getContext('2d');
    buildSprites();
    window.addEventListener('resize', resize);
  }

  let toastEl = null;
  let toastTimer = 0;
  function showToast(message) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = message;
    void toastEl.offsetWidth;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3200);
  }

  function toggle(silent) {
    ensureOverlay();
    active = !active;
    clearTimeout(hideTimer);
    if (active) {
      window.dispatchEvent(new CustomEvent('secretmode', { detail: 'snowfall' }));
      flakes = [];
      resize();
      lastTime = performance.now();
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(frame);
      scheduleWind();
      // commit the hidden state first so the fade-in runs on first activation
      void overlay.offsetWidth;
      overlay.classList.add('is-active');
      if (!music) {
        music = new Audio('assets/sounds/snowfall.mp3');
        music.loop = true;
      }
      music.play().catch(() => {});
    } else {
      overlay.classList.remove('is-active');
      clearTimeout(windTimer);
      if (music) { music.pause(); music.currentTime = 0; }
      hideTimer = setTimeout(() => {
        cancelAnimationFrame(rafId);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }, 2000);
    }
    if (!silent) showToast(active ? 'Snowfall mode on — type SNOWFALL again to turn it off.' : 'Snowfall mode off.');
  }

  addEventListener('secretmode', event => {
    if (event.detail !== 'snowfall' && active) toggle(true);
  });

  addEventListener('keydown', event => {
    const target = event.target;
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey ||
        (target instanceof Element && (target.isContentEditable || target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')))) {
      keys = '';
      return;
    }
    if (event.repeat) return;
    if (!/^[a-z]$/i.test(event.key)) {
      keys = '';
      return;
    }
    keys = (keys + event.key.toUpperCase()).slice(-WORD.length);
    if (keys === WORD) {
      keys = '';
      toggle();
    }
  });
})();
