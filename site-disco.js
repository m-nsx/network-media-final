'use strict';

/* Typing DISCO on any page toggles the disco ball overlay and the disco music. */
(() => {
  let overlay = document.getElementById('discoOverlay');
  let music = null;
  let keys = '';

  function ensureOverlay() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.className = 'disco-overlay';
    overlay.id = 'discoOverlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = '<canvas class="disco-lights"></canvas><div class="disco-hanger"><canvas class="disco-ball"></canvas></div>';
    document.body.prepend(overlay);

    const script = document.createElement('script');
    script.src = 'player-disco.js';
    document.body.appendChild(script);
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
    // commit the initial (hidden) state so the ball descends on first activation
    void overlay.offsetWidth;
    const active = overlay.classList.toggle('is-active');
    if (active) window.dispatchEvent(new CustomEvent('secretmode', { detail: 'disco' }));
    if (!silent) showToast(active ? 'Disco mode on — type DISCO again to turn it off.' : 'Disco mode off.');
    // the renderer registers its listener once its script has loaded
    const notify = () => {
      overlay.dispatchEvent(new CustomEvent('discochange', { detail: { active } }));
      document.dispatchEvent(new CustomEvent('discochange', { detail: { active } }));
    };
    if (window.__discoReady) notify();

    if (!music) {
      music = new Audio('assets/sounds/disco.mp3');
      music.loop = true;
    }
    if (active) music.play().catch(() => {});
    else { music.pause(); music.currentTime = 0; }
  }

  addEventListener('secretmode', event => {
    if (event.detail !== 'disco' && overlay && overlay.classList.contains('is-active')) toggle(true);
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
    keys = (keys + event.key.toUpperCase()).slice(-5);
    if (keys === 'DISCO') {
      keys = '';
      toggle();
    }
  });
})();
