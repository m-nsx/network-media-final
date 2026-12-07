(() => {
  'use strict';

  const audio = new Audio('assets/sounds/textures_demo.mp3');
  const targetVolume = 0.12;
  const fadeInDuration = 1800;
  let fadeFrame = 0;
  let startPending = false;
  let playbackAllowed = true;

  audio.loop = true;
  audio.preload = 'auto';
  audio.volume = 0;

  function fadeTo(target, duration, pauseAtEnd = false) {
    cancelAnimationFrame(fadeFrame);
    const startVolume = audio.volume;
    const startTime = performance.now();

    function step(now) {
      const progress = duration ? Math.min((now - startTime) / duration, 1) : 1;
      audio.volume = startVolume + (target - startVolume) * progress;
      if (progress < 1) {
        fadeFrame = requestAnimationFrame(step);
        return;
      }
      if (pauseAtEnd) audio.pause();
    }

    fadeFrame = requestAnimationFrame(step);
  }

  function clearUnlockListeners() {
    document.removeEventListener('pointerdown', start, true);
    document.removeEventListener('click', start, true);
    document.removeEventListener('keydown', start, true);
  }

  function listenForUnlock() {
    document.addEventListener('pointerdown', start, { once: true, capture: true });
    document.addEventListener('click', start, { once: true, capture: true });
    document.addEventListener('keydown', start, { once: true, capture: true });
  }

  function start() {
    if (!playbackAllowed || startPending || !audio.paused) return;
    startPending = true;
    audio.volume = 0;
    audio.play().then(() => {
      startPending = false;
      clearUnlockListeners();
      if (!playbackAllowed) {
        audio.pause();
        return;
      }
      fadeTo(targetVolume, fadeInDuration);
    }).catch(() => {
      startPending = false;
      if (playbackAllowed) listenForUnlock();
    });
  }

  function stopBeforePlayer(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;

    const target = new URL(link.href, location.href);
    if (target.origin !== location.origin || !target.pathname.endsWith('/player.html')) return;
    fadeTo(0, 320, true);
  }

  audio.addEventListener('error', () => {
    console.error('Unable to load background music from assets/sounds/textures_demo.mp3.');
  });
  document.addEventListener('click', stopBeforePlayer, true);
  window.addEventListener('pagehide', () => {
    playbackAllowed = false;
    clearUnlockListeners();
    cancelAnimationFrame(fadeFrame);
    audio.pause();
  });
  window.addEventListener('pageshow', () => {
    playbackAllowed = true;
    start();
  });

  start();
})();
