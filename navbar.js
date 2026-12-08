/**
 * Shared Navigation Bar Component
 * Renders the site topbar and manages the responsive mobile menu.
 */
(function () {
    'use strict';

    const NAV_ITEMS = [
        { label: 'Home', href: 'index.html' },
        { label: 'About', href: 'about.html' },
        { label: 'Player', href: 'player.html' },
        { label: 'Contact', href: 'contact.html' }
    ];

    function getCurrentPage() {
        const path = window.location.pathname || '';
        const file = path.split('/').pop();
        return file || 'index.html';
    }

    function buildNavbarHTML(currentPage) {
        const itemsHTML = NAV_ITEMS.map((item) => {
            const isCurrent = item.href === currentPage;
            const ariaCurrent = isCurrent ? ' aria-current="page"' : '';
            return `<li><a href="${item.href}"${ariaCurrent}>${item.label}</a></li>`;
        }).join('\n                    ');

        return `
        <div class="topbar-left">
            <a class="brand" href="index.html">
                <h1 class="brand-title">MNSX</h1>
            </a>
        </div>
        <div class="topbar-right">
            <a class="menu-toggle" aria-label="Open navigation" aria-expanded="false" aria-controls="primaryNav">MENU</a>
            <nav>
                <ul id="primaryNav" class="nav-list">
                    ${itemsHTML}
                </ul>
            </nav>
        </div>`;
    }

    function initNavbar() {
        let header = document.querySelector('[data-navbar]') || document.querySelector('header.topbar');
        if (!header) {
            header = document.createElement('header');
            header.className = 'topbar';
            document.body.prepend(header);
        } else if (!header.classList.contains('topbar')) {
            header.classList.add('topbar');
        }

        header.innerHTML = buildNavbarHTML(getCurrentPage());

        const toggle = header.querySelector('.menu-toggle');
        const nav = header.querySelector('#primaryNav');
        if (!toggle || !nav) return;

        const currentPageSound = new Audio('assets/sounds/ui/soft_glass.mp3');
        currentPageSound.preload = 'auto';
        currentPageSound.volume = 0.5;
        const secretClickStorageKey = 'mnsx-secret-page-clicks';
        let secretAudio = null;

        function isUnmodifiedPrimaryClick(event) {
            return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
        }

        function countBrandClick() {
            try {
                const count = (Number(sessionStorage.getItem(secretClickStorageKey)) || 0) + 1;
                if (count >= 6) {
                    sessionStorage.removeItem(secretClickStorageKey);
                } else {
                    sessionStorage.setItem(secretClickStorageKey, String(count));
                }
                return count;
            } catch (error) {
                console.error('Unable to count MNSX brand clicks.', error);
                return 0;
            }
        }

        function openSecretPage() {
            window.dispatchEvent(new Event('mnsx-secret-page'));
            currentPageSound.pause();
            currentPageSound.currentTime = 0;
            document.querySelectorAll('audio, video').forEach((media) => media.pause());
            secretAudio = new Audio('assets/sounds/draft6.mp3');
            secretAudio.loop = true;
            secretAudio.preload = 'auto';
            // Keep this document alive so the sixth click can authorize audible playback.
            secretAudio.play().catch((error) => {
                console.error('Unable to play assets/sounds/draft6.mp3.', error);
            });
            window.addEventListener('pagehide', () => secretAudio.pause(), { once: true });

            const secretUrl = new URL('secret.html', window.location.href);
            window.history.pushState({ mnsxSecretPage: true }, '', secretUrl.href);
            const image = document.createElement('img');
            image.src = 'assets/img/spme.gif';
            image.alt = '';
            image.style.display = 'block';
            image.style.width = '100px';
            image.style.height = 'auto';
            const secretLink = document.createElement('a');
            secretLink.href = new URL('player.html?theme=skeuomorphic', window.location.href).href;
            secretLink.setAttribute('aria-label', 'Open player with the skeuomorphic theme');
            secretLink.style.display = 'block';
            secretLink.style.lineHeight = '0';
            secretLink.append(image);

            document.title = '';
            document.documentElement.classList.remove('is-loading', 'is-exiting');
            document.documentElement.style.backgroundColor = '#000';
            document.documentElement.style.minHeight = '100%';
            document.body.replaceChildren(secretLink);
            document.body.style.backgroundColor = '#000';
            document.body.style.display = 'grid';
            document.body.style.minHeight = '100vh';
            document.body.style.margin = '0';
            document.body.style.overflow = 'hidden';
            document.body.style.placeItems = 'center';

            window.addEventListener('popstate', () => window.location.reload(), { once: true });
        }

        function playCurrentPageSound(event) {
            if (!isUnmodifiedPrimaryClick(event)) return;
            event.preventDefault();
            currentPageSound.pause();
            currentPageSound.currentTime = 0;
            currentPageSound.play().catch(() => {
                console.error('Unable to play assets/sounds/ui/soft_glass.mp3.');
            });
        }

        const currentPageLink = nav.querySelector('a[aria-current="page"]');
        if (currentPageLink) {
            currentPageLink.href = window.location.href;
            currentPageLink.addEventListener('click', playCurrentPageSound);
        }

        const brandLink = header.querySelector('.brand');
        if (brandLink) {
            const isHomePage = getCurrentPage() === 'index.html';
            if (isHomePage) brandLink.href = window.location.href;
            brandLink.addEventListener('click', function (event) {
                if (!isUnmodifiedPrimaryClick(event)) return;
                if (countBrandClick() >= 6) {
                    event.preventDefault();
                    openSecretPage();
                    return;
                }
                if (isHomePage) playCurrentPageSound(event);
            });
        }

        function closeMenu() {
            nav.classList.remove('is-open');
            toggle.setAttribute('aria-expanded', 'false');
        }

        toggle.addEventListener('click', function () {
            const isOpen = nav.classList.toggle('is-open');
            toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        });

        document.addEventListener('click', function (evt) {
            if (!nav.classList.contains('is-open')) return;
            if (evt.target.closest('.topbar')) return;
            closeMenu();
        });

        document.addEventListener('keydown', function (evt) {
            if (evt.key === 'Escape' && nav.classList.contains('is-open')) {
                closeMenu();
            }
        });

        window.addEventListener('resize', function () {
            if (window.innerWidth > 1200) {
                closeMenu();
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initNavbar);
    } else {
        initNavbar();
    }
})();
