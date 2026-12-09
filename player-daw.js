'use strict';
/* =========================================================
   MNSX COMPOSE STUDIO — Browser DAW (STAN)
   - Multi-track Arrangement Timeline + Pattern Clips
   - Piano Roll & 808 Drum Step Sequencer
   - Built-in Web Audio Synthesizers & Drum Machine
   - Mixer with per-track EQ, pan, insert effects and master FX
   - Project Save / Load (.mnsx-daw.json)
   - Offline WAV Rendering & Direct Export to Record Shelf
   ========================================================= */
(() => {
  const btnOpenDaw = document.getElementById('btnOpenDaw');
  const dawOverlay = document.getElementById('dawOverlay');
  if (!btnOpenDaw || !dawOverlay) return;

  const doneSound = new Audio('assets/sounds/ui/done.mp3');
  doneSound.preload = 'auto';
  const studioOpenSound = new Audio('assets/sounds/ui/deep.mp3');
  studioOpenSound.preload = 'auto';

  function playStudioOpenSound() {
    studioOpenSound.pause();
    studioOpenSound.currentTime = 0;
    studioOpenSound.play().catch(error => {
      console.error('Unable to play assets/sounds/ui/deep.mp3.', error);
    });
  }

  function playDoneSound() {
    doneSound.pause();
    doneSound.currentTime = 0;
    doneSound.play().catch(error => {
      console.error('Unable to play assets/sounds/ui/done.mp3.', error);
    });
  }

  const AUTOSAVE_KEY = 'mnsx_daw_autosave_v1';
  const TRACK_KINDS = ['drum', 'instrument', 'audio'];
  const TRACK_KIND_OPTIONS = [
    { value: 'drum', label: 'DRUM KIT' },
    { value: 'instrument', label: 'INSTRUMENT' },
    { value: 'audio', label: 'AUDIO' },
  ];
  const STEPS_PER_BAR = 16;
  const BAR_WIDTH = 96;
  const MIN_PITCH = 12;
  const MAX_PITCH = 108;

  const DRUM_VOICES = [
    { pitch: 36, name: 'KICK',  short: 'KCK', color: '#ff4040' },
    { pitch: 38, name: 'SNARE', short: 'SNR', color: '#ff8c42' },
    { pitch: 39, name: 'CLAP',  short: 'CLP', color: '#ffd166' },
    { pitch: 42, name: 'CHHAT', short: 'CHH', color: '#06d6a0' },
    { pitch: 46, name: 'OHHAT', short: 'OHH', color: '#118ab2' },
    { pitch: 45, name: 'TOM',   short: 'TOM', color: '#9b5de5' },
    { pitch: 37, name: 'RIM',   short: 'RIM', color: '#f15bb5' },
    { pitch: 49, name: 'CRASH', short: 'CRS', color: '#00bbf9' },
  ];

  const TRACK_COLORS = [
    '#ff4040', '#ff8c42', '#ffd166', '#06d6a0',
    '#00bbf9', '#4cc9f0', '#9b5de5', '#f15bb5',
    '#c1121f', '#f4a261', '#e9c46a', '#2a9d8f',
    '#1d4ed8', '#7b2cbf', '#ff6bd6', '#8ac926',
    '#b5838d', '#6d6875', '#00f5d4', '#e5e5e5'
  ];

  // 8 hue columns x (bright, light, dark, neutral) rows, Ableton-style.
  const TRACK_COLOR_GRID = [
    '#ff4040', '#ff8c42', '#ffd166', '#8ac926', '#06d6a0', '#00bbf9', '#9b5de5', '#f15bb5',
    '#ff9a9a', '#ffbd8a', '#ffe6a3', '#c5e88a', '#8fead1', '#8fdcfa', '#c9a9f2', '#f8a6d3',
    '#c1121f', '#d96a1f', '#c9a227', '#5a9a12', '#2a9d8f', '#1d4ed8', '#7b2cbf', '#c2417d',
    '#ffffff', '#e5e5e5', '#b5b3aa', '#8a8880', '#6d6875', '#5c5a55', '#4cc9f0', '#00f5d4'
  ];

  const EQ_BANDS = [
    { type: 'lowshelf', freq: 80, q: 0.7 },
    { type: 'peaking', freq: 250, q: 1 },
    { type: 'peaking', freq: 800, q: 1 },
    { type: 'peaking', freq: 2500, q: 1 },
    { type: 'peaking', freq: 6000, q: 1 },
    { type: 'highshelf', freq: 12000, q: 0.7 },
  ];
  const EQ_MIN_HZ = 20;
  const EQ_MAX_HZ = 20000;
  const eqFreqToPos = hz => Math.log(hz / EQ_MIN_HZ) / Math.log(EQ_MAX_HZ / EQ_MIN_HZ);
  const eqPosToFreq = pos => EQ_MIN_HZ * Math.pow(EQ_MAX_HZ / EQ_MIN_HZ, clamp(pos, 0, 1));

  const EQ_DEFINITION = {
    label: 'PARAMETRIC EQ',
    defaults: {},
    controls: [],
  };
  EQ_BANDS.forEach((band, i) => {
    const n = i + 1;
    EQ_DEFINITION.defaults[`f${n}`] = Number(eqFreqToPos(band.freq).toFixed(3));
    EQ_DEFINITION.defaults[`g${n}`] = 0;
    EQ_DEFINITION.defaults[`q${n}`] = band.q;
    EQ_DEFINITION.controls.push(
      { key: `f${n}`, label: `B${n} FREQ`, min: 0, max: 1, step: 0.002 },
      { key: `g${n}`, label: `B${n} GAIN`, min: -18, max: 18, step: 0.5 },
      { key: `q${n}`, label: `B${n} Q`, min: 0.2, max: 10, step: 0.1 },
    );
  });

  const EFFECT_DEFINITIONS = {
    parametricEq: EQ_DEFINITION,
    compressor: {
      label: 'COMPRESSOR',
      defaults: { threshold: -24, ratio: 4, attack: 0.01, release: 0.18, makeup: 0 },
      controls: [
        { key: 'threshold', label: 'THRESH', min: -60, max: 0, step: 1 },
        { key: 'ratio', label: 'RATIO', min: 1, max: 20, step: 0.5 },
        { key: 'attack', label: 'ATTACK', min: 0.001, max: 0.1, step: 0.001 },
        { key: 'release', label: 'RELEASE', min: 0.01, max: 1, step: 0.01 },
        { key: 'makeup', label: 'MAKEUP', min: 0, max: 24, step: 0.5 },
      ],
    },
    reverb: {
      label: 'REVERB',
      defaults: { mix: 0.3, decay: 1.9 },
      controls: [
        { key: 'mix', label: 'MIX', min: 0, max: 1, step: 0.02 },
        { key: 'decay', label: 'DECAY', min: 0.4, max: 4, step: 0.1 },
      ],
    },
    delay: {
      label: 'DELAY',
      defaults: { time: 0.3, feedback: 0.35, mix: 0.3 },
      controls: [
        { key: 'time', label: 'TIME', min: 0.02, max: 1, step: 0.01 },
        { key: 'feedback', label: 'FEEDBACK', min: 0, max: 0.75, step: 0.05 },
        { key: 'mix', label: 'MIX', min: 0, max: 1, step: 0.02 },
      ],
    },
    distortion: {
      label: 'DISTORTION',
      defaults: { drive: 6, mix: 0.5 },
      controls: [
        { key: 'drive', label: 'DRIVE', min: 0, max: 24, step: 0.5 },
        { key: 'mix', label: 'MIX', min: 0, max: 1, step: 0.02 },
      ],
    },
    saturation: {
      label: 'SATURATION',
      defaults: { drive: 6, mix: 0.5 },
      controls: [
        { key: 'drive', label: 'DRIVE', min: 0, max: 24, step: 0.5 },
        { key: 'mix', label: 'MIX', min: 0, max: 1, step: 0.02 },
      ],
    },
    phaserFlanger: {
      label: 'PHASER / FLANGER',
      defaults: { rate: 0.4, depth: 0.6, feedback: 0.25, mix: 0.36 },
      controls: [
        { key: 'rate', label: 'RATE', min: 0.1, max: 5, step: 0.1 },
        { key: 'depth', label: 'DEPTH', min: 0, max: 1, step: 0.02 },
        { key: 'feedback', label: 'FEEDBACK', min: 0, max: 0.75, step: 0.05 },
        { key: 'mix', label: 'MIX', min: 0, max: 1, step: 0.02 },
      ],
    },
    stereoWidener: {
      label: 'STEREO IMAGER',
      defaults: { width: 1, stereoize: false },
      controls: [
        { key: 'width', label: 'WIDTH', min: 0, max: 2, step: 0.05 },
      ],
      switches: [
        { key: 'stereoize', label: 'STEREOIZE' },
      ],
    },
    limiter: {
      label: 'LIMITER',
      defaults: { threshold: -1, release: 0.05 },
      controls: [
        { key: 'threshold', label: 'CEILING', min: -12, max: 0, step: 0.5 },
        { key: 'release', label: 'RELEASE', min: 0.01, max: 0.25, step: 0.005 },
      ],
    },
  };

  const EFFECT_OPTIONS = Object.entries(EFFECT_DEFINITIONS).map(([value, definition]) => ({
    value,
    label: definition.label,
  }));

  const TEMPLATE_OPTIONS = [
    { value: 'synthwave', label: 'Synthwave Night' },
    { value: 'lofi', label: 'Lo-Fi Vinyl' },
    { value: 'deep_house', label: 'Deep House' },
    { value: 'ambient', label: 'Ambient Drift' },
    { value: 'trap', label: 'Trap 808' },
    { value: 'dnb', label: 'Drum & Bass' },
    { value: 'chiptune', label: '8-Bit Arcade' },
  ];

  const CHORD_GENERATION_STYLES = [
    { value: 'standard', label: 'POP CHORDS', kind: 'chords' },
    { value: 'jazz', label: 'JAZZ CHORDS', kind: 'chords' },
    { value: 'minor', label: 'MINOR CHORDS', kind: 'chords' },
    { value: 'dorian', label: 'DORIAN CHORDS', kind: 'chords' },
    { value: 'mixolydian', label: 'MIXOLYDIAN CHORDS', kind: 'chords' },
    { value: 'lydian', label: 'LYDIAN CHORDS', kind: 'chords' },
    { value: 'phrygian', label: 'PHRYGIAN CHORDS', kind: 'chords' },
    { value: 'neosoul', label: 'NEO-SOUL CHORDS', kind: 'chords' },
    { value: 'cinematic', label: 'CINEMATIC CHORDS', kind: 'chords' },
    { value: 'sus', label: 'SUSPENDED CHORDS', kind: 'chords' },
    { value: 'electro', label: 'ELECTRO CHORDS', kind: 'chords' },
    { value: 'arpeggio', label: 'ARPEGGIATED CHORDS', kind: 'chords' },
    { value: 'hook', label: 'HOOK MELODY', kind: 'melody' },
    { value: 'sparse', label: 'SPARSE MELODY', kind: 'melody' },
    { value: 'flowing', label: 'FLOWING MELODY', kind: 'melody' },
    { value: 'arpeggio', label: 'ARPEGGIO MELODY', kind: 'melody' },
    { value: 'syncopated', label: 'SYNCOPATED MELODY', kind: 'melody' },
    { value: 'pentatonic', label: 'PENTATONIC MELODY', kind: 'melody' },
    { value: 'riff', label: 'RIFF', kind: 'melody' },
    { value: 'root', label: 'ROOT BASS', kind: 'bass' },
    { value: 'syncop', label: 'SYNCOPATED BASS', kind: 'bass' },
    { value: 'octave', label: 'OCTAVE BASS', kind: 'bass' },
    { value: 'offbeat', label: 'OFFBEAT BASS', kind: 'bass' },
    { value: 'rolling', label: 'ROLLING BASS', kind: 'bass' },
    { value: 'walking', label: 'WALKING BASS', kind: 'bass' },
    { value: 'sub808', label: '808 SUB BASS', kind: 'bass' },
  ].map(option => ({ ...option, id: `${option.kind}:${option.value}` }));
  const DRUM_GENERATION_STYLES = [
    { value: 'house', label: 'HOUSE' },
    { value: 'techno', label: 'TECHNO' },
    { value: 'synthwave', label: 'SYNTHWAVE' },
    { value: 'lofi', label: 'LO-FI' },
    { value: 'boombap', label: 'BOOM BAP' },
    { value: 'trap', label: 'TRAP' },
    { value: 'dnb', label: 'DRUM & BASS' },
    { value: 'garage', label: 'UK GARAGE' },
    { value: 'breakbeat', label: 'BREAKBEAT' },
    { value: 'reggaeton', label: 'REGGAETON' },
    { value: 'halftime', label: 'HALF-TIME' },
    { value: 'funk', label: 'FUNK' },
    { value: 'afrobeat', label: 'AFROBEAT' },
  ].map(option => ({ ...option, kind: 'drums', id: `drums:${option.value}` }));

  const ICONS = {
    loop: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 6a4 4 0 0 1 4-4h6M10.5.5 13 2l-2.5 1.5M14 10a4 4 0 0 1-4 4H4M5.5 12.5 3 14l2.5 1.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    metro: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4.5 14h7L9.5 2h-3L4.5 14ZM8 10l3.5-5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    octDown: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 3v9M4.5 8.5 8 12l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    octUp: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 13V4M4.5 7.5 8 4l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    duplicate: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="5" y="5" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M11 5V2H2v9h3" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
    clear: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    importSave: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 9v5h12V9M8 2v8m-3-3 3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    exportSave: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 9v5h12V9M8 10V2m-3 3 3-3 3 3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    generate: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="5" cy="5" r="1" fill="currentColor"/><circle cx="11" cy="5" r="1" fill="currentColor"/><circle cx="8" cy="8" r="1" fill="currentColor"/><circle cx="5" cy="11" r="1" fill="currentColor"/><circle cx="11" cy="11" r="1" fill="currentColor"/></svg>',
    chevron: '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="m2 4 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  const WAVEFORM_SHAPES = {
    sine: 'M2 12 C4 12 4 4 8 4 S12 12 14 12',
    square: 'M2 12 H5 V4 H9 V12 H13 V4 H14',
    triangle: 'M2 12 L6 4 L10 12 L14 4',
    sawtooth: 'M2 12 L6 4 L6 12 L10 4 L10 12 L14 4',
  };

  const SYNTH_PRESETS = {
    drums_808: {
      name: '808 Drum Kit',
      isDrum: true,
      params: {
        waveform: 'sine', detune: 0, cutoff: 8000, resonance: 1.0,
        attack: 0.002, decay: 0.25, sustain: 0.0, release: 0.1,
        drive: 0.15, fmAmount: 0, fmRatio: 1
      }
    },
    poly_saw: {
      name: 'Analog Poly Saw',
      isDrum: false,
      params: {
        waveform: 'sawtooth', detune: 14, cutoff: 3400, resonance: 2.8,
        attack: 0.015, decay: 0.35, sustain: 0.55, release: 0.28,
        drive: 0.12, fmAmount: 0, fmRatio: 2
      }
    },
    fm_epiano: {
      name: 'FM Electric Piano',
      isDrum: false,
      params: {
        waveform: 'sine', detune: 3, cutoff: 5200, resonance: 1.0,
        attack: 0.008, decay: 0.65, sustain: 0.35, release: 0.45,
        drive: 0.05, fmAmount: 180, fmRatio: 2
      }
    },
    acid_303: {
      name: 'Acid 303 Bass',
      isDrum: false,
      params: {
        waveform: 'sawtooth', detune: 0, cutoff: 950, resonance: 9.5,
        attack: 0.005, decay: 0.24, sustain: 0.25, release: 0.1,
        drive: 0.45, fmAmount: 0, fmRatio: 1
      }
    },
    sub_bass: {
      name: 'Deep Sub Bass',
      isDrum: false,
      params: {
        waveform: 'triangle', detune: 4, cutoff: 620, resonance: 1.4,
        attack: 0.01, decay: 0.2, sustain: 0.85, release: 0.18,
        drive: 0.2, fmAmount: 0, fmRatio: 1
      }
    },
    warm_pad: {
      name: 'Lush Warm Pad',
      isDrum: false,
      params: {
        waveform: 'sawtooth', detune: 24, cutoff: 1800, resonance: 1.8,
        attack: 0.35, decay: 0.8, sustain: 0.78, release: 0.95,
        drive: 0.05, fmAmount: 0, fmRatio: 1
      }
    },
    pluck_arp: {
      name: 'Crystal Pluck',
      isDrum: false,
      params: {
        waveform: 'triangle', detune: 10, cutoff: 4200, resonance: 3.2,
        attack: 0.004, decay: 0.22, sustain: 0.12, release: 0.18,
        drive: 0.08, fmAmount: 65, fmRatio: 3
      }
    },
    chiptune: {
      name: '8-Bit Chiptune',
      isDrum: false,
      params: {
        waveform: 'square', detune: 0, cutoff: 7500, resonance: 1.2,
        attack: 0.003, decay: 0.15, sustain: 0.6, release: 0.08,
        drive: 0.1, fmAmount: 0, fmRatio: 1
      }
    },
    fm_bell: {
      name: 'FM Glass Bell',
      isDrum: false,
      params: {
        waveform: 'sine', detune: 2, cutoff: 9000, resonance: 1.0,
        attack: 0.004, decay: 1.1, sustain: 0.1, release: 0.9,
        drive: 0, fmAmount: 360, fmRatio: 3.5
      }
    }
  };

  /* ---------------------------------------------------------
     Helpers & Music Theory
     --------------------------------------------------------- */
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }
  function midiToName(midi) {
    const oct = Math.floor(midi / 12) - 1;
    return NOTE_NAMES[((midi % 12) + 12) % 12] + oct;
  }
  function isBlackKey(midi) {
    return [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
  }
  function uid(prefix = 'id') {
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }
  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }
  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function showToast(msg, duration = 2800, loading = false) {
    if (window.MNSX_SHELF && typeof window.MNSX_SHELF.toast === 'function') {
      window.MNSX_SHELF.toast(msg, duration, loading);
    }
  }

  /* ---------------------------------------------------------
     Floating Menus / Popovers (Custom Select & Color Picker)
     --------------------------------------------------------- */
  let activePopover = null;

  function closeActivePopover() {
    if (activePopover) {
      if (activePopover._ownerBtn?.hasAttribute('aria-expanded')) {
        activePopover._ownerBtn.setAttribute('aria-expanded', 'false');
      }
      activePopover.remove();
      activePopover = null;
    }
  }

  document.addEventListener('mousedown', (e) => {
    if (!activePopover) return;
    if (e.target.closest('.daw-floating-menu') || e.target.closest('.daw-cselect-btn') || e.target.closest('.daw-trk-swatch')) {
      return;
    }
    closeActivePopover();
  });

  function positionFloatingMenu(menu, anchorEl) {
    const rect = anchorEl.getBoundingClientRect();
    menu.style.visibility = 'hidden';
    dawOverlay.appendChild(menu);
    const mRect = menu.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= mRect.height + 8 || spaceBelow >= rect.top
      ? Math.min(window.innerHeight - mRect.height - 6, rect.bottom + 4)
      : Math.max(6, rect.top - mRect.height - 4);
    const left = clamp(rect.left, 6, window.innerWidth - mRect.width - 6);
    menu.style.top = top + 'px';
    menu.style.left = left + 'px';
    menu.style.minWidth = Math.max(rect.width, 110) + 'px';
    menu.style.visibility = 'visible';
  }

  function createCustomSelect({ options, value, placeholder, onChange, ariaLabel, compact = false, title = '' }) {
    const wrap = document.createElement('div');
    wrap.className = 'daw-cselect' + (compact ? ' is-compact' : '');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'daw-cselect-btn';
    if (ariaLabel) btn.setAttribute('aria-label', ariaLabel);
    if (title) btn.title = title;

    const selectedOpt = options.find(o => String(o.value) === String(value));
    const labelSpan = document.createElement('span');
    labelSpan.className = 'daw-cselect-label';
    labelSpan.textContent = selectedOpt ? selectedOpt.label : (placeholder || options[0]?.label || '');

    const chev = document.createElement('span');
    chev.className = 'daw-cselect-chev';
    chev.innerHTML = ICONS.chevron;

    btn.appendChild(labelSpan);
    btn.appendChild(chev);
    wrap.appendChild(btn);

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const alreadyOpen = activePopover && activePopover._ownerBtn === btn;
      closeActivePopover();
      if (alreadyOpen) return;

      const menu = document.createElement('div');
      menu.className = 'daw-floating-menu daw-cselect-menu';
      menu._ownerBtn = btn;

      options.forEach(opt => {
        const item = document.createElement('button');
        item.type = 'button';
        const isSel = selectedOpt && String(opt.value) === String(selectedOpt.value);
        item.className = 'daw-cselect-opt' + (isSel ? ' is-selected' : '');
        item.textContent = opt.label;
        item.addEventListener('click', () => {
          closeActivePopover();
          if (!placeholder) labelSpan.textContent = opt.label;
          onChange(opt.value);
        });
        menu.appendChild(item);
      });

      activePopover = menu;
      positionFloatingMenu(menu, btn);
    });

    wrap.setValue = (newVal) => {
      const match = options.find(o => String(o.value) === String(newVal));
      if (match) labelSpan.textContent = match.label;
    };

    return wrap;
  }

  function openColorPopover(anchorEl, currentColor, onSelect) {
    const alreadyOpen = activePopover && activePopover._ownerBtn === anchorEl;
    closeActivePopover();
    if (alreadyOpen) return;

    const menu = document.createElement('div');
    menu.className = 'daw-floating-menu daw-color-menu';
    menu._ownerBtn = anchorEl;

    TRACK_COLOR_GRID.forEach(col => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'daw-color-opt' + (col.toLowerCase() === currentColor.toLowerCase() ? ' is-selected' : '');
      sw.style.background = col;
      sw.title = col;
      sw.setAttribute('aria-label', `Color ${col}`);
      sw.addEventListener('click', () => {
        closeActivePopover();
        onSelect(col);
      });
      menu.appendChild(sw);
    });

    activePopover = menu;
    positionFloatingMenu(menu, anchorEl);
  }

  /* ---------------------------------------------------------
     Templates / Starter Projects
     --------------------------------------------------------- */
  function createTrack(presetId, name, color, overrides = {}) {
    const preset = SYNTH_PRESETS[presetId] || SYNTH_PRESETS.poly_saw;
    const kind = TRACK_KINDS.includes(overrides.kind) ? overrides.kind : (preset.isDrum ? 'drum' : 'instrument');
    return Object.assign({
      id: uid('trk'),
      name: name || preset.name.toUpperCase(),
      color: color || TRACK_COLORS[0],
      presetId,
      kind,
      kitId: null,
      sampleId: null,
      isDrum: kind === 'drum',
      volume: 0.82,
      pan: 0,
      mute: false,
      solo: false,
      reverbSend: kind === 'drum' ? 0.12 : 0.25,
      delaySend: kind === 'drum' ? 0.04 : 0.18,
      eqLow: 0,
      eqHigh: 0,
      fxChain: [],
      synthParams: clone(preset.params),
      clips: []
    }, overrides, { kind, isDrum: kind === 'drum' });
  }

  function createEffect(type) {
    if (!Object.prototype.hasOwnProperty.call(EFFECT_DEFINITIONS, type)) return null;
    const definition = EFFECT_DEFINITIONS[type];
    if (!definition) return null;
    return { id: uid('fx'), type, ...definition.defaults };
  }

  function normalizeEffectChain(chain) {
    if (!Array.isArray(chain)) return [];
    const usedIds = new Set();
    return chain.reduce((normalized, effect) => {
      if (!effect || !Object.prototype.hasOwnProperty.call(EFFECT_DEFINITIONS, effect.type)) return normalized;
      const definition = EFFECT_DEFINITIONS[effect.type];
      let id = String(effect.id || uid('fx'));
      if (usedIds.has(id)) id = uid('fx');
      usedIds.add(id);
      const safeEffect = { id, type: effect.type };
      definition.controls.forEach(control => {
        const fallback = definition.defaults[control.key];
        const value = Number(effect[control.key]);
        safeEffect[control.key] = clamp(Number.isFinite(value) ? value : fallback, control.min, control.max);
      });
      (definition.switches || []).forEach(toggle => {
        safeEffect[toggle.key] = effect[toggle.key] === true;
      });
      normalized.push(safeEffect);
      return normalized;
    }, []);
  }

  function makeBeatPattern(type) {
    const notes = [];
    if (type === 'house' || type === 'synthwave') {
      for (let s = 0; s < 16; s++) {
        if (s % 4 === 0) notes.push({ pitch: 36, step: s, length: 1, vel: 0.96 });
        if (s === 4 || s === 12) notes.push({ pitch: 38, step: s, length: 1, vel: 0.9 });
        if (s === 4 || s === 12) notes.push({ pitch: 39, step: s, length: 1, vel: 0.65 });
        if (s % 4 === 2) notes.push({ pitch: 46, step: s, length: 1, vel: 0.72 });
        else if (s % 2 === 0) notes.push({ pitch: 42, step: s, length: 1, vel: 0.55 });
      }
    } else if (type === 'lofi') {
      [0, 7, 10].forEach(s => notes.push({ pitch: 36, step: s, length: 1, vel: 0.92 }));
      [4, 12].forEach(s => notes.push({ pitch: 38, step: s, length: 1, vel: 0.82 }));
      for (let s = 0; s < 16; s += 2) {
        notes.push({ pitch: 42, step: s, length: 1, vel: s % 4 === 0 ? 0.6 : 0.42 });
      }
      notes.push({ pitch: 37, step: 14, length: 1, vel: 0.55 });
    } else if (type === 'trap') {
      [0, 6, 10].forEach(s => notes.push({ pitch: 36, step: s, length: 1, vel: 0.98 }));
      [8].forEach(s => notes.push({ pitch: 38, step: s, length: 1, vel: 0.92 }));
      [8].forEach(s => notes.push({ pitch: 39, step: s, length: 1, vel: 0.85 }));
      for (let s = 0; s < 16; s++) {
        if (s % 2 === 0 || s === 11 || s === 13 || s === 15) {
          notes.push({ pitch: 42, step: s, length: 1, vel: s % 4 === 0 ? 0.75 : 0.48 });
        }
      }
    } else if (type === 'dnb') {
      [0, 10].forEach(s => notes.push({ pitch: 36, step: s, length: 1, vel: 0.94 }));
      [4, 12].forEach(s => notes.push({ pitch: 38, step: s, length: 1, vel: 0.9 }));
      for (let s = 0; s < 16; s += 2) {
        notes.push({ pitch: s % 4 === 2 ? 46 : 42, step: s, length: 1, vel: s % 4 === 2 ? 0.68 : 0.48 });
      }
      [7, 15].forEach(s => notes.push({ pitch: 37, step: s, length: 1, vel: 0.35 }));
    }
    return notes;
  }

  /* ---------------------------------------------------------
     Procedural generators (harmony, bass, melody, drums)
     --------------------------------------------------------- */
  const pickOf = items => items[Math.floor(Math.random() * items.length)];
  const chance = probability => Math.random() < probability;
  const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
  const humanVel = (value, spread = 0.1) => clamp(Math.round((value + (Math.random() - 0.5) * spread) * 100) / 100, 0.05, 1);

  const MODES = {
    major: [0, 2, 4, 5, 7, 9, 11],
    minor: [0, 2, 3, 5, 7, 8, 10],
    dorian: [0, 2, 3, 5, 7, 9, 10],
    mixolydian: [0, 2, 4, 5, 7, 9, 10],
    lydian: [0, 2, 4, 6, 7, 9, 11],
    phrygian: [0, 1, 3, 5, 7, 8, 10],
  };

  const PROGRESSIONS = {
    major: [[0, 4, 5, 3], [0, 5, 3, 4], [0, 3, 4, 0], [1, 4, 0, 5], [0, 2, 3, 4], [0, 5, 1, 4], [3, 4, 2, 5], [0, 2, 5, 4], [5, 3, 0, 4], [0, 4, 3, 4], [3, 0, 4, 5]],
    minor: [[0, 5, 2, 6], [0, 6, 3, 5], [0, 3, 6, 5], [0, 3, 4, 0], [0, 2, 6, 3], [5, 6, 0, 0], [0, 5, 6, 4], [0, 6, 5, 6], [0, 3, 0, 4], [3, 6, 0, 0]],
    dorian: [[0, 3, 0, 3], [0, 1, 0, 3], [0, 3, 6, 3], [0, 6, 3, 0], [1, 3, 0, 0]],
    mixolydian: [[0, 6, 3, 0], [0, 6, 0, 3], [0, 1, 6, 0], [0, 4, 3, 0]],
    lydian: [[0, 1, 0, 1], [0, 1, 4, 0], [0, 4, 1, 0], [0, 1, 2, 1]],
    phrygian: [[0, 1, 0, 6], [0, 1, 2, 1], [0, 6, 1, 0], [0, 1, 0, 1]],
  };

  const NEXT_DEGREES = { 0: [3, 4, 5, 1, 2, 6], 1: [4, 6, 3], 2: [5, 3, 1], 3: [4, 0, 1, 6], 4: [0, 5, 2], 5: [1, 3, 4, 2], 6: [0, 2, 4] };

  const SEVENTHS = [[0, 2, 4, 6], [0, 2, 4, 6, 8], [0, 2, 4, 6, 8, 12], [0, 2, 4, 6, 10]];
  const CHORD_STYLE_CONFIG = {
    standard: { modes: ['major'], exts: [[0, 2, 4], [0, 2, 4], [0, 2, 4, 8], [0, 1, 4], [0, 2, 4, 6]], rhythms: ['whole', 'half', 'stabs', 'charleston', 'offbeat'], borrow: 0.15, secondary: 0.08, tritone: 0, hr: 0.1 },
    jazz: { modes: ['major', 'major', 'dorian'], exts: SEVENTHS, rhythms: ['comping', 'charleston', 'half', 'whole'], borrow: 0.1, secondary: 0.35, tritone: 0.35, hr: 0.45 },
    minor: { modes: ['minor'], exts: [[0, 2, 4], [0, 2, 4, 6], [0, 2, 4, 8]], rhythms: ['whole', 'half', 'stabs', 'push'], borrow: 0.2, secondary: 0.15, tritone: 0.05, hr: 0.1 },
    dorian: { modes: ['dorian'], exts: [[0, 2, 4], [0, 2, 4, 6], [0, 2, 4, 8], [0, 1, 4]], rhythms: ['comping', 'half', 'stabs', 'whole'], borrow: 0.08, secondary: 0.08, tritone: 0, hr: 0.15 },
    mixolydian: { modes: ['mixolydian'], exts: [[0, 2, 4], [0, 2, 4, 6], [0, 3, 4], [0, 2, 4, 8]], rhythms: ['offbeat', 'stabs', 'charleston', 'half'], borrow: 0.1, secondary: 0.08, tritone: 0, hr: 0.1 },
    lydian: { modes: ['lydian'], exts: [[0, 2, 4, 6], [0, 2, 4, 8], [0, 2, 4], [0, 1, 4]], rhythms: ['whole', 'half', 'push'], borrow: 0.05, secondary: 0, tritone: 0, hr: 0 },
    phrygian: { modes: ['phrygian'], exts: [[0, 2, 4], [0, 1, 4], [0, 2, 4, 6]], rhythms: ['whole', 'push', 'stabs'], borrow: 0.1, secondary: 0.05, tritone: 0, hr: 0.05 },
    neosoul: { modes: ['minor', 'dorian', 'major'], exts: [[0, 2, 4, 6, 8], [0, 2, 4, 6, 10], [0, 2, 4, 6, 8, 10]], rhythms: ['comping', 'charleston', 'offbeat'], borrow: 0.15, secondary: 0.25, tritone: 0.15, hr: 0.3 },
    cinematic: { modes: ['minor', 'phrygian', 'lydian'], exts: [[0, 1, 4], [0, 3, 4], [0, 2, 4, 8], [0, 4, 7], [0, 2, 4, 7]], rhythms: ['whole', 'half'], borrow: 0.25, secondary: 0.05, tritone: 0, hr: 0 },
    arpeggio: { modes: ['major', 'minor', 'dorian'], exts: [[0, 2, 4], [0, 2, 4, 6], [0, 2, 4, 8]], rhythms: ['arp', 'arpPing'], borrow: 0.1, secondary: 0.1, tritone: 0, hr: 0 },
    sus: { modes: ['major', 'mixolydian', 'lydian'], exts: [[0, 1, 4], [0, 3, 4], [0, 1, 4, 6], [0, 3, 4, 6]], rhythms: ['half', 'stabs', 'whole'], borrow: 0.1, secondary: 0, tritone: 0, hr: 0.1 },
    electro: { modes: ['minor', 'dorian'], exts: [[0, 2, 4], [0, 2, 4], [0, 2, 4, 6]], rhythms: ['offbeat', 'stabs', 'whole'], borrow: 0.1, secondary: 0.05, tritone: 0, hr: 0 },
  };

  const CHORD_RHYTHMS = {
    whole: [[0, 16]],
    half: [[0, 8], [8, 8]],
    stabs: [[0, 3], [3, 3], [6, 2], [10, 3], [13, 3]],
    charleston: [[0, 3], [3, 13]],
    offbeat: [[2, 2], [6, 2], [10, 2], [14, 2]],
    push: [[0, 10], [10, 6]],
    comping: [[0, 2], [3, 3], [7, 2], [10, 2], [14, 2]],
  };

  function makeDiatonicChord(mode, degree, ext) {
    const root = mode[degree % 7];
    return { root, ints: ext.map(k => mode[(degree + k) % 7] + 12 * Math.floor((degree + k) / 7) - root) };
  }

  function voiceChord(chord, key) {
    const base = 48 + ((key + chord.root) % 12);
    const tones = chord.ints.map(interval => base + interval);
    const inversions = chance(0.5) ? randInt(0, Math.min(2, tones.length - 1)) : 0;
    for (let i = 0; i < inversions; i++) tones[i] += 12;
    tones.sort((a, b) => a - b);
    if (tones.length > 3 && chance(0.4)) tones[0] -= 12;
    chord.tones = tones;
    return chord;
  }

  function makeProgression(styleValue, bars, forcedKey) {
    const cfg = CHORD_STYLE_CONFIG[styleValue] || CHORD_STYLE_CONFIG.standard;
    const modeName = pickOf(cfg.modes);
    const mode = MODES[modeName];
    const key = forcedKey === undefined ? randInt(0, 11) : forcedKey;
    const hr = chance(cfg.hr) ? 2 : 1;
    let degrees = chance(0.65) ? pickOf(PROGRESSIONS[modeName]).slice() : null;
    if (!degrees) {
      degrees = [0];
      while (degrees.length < 4) degrees.push(pickOf(NEXT_DEGREES[degrees[degrees.length - 1]]));
    }
    if (hr === 2) degrees = degrees.flatMap(degree => [degree, chance(0.7) ? pickOf(NEXT_DEGREES[degree]) : degree]);

    const chords = degrees.map(degree => makeDiatonicChord(mode, degree, pickOf(cfg.exts)));
    const majorish = mode[2] === 4;
    const borrowed = majorish
      ? [{ root: 5, ints: [0, 3, 7] }, { root: 10, ints: [0, 4, 7] }, { root: 8, ints: [0, 4, 7] }, { root: 8, ints: [0, 4, 7, 11] }, { root: 5, ints: [0, 3, 7, 10] }]
      : [{ root: 7, ints: [0, 4, 7, 10] }, { root: 7, ints: [0, 4, 7] }, { root: 5, ints: [0, 4, 7] }, { root: 10, ints: [0, 4, 7, 11] }];
    const last = chords.length - 1;
    for (let i = 0; i <= last; i++) {
      const next = chords[(i + 1) % chords.length];
      if (i === last && chance(cfg.tritone)) {
        chords[i] = { root: (chords[0].root + 1) % 12, ints: pickOf([[0, 4, 7, 10], [0, 4, 7, 10, 14]]) };
      } else if (i > 0 && chance(cfg.secondary)) {
        chords[i] = { root: (next.root + 7) % 12, ints: pickOf([[0, 4, 7, 10], [0, 4, 7, 10, 14], [0, 4, 7, 10, 15]]) };
      } else if (i > 0 && chance(cfg.borrow)) {
        chords[i] = { ...pickOf(borrowed) };
      }
      voiceChord(chords[i], key);
    }

    const slotsPerLoop = chords.length;
    const dominant = voiceChord({ root: (chords[0].root + 7) % 12, ints: [0, 4, 7, 10] }, key);
    const useDominantTurnaround = chance(0.7);
    const length = STEPS_PER_BAR / hr;
    const prog = [];
    for (let i = 0; i < bars * hr; i++) {
      let chord = chords[i % slotsPerLoop];
      if (useDominantTurnaround && Math.floor(i / slotsPerLoop) % 2 === 1 && i % slotsPerLoop === slotsPerLoop - 1) chord = dominant;
      prog.push({ chord, start: i * length, length });
    }
    return { key, modeName, mode, prog, cfg, bars };
  }

  function renderChords(progression, rhythmOverride) {
    const notes = [];
    const rhythmName = rhythmOverride || pickOf(progression.cfg.rhythms);
    progression.prog.forEach(slot => {
      const tones = slot.chord.tones;
      const bar = Math.floor(slot.start / STEPS_PER_BAR);
      let rhythm = slot.length < STEPS_PER_BAR ? 'whole' : rhythmName;
      if (!rhythm.startsWith('arp') && slot.length >= STEPS_PER_BAR && bar % 4 === 3 && chance(0.4)) rhythm = 'push';
      if (rhythm.startsWith('arp')) {
        const count = slot.length / 2;
        let position = 0;
        let direction = 1;
        for (let i = 0; i < count; i++) {
          notes.push({ pitch: tones[position] + (rhythm === 'arp' && Math.floor(i / tones.length) % 2 === 1 ? 12 : 0), step: slot.start + i * 2, length: 2, vel: humanVel(i % 4 === 0 ? 0.74 : 0.56) });
          if (rhythm === 'arpPing') {
            if (position + direction >= tones.length || position + direction < 0) direction = -direction;
            position += direction;
          } else {
            position = (position + 1) % tones.length;
          }
        }
        return;
      }
      const hits = rhythm === 'whole' || slot.length < STEPS_PER_BAR ? [[0, slot.length]] : CHORD_RHYTHMS[rhythm];
      hits.forEach(([offset, length], hitIndex) => {
        tones.forEach((pitch, toneIndex) => {
          notes.push({ pitch, step: slot.start + offset, length, vel: humanVel((hitIndex === 0 ? 0.68 : 0.56) - toneIndex * 0.03) });
        });
      });
    });
    return notes;
  }

  function makeRandomChordProgression(style, bars) {
    return renderChords(makeProgression(style, bars));
  }

  const BASS_PATTERNS = {
    root: [[0, 6, 0], [8, 4, 0], [12, 2, 'fifth']],
    long: [[0, 14, 0]],
    syncop: [[0, 3, 0], [3, 3, 0], [6, 2, 'fifth'], [10, 3, 0], [14, 2, 'oct']],
    octave: [[0, 2, 0], [2, 2, 12], [4, 2, 0], [6, 2, 12], [8, 2, 0], [10, 2, 12], [12, 2, 0], [14, 2, 12]],
    offbeat: [[2, 2, 0], [6, 2, 0], [10, 2, 0], [14, 2, 0]],
    rolling: Array.from({ length: 16 }, (_, s) => [s, 1, s % 4 === 2 ? 12 : (s % 8 === 5 ? 7 : 0)]),
    walking: [[0, 4, 0], [4, 4, 'third'], [8, 4, 'fifth'], [12, 4, 'approach']],
    sub808: [[0, 5, 0], [6, 3, 0], [10, 4, 'fifth'], [14, 2, 0]],
    quarter: [[0, 3, 0], [4, 3, 0], [8, 3, 0], [12, 3, 0]],
  };

  function renderBass(progression, patternName) {
    const pattern = BASS_PATTERNS[patternName] || BASS_PATTERNS.root;
    const notes = [];
    const rootOf = chord => 36 + ((progression.key + chord.root) % 12);
    progression.prog.forEach((slot, index) => {
      const root = rootOf(slot.chord);
      const nextRoot = rootOf(progression.prog[(index + 1) % progression.prog.length].chord);
      const hits = pattern.filter(([offset]) => offset < slot.length);
      hits.forEach(([offset, length, code], hitIndex) => {
        let interval = code;
        if (code === 'fifth') interval = 7;
        else if (code === 'third') interval = slot.chord.ints[1] || 4;
        else if (code === 'oct') interval = 12;
        else if (code === 'approach') interval = nextRoot + (chance(0.5) ? -1 : 1) - root;
        const nextOffset = hits[hitIndex + 1] ? hits[hitIndex + 1][0] : slot.length;
        notes.push({
          pitch: clamp(root + interval, 24, 60),
          step: slot.start + offset,
          length: Math.max(1, Math.min(length, nextOffset - offset)),
          vel: humanVel(offset === 0 ? 0.9 : 0.72),
        });
      });
    });
    return notes;
  }

  function makeRandomBassline(style, bars) {
    const progression = makeProgression(pickOf(['standard', 'minor', 'dorian', 'neosoul', 'mixolydian', 'electro']), bars);
    return renderBass(progression, style);
  }

  const MELODY_RHYTHMS = {
    a: [[0, 3], [3, 1], [4, 2], [6, 2], [8, 4], [12, 4]],
    b: [[0, 2], [2, 2], [4, 2], [6, 2], [8, 2], [10, 2], [12, 4]],
    c: [[2, 2], [4, 1], [5, 1], [6, 2], [10, 2], [12, 3]],
    d: [[0, 6], [6, 2], [8, 2], [10, 6]],
    run: [[0, 1], [1, 1], [2, 2], [4, 4], [8, 1], [9, 1], [10, 2], [12, 4]],
    run2: [[0, 2], [2, 1], [3, 1], [4, 2], [6, 1], [7, 1], [8, 2], [10, 1], [11, 1], [12, 4]],
    eighths: [[0, 2], [2, 2], [4, 2], [6, 2], [8, 2], [10, 2], [12, 2], [14, 2]],
    sync: [[0, 2], [3, 2], [6, 2], [9, 2], [12, 2], [14, 2]],
    sync2: [[0, 3], [3, 3], [6, 2], [10, 3], [13, 3]],
    sparse: [[0, 8], [8, 4], [12, 4]],
    long: [[0, 6], [8, 8]],
    cad: [[0, 4], [4, 4], [8, 8]],
    cad2: [[0, 2], [2, 2], [4, 4], [8, 8]],
  };
  const MELODY_STYLE_CONFIG = {
    hook: { rhythms: ['a', 'b', 'c', 'd'], steps: [-2, -1, -1, 0, 1, 1, 2, 3, -3], rest: 0.08, grace: 0.1 },
    sparse: { rhythms: ['sparse', 'long', 'd'], steps: [-3, -2, -1, 1, 2, 3, 4, -4], rest: 0.15, grace: 0.05 },
    flowing: { rhythms: ['run', 'run2', 'eighths'], steps: [-1, -1, 1, 1, 1, -1, 2, -2, 0], rest: 0.05, grace: 0.15 },
    arpeggio: { arp: true, rhythms: ['eighths', 'run', 'sync'], steps: [1], rest: 0.04, grace: 0 },
    syncopated: { rhythms: ['sync', 'sync2', 'c'], steps: [-2, -1, 1, 2, 3, -3, 0], rest: 0.12, grace: 0.1 },
    pentatonic: { pent: true, rhythms: ['a', 'b', 'eighths', 'sync'], steps: [-2, -1, 1, 2, 3, -3], rest: 0.1, grace: 0.12 },
    riff: { riff: true, rhythms: ['sync', 'eighths', 'sync2'], steps: [-1, 0, 0, 1, 2, -2], rest: 0.1, grace: 0.05 },
  };

  function renderMelody(progression, melodyStyle) {
    const mcfg = MELODY_STYLE_CONFIG[melodyStyle] || MELODY_STYLE_CONFIG.hook;
    const { key, prog, bars } = progression;
    const scaleDegrees = mcfg.pent ? [0, 1, 2, 4, 5].map(i => progression.mode[i]) : progression.mode;
    const scaleSet = new Set(scaleDegrees.map(degree => (key + degree) % 12));
    const scalePitches = [];
    for (let midi = key + 57; midi <= key + 86; midi++) if (scaleSet.has(midi % 12)) scalePitches.push(midi);
    const last = scalePitches.length - 1;
    const mid = scalePitches.findIndex(midi => midi >= key + 69);
    const slotAt = step => prog.find(slot => step >= slot.start && step < slot.start + slot.length) || prog[prog.length - 1];
    const pcsOf = chord => new Set(chord.ints.map(interval => (key + chord.root + interval) % 12));
    const nearest = (index, accept) => {
      let best = -1;
      scalePitches.forEach((midi, i) => {
        if (accept(midi) && (best < 0 || Math.abs(i - index) < Math.abs(best - index))) best = i;
      });
      return best < 0 ? index : best;
    };
    const makeMotif = () => ({ rhythm: pickOf(mcfg.rhythms), deltas: Array.from({ length: 16 }, () => pickOf(mcfg.steps)) });
    const notes = [];
    let idx = mid;
    let phrase = null;

    for (let bar = 0; bar < bars; bar++) {
      const position = bar % 4;
      if (position === 0) {
        const previous = phrase;
        phrase = previous && chance(0.5) ? { A: previous.A, B: chance(0.5) ? previous.B : makeMotif() } : { A: makeMotif(), B: makeMotif() };
      }
      const phraseIndex = Math.floor(bar / 4);
      const barStep = bar * STEPS_PER_BAR;
      let motif = phrase.A;
      let shift = 0;
      if (mcfg.riff) {
        if (position === 3) motif = { rhythm: phrase.A.rhythm, deltas: phrase.A.deltas.map(delta => chance(0.3) ? -delta : delta) };
      } else if (position === 1) {
        shift = pickOf([-2, -1, 1, 2]);
      } else if (position === 2) {
        motif = chance(0.7) ? phrase.B : phrase.A;
        shift = chance(0.5) ? pickOf([-3, -2, 2, 3]) : 0;
      } else if (position === 3) {
        motif = { rhythm: pickOf(['cad', 'cad2']), deltas: phrase.B.deltas };
      }
      const rhythm = MELODY_RHYTHMS[motif.rhythm];
      const isCadence = position === 3 && !mcfg.riff;
      const pcs = pcsOf(slotAt(barStep).chord);
      if (mcfg.riff) idx = nearest(mid, midi => pcs.has(midi % 12));
      else idx = clamp(idx + shift, 0, last);

      if (mcfg.arp) {
        const pool = [];
        scalePitches.forEach((midi, i) => { if (pcs.has(midi % 12) && midi >= key + 60 && midi <= key + 84) pool.push(i); });
        let pos = randInt(0, Math.max(0, pool.length - 1));
        let direction = chance(0.6) ? 1 : -1;
        rhythm.forEach(([step, length], n) => {
          const chordPcs = pcsOf(slotAt(barStep + step).chord);
          const chordPool = [];
          scalePitches.forEach((midi, i) => { if (chordPcs.has(midi % 12) && midi >= key + 60 && midi <= key + 84) chordPool.push(i); });
          if (!chordPool.length || (n > 0 && chance(mcfg.rest))) return;
          pos = clamp(pos, 0, chordPool.length - 1);
          notes.push({ pitch: scalePitches[chordPool[pos]], step: barStep + step, length, vel: humanVel(step % 4 === 0 ? 0.76 : 0.58) });
          if (pos + direction < 0 || pos + direction >= chordPool.length) direction = -direction;
          pos += direction;
        });
        continue;
      }

      let lastEnd = -1;
      rhythm.forEach(([step, length], n) => {
        idx = clamp(idx + motif.deltas[n % motif.deltas.length], 0, last);
        if (idx > mid + 6) idx -= 2;
        if (idx < mid - 7) idx += 2;
        const absolute = barStep + step;
        const chordPcs = pcsOf(slotAt(absolute).chord);
        const strong = step % 4 === 0 || n === 0;
        const finalNote = isCadence && n === rhythm.length - 1;
        if (finalNote) {
          const targetPc = phraseIndex % 2 === 0 && bars > 4 ? (key + progression.mode[4]) % 12 : key % 12;
          idx = nearest(idx, midi => midi % 12 === targetPc);
        } else if (strong && chance(0.85)) {
          idx = nearest(idx, midi => chordPcs.has(midi % 12));
        }
        if (n > 0 && !finalNote && chance(mcfg.rest)) return;
        if (strong && step > 0 && lastEnd < absolute - 1 && chance(mcfg.grace)) {
          const graceIndex = clamp(idx + pickOf([-1, 1]), 0, last);
          notes.push({ pitch: scalePitches[graceIndex], step: absolute - 1, length: 1, vel: humanVel(0.4) });
        }
        notes.push({ pitch: scalePitches[idx], step: absolute, length, vel: humanVel(strong ? 0.8 : 0.58, 0.14) });
        lastEnd = absolute + length;
      });
    }
    return notes;
  }

  function makeRandomMelody(style, bars) {
    const progression = makeProgression(pickOf(['standard', 'minor', 'dorian', 'mixolydian', 'neosoul', 'lydian', 'jazz']), bars);
    return renderMelody(progression, style);
  }

  const DRUM_STYLE_CONFIG = {
    house: { kicks: [[0, 4, 8, 12]], snares: [[4, 12]], clap: true, hat: 'offbeat', extraKick: 0.1, extraPool: [15], fill: 0.5, crash: 0.5 },
    techno: { kicks: [[0, 4, 8, 12]], snares: [[12], [4, 12]], clap: true, hat: 'techno', rim: 0.4, rimPool: [3, 7, 11, 14], fill: 0.4, crash: 0.3 },
    synthwave: { kicks: [[0, 4, 8, 12], [0, 4, 8, 10, 12]], snares: [[4, 12]], clap: true, hat: 'eighth', fill: 0.7, crash: 0.6, tom: true },
    lofi: { kicks: [[0, 7, 10], [0, 3, 10], [0, 6, 9, 11]], snares: [[4, 12]], hat: 'swing', ghost: 0.25, ghostPool: [7, 9, 15], extraKick: 0.2, extraPool: [14], rim: 0.4, rimPool: [14], fill: 0.2, crash: 0 },
    boombap: { kicks: [[0, 5, 10], [0, 3, 8, 10], [0, 7, 9, 11]], snares: [[4, 12]], hat: 'eighth', ghost: 0.3, ghostPool: [7, 15], extraKick: 0.3, extraPool: [2, 14], fill: 0.35, crash: 0.1 },
    trap: { kicks: [[0, 6, 10], [0, 3, 7, 10], [0, 5, 8, 11, 14]], snares: [[8]], clap: true, hat: 'roll', extraKick: 0.3, extraPool: [2, 13, 15], fill: 0.5, crash: 0.3 },
    dnb: { kicks: [[0, 10], [0, 6, 10], [0, 9, 10]], snares: [[4, 12]], hat: 'eighth', ghost: 0.4, ghostPool: [7, 15, 11], extraKick: 0.25, extraPool: [2, 14], fill: 0.6, crash: 0.4 },
    garage: { kicks: [[0, 10], [0, 9, 11]], snares: [[4, 12]], clap: true, hat: 'swing', ghost: 0.25, ghostPool: [7, 15], rim: 0.5, rimPool: [3, 6, 14], fill: 0.3, crash: 0.2 },
    breakbeat: { kicks: [[0, 10], [0, 3, 10], [0, 6, 10, 11]], snares: [[4, 12], [4, 9, 12, 15]], hat: 'eighth', ghost: 0.3, ghostPool: [7, 14], extraKick: 0.3, extraPool: [2, 13], fill: 0.6, crash: 0.4 },
    reggaeton: { kicks: [[0, 4, 8, 12]], snares: [[3, 6, 11, 14]], hat: 'eighth', extraKick: 0.1, extraPool: [15], fill: 0.3, crash: 0.2, rimSnare: true },
    halftime: { kicks: [[0], [0, 7], [0, 10], [0, 6, 10]], snares: [[8]], clap: true, hat: 'swing', ghost: 0.2, ghostPool: [11, 15], extraKick: 0.3, extraPool: [3, 13], fill: 0.4, crash: 0.4 },
    funk: { kicks: [[0, 3, 10], [0, 6, 10, 13], [0, 3, 8, 11]], snares: [[4, 12]], hat: 'sixteenth', ghost: 0.5, ghostPool: [7, 9, 15, 2], extraKick: 0.3, extraPool: [14], rim: 0.3, rimPool: [6, 14], fill: 0.5, crash: 0.2 },
    afrobeat: { kicks: [[0, 6, 10], [0, 3, 6, 10]], snares: [[4, 12], [12]], hat: 'sixteenth', rim: 0.8, rimPool: [3, 6, 10, 12, 15], ghost: 0.2, ghostPool: [7, 14], extraKick: 0.2, extraPool: [14], fill: 0.4, crash: 0.1 },
  };

  function makeRandomDrumLoop(style, bars) {
    const cfg = DRUM_STYLE_CONFIG[style] || DRUM_STYLE_CONFIG.house;
    const kicks = pickOf(cfg.kicks);
    const snares = pickOf(cfg.snares);
    const notes = [];
    const add = (bar, pitch, step, vel) => {
      if (step < 0 || step >= STEPS_PER_BAR) return;
      const absolute = bar * STEPS_PER_BAR + step;
      if (notes.some(note => note.pitch === pitch && note.step === absolute)) return;
      notes.push({ pitch, step: absolute, length: 1, vel: humanVel(vel) });
    };

    for (let bar = 0; bar < bars; bar++) {
      const filled = bar % 4 === 3 && chance(cfg.fill);
      const cut = filled ? pickOf([8, 12, 14]) : STEPS_PER_BAR;
      kicks.forEach(step => { if (step < cut) add(bar, 36, step, step % 4 === 0 ? 0.96 : 0.82); });
      if (cfg.extraKick && chance(cfg.extraKick)) add(bar, 36, pickOf(cfg.extraPool), 0.7);
      snares.forEach(step => {
        if (step >= cut) return;
        add(bar, cfg.rimSnare ? 37 : 38, step, 0.9);
        if (cfg.clap) add(bar, 39, step, 0.62);
      });
      if (cfg.ghost) cfg.ghostPool.forEach(step => { if (step < cut && chance(cfg.ghost)) add(bar, 38, step, 0.28); });
      if (cfg.rim) cfg.rimPool.forEach(step => { if (step < cut && chance(cfg.rim)) add(bar, 37, step, 0.5); });

      const hatCut = Math.min(cut, filled ? cut : STEPS_PER_BAR);
      for (let step = 0; step < hatCut; step++) {
        const accent = step % 4 === 0;
        if (cfg.hat === 'eighth' && step % 2 === 0 && !chance(0.1)) add(bar, 42, step, accent ? 0.62 : 0.45);
        else if (cfg.hat === 'sixteenth') add(bar, 42, step, accent ? 0.66 : step % 2 === 0 ? 0.5 : 0.34);
        else if (cfg.hat === 'offbeat') {
          if (step % 4 === 2) add(bar, 46, step, 0.7);
          else if (step % 2 === 1 && chance(0.4)) add(bar, 42, step, 0.34);
          else if (accent && chance(0.5)) add(bar, 42, step, 0.4);
        } else if (cfg.hat === 'techno') {
          if (step % 4 === 2) add(bar, 46, step, 0.6);
          else if (step % 2 === 1 && chance(0.55)) add(bar, 42, step, 0.4);
        } else if (cfg.hat === 'swing') {
          if (step % 2 === 0) add(bar, 42, step, accent ? 0.6 : 0.42);
          else if (chance(0.18)) add(bar, 42, step, 0.28);
          if (step === 14 && chance(0.35)) add(bar, 46, step, 0.5);
        } else if (cfg.hat === 'roll') {
          if (step % 2 === 0) add(bar, 42, step, accent ? 0.72 : 0.46);
        }
      }
      if (cfg.hat === 'roll' && chance(0.7)) {
        const start = pickOf([10, 12, 14]);
        for (let step = start; step < Math.min(STEPS_PER_BAR, hatCut); step++) add(bar, 42, step, 0.3 + (step - start) * 0.12);
      }

      if (filled) {
        const stride = pickOf([1, 2]);
        for (let step = cut; step < STEPS_PER_BAR; step += stride) {
          add(bar, pickOf(cfg.tom ? [45, 45, 38] : [38, 45, 39]), step, 0.5 + (step - cut) / (STEPS_PER_BAR - cut) * 0.4);
        }
      }
      if (bar > 0 && bar % 4 === 0 && chance(cfg.crash)) add(bar, 49, 0, 0.8);
    }
    return notes;
  }

  function repeatPatternClips(name, notes, clipBars, projectBars = 8) {
    const clips = [];
    for (let startBar = 0; startBar < projectBars; startBar += clipBars) {
      clips.push({
        id: uid('clp'),
        startBar,
        lengthBars: Math.min(clipBars, projectBars - startBar),
        name,
        notes: clone(notes),
      });
    }
    return clips;
  }

  function createStarterProject(title, bpm, tracks, effects = {}) {
    return Object.assign({
      version: 1,
      title,
      artist: '',
      bpm,
      bars: 8,
      metronome: false,
      loop: true,
      masterVolume: 0.85,
      reverbMix: 0.25,
      delayMix: 0.18,
      delayTime: 0.375,
      delayFeedback: 0.36,
      masterFxChain: [],
    }, effects, { tracks });
  }

  function createTemplate(kind) {
    if (kind === 'empty') {
      return {
        version: 1,
        title: 'Untitled Track',
        artist: '',
        bpm: 120,
        bars: 8,
        metronome: false,
        loop: true,
        masterVolume: 0.85,
        reverbMix: 0.24,
        delayMix: 0.18,
        delayTime: 0.375,
        delayFeedback: 0.36,
        masterFxChain: [],
        tracks: [
          createTrack('drums_808', '808 DRUMS', '#ff4040', {
            clips: [{ id: uid('clp'), startBar: 0, lengthBars: 1, name: 'Drums 1', notes: [] }]
          }),
          createTrack('poly_saw', 'POLY SYNTH', '#00bbf9', {
            clips: [{ id: uid('clp'), startBar: 0, lengthBars: 2, name: 'Synth 1', notes: [] }]
          })
        ]
      };
    }

    if (kind === 'lofi') {
      const drumNotes = makeBeatPattern('lofi');
      const epNotes = [
        { pitch: 53, step: 0, length: 7, vel: 0.72 }, { pitch: 57, step: 0, length: 7, vel: 0.68 },
        { pitch: 60, step: 0, length: 7, vel: 0.65 }, { pitch: 64, step: 0, length: 7, vel: 0.7 },
        { pitch: 52, step: 8, length: 7, vel: 0.72 }, { pitch: 55, step: 8, length: 7, vel: 0.68 },
        { pitch: 59, step: 8, length: 7, vel: 0.65 }, { pitch: 62, step: 8, length: 7, vel: 0.7 },
        { pitch: 50, step: 16, length: 7, vel: 0.72 }, { pitch: 53, step: 16, length: 7, vel: 0.68 },
        { pitch: 57, step: 16, length: 7, vel: 0.65 }, { pitch: 60, step: 16, length: 7, vel: 0.7 },
        { pitch: 48, step: 24, length: 7, vel: 0.72 }, { pitch: 52, step: 24, length: 7, vel: 0.68 },
        { pitch: 55, step: 24, length: 7, vel: 0.65 }, { pitch: 59, step: 24, length: 7, vel: 0.7 },
      ];
      const bassNotes = [
        { pitch: 41, step: 0, length: 6, vel: 0.85 },
        { pitch: 40, step: 8, length: 6, vel: 0.82 },
        { pitch: 38, step: 16, length: 6, vel: 0.85 },
        { pitch: 36, step: 24, length: 6, vel: 0.82 },
      ];
      return {
        version: 1,
        title: 'Midnight Vinyl',
        artist: '',
        bpm: 84,
        bars: 8,
        metronome: false,
        loop: true,
        masterVolume: 0.85,
        reverbMix: 0.32,
        delayMix: 0.22,
        delayTime: 0.357,
        delayFeedback: 0.4,
        masterFxChain: [],
        tracks: [
          createTrack('drums_808', 'LO-FI DRUMS', '#ff4040', {
            volume: 0.86,
            clips: [
              { id: uid('clp'), startBar: 0, lengthBars: 1, name: 'Dusty Beat', notes: clone(drumNotes) },
              { id: uid('clp'), startBar: 1, lengthBars: 1, name: 'Dusty Beat', notes: clone(drumNotes) },
              { id: uid('clp'), startBar: 2, lengthBars: 1, name: 'Dusty Beat', notes: clone(drumNotes) },
              { id: uid('clp'), startBar: 3, lengthBars: 1, name: 'Dusty Beat', notes: clone(drumNotes) },
            ]
          }),
          createTrack('fm_epiano', 'FM RHODES', '#ffd166', {
            volume: 0.78, reverbSend: 0.35,
            clips: [
              { id: uid('clp'), startBar: 0, lengthBars: 2, name: 'Jazz Chords', notes: clone(epNotes) },
              { id: uid('clp'), startBar: 2, lengthBars: 2, name: 'Jazz Chords', notes: clone(epNotes) },
            ]
          }),
          createTrack('sub_bass', 'SUB BASS', '#06d6a0', {
            volume: 0.84, reverbSend: 0.05, delaySend: 0,
            clips: [
              { id: uid('clp'), startBar: 0, lengthBars: 2, name: 'Sub Line', notes: clone(bassNotes) },
              { id: uid('clp'), startBar: 2, lengthBars: 2, name: 'Sub Line', notes: clone(bassNotes) },
            ]
          })
        ]
      };
    }

    if (kind === 'deep_house') {
      const drumNotes = makeBeatPattern('house');
      const bassNotes = [
        { pitch: 36, step: 0, length: 3, vel: 0.92 },
        { pitch: 43, step: 6, length: 2, vel: 0.72 },
        { pitch: 36, step: 8, length: 3, vel: 0.88 },
        { pitch: 41, step: 14, length: 2, vel: 0.7 },
        { pitch: 38, step: 16, length: 3, vel: 0.9 },
        { pitch: 45, step: 22, length: 2, vel: 0.72 },
        { pitch: 38, step: 24, length: 3, vel: 0.86 },
        { pitch: 43, step: 30, length: 2, vel: 0.7 },
      ];
      const chordNotes = [
        ...[60, 64, 67].map(pitch => ({ pitch, step: 0, length: 6, vel: 0.65 })),
        ...[60, 64, 67].map(pitch => ({ pitch, step: 8, length: 5, vel: 0.55 })),
        ...[57, 60, 64].map(pitch => ({ pitch, step: 16, length: 6, vel: 0.65 })),
        ...[55, 59, 62].map(pitch => ({ pitch, step: 24, length: 5, vel: 0.58 })),
      ];
      const padNotes = [
        ...[48, 55, 60].map(pitch => ({ pitch, step: 0, length: 30, vel: 0.4 })),
        ...[45, 52, 57].map(pitch => ({ pitch, step: 32, length: 28, vel: 0.38 })),
      ];
      return createStarterProject('Deep House', 122, [
        createTrack('drums_808', 'HOUSE GROOVE', '#ff4040', {
          volume: 0.84,
          clips: repeatPatternClips('Four on the Floor', drumNotes, 1),
        }),
        createTrack('sub_bass', 'DEEP BASS', '#06d6a0', {
          volume: 0.86, reverbSend: 0.04, delaySend: 0.08,
          clips: repeatPatternClips('Rolling Bass', bassNotes, 2),
        }),
        createTrack('fm_epiano', 'CHORD STABS', '#ffd166', {
          volume: 0.66, reverbSend: 0.28, delaySend: 0.18,
          clips: repeatPatternClips('House Chords', chordNotes, 2),
        }),
        createTrack('warm_pad', 'AIR PAD', '#9b5de5', {
          volume: 0.42, reverbSend: 0.48, delaySend: 0.22,
          clips: repeatPatternClips('Soft Atmosphere', padNotes, 4),
        }),
      ], { reverbMix: 0.34, delayMix: 0.2, delayTime: 0.42, delayFeedback: 0.3 });
    }

    if (kind === 'ambient') {
      const padNotes = [
        ...[43, 50, 55, 59].map(pitch => ({ pitch, step: 0, length: 29, vel: 0.48 })),
        ...[45, 52, 57, 60].map(pitch => ({ pitch, step: 32, length: 29, vel: 0.44 })),
      ];
      const droneNotes = [
        { pitch: 36, step: 0, length: 28, vel: 0.42 },
        { pitch: 41, step: 32, length: 28, vel: 0.38 },
      ];
      const bellNotes = [
        { pitch: 74, step: 2, length: 3, vel: 0.38 },
        { pitch: 81, step: 15, length: 4, vel: 0.32 },
        { pitch: 78, step: 28, length: 3, vel: 0.35 },
        { pitch: 86, step: 43, length: 4, vel: 0.3 },
        { pitch: 81, step: 58, length: 3, vel: 0.34 },
      ];
      return createStarterProject('Ambient Drift', 68, [
        createTrack('warm_pad', 'SLOW CLOUDS', '#9b5de5', {
          volume: 0.62, reverbSend: 0.72, delaySend: 0.28,
          clips: repeatPatternClips('Evolving Chords', padNotes, 4),
        }),
        createTrack('sub_bass', 'LOW DRONE', '#00bbf9', {
          volume: 0.34, reverbSend: 0.34, delaySend: 0.08,
          clips: repeatPatternClips('Drone', droneNotes, 4),
        }),
        createTrack('fm_bell', 'DISTANT BELLS', '#ffd166', {
          volume: 0.48, reverbSend: 0.82, delaySend: 0.38,
          clips: repeatPatternClips('Bell Motif', bellNotes, 4),
        }),
      ], { reverbMix: 0.68, delayMix: 0.32, delayTime: 0.68, delayFeedback: 0.48 });
    }

    if (kind === 'trap') {
      const drumNotes = makeBeatPattern('trap');
      const bassNotes = [
        { pitch: 36, step: 0, length: 5, vel: 0.98 },
        { pitch: 36, step: 6, length: 2, vel: 0.82 },
        { pitch: 39, step: 10, length: 4, vel: 0.94 },
        { pitch: 36, step: 14, length: 2, vel: 0.8 },
        { pitch: 36, step: 16, length: 5, vel: 0.96 },
        { pitch: 38, step: 22, length: 2, vel: 0.82 },
        { pitch: 41, step: 26, length: 4, vel: 0.92 },
        { pitch: 38, step: 30, length: 2, vel: 0.78 },
      ];
      const leadNotes = [
        { pitch: 72, step: 0, length: 2, vel: 0.68 },
        { pitch: 75, step: 5, length: 2, vel: 0.58 },
        { pitch: 79, step: 8, length: 3, vel: 0.72 },
        { pitch: 82, step: 13, length: 2, vel: 0.56 },
        { pitch: 79, step: 16, length: 3, vel: 0.68 },
        { pitch: 75, step: 22, length: 2, vel: 0.58 },
        { pitch: 72, step: 24, length: 3, vel: 0.7 },
        { pitch: 70, step: 29, length: 2, vel: 0.54 },
      ];
      return createStarterProject('Trap 808', 142, [
        createTrack('drums_808', 'TRAP KIT', '#ff4040', {
          volume: 0.86,
          clips: repeatPatternClips('808 Pattern', drumNotes, 1),
        }),
        createTrack('sub_bass', '808 SUB', '#06d6a0', {
          volume: 0.92, reverbSend: 0.02, delaySend: 0,
          clips: repeatPatternClips('Sub Drops', bassNotes, 2),
        }),
        createTrack('pluck_arp', 'DARK PLUCK', '#9b5de5', {
          volume: 0.58, reverbSend: 0.22, delaySend: 0.28,
          clips: repeatPatternClips('Minor Hook', leadNotes, 2),
        }),
      ], { reverbMix: 0.18, delayMix: 0.22, delayTime: 0.31, delayFeedback: 0.34 });
    }

    if (kind === 'dnb') {
      const drumNotes = makeBeatPattern('dnb');
      const bassNotes = [
        { pitch: 36, step: 0, length: 4, vel: 0.92 },
        { pitch: 36, step: 6, length: 2, vel: 0.72 },
        { pitch: 38, step: 8, length: 4, vel: 0.88 },
        { pitch: 41, step: 14, length: 2, vel: 0.74 },
        { pitch: 36, step: 16, length: 4, vel: 0.92 },
        { pitch: 36, step: 22, length: 2, vel: 0.72 },
        { pitch: 43, step: 24, length: 4, vel: 0.88 },
        { pitch: 41, step: 30, length: 2, vel: 0.74 },
      ];
      const leadNotes = [
        { pitch: 76, step: 0, length: 2, vel: 0.62 },
        { pitch: 79, step: 3, length: 2, vel: 0.52 },
        { pitch: 83, step: 7, length: 2, vel: 0.66 },
        { pitch: 86, step: 10, length: 3, vel: 0.58 },
        { pitch: 83, step: 14, length: 2, vel: 0.62 },
        { pitch: 79, step: 18, length: 2, vel: 0.52 },
        { pitch: 76, step: 22, length: 3, vel: 0.66 },
        { pitch: 74, step: 27, length: 2, vel: 0.55 },
      ];
      return createStarterProject('Drum & Bass', 174, [
        createTrack('drums_808', 'BREAKBEAT', '#ff4040', {
          volume: 0.86,
          clips: repeatPatternClips('Fast Break', drumNotes, 1),
        }),
        createTrack('sub_bass', 'SUB LINE', '#06d6a0', {
          volume: 0.9, reverbSend: 0.02, delaySend: 0.04,
          clips: repeatPatternClips('Rolling Sub', bassNotes, 2),
        }),
        createTrack('pluck_arp', 'RESONANT LEAD', '#00bbf9', {
          volume: 0.56, reverbSend: 0.18, delaySend: 0.24,
          clips: repeatPatternClips('Break Hook', leadNotes, 2),
        }),
      ], { reverbMix: 0.18, delayMix: 0.2, delayTime: 0.27, delayFeedback: 0.28 });
    }

    if (kind === 'chiptune') {
      const drumNotes = makeBeatPattern('house');
      const bassNotes = [
        { pitch: 48, step: 0, length: 2, vel: 0.78 },
        { pitch: 48, step: 4, length: 2, vel: 0.62 },
        { pitch: 43, step: 8, length: 2, vel: 0.72 },
        { pitch: 45, step: 12, length: 2, vel: 0.65 },
      ];
      const melodyPitches = [72, 76, 79, 84, 79, 76, 74, 77];
      const melodyNotes = melodyPitches.map((pitch, index) => ({
        pitch,
        step: index * 2,
        length: 1.5,
        vel: index % 4 === 0 ? 0.78 : 0.64,
      }));
      const counterNotes = [
        { pitch: 84, step: 0, length: 2, vel: 0.42 },
        { pitch: 79, step: 4, length: 2, vel: 0.34 },
        { pitch: 81, step: 8, length: 2, vel: 0.4 },
        { pitch: 76, step: 12, length: 2, vel: 0.34 },
      ];
      return createStarterProject('8-Bit Arcade', 132, [
        createTrack('drums_808', 'ARCADE BEAT', '#ff4040', {
          volume: 0.82,
          clips: repeatPatternClips('Arcade Groove', drumNotes, 1),
        }),
        createTrack('chiptune', 'PIXEL BASS', '#06d6a0', {
          volume: 0.72, reverbSend: 0.08, delaySend: 0.06,
          clips: repeatPatternClips('Square Bass', bassNotes, 1),
        }),
        createTrack('chiptune', '8-BIT LEAD', '#00bbf9', {
          volume: 0.62, reverbSend: 0.12, delaySend: 0.14,
          clips: repeatPatternClips('Power-Up Arp', melodyNotes, 1),
        }),
        createTrack('fm_bell', 'BONUS TONES', '#ffd166', {
          volume: 0.4, reverbSend: 0.24, delaySend: 0.12,
          clips: repeatPatternClips('Bonus Notes', counterNotes, 1),
        }),
      ], { reverbMix: 0.12, delayMix: 0.12, delayTime: 0.2, delayFeedback: 0.18 });
    }

    // 'synthwave'
    const drumNotes = makeBeatPattern('synthwave');
    const bassNotes = [];
    const roots = [45, 45, 41, 43];
    for (let i = 0; i < 4; i++) {
      for (let s = 0; s < 8; s += 2) {
        bassNotes.push({ pitch: roots[i], step: i * 8 + s, length: 1.5, vel: s === 0 ? 0.92 : 0.76 });
      }
    }
    const leadNotes = [
      { pitch: 69, step: 0, length: 3, vel: 0.82 },
      { pitch: 72, step: 4, length: 3, vel: 0.84 },
      { pitch: 76, step: 8, length: 4, vel: 0.88 },
      { pitch: 74, step: 14, length: 2, vel: 0.78 },
      { pitch: 72, step: 16, length: 3, vel: 0.84 },
      { pitch: 71, step: 20, length: 3, vel: 0.8 },
      { pitch: 69, step: 24, length: 6, vel: 0.86 },
    ];
    const padNotes = [
      { pitch: 57, step: 0, length: 15, vel: 0.6 },
      { pitch: 60, step: 0, length: 15, vel: 0.58 },
      { pitch: 64, step: 0, length: 15, vel: 0.58 },
      { pitch: 53, step: 16, length: 7, vel: 0.6 },
      { pitch: 57, step: 16, length: 7, vel: 0.58 },
      { pitch: 60, step: 16, length: 7, vel: 0.58 },
      { pitch: 55, step: 24, length: 7, vel: 0.6 },
      { pitch: 59, step: 24, length: 7, vel: 0.58 },
      { pitch: 62, step: 24, length: 7, vel: 0.58 },
    ];

    return {
      version: 1,
      title: 'Night Drive',
      artist: '',
      bpm: 116,
      bars: 8,
      metronome: false,
      loop: true,
      masterVolume: 0.85,
      reverbMix: 0.25,
      delayMix: 0.2,
      delayTime: 0.388,
      delayFeedback: 0.38,
      tracks: [
        createTrack('drums_808', '808 DRUMS', '#ff4040', {
          volume: 0.88,
          clips: [
            { id: uid('clp'), startBar: 0, lengthBars: 1, name: 'Main Beat', notes: clone(drumNotes) },
            { id: uid('clp'), startBar: 1, lengthBars: 1, name: 'Main Beat', notes: clone(drumNotes) },
            { id: uid('clp'), startBar: 2, lengthBars: 1, name: 'Main Beat', notes: clone(drumNotes) },
            { id: uid('clp'), startBar: 3, lengthBars: 1, name: 'Main Beat', notes: clone(drumNotes) },
          ]
        }),
        createTrack('acid_303', 'ANALOG BASS', '#ff8c42', {
          volume: 0.78, reverbSend: 0.08, delaySend: 0.1,
          clips: [
            { id: uid('clp'), startBar: 0, lengthBars: 2, name: 'Rolling Bass', notes: clone(bassNotes) },
            { id: uid('clp'), startBar: 2, lengthBars: 2, name: 'Rolling Bass', notes: clone(bassNotes) },
          ]
        }),
        createTrack('poly_saw', 'POLY LEAD', '#00bbf9', {
          volume: 0.72, reverbSend: 0.3, delaySend: 0.28,
          clips: [
            { id: uid('clp'), startBar: 0, lengthBars: 2, name: 'Lead Hook', notes: clone(leadNotes) },
            { id: uid('clp'), startBar: 2, lengthBars: 2, name: 'Lead Hook', notes: clone(leadNotes) },
          ]
        }),
        createTrack('warm_pad', 'WARM PAD', '#9b5de5', {
          volume: 0.65, reverbSend: 0.45, delaySend: 0.15,
          clips: [
            { id: uid('clp'), startBar: 0, lengthBars: 2, name: 'Pad Chords', notes: clone(padNotes) },
            { id: uid('clp'), startBar: 2, lengthBars: 2, name: 'Pad Chords', notes: clone(padNotes) },
          ]
        }),
      ]
    };
  }

  function splitIntoClips(name, notes, chunk = 4, projectBars = 8) {
    const clips = [];
    for (let start = 0; start < projectBars; start += chunk) {
      const length = Math.min(chunk, projectBars - start);
      clips.push({
        id: uid('clp'),
        startBar: start,
        lengthBars: length,
        name: `${name} ${clips.length + 1}`,
        notes: notes
          .filter(note => note.step >= start * STEPS_PER_BAR && note.step < (start + length) * STEPS_PER_BAR)
          .map(note => ({ ...note, step: note.step - start * STEPS_PER_BAR })),
      });
    }
    return clips;
  }

  function createRandomProject() {
    const profiles = [
      { style: 'Lo-Fi', tempo: [74, 92], drums: ['lofi', 'boombap'], chords: ['neosoul', 'jazz', 'minor'], bass: ['root', 'syncop', 'long'], bassSynth: 'sub_bass', chordSynth: ['fm_epiano'], lead: ['sparse', 'hook', 'pentatonic'], leadSynth: ['pluck_arp', 'fm_bell'], reverb: [0.3, 0.46], delay: [0.16, 0.28] },
      { style: 'Deep House', tempo: [116, 126], drums: ['house'], chords: ['neosoul', 'dorian', 'standard', 'sus'], bass: ['offbeat', 'syncop', 'octave'], bassSynth: 'sub_bass', chordSynth: ['fm_epiano', 'warm_pad'], lead: ['syncopated', 'pentatonic', 'hook'], leadSynth: ['pluck_arp', 'poly_saw'], reverb: [0.24, 0.38], delay: [0.16, 0.28] },
      { style: 'Synthwave', tempo: [100, 120], drums: ['synthwave'], chords: ['electro', 'minor', 'standard'], bass: ['rolling', 'octave', 'syncop'], bassSynth: 'acid_303', chordSynth: ['warm_pad', 'poly_saw'], lead: ['hook', 'flowing', 'arpeggio'], leadSynth: ['poly_saw'], reverb: [0.2, 0.34], delay: [0.2, 0.34] },
      { style: 'Trap', tempo: [130, 150], drums: ['trap', 'halftime'], chords: ['minor', 'phrygian', 'cinematic'], bass: ['sub808', 'long'], bassSynth: 'sub_bass', chordSynth: ['warm_pad', 'fm_epiano'], lead: ['sparse', 'syncopated', 'pentatonic'], leadSynth: ['pluck_arp', 'fm_bell'], reverb: [0.14, 0.26], delay: [0.16, 0.3] },
      { style: 'Drum & Bass', tempo: [168, 178], drums: ['dnb', 'breakbeat'], chords: ['minor', 'dorian', 'sus'], bass: ['syncop', 'rolling', 'root'], bassSynth: 'sub_bass', chordSynth: ['fm_epiano', 'warm_pad'], lead: ['flowing', 'arpeggio', 'syncopated'], leadSynth: ['pluck_arp', 'poly_saw'], reverb: [0.14, 0.26], delay: [0.14, 0.26] },
      { style: 'Ambient', tempo: [60, 78], drums: null, chords: ['cinematic', 'lydian', 'sus'], bass: ['long'], bassSynth: 'sub_bass', chordSynth: ['warm_pad'], lead: ['sparse', 'arpeggio'], leadSynth: ['fm_bell', 'pluck_arp'], reverb: [0.52, 0.72], delay: [0.24, 0.4] },
      { style: 'UK Garage', tempo: [128, 140], drums: ['garage'], chords: ['neosoul', 'minor', 'sus'], bass: ['syncop', 'offbeat'], bassSynth: 'sub_bass', chordSynth: ['fm_epiano', 'warm_pad'], lead: ['syncopated', 'hook'], leadSynth: ['pluck_arp', 'fm_bell'], reverb: [0.2, 0.34], delay: [0.18, 0.3] },
      { style: 'Funk', tempo: [96, 112], drums: ['funk'], chords: ['dorian', 'mixolydian', 'jazz'], bass: ['syncop', 'octave', 'rolling'], bassSynth: 'acid_303', chordSynth: ['fm_epiano', 'poly_saw'], lead: ['syncopated', 'riff', 'pentatonic'], leadSynth: ['poly_saw', 'pluck_arp'], reverb: [0.14, 0.26], delay: [0.1, 0.22] },
      { style: 'Reggaeton', tempo: [90, 100], drums: ['reggaeton'], chords: ['minor', 'electro', 'phrygian'], bass: ['sub808', 'syncop'], bassSynth: 'sub_bass', chordSynth: ['warm_pad', 'poly_saw'], lead: ['riff', 'syncopated', 'hook'], leadSynth: ['pluck_arp', 'poly_saw'], reverb: [0.16, 0.28], delay: [0.14, 0.26] },
      { style: 'Techno', tempo: [124, 136], drums: ['techno'], chords: ['phrygian', 'minor', 'electro'], bass: ['offbeat', 'rolling'], bassSynth: 'acid_303', chordSynth: ['warm_pad', 'poly_saw'], lead: ['riff', 'arpeggio'], leadSynth: ['acid_303', 'pluck_arp'], reverb: [0.18, 0.32], delay: [0.2, 0.36] },
      { style: 'Afrobeat', tempo: [104, 116], drums: ['afrobeat'], chords: ['mixolydian', 'dorian', 'standard'], bass: ['syncop', 'octave'], bassSynth: 'sub_bass', chordSynth: ['fm_epiano', 'poly_saw'], lead: ['pentatonic', 'syncopated', 'riff'], leadSynth: ['pluck_arp', 'fm_bell'], reverb: [0.16, 0.3], delay: [0.14, 0.26] },
      { style: 'Chiptune', tempo: [124, 150], drums: ['house', 'breakbeat'], chords: ['arpeggio', 'standard', 'electro'], bass: ['octave', 'rolling', 'quarter'], bassSynth: 'chiptune', chordSynth: ['chiptune'], lead: ['flowing', 'hook', 'arpeggio'], leadSynth: ['chiptune'], reverb: [0.06, 0.16], delay: [0.08, 0.18] },
    ];
    const pick = pickOf;
    const between = randInt;
    const profile = pick(profiles);
    const titleStarts = ['Velvet', 'Neon', 'Midnight', 'Golden', 'Quiet', 'Electric', 'Dreaming', 'Afterglow', 'Paper', 'Crimson', 'Lunar', 'Hollow', 'Amber', 'Static', 'Glass'];
    const titleEnds = ['Motion', 'Skies', 'Echoes', 'Drift', 'Signal', 'Tides', 'Bloom', 'Run', 'Orbit', 'Garden', 'Machine', 'Hours', 'Lines', 'Wave', 'Mirage'];
    const tracks = [];
    const bpm = between(profile.tempo[0], profile.tempo[1]);
    const progression = makeProgression(pick(profile.chords), 8);

    if (profile.drums) {
      tracks.push(createTrack('drums_808', `${profile.style.toUpperCase()} DRUMS`, TRACK_COLORS[0], {
        volume: 0.78,
        clips: splitIntoClips('Groove', makeRandomDrumLoop(pick(profile.drums), 8)),
      }));
    }

    const chordSynth = pick(profile.chordSynth);
    const leadSynth = pick(profile.leadSynth);
    const chordNotes = renderChords(progression);
    const bassNotes = renderBass(progression, pick(profile.bass));
    const leadNotes = renderMelody(progression, pick(profile.lead));

    tracks.push(
      createTrack(profile.bassSynth, 'ROOT BASS', TRACK_COLORS[3], {
        volume: profile.bassSynth === 'sub_bass' ? 0.78 : 0.68,
        reverbSend: 0.06,
        delaySend: 0.08,
        clips: splitIntoClips('Bassline', bassNotes),
      }),
      createTrack(chordSynth, 'CHORD BED', TRACK_COLORS[6], {
        volume: chordSynth === 'warm_pad' ? 0.5 : 0.66,
        reverbSend: profile.style === 'Ambient' ? 0.68 : 0.32,
        delaySend: 0.18,
        clips: splitIntoClips('Harmony', chordNotes),
      }),
      createTrack(leadSynth, 'TOPLINE', TRACK_COLORS[4], {
        volume: leadSynth === 'fm_bell' ? 0.42 : 0.56,
        reverbSend: profile.style === 'Ambient' ? 0.72 : 0.24,
        delaySend: 0.2,
        clips: splitIntoClips('Melody', leadNotes),
      })
    );

    if (chance(0.55)) {
      tracks.push(createTrack(pick(['pluck_arp', 'fm_bell', 'poly_saw']), 'ARP TEXTURE', TRACK_COLORS[5], {
        volume: 0.34,
        pan: pick([-0.4, 0.4]),
        reverbSend: 0.36,
        delaySend: 0.3,
        clips: splitIntoClips('Arp', renderChords(progression, pick(['arp', 'arpPing']))),
      }));
    }

    const beat = 60 / bpm;
    return {
      version: 1,
      title: `${pick(titleStarts)} ${pick(titleEnds)}`,
      artist: '',
      bpm,
      bars: 8,
      metronome: false,
      loop: true,
      masterVolume: 0.85,
      reverbMix: between(Math.round(profile.reverb[0] * 100), Math.round(profile.reverb[1] * 100)) / 100,
      delayMix: between(Math.round(profile.delay[0] * 100), Math.round(profile.delay[1] * 100)) / 100,
      delayTime: clamp(Math.round(beat * pick([0.5, 0.75, 1]) * 1000) / 1000, 0.15, 0.6),
      delayFeedback: 0.2 + Math.random() * 0.2,
      masterFxChain: [],
      tracks,
    };
  }

  /* ---------------------------------------------------------
     State (Default to Empty Project if no autosave)
     --------------------------------------------------------- */
  let project = loadAutosave() || createTemplate('empty');
  let selectedTrackId = project.tracks[0]?.id || null;
  let selectedClipId = project.tracks[0]?.clips[0]?.id || null;
  let selectedMixerFxTarget = 'master';
  const mixerMeterModes = new Map();
  let newTrackKind = 'instrument';
  let activeDetailTab = 'editor';
  let forcePianoRoll = false;
  let editorSnap = 1;
  const FREE_SNAP = 0.05;
  let qwertyEnabled = true;

  let isPlaying = false;
  let currentStep = 0;
  let schedulerTimer = null;
  let nextNoteTime = 0;
  let rafId = null;
  let isOpen = false;
  let uiBuilt = false;
  let tapTimes = [];

  /* ---------------------------------------------------------
     Web Audio Synthesis & Bus Engine
     --------------------------------------------------------- */
  let liveCtx = null;
  let liveBus = null;
  let liveAnalyserL = null;
  let liveAnalyserR = null;
  const noiseBufferCache = new WeakMap();
  const reverbBufferCache = new WeakMap();

  function isTrackAudible(trk) {
    const anySolo = project.tracks.some(t => t.solo);
    return anySolo ? (trk.solo && !trk.mute) : !trk.mute;
  }

  function getActiveTracks() {
    return project.tracks.filter(isTrackAudible);
  }

  function getNoiseBuffer(ctx) {
    if (noiseBufferCache.has(ctx)) return noiseBufferCache.get(ctx);
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noiseBufferCache.set(ctx, buf);
    return buf;
  }

  function getReverbBuffer(ctx) {
    return getReverbBufferForDuration(ctx, 1.9);
  }

  function getReverbBufferForDuration(ctx, duration) {
    const safeDuration = clamp(Math.round((Number(duration) || 1.9) * 10) / 10, 0.4, 4);
    let cache = reverbBufferCache.get(ctx);
    if (!cache) {
      cache = new Map();
      reverbBufferCache.set(ctx, cache);
    }
    const key = safeDuration.toFixed(1);
    if (cache.has(key)) return cache.get(key);
    const len = Math.floor(ctx.sampleRate * safeDuration);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, 2.6) * (1 - Math.exp(-i / (ctx.sampleRate * 0.012)));
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    cache.set(key, buf);
    return buf;
  }

  function createEffectProcessor(ctx, effect) {
    if (effect.type === 'reverb') {
      const input = ctx.createGain();
      const dry = ctx.createGain();
      const convolver = ctx.createConvolver();
      const wet = ctx.createGain();
      const output = ctx.createGain();
      const mix = clamp(effect.mix ?? 0.3, 0, 1);
      convolver.buffer = getReverbBufferForDuration(ctx, effect.decay);
      dry.gain.value = 1 - mix;
      wet.gain.value = mix;
      input.connect(dry);
      dry.connect(output);
      input.connect(convolver);
      convolver.connect(wet);
      wet.connect(output);
      return { id: effect.id, type: effect.type, input, output, dry, wet };
    }

    if (effect.type === 'delay') {
      const input = ctx.createGain();
      const output = ctx.createGain();
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const delay = ctx.createDelay(1);
      const feedback = ctx.createGain();
      input.connect(dry);
      dry.connect(output);
      input.connect(delay);
      delay.connect(wet);
      wet.connect(output);
      delay.connect(feedback);
      feedback.connect(delay);
      return { id: effect.id, type: effect.type, input, output, dry, wet, delay, feedback };
    }

    if (effect.type === 'parametricEq') {
      const filters = EQ_BANDS.map(band => {
        const filter = ctx.createBiquadFilter();
        filter.type = band.type;
        return filter;
      });
      filters.forEach((filter, i) => { if (i) filters[i - 1].connect(filter); });
      return { id: effect.id, type: effect.type, input: filters[0], output: filters[filters.length - 1], filters };
    }

    if (effect.type === 'distortion' || effect.type === 'saturation') {
      const input = ctx.createGain();
      const output = ctx.createGain();
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const drive = ctx.createGain();
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(4096);
      for (let i = 0; i < curve.length; i++) {
        const x = i * 2 / (curve.length - 1) - 1;
        curve[i] = effect.type === 'distortion'
          ? clamp(x * 2, -1, 1)
          : Math.tanh(x * 2) / Math.tanh(2);
      }
      shaper.curve = curve;
      shaper.oversample = '2x';
      input.connect(dry);
      dry.connect(output);
      input.connect(drive);
      drive.connect(shaper);
      shaper.connect(wet);
      wet.connect(output);
      return { id: effect.id, type: effect.type, input, output, dry, wet, drive };
    }

    if (effect.type === 'phaserFlanger') {
      const input = ctx.createGain();
      const output = ctx.createGain();
      const dry = ctx.createGain();
      const phaseWet = ctx.createGain();
      const phaseFeedback = ctx.createGain();
      const phaseFeedbackDelay = ctx.createDelay(0.01);
      phaseFeedbackDelay.delayTime.value = 1 / ctx.sampleRate;
      const flangerWet = ctx.createGain();
      const flangerFeedback = ctx.createGain();
      const delay = ctx.createDelay(0.05);
      const lfo = ctx.createOscillator();
      const delayDepth = ctx.createGain();
      const stages = [350, 700, 1400, 2800].map(frequency => {
        const filter = ctx.createBiquadFilter();
        filter.type = 'allpass';
        filter.frequency.value = frequency;
        filter.Q.value = 0.7;
        const depth = ctx.createGain();
        lfo.connect(depth);
        depth.connect(filter.frequency);
        return { filter, depth, frequency };
      });
      delay.delayTime.value = 0.006;
      lfo.connect(delayDepth);
      delayDepth.connect(delay.delayTime);
      input.connect(dry);
      dry.connect(output);
      input.connect(stages[0].filter);
      for (let i = 0; i < stages.length - 1; i++) stages[i].filter.connect(stages[i + 1].filter);
      const lastStage = stages[stages.length - 1].filter;
      lastStage.connect(phaseWet);
      phaseWet.connect(output);
      lastStage.connect(phaseFeedback);
      phaseFeedback.connect(phaseFeedbackDelay);
      phaseFeedbackDelay.connect(stages[0].filter);
      input.connect(delay);
      delay.connect(flangerWet);
      flangerWet.connect(output);
      delay.connect(flangerFeedback);
      flangerFeedback.connect(delay);
      lfo.start();
      return { id: effect.id, type: effect.type, input, output, dry, phaseWet, phaseFeedback, flangerWet, flangerFeedback, lfo, delayDepth, stages };
    }

    if (effect.type === 'stereoWidener') {
      const input = ctx.createGain();
      const splitter = ctx.createChannelSplitter(2);
      const merger = ctx.createChannelMerger(2);
      const mid = ctx.createGain();
      const side = ctx.createGain();
      const leftSideInput = ctx.createGain();
      const rightSideInput = ctx.createGain();
      const leftMid = ctx.createGain();
      const rightMid = ctx.createGain();
      const leftSide = ctx.createGain();
      const rightSide = ctx.createGain();
      const decorrelationFilter = ctx.createBiquadFilter();
      decorrelationFilter.type = 'highpass';
      decorrelationFilter.frequency.value = 700;
      const decorrelationDelay = ctx.createDelay(0.02);
      decorrelationDelay.delayTime.value = 0.01;
      const directSide = ctx.createGain();
      directSide.gain.value = -0.25;
      const delayedSide = ctx.createGain();
      delayedSide.gain.value = 0.25;
      const stereoizeGain = ctx.createGain();

      input.connect(splitter);
      splitter.connect(mid, 0);
      splitter.connect(mid, 1);
      splitter.connect(leftSideInput, 0);
      splitter.connect(rightSideInput, 1);
      mid.gain.value = 0.5;
      leftSideInput.gain.value = 0.5;
      rightSideInput.gain.value = -0.5;
      leftSideInput.connect(side);
      rightSideInput.connect(side);
      mid.connect(leftMid);
      mid.connect(rightMid);
      side.connect(leftSide);
      side.connect(rightSide);
      mid.connect(decorrelationFilter);
      decorrelationFilter.connect(directSide);
      decorrelationFilter.connect(decorrelationDelay);
      directSide.connect(stereoizeGain);
      decorrelationDelay.connect(delayedSide);
      delayedSide.connect(stereoizeGain);
      stereoizeGain.connect(side);
      leftMid.connect(merger, 0, 0);
      leftSide.connect(merger, 0, 0);
      rightMid.connect(merger, 0, 1);
      rightSide.connect(merger, 0, 1);

      const width = clamp(effect.width ?? 1.25, 0, 2);
      leftMid.gain.value = 1;
      rightMid.gain.value = 1;
      leftSide.gain.value = width;
      rightSide.gain.value = -width;
      stereoizeGain.gain.value = effect.stereoize ? 1 : 0;
      const analyser = createStereoAnalyserPair(ctx, merger, 512);
      return { id: effect.id, type: effect.type, input, output: merger, leftSide, rightSide, stereoizeGain, analyser,
        scopeLeft: new Float32Array(512), scopeRight: new Float32Array(512) };
    }

    const compressor = ctx.createDynamicsCompressor();
    if (effect.type === 'limiter') {
      compressor.threshold.value = clamp(effect.threshold ?? -1, -12, 0);
      compressor.knee.value = 0;
      compressor.ratio.value = 20;
      compressor.attack.value = 0.001;
      compressor.release.value = clamp(effect.release ?? 0.05, 0.01, 0.25);
    } else {
      compressor.threshold.value = clamp(effect.threshold ?? -24, -60, 0);
      compressor.knee.value = 12;
      compressor.ratio.value = clamp(effect.ratio ?? 4, 1, 20);
      compressor.attack.value = clamp(effect.attack ?? 0.01, 0.001, 0.1);
      compressor.release.value = clamp(effect.release ?? 0.18, 0.01, 1);
    }
    if (effect.type === 'compressor') {
      const makeupGain = ctx.createGain();
      makeupGain.gain.value = Math.pow(10, clamp(effect.makeup ?? 0, 0, 24) / 20);
      compressor.connect(makeupGain);
      return { id: effect.id, type: effect.type, input: compressor, output: makeupGain, compressor, makeupGain };
    }
    return { id: effect.id, type: effect.type, input: compressor, output: compressor, compressor };
  }

  function connectEffectChain(ctx, source, effects) {
    let output = source;
    const processors = [];
    (Array.isArray(effects) ? effects : []).forEach(effect => {
      if (!effect || !Object.prototype.hasOwnProperty.call(EFFECT_DEFINITIONS, effect.type)) return;
      const processor = createEffectProcessor(ctx, effect);
      syncEffectChain([processor], [effect], ctx.currentTime, true);
      output.connect(processor.input);
      output = processor.output;
      processors.push(processor);
    });
    return { output, processors };
  }

  function syncEffectChain(processors, effects, time, immediate = false) {
    processors.forEach(processor => {
      const effect = effects.find(item => item.id === processor.id && item.type === processor.type);
      if (!effect) return;
      const setParam = (param, value) => {
        if (immediate) param.value = value;
        else param.setTargetAtTime(value, time, 0.02);
      };
      if (processor.type === 'parametricEq') {
        processor.filters.forEach((filter, i) => {
          const n = i + 1;
          setParam(filter.frequency, eqPosToFreq(effect[`f${n}`] ?? EQ_DEFINITION.defaults[`f${n}`]));
          setParam(filter.gain, clamp(effect[`g${n}`] ?? 0, -18, 18));
          setParam(filter.Q, clamp(effect[`q${n}`] ?? EQ_BANDS[i].q, 0.2, 10));
        });
      } else if (processor.type === 'reverb') {
        const mix = clamp(effect.mix ?? 0.3, 0, 1);
        setParam(processor.dry.gain, 1 - mix);
        setParam(processor.wet.gain, mix);
      } else if (processor.type === 'delay') {
        const mix = clamp(effect.mix ?? 0.3, 0, 1);
        setParam(processor.dry.gain, 1 - mix);
        setParam(processor.wet.gain, mix);
        setParam(processor.delay.delayTime, clamp(effect.time ?? 0.3, 0.02, 1));
        setParam(processor.feedback.gain, clamp(effect.feedback ?? 0.35, 0, 0.75));
      } else if (processor.type === 'distortion' || processor.type === 'saturation') {
        const mix = clamp(effect.mix ?? 0.5, 0, 1);
        setParam(processor.dry.gain, 1 - mix);
        setParam(processor.wet.gain, mix);
        setParam(processor.drive.gain, Math.pow(10, clamp(effect.drive ?? 6, 0, 24) / 20));
      } else if (processor.type === 'phaserFlanger') {
        const mix = clamp(effect.mix ?? 0.36, 0, 1);
        const depth = clamp(effect.depth ?? 0.6, 0, 1);
        const feedback = clamp(effect.feedback ?? 0.25, 0, 0.75) * 0.72;
        setParam(processor.dry.gain, 1 - mix);
        setParam(processor.phaseWet.gain, mix * 0.5);
        setParam(processor.flangerWet.gain, mix * 0.5);
        setParam(processor.phaseFeedback.gain, feedback);
        setParam(processor.flangerFeedback.gain, feedback);
        setParam(processor.lfo.frequency, clamp(effect.rate ?? 0.4, 0.1, 5));
        setParam(processor.delayDepth.gain, depth * 0.0045);
        processor.stages.forEach(stage => setParam(stage.depth.gain, stage.frequency * depth * 0.45));
      } else if (processor.type === 'stereoWidener') {
        const width = clamp(effect.width ?? 1.25, 0, 2);
        setParam(processor.leftSide.gain, width);
        setParam(processor.rightSide.gain, -width);
        setParam(processor.stereoizeGain.gain, effect.stereoize ? 1 : 0);
      } else if (processor.type === 'limiter') {
        setParam(processor.compressor.threshold, clamp(effect.threshold ?? -1, -12, 0));
        setParam(processor.compressor.release, clamp(effect.release ?? 0.05, 0.01, 0.25));
      } else {
        setParam(processor.compressor.threshold, clamp(effect.threshold ?? -24, -60, 0));
        setParam(processor.compressor.ratio, clamp(effect.ratio ?? 4, 1, 20));
        setParam(processor.compressor.attack, clamp(effect.attack ?? 0.01, 0.001, 0.1));
        setParam(processor.compressor.release, clamp(effect.release ?? 0.18, 0.01, 1));
        setParam(processor.makeupGain.gain, Math.pow(10, clamp(effect.makeup ?? 0, 0, 24) / 20));
      }
    });
  }

  function createStereoAnalyserPair(ctx, source, fftSize) {
    if (typeof ctx.createAnalyser !== 'function' || typeof ctx.createChannelSplitter !== 'function') return null;
    const splitter = ctx.createChannelSplitter(2);
    const left = ctx.createAnalyser();
    const right = ctx.createAnalyser();
    left.fftSize = fftSize;
    right.fftSize = fftSize;
    source.connect(splitter);
    splitter.connect(left, 0);
    splitter.connect(right, 1);
    return { left, right };
  }

  function makeDriveCurve(amount) {
    const k = amount * 50;
    const n = 256;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = k <= 0.01 ? x : ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    return curve;
  }

  function createAudioBus(ctx, proj) {
    const masterGain = ctx.createGain();
    masterGain.gain.value = clamp(proj.masterVolume ?? 0.85, 0, 1.2);

    const masterInput = ctx.createGain();
    const masterPreMeterGain = ctx.createGain();
    masterPreMeterGain.gain.value = masterGain.gain.value;
    masterInput.connect(masterPreMeterGain);
    const masterPreAnalyser = createStereoAnalyserPair(ctx, masterPreMeterGain, 256);

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2.5;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    const masterFx = connectEffectChain(ctx, masterInput, proj.masterFxChain || []);
    masterFx.output.connect(limiter);

    const reverbIn = ctx.createGain();
    const convolver = ctx.createConvolver();
    convolver.buffer = getReverbBuffer(ctx);
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = clamp(proj.reverbMix ?? 0.25, 0, 1);
    reverbIn.connect(convolver);
    convolver.connect(reverbWet);
    reverbWet.connect(masterInput);

    const delayIn = ctx.createGain();
    const delayNode = ctx.createDelay(2.0);
    delayNode.delayTime.value = clamp(proj.delayTime ?? 0.375, 0.02, 1.5);
    const delayFb = ctx.createGain();
    delayFb.gain.value = clamp(proj.delayFeedback ?? 0.38, 0, 0.85);
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 4200;
    const delayWet = ctx.createGain();
    delayWet.gain.value = clamp(proj.delayMix ?? 0.18, 0, 1);

    delayIn.connect(delayNode);
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFb);
    delayFb.connect(delayNode);
    delayFilter.connect(delayWet);
    delayWet.connect(masterInput);

    limiter.connect(masterGain);
    masterGain.connect(ctx.destination);

    const masterPostAnalyser = createStereoAnalyserPair(ctx, masterGain, 256);

    const trackBuses = new Map();
    for (const trk of proj.tracks) {
      const input = ctx.createGain();
      const eqLow = ctx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = 200;
      eqLow.gain.value = clamp(trk.eqLow ?? 0, -12, 12);

      const eqHigh = ctx.createBiquadFilter();
      eqHigh.type = 'highshelf';
      eqHigh.frequency.value = 3500;
      eqHigh.gain.value = clamp(trk.eqHigh ?? 0, -12, 12);

      const panner = ctx.createStereoPanner();
      panner.pan.value = clamp(trk.pan ?? 0, -1, 1);

      const fader = ctx.createGain();
      fader.gain.value = isTrackAudible(trk) ? clamp(trk.volume ?? 0.8, 0, 1.2) : 0;
      const preMeterGain = ctx.createGain();
      preMeterGain.gain.value = fader.gain.value;
      panner.connect(preMeterGain);
      const preAnalyser = createStereoAnalyserPair(ctx, preMeterGain, 128);
      const postAnalyser = createStereoAnalyserPair(ctx, fader, 128);
      const trackFx = connectEffectChain(ctx, panner, trk.fxChain || []);

      const revSend = ctx.createGain();
      revSend.gain.value = clamp(trk.reverbSend ?? 0.2, 0, 1);

      const delSend = ctx.createGain();
      delSend.gain.value = clamp(trk.delaySend ?? 0.15, 0, 1);

      input.connect(eqLow);
      eqLow.connect(eqHigh);
      eqHigh.connect(panner);
      trackFx.output.connect(fader);
      fader.connect(masterInput);
      fader.connect(revSend);
      fader.connect(delSend);
      revSend.connect(reverbIn);
      delSend.connect(delayIn);

      trackBuses.set(trk.id, { input, eqLow, eqHigh, panner, fader, preMeterGain, preAnalyser, postAnalyser, revSend, delSend, fxProcessors: trackFx.processors });
    }

    return { masterGain, masterInput, masterPreMeterGain, masterPreAnalyser, masterPostAnalyser, limiter, masterFxProcessors: masterFx.processors, reverbWet, delayNode, delayFb, delayWet, trackBuses };
  }

  function ensureLiveAudio() {
    if (!liveCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      liveCtx = new AC();
    }
    if (liveCtx.state === 'suspended') {
      liveCtx.resume().catch(() => {});
    }
    if (!liveBus) {
      liveBus = createAudioBus(liveCtx, project);
      liveAnalyserL = liveBus.masterPostAnalyser ? liveBus.masterPostAnalyser.left : null;
      liveAnalyserR = liveBus.masterPostAnalyser ? liveBus.masterPostAnalyser.right : null;
    }
    return liveCtx;
  }

  function rebuildLiveBus() {
    if (!liveCtx) return;
    if (liveBus) {
      disposeLiveBus();
    }
    liveBus = createAudioBus(liveCtx, project);
    liveAnalyserL = liveBus.masterPostAnalyser ? liveBus.masterPostAnalyser.left : null;
    liveAnalyserR = liveBus.masterPostAnalyser ? liveBus.masterPostAnalyser.right : null;
  }

  function disposeLiveBus() {
    if (!liveBus) return;
    const oldBus = liveBus;
    const ctx = liveCtx;
    const processors = [...oldBus.masterFxProcessors];
    oldBus.trackBuses.forEach(bus => processors.push(...bus.fxProcessors));
    liveBus = null;
    liveAnalyserL = null;
    liveAnalyserR = null;
    const fadeSeconds = 0.3;
    const now = ctx.currentTime;
    // Fade the old bus out instead of cutting it so sounding notes and tails don't click.
    oldBus.masterGain.gain.cancelScheduledValues(now);
    oldBus.masterGain.gain.setValueAtTime(oldBus.masterGain.gain.value, now);
    oldBus.masterGain.gain.linearRampToValueAtTime(0, now + fadeSeconds);
    setTimeout(() => {
      processors.forEach(processor => {
        if (processor.lfo) { try { processor.lfo.stop(); } catch { /* already stopped */ } }
      });
      oldBus.masterGain.disconnect();
    }, fadeSeconds * 1000 + 100);
  }

  function syncLiveBusParams() {
    if (!liveBus || !liveCtx) return;
    const t = liveCtx.currentTime;
    liveBus.masterGain.gain.setTargetAtTime(clamp(project.masterVolume ?? 0.85, 0, 1.2), t, 0.015);
    liveBus.masterPreMeterGain.gain.setTargetAtTime(clamp(project.masterVolume ?? 0.85, 0, 1.2), t, 0.015);
    liveBus.reverbWet.gain.setTargetAtTime(clamp(project.reverbMix ?? 0.25, 0, 1), t, 0.02);
    liveBus.delayWet.gain.setTargetAtTime(clamp(project.delayMix ?? 0.18, 0, 1), t, 0.02);
    liveBus.delayNode.delayTime.setTargetAtTime(clamp(project.delayTime ?? 0.375, 0.02, 1.5), t, 0.02);
    liveBus.delayFb.gain.setTargetAtTime(clamp(project.delayFeedback ?? 0.38, 0, 0.85), t, 0.02);
    syncEffectChain(liveBus.masterFxProcessors, project.masterFxChain || [], t);

    for (const trk of project.tracks) {
      const tb = liveBus.trackBuses.get(trk.id);
      if (!tb) continue;
      const audibleVol = isTrackAudible(trk) ? clamp(trk.volume ?? 0.8, 0, 1.2) : 0;
      tb.fader.gain.setTargetAtTime(audibleVol, t, 0.01);
      tb.preMeterGain.gain.setTargetAtTime(audibleVol, t, 0.01);
      tb.panner.pan.setTargetAtTime(clamp(trk.pan ?? 0, -1, 1), t, 0.015);
      tb.eqLow.gain.setTargetAtTime(clamp(trk.eqLow ?? 0, -12, 12), t, 0.02);
      tb.eqHigh.gain.setTargetAtTime(clamp(trk.eqHigh ?? 0, -12, 12), t, 0.02);
      tb.revSend.gain.setTargetAtTime(clamp(trk.reverbSend ?? 0.2, 0, 1), t, 0.02);
      tb.delSend.gain.setTargetAtTime(clamp(trk.delaySend ?? 0.15, 0, 1), t, 0.02);
      syncEffectChain(tb.fxProcessors, trk.fxChain || [], t);
    }
  }

  /* ---------------------------------------------------------
     Drum kits & audio samples (assets + IndexedDB)
     --------------------------------------------------------- */
  const KIT_BASE = 'assets/sounds/daw/kits/';
  const SAMPLE_BASE = 'assets/sounds/daw/samples/';
  const KIT_FILES = { 36: 'kick', 38: 'snare', 39: 'clap', 42: 'chhat', 46: 'ohhat', 45: 'tom', 37: 'rim', 49: 'crash' };
  const SAMPLE_DB = 'mnsx_daw_samples';
  const AUDIO_EXTENSIONS = /\.(wav|mp3|ogg|oga|flac|m4a|aac|webm)$/i;
  let availableKits = [];
  let kitsLoaded = false;
  let userSamples = [];
  let samplesLoaded = false;
  let sampleSearch = '';
  const kitBuffers = new Map();
  const sampleBuffers = new Map();
  let decodeCtx = null;

  function decodeAudio(arrayBuffer) {
    if (!decodeCtx) {
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      decodeCtx = new OAC(1, 1, 44100);
    }
    return decodeCtx.decodeAudioData(arrayBuffer.slice(0));
  }

  async function discoverKitNames() {
    const names = new Set();
    try {
      const response = await fetch(`${KIT_BASE}list.json`, { cache: 'no-cache' });
      if (response.ok) (await response.json()).forEach(name => names.add(String(name)));
    } catch { /* optional manifest */ }
    try {
      const response = await fetch(KIT_BASE);
      if (response.ok && (response.headers.get('content-type') || '').includes('text/html')) {
        const html = await response.text();
        for (const match of html.matchAll(/href="(?:[^"]*\/)?([^"\/?#]+)\/"/g)) {
          const name = decodeURIComponent(match[1]);
          if (name !== '..' && name !== '.') names.add(name);
        }
      }
    } catch { /* directory listing not available */ }
    return [...names];
  }

  // A kit is only valid when every percussion file exists and decodes.
  async function loadKitBuffers(name) {
    const buffers = new Map();
    for (const [pitch, file] of Object.entries(KIT_FILES)) {
      const response = await fetch(`${KIT_BASE}${encodeURIComponent(name)}/${file}.wav`);
      if (!response.ok) return null;
      buffers.set(Number(pitch), await decodeAudio(await response.arrayBuffer()));
    }
    return buffers;
  }

  async function loadKits() {
    const names = await discoverKitNames();
    const loaded = await Promise.all(names.map(async name => {
      try {
        const buffers = await loadKitBuffers(name);
        return buffers ? { id: name, name: name.toUpperCase(), buffers } : null;
      } catch {
        return null;
      }
    }));
    availableKits = loaded.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    availableKits.forEach(kit => kitBuffers.set(kit.id, kit.buffers));
    kitsLoaded = true;
    refreshRackIfVisible();
  }

  function openSampleDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(SAMPLE_DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('samples', { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function sampleStore(mode, action) {
    const db = await openSampleDb();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('samples', mode);
      const request = action(transaction.objectStore('samples'));
      transaction.oncomplete = () => { db.close(); resolve(request ? request.result : undefined); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
    });
  }

  async function loadSamples() {
    const list = [];
    try {
      const records = await sampleStore('readonly', store => store.getAll());
      records.forEach(record => list.push({ id: record.id, name: record.name, user: true }));
    } catch { /* storage unavailable */ }
    try {
      const response = await fetch(`${SAMPLE_BASE}list.json`, { cache: 'no-cache' });
      if (response.ok) {
        (await response.json()).forEach(file => {
          if (typeof file === 'string' && AUDIO_EXTENSIONS.test(file)) list.push({ id: `asset:${file}`, name: file, user: false });
        });
      }
    } catch { /* optional manifest */ }
    userSamples = list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    samplesLoaded = true;
    refreshRackIfVisible();
  }

  async function ensureSampleBuffer(id) {
    if (!id) return null;
    if (sampleBuffers.has(id)) return sampleBuffers.get(id);
    let data = null;
    if (id.startsWith('asset:')) {
      const response = await fetch(`${SAMPLE_BASE}${encodeURIComponent(id.slice(6))}`);
      if (response.ok) data = await response.arrayBuffer();
    } else {
      const record = await sampleStore('readonly', store => store.get(id));
      if (record) data = await record.data.arrayBuffer();
    }
    if (!data) return null;
    const buffer = await decodeAudio(data);
    sampleBuffers.set(id, buffer);
    return buffer;
  }

  async function addSampleFiles(files) {
    let added = 0;
    for (const file of files) {
      if (!(file.type.startsWith('audio/') || AUDIO_EXTENSIONS.test(file.name))) continue;
      try {
        const buffer = await decodeAudio(await file.arrayBuffer());
        const id = uid('smp');
        await sampleStore('readwrite', store => store.put({ id, name: file.name, data: file }));
        sampleBuffers.set(id, buffer);
        userSamples.push({ id, name: file.name, user: true });
        added++;
      } catch {
        showToast(`Could not read "${file.name}".`);
      }
    }
    userSamples.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (added) showToast(`Added ${added} sample${added > 1 ? 's' : ''}.`);
    refreshRackIfVisible();
  }

  async function deleteSample(id) {
    try { await sampleStore('readwrite', store => store.delete(id)); } catch { /* ignore */ }
    sampleBuffers.delete(id);
    userSamples = userSamples.filter(sample => sample.id !== id);
    project.tracks.forEach(trk => {
      if (trk.sampleId === id) trk.sampleId = null;
      trk.clips.forEach(clip => { if (clip.sampleId === id) clip.sampleId = null; });
    });
    saveAutosave();
    renderArrangement();
    refreshRackIfVisible();
  }

  function sampleNameOf(id) {
    return userSamples.find(sample => sample.id === id)?.name || null;
  }

  function clipSampleId(trk, clip) {
    return (clip && clip.sampleId) || trk.sampleId || null;
  }

  function trackSourceLabel(trk) {
    if (trk.kind === 'audio') return 'AUDIO CLIPS';
    if (trk.kind === 'drum') return availableKits.find(kit => kit.id === trk.kitId)?.name || 'SYNTH 808';
    return SYNTH_PRESETS[trk.presetId]?.name || trk.presetId;
  }

  function preloadAssets() {
    const ids = new Set();
    project.tracks.filter(trk => trk.kind === 'audio').forEach(trk => {
      trk.clips.forEach(clip => { const id = clipSampleId(trk, clip); if (id) ids.add(id); });
    });
    return Promise.all([...ids].map(id => ensureSampleBuffer(id).catch(() => null)));
  }

  function refreshRackIfVisible() {
    if (isOpen && activeDetailTab === 'synth' && typeof renderSynthRack === 'function' && els && els.detailBody) renderSynthRack();
  }

  function playBuffer(ctx, dest, buffer, when, gainValue, maxDuration) {
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = gainValue;
    source.connect(gain);
    gain.connect(dest);
    const duration = maxDuration ? Math.min(buffer.duration, maxDuration) : buffer.duration;
    if (maxDuration && maxDuration < buffer.duration) {
      gain.gain.setValueAtTime(gainValue, when + duration - 0.02);
      gain.gain.linearRampToValueAtTime(0, when + duration);
    }
    source.start(when, 0, duration);
    return source;
  }

  function scheduleAudioClip(ctx, dest, track, clip, when, stepDurationSec) {
    const sampleId = clipSampleId(track, clip);
    const buffer = sampleId && sampleBuffers.get(sampleId);
    if (!buffer) return;
    playBuffer(ctx, dest, buffer, when, 1, clip.lengthBars * STEPS_PER_BAR * stepDurationSec);
  }

  function triggerDrumVoice(ctx, dest, pitch, vel, when) {
    const v = clamp(vel ?? 0.85, 0.05, 1);
    const noiseBuf = getNoiseBuffer(ctx);

    if (pitch === 36) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, when);
      osc.frequency.exponentialRampToValueAtTime(48, when + 0.055);
      osc.frequency.exponentialRampToValueAtTime(36, when + 0.34);
      gain.gain.setValueAtTime(0.001, when);
      gain.gain.linearRampToValueAtTime(1.05 * v, when + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, when + 0.42);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(when);
      osc.stop(when + 0.45);
    } else if (pitch === 38) {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, when);
      osc.frequency.exponentialRampToValueAtTime(115, when + 0.1);
      oscGain.gain.setValueAtTime(0.6 * v, when);
      oscGain.gain.exponentialRampToValueAtTime(0.001, when + 0.14);
      osc.connect(oscGain);
      oscGain.connect(dest);
      osc.start(when);
      osc.stop(when + 0.15);

      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, when);
      bp.Q.value = 0.8;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.75 * v, when);
      nGain.gain.exponentialRampToValueAtTime(0.001, when + 0.2);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(dest);
      noise.start(when);
      noise.stop(when + 0.22);
    } else if (pitch === 39) {
      [0, 0.011, 0.022].forEach((offset, idx) => {
        const noise = ctx.createBufferSource();
        noise.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1350;
        bp.Q.value = 1.6;
        const g = ctx.createGain();
        const dur = idx === 2 ? 0.22 : 0.035;
        g.gain.setValueAtTime(0.55 * v, when + offset);
        g.gain.exponentialRampToValueAtTime(0.001, when + offset + dur);
        noise.connect(bp);
        bp.connect(g);
        g.connect(dest);
        noise.start(when + offset);
        noise.stop(when + offset + dur + 0.02);
      });
    } else if (pitch === 42 || pitch === 46) {
      const isOpen = pitch === 46;
      const dur = isOpen ? 0.38 : 0.065;
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.42 * v, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + dur);
      noise.connect(hp);
      hp.connect(g);
      g.connect(dest);
      noise.start(when);
      noise.stop(when + dur + 0.02);
    } else if (pitch === 45) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, when);
      osc.frequency.exponentialRampToValueAtTime(64, when + 0.22);
      g.gain.setValueAtTime(0.75 * v, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.26);
      osc.connect(g);
      g.connect(dest);
      osc.start(when);
      osc.stop(when + 0.28);
    } else if (pitch === 37) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(860, when);
      osc.frequency.exponentialRampToValueAtTime(420, when + 0.025);
      g.gain.setValueAtTime(0.55 * v, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.045);
      osc.connect(g);
      g.connect(dest);
      osc.start(when);
      osc.stop(when + 0.055);
    } else {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4800;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.45 * v, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 1.05);
      noise.connect(hp);
      hp.connect(g);
      g.connect(dest);
      noise.start(when);
      noise.stop(when + 1.1);
    }
  }

  function triggerSynthVoice(ctx, dest, track, pitch, vel, when, durationSec) {
    const p = track.synthParams || SYNTH_PRESETS.poly_saw.params;
    const freq = midiToFreq(pitch);
    const v = clamp(vel ?? 0.8, 0.05, 1) * 0.42;

    const attack = clamp(p.attack ?? 0.01, 0.002, 2.0);
    const decay = clamp(p.decay ?? 0.25, 0.01, 3.0);
    const sustain = clamp(p.sustain ?? 0.5, 0.0, 1.0);
    const release = clamp(p.release ?? 0.2, 0.01, 3.5);
    const holdEnd = Math.max(when + attack + 0.01, when + durationSec);
    const stopTime = holdEnd + release + 0.04;

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, when);
    amp.gain.linearRampToValueAtTime(v, when + attack);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0001, v * Math.max(sustain, 0.01)), when + attack + decay);
    amp.gain.setValueAtTime(Math.max(0.0001, v * Math.max(sustain, 0.01)), holdEnd);
    amp.gain.exponentialRampToValueAtTime(0.0001, holdEnd + release);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const baseCutoff = clamp(p.cutoff ?? 3000, 80, 18000);
    filter.Q.value = clamp(p.resonance ?? 1.5, 0.5, 20);
    filter.frequency.setValueAtTime(Math.min(18000, baseCutoff * 2.2), when);
    filter.frequency.exponentialRampToValueAtTime(baseCutoff, when + attack + decay);

    let postNode = filter;
    if ((p.drive ?? 0) > 0.02) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = makeDriveCurve(p.drive);
      shaper.oversample = '2x';
      filter.connect(shaper);
      postNode = shaper;
    }
    postNode.connect(amp);
    amp.connect(dest);

    const osc1 = ctx.createOscillator();
    osc1.type = p.waveform || 'sawtooth';
    osc1.frequency.setValueAtTime(freq, when);

    const detune = clamp(p.detune ?? 0, 0, 50);
    if (detune > 0) {
      osc1.detune.setValueAtTime(-detune, when);
      const osc2 = ctx.createOscillator();
      osc2.type = p.waveform || 'sawtooth';
      osc2.frequency.setValueAtTime(freq, when);
      osc2.detune.setValueAtTime(detune, when);
      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.65;
      osc2.connect(osc2Gain);
      osc2Gain.connect(filter);
      osc2.start(when);
      osc2.stop(stopTime);
    }

    if ((p.fmAmount ?? 0) > 1) {
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(freq * clamp(p.fmRatio ?? 2, 0.5, 8), when);
      modGain.gain.setValueAtTime(p.fmAmount, when);
      modGain.gain.exponentialRampToValueAtTime(Math.max(1, p.fmAmount * 0.12), when + decay + 0.1);
      mod.connect(modGain);
      modGain.connect(osc1.frequency);
      mod.start(when);
      mod.stop(stopTime);
    }

    osc1.connect(filter);
    osc1.start(when);
    osc1.stop(stopTime);
  }

  function triggerMetronome(ctx, dest, isDownbeat, when) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(isDownbeat ? 1568 : 1046, when);
    g.gain.setValueAtTime(isDownbeat ? 1.0 : 0.8, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.07);
    osc.connect(g);
    g.connect(dest);
    osc.start(when);
    osc.stop(when + 0.08);
  }

  function triggerTrackDrum(ctx, dest, track, pitch, vel, when) {
    const kit = track.kitId ? kitBuffers.get(track.kitId) : null;
    const buffer = kit && kit.get(pitch);
    if (buffer) playBuffer(ctx, dest, buffer, when, clamp(vel ?? 0.85, 0.05, 1) * 0.95);
    else triggerDrumVoice(ctx, dest, pitch, vel, when);
  }

  function scheduleTrackNote(ctx, trackBusInput, track, note, when, stepDurationSec) {
    if (track.kind === 'audio') return;
    if (track.isDrum) {
      triggerTrackDrum(ctx, trackBusInput, track, note.pitch, note.vel, when);
    } else {
      const dur = Math.max(0.04, (note.length || 1) * stepDurationSec);
      triggerSynthVoice(ctx, trackBusInput, track, note.pitch, note.vel, when, dur);
    }
  }

  function auditionNote(track, pitch, vel = 0.82, durSec = 0.28) {
    if (!track || track.kind === 'audio') return;
    const ctx = ensureLiveAudio();
    const tb = liveBus && liveBus.trackBuses.get(track.id);
    const dest = tb ? tb.input : liveCtx.destination;
    if (track.isDrum) {
      triggerTrackDrum(ctx, dest, track, pitch, vel, ctx.currentTime + 0.005);
    } else {
      triggerSynthVoice(ctx, dest, track, pitch, vel, ctx.currentTime + 0.005, durSec);
    }
  }

  async function auditionSample(track, clip) {
    const sampleId = clipSampleId(track, clip);
    if (!track || !sampleId) return;
    const ctx = ensureLiveAudio();
    const buffer = await ensureSampleBuffer(sampleId).catch(() => null);
    if (!buffer) return;
    const tb = liveBus && liveBus.trackBuses.get(track.id);
    playBuffer(ctx, tb ? tb.input : ctx.destination, buffer, ctx.currentTime + 0.005, 1, 4);
  }

  /* ---------------------------------------------------------
     Lookahead Live Scheduler
     --------------------------------------------------------- */
  function stepDurationSeconds() {
    return 60 / clamp(project.bpm || 120, 40, 240) / 4;
  }

  function scheduleStepRange(startStep, endStep, whenBase) {
    if (!liveBus) return;
    const stepDur = stepDurationSeconds();
    const activeTracks = getActiveTracks();

    const intStep = Math.floor(startStep);
    if (project.metronome && intStep >= startStep && intStep < endStep && intStep % 4 === 0) {
      triggerMetronome(liveCtx, liveBus.masterInput, intStep % 16 === 0, whenBase + (intStep - startStep) * stepDur);
    }

    for (const trk of activeTracks) {
      const tb = liveBus.trackBuses.get(trk.id);
      if (!tb) continue;
      for (const clip of trk.clips) {
        const clipStartStep = clip.startBar * STEPS_PER_BAR;
        const clipEndStep = (clip.startBar + clip.lengthBars) * STEPS_PER_BAR;
        if (endStep <= clipStartStep || startStep >= clipEndStep) continue;
        if (trk.kind === 'audio') {
          if (clipStartStep >= startStep && clipStartStep < endStep) {
            scheduleAudioClip(liveCtx, tb.input, trk, clip, whenBase + (clipStartStep - startStep) * stepDur, stepDur);
          }
          continue;
        }
        for (const note of clip.notes) {
          const absStep = clipStartStep + note.step;
          if (absStep >= startStep && absStep < endStep) {
            const subOffset = (absStep - startStep) * stepDur;
            scheduleTrackNote(liveCtx, tb.input, trk, note, whenBase + subOffset, stepDur);
          }
        }
      }
    }
  }

  function schedulerTick() {
    if (!isPlaying || !liveCtx) return;
    const totalSteps = songBars() * STEPS_PER_BAR;
    const lookahead = 0.12;
    while (nextNoteTime < liveCtx.currentTime + lookahead) {
      if (currentStep >= totalSteps) {
        if (project.loop) {
          currentStep = 0;
        } else {
          stopPlayback();
          return;
        }
      }
      const nextStep = Math.min(totalSteps, Math.floor(currentStep) + 1);
      const span = nextStep - currentStep;
      scheduleStepRange(currentStep, nextStep, nextNoteTime);
      nextNoteTime += span * stepDurationSeconds();
      currentStep = nextStep;
    }
  }

  function startPlayback() {
    if (isPlaying) return;
    const ctx = ensureLiveAudio();
    rebuildLiveBus();
    isPlaying = true;
    if (currentStep >= songBars() * STEPS_PER_BAR) currentStep = 0;
    nextNoteTime = ctx.currentTime + 0.04;
    schedulerTimer = setInterval(schedulerTick, 25);
    updateTransportUI();
    startVisualLoop();
  }

  function pausePlayback() {
    if (!isPlaying) return;
    isPlaying = false;
    clearInterval(schedulerTimer);
    schedulerTimer = null;
    updateTransportUI();
  }

  function stopPlayback() {
    isPlaying = false;
    clearInterval(schedulerTimer);
    schedulerTimer = null;
    currentStep = 0;
    rebuildLiveBus();
    updateTransportUI();
    updatePlayheads();
  }

  /* ---------------------------------------------------------
     Offline WAV Rendering & Export
     --------------------------------------------------------- */
  function encodeWav(audioBuffer) {
    const numCh = audioBuffer.numberOfChannels;
    const sampleRate = audioBuffer.sampleRate;
    const len = audioBuffer.length;
    const bytesPerSample = 2;
    const blockAlign = numCh * bytesPerSample;
    const dataSize = len * blockAlign;
    const buf = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buf);

    const writeStr = (off, s) => {
      for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numCh, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);

    const channels = [];
    for (let ch = 0; ch < numCh; ch++) channels.push(audioBuffer.getChannelData(ch));

    let offset = 44;
    for (let i = 0; i < len; i++) {
      for (let ch = 0; ch < numCh; ch++) {
        const s = Math.max(-1, Math.min(1, channels[ch][i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        offset += 2;
      }
    }
    return new Blob([buf], { type: 'audio/wav' });
  }

  async function renderProjectToWavBlob() {
    const sampleRate = 44100;
    const stepDur = stepDurationSeconds();
    const totalSteps = songBars() * STEPS_PER_BAR;
    const musicDuration = totalSteps * stepDur;
    const maxInsertedReverb = [project.masterFxChain, ...project.tracks.map(trk => trk.fxChain || [])]
      .reduce((maxTail, chain) => chain.reduce((tail, effect) => (
        effect.type === 'reverb' ? Math.max(tail, clamp(effect.decay ?? 1.9, 0.4, 4)) : tail
      ), maxTail), 0);
    const delayTail = chain => chain.reduce((total, effect) => {
      if (effect.type !== 'delay' || (effect.mix ?? 0.3) <= 0) return total;
      const feedback = clamp(effect.feedback ?? 0.35, 0, 0.75);
      const repeats = feedback > 0 ? 1 + Math.ceil(Math.log(0.001) / Math.log(feedback)) : 1;
      return total + clamp(effect.time ?? 0.3, 0.02, 1) * repeats;
    }, 0);
    const trackDelayTail = project.tracks.reduce((max, trk) => Math.max(max, delayTail(trk.fxChain || [])), 0);
    const tailSeconds = Math.max(1.8, maxInsertedReverb + 0.2) + trackDelayTail + delayTail(project.masterFxChain || []);
    const totalFrames = Math.ceil((musicDuration + tailSeconds) * sampleRate);

    await preloadAssets();
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const offCtx = new OAC(2, totalFrames, sampleRate);
    const bus = createAudioBus(offCtx, project);
    const activeTracks = getActiveTracks();

    for (const trk of activeTracks) {
      const tb = bus.trackBuses.get(trk.id);
      if (!tb) continue;
      for (const clip of trk.clips) {
        const clipStartStep = clip.startBar * STEPS_PER_BAR;
        const clipEndStep = (clip.startBar + clip.lengthBars) * STEPS_PER_BAR;
        if (trk.kind === 'audio') {
          if (clipStartStep < totalSteps) scheduleAudioClip(offCtx, tb.input, trk, clip, clipStartStep * stepDur, stepDur);
          continue;
        }
        for (const note of clip.notes) {
          const absStep = clipStartStep + note.step;
          if (absStep < 0 || absStep >= clipEndStep || absStep >= totalSteps) continue;
          const when = absStep * stepDur;
          scheduleTrackNote(offCtx, tb.input, trk, note, when, stepDur);
        }
      }
    }

    const renderedBuffer = await offCtx.startRendering();
    return encodeWav(renderedBuffer);
  }

  /* ---------------------------------------------------------
     Save / Load Project (.mnsx-daw.json) & Autosave
     --------------------------------------------------------- */
  function saveAutosave() {
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(project));
    } catch {}
  }

  function loadAutosave() {
    try {
      const raw = localStorage.getItem(AUTOSAVE_KEY);
      if (!raw) return null;
      return validateProject(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  function validateProject(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.tracks)) {
      return null;
    }
    return {
      version: 1,
      title: String(data.title || 'Untitled Track'),
      artist: String(data.artist || ''),
      bpm: clamp(Number(data.bpm) || 120, 40, 240),
      bars: clamp(Number(data.bars) || 8, 2, 64),
      metronome: !!data.metronome,
      loop: data.loop !== false,
      masterVolume: clamp(Number(data.masterVolume ?? 0.85), 0, 1.2),
      reverbMix: clamp(Number(data.reverbMix ?? 0.25), 0, 1),
      delayMix: clamp(Number(data.delayMix ?? 0.18), 0, 1),
      delayTime: clamp(Number(data.delayTime ?? 0.375), 0.02, 1.5),
      delayFeedback: clamp(Number(data.delayFeedback ?? 0.38), 0, 0.85),
      masterFxChain: normalizeEffectChain(data.masterFxChain),
      tracks: data.tracks.map((t, idx) => {
        const preset = SYNTH_PRESETS[t.presetId] || SYNTH_PRESETS.poly_saw;
        return {
          id: String(t.id || uid('trk')),
          name: String(t.name || preset.name.toUpperCase()),
          color: String(t.color || TRACK_COLORS[idx % TRACK_COLORS.length]),
          presetId: SYNTH_PRESETS[t.presetId] ? t.presetId : 'poly_saw',
          kind: TRACK_KINDS.includes(t.kind) ? t.kind : (typeof t.isDrum === 'boolean' ? t.isDrum : !!preset.isDrum) ? 'drum' : 'instrument',
          kitId: typeof t.kitId === 'string' ? t.kitId : null,
          sampleId: typeof t.sampleId === 'string' ? t.sampleId : null,
          isDrum: TRACK_KINDS.includes(t.kind) ? t.kind === 'drum' : (typeof t.isDrum === 'boolean' ? t.isDrum : !!preset.isDrum),
          volume: clamp(Number(t.volume ?? 0.82), 0, 1.2),
          pan: clamp(Number(t.pan ?? 0), -1, 1),
          mute: !!t.mute,
          solo: !!t.solo,
          reverbSend: clamp(Number(t.reverbSend ?? 0.2), 0, 1),
          delaySend: clamp(Number(t.delaySend ?? 0.15), 0, 1),
          eqLow: clamp(Number(t.eqLow ?? 0), -12, 12),
          eqHigh: clamp(Number(t.eqHigh ?? 0), -12, 12),
          fxChain: normalizeEffectChain(t.fxChain),
          synthParams: Object.assign(clone(preset.params), t.synthParams || {}),
          clips: Array.isArray(t.clips) ? t.clips.map(c => ({
            id: String(c.id || uid('clp')),
            startBar: Math.max(0, Math.round((Number(c.startBar) || 0) * 64) / 64),
            lengthBars: clamp(Math.round((Number(c.lengthBars) || 1) * 64) / 64, 1 / 16, 4096),
            name: String(c.name || 'Clip'),
            sampleId: typeof c.sampleId === 'string' ? c.sampleId : null,
            notes: Array.isArray(c.notes) ? c.notes.map(n => ({
              pitch: clamp(Math.round(Number(n.pitch) || 60), 24, 108),
              step: Math.max(0, Number(n.step) || 0),
              length: clamp(Number(n.length) || 1, 0.05, 64),
              vel: clamp(Number(n.vel ?? 0.8), 0.05, 1)
            })) : []
          })) : []
        };
      })
    };
  }

  function exportProjectFile() {
    const slug = (project.title || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
    const json = JSON.stringify(project, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.mnsx-daw.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    playDoneSound();
    showToast(`Exported save "${slug}.mnsx-daw.json".`);
  }

  function importProjectFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const validated = validateProject(parsed);
        if (!validated) throw new Error('Invalid project structure');
        stopPlayback();
        project = validated;
        selectedTrackId = project.tracks[0]?.id || null;
        selectedClipId = project.tracks[0]?.clips[0]?.id || null;
        saveAutosave();
        rebuildLiveBus();
        renderAll();
        showToast(`Loaded project "${project.title}".`);
      } catch {
        showToast('Invalid DAW project save file.');
      }
    };
    reader.readAsText(file);
  }

  /* ---------------------------------------------------------
     Selection Helpers
     --------------------------------------------------------- */
  function getSelectedTrack() {
    let trk = project.tracks.find(t => t.id === selectedTrackId);
    if (!trk && project.tracks.length) {
      trk = project.tracks[0];
      selectedTrackId = trk.id;
    }
    return trk || null;
  }

  function deleteClip(trk, clip) {
    if (!trk || !clip) return;
    trk.clips = trk.clips.filter(c => c.id !== clip.id);
    if (selectedClipId === clip.id) {
      selectedClipId = trk.clips[0]?.id || null;
    }
    saveAutosave();
    renderArrangement();
    renderDetail();
  }

  function getSelectedClip() {
    const trk = getSelectedTrack();
    if (!trk) return null;
    let clip = trk.clips.find(c => c.id === selectedClipId);
    if (!clip && trk.clips.length) {
      clip = trk.clips[0];
      selectedClipId = clip.id;
    }
    return clip || null;
  }

  function confirmClipGeneration(clip, kind, style) {
    const description = { chords: 'chord progression', melody: 'melody', bass: 'bassline', drums: 'drum loop' }[kind];
    showProjectReplacementConfirmation(
      'GENERATE CLIP ?',
      `Generate a ${style.label.toLowerCase()} ${description} for "${clip.name}"? All existing notes in this clip will be replaced.`,
      'GENERATE',
      () => {
        const generators = {
          chords: makeRandomChordProgression,
          melody: makeRandomMelody,
          bass: makeRandomBassline,
          drums: makeRandomDrumLoop,
        };
        clip.notes = generators[kind](style.value, Math.max(1, Math.round(clip.lengthBars)));
        saveAutosave();
        renderArrangement();
        renderDetail();
        showToast(`Generated a ${style.label.toLowerCase()} ${description}.`);
      }
    );
  }

  /* ---------------------------------------------------------
     Build DAW DOM
     --------------------------------------------------------- */
  let els = {};
  let barsSelectCtrl = null;
  const MIN_VIEW_BARS = 32;
  const VIEW_PADDING_BARS = 16;
  const songBars = () => Math.max(1, ...project.tracks.flatMap(trk => trk.clips.map(clip => clip.startBar + clip.lengthBars)));
  const viewBars = () => Math.max(MIN_VIEW_BARS, songBars() + VIEW_PADDING_BARS);
  let templateSelectCtrl = null;
  let newTrackSelectCtrl = null;
  let pendingProjectReplacement = null;

  function showProjectReplacementConfirmation(title, description, confirmLabel, onConfirm) {
    els.confirmTitle.textContent = title;
    els.confirmDesc.textContent = description;
    els.confirmOk.textContent = confirmLabel;
    pendingProjectReplacement = onConfirm;
    els.confirmModal.hidden = false;
  }

  function closeProjectReplacementConfirmation() {
    els.confirmModal.hidden = true;
    pendingProjectReplacement = null;
  }

  function replaceProject(nextProject, successMessage) {
    stopPlayback();
    project = nextProject;
    project.masterFxChain = normalizeEffectChain(project.masterFxChain);
    project.tracks.forEach(trk => {
      trk.fxChain = normalizeEffectChain(trk.fxChain);
    });
    selectedTrackId = project.tracks[0]?.id || null;
    selectedClipId = project.tracks[0]?.clips[0]?.id || null;
    selectedMixerFxTarget = 'master';
    mixerMeterModes.clear();
    saveAutosave();
    preloadAssets();
    rebuildLiveBus();
    renderAll();
    showToast(successMessage);
  }

  function buildUI() {
    if (uiBuilt) return;
    uiBuilt = true;

    dawOverlay.innerHTML = `
      <div class="daw-shell">
        <header class="daw-topbar">
          <div class="daw-brand-group">
            <button type="button" class="daw-btn daw-btn-exit" id="dawExitBtn" title="Return to Record Shelf">× EXIT</button>
            <div class="daw-meta-inputs">
              <input type="text" class="daw-input daw-title-input" id="dawTitleInput" value="${escapeHtml(project.title)}" placeholder="Track Title" aria-label="Track Title">
              <input type="text" class="daw-input daw-artist-input" id="dawArtistInput" value="${escapeHtml(project.artist)}" placeholder="Artist" aria-label="Artist">
            </div>
          </div>

          <div class="daw-transport-group">
            <button type="button" class="daw-btn daw-btn-play" id="dawPlayBtn" title="Play / Pause (Space)">▶ PLAY</button>
            <button type="button" class="daw-btn" id="dawStopBtn" title="Stop">■ STOP</button>
            <button type="button" class="daw-btn daw-btn-icon daw-toggle" id="dawLoopBtn" aria-pressed="${project.loop}" aria-label="Toggle Loop" title="Loop">${ICONS.loop}</button>
            <button type="button" class="daw-btn daw-btn-icon daw-toggle" id="dawMetroBtn" aria-pressed="${project.metronome}" aria-label="Toggle Metronome" title="Metronome">${ICONS.metro}</button>
            <div class="daw-bpm-box">
              <span class="daw-label">BPM</span>
              <button type="button" class="daw-mini-btn" id="dawBpmDec" aria-label="Decrease BPM">-</button>
              <input type="number" class="daw-bpm-input" id="dawBpmInput" min="40" max="240" value="${project.bpm}" aria-label="Tempo BPM">
              <button type="button" class="daw-mini-btn" id="dawBpmInc" aria-label="Increase BPM">+</button>
              <button type="button" class="daw-mini-btn daw-tap-btn" id="dawTapBtn" title="Tap Tempo">TAP</button>
            </div>
            <div class="daw-lcd" id="dawLcd">BAR 01:1 · 00:00</div>
            <div class="daw-meter-wrap" title="Master Output Level">
              <div class="daw-meter-bar"><div class="daw-meter-fill" id="dawMeterL"></div></div>
              <div class="daw-meter-bar"><div class="daw-meter-fill" id="dawMeterR"></div></div>
            </div>
          </div>

          <div class="daw-actions-group" id="dawActionsGroup">
            <button type="button" class="daw-btn" id="dawNewProjectBtn" title="Create a new empty project">NEW PROJECT</button>
            <button type="button" class="daw-btn daw-btn-generate" id="dawGenerateBtn" title="Generate a random, harmonically coherent project">${ICONS.generate}<span>GENERATE</span></button>
            <div id="dawTemplateWrap"></div>
            <button type="button" class="daw-btn daw-btn-icon" id="dawImportSaveBtn" aria-label="Import DAW save" title="Import .mnsx-daw.json save file">${ICONS.importSave}</button>
            <input type="file" id="dawImportFileInput" accept=".json,.mnsx-daw.json,application/json" hidden>
            <button type="button" class="daw-btn daw-btn-icon" id="dawExportSaveBtn" aria-label="Export DAW save" title="Download project save file">${ICONS.exportSave}</button>
            <button type="button" class="daw-btn daw-btn-accent" id="dawExportShelfBtn" title="Render track and add it to the Record Shelf">+ ADD TO SHELF</button>
          </div>
        </header>

        <section class="daw-arrangement" aria-label="Arrangement Timeline">
          <div class="daw-arr-header">
            <div class="daw-tracks-toolbar">
              <span class="daw-section-title">TRACKS</span>
              <div class="daw-add-track-wrap" id="dawAddTrackWrap">
                <button type="button" class="daw-mini-btn daw-add-track-btn" id="dawAddTrackBtn" title="Add Track" aria-label="Add Track">+</button>
              </div>
            </div>
            <div class="daw-ruler-scroll" id="dawRulerScroll">
              <div class="daw-ruler" id="dawRuler"></div>
            </div>
          </div>

          <div class="daw-arr-body">
            <div class="daw-track-list" id="dawTrackList"></div>
            <div class="daw-timeline-scroll" id="dawTimelineScroll">
              <div class="daw-timeline-grid" id="dawTimelineGrid">
                <div class="daw-playhead" id="dawArrPlayhead"></div>
              </div>
            </div>
          </div>
        </section>

        <section class="daw-detail" aria-label="Detail Workspace">
          <div class="daw-detail-tabs">
            <div class="daw-tabs-left">
              <button type="button" class="daw-tab is-active" data-tab="editor" id="dawTabEditor">PIANO ROLL / SEQUENCER</button>
              <button type="button" class="daw-tab" data-tab="synth" id="dawTabSynth">RACK</button>
              <button type="button" class="daw-tab" data-tab="mixer" id="dawTabMixer">MIXER & MASTER FX</button>
            </div>
            <div class="daw-tabs-right" id="dawEditorToolbar"></div>
          </div>
          <div class="daw-detail-body" id="dawDetailBody"></div>
        </section>

        <div class="daw-confirm-backdrop" id="dawConfirmModal" hidden>
          <div class="daw-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="dawConfirmTitle" aria-describedby="dawConfirmDesc">
            <h3 class="daw-confirm-title" id="dawConfirmTitle">NEW PROJECT</h3>
            <p class="daw-confirm-desc" id="dawConfirmDesc">Create a new empty project? Any unsaved changes to the current project will be lost.</p>
            <div class="daw-confirm-actions">
              <button type="button" class="daw-btn" id="dawConfirmCancel">CANCEL</button>
              <button type="button" class="daw-btn daw-btn-danger-solid" id="dawConfirmOk">NEW PROJECT</button>
            </div>
          </div>
        </div>
      </div>
    `;

    els = {
      exitBtn: $('#dawExitBtn'),
      titleInput: $('#dawTitleInput'),
      artistInput: $('#dawArtistInput'),
      playBtn: $('#dawPlayBtn'),
      stopBtn: $('#dawStopBtn'),
      loopBtn: $('#dawLoopBtn'),
      metroBtn: $('#dawMetroBtn'),
      bpmDec: $('#dawBpmDec'),
      bpmInc: $('#dawBpmInc'),
      bpmInput: $('#dawBpmInput'),
      tapBtn: $('#dawTapBtn'),
      lcd: $('#dawLcd'),
      meterL: $('#dawMeterL'),
      meterR: $('#dawMeterR'),
      newProjectBtn: $('#dawNewProjectBtn'),
      generateBtn: $('#dawGenerateBtn'),
      templateWrap: $('#dawTemplateWrap'),
      importSaveBtn: $('#dawImportSaveBtn'),
      importFileInput: $('#dawImportFileInput'),
      exportSaveBtn: $('#dawExportSaveBtn'),
      exportShelfBtn: $('#dawExportShelfBtn'),
      addTrackWrap: $('#dawAddTrackWrap'),
      addTrackBtn: $('#dawAddTrackBtn'),
      rulerScroll: $('#dawRulerScroll'),
      ruler: $('#dawRuler'),
      trackList: $('#dawTrackList'),
      timelineScroll: $('#dawTimelineScroll'),
      timelineGrid: $('#dawTimelineGrid'),
      arrPlayhead: $('#dawArrPlayhead'),
      tabEditor: $('#dawTabEditor'),
      tabSynth: $('#dawTabSynth'),
      tabMixer: $('#dawTabMixer'),
      editorToolbar: $('#dawEditorToolbar'),
      detailBody: $('#dawDetailBody'),
      confirmModal: $('#dawConfirmModal'),
      confirmTitle: $('#dawConfirmTitle'),
      confirmDesc: $('#dawConfirmDesc'),
      confirmCancel: $('#dawConfirmCancel'),
      confirmOk: $('#dawConfirmOk'),
    };

    templateSelectCtrl = createCustomSelect({
      options: TEMPLATE_OPTIONS,
      value: null,
      placeholder: 'TEMPLATES',
      ariaLabel: 'Load Template',
      onChange: (val) => {
        const label = TEMPLATE_OPTIONS.find(template => template.value === val).label;
        showProjectReplacementConfirmation(
          'LOAD TEMPLATE ?',
          `Load the "${label}" template ? Any unsaved changes to the current project will be lost.`,
          'LOAD TEMPLATE',
          () => replaceProject(createTemplate(val), `Loaded "${label}" template.`)
        );
      }
    });
    els.templateWrap.appendChild(templateSelectCtrl);

    newTrackSelectCtrl = createCustomSelect({
      options: TRACK_KIND_OPTIONS,
      value: newTrackKind,
      ariaLabel: 'New track type',
      compact: true,
      onChange: (val) => {
        newTrackKind = val;
      }
    });
    els.addTrackWrap.insertBefore(newTrackSelectCtrl, els.addTrackBtn);

    loadKits();
    loadSamples();

    bindGlobalEvents();
    renderAll();
  }

  function $(sel) {
    return dawOverlay.querySelector(sel);
  }

  /* ---------------------------------------------------------
     Global & Topbar Event Bindings
     --------------------------------------------------------- */
  function bindGlobalEvents() {
    els.exitBtn.addEventListener('click', closeDaw);

    els.titleInput.addEventListener('input', () => {
      project.title = els.titleInput.value;
      saveAutosave();
    });
    els.artistInput.addEventListener('input', () => {
      project.artist = els.artistInput.value;
      saveAutosave();
    });

    els.playBtn.addEventListener('click', () => {
      if (isPlaying) pausePlayback();
      else startPlayback();
    });
    els.stopBtn.addEventListener('click', stopPlayback);

    els.loopBtn.addEventListener('click', () => {
      project.loop = !project.loop;
      els.loopBtn.setAttribute('aria-pressed', String(project.loop));
      saveAutosave();
    });
    els.metroBtn.addEventListener('click', () => {
      project.metronome = !project.metronome;
      els.metroBtn.setAttribute('aria-pressed', String(project.metronome));
      saveAutosave();
    });

    const setBpm = (val) => {
      project.bpm = clamp(Math.round(val) || 120, 40, 240);
      els.bpmInput.value = project.bpm;
      saveAutosave();
      updatePlayheads();
    };
    els.bpmDec.addEventListener('click', () => setBpm(project.bpm - 1));
    els.bpmInc.addEventListener('click', () => setBpm(project.bpm + 1));
    els.bpmInput.addEventListener('change', () => setBpm(Number(els.bpmInput.value)));

    els.tapBtn.addEventListener('click', () => {
      const now = performance.now();
      if (tapTimes.length && now - tapTimes[tapTimes.length - 1] > 2000) tapTimes = [];
      tapTimes.push(now);
      if (tapTimes.length > 5) tapTimes.shift();
      if (tapTimes.length >= 2) {
        let sum = 0;
        for (let i = 1; i < tapTimes.length; i++) sum += tapTimes[i] - tapTimes[i - 1];
        const avgMs = sum / (tapTimes.length - 1);
        setBpm(60000 / avgMs);
      }
    });

    // New Project Confirmation Modal
    els.newProjectBtn.addEventListener('click', () => {
      showProjectReplacementConfirmation(
        'NEW PROJECT ?',
        'Create a new empty project ? Any unsaved changes to the current project will be lost.',
        'NEW PROJECT',
        () => replaceProject(createTemplate('empty'), 'Created new empty project.')
      );
    });
    els.generateBtn.addEventListener('click', () => {
      showProjectReplacementConfirmation(
        'GENERATE PROJECT ?',
        'Generate a new project ? Any unsaved changes to the current project will be lost.',
        'GENERATE',
        () => replaceProject(createRandomProject(), 'Generated a new random project.')
      );
    });
    els.confirmCancel.addEventListener('click', closeProjectReplacementConfirmation);
    els.confirmModal.addEventListener('click', (e) => {
      if (e.target === els.confirmModal) closeProjectReplacementConfirmation();
    });
    els.confirmOk.addEventListener('click', () => {
      const onConfirm = pendingProjectReplacement;
      closeProjectReplacementConfirmation();
      if (onConfirm) onConfirm();
    });

    els.importSaveBtn.addEventListener('click', () => els.importFileInput.click());
    els.importFileInput.addEventListener('change', () => {
      if (els.importFileInput.files && els.importFileInput.files[0]) {
        importProjectFile(els.importFileInput.files[0]);
        els.importFileInput.value = '';
      }
    });
    els.exportSaveBtn.addEventListener('click', exportProjectFile);

    els.exportShelfBtn.addEventListener('click', async () => {
      if (!window.MNSX_SHELF || typeof window.MNSX_SHELF.addDiscBlob !== 'function') {
        showToast('Record shelf bridge unavailable.');
        return;
      }
      els.exportShelfBtn.disabled = true;
      const old = els.exportShelfBtn.textContent;
      els.exportShelfBtn.textContent = 'RENDERING…';
      try {
        const blob = await renderProjectToWavBlob();
        const title = (project.title || '').trim() || 'Untitled Track';
        const artist = (project.artist || '').trim();
        await window.MNSX_SHELF.addDiscBlob(blob, title, artist);
        playDoneSound();
        els.exportShelfBtn.textContent = 'ADDED';
        setTimeout(() => {
          els.exportShelfBtn.textContent = old;
        }, 1600);
      } catch (err) {
        console.error(err);
        showToast('Could not export track to shelf.');
        els.exportShelfBtn.textContent = old;
      } finally {
        els.exportShelfBtn.disabled = false;
      }
    });

    els.addTrackBtn.addEventListener('click', () => {
      const kind = TRACK_KINDS.includes(newTrackKind) ? newTrackKind : 'instrument';
      const color = TRACK_COLORS[project.tracks.length % TRACK_COLORS.length];
      const clips = [{ id: uid('clp'), startBar: 0, lengthBars: 1, name: 'Pattern 1', notes: [] }];
      const trk = kind === 'drum'
        ? createTrack('drums_808', 'DRUM KIT', color, { kind, kitId: availableKits[0]?.id || null, clips })
        : kind === 'audio'
          ? createTrack('poly_saw', 'AUDIO', color, { kind, reverbSend: 0.1, delaySend: 0, clips })
          : createTrack('poly_saw', undefined, color, { kind, clips });
      project.tracks.push(trk);
      selectedTrackId = trk.id;
      selectedClipId = trk.clips[0].id;
      saveAutosave();
      rebuildLiveBus();
      renderAll();
    });

    // Ruler Scrubbing (click & drag anywhere on the ruler)
    const scrubToClientX = (clientX) => {
      const rect = els.ruler.getBoundingClientRect();
      const x = clamp(clientX - rect.left, 0, viewBars() * BAR_WIDTH);
      currentStep = clamp(Math.floor((x / BAR_WIDTH) * STEPS_PER_BAR * 4) / 4, 0, viewBars() * STEPS_PER_BAR - 0.25);
      if (isPlaying && liveCtx) {
        nextNoteTime = liveCtx.currentTime + 0.02;
      }
      updatePlayheads();
    };
    els.ruler.addEventListener('mousedown', (e) => {
      e.preventDefault();
      scrubToClientX(e.clientX);
      const onMove = (ev) => scrubToClientX(ev.clientX);
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    els.timelineScroll.addEventListener('scroll', () => {
      els.rulerScroll.scrollLeft = els.timelineScroll.scrollLeft;
    });

    [els.tabEditor, els.tabSynth, els.tabMixer].forEach(tabBtn => {
      tabBtn.addEventListener('click', () => {
        activeDetailTab = tabBtn.dataset.tab;
        renderDetail();
      });
    });

    dawOverlay.addEventListener('dragover', (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        e.preventDefault();
      }
    });
    dawOverlay.addEventListener('drop', (e) => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file && /\.json$/i.test(file.name)) {
        e.preventDefault();
        importProjectFile(file);
      }
    });
  }

  /* ---------------------------------------------------------
     Render Functions
     --------------------------------------------------------- */
  function renderAll() {
    if (!uiBuilt) return;
    closeActivePopover();
    els.titleInput.value = project.title;
    els.artistInput.value = project.artist;
    els.bpmInput.value = project.bpm;
    els.loopBtn.setAttribute('aria-pressed', String(project.loop));
    els.metroBtn.setAttribute('aria-pressed', String(project.metronome));
    updateTransportUI();
    renderArrangement();
    renderDetail();
  }

  function updateTransportUI() {
    if (!uiBuilt) return;
    els.playBtn.textContent = isPlaying ? '❚❚ PAUSE' : '▶ PLAY';
    els.playBtn.classList.toggle('is-playing', isPlaying);
  }

  function barDelta(ev, startX) {
    const raw = (ev.clientX - startX) / BAR_WIDTH;
    return ev.altKey ? Math.round(raw * 64) / 64 : Math.round(raw);
  }

  function renderArrangement() {
    const totalW = viewBars() * BAR_WIDTH;

    els.ruler.style.width = totalW + 'px';
    els.ruler.innerHTML = '';
    for (let b = 0; b < viewBars(); b++) {
      const cell = document.createElement('div');
      cell.className = 'daw-ruler-bar';
      cell.style.width = BAR_WIDTH + 'px';
      cell.textContent = String(b + 1);
      cell.title = 'Click or drag anywhere on the ruler to move playhead';
      els.ruler.appendChild(cell);
    }

    els.trackList.innerHTML = '';
    els.timelineGrid.style.width = totalW + 'px';
    els.timelineGrid.innerHTML = '<div class="daw-playhead" id="dawArrPlayhead"></div>';
    els.arrPlayhead = $('#dawArrPlayhead');

    project.tracks.forEach((trk) => {
      const isSelected = trk.id === selectedTrackId;

      const hdr = document.createElement('div');
      hdr.className = 'daw-track-hdr' + (isSelected ? ' is-selected' : '');
      hdr.style.setProperty('--trk-color', trk.color);
      hdr.innerHTML = `
        <div class="daw-trk-top">
          <button type="button" class="daw-trk-swatch" title="Change Track Color" aria-label="Change Track Color"></button>
          <span class="daw-trk-type" title="${trk.kind === 'drum' ? 'Drum Kit' : trk.kind === 'audio' ? 'Audio' : 'Instrument'}">${trk.kind === 'drum'
            ? '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3"><ellipse cx="8" cy="9" rx="5.5" ry="2.5"/><path d="M2.5 9v3c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5V9M10 2.5 8 8M13 3 9 8"/></svg>'
            : trk.kind === 'audio'
              ? '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M1.5 8h1.5M5 5v6M7.5 2.5v11M10 5.5v5M12.5 4v8M14.5 8H15"/></svg>'
              : '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="1.5" y="3.5" width="13" height="9" rx="1"/><path d="M5.5 3.5v9M8 3.5v9M10.5 3.5v9"/></svg>'}</span>
          <input type="text" class="daw-trk-name" value="${escapeHtml(trk.name)}" aria-label="Track Name">
          <button type="button" class="daw-trk-del" title="Delete Track" aria-label="Delete track ${escapeHtml(trk.name)}">×</button>
        </div>
        <div class="daw-trk-bottom">
          <span class="daw-trk-preset">${escapeHtml(trackSourceLabel(trk))}</span>
          <div class="daw-trk-btns">
            <button type="button" class="daw-ms-btn ${trk.mute ? 'is-mute' : ''}" data-act="mute" title="Mute">M</button>
            <button type="button" class="daw-ms-btn ${trk.solo ? 'is-solo' : ''}" data-act="solo" title="Solo">S</button>
          </div>
        </div>
      `;

      const swatchBtn = hdr.querySelector('.daw-trk-swatch');
      swatchBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openColorPopover(swatchBtn, trk.color, (newColor) => {
          trk.color = newColor;
          saveAutosave();
          renderArrangement();
          renderDetail();
        });
      });

      hdr.addEventListener('click', (e) => {
        if (e.target.closest('button') || e.target.closest('input')) return;
        selectedTrackId = trk.id;
        if (!trk.clips.some(c => c.id === selectedClipId)) {
          selectedClipId = trk.clips[0]?.id || null;
        }
        renderArrangement();
        renderDetail();
      });

      const nameInput = hdr.querySelector('.daw-trk-name');
      nameInput.addEventListener('change', () => {
        trk.name = nameInput.value.trim() || 'TRACK';
        saveAutosave();
        if (activeDetailTab === 'mixer') renderDetail();
      });

      hdr.querySelector('.daw-trk-del').addEventListener('click', () => {
        showProjectReplacementConfirmation(
          'DELETE TRACK ?',
          `Delete the track "${trk.name}" and all of its clips? This cannot be undone.`,
          'DELETE',
          () => {
            project.tracks = project.tracks.filter(t => t.id !== trk.id);
            if (selectedTrackId === trk.id) {
              selectedTrackId = project.tracks[0]?.id || null;
              selectedClipId = project.tracks[0]?.clips[0]?.id || null;
            }
            saveAutosave();
            rebuildLiveBus();
            renderAll();
          }
        );
      });

      hdr.querySelector('[data-act="mute"]').addEventListener('click', () => {
        trk.mute = !trk.mute;
        saveAutosave();
        syncLiveBusParams();
        renderArrangement();
        if (activeDetailTab === 'mixer') renderDetail();
      });

      hdr.querySelector('[data-act="solo"]').addEventListener('click', () => {
        trk.solo = !trk.solo;
        saveAutosave();
        syncLiveBusParams();
        renderArrangement();
        if (activeDetailTab === 'mixer') renderDetail();
      });

      els.trackList.appendChild(hdr);

      const lane = document.createElement('div');
      lane.className = 'daw-track-lane' + (isSelected ? ' is-selected' : '');
      lane.style.width = totalW + 'px';
      lane.dataset.trkId = trk.id;

      for (let b = 0; b < viewBars(); b++) {
        const barSlot = document.createElement('div');
        barSlot.className = 'daw-lane-bar';
        barSlot.style.width = BAR_WIDTH + 'px';
        barSlot.title = `Click to add clip at Bar ${b + 1}`;
        barSlot.addEventListener('click', () => {
          const newClip = {
            id: uid('clp'),
            startBar: b,
            lengthBars: 1,
            name: `${trk.name.slice(0, 8)} ${trk.clips.length + 1}`,
            notes: []
          };
          trk.clips.push(newClip);
          selectedTrackId = trk.id;
          selectedClipId = newClip.id;
          saveAutosave();
          renderArrangement();
          renderDetail();
        });
        lane.appendChild(barSlot);
      }

      trk.clips.forEach((clip) => {
        const clipEl = document.createElement('div');
        const clipSelected = clip.id === selectedClipId && isSelected;
        clipEl.className = 'daw-clip' + (clipSelected ? ' is-selected' : '');
        clipEl.style.left = (clip.startBar * BAR_WIDTH + 2) + 'px';
        clipEl.style.width = (clip.lengthBars * BAR_WIDTH - 4) + 'px';
        clipEl.style.setProperty('--clip-color', trk.color);

        const preview = document.createElement('div');
        preview.className = 'daw-clip-preview';
        const totalClipSteps = clip.lengthBars * STEPS_PER_BAR;
        for (const n of clip.notes) {
          const dot = document.createElement('span');
          dot.className = 'daw-clip-dot';
          const left = clamp(n.step / totalClipSteps, 0, 1);
          const width = clamp((n.length || 1) / totalClipSteps, 0, 1 - left);
          dot.style.left = (left * 100) + '%';
          dot.style.width = `max(2px, ${width * 100}%)`;
          const normPitch = trk.isDrum
            ? (DRUM_VOICES.findIndex(v => v.pitch === n.pitch) / Math.max(1, DRUM_VOICES.length - 1))
            : 1 - clamp((n.pitch - MIN_PITCH) / (MAX_PITCH - MIN_PITCH), 0, 1);
          dot.style.top = (15 + normPitch * 70) + '%';
          preview.appendChild(dot);
        }

        const label = document.createElement('div');
        label.className = 'daw-clip-label';
        label.textContent = trk.kind === 'audio' ? (sampleNameOf(clipSampleId(trk, clip)) || clip.name || 'Clip') : (clip.name || 'Clip');

        const resizeHandle = document.createElement('div');
        resizeHandle.className = 'daw-clip-resize';
        resizeHandle.title = 'Drag to resize clip';

        clipEl.appendChild(label);
        clipEl.appendChild(preview);
        clipEl.appendChild(resizeHandle);

        clipEl.addEventListener('auxclick', (e) => {
          if (e.button === 1) e.preventDefault();
        });

        clipEl.addEventListener('mousedown', (e) => {
          e.stopPropagation();

          if (e.button === 1) {
            e.preventDefault();
            deleteClip(trk, clip);
            return;
          }
          if (e.button !== 0) return;

          selectedTrackId = trk.id;
          selectedClipId = clip.id;

          if (e.target === resizeHandle) {
            const startX = e.clientX;
            const origLen = clip.lengthBars;
            const onMove = (ev) => {
              const deltaBars = barDelta(ev, startX);
              clip.lengthBars = Math.max(ev.altKey ? 1 / 16 : 1, origLen + deltaBars);
              clipEl.style.width = (clip.lengthBars * BAR_WIDTH - 4) + 'px';
            };
            const onUp = () => {
              window.removeEventListener('mousemove', onMove);
              window.removeEventListener('mouseup', onUp);
              saveAutosave();
              renderArrangement();
              renderDetail();
            };
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
            return;
          }

          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const startX = e.clientX;
            const origStart = clip.startBar;
            let targetStartBar = origStart;
            let targetTrk = trk;
            let currentLane = lane;

            const ghostEl = clipEl.cloneNode(true);
            ghostEl.style.opacity = '0.72';
            ghostEl.style.pointerEvents = 'none';
            ghostEl.style.zIndex = '30';
            currentLane.appendChild(ghostEl);

            const onMove = (ev) => {
              const deltaBars = barDelta(ev, startX);
              targetStartBar = Math.max(0, origStart + deltaBars);
              ghostEl.style.left = (targetStartBar * BAR_WIDTH + 2) + 'px';

              const hitLane = document.elementsFromPoint(ev.clientX, ev.clientY).find(el => el.classList && el.classList.contains('daw-track-lane'));
              if (hitLane && hitLane.dataset.trkId && hitLane !== currentLane) {
                const foundTrk = project.tracks.find(t => t.id === hitLane.dataset.trkId);
                if (foundTrk) {
                  targetTrk = foundTrk;
                  currentLane = hitLane;
                  currentLane.appendChild(ghostEl);
                }
              }
            };
            const onUp = () => {
              window.removeEventListener('mousemove', onMove);
              window.removeEventListener('mouseup', onUp);
              ghostEl.remove();
              if (targetStartBar !== origStart || targetTrk.id !== trk.id) {
                const copy = {
                  id: uid('clp'),
                  startBar: targetStartBar,
                  lengthBars: clip.lengthBars,
                  name: clip.name,
                  notes: clone(clip.notes)
                };
                targetTrk.clips.push(copy);
                selectedTrackId = targetTrk.id;
                selectedClipId = copy.id;
                saveAutosave();
              }
              renderArrangement();
              renderDetail();
            };
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
            return;
          }

          const startX = e.clientX;
          const origStart = clip.startBar;
          let moved = false;
          const onMove = (ev) => {
            const deltaBars = barDelta(ev, startX);
            if (deltaBars !== 0) moved = true;
            clip.startBar = Math.max(0, origStart + deltaBars);
            clipEl.style.left = (clip.startBar * BAR_WIDTH + 2) + 'px';
          };
          const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
            if (moved) saveAutosave();
            renderArrangement();
            renderDetail();
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        });

        lane.appendChild(clipEl);
      });

      els.timelineGrid.appendChild(lane);
    });

    updatePlayheads();
  }

  /* ---------------------------------------------------------
     Detail Workspace
     --------------------------------------------------------- */
  function renderDetail() {
    closeActivePopover();
    [els.tabEditor, els.tabSynth, els.tabMixer].forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.tab === activeDetailTab);
    });

    els.editorToolbar.innerHTML = '';
    els.detailBody.innerHTML = '';

    if (activeDetailTab === 'editor') {
      renderEditorWorkspace();
    } else if (activeDetailTab === 'synth') {
      renderSynthRack();
    } else {
      renderMixer();
    }
  }

  function renderEditorWorkspace() {
    els.editorToolbar.innerHTML = '';
    els.detailBody.innerHTML = '';

    const trk = getSelectedTrack();
    const clip = getSelectedClip();

    if (!trk || !clip) {
      const message = trk
        ? 'Select or click on any bar in the Arrangement Timeline above to create and edit a Clip.'
        : 'No tracks yet. Use + above to create one.';
      els.detailBody.innerHTML = `<div class="daw-empty-detail">${message}</div>`;
      return;
    }

    const useDrumSeq = trk.isDrum && !forcePianoRoll;

    const badge = document.createElement('span');
    badge.className = 'daw-tb-badge';
    badge.style.borderColor = trk.color;
    badge.textContent = trk.name;
    els.editorToolbar.appendChild(badge);

    const clipNameInput = document.createElement('input');
    clipNameInput.type = 'text';
    clipNameInput.className = 'daw-input daw-clip-name-input';
    clipNameInput.value = clip.name || '';
    clipNameInput.maxLength = 40;
    clipNameInput.placeholder = 'Clip name';
    clipNameInput.setAttribute('aria-label', 'Clip name');
    clipNameInput.addEventListener('change', () => {
      clip.name = clipNameInput.value.trim() || 'Clip';
      clipNameInput.value = clip.name;
      saveAutosave();
      renderArrangement();
    });
    clipNameInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') clipNameInput.blur();
    });
    els.editorToolbar.appendChild(clipNameInput);

    if (trk.kind === 'audio') {
      const info = sampleNameOf(clipSampleId(trk, clip));
      els.detailBody.innerHTML = `<div class="daw-empty-detail">${info
        ? `Audio clip — plays “${escapeHtml(info)}” from the start of the clip.`
        : 'Audio clip — choose a sample in the RACK tab to play it from the start of the clip.'}</div>`;
      return;
    }

    if (trk.isDrum) {
      const modeBtn = document.createElement('button');
      modeBtn.type = 'button';
      modeBtn.className = 'daw-mini-btn';
      modeBtn.textContent = useDrumSeq ? 'PIANO ROLL' : 'STEP SEQ';
      modeBtn.addEventListener('click', () => {
        forcePianoRoll = !forcePianoRoll;
        renderEditorWorkspace();
      });
      els.editorToolbar.appendChild(modeBtn);
    }

    if (useDrumSeq || !trk.isDrum) {
      const styles = useDrumSeq ? DRUM_GENERATION_STYLES : CHORD_GENERATION_STYLES;
      els.editorToolbar.appendChild(createCustomSelect({
        options: styles.map(option => ({ value: option.id, label: option.label })),
        value: null,
        placeholder: 'GENERATE',
        ariaLabel: useDrumSeq ? 'Generate drum loop' : 'Generate notes',
        compact: true,
        onChange: value => {
          const style = styles.find(option => option.id === value);
          if (style) confirmClipGeneration(clip, style.kind, style);
        },
      }));
    }

    if (!useDrumSeq) {
      const snapSelect = createCustomSelect({
        options: [
          { value: 1, label: '1/16' },
          { value: 2, label: '1/8' },
          { value: 4, label: '1/4' },
          { value: 0.5, label: '1/32' },
        ],
        value: editorSnap,
        ariaLabel: 'Quantization Snap',
        compact: true,
        title: 'Grid Snap / Quantization',
        onChange: (val) => {
          editorSnap = Number(val) || 1;
          renderEditorWorkspace();
        }
      });
      els.editorToolbar.appendChild(snapSelect);

      const octDownBtn = document.createElement('button');
      octDownBtn.type = 'button';
      octDownBtn.className = 'daw-mini-btn daw-btn-icon';
      octDownBtn.innerHTML = ICONS.octDown;
      octDownBtn.title = 'Transpose -1 Octave (-12 semitones)';
      octDownBtn.setAttribute('aria-label', 'Transpose down 1 octave');
      octDownBtn.addEventListener('click', () => {
        clip.notes.forEach(n => { n.pitch = clamp(n.pitch - 12, MIN_PITCH, MAX_PITCH); });
        saveAutosave(); renderArrangement(); renderEditorWorkspace();
      });
      els.editorToolbar.appendChild(octDownBtn);

      const octUpBtn = document.createElement('button');
      octUpBtn.type = 'button';
      octUpBtn.className = 'daw-mini-btn daw-btn-icon';
      octUpBtn.innerHTML = ICONS.octUp;
      octUpBtn.title = 'Transpose +1 Octave (+12 semitones)';
      octUpBtn.setAttribute('aria-label', 'Transpose up 1 octave');
      octUpBtn.addEventListener('click', () => {
        clip.notes.forEach(n => { n.pitch = clamp(n.pitch + 12, MIN_PITCH, MAX_PITCH); });
        saveAutosave(); renderArrangement(); renderEditorWorkspace();
      });
      els.editorToolbar.appendChild(octUpBtn);
    }

    const dupBtn = document.createElement('button');
    dupBtn.type = 'button';
    dupBtn.className = 'daw-mini-btn daw-btn-icon';
    dupBtn.innerHTML = ICONS.duplicate;
    dupBtn.title = 'Duplicate Clip to next bar';
    dupBtn.setAttribute('aria-label', 'Duplicate Clip');
    dupBtn.addEventListener('click', () => {
      const nextStart = clip.startBar + clip.lengthBars;
      const copy = {
        id: uid('clp'),
        startBar: nextStart,
        lengthBars: clip.lengthBars,
        name: clip.name,
        notes: clone(clip.notes)
      };
      trk.clips.push(copy);
      selectedClipId = copy.id;
      saveAutosave(); renderArrangement(); renderEditorWorkspace();
    });
    els.editorToolbar.appendChild(dupBtn);

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'daw-mini-btn daw-btn-icon';
    clearBtn.innerHTML = ICONS.clear;
    clearBtn.title = 'Clear all notes in clip';
    clearBtn.setAttribute('aria-label', 'Clear Clip');
    clearBtn.addEventListener('click', () => {
      showProjectReplacementConfirmation(
        'CLEAR CLIP ?',
        `Remove all notes from "${clip.name}"? This cannot be undone.`,
        'CLEAR',
        () => {
          clip.notes = [];
          saveAutosave(); renderArrangement(); renderEditorWorkspace();
        }
      );
    });
    els.editorToolbar.appendChild(clearBtn);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'daw-mini-btn daw-btn-icon daw-btn-danger-solid';
    delBtn.innerHTML = ICONS.trash;
    delBtn.title = 'Delete Clip';
    delBtn.setAttribute('aria-label', 'Delete Clip');
    delBtn.addEventListener('click', () => {
      showProjectReplacementConfirmation(
        'DELETE CLIP ?',
        `Delete the clip "${clip.name}"? This cannot be undone.`,
        'DELETE',
        () => deleteClip(trk, clip)
      );
    });
    els.editorToolbar.appendChild(delBtn);

    if (useDrumSeq) {
      renderDrumSequencer(trk, clip);
    } else {
      renderPianoRoll(trk, clip);
    }
  }

  function renderDrumSequencer(trk, clip) {
    const totalSteps = clip.lengthBars * STEPS_PER_BAR;
    const wrap = document.createElement('div');
    wrap.className = 'daw-drumseq';

    DRUM_VOICES.forEach((voice) => {
      const row = document.createElement('div');
      row.className = 'daw-drum-row';

      const labelBtn = document.createElement('button');
      labelBtn.type = 'button';
      labelBtn.className = 'daw-drum-label';
      labelBtn.style.setProperty('--v-color', voice.color);
      labelBtn.innerHTML = `<span class="daw-drum-dot"></span>${voice.name}`;
      labelBtn.addEventListener('click', () => auditionNote(trk, voice.pitch, 0.9));
      row.appendChild(labelBtn);

      const stepsWrap = document.createElement('div');
      stepsWrap.className = 'daw-drum-steps';

      for (let s = 0; s < totalSteps; s++) {
        const existing = clip.notes.find(n => n.pitch === voice.pitch && Math.floor(n.step) === s);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'daw-step-pad' + (existing ? ' is-on' : '') + (Math.floor(s / 4) % 2 === 1 ? ' is-alt' : '');
        btn.style.setProperty('--v-color', voice.color);
        btn.dataset.step = String(s);
        btn.addEventListener('click', () => {
          const idx = clip.notes.findIndex(n => n.pitch === voice.pitch && Math.floor(n.step) === s);
          if (idx >= 0) {
            clip.notes.splice(idx, 1);
            btn.classList.remove('is-on');
          } else {
            clip.notes.push({ pitch: voice.pitch, step: s, length: 1, vel: 0.9 });
            btn.classList.add('is-on');
            auditionNote(trk, voice.pitch, 0.9);
          }
          saveAutosave();
          renderArrangement();
        });
        stepsWrap.appendChild(btn);
      }
      row.appendChild(stepsWrap);
      wrap.appendChild(row);
    });

    els.detailBody.appendChild(wrap);
  }

  function renderPianoRoll(trk, clip) {
    const totalSteps = clip.lengthBars * STEPS_PER_BAR;
    const stepW = editorSnap === 0.5 ? 32 : 26;
    const rowH = 18;
    const numRows = MAX_PITCH - MIN_PITCH + 1;

    const wrap = document.createElement('div');
    wrap.className = 'daw-pianoroll';

    const keysCol = document.createElement('div');
    keysCol.className = 'daw-pr-keys';

    const gridScroll = document.createElement('div');
    gridScroll.className = 'daw-pr-grid-scroll';

    const grid = document.createElement('div');
    grid.className = 'daw-pr-grid';
    grid.style.width = (totalSteps * stepW) + 'px';
    grid.style.height = (numRows * rowH) + 'px';

    for (let pitch = MAX_PITCH; pitch >= MIN_PITCH; pitch--) {
      const black = isBlackKey(pitch);
      const key = document.createElement('button');
      key.type = 'button';
      key.className = 'daw-pr-key' + (black ? ' is-black' : '') + (pitch % 12 === 0 ? ' is-c' : '');
      key.style.height = rowH + 'px';
      key.textContent = (pitch % 12 === 0 || trk.isDrum) ? midiToName(pitch) : '';
      key.addEventListener('mousedown', () => auditionNote(trk, pitch, 0.85, 0.32));
      keysCol.appendChild(key);

      const row = document.createElement('div');
      row.className = 'daw-pr-row' + (black ? ' is-black' : '') + (pitch % 12 === 0 ? ' is-c' : '');
      row.style.height = rowH + 'px';
      row.dataset.pitch = String(pitch);
      grid.appendChild(row);
    }

    // Dynamic Quantization / Snap Graduations
    const inc = editorSnap;
    for (let s = 0; s < totalSteps; s += inc) {
      const line = document.createElement('div');
      const isBar = Math.abs(s % 16) < 0.001;
      const isBeat = Math.abs(s % 4) < 0.001;
      line.className = 'daw-pr-vline' + (isBar ? ' is-bar' : isBeat ? ' is-beat' : ' is-sub');
      line.style.left = (s * stepW) + 'px';
      grid.appendChild(line);
    }

    const prPlayhead = document.createElement('div');
    prPlayhead.className = 'daw-playhead';
    prPlayhead.id = 'dawPrPlayhead';
    grid.appendChild(prPlayhead);

    const renderNotes = () => {
      grid.querySelectorAll('.daw-pr-note').forEach(el => el.remove());
      clip.notes.forEach((n) => {
        if (n.pitch < MIN_PITCH || n.pitch > MAX_PITCH) return;
        const rowIdx = MAX_PITCH - n.pitch;
        const noteEl = document.createElement('div');
        noteEl.className = 'daw-pr-note';
        noteEl.style.left = (n.step * stepW + 1) + 'px';
        noteEl.style.top = (rowIdx * rowH + 1) + 'px';
        noteEl.style.width = Math.max(8, n.length * stepW - 2) + 'px';
        noteEl.style.height = (rowH - 2) + 'px';
        noteEl.style.background = trk.color;
        noteEl.title = `${midiToName(n.pitch)} (Click to delete, drag right edge to resize)`;

        const handle = document.createElement('div');
        handle.className = 'daw-pr-note-resize';
        noteEl.appendChild(handle);

        noteEl.addEventListener('mousedown', (e) => {
          e.stopPropagation();
          if (e.target === handle) {
            const startX = e.clientX;
            const origLen = n.length;
            const onMove = (ev) => {
              const snap = ev.altKey ? FREE_SNAP : editorSnap;
              const deltaSteps = Math.round(((ev.clientX - startX) / stepW) / snap) * snap;
              n.length = clamp(origLen + deltaSteps, snap, totalSteps - n.step);
              noteEl.style.width = Math.max(8, n.length * stepW - 2) + 'px';
            };
            const onUp = () => {
              window.removeEventListener('mousemove', onMove);
              window.removeEventListener('mouseup', onUp);
              saveAutosave();
              renderArrangement();
            };
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
            return;
          }

          clip.notes = clip.notes.filter(item => item !== n);
          saveAutosave();
          renderNotes();
          renderArrangement();
        });

        grid.appendChild(noteEl);
      });
    };

    renderNotes();

    grid.addEventListener('mousedown', (e) => {
      if (e.target.closest('.daw-pr-note')) return;
      const rect = grid.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const startSnap = e.altKey ? FREE_SNAP : editorSnap;
      const rawStep = Math.floor((x / stepW) / startSnap) * startSnap;
      const step = clamp(rawStep, 0, totalSteps - startSnap);
      const pitch = clamp(MAX_PITCH - Math.floor(y / rowH), MIN_PITCH, MAX_PITCH);

      const newNote = { pitch, step, length: Math.max(startSnap, editorSnap), vel: 0.85 };
      clip.notes.push(newNote);
      auditionNote(trk, pitch, 0.85, 0.22);
      renderNotes();

      const startX = e.clientX;
      const onMove = (ev) => {
        const snap = ev.altKey ? FREE_SNAP : editorSnap;
        const deltaSteps = Math.round(((ev.clientX - startX) / stepW) / snap) * snap;
        newNote.length = clamp(editorSnap + deltaSteps, snap, totalSteps - step);
        renderNotes();
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        saveAutosave();
        renderArrangement();
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    gridScroll.addEventListener('scroll', () => {
      keysCol.scrollTop = gridScroll.scrollTop;
    });

    gridScroll.appendChild(grid);
    wrap.appendChild(keysCol);
    wrap.appendChild(gridScroll);
    els.detailBody.appendChild(wrap);

    requestAnimationFrame(() => {
      const c4Idx = MAX_PITCH - 66;
      gridScroll.scrollTop = Math.max(0, c4Idx * rowH);
      keysCol.scrollTop = gridScroll.scrollTop;
    });
  }

  /* ---------------------------------------------------------
     Synth Rack
     --------------------------------------------------------- */
  function rotaryInputMarkup(min, max, step, value, dataAttribute, dataKey, ariaLabel) {
    return `<span class="daw-knob-wrap">
      <input type="range" class="daw-rotary" min="${min}" max="${max}" step="${step}" value="${value}" ${dataAttribute}="${dataKey}" aria-label="${ariaLabel}">
      <span class="daw-knob-face" aria-hidden="true"></span>
    </span>`;
  }

  function updateRotaryKnob(input) {
    const min = Number(input.min);
    const max = Number(input.max);
    const value = Number(input.value);
    const ratio = max > min ? clamp((value - min) / (max - min), 0, 1) : 0;
    const knob = input.closest('.daw-knob-wrap');
    if (!knob) return;
    knob.style.setProperty('--knob-progress', `${ratio * 270}deg`);
    knob.style.setProperty('--knob-angle', `${-135 + ratio * 270}deg`);
  }

  function animateRotaryTo(input, target) {
    cancelAnimationFrame(input._resetFrame);
    const from = Number(input.value);
    const min = Number(input.min);
    const max = Number(input.max);
    const step = Number(input.step) || 1;
    const decimals = (input.step.split('.')[1] || '').length;
    const goal = clamp(min + Math.round((target - min) / step) * step, min, max);
    if (from === goal) return;
    const started = performance.now();
    const duration = 320;
    const tick = now => {
      const t = Math.min((now - started) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      const value = t >= 1 ? goal : clamp(min + Math.round((from + (goal - from) * eased - min) / step) * step, min, max);
      input.value = value.toFixed(decimals);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (t < 1) input._resetFrame = requestAnimationFrame(tick);
    };
    input._resetFrame = requestAnimationFrame(tick);
  }

  function initializeRotaryKnobs(container, getDefault) {
    container.querySelectorAll('input.daw-rotary').forEach(input => {
      const knob = input.closest('.daw-knob-wrap');
      if (!knob) return;
      updateRotaryKnob(input);
      input.addEventListener('input', () => updateRotaryKnob(input));
      let dragStartY = 0;
      let dragStartValue = 0;
      knob.addEventListener('dblclick', event => {
        event.preventDefault();
        const target = getDefault ? Number(getDefault(input)) : NaN;
        if (Number.isFinite(target)) animateRotaryTo(input, target);
      });
      knob.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        event.preventDefault();
        cancelAnimationFrame(input._resetFrame);
        knob.setPointerCapture(event.pointerId);
        dragStartY = event.clientY;
        dragStartValue = Number(input.value);
      });
      knob.addEventListener('pointermove', event => {
        if (!knob.hasPointerCapture(event.pointerId)) return;
        const min = Number(input.min);
        const max = Number(input.max);
        const step = Number(input.step) || 1;
        const rawValue = clamp(dragStartValue + ((dragStartY - event.clientY) / 120) * (max - min), min, max);
        const decimals = (input.step.split('.')[1] || '').length;
        const snappedValue = clamp(min + Math.round((rawValue - min) / step) * step, min, max);
        input.value = snappedValue.toFixed(decimals);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const clearDrag = event => {
        if (knob.hasPointerCapture(event.pointerId)) knob.releasePointerCapture(event.pointerId);
        updateRotaryKnob(input);
      };
      knob.addEventListener('pointerup', clearDrag);
      knob.addEventListener('pointercancel', clearDrag);
    });
  }

  function formatEffectValue(key, value) {
    if (/^f\d$/.test(key)) {
      const hz = eqPosToFreq(Number(value));
      return hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 1 : 2)} kHz` : `${Math.round(hz)} Hz`;
    }
    if (/^g\d$/.test(key)) return `${Number(value) > 0 ? '+' : ''}${Number(value).toFixed(1)} dB`;
    if (/^q\d$/.test(key)) return Number(value).toFixed(1);
    if (key === 'makeup' || key === 'drive') return `${Number(value).toFixed(1)} dB`;
    if (key === 'threshold') return `${Number(value).toFixed(1)} dB`;
    if (key === 'ratio') return `${Number(value).toFixed(1)}:1`;
    if (key === 'rate') return `${Number(value).toFixed(1)} Hz`;
    if (key === 'mix' || key === 'width' || key === 'depth' || key === 'feedback') return `${Math.round(Number(value) * 100)}%`;
    return `${Number(value).toFixed(2)}s`;
  }

  function getMixerMeterMode(target) {
    return mixerMeterModes.get(target) === 'pre' ? 'pre' : 'post';
  }

  function meterModeSwitchMarkup(target) {
    const isPostFx = getMixerMeterMode(target) === 'post';
    const label = isPostFx
      ? 'Meter mode is post-FX. Switch to pre-FX.'
      : 'Meter mode is pre-FX. Switch to post-FX.';
    return `<div class="tt-meter-mode daw-strip-meter-mode">
      <svg class="tt-meter-mode-icon daw-strip-meter-mode-icon${isPostFx ? '' : ' is-selected'}" data-meter-mode-icon="pre" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M2 12h4l3-7 4 14 4-10 3 6h2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <button type="button" class="tt-meter-mode-toggle daw-strip-meter-mode-toggle" role="switch" data-meter-mode-target="${escapeHtml(target)}" aria-checked="${isPostFx}" aria-label="${label}" title="Switch between pre-FX and post-FX metering"><span class="tt-meter-mode-knob" aria-hidden="true"></span></button>
      <svg class="tt-meter-mode-icon daw-strip-meter-mode-icon${isPostFx ? ' is-selected' : ''}" data-meter-mode-icon="post" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 3v18M12 3v18M19 3v18M2 8h6M9 15h6M16 10h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
    </div>`;
  }

  function bindMeterModeSwitch(button, target) {
    button.addEventListener('click', event => {
      event.stopPropagation();
      mixerMeterModes.set(target, getMixerMeterMode(target) === 'post' ? 'pre' : 'post');
      const isPostFx = getMixerMeterMode(target) === 'post';
      button.setAttribute('aria-checked', String(isPostFx));
      button.parentElement
        .querySelector('[data-meter-mode-icon="pre"]')
        .classList.toggle('is-selected', !isPostFx);
      button.parentElement
        .querySelector('[data-meter-mode-icon="post"]')
        .classList.toggle('is-selected', isPostFx);
      button.setAttribute(
        'aria-label',
        isPostFx
          ? 'Meter mode is post-FX. Switch to pre-FX.'
          : 'Meter mode is pre-FX. Switch to post-FX.'
      );
    });
  }

  function renderEffectRack(container, chain, target, onRefresh, trackName = '') {
    if (!container) return;
    const title = target === 'master' ? 'MASTER EFFECTS' : `TRACK EFFECTS · ${escapeHtml(trackName)}`;
    const targetLabel = target === 'master' ? 'master' : 'track';
    container.innerHTML = `
      <div class="daw-fx-rack-head">
        <span>${title}</span>
        <span class="daw-fx-add-mount"></span>
      </div>
      <div class="daw-fx-list"></div>
    `;

    const addMount = container.querySelector('.daw-fx-add-mount');
    addMount.appendChild(createCustomSelect({
      options: EFFECT_OPTIONS,
      value: '',
      placeholder: '+ ADD EFFECT',
      ariaLabel: `Add ${targetLabel} effect`,
      compact: true,
      onChange: type => {
        const effect = createEffect(type);
        if (!effect) return;
        chain.push(effect);
        saveAutosave();
        rebuildLiveBus();
        onRefresh();
      }
    }));

    const list = container.querySelector('.daw-fx-list');
    chain.forEach(effect => {
      const definition = EFFECT_DEFINITIONS[effect.type];
      if (!definition) return;
      const card = document.createElement('section');
      card.className = 'daw-fx-unit' + (effect.type === 'parametricEq' ? ' is-eq' : '');
      const widthPercent = Math.round(clamp(effect.width ?? 1, 0, 2) * 100);
      const imagerDisplay = effect.type === 'stereoWidener'
        ? `<canvas class="daw-imager-scope" data-imager-scope="${escapeHtml(effect.id)}" width="192" height="192" role="img" aria-label="Stereo phase scope: mono vertical, stereo spread horizontal"></canvas>
          <div class="daw-imager-display" role="img" aria-label="Stereo image width ${widthPercent}%">
            <div class="daw-imager-display-head" style="justify-content:flex-end"><strong data-imager-width>${widthPercent}%</strong></div>
            <div class="daw-imager-scale" style="--imager-position:${widthPercent / 2}%">
              <span class="daw-imager-scale-fill"></span>
              <span class="daw-imager-scale-marker"></span>
            </div>
            <div class="daw-imager-scale-labels"><span>MONO</span><span>ORIGINAL</span><span>WIDE</span></div>
          </div>`
        : '';
      const switchesMarkup = (definition.switches || []).map(toggle => {
        const enabled = effect[toggle.key] === true;
        return `<button type="button" class="daw-fx-switch${enabled ? ' is-active' : ''}" data-fx-switch="${toggle.key}" aria-pressed="${enabled}">
          <span>${toggle.label}</span>
          <strong data-switch-state>${enabled ? 'ON' : 'OFF'}</strong>
        </button>`;
      }).join('');
      card.innerHTML = `
        <div class="daw-fx-unit-head">
          <strong>${definition.label}</strong>
          <button type="button" class="daw-fx-remove" aria-label="Remove ${definition.label}" title="Remove effect">${ICONS.trash}</button>
        </div>
        ${imagerDisplay}
        <div class="daw-fx-controls">
          ${definition.controls.map(control => `
            <label class="daw-ctrl daw-knob-ctrl daw-fx-ctrl" data-fx-id="${escapeHtml(effect.id)}" data-fx-param="${control.key}">
              <span>${control.label}<em data-fx-value>${formatEffectValue(control.key, effect[control.key])}</em></span>
              ${rotaryInputMarkup(control.min, control.max, control.step, effect[control.key], 'data-fx-control', control.key, `${definition.label} ${control.label}`)}
            </label>
          `).join('')}
          ${switchesMarkup}
        </div>
      `;
      card.querySelector('.daw-fx-remove').addEventListener('click', () => {
        const index = chain.findIndex(item => item.id === effect.id);
        if (index < 0) return;
        chain.splice(index, 1);
        saveAutosave();
        rebuildLiveBus();
        onRefresh();
      });
      card.querySelectorAll('.daw-fx-ctrl').forEach(control => {
        const input = control.querySelector('.daw-rotary');
        input.addEventListener('input', () => {
          const currentEffect = chain.find(item => item.id === control.dataset.fxId);
          if (!currentEffect) return;
          const key = control.dataset.fxParam;
          const value = Number(input.value);
          currentEffect[key] = value;
          control.querySelector('[data-fx-value]').textContent = formatEffectValue(key, value);
          if (key === 'width' && currentEffect.type === 'stereoWidener') {
            const widthPercent = Math.round(value * 100);
            const display = card.querySelector('.daw-imager-display');
            display.style.setProperty('--imager-position', `${value / 2 * 100}%`);
            display.setAttribute('aria-label', `Stereo image width ${widthPercent}%`);
            display.querySelector('[data-imager-width]').textContent = `${widthPercent}%`;
          }
          if (key === 'decay') rebuildLiveBus();
          else syncLiveBusParams();
          saveAutosave();
        });
      });
      card.querySelectorAll('.daw-fx-switch').forEach(button => {
        button.addEventListener('click', () => {
          const currentEffect = chain.find(item => item.id === effect.id);
          if (!currentEffect) return;
          const key = button.dataset.fxSwitch;
          currentEffect[key] = !currentEffect[key];
          button.setAttribute('aria-pressed', String(currentEffect[key]));
          button.classList.toggle('is-active', currentEffect[key]);
          button.querySelector('[data-switch-state]').textContent = currentEffect[key] ? 'ON' : 'OFF';
          syncLiveBusParams();
          saveAutosave();
        });
      });
      list.appendChild(card);
    });

    if (!chain.length) {
      list.innerHTML = '<span class="daw-fx-empty">No effects inserted.</span>';
    }
    initializeRotaryKnobs(container, input => {
      const control = input.closest('.daw-fx-ctrl');
      const effect = chain.find(item => item.id === control?.dataset.fxId);
      return effect ? EFFECT_DEFINITIONS[effect.type]?.defaults[control.dataset.fxParam] : undefined;
    });
  }

  function renderKitRack(trk) {
    const wrap = document.createElement('div');
    wrap.className = 'daw-synth-rack daw-kit-rack';
    const kits = [{ id: null, name: 'SYNTH 808' }, ...availableKits];
    wrap.innerHTML = `
      <div class="daw-synth-head">
        <div class="daw-synth-info">${kitsLoaded ? 'Choose a drum kit, then click the pads to audition it.' : 'Loading drum kits…'}</div>
      </div>
      <div class="daw-rack-list" role="listbox" aria-label="Drum kits">
        ${kits.map(kit => `<button type="button" class="daw-rack-item${(trk.kitId || null) === kit.id ? ' is-active' : ''}" data-kit="${escapeHtml(kit.id || '')}">${escapeHtml(kit.name)}</button>`).join('')}
      </div>
      <div class="daw-drum-pads">
        ${DRUM_VOICES.map(v => `<button type="button" class="daw-pad-btn" data-pitch="${v.pitch}" style="--v-color:${v.color}">${v.name}</button>`).join('')}
      </div>`;
    els.detailBody.appendChild(wrap);
    wrap.querySelectorAll('.daw-rack-item').forEach(btn => {
      btn.addEventListener('click', () => {
        trk.kitId = btn.dataset.kit || null;
        saveAutosave();
        renderArrangement();
        renderSynthRack();
        auditionNote(trk, 36, 0.92);
      });
    });
    wrap.querySelectorAll('.daw-pad-btn').forEach(btn => {
      btn.addEventListener('mousedown', () => auditionNote(trk, Number(btn.dataset.pitch), 0.92));
    });
  }

  function renderSampleRack(trk) {
    const wrap = document.createElement('div');
    wrap.className = 'daw-synth-rack daw-sample-rack';
    const query = sampleSearch.trim().toLowerCase();
    const selectedClip = getSelectedClip();
    const list = userSamples.filter(sample => !query || sample.name.toLowerCase().includes(query));
    wrap.innerHTML = `
      <div class="daw-sample-bar">
        <input type="search" class="daw-input daw-sample-search" placeholder="Search samples…" aria-label="Search samples" value="${escapeHtml(sampleSearch)}">
        <button type="button" class="daw-mini-btn" id="dawSampleBrowse">ADD FILES</button>
        <input type="file" id="dawSampleFile" accept="audio/*" multiple hidden>
      </div>
      <div class="daw-sample-drop" id="dawSampleDrop">
        ${list.length ? list.map(sample => `
          <div class="daw-rack-item daw-sample-item${clipSampleId(trk, selectedClip) === sample.id ? ' is-active' : ''}" data-sample="${escapeHtml(sample.id)}" role="option">
            <span class="daw-sample-name">${escapeHtml(sample.name)}</span>
            ${sample.user ? '<button type="button" class="daw-sample-del" title="Delete sample" aria-label="Delete sample">×</button>' : ''}
          </div>`).join('')
          : `<div class="daw-empty-detail">${samplesLoaded ? (query ? 'No matching sample.' : 'No samples yet — drop audio files here.') : 'Loading samples…'}</div>`}
      </div>`;
    els.detailBody.appendChild(wrap);

    const search = wrap.querySelector('.daw-sample-search');
    search.addEventListener('input', () => {
      sampleSearch = search.value;
      const pos = search.selectionStart;
      renderSynthRack();
      const next = els.detailBody.querySelector('.daw-sample-search');
      if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    });
    const fileInput = wrap.querySelector('#dawSampleFile');
    wrap.querySelector('#dawSampleBrowse').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => { addSampleFiles(Array.from(fileInput.files)); fileInput.value = ''; });

    const drop = wrap.querySelector('#dawSampleDrop');
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('is-dragover'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('is-dragover'));
    drop.addEventListener('drop', e => {
      e.preventDefault();
      drop.classList.remove('is-dragover');
      addSampleFiles(Array.from(e.dataTransfer.files || []));
    });
    drop.querySelectorAll('.daw-sample-item').forEach(item => {
      item.addEventListener('click', async (e) => {
        const id = item.dataset.sample;
        if (e.target.closest('.daw-sample-del')) {
          deleteSample(id);
          return;
        }
        const targetClip = getSelectedClip();
        if (!targetClip) {
          showToast('Select a clip in the timeline first.');
          return;
        }
        targetClip.sampleId = id;
        await ensureSampleBuffer(id).catch(() => null);
        saveAutosave();
        renderArrangement();
        renderSynthRack();
        auditionSample(trk, targetClip);
      });
    });
  }

  function renderSynthRack() {
    els.detailBody.innerHTML = '';
    const trk = getSelectedTrack();
    if (!trk) {
      els.detailBody.innerHTML = '<div class="daw-empty-detail">No tracks yet. Use + above to create one.</div>';
      return;
    }
    if (trk.kind === 'drum') { renderKitRack(trk); return; }
    if (trk.kind === 'audio') { renderSampleRack(trk); return; }
    const p = trk.synthParams;

    const wrap = document.createElement('div');
    wrap.className = 'daw-synth-rack';
    wrap.innerHTML = `
      <div class="daw-synth-head">
        <div class="daw-synth-preset-row">
          <span class="daw-label">INSTRUMENT PRESET</span>
          <span id="dawSynthPresetMount"></span>
        </div>
        <div class="daw-synth-info">
          ${trk.isDrum ? 'Drum Machine' : 'RTWAS — Real-time Web Audio Synthesizer'}
        </div>
      </div>

      ${!trk.isDrum ? `
        <div class="daw-synth-grid">
          <div class="daw-synth-card">
            <div class="daw-card-title">OSCILLATOR & FM</div>
            <div class="daw-ctrl daw-waveform-control"><span>Waveform</span>
              <span id="dawWaveSelectMount"></span>
            </div>
            <label class="daw-ctrl daw-knob-ctrl"><span>Detune <em data-val="detune">${p.detune} ct</em></span>
              ${rotaryInputMarkup(0, 45, 1, p.detune, 'data-param', 'detune', 'Detune')}
            </label>
            <label class="daw-ctrl daw-knob-ctrl"><span>FM Amount <em data-val="fmAmount">${p.fmAmount}</em></span>
              ${rotaryInputMarkup(0, 500, 5, p.fmAmount, 'data-param', 'fmAmount', 'FM Amount')}
            </label>
            <label class="daw-ctrl daw-knob-ctrl"><span>FM Ratio <em data-val="fmRatio">${p.fmRatio}</em></span>
              ${rotaryInputMarkup(0.5, 8, 0.5, p.fmRatio, 'data-param', 'fmRatio', 'FM Ratio')}
            </label>
          </div>

          <div class="daw-synth-card">
            <div class="daw-card-title">FILTER & DRIVE</div>
            <label class="daw-ctrl daw-knob-ctrl"><span>Cutoff <em data-val="cutoff">${p.cutoff} Hz</em></span>
              ${rotaryInputMarkup(120, 12000, 20, p.cutoff, 'data-param', 'cutoff', 'Cutoff')}
            </label>
            <label class="daw-ctrl daw-knob-ctrl"><span>Resonance <em data-val="resonance">${p.resonance}</em></span>
              ${rotaryInputMarkup(0.5, 18, 0.2, p.resonance, 'data-param', 'resonance', 'Resonance')}
            </label>
            <label class="daw-ctrl daw-knob-ctrl"><span>Drive <em data-val="drive">${Math.round(p.drive * 100)}%</em></span>
              ${rotaryInputMarkup(0, 1, 0.02, p.drive, 'data-param', 'drive', 'Drive')}
            </label>
          </div>

          <div class="daw-synth-card">
            <div class="daw-card-title">ADSR ENVELOPE</div>
            <label class="daw-ctrl daw-knob-ctrl"><span>Attack <em data-val="attack">${p.attack}s</em></span>
              ${rotaryInputMarkup(0.002, 1.2, 0.005, p.attack, 'data-param', 'attack', 'Attack')}
            </label>
            <label class="daw-ctrl daw-knob-ctrl"><span>Decay <em data-val="decay">${p.decay}s</em></span>
              ${rotaryInputMarkup(0.02, 2, 0.02, p.decay, 'data-param', 'decay', 'Decay')}
            </label>
            <label class="daw-ctrl daw-knob-ctrl"><span>Sustain <em data-val="sustain">${Math.round(p.sustain * 100)}%</em></span>
              ${rotaryInputMarkup(0, 1, 0.02, p.sustain, 'data-param', 'sustain', 'Sustain')}
            </label>
            <label class="daw-ctrl daw-knob-ctrl"><span>Release <em data-val="release">${p.release}s</em></span>
              ${rotaryInputMarkup(0.02, 2.5, 0.02, p.release, 'data-param', 'release', 'Release')}
            </label>
          </div>
        </div>
      ` : `
        <div class="daw-drum-pads">
          ${DRUM_VOICES.map(v => `<button type="button" class="daw-pad-btn" data-pitch="${v.pitch}" style="--v-color:${v.color}">${v.name}</button>`).join('')}
        </div>
      `}

      <div class="daw-audition-keys" id="dawAuditionKeys"></div>
    `;

    els.detailBody.appendChild(wrap);

    const presetMount = $('#dawSynthPresetMount');
    presetMount.appendChild(createCustomSelect({
      options: Object.entries(SYNTH_PRESETS).filter(([, pr]) => !pr.isDrum).map(([id, pr]) => ({ value: id, label: pr.name })),
      value: trk.presetId,
      ariaLabel: 'Instrument Preset',
      onChange: (id) => {
        const pr = SYNTH_PRESETS[id];
        if (!pr) return;
        trk.presetId = id;
        trk.isDrum = !!pr.isDrum;
        trk.synthParams = clone(pr.params);
        saveAutosave();
        renderArrangement();
        renderSynthRack();
      }
    }));

    const waveMount = $('#dawWaveSelectMount');
    if (waveMount) {
      waveMount.innerHTML = `<div class="daw-waveform-options" role="group" aria-label="Oscillator Waveform">
        ${Object.entries(WAVEFORM_SHAPES).map(([waveform, path]) => `
          <button type="button" class="daw-waveform-btn" data-waveform="${waveform}" aria-label="${waveform} wave" title="${waveform} wave">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>
          </button>
        `).join('')}
      </div>`;
      waveMount.querySelectorAll('.daw-waveform-btn').forEach(button => {
        const waveform = button.dataset.waveform;
        button.setAttribute('aria-pressed', String(p.waveform === waveform));
        button.addEventListener('click', () => {
          p.waveform = waveform;
          waveMount.querySelectorAll('.daw-waveform-btn').forEach(waveButton => {
            waveButton.setAttribute('aria-pressed', String(waveButton === button));
          });
          saveAutosave();
        });
      });
    }

    initializeRotaryKnobs(wrap, input => SYNTH_PRESETS[trk.presetId]?.params[input.dataset.param]);
    wrap.querySelectorAll('[data-param]').forEach(input => {
      const key = input.dataset.param;
      input.addEventListener('input', () => {
        const val = Number(input.value);
        p[key] = val;
        const badge = wrap.querySelector(`[data-val="${key}"]`);
        if (badge) {
          if (key === 'cutoff') badge.textContent = `${val} Hz`;
          else if (key === 'detune') badge.textContent = `${val} ct`;
          else if (key === 'drive' || key === 'sustain') badge.textContent = `${Math.round(val * 100)}%`;
          else if (['attack', 'decay', 'release'].includes(key)) badge.textContent = `${val}s`;
          else badge.textContent = String(val);
        }
        saveAutosave();
      });
    });

    wrap.querySelectorAll('.daw-pad-btn').forEach(btn => {
      btn.addEventListener('mousedown', () => auditionNote(trk, Number(btn.dataset.pitch), 0.92));
    });

    const keysBar = $('#dawAuditionKeys');
    if (!trk.isDrum) {
      for (let m = 48; m <= 72; m++) {
        const k = document.createElement('button');
        k.type = 'button';
        k.className = 'daw-mini-key' + (isBlackKey(m) ? ' is-black' : '');
        k.textContent = m % 12 === 0 ? midiToName(m) : '';
        k.title = midiToName(m);
        k.addEventListener('mousedown', () => auditionNote(trk, m, 0.85, 0.45));
        keysBar.appendChild(k);
      }
    }
  }

  /* ---------------------------------------------------------
     Mixer & Master FX
     --------------------------------------------------------- */
  function selectMixerFxTarget(target) {
    if (selectedMixerFxTarget === target) return;
    selectedMixerFxTarget = target;
    renderMixer();
  }

  function renderMixer() {
    els.detailBody.innerHTML = '';
    if (selectedMixerFxTarget !== 'master' && !project.tracks.some(trk => trk.id === selectedMixerFxTarget)) {
      selectedMixerFxTarget = 'master';
    }
    const workspace = document.createElement('div');
    workspace.className = 'daw-mixer-workspace';
    const wrap = document.createElement('div');
    wrap.className = 'daw-mixer';

    project.tracks.forEach(trk => {
      const strip = document.createElement('div');
      strip.className = 'daw-strip' + (trk.id === selectedMixerFxTarget ? ' is-selected' : '');
      strip.title = `Click to edit effects for ${trk.name}`;
      strip.style.setProperty('--trk-color', trk.color);
      strip.innerHTML = `
        <div class="daw-strip-body">
          <div class="daw-strip-main">
            <div class="daw-strip-head">${escapeHtml(trk.name)}</div>
            <div class="daw-strip-knobs">
              <label class="daw-strip-ctl"><span>PAN</span>
                ${rotaryInputMarkup(-1, 1, 0.05, trk.pan, 'data-m', 'pan', 'Pan')}
              </label>
              <label class="daw-strip-ctl"><span>LOW</span>
                ${rotaryInputMarkup(-12, 12, 0.5, trk.eqLow, 'data-m', 'eqLow', 'Low EQ')}
              </label>
              <label class="daw-strip-ctl"><span>HIGH</span>
                ${rotaryInputMarkup(-12, 12, 0.5, trk.eqHigh, 'data-m', 'eqHigh', 'High EQ')}
              </label>
              <label class="daw-strip-ctl"><span>REV</span>
                ${rotaryInputMarkup(0, 1, 0.02, trk.reverbSend, 'data-m', 'reverbSend', 'Reverb Send')}
              </label>
              <label class="daw-strip-ctl"><span>DLY</span>
                ${rotaryInputMarkup(0, 1, 0.02, trk.delaySend, 'data-m', 'delaySend', 'Delay Send')}
              </label>
            </div>
            <div class="daw-strip-fader-wrap">
              <span class="daw-strip-volume-label">VOL</span>
              ${rotaryInputMarkup(0, 1.2, 0.01, trk.volume, 'data-m', 'volume', 'Track Volume')}
              <span class="daw-fader-val">${Math.round(trk.volume * 100)}%</span>
            </div>
            <div class="daw-strip-ms">
              <button type="button" class="daw-ms-btn ${trk.mute ? 'is-mute' : ''}" data-act="mute">M</button>
              <button type="button" class="daw-ms-btn ${trk.solo ? 'is-solo' : ''}" data-act="solo">S</button>
              ${meterModeSwitchMarkup(trk.id)}
            </div>
          </div>
          <div class="daw-strip-meter-wrap">
            <div class="daw-strip-meter" title="Stereo track level (left / right)">
              <div class="daw-strip-meter-channel" title="Left channel"><div class="daw-strip-meter-fill" data-meter-trk-l="${escapeHtml(trk.id)}"></div></div>
              <div class="daw-strip-meter-channel" title="Right channel"><div class="daw-strip-meter-fill" data-meter-trk-r="${escapeHtml(trk.id)}"></div></div>
            </div>
          </div>
        </div>
      `;
      bindMeterModeSwitch(strip.querySelector('.daw-strip-meter-mode-toggle'), trk.id);

      initializeRotaryKnobs(strip, input => {
        const prop = input.dataset.m;
        if (prop === 'volume') return 0.82;
        if (prop === 'reverbSend') return trk.isDrum ? 0.12 : 0.25;
        if (prop === 'delaySend') return trk.isDrum ? 0.04 : 0.18;
        return 0;
      });
      strip.querySelectorAll('[data-m]').forEach(inp => {
        inp.addEventListener('input', () => {
          const prop = inp.dataset.m;
          trk[prop] = Number(inp.value);
          if (prop === 'volume') {
            strip.querySelector('.daw-fader-val').textContent = `${Math.round(trk.volume * 100)}%`;
          }
          syncLiveBusParams();
          saveAutosave();
        });
      });

      strip.querySelector('[data-act="mute"]').addEventListener('click', () => {
        trk.mute = !trk.mute;
        saveAutosave();
        syncLiveBusParams();
        renderArrangement();
        renderMixer();
      });
      strip.querySelector('[data-act="solo"]').addEventListener('click', () => {
        trk.solo = !trk.solo;
        saveAutosave();
        syncLiveBusParams();
        renderArrangement();
        renderMixer();
      });
      strip.addEventListener('click', event => {
        if (event.target.closest('button, input, label, .daw-knob-wrap')) return;
        selectMixerFxTarget(trk.id);
      });

      wrap.appendChild(strip);
    });

    const master = document.createElement('div');
    master.className = 'daw-strip daw-strip-master';
    if (selectedMixerFxTarget === 'master') master.classList.add('is-selected');
    master.title = 'Click to edit master effects';
    master.innerHTML = `
      <div class="daw-strip-body">
        <div class="daw-strip-main">
          <div class="daw-strip-head">MASTER FX</div>
          <div class="daw-strip-knobs">
            <label class="daw-strip-ctl"><span>REV</span>
              ${rotaryInputMarkup(0, 1, 0.02, project.reverbMix, 'data-fx', 'reverbMix', 'Reverb Mix')}
            </label>
            <label class="daw-strip-ctl"><span>DLY</span>
              ${rotaryInputMarkup(0, 1, 0.02, project.delayMix, 'data-fx', 'delayMix', 'Delay Mix')}
            </label>
            <label class="daw-strip-ctl"><span>TIME</span>
              ${rotaryInputMarkup(0.05, 1, 0.01, project.delayTime, 'data-fx', 'delayTime', 'Delay Time')}
            </label>
            <label class="daw-strip-ctl"><span>FB</span>
              ${rotaryInputMarkup(0, 0.82, 0.02, project.delayFeedback, 'data-fx', 'delayFeedback', 'Delay Feedback')}
            </label>
          </div>
          <div class="daw-strip-fader-wrap">
            <span class="daw-strip-volume-label">VOL</span>
            ${rotaryInputMarkup(0, 1.2, 0.01, project.masterVolume, 'data-fx', 'masterVolume', 'Master Volume')}
            <span class="daw-fader-val">${Math.round(project.masterVolume * 100)}%</span>
          </div>
          <div class="daw-strip-ms daw-strip-ms-master">
            ${meterModeSwitchMarkup('master')}
          </div>
        </div>
        <div class="daw-strip-meter-wrap">
          <div class="daw-strip-meter" title="Stereo master level (left / right)">
            <div class="daw-strip-meter-channel" title="Left channel"><div class="daw-strip-meter-fill" id="dawMixerMasterMeterL"></div></div>
            <div class="daw-strip-meter-channel" title="Right channel"><div class="daw-strip-meter-fill" id="dawMixerMasterMeterR"></div></div>
          </div>
        </div>
      </div>
    `;
    bindMeterModeSwitch(master.querySelector('.daw-strip-meter-mode-toggle'), 'master');
    initializeRotaryKnobs(master, input => ({ masterVolume: 0.85, reverbMix: 0.25, delayMix: 0.18, delayTime: 0.375, delayFeedback: 0.36 })[input.dataset.fx]);
    master.querySelectorAll('[data-fx]').forEach(inp => {
      inp.addEventListener('input', () => {
        const prop = inp.dataset.fx;
        project[prop] = Number(inp.value);
        if (prop === 'masterVolume') {
          master.querySelector('.daw-fader-val').textContent = `${Math.round(project.masterVolume * 100)}%`;
        }
        syncLiveBusParams();
        saveAutosave();
      });
    });
    master.addEventListener('click', event => {
      if (event.target.closest('button, input, label, .daw-knob-wrap')) return;
      selectMixerFxTarget('master');
    });

    wrap.appendChild(master);
    workspace.appendChild(wrap);
    const fxRack = document.createElement('div');
    fxRack.className = 'daw-effect-rack daw-mixer-effect-rack';
    workspace.appendChild(fxRack);
    els.detailBody.appendChild(workspace);
    if (selectedMixerFxTarget === 'master') {
      renderEffectRack(fxRack, project.masterFxChain, 'master', renderMixer);
    } else {
      const selectedTrack = project.tracks.find(trk => trk.id === selectedMixerFxTarget);
      renderEffectRack(fxRack, selectedTrack.fxChain, 'track', renderMixer, selectedTrack.name);
    }
  }

  /* ---------------------------------------------------------
     Playhead & Meter Animation Loop
     --------------------------------------------------------- */
  function updatePlayheads() {
    if (!uiBuilt) return;
    const displayStep = currentStep % (songBars() * STEPS_PER_BAR);
    const bar = Math.floor(displayStep / STEPS_PER_BAR) + 1;
    const beat = Math.floor((displayStep % STEPS_PER_BAR) / 4) + 1;
    const sec = displayStep * stepDurationSeconds();
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(Math.floor(sec % 60)).padStart(2, '0');

    els.lcd.textContent = `BAR ${String(bar).padStart(2, '0')}:${beat} · ${mm}:${ss}`;

    if (els.arrPlayhead) {
      els.arrPlayhead.style.left = ((displayStep / STEPS_PER_BAR) * BAR_WIDTH) + 'px';
    }

    const prHead = $('#dawPrPlayhead');
    const clip = getSelectedClip();
    if (prHead && clip) {
      const clipStart = clip.startBar * STEPS_PER_BAR;
      const clipEnd = (clip.startBar + clip.lengthBars) * STEPS_PER_BAR;
      if (displayStep >= clipStart && displayStep < clipEnd) {
        prHead.style.display = 'block';
        const stepW = editorSnap === 0.5 ? 32 : 26;
        prHead.style.left = ((displayStep - clipStart) * stepW) + 'px';
      } else {
        prHead.style.display = 'none';
      }
    }

    if (activeDetailTab === 'editor' && clip) {
      const clipStart = clip.startBar * STEPS_PER_BAR;
      const localStep = Math.floor(displayStep) - clipStart;
      els.detailBody.querySelectorAll('.daw-step-pad.is-playhead').forEach(el => el.classList.remove('is-playhead'));
      if (isPlaying && localStep >= 0 && localStep < clip.lengthBars * STEPS_PER_BAR) {
        els.detailBody.querySelectorAll(`.daw-step-pad[data-step="${localStep}"]`).forEach(el => el.classList.add('is-playhead'));
      }
    }
  }

  function readPeakPercent(analyser, buf) {
    if (!analyser || !buf) return 0;
    analyser.getByteTimeDomainData(buf);
    let peak = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = Math.abs(buf[i] - 128) / 128;
      if (v > peak) peak = v;
    }
    return Math.min(100, Math.round(peak * 145));
  }

  function drawImagerScope(canvas, processor) {
    const context = canvas.getContext('2d');
    const center = canvas.width / 2;
    const radius = center - 7;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#41483e';
    context.lineWidth = 1;
    context.beginPath();
    context.arc(center, center, radius, 0, Math.PI * 2);
    context.moveTo(center - radius, center);
    context.lineTo(center + radius, center);
    context.moveTo(center, center - radius);
    context.lineTo(center, center + radius);
    context.stroke();
    if (!processor?.analyser) return;
    processor.analyser.left.getFloatTimeDomainData(processor.scopeLeft);
    processor.analyser.right.getFloatTimeDomainData(processor.scopeRight);
    context.save();
    context.beginPath();
    context.arc(center, center, radius, 0, Math.PI * 2);
    context.clip();
    context.strokeStyle = '#7dff9b';
    context.lineWidth = 1.2;
    context.beginPath();
    for (let i = 0; i < processor.scopeLeft.length; i++) {
      const left = processor.scopeLeft[i];
      const right = processor.scopeRight[i];
      const x = center + (left - right) * 0.5 * radius;
      const y = center - (left + right) * 0.5 * radius;
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();
    context.restore();
  }

  function startVisualLoop() {
    cancelAnimationFrame(rafId);
    const masterDataL = new Uint8Array(256);
    const masterDataR = new Uint8Array(256);
    const trkDataL = new Uint8Array(128);
    const trkDataR = new Uint8Array(128);

    const tick = () => {
      if (!isOpen) return;
      updatePlayheads();

      const masterPctL = isPlaying ? readPeakPercent(liveAnalyserL, masterDataL) : 0;
      const masterPctR = isPlaying ? readPeakPercent(liveAnalyserR, masterDataR) : 0;
      if (els.meterL && els.meterR) {
        els.meterL.style.setProperty('--lvl', masterPctL + '%');
        els.meterR.style.setProperty('--lvl', masterPctR + '%');
      }

      if (activeDetailTab === 'mixer') {
        const processors = liveBus
          ? selectedMixerFxTarget === 'master'
            ? liveBus.masterFxProcessors
            : liveBus.trackBuses.get(selectedMixerFxTarget)?.fxProcessors
          : null;
        els.detailBody.querySelectorAll('[data-imager-scope]').forEach(canvas => {
          const processor = processors?.find(item => item.id === canvas.dataset.imagerScope);
          drawImagerScope(canvas, processor);
        });
        const mixerMasterL = $('#dawMixerMasterMeterL');
        const mixerMasterR = $('#dawMixerMasterMeterR');
        const masterMeterMode = getMixerMeterMode('master');
        const masterMeterPair = liveBus
          ? (masterMeterMode === 'pre' ? liveBus.masterPreAnalyser : liveBus.masterPostAnalyser)
          : null;
        const mixerMasterPctL = isPlaying && masterMeterPair ? readPeakPercent(masterMeterPair.left, masterDataL) : 0;
        const mixerMasterPctR = isPlaying && masterMeterPair ? readPeakPercent(masterMeterPair.right, masterDataR) : 0;
        if (mixerMasterL) mixerMasterL.style.setProperty('--lvl', mixerMasterPctL + '%');
        if (mixerMasterR) mixerMasterR.style.setProperty('--lvl', mixerMasterPctR + '%');
        if (liveBus) {
          els.detailBody.querySelectorAll('[data-meter-trk-l]').forEach(el => {
            const tb = liveBus.trackBuses.get(el.dataset.meterTrkL);
            const mode = getMixerMeterMode(el.dataset.meterTrkL);
            const pair = tb ? (mode === 'pre' ? tb.preAnalyser : tb.postAnalyser) : null;
            const pct = isPlaying && pair ? readPeakPercent(pair.left, trkDataL) : 0;
            el.style.setProperty('--lvl', pct + '%');
          });
          els.detailBody.querySelectorAll('[data-meter-trk-r]').forEach(el => {
            const tb = liveBus.trackBuses.get(el.dataset.meterTrkR);
            const mode = getMixerMeterMode(el.dataset.meterTrkR);
            const pair = tb ? (mode === 'pre' ? tb.preAnalyser : tb.postAnalyser) : null;
            const pct = isPlaying && pair ? readPeakPercent(pair.right, trkDataR) : 0;
            el.style.setProperty('--lvl', pct + '%');
          });
        }
      }

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  /* ---------------------------------------------------------
     Open / Close & Keyboard Shortcuts
     --------------------------------------------------------- */
  const QWERTY_MAP = {
    KeyZ: 48, KeyS: 49, KeyX: 50, KeyD: 51, KeyC: 52, KeyV: 53, KeyG: 54,
    KeyB: 55, KeyH: 56, KeyN: 57, KeyJ: 58, KeyM: 59,
    KeyQ: 60, Digit2: 61, KeyW: 62, Digit3: 63, KeyE: 64, KeyR: 65, Digit5: 66,
    KeyT: 67, Digit6: 68, KeyY: 69, Digit7: 70, KeyU: 71, KeyI: 72
  };

  function openDaw() {
    if (isOpen) return;
    buildUI();
    isOpen = true;
    preloadAssets();
    dawOverlay.hidden = false;
    dawOverlay.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    renderAll();
    startVisualLoop();
    playStudioOpenSound();
  }

  function closeDaw() {
    if (!isOpen) return;
    if (window.playFocusSound) window.playFocusSound(0.8);
    closeActivePopover();
    closeProjectReplacementConfirmation();
    stopPlayback();
    disposeLiveBus();
    isOpen = false;
    cancelAnimationFrame(rafId);
    dawOverlay.hidden = true;
    dawOverlay.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  btnOpenDaw.addEventListener('click', openDaw);

  document.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    const tag = (e.target && e.target.tagName) || '';
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (e.key === 'Escape') {
      e.preventDefault();
      if (activePopover) {
        closeActivePopover();
      } else if (els.confirmModal && !els.confirmModal.hidden) {
        closeProjectReplacementConfirmation();
      } else {
        closeDaw();
      }
      return;
    }
    if (isTyping) return;

    if (e.code === 'Space') {
      e.preventDefault();
      if (isPlaying) pausePlayback();
      else startPlayback();
      return;
    }

    if (e.key === 'Delete') {
      const trk = getSelectedTrack();
      const clip = getSelectedClip();
      if (trk && clip) {
        e.preventDefault();
        deleteClip(trk, clip);
      }
      return;
    }

    if (qwertyEnabled && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && QWERTY_MAP[e.code] !== undefined) {
      const trk = getSelectedTrack();
      if (trk && trk.kind === 'instrument') {
        auditionNote(trk, QWERTY_MAP[e.code], 0.85, 0.35);
      }
    }
  });
})();
