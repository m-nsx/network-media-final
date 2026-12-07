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

        const currentPageLink = nav.querySelector('a[aria-current="page"]');
        if (currentPageLink) {
            currentPageLink.href = window.location.href;
            currentPageLink.addEventListener('click', function (event) {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                currentPageSound.pause();
                currentPageSound.currentTime = 0;
                currentPageSound.play().catch(() => {
                    console.error('Unable to play assets/sounds/ui/soft_glass.mp3.');
                });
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
