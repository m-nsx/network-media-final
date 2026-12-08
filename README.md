# MNSX Music Website

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=000000)
![GitHub Pages](https://img.shields.io/badge/GitHub_Pages-222222?style=for-the-badge&logo=githubpages&logoColor=white)
![Accessibility](https://img.shields.io/badge/Accessibility-High_Contrast-4CAF50?style=for-the-badge)
![Status](https://img.shields.io/badge/Status-Active-success?style=for-the-badge)

Personal portfolio website for **MNSX**, an experimental electronic and ambient music project. The site combines a minimal dark-and-neutral visual identity with immersive releases, artwork, audio demos, social links and responsive navigation.

Live at [music.mnsx.org](https://music.mnsx.org).

## Overview

The project is a dependency-free, static website. It uses semantic HTML, custom CSS, vanilla JavaScript and locally hosted media assets. It is suitable for deployment on GitHub Pages or any static web server.

Main areas include:

- An animated landing page that appears once per browser profile
- A responsive music and project homepage
- A biography and contact page
- Streaming and social-platform links
- Custom HTML5 audio players
- A persistent high-contrast mode
- Privacy and legal information
- A projects page currently marked as work in progress

## Pages

| Page | File | Purpose |
| --- | --- | --- |
| Landing | [`landing.html`](landing.html) | Animated introduction for new visits |
| Home | [`index.html`](index.html) | Releases, artwork, streaming links and selected demos |
| About | [`about.html`](about.html) | Artist presentation and contact link |
| Projects | [`projects.html`](projects.html) | Placeholder for upcoming projects |
| Contact | [`contact.html`](contact.html) | Social media links and email address |
| Privacy | [`privacy.html`](privacy.html) | Privacy and browser-storage information |
| Legal | [`legal.html`](legal.html) | Publisher and intellectual-property notice |

## Features

### Responsive interface

- CSS Grid and Flexbox layouts
- Dedicated tablet and mobile breakpoints
- Collapsible navigation below 1200 px
- Scroll-aware tile highlighting on touch devices

### Music discovery

- Featured singles and albums
- Links to Spotify, Bandcamp, SoundCloud, Deezer and YouTube Music
- Three custom audio demos
- Shared playback control so only one demo plays at a time
- Play, pause, seek and current-duration display
- Toggleable pre/post-FX stereo green/yellow/red audio level meter integrated into the turntable chassis
- Vinyl player uploads accept audio and MIDI files; MIDI is rendered to stereo WAV in the browser with the local Microsoft GM SoundFont
- Cozy listening mode fades rain ambience in and out in rain and storms, with randomized thunder strikes at most three times per minute

### Accessibility

- High-contrast palette with black, white and yellow values
- Persistent preference stored in `localStorage`
- System `prefers-contrast` detection
- Dynamic high-contrast toggle text and ARIA state
- Cross-tab preference synchronisation
- Reduced-motion support for interface notices
- Keyboard-friendly interactive elements and image alternatives

### Navigation and privacy

- 360 ms page-transition effect
- One-time landing-page redirect using `localStorage`
- Dismissible cookie-information notice, hidden on the landing page and acknowledged with a UI sound
- Persistent notice dismissal stored in `localStorage`
- No analytics or advertising trackers

## Technology

| Area | Implementation |
| --- | --- |
| Structure | HTML5 |
| Styling | CSS3, custom properties, media queries |
| Behaviour | Vanilla JavaScript |
| Audio | Native HTML5 `<audio>` |
| Fonts | Seven locally hosted custom font families |
| Hosting | GitHub Pages or a static HTTP server |
| Dependencies | Vanilla JavaScript; js-synthesizer and FluidSynth WebAssembly are loaded on demand for MIDI conversion |

MIDI conversion uses `assets/soundfonts/microsoft_gm_4.sf2`. The synthesis runtime is loaded from jsDelivr when the first MIDI file is imported; js-synthesizer is BSD-3-Clause and its FluidSynth runtime is LGPL-2.1.

The custom fonts are loaded from [`assets/fonts`](assets/fonts):

- Akira
- nNiely
- StretchPro
- Primetime
- Proelium
- SummerDreamSans
- Louis George Cafe

## Project structure

```text
.
├── index.html
├── landing.html
├── about.html
├── projects.html
├── contact.html
├── privacy.html
├── legal.html
├── styles.css
├── high-contrast.js
├── cookie-notice.js
├── CNAME
└── assets/
    ├── fonts/
    ├── img/
    │   └── archive/
    ├── soundfonts/
    └── sounds/
```

## Local preview

Clone the repository, open a terminal in the project directory and start any local static server.

### Using Python

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`.

### Using Node.js

```bash
npx serve .
```

The website can also be opened directly in a browser, but a local HTTP server is recommended for reliable redirects and browser storage behaviour.

## Deployment

This repository is compatible with GitHub Pages. Deploy the repository as a static site and configure the custom domain through GitHub Pages if needed.

Recommended deployment settings:

1. Serve files from the repository root
2. Configure the custom domain in GitHub Pages
3. Enable HTTPS
4. Keep relative asset paths intact

## Browser storage

The site intentionally stores no personal account data. Its browser-storage keys control interface preferences:

- `mnsx_high_contrast`: saves the high-contrast mode
- `mnsx_seen_landing`: records that the animated landing has been shown
- `mnsx_cookie_notice_dismissed_v2`: remembers notice dismissal across visits
- `mnsx_hc_sync`: broadcasts a timestamp for cross-tab high-contrast updates

Browser storage can be cleared through the browser settings at any time.

## Contact

- Email: [mnsxcontact@gmail.com](mailto:mnsxcontact@gmail.com)
- Website: [music.mnsx.org](https://music.mnsx.org)
- Link aggregator: [linktr.ee/mnsx_](https://linktr.ee/mnsx_)
