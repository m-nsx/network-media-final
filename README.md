<div align="center">

# MNSX Music Website

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=000000)
![GitHub Pages](https://img.shields.io/badge/GitHub_Pages-222222?style=for-the-badge&logo=githubpages&logoColor=white)
![Accessibility](https://img.shields.io/badge/Accessibility-High_Contrast-4CAF50?style=for-the-badge)
![Status](https://img.shields.io/badge/Status-Active-success?style=for-the-badge)

</div>

Static portfolio and listening experience for **MNSX**, an experimental electronic and ambient music project.

### Live website at [music.mnsx.org](https://music.mnsx.org)

## Pages

| Page | Purpose |
| --- | --- |
| [`landing.html`](landing.html) | Animated introduction shown on a first visit |
| [`index.html`](index.html) | Releases, artwork, streaming links and three audio demos |
| [`player.html`](player.html) | Interactive vinyl shelf, turntable and audio workstation |
| [`about.html`](about.html) | Artist biography |
| [`projects.html`](projects.html) | Work-in-progress projects page |
| [`contact.html`](contact.html) | Contact and social links |
| [`privacy.html`](privacy.html), [`legal.html`](legal.html) | Privacy policy and legal notice |

## Features

- Responsive navigation, page-transition and interface sounds.
- Player library populated from `assets/discs/list.json`; custom sleeves are generated when artwork is not provided.
- Import audio (`mp3`, `wav`, `ogg`, `flac`, `m4a`, `aac`, `opus`) and MIDI (`mid`, `midi`) files. Imported tracks are kept in the browser and can be removed from the shelf.
- MIDI files are rendered to WAV in the browser using `assets/soundfonts/microsoft_gm_4.sf2`.
- Turntable playback includes hover previews, playback controls, a stereo level meter with pre-/post-effects monitoring, and a modular Web Audio FX rack (EQ, compressor, delay, reverb, vinyl grain and phaser).
- The built-in DAW includes seven starter templates, stereo track/master metering, and per-track/master effects (compressor with makeup gain, reverb, limiter, stereo imager with width and stereoize controls), plus project saves and WAV export to the record shelf.
- Cozy Listening opens a 3D room with adjustable time, time progression, and clear, cloudy, rain, storm and snow weather. Rain ambience fades in/out; storms also play randomized thunder strikes.
- Optional skeuomorphic styling for the player, plus a persistent high-contrast mode and reduced-motion support.
- No analytics or advertising trackers.

## Technology and assets

The site uses HTML, CSS and vanilla JavaScript; there is no build step or package manifest. Audio playback and effects use the browser's HTML Audio and Web Audio APIs. Cozy Listening loads Three.js 0.160.0 from jsDelivr; the MIDI synthesis engine (js-synthesizer 1.13.0 and FluidSynth WebAssembly) is loaded from jsDelivr when MIDI is first imported. Network access may be required for these on-demand downloads. The SoundFont and site media are local.

Key files and assets:

```text
index.html, landing.html, player.html, about.html, projects.html, contact.html
privacy.html, legal.html, secret.html
styles.css
navbar.js, page-navigation-sound.js, high-contrast.js, cookie-notice.js
player-config.js, player.js, player-fx.js, player-cozy.js
player-daw.js, player-daw.css
assets/
  discs/       Built-in tracks and list.json
  fonts/       Locally hosted typefaces
  img/         Artwork
  soundfonts/  MIDI SoundFont
  sounds/      Music demos, UI and ambient audio
```

## Run locally

Serve the repository root over HTTP (recommended for browser storage and media loading):

```bash
python -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000). You can also use any static HTTP server.

## Browser data and deployment

The site uses no cookies. `localStorage` remembers interface preferences and whether introductory content has played or been dismissed. Imported player tracks are stored locally in IndexedDB (`mnsx_vinyl_user_discs`); they are not uploaded to a server. Clearing this site's browser data removes these preferences and imported tracks.

Deploy as a static site from the repository root (for example, with GitHub Pages), keep relative asset paths intact, and enable HTTPS. The custom domain is configured in `CNAME`.

## Contact

- Email: [mnsxcontact@gmail.com](mailto:mnsxcontact@gmail.com)
- Links: [linktr.ee/mnsx_](https://linktr.ee/mnsx_)
