(() => {
  'use strict';

  const sound = new Audio('assets/sounds/ui/focus.mp3');
  const pendingNavigationKey = 'mnsx-pending-page-focus-sound';
  sound.preload = 'auto';
  sound.volume = 0.5;
  sound.preservesPitch = false;
  sound.mozPreservesPitch = false;
  sound.webkitPreservesPitch = false;

  function playSound(playbackRate = 1) {
    sound.pause();
    sound.currentTime = 0;
    sound.playbackRate = playbackRate;
    sound.play().catch(() => {
      console.error('Unable to play assets/sounds/ui/focus.mp3.');
    });
  }

  window.playFocusSound = playSound;
  window.addEventListener('mnsx-secret-page', () => {
    sound.pause();
    sound.currentTime = 0;
  });

  document.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;

    const target = new URL(link.href, location.href);
    if (target.origin !== location.origin || target.href === location.href) return;
    if (target.pathname === location.pathname && target.search === location.search) return;

    try {
      sessionStorage.setItem(pendingNavigationKey, target.href);
      setTimeout(() => {
        if (sessionStorage.getItem(pendingNavigationKey) === target.href) {
          sessionStorage.removeItem(pendingNavigationKey);
        }
      }, 1500);
    } catch {
      playSound();
    }
  }, true);

  window.addEventListener('pageshow', (event) => {
    let pendingUrl = null;
    try {
      pendingUrl = sessionStorage.getItem(pendingNavigationKey);
      if (pendingUrl === location.href) sessionStorage.removeItem(pendingNavigationKey);
    } catch {
      if (!event.persisted) return;
    }
    if (pendingUrl === location.href || event.persisted) playSound();
  });
})();
