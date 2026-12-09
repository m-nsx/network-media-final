'use strict';
/* =========================================================
   VINYL ROOM — Logic
   - Configuration: window.PLAYER_CONFIG (player-config.js)
   - Record shelf: loaded from list.json or the file:// local manifest
   - Sequence: sleeve -> disc -> turntable -> playback
   - Audio: native HTMLAudioElement playback from assets/discs/
   ========================================================= */
(() => {

/* ---------------------------------------------------------
   Configuration (merged with player-config.js)
   --------------------------------------------------------- */
const USER_CFG = window.PLAYER_CONFIG || {};
const CFG = {
  discsDir: USER_CFG.discsDir || 'assets/discs/',
  manifestFile: USER_CFG.manifestFile || ((USER_CFG.discsDir || 'assets/discs/') + 'list.json'),
  defaultArtist: USER_CFG.defaultArtist || 'MNSX',
  playback: Object.assign({
    defaultVolume: 80,
    seekStepSeconds: 5,
    restingArmAngle: 100,
    spinSpeedDegPerSec: 200,
    minPlaybackRate: 0.25,
    audioStartDelayMs: 0,
    realTempoDelayMs: 0,
    platterAccel: 1.8,
    platterDecel: 1.3,
  }, USER_CFG.playback, {
    armSpeed: Object.assign({
      dropping: 3.2,
      playing: 14,
      paused: 5,
      returning: 3.2,
    }, USER_CFG.playback && USER_CFG.playback.armSpeed),
  }),
  animations: Object.assign({
    pickFlyMs: 750,
    backdropFadeInMs: 500,
    openSleeveFrontMs: 750,
    openSleeveVinylMs: 950,
    takeDiscFlyMs: 1200,
    takeSleeveFlyMs: 850,
    takeSleeveDelayMs: 260,
    backdropFadeOutMs: 700,
    platterLandMs: 450,
    cancelVinylReturnMs: 750,
    cancelSleeveReturnMs: 800,
    ejectSleeveFlyMs: 850,
    ejectDiscFlyMs: 1100,
    ejectDiscDelayMs: 300,
    ejectVinylInMs: 850,
    ejectFrontBounceMs: 450,
    ejectShelfReturnMs: 850,
    scrollDurationMs: 650,
    toastDurationMs: 3400,
  }, USER_CFG.animations),
  artStyles: Array.isArray(USER_CFG.artStyles) && USER_CFG.artStyles.length
    ? USER_CFG.artStyles
    : ['rings', 'waves', 'bars', 'sun', 'tri', 'grid', 'checker', 'halftone'],
  palettes: Array.isArray(USER_CFG.palettes) && USER_CFG.palettes.length
    ? USER_CFG.palettes
    : [
      { bg:'#2b2b2b', fg:'#c1c1bd', ac:'#ff4040', label:'#ff4040', ink:'#2b2b2b' },
      { bg:'#c1c1bd', fg:'#2b2b2b', ac:'#ff4040', label:'#2b2b2b', ink:'#c1c1bd' },
      { bg:'#ff4040', fg:'#2b2b2b', ac:'#c1c1bd', label:'#2b2b2b', ink:'#ff4040' },
      { bg:'#ecebe6', fg:'#2b2b2b', ac:'#ff4040', label:'#ff4040', ink:'#ecebe6' },
      { bg:'#2b2b2b', fg:'#ff4040', ac:'#ecebe6', label:'#ecebe6', ink:'#2b2b2b' },
      { bg:'#9e9d99', fg:'#2b2b2b', ac:'#ff4040', label:'#c1c1bd', ink:'#2b2b2b' },
    ],
};

/* ---------------------------------------------------------
   Data & Disc Loading (assets/discs/)
   --------------------------------------------------------- */
const DISCS_DIR = CFG.discsDir.endsWith('/') ? CFG.discsDir : CFG.discsDir + '/';
const DISCS_MANIFEST = CFG.manifestFile;
const AUDIO_EXT_RE = /\.(mp3|wav|ogg|flac|m4a|aac|opus)$/i;
const MIDI_EXT_RE = /\.(mid|midi)$/i;
const MIDI_MIME_RE = /^(audio\/midi|audio\/x-midi|audio\/mid|application\/midi|application\/x-midi)$/i;
const MIDI_SOUNDFONT_URL = 'assets/soundfonts/microsoft_gm_4.sf2';
const MIDI_SYNTH_VERSION = '1.13.0';
const MIDI_SAMPLE_RATE = 22050;
const MAX_MIDI_DURATION_SECONDS = 600;
const MAX_MIDI_NOTES = 20000;
const MAX_MIDI_EVENTS = 100000;
let midiSynthesizerPromise = null;
let midiConversionQueue = Promise.resolve();

function titleFromFilename(filename) {
  const base = filename.split('/').pop().replace(/\.[^.]+$/, '');
  return base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Untitled';
}

function resolveAssetPath(value, defaultDir = DISCS_DIR) {
  if (!value) return '';
  if (/^(https?:)?\/\/|^(data|blob):/i.test(value) || value.startsWith('/') || value.startsWith('assets/')) {
    return value;
  }
  return defaultDir + value.replace(/^\.\//, '');
}

function normalizeTrack(item, index, album = {}) {
  const raw = typeof item === 'string' ? { file: item } : (item || {});
  const fileOrSrc = raw.src || raw.file || '';
  if (!fileOrSrc) return null;
  const pal = album.palette || CFG.palettes[index % CFG.palettes.length];
  const src = resolveAssetPath(fileOrSrc, DISCS_DIR);
  return {
    id: raw.id || `disc-${String(index + 1).padStart(3, '0')}`,
    title: raw.title || titleFromFilename(fileOrSrc),
    artist: raw.artist || album.artist || CFG.defaultArtist,
    src,
    cover: resolveAssetPath(raw.cover || album.cover || '', DISCS_DIR),
    art: CFG.artStyles.includes(raw.art) ? raw.art : (album.art || CFG.artStyles[index % CFG.artStyles.length]),
    bg: raw.bg || album.bg || pal.bg,
    fg: raw.fg || album.fg || pal.fg,
    ac: raw.ac || album.ac || pal.ac,
    label: raw.label || album.label || pal.label,
    ink: raw.ink || album.ink || pal.ink,
  };
}

function normalizeAlbum(item, index) {
  const raw = typeof item === 'string' ? { tracks: [{ file: item }] } : (item || {});
  const rawTracks = Array.isArray(raw.tracks) ? raw.tracks : [raw];
  const palette = CFG.palettes[index % CFG.palettes.length];
  const shared = {
    artist: raw.artist || CFG.defaultArtist,
    cover: raw.cover || '',
    art: CFG.artStyles.includes(raw.art) ? raw.art : CFG.artStyles[index % CFG.artStyles.length],
    bg: raw.bg || palette.bg,
    fg: raw.fg || palette.fg,
    ac: raw.ac || palette.ac,
    label: raw.label || palette.label,
    ink: raw.ink || palette.ink,
    palette,
  };
  const tracks = rawTracks.map((track, trackIndex) => normalizeTrack(track, trackIndex, shared)).filter(Boolean);
  if (!tracks.length) return null;
  return {
    id: raw.id || `album-${String(index + 1).padStart(3, '0')}`,
    title: raw.title || tracks[0].title,
    artist: shared.artist,
    cover: resolveAssetPath(shared.cover, DISCS_DIR),
    art: shared.art,
    bg: shared.bg,
    fg: shared.fg,
    ac: shared.ac,
    label: shared.label,
    ink: shared.ink,
    tracks,
  };
}

async function fetchManifestDiscs() {
  try {
    const res = await fetch(DISCS_MANIFEST, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    const list = Array.isArray(data) ? data : (Array.isArray(data.albums) ? data.albums : []);
    return list.map(normalizeAlbum).filter(Boolean);
  } catch {
    return [];
  }
}

async function fetchDirectoryDiscs() {
  try {
    const res = await fetch(DISCS_DIR, { cache: 'no-store' });
    if (!res.ok) return [];
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('text/html')) return [];
    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const files = [];
    doc.querySelectorAll('a[href]').forEach(a => {
      const href = a.getAttribute('href') || '';
      const clean = decodeURIComponent(href.split('?')[0].split('#')[0]);
      if (AUDIO_EXT_RE.test(clean)) files.push(clean.replace(/^.*\//, ''));
    });
    return [...new Set(files)].map((f, i) => normalizeAlbum(f, i)).filter(Boolean);
  } catch {
    return [];
  }
}

async function loadDiscs() {
  let baseDiscs = [];
  if (location.protocol === 'file:') {
    const localManifest = window.LOCAL_DISC_MANIFEST;
    if (Array.isArray(localManifest)) {
      const source = localManifest[0]?.album !== undefined ? localManifest.map(entry => entry.album) : localManifest;
      baseDiscs = source.map(normalizeAlbum).filter(Boolean);
    } else {
      baseDiscs = await fetchManifestDiscs();
    }
  } else {
    const fromManifest = await fetchManifestDiscs();
    baseDiscs = fromManifest.length ? fromManifest : await fetchDirectoryDiscs();
  }
  const userDiscs = await loadUserDiscs();
  return baseDiscs.concat(userDiscs);
}

/* ---------------------------------------------------------
   User Audio Uploads (IndexedDB — cleared with site data)
   --------------------------------------------------------- */
const USER_DB_NAME = 'mnsx_vinyl_user_discs';
const USER_DB_STORE = 'discs';
const USER_DB_VERSION = 1;

function openUserDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(USER_DB_NAME, USER_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(USER_DB_STORE)) {
        db.createObjectStore(USER_DB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function userRecordToDisc(rec) {
  const src = rec.blob ? URL.createObjectURL(rec.blob) : '';
  return {
    id: rec.id,
    albumId: rec.albumId || rec.id,
    albumTitle: rec.albumTitle || rec.title,
    trackIndex: rec.trackIndex || 0,
    title: rec.title,
    artist: rec.artist || 'LOCAL',
    src,
    cover: '',
    art: rec.art,
    bg: rec.bg,
    fg: rec.fg,
    ac: rec.ac,
    label: rec.label,
    ink: rec.ink,
    isUser: true,
  };
}

async function loadUserDiscs() {
  try {
    const db = await openUserDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(USER_DB_STORE, 'readonly');
      const req = tx.objectStore(USER_DB_STORE).getAll();
      req.onsuccess = () => {
        const list = (req.result || []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
        const groups = new Map();
        list.forEach(record => {
          const track = userRecordToDisc(record);
          const key = track.albumId;
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(track);
        });
        resolve(Array.from(groups.entries()).map(([id, tracks], index) => {
          tracks.sort((a, b) => a.trackIndex - b.trackIndex);
          const first = tracks[0];
          return {
            id,
            title: first.albumTitle,
            artist: first.artist,
            cover: '',
            art: first.art,
            bg: first.bg,
            fg: first.fg,
            ac: first.ac,
            label: first.label,
            ink: first.ink,
            isUser: true,
            tracks,
          };
        }));
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function saveUserDisc(file, meta = {}) {
  const art = meta.art || CFG.artStyles[Math.floor(Math.random() * CFG.artStyles.length)];
  const pal = meta.palette || CFG.palettes[Math.floor(Math.random() * CFG.palettes.length)];
  const rec = {
    id: 'usr-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    albumId: meta.albumId || ('album-usr-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6)),
    albumTitle: (meta.albumTitle && String(meta.albumTitle).trim()) || (meta.title && String(meta.title).trim()) || titleFromFilename(file.name),
    trackIndex: Number.isInteger(meta.trackIndex) ? meta.trackIndex : 0,
    title: (meta.title && String(meta.title).trim()) || titleFromFilename(file.name),
    artist: (meta.artist && String(meta.artist).trim()) || 'LOCAL',
    art,
    bg: pal.bg,
    fg: pal.fg,
    ac: pal.ac,
    label: pal.label,
    ink: pal.ink,
    blob: file,
    createdAt: Date.now(),
  };
  const db = await openUserDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(USER_DB_STORE, 'readwrite');
    tx.objectStore(USER_DB_STORE).put(rec);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  return userRecordToDisc(rec);
}

function isMidiFile(file) {
  return MIDI_EXT_RE.test(file.name) || MIDI_MIME_RE.test(file.type || '');
}

function isAudioFile(file) {
  return !isMidiFile(file) && ((file.type && file.type.startsWith('audio/')) || AUDIO_EXT_RE.test(file.name));
}

function parseMidiFile(buffer) {
  const view = new DataView(buffer);
  let offset = 0;
  let order = 0;
  let maxTick = 0;
  const events = [];
  let noteOnCount = 0;
  const readId = (position, id) => {
    for (let i = 0; i < id.length; i++) {
      if (view.getUint8(position + i) !== id.charCodeAt(i)) return false;
    }
    return true;
  };
  const readByte = (limit) => {
    if (offset >= limit) throw new Error('Unexpected end of MIDI data.');
    return view.getUint8(offset++);
  };
  const readVarLength = (limit) => {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const byte = readByte(limit);
      value = (value << 7) | (byte & 0x7f);
      if (!(byte & 0x80)) return value;
    }
    throw new Error('Invalid MIDI variable-length value.');
  };
  const pushEvent = (event, tick) => {
    if (events.length >= MAX_MIDI_EVENTS) throw new Error('This MIDI file contains too many events to convert.');
    events.push({ ...event, tick, order: order++ });
  };

  if (view.byteLength < 14 || !readId(0, 'MThd')) {
    throw new Error('Invalid MIDI header.');
  }
  const headerLength = view.getUint32(4, false);
  if (headerLength < 6 || 8 + headerLength > view.byteLength) {
    throw new Error('Invalid MIDI header length.');
  }
  const format = view.getUint16(8, false);
  const trackCount = view.getUint16(10, false);
  const division = view.getUint16(12, false);
  if (format > 1 || trackCount === 0 || (format === 0 && trackCount !== 1)) {
    throw new Error('Only standard single- and multi-track MIDI files are supported.');
  }
  if (!division || (division & 0x8000)) {
    throw new Error('SMPTE-timed MIDI files are not supported.');
  }
  offset = 8 + headerLength;

  for (let track = 0; track < trackCount; track++) {
    if (offset + 8 > view.byteLength || !readId(offset, 'MTrk')) {
      throw new Error('Invalid MIDI track.');
    }
    const trackLength = view.getUint32(offset + 4, false);
    offset += 8;
    const trackEnd = offset + trackLength;
    if (trackEnd > view.byteLength) throw new Error('Incomplete MIDI track data.');
    let tick = 0;
    let runningStatus = 0;

    while (offset < trackEnd) {
      tick += readVarLength(trackEnd);
      maxTick = Math.max(maxTick, tick);
      if (offset >= trackEnd) throw new Error('Incomplete MIDI event.');
      let status = view.getUint8(offset);
      if (status & 0x80) {
        offset++;
        runningStatus = status < 0xf0 ? status : 0;
      } else {
        if (!runningStatus) throw new Error('Invalid MIDI running status.');
        status = runningStatus;
      }

      if (status === 0xff) {
        const type = readByte(trackEnd);
        const length = readVarLength(trackEnd);
        if (offset + length > trackEnd) throw new Error('Incomplete MIDI metadata.');
        if (type === 0x51 && length === 3) {
          const tempo = (view.getUint8(offset) << 16) | (view.getUint8(offset + 1) << 8) | view.getUint8(offset + 2);
          if (tempo > 0) pushEvent({ type: 'tempo', tempo }, tick);
        }
        offset += length;
        continue;
      }

      if (status === 0xf0 || status === 0xf7) {
        const length = readVarLength(trackEnd);
        offset += length;
        if (offset > trackEnd) throw new Error('Incomplete MIDI system-exclusive event.');
        continue;
      }
      if (status >= 0xf0) throw new Error('Unsupported MIDI system event.');

      const kind = status & 0xf0;
      const channel = status & 0x0f;
      const data1 = readByte(trackEnd);
      const data2 = kind === 0xc0 || kind === 0xd0 ? 0 : readByte(trackEnd);
      if (data1 > 0x7f || data2 > 0x7f) throw new Error('Invalid MIDI channel data.');
      if (kind === 0x90 && data2 > 0) {
        noteOnCount++;
        if (noteOnCount > MAX_MIDI_NOTES) throw new Error('This MIDI file contains too many notes to convert.');
        pushEvent({ type: 'noteOn', channel, note: data1, velocity: data2 }, tick);
      } else if (kind === 0x80 || (kind === 0x90 && data2 === 0)) {
        pushEvent({ type: 'noteOff', channel, note: data1 }, tick);
      } else if (kind === 0xc0) {
        pushEvent({ type: 'program', channel, program: data1 }, tick);
      } else if (kind === 0xb0) {
        pushEvent({ type: 'control', channel, controller: data1, value: data2 }, tick);
      } else if (kind === 0xa0) {
        pushEvent({ type: 'keyPressure', channel, note: data1, pressure: data2 }, tick);
      } else if (kind === 0xd0) {
        pushEvent({ type: 'channelPressure', channel, pressure: data1 }, tick);
      } else if (kind === 0xe0) {
        pushEvent({ type: 'pitchBend', channel, value: data1 | (data2 << 7) }, tick);
      }
    }
    offset = trackEnd;
  }

  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const tempos = [{ tick: 0, tempo: 500000 }];
  const activeNotes = new Map();
  for (const event of events) {
    if (event.type === 'tempo') {
      const lastTempo = tempos[tempos.length - 1];
      if (lastTempo.tick === event.tick) lastTempo.tempo = event.tempo;
      else tempos.push({ tick: event.tick, tempo: event.tempo });
    } else if (event.type === 'noteOn') {
      const key = event.channel * 128 + event.note;
      const queue = activeNotes.get(key) || [];
      queue.push(event);
      activeNotes.set(key, queue);
    } else if (event.type === 'noteOff') {
      const key = event.channel * 128 + event.note;
      const queue = activeNotes.get(key);
      if (!queue || !queue.length) continue;
      queue.pop();
      if (!queue.length) activeNotes.delete(key);
    }
  }
  if (!noteOnCount) throw new Error('This MIDI file contains no playable notes.');

  const finalTick = maxTick + Math.max(1, Math.floor(division / 16));
  for (const queue of activeNotes.values()) {
    for (const note of queue) pushEvent({ type: 'noteOff', channel: note.channel, note: note.note }, finalTick);
  }
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);

  let elapsed = 0;
  for (let i = 1; i < tempos.length; i++) {
    const previous = tempos[i - 1];
    elapsed += (tempos[i].tick - previous.tick) * previous.tempo / (division * 1000000);
    tempos[i].seconds = elapsed;
  }
  tempos[0].seconds = 0;
  function secondsAt(tick) {
    let low = 0, high = tempos.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (tempos[middle].tick <= tick) low = middle;
      else high = middle - 1;
    }
    const tempo = tempos[low];
    return tempo.seconds + (tick - tempo.tick) * tempo.tempo / (division * 1000000);
  }

  const timedEvents = events
    .filter(event => event.type !== 'tempo')
    .map(event => ({ ...event, time: secondsAt(event.tick) }));
  const duration = secondsAt(finalTick) + 2;
  if (!Number.isFinite(duration) || duration > MAX_MIDI_DURATION_SECONDS) {
    throw new Error('MIDI duration exceeds the 10-minute conversion limit.');
  }
  return { events: timedEvents, duration };
}

const midiScriptPromises = new Map();

function loadMidiScript(src) {
  if (midiScriptPromises.has(src)) return midiScriptPromises.get(src);
  const promise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Unable to load the MIDI synthesis engine: ${src}`));
    document.head.appendChild(script);
  }).catch(error => {
    midiScriptPromises.delete(src);
    throw error;
  });
  midiScriptPromises.set(src, promise);
  return promise;
}

async function getMidiSynthesizer() {
  if (!midiSynthesizerPromise) {
    const version = MIDI_SYNTH_VERSION;
    const fluidsynthUrl = `https://cdn.jsdelivr.net/npm/js-synthesizer@${version}/externals/libfluidsynth-2.4.6.js`;
    const synthesizerUrl = `https://cdn.jsdelivr.net/npm/js-synthesizer@${version}/dist/js-synthesizer.min.js`;
    midiSynthesizerPromise = (async () => {
      await loadMidiScript(fluidsynthUrl);
      await loadMidiScript(synthesizerUrl);
      if (!window.JSSynth || typeof window.JSSynth.waitForReady !== 'function') {
        throw new Error('The MIDI synthesis engine did not initialize.');
      }
      await window.JSSynth.waitForReady();
      const synth = new window.JSSynth.Synthesizer();
      synth.init(MIDI_SAMPLE_RATE);
      try {
        const response = await fetch(MIDI_SOUNDFONT_URL);
        if (!response.ok) throw new Error(`Unable to load the MIDI SoundFont (${response.status}).`);
        const soundfontId = await synth.loadSFont(await response.arrayBuffer());
        if (!soundfontId) throw new Error('The MIDI SoundFont could not be loaded.');
        return { synth, soundfontId };
      } catch (error) {
        synth.close();
        throw error;
      }
    })().catch(error => {
      midiSynthesizerPromise = null;
      throw error;
    });
  }
  return midiSynthesizerPromise;
}

function resetMidiSynthesizer(synth, soundfontId) {
  synth.midiAllSoundsOff();
  synth.midiSystemReset();
  for (let channel = 0; channel < 16; channel++) {
    synth.midiSFontSelect(channel, soundfontId);
    synth.midiSetChannelType(channel, channel === 9);
  }
  synth.setGain(0.7);
}

function applyMidiEvent(synth, event) {
  switch (event.type) {
    case 'noteOn':
      synth.midiNoteOn(event.channel, event.note, event.velocity);
      break;
    case 'noteOff':
      synth.midiNoteOff(event.channel, event.note);
      break;
    case 'program':
      synth.midiProgramChange(event.channel, event.program);
      break;
    case 'control':
      synth.midiControl(event.channel, event.controller, event.value);
      break;
    case 'keyPressure':
      synth.midiKeyPressure(event.channel, event.note, event.pressure);
      break;
    case 'channelPressure':
      synth.midiChannelPressure(event.channel, event.pressure);
      break;
    case 'pitchBend':
      synth.midiPitchBend(event.channel, event.value);
      break;
  }
}

async function renderMidiToWav(synth, midi, onProgress) {
  const frameCount = Math.ceil(midi.duration * MIDI_SAMPLE_RATE);
  const dataLength = frameCount * 4;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);
  const writeText = (offset, text) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeText(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, MIDI_SAMPLE_RATE, true);
  view.setUint32(28, MIDI_SAMPLE_RATE * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, dataLength, true);

  const blockSize = 4096;
  const left = new Float32Array(blockSize);
  const right = new Float32Array(blockSize);
  let frame = 0;
  let eventIndex = 0;
  let lastYieldFrame = 0;
  let lastReportedProgress = 0;
  try {
    while (frame < frameCount) {
      while (eventIndex < midi.events.length && Math.round(midi.events[eventIndex].time * MIDI_SAMPLE_RATE) <= frame) {
        applyMidiEvent(synth, midi.events[eventIndex++]);
      }
      const nextEventFrame = eventIndex < midi.events.length
        ? Math.round(midi.events[eventIndex].time * MIDI_SAMPLE_RATE)
        : frameCount;
      const framesToRender = Math.min(blockSize, frameCount - frame, Math.max(1, nextEventFrame - frame));
      const leftBlock = left.subarray(0, framesToRender);
      const rightBlock = right.subarray(0, framesToRender);
      leftBlock.fill(0);
      rightBlock.fill(0);
      synth.render([leftBlock, rightBlock]);

      let outputOffset = 44 + frame * 4;
      for (let i = 0; i < framesToRender; i++) {
        const leftSample = clamp(leftBlock[i], -1, 1);
        const rightSample = clamp(rightBlock[i], -1, 1);
        view.setInt16(outputOffset, leftSample < 0 ? leftSample * 0x8000 : leftSample * 0x7fff, true);
        view.setInt16(outputOffset + 2, rightSample < 0 ? rightSample * 0x8000 : rightSample * 0x7fff, true);
        outputOffset += 4;
      }
      frame += framesToRender;
      if (frame - lastYieldFrame >= MIDI_SAMPLE_RATE / 2) {
        const progress = Math.min(99, Math.floor(frame / frameCount * 20) * 5);
        if (progress > lastReportedProgress) {
          onProgress(progress);
          lastReportedProgress = progress;
        }
        await new Promise(resolve => setTimeout(resolve, 0));
        lastYieldFrame = frame;
      }
    }
  } finally {
    synth.midiAllSoundsOff();
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

async function convertMidiToAudioFile(file) {
  const conversion = midiConversionQueue.then(async () => {
    const title = titleFromFilename(file.name);
    const updateProgress = progress => toast(`Converting "${title}" from MIDI to audio... ${progress}%`, 0, true);
    toast(`Converting "${title}" from MIDI to audio...`, 0, true);
    await Promise.race([
      new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      new Promise(resolve => setTimeout(resolve, 100)),
    ]);
    const midi = parseMidiFile(await file.arrayBuffer());
    const { synth, soundfontId } = await getMidiSynthesizer();
    resetMidiSynthesizer(synth, soundfontId);
    return renderMidiToWav(synth, midi, updateProgress);
  });
  midiConversionQueue = conversion.catch(() => {});
  const audio = await conversion;
  const stem = file.name.replace(/\.(mid|midi)$/i, '') || 'MIDI recording';
  return new File([audio], `${stem}.wav`, {
    type: 'audio/wav',
    lastModified: file.lastModified,
  });
}

async function deleteUserDisc(id) {
  const db = await openUserDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(USER_DB_STORE, 'readwrite');
    tx.objectStore(USER_DB_STORE).delete(id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

/* ---------------------------------------------------------
   Utilities
   --------------------------------------------------------- */
const $ = (s, r = document) => r.querySelector(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const T = ms => reduceMotion ? 1 : ms;
const sleep = ms => new Promise(r => setTimeout(r, T(ms)));
const EASE = { out:'cubic-bezier(.2,.9,.2,1)', inout:'cubic-bezier(.65,0,.25,1)' };
const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const rc = r => ({ cx: r.left + r.width / 2, cy: r.top + r.height / 2, d: r.width });

/** Animate an element (WAAPI) and commit the final keyframe to inline styles. */
async function anim(el, frames, { duration = 600, easing = EASE.out, delay = 0 } = {}) {
  const a = el.animate(frames, { duration: T(duration), easing, delay: T(delay), fill: 'both' });
  try { await a.finished; } catch { return; }
  const last = frames[frames.length - 1];
  for (const k in last) if (k !== 'offset' && k !== 'easing') el.style[k] = last[k];
  a.cancel();
}
function waitUntil(fn, timeout = 8000) {
  return new Promise(res => {
    const t0 = performance.now();
    (function poll() {
      if (fn() || performance.now() - t0 > timeout) return res();
      setTimeout(poll, 50);
    })();
  });
}

/* ---------------------------------------------------------
   Sleeves (Custom square image or generated SVG)
   --------------------------------------------------------- */
function escapeAttr(str) {
  return String(str).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function coverMarkup(a) {
  if (a.cover) {
    return `<img src="${escapeAttr(a.cover)}" alt="Sleeve ${escapeAttr(a.title)}">`;
  }
  const { bg, fg, ac } = a; let g = '';
  switch (a.art) {
    case 'rings':
      for (let i = 0; i < 6; i++) { const r = 14 + i * 12.5;
        g += `<circle cx="100" cy="88" r="${r}" fill="none" stroke="${i === 3 ? ac : fg}" stroke-width="${i === 3 ? 8 : 1.8}"/>`; }
      g += `<circle cx="100" cy="88" r="5" fill="${ac}"/>`; break;
    case 'sun':
      g += `<circle cx="100" cy="84" r="54" fill="${ac}"/>`;
      for (let i = 0; i < 8; i++) g += `<rect x="30" y="${88 + i * 7.5}" width="140" height="${1.2 + i * .9}" fill="${bg}"/>`;
      g += `<rect x="20" y="146" width="160" height="2" fill="${fg}"/>`; break;
    case 'grid':
      for (let y = 0; y < 6; y++) for (let x = 0; x < 7; x++) { const hit = x === 4 && y === 3;
        g += `<circle cx="${30 + x * 23.3}" cy="${26 + y * 25}" r="${hit ? 11 : 3.2}" fill="${hit ? ac : fg}"/>`; } break;
    case 'tri':
      for (let i = 0; i < 5; i++)
        g += `<polygon points="100,${26 + i * 15} ${172 - i * 11},152 ${28 + i * 11},152" fill="${i === 4 ? ac : 'none'}" stroke="${fg}" stroke-width="2.2"/>`; break;
    case 'waves':
      for (let i = 0; i < 9; i++) { const y = 32 + i * 15;
        g += `<path d="M10 ${y} q22.5 -13 45 0 t45 0 t45 0 t45 0" fill="none" stroke="${i === 4 ? ac : fg}" stroke-width="${i === 4 ? 5 : 1.8}"/>`; } break;
    case 'bars':
      for (let i = 0; i < 14; i++) { const h = 30 + ((i * 37) % 11) * 10;
        g += `<rect x="${14 + i * 12.6}" y="${160 - h}" width="8" height="${h}" fill="${i === 6 ? ac : fg}"/>`; } break;
    case 'checker':
      for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) if ((x + y) % 2 === 0)
        g += `<rect x="${34 + x * 22}" y="${22 + y * 22}" width="22" height="22" fill="${fg}"/>`;
      g += `<circle cx="100" cy="88" r="27" fill="${ac}"/>`; break;
    case 'halftone':
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++)
        g += `<circle cx="${30 + x * 20}" cy="${24 + y * 17}" r="${(.8 + (x + y) / 14 * 6).toFixed(2)}" fill="${x + y === 13 ? ac : fg}"/>`; break;
  }
  const f = 'style="font-family:var(--font-%s)"';
  return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Sleeve ${escapeAttr(a.title)}">
    <rect width="200" height="200" fill="${bg}"/>${g}
    <text x="12" y="15" font-size="6.5" fill="${fg}" letter-spacing=".6" ${f.replace('%s','cafe')}>${escapeAttr(a.id.toUpperCase())}</text>
    <text x="188" y="15" text-anchor="end" font-size="6.5" fill="${fg}" ${f.replace('%s','cafe')}>33⅓</text>
    <text x="12" y="181" font-size="13" fill="${fg}" textLength="${Math.min(176, a.title.length * 11)}" lengthAdjust="spacingAndGlyphs" ${f.replace('%s','akira')}>${escapeAttr(a.title.toUpperCase())}</text>
    <text x="12" y="194" font-size="7.5" fill="${ac}" ${f.replace('%s','summerdreamsans')}>${escapeAttr(a.artist)}</text>
  </svg>`;
}
const vinylInner = () => `<div class="vinyl-disc"><div class="vinyl-label"><i></i><b></b></div></div><div class="vinyl-shine"></div>`;
function paintVinyl(el, a) { el.style.setProperty('--label', a.label); el.style.setProperty('--ink', a.ink); }

/* ---------------------------------------------------------
   DOM
   --------------------------------------------------------- */
const topbar = $('.topbar');
const shelfEl = $('#shelf'), deckEl = $('#deck'), turntable = $('#turntable');
const arm = $('#arm'), armBase = $('#armBase'), armRest = $('#armRest');
const platterWrap = $('#platterWrap'), recordSlot = $('#recordSlot'), platterRecord = $('#platterRecord');
const levelMeter = $('#ttLevelMeter'), levelMeterToggle = $('#ttMeterToggle');
const levelMeterModeToggle = $('#ttMeterModeToggle');
const levelMeterPreFxIcon = $('#ttMeterPreFxIcon'), levelMeterPostFxIcon = $('#ttMeterPostFxIcon');
const levelMeterChannels = ['ttMeterLeft', 'ttMeterRight'].map((id) => {
  const meter = $(`#${id}`);
  return { meter, segments: meter ? Array.from(meter.querySelectorAll('.tt-meter-segment')) : [] };
});
const nowSleeve = $('#nowSleeve');
const lcdState = $('#lcdState'), lcdTitle = $('#lcdTitle');
const seek = $('#seek'), vol = $('#vol'), tCur = $('#tCur'), tDur = $('#tDur');
const speedEl = $('#speed'), speedReset = $('#speedReset');
const btnPlay = $('#btnPlay'), btnStop = $('#btnStop'), btnEject = $('#btnEject');
const overlay = $('#overlay'), backdrop = $('#backdrop'), hero = $('#hero'), heroFront = $('#heroFront'), heroVinyl = $('#heroVinyl');
const heroUI = $('#heroUI'), heroHint = $('#heroHint');
const toastEl = $('#toast');
const btnPreview = $('#btnPreview'), previewState = $('#previewState');
const btnUploadAudio = $('#btnUploadAudio'), userAudioInput = $('#userAudioInput');

platterRecord.innerHTML = vinylInner();
heroVinyl.innerHTML = vinylInner();

let toastTimer;
function toast(msg, duration = CFG.animations.toastDurationMs, loading = false) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  toastEl.classList.toggle('is-loading', loading);
  if (loading) toastEl.setAttribute('aria-busy', 'true');
  else toastEl.removeAttribute('aria-busy');
  clearTimeout(toastTimer);
  toastTimer = duration > 0
    ? setTimeout(() => toastEl.classList.remove('show'), duration)
    : null;
}

/* ---------------------------------------------------------
   Record Shelf
   --------------------------------------------------------- */
function createSlotElement(a, i) {
  const slot = document.createElement('div');
  slot.className = 'slot' + (a.isUser ? ' is-user' : '');
  slot.style.setProperty('--i', i);
  slot.innerHTML = `<button type="button" class="sleeve" aria-label="Select album ${escapeAttr(a.title)} by ${escapeAttr(a.artist)}">${coverMarkup(a)}</button>
                    <span class="sleeve-tag">${escapeAttr(a.title)}</span>`;
  const btn = slot.firstElementChild;
  btn.addEventListener('click', () => pick(a, slot, btn));
  btn.addEventListener('mouseenter', () => { hoveredAlbum = a.tracks[0]; syncPreview(); });
  btn.addEventListener('mouseleave', () => { if (hoveredAlbum === a.tracks[0]) { hoveredAlbum = null; syncPreview(); } });
  btn.addEventListener('focus', () => { hoveredAlbum = a.tracks[0]; syncPreview(); });
  btn.addEventListener('blur', () => { if (hoveredAlbum === a.tracks[0]) { hoveredAlbum = null; syncPreview(); } });

  if (a.isUser) {
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'slot-remove';
    rm.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    rm.setAttribute('aria-label', `Remove album ${a.title}`);
    rm.title = 'Remove album';
    rm.addEventListener('click', async (e) => {
      e.stopPropagation();
      if ((deck.album && a.tracks.some(track => track.id === deck.album.id)) || (sel && sel.album.id === a.id)) {
        toast('Eject this disc before removing it.');
        return;
      }
      try {
        await Promise.all(a.tracks.map(track => deleteUserDisc(track.id)));
        a.tracks.forEach(track => {
          if (track.src && track.src.startsWith('blob:')) URL.revokeObjectURL(track.src);
        });
        if (a.tracks.includes(hoveredAlbum)) { hoveredAlbum = null; syncPreview(); }
        slot.remove();
        toast(`Removed album "${a.title}".`);
      } catch {
        toast('Unable to remove album.');
      }
    });
    slot.appendChild(rm);
  }
  return slot;
}

function renderShelf(discs) {
  shelfEl.innerHTML = '';
  if (!discs.length) {
    shelfEl.innerHTML = `<p class="shelf-empty">No audio discs found. Drop audio or MIDI files here or click <strong>+ ADD AUDIO</strong>.</p>`;
    return;
  }
  discs.forEach((a, i) => {
    shelfEl.appendChild(createSlotElement(a, i));
  });
}

function userAlbumFromTracks(tracks, meta) {
  if (!tracks.length) return null;
  const first = tracks[0];
  return {
    id: meta.albumId,
    title: meta.albumTitle,
    artist: first.artist,
    cover: '',
    art: first.art,
    bg: first.bg,
    fg: first.fg,
    ac: first.ac,
    label: first.label,
    ink: first.ink,
    isUser: true,
    tracks,
  };
}

async function handleUserAudioFiles(fileList) {
  const files = Array.from(fileList || []).filter(file => isAudioFile(file) || isMidiFile(file));
  if (!files.length) {
    toast('Please drop audio files or MIDI files.');
    return;
  }
  const emptyMsg = shelfEl.querySelector('.shelf-empty');
  if (emptyMsg) emptyMsg.remove();

  const baseTitle = titleFromFilename(files[0].name);
  const albumMeta = {
    albumId: 'album-usr-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    albumTitle: files.length === 1 ? baseTitle : `${baseTitle} + ${files.length - 1} more`,
    art: CFG.artStyles[Math.floor(Math.random() * CFG.artStyles.length)],
    palette: CFG.palettes[Math.floor(Math.random() * CFG.palettes.length)],
  };
  const addedTitles = [];
  const addedTracks = [];
  for (let index = 0; index < files.length; index++) {
    const file = files[index];
    try {
      const playableFile = isMidiFile(file) ? await convertMidiToAudioFile(file) : file;
      const disc = await saveUserDisc(playableFile, { ...albumMeta, trackIndex: index });
      addedTracks.push(disc);
      addedTitles.push(titleFromFilename(file.name));
    } catch (error) {
      console.error(`Unable to convert or save "${file.name}".`, error);
      toast(`Could not convert or save "${file.name}".`);
    }
  }
  if (addedTracks.length) {
    const album = userAlbumFromTracks(addedTracks, albumMeta);
    const idx = shelfEl.querySelectorAll('.slot').length;
    shelfEl.appendChild(createSlotElement(album, Math.min(idx, 6)));
  }
  if (addedTitles.length === 1) {
    toast(`Added "${addedTitles[0]}" to shelf.`);
  } else if (addedTitles.length > 1) {
    toast(`Added album "${albumMeta.albumTitle}" with ${addedTitles.length} tracks.`);
  }
}

if (btnUploadAudio && userAudioInput) {
  btnUploadAudio.addEventListener('click', () => userAudioInput.click());
  userAudioInput.addEventListener('change', () => {
    if (userAudioInput.files && userAudioInput.files.length) {
      handleUserAudioFiles(userAudioInput.files);
      userAudioInput.value = '';
    }
  });
}

if (shelfEl) {
  let dragDepth = 0;
  shelfEl.addEventListener('dragenter', (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
      e.preventDefault();
      dragDepth++;
      shelfEl.classList.add('is-dragover');
    }
  });
  shelfEl.addEventListener('dragover', (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  });
  shelfEl.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) shelfEl.classList.remove('is-dragover');
  });
  shelfEl.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    shelfEl.classList.remove('is-dragover');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
      handleUserAudioFiles(e.dataTransfer.files);
    }
  });
}

/* ---------------------------------------------------------
   Turntable: geometry, state, animation loop
   --------------------------------------------------------- */
const audio = new Audio();
audio.preload = 'auto';
audio.preservesPitch = false; audio.mozPreservesPitch = false; audio.webkitPreservesPitch = false;
let playerStopped = false;
vol.value = clamp(CFG.playback.defaultVolume, 0, 100);
audio.volume = vol.value / 100;
const fx = typeof window.createPlayerFX === 'function' ? window.createPlayerFX(audio) : null;
let levelMeterEnabled = false;
let levelMeterAnalyser = null;
let levelMeterSamples = null;
let levelMeterAnimation = 0;
let levelMeterValues = [0, 0];
let levelMeterMode = 'post';

function renderLevelMeter(leftValue, rightValue) {
  [leftValue, rightValue].forEach((value, channelIndex) => {
    const channel = levelMeterChannels[channelIndex];
    const activeSegments = Math.ceil(value * channel.segments.length);
    channel.segments.forEach((segment, index) => {
      segment.classList.toggle('is-lit', index < activeSegments);
    });
    if (channel.meter) {
      channel.meter.setAttribute('aria-valuenow', String(Math.round(value * 100)));
    }
  });
}

function readLevelMeterChannel(analyser, samples, previousValue) {
  analyser.getByteTimeDomainData(samples);
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const sample = (samples[i] - 128) / 128;
    sumSquares += sample * sample;
  }
  const rms = Math.sqrt(sumSquares / samples.length);
  const decibels = 20 * Math.log10(Math.max(rms, 0.00001));
  const target = rms < 0.008 ? 0 : clamp((decibels + 50) / 50, 0, 1);
  return previousValue + (target - previousValue) * (target > previousValue ? 0.55 : 0.18);
}

function getLevelMeterData(mode) {
  const analyser = fx && typeof fx.getAnalyser === 'function' ? fx.getAnalyser(mode) : null;
  if (!analyser || !analyser.left || !analyser.right) {
    throw new Error('The Web Audio analyser is unavailable.');
  }
  return {
    analyser,
    samples: {
      left: new Uint8Array(analyser.left.fftSize),
      right: new Uint8Array(analyser.right.fftSize),
    },
  };
}

function updateLevelMeterModeControl() {
  if (!levelMeterModeToggle || !levelMeterPreFxIcon || !levelMeterPostFxIcon) return;
  const isPostFx = levelMeterMode === 'post';
  levelMeterModeToggle.setAttribute('aria-checked', String(isPostFx));
  levelMeterModeToggle.setAttribute(
    'aria-label',
    isPostFx ? 'Meter mode is post-FX. Switch to pre-FX.' : 'Meter mode is pre-FX. Switch to post-FX.'
  );
  levelMeterPreFxIcon.classList.toggle('is-selected', !isPostFx);
  levelMeterPostFxIcon.classList.toggle('is-selected', isPostFx);
}

function setLevelMeterMode(mode) {
  if (mode === levelMeterMode) return;
  let meterData = null;
  if (levelMeterEnabled) {
    try {
      meterData = getLevelMeterData(mode);
    } catch (error) {
      console.error(`Unable to switch the level meter to ${mode}-FX.`, error);
      toast('Unable to change level meter mode.');
      return;
    }
  }

  levelMeterMode = mode;
  if (meterData) {
    levelMeterAnalyser = meterData.analyser;
    levelMeterSamples = meterData.samples;
    levelMeterValues = [0, 0];
    renderLevelMeter(0, 0);
  }
  updateLevelMeterModeControl();
}

function updateLevelMeter() {
  if (!levelMeterEnabled || !levelMeterAnalyser || !levelMeterSamples) return;
  if (audio.paused || audio.ended || deck.mode === 'empty') {
    levelMeterValues = [0, 0];
    renderLevelMeter(0, 0);
    levelMeterAnimation = requestAnimationFrame(updateLevelMeter);
    return;
  }
  levelMeterValues[0] = readLevelMeterChannel(levelMeterAnalyser.left, levelMeterSamples.left, levelMeterValues[0]);
  levelMeterValues[1] = readLevelMeterChannel(levelMeterAnalyser.right, levelMeterSamples.right, levelMeterValues[1]);
  renderLevelMeter(levelMeterValues[0], levelMeterValues[1]);
  levelMeterAnimation = requestAnimationFrame(updateLevelMeter);
}

function setLevelMeterEnabled(enabled) {
  if (!levelMeterToggle || !levelMeter) return;
  if (enabled === levelMeterEnabled) return;

  if (enabled) {
    try {
      const meterData = getLevelMeterData(levelMeterMode);
      levelMeterAnalyser = meterData.analyser;
      levelMeterSamples = meterData.samples;
      levelMeterValues = [0, 0];
      levelMeterEnabled = true;
      levelMeter.classList.remove('is-off');
      levelMeterToggle.classList.add('is-on');
      levelMeterToggle.setAttribute('aria-pressed', 'true');
      levelMeterToggle.setAttribute('aria-label', 'Disable stereo level meter');
      levelMeterAnimation = requestAnimationFrame(updateLevelMeter);
    } catch (error) {
      levelMeterAnalyser = null;
      levelMeterSamples = null;
      console.error('Unable to enable the turntable level meter.', error);
      toast('Audio level meter is unavailable.');
    }
    return;
  }

  levelMeterEnabled = false;
  if (levelMeterAnimation) cancelAnimationFrame(levelMeterAnimation);
  levelMeterAnimation = 0;
  levelMeterAnalyser = null;
  levelMeterSamples = null;
  levelMeterValues = [0, 0];
  levelMeter.classList.add('is-off');
  levelMeterToggle.classList.remove('is-on');
  levelMeterToggle.setAttribute('aria-pressed', 'false');
  levelMeterToggle.setAttribute('aria-label', 'Enable stereo level meter');
  renderLevelMeter(0, 0);
}

if (levelMeterToggle) {
  levelMeterToggle.addEventListener('click', () => {
    setLevelMeterEnabled(!levelMeterEnabled);
  });
}
if (levelMeterModeToggle) {
  levelMeterModeToggle.addEventListener('click', () => {
    setLevelMeterMode(levelMeterMode === 'post' ? 'pre' : 'post');
  });
}

const blockedDiscSound = new Audio('assets/sounds/ui/soft_glass.mp3');
blockedDiscSound.preload = 'auto';
blockedDiscSound.volume = 0.5;

function playBlockedDiscSound() {
  blockedDiscSound.pause();
  blockedDiscSound.currentTime = 0;
  blockedDiscSound.play().catch(() => {
    console.error('Unable to play assets/sounds/ui/soft_glass.mp3.');
  });
}

const discHoverSound = new Audio('assets/sounds/ui/mini.mp3');
discHoverSound.preload = 'auto';

function playDiscHoverSound() {
  if (previewEnabled) return;
  discHoverSound.currentTime = 0;
  discHoverSound.play().catch(() => {});
}

const REST = CFG.playback.restingArmAngle;
const SPIN = CFG.playback.spinSpeedDegPerSec;
const MIN_RATE = CFG.playback.minPlaybackRate;
const SEEK_RETURN_MS = 700;
let g = null;
let armAngle = REST, spin = 0, rot = 0;
let pitchRate = 1.0;
let busy = false, dragging = false;
let seekReturn = null;
let ejectInProgress = false;
let playStartAt = 0;
let audioStartTimer = null;
const deck = { mode: 'empty', album: null, cover: null, slot: null, ready: false, error: false };

function clearAudioStartTimer() {
  if (audioStartTimer) {
    clearTimeout(audioStartTimer);
    audioStartTimer = null;
  }
}

function layoutDeck() {
  const w = turntable.clientWidth, h = turntable.clientHeight;
  if (!w) return;
  const P = { x: w * .89, y: w * .13 }, C = { x: w * .35, y: h / 2 };
  const recD = recordSlot.getBoundingClientRect().width;
  const L = w * .5;
  g = { P, C, L, d: Math.hypot(C.x - P.x, C.y - P.y), rOut: recD / 2 * .93, rIn: recD / 2 * .40 };
  turntable.style.setProperty('--tw', w + 'px');
  turntable.style.setProperty('--L', L + 'px');
  arm.style.left = armBase.style.left = P.x + 'px';
  arm.style.top = armBase.style.top = P.y + 'px';
  const a = REST * Math.PI / 180;
  armRest.style.left = (P.x + L * Math.cos(a)) + 'px';
  armRest.style.top = (P.y + L * Math.sin(a)) + 'px';
}
function trackAngle(p) {
  const r = g.rOut - (g.rOut - g.rIn) * clamp(p, 0, 1);
  const a = (g.L * g.L - r * r + g.d * g.d) / (2 * g.d);
  const base = Math.atan2(g.C.y - g.P.y, g.C.x - g.P.x);
  return (base - Math.acos(clamp(a / g.L, -1, 1))) * 180 / Math.PI;
}

const LCD = { empty:'NO DISC', ready:'READY', dropping:'STARTING…', playing:'PLAYING', paused:'PAUSED', returning:'STOPPING…' };
function setBusy(v) { busy = v; ui(); }
function setMode(m) {
  if (m !== 'playing') clearAudioStartTimer();
  if (m === 'returning' && deck.mode !== 'returning') {
    seekReturn = { startProgress: Number(seek.value) / 1000, startedAt: performance.now() };
  } else if (m !== 'returning') {
    seekReturn = null;
  }
  deck.mode = m;
  ui();
}
function ui() {
  const loaded = deck.mode !== 'empty';
  const playing = deck.mode === 'playing' || deck.mode === 'dropping';
  const previewBlocked = isPreviewBlocked();
  btnPlay.disabled = !loaded || !deck.ready || deck.error || deck.mode === 'returning' || busy;
  btnPlay.classList.toggle('is-playing', playing);
  btnPlay.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  btnStop.disabled = !['playing', 'paused', 'dropping'].includes(deck.mode) || busy;
  btnEject.disabled = !loaded || busy || deck.mode === 'returning';
  if (btnPreview) {
    btnPreview.disabled = previewBlocked;
    if (previewBlocked && previewEnabled) {
      previewEnabled = false;
      updatePreviewButton();
      stopPreview();
    }
  }
  seek.disabled = !loaded || !deck.ready || deck.error || deck.mode === 'returning';
  if (deck.error) {
    lcdState.textContent = 'LOAD ERROR';
  } else {
    lcdState.textContent = (loaded && !deck.ready) ? 'LOADING TRACK…' : LCD[deck.mode];
  }
  lcdTitle.textContent = deck.album ? `${deck.album.title}` : 'Choose one from the record shelf';
}

function beginAudioPlayback() {
  if (fx) fx.ensureContext();
  const tempoDelay = Math.max(0, CFG.playback.realTempoDelayMs || 0);
  playStartAt = performance.now();
  audio.muted = false;
  audio.playbackRate = tempoDelay > 0 ? MIN_RATE * pitchRate : clamp(spin / SPIN, MIN_RATE, 1.5);
  audio.play().catch(() => {
    toast('Playback was blocked by the browser — click Play.');
    setMode('ready');
  });
}

let lastSec = -1;
let lastT = performance.now();
function frame(now) {
  if (playerStopped) return;
  const dt = Math.min(.05, (now - lastT) / 1000); lastT = now;
  if (g) {
    const dur = audio.duration || 0;
    const prog = dur ? audio.currentTime / dur : 0;
    const mode = deck.mode;
    const armCfg = CFG.playback.armSpeed;

    // Tonearm target
    let target = REST, k = armCfg.returning;
    if (mode === 'dropping') { target = trackAngle(prog); k = armCfg.dropping; }
    else if (mode === 'playing') { target = trackAngle(prog); k = armCfg.playing; }
    else if (mode === 'paused') { target = trackAngle(prog) - 4; k = armCfg.paused; }
    armAngle += (target - armAngle) * (1 - Math.exp(-k * dt));
    const dist = Math.abs(armAngle - target);
    arm.style.transform = `rotate(${armAngle}deg)`;
    arm.classList.toggle('is-lifted', mode === 'paused' || (mode !== 'playing' && mode !== 'empty' && dist > 2.5));

    // Platter rotation
    const targetSpin = (mode === 'playing' || mode === 'dropping') ? SPIN * pitchRate : 0;
    const accel = targetSpin > spin ? CFG.playback.platterAccel : CFG.playback.platterDecel;
    spin += (targetSpin - spin) * (1 - Math.exp(-accel * dt));
    if (spin < .05) spin = 0;
    rot = (rot + spin * dt) % 360;
    platterWrap.style.setProperty('--rot', rot.toFixed(2) + 'deg');
    turntable.classList.toggle('is-spinning', spin > 5);

    // Mode transitions + vinyl-style pitch spin-up/down
    if (mode === 'dropping' && dist < 1.2) {
      if (deck.error) {
        setMode('ready');
      } else if (deck.ready) {
        deck.mode = 'playing';
        const startDelay = Math.max(0, CFG.playback.audioStartDelayMs || 0);
        if (startDelay > 0) {
          clearAudioStartTimer();
          audioStartTimer = setTimeout(() => {
            if (deck.mode === 'playing') beginAudioPlayback();
          }, startDelay);
        } else {
          beginAudioPlayback();
        }
        ui();
      }
    } else if (mode === 'playing') {
      const tempoDelay = Math.max(0, CFG.playback.realTempoDelayMs || 0);
      if (tempoDelay > 0 && playStartAt > 0) {
        const elapsed = now - playStartAt;
        const p = clamp(elapsed / tempoDelay, 0, 1);
        audio.playbackRate = (MIN_RATE + (1 - MIN_RATE) * p) * pitchRate;
      } else {
        audio.playbackRate = clamp(spin / SPIN, MIN_RATE, 1.5);
      }
      if (!audioStartTimer && audio.paused && !audio.ended && deck.ready) audio.play().catch(() => {});
    } else if (mode === 'paused' || mode === 'returning') {
      if (!audio.paused) {
        audio.playbackRate = clamp(spin / SPIN, MIN_RATE, 1.5);
        if (spin < SPIN * .31) audio.pause();
      }
      if (mode === 'returning' && dist < .5 && spin < 4) {
        audio.pause(); try { audio.currentTime = 0; } catch {}
        setMode('ready');
      }
    }

    // Progress bar
    let displayedProgress = prog;
    if (mode === 'returning') {
      if (seekReturn) {
        const progress = clamp((now - seekReturn.startedAt) / SEEK_RETURN_MS, 0, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        displayedProgress = seekReturn.startProgress * (1 - eased);
      } else {
        displayedProgress = 0;
      }
    }
    if (!dragging && dur) {
      seek.value = displayedProgress * 1000;
      seek.style.setProperty('--p', (displayedProgress * 100).toFixed(2) + '%');
    }
    const sec = Math.floor(mode === 'returning' ? displayedProgress * dur : audio.currentTime || 0);
    if (sec !== lastSec) { lastSec = sec; tCur.textContent = fmt(sec); }
  }
  requestAnimationFrame(frame);
}

/* ---------------------------------------------------------
   Controls
   --------------------------------------------------------- */
function unlockAudio() {          // unlock audio playback on Safari/iOS
  if (fx) fx.ensureContext();
  const t = audio.currentTime; audio.muted = true;
  const p = audio.play();
  if (p && p.then) p.then(() => {
    if (deck.mode === 'playing') {
      audio.muted = false;
      return;
    }
    audio.pause(); audio.currentTime = t; audio.muted = false;
  }).catch(() => { audio.muted = false; });
}
function togglePlay() {
  if (btnPlay.disabled) return;
  switch (deck.mode) {
    case 'ready': unlockAudio(); setMode('dropping'); break;
    case 'dropping': setMode('returning'); break;
    case 'playing': setMode('paused'); break;
    case 'paused':
      playStartAt = performance.now();
      setMode('playing');
      break;
  }
}
function stop() { if (!btnStop.disabled) setMode('returning'); }

btnPlay.addEventListener('click', togglePlay);
btnStop.addEventListener('click', stop);
btnEject.addEventListener('click', eject);
vol.addEventListener('input', () => {
  audio.volume = vol.value / 100;
  previewAudio.volume = vol.value / 100;
  vol.style.setProperty('--p', vol.value + '%');

function setPitchRate(rate) {
  pitchRate = clamp(rate, 0.5, 1.5);
  if (speedEl) {
    const val = Math.round(pitchRate * 100);
    speedEl.value = String(val);
    speedEl.style.setProperty('--p', (((val - 50) / 100) * 100).toFixed(2) + '%');
  }
  if (speedReset) {
    speedReset.querySelector('.pitch-reset-value').textContent = pitchRate.toFixed(2) + '×';
    speedReset.classList.toggle('is-modified', Math.abs(pitchRate - 1) > 0.005);
  }
  if (turntable) turntable.dataset.speed = String(pitchRate);
}
if (speedEl) {
  speedEl.addEventListener('input', () => setPitchRate(parseFloat(speedEl.value) / 100));
}
if (speedReset) {
  speedReset.addEventListener('click', () => setPitchRate(1.0));
}
setPitchRate(1.0);
});
vol.style.setProperty('--p', vol.value + '%');

function setPitchRate(rate) {
  pitchRate = clamp(rate, 0.5, 1.5);
  if (speedEl) {
    const val = Math.round(pitchRate * 100);
    speedEl.value = String(val);
    speedEl.style.setProperty('--p', (((val - 50) / 100) * 100).toFixed(2) + '%');
  }
  if (speedReset) {
    speedReset.querySelector('.pitch-reset-value').textContent = pitchRate.toFixed(2) + '×';
    speedReset.classList.toggle('is-modified', Math.abs(pitchRate - 1) > 0.005);
  }
  if (turntable) turntable.dataset.speed = String(pitchRate);
}
if (speedEl) {
  speedEl.addEventListener('input', () => setPitchRate(parseFloat(speedEl.value) / 100));
}
if (speedReset) {
  speedReset.addEventListener('click', () => setPitchRate(1.0));
}
setPitchRate(1.0);

seek.addEventListener('pointerdown', () => { dragging = true; });
addEventListener('pointerup', () => { dragging = false; });
seek.addEventListener('input', () => {
  if (!audio.duration) return;
  audio.currentTime = seek.value / 1000 * audio.duration;
  seek.style.setProperty('--p', (seek.value / 10) + '%');
  tCur.textContent = fmt(audio.currentTime);
});
audio.addEventListener('loadedmetadata', () => {
  if (!deck.album) return;
  deck.ready = true; deck.error = false; tDur.textContent = fmt(audio.duration); ui();
});
audio.addEventListener('error', () => {
  if (!deck.album) return;
  deck.ready = false; deck.error = true;
  toast('Unable to load audio file from assets/discs.');
  ui();
});
audio.addEventListener('ended', () => {
  if (deck.mode === 'playing' || deck.mode === 'paused') setMode('returning');
});

addEventListener('keydown', e => {
  if (playerStopped) return;
  if (e.key === 'Escape' && overlay.classList.contains('is-active')) { cancelPick(); return; }
  if (overlay.classList.contains('is-active')) return;
  const dawEl = document.getElementById('dawOverlay');
  if ((dawEl && !dawEl.hidden) || document.body.classList.contains('is-cozy-active')) return;
  const tag = document.activeElement && document.activeElement.tagName;
  if (e.code === 'Space' && !['BUTTON', 'INPUT', 'A', 'TEXTAREA'].includes(tag)) { e.preventDefault(); togglePlay(); }
  if (['ArrowLeft', 'ArrowRight'].includes(e.key) && tag !== 'INPUT' && deck.ready) {
    const step = CFG.playback.seekStepSeconds;
    audio.currentTime = clamp(audio.currentTime + (e.key === 'ArrowRight' ? step : -step), 0, audio.duration || 0);
  }
});

/* ---------------------------------------------------------
   Animated sequences: sleeve <-> disc <-> turntable
   --------------------------------------------------------- */
const VB = 300;
const vTf = (cx, cy, d) => `translate(${cx - VB / 2}px,${cy - VB / 2}px) scale(${d / VB})`;
const flyTf = (src, H) => {
  const h = rc(H);
  return `translate(${src.cx - h.cx}px,${src.cy - h.cy}px) scale(${src.d / h.d})`;
};
const heroVinylClear = H => ({ cx: H.left + H.width / 2, cy: H.top + H.height / 2 - 1.1 * H.width * .92, d: H.width * .92 });
const arcFrames = (a, b, lift = 110) => {
  const mid = { cx: (a.cx + b.cx) / 2, cy: Math.min(a.cy, b.cy) - lift, d: Math.max(a.d, b.d) * 1.08 };
  return [{ transform: vTf(a.cx, a.cy, a.d) }, { transform: vTf(mid.cx, mid.cy, mid.d) }, { transform: vTf(b.cx, b.cy, b.d) }];
};
const heroDisc = () => heroVinyl.querySelector('.vinyl-disc');

function vinylToGlobal(p) {
  heroVinyl.classList.add('is-global'); heroVinyl.classList.remove('is-ready');
  heroVinyl.hidden = false; heroVinyl.style.transform = vTf(p.cx, p.cy, p.d);
  overlay.appendChild(heroVinyl);
}
function vinylToHero() {
  heroVinyl.classList.remove('is-global', 'is-ready');
  heroVinyl.setAttribute('tabindex', '-1');
  hero.insertBefore(heroVinyl, heroFront);
}
function buildHero(cover, disc = cover) {
  vinylToHero();
  heroVinyl.hidden = false; heroVinyl.style.transform = ''; heroDisc().style.transform = '';
  heroFront.innerHTML = coverMarkup(cover); heroFront.style.transform = '';
  paintVinyl(heroVinyl, disc);
  $('#heroTitle').textContent = cover.title.toUpperCase();
  hero.setAttribute('aria-label', `Open album ${cover.title}`);
}
function fitHeroUI() {
  heroUI.style.translate = '';
  const r = heroUI.getBoundingClientRect();
  const room = r.top - (hero.getBoundingClientRect().bottom + 20);
  const over = Math.min(r.bottom - (innerHeight - 20), Math.max(room, 0));
  if (over > 0) heroUI.style.translate = `0 ${-over}px`;
}
addEventListener('resize', fitHeroUI);
function showUI(text) {
  if (heroUI.classList.contains('is-visible') && heroHint.textContent && heroHint.textContent !== text) {
    // cross-fade with the previous message
    heroHint.classList.add('is-fading');
    setTimeout(() => { heroHint.textContent = text; fitHeroUI(); heroHint.classList.remove('is-fading'); }, 200);
  } else {
    heroHint.textContent = text;
    fitHeroUI();
  }
  heroUI.classList.add('is-visible');
}
const hideUI = () => heroUI.classList.remove('is-visible');
function openOverlay() {
  overlay.classList.add('is-active');
  overlay.setAttribute('aria-hidden', 'false');
  topbar.classList.add('is-overlay-active');
  topbar.inert = true;
}
function closeOverlay() {
  overlay.classList.remove('is-active'); overlay.setAttribute('aria-hidden', 'true');
  topbar.classList.remove('is-overlay-active');
  topbar.inert = false;
  hero.style.transform = ''; backdrop.style.opacity = ''; hideUI();
  hero.classList.remove('is-shifted'); hero.style.translate = '';
  clearAlbumDiscs();
}
overlay.addEventListener('wheel', e => e.preventDefault(), { passive: false });

function smoothScrollTo(y) {
  return new Promise(res => {
    const max = document.documentElement.scrollHeight - innerHeight;
    y = clamp(y, 0, max);
    const s = scrollY;
    if (Math.abs(y - s) < 2) return res();
    const t0 = performance.now(), dur = T(CFG.animations.scrollDurationMs);
    (function step(now) {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      scrollTo({ top: s + (y - s) * e, behavior: 'instant' });
      k < 1 ? requestAnimationFrame(step) : res();
    })(t0);
  });
}
async function ensureVisible(el) {
  const r = el.getBoundingClientRect(), top = $('.topbar').offsetHeight;
  if (r.top >= top + 8 && r.bottom <= innerHeight - 8) return;
  await smoothScrollTo(scrollY + r.top + r.height / 2 - (innerHeight + top) / 2);
}

let sel = null;      // { album, track, slot }
let stage = null;    // 'closed' | 'opening' | 'opened' | 'choosing' | 'taking' | 'leaving' | null

function isPreviewBlocked() {
  return deck.mode === 'playing' || ejectInProgress || stage === 'taking' || deck.album !== null;
}

/* ---------------------------------------------------------
   Hover / Sleeve Preview (Underwater muffled filter)
   --------------------------------------------------------- */
const previewAudio = new Audio();
previewAudio.preload = 'none';
previewAudio.loop = true;
previewAudio.volume = vol.value / 100;

let previewEnabled = false;
let hoveredAlbum = null;
let previewTargetSrc = '';
let previewStopTimer = null;
let previewCtx = null;
let previewGain = null;
let previewGraphFailed = false;
const PREVIEW_FADE_SECONDS = 0.25;
const PREVIEW_FADE_MS = PREVIEW_FADE_SECONDS * 1000;

window.addEventListener('mnsx-secret-page', () => {
  playerStopped = true;
  clearAudioStartTimer();
  audio.pause();
  previewAudio.pause();
  blockedDiscSound.pause();
  if (fx && typeof fx.dispose === 'function') fx.dispose();
  if (previewCtx && previewCtx.state !== 'closed') {
    previewCtx.close().catch((error) => {
      console.error('Unable to close hover preview audio context.', error);
    });
  }
});

function updatePreviewButton() {
  if (!btnPreview) return;
  btnPreview.classList.toggle('is-on', previewEnabled);
  btnPreview.setAttribute('aria-pressed', String(previewEnabled));
  if (previewState) previewState.textContent = previewEnabled ? 'ON' : 'OFF';
}

function ensurePreviewAudioGraph() {
  if (previewGraphFailed) return null;
  if (!previewCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      previewGraphFailed = true;
      console.error('Hover preview requires Web Audio support to apply its audio filter.');
      return null;
    }
    try {
      previewCtx = new AudioCtx();
      const src = previewCtx.createMediaElementSource(previewAudio);
      const lp1 = previewCtx.createBiquadFilter();
      lp1.type = 'lowpass';
      lp1.frequency.value = 580;
      lp1.Q.value = 1.4;

      const lp2 = previewCtx.createBiquadFilter();
      lp2.type = 'lowpass';
      lp2.frequency.value = 850;
      lp2.Q.value = 0.707;

      previewGain = previewCtx.createGain();
      previewGain.gain.value = 0;

      src.connect(lp1);
      lp1.connect(lp2);
      lp2.connect(previewGain);
      previewGain.connect(previewCtx.destination);
    } catch (error) {
      previewCtx = null;
      previewGain = null;
      previewGraphFailed = true;
      console.error('Unable to create the filtered hover preview audio graph.', error);
      return null;
    }
  }
  if (previewCtx.state === 'suspended') {
    previewCtx.resume().catch(() => {});
  }
  return previewCtx;
}

function stopPreview() {
  previewTargetSrc = '';
  clearTimeout(previewStopTimer);
  if (previewCtx && previewGain) {
    rampPreviewGain(0);
    previewStopTimer = setTimeout(() => {
      if (!previewTargetSrc) previewAudio.pause();
    }, PREVIEW_FADE_MS);
  } else {
    previewAudio.pause();
  }
}

function rampPreviewGain(value) {
  const param = previewGain.gain;
  const now = previewCtx.currentTime;
  if (typeof param.cancelAndHoldAtTime === 'function') {
    param.cancelAndHoldAtTime(now);
  } else {
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
  }
  param.linearRampToValueAtTime(value, now + PREVIEW_FADE_SECONDS);
}

function syncPreview() {
  if (isPreviewBlocked()) {
    if (previewEnabled) {
      previewEnabled = false;
      updatePreviewButton();
    }
    stopPreview();
    return;
  }
  if (!previewEnabled) {
    stopPreview();
    return;
  }
  let target = null;
  if (sel && stage !== 'taking' && stage !== 'leaving') {
    target = sel.album.tracks.includes(hoveredAlbum) ? hoveredAlbum : null;
  } else if (!sel && hoveredAlbum) {
    target = hoveredAlbum;
  }
  if (!target || !target.src) {
    stopPreview();
    return;
  }

  clearTimeout(previewStopTimer);
  const resolved = new URL(target.src, location.href).href;
  const graph = ensurePreviewAudioGraph();
  if (!graph || !previewGain) {
    stopPreview();
    return;
  }
  if (previewTargetSrc !== resolved) {
    previewTargetSrc = resolved;
    if (previewAudio.src !== resolved) {
      previewAudio.src = target.src;
      previewAudio.currentTime = 0;
    }
    previewAudio.play().catch(error => {
      console.error('Hover preview playback failed.', error);
    });
  } else if (previewAudio.paused) {
    previewAudio.play().catch(error => {
      console.error('Hover preview playback failed.', error);
    });
  }

  const applyRamp = () => {
    if (previewTargetSrc === resolved && previewEnabled) {
      rampPreviewGain(0.65);
    }
  };
  if (graph.state === 'suspended') {
    graph.resume().then(applyRamp).catch(() => {});
  } else {
    applyRamp();
  }
}

if (btnPreview) {
  btnPreview.addEventListener('click', () => {
    if (isPreviewBlocked()) return;
    previewEnabled = !previewEnabled;
    updatePreviewButton();
    window.playFocusSound(previewEnabled ? 1 : 0.8);
    if (previewEnabled) ensurePreviewAudioGraph();
    syncPreview();
  });
}

/* 1 — pick a sleeve: it leaves the shelf and moves to center */
async function pick(album, slot, btn) {
  if (busy) return;
  if (deck.mode !== 'empty') {
    playBlockedDiscSound();
    toast('A disc is already on the turntable — eject it first with ⏏.');
    btnEject.classList.remove('nudge'); void btnEject.offsetWidth; btnEject.classList.add('nudge');
    return;
  }
  window.playFocusSound();
  setBusy(true);
  sel = { album, track: null, slot };
  syncPreview();
  buildHero(album);
  heroVinyl.hidden = true;
  const from = rc(btn.getBoundingClientRect());
  openOverlay();
  hero.style.transform = 'none';
  const H = hero.getBoundingClientRect();
  hero.style.transform = flyTf(from, H);
  slot.classList.add('is-out');
  anim(backdrop, [{ opacity: 0 }, { opacity: 1 }], { duration: CFG.animations.backdropFadeInMs, easing: 'ease' });
  await anim(hero, [{ transform: flyTf(from, H) }, { transform: 'none' }], { duration: CFG.animations.pickFlyMs });
  stage = 'closed';
  hoveredAlbum = hero.matches(':hover') ? album.tracks[0] : null;
  syncPreview();
  hero.classList.add('is-clickable'); hero.tabIndex = 0; hero.focus({ preventScroll: true });
  showUI('Click the sleeve to open it.');
  setBusy(false);
}

/* 2 — open: one disc per track slides out of the sleeve and fans out */
let albumDiscs = [];

// One shared tooltip above every disc, so overlapping discs never hide it
const discTip = document.createElement('div');
discTip.className = 'disc-tip';
overlay.appendChild(discTip);
function showDiscTip(d, text) {
  discTip.textContent = text;
  const r = d.getBoundingClientRect();
  discTip.style.maxWidth = `${r.width}px`;
  discTip.style.left = `${r.left + r.width / 2}px`;
  const minY = topbar.getBoundingClientRect().bottom + 18 + discTip.offsetHeight;
  discTip.style.top = `${Math.max(r.top - 16, minY)}px`;
  discTip.classList.add('is-visible');
}
const hideDiscTip = () => discTip.classList.remove('is-visible');

function clearAlbumDiscs() {
  hideDiscTip();
  albumDiscs.forEach(d => d.remove());
  albumDiscs = [];
  hoveredAlbum = null;
}

// Gap (px) between the sleeve and the first disc, and between consecutive discs.
// It shrinks automatically (discs overlap) when the screen is too narrow.
const ALBUM_DISC_GAP = 24;

function layoutAlbumDiscs() {
  const n = albumDiscs.length;
  if (!n) return;
  const S = hero.offsetWidth, Vd = S * .92;
  const room = innerWidth * .94 - S - ALBUM_DISC_GAP - Vd;
  const step = n > 1 ? Math.max(Vd * .22, Math.min(Vd + ALBUM_DISC_GAP, room / (n - 1))) : 0;
  const first = S / 2 + ALBUM_DISC_GAP + Vd / 2;
  albumDiscs.forEach((d, i) => {
    d.style.setProperty('--tx', `${(first + i * step).toFixed(1)}px`);
    d.style.setProperty('--ty', '0px');
  });
  // sleeve + discs form one group centred on the screen: slide the sleeve left
  const lastRight = first + (n - 1) * step + Vd / 2;
  heroShift = -(lastRight - S / 2) / 2;
  if (hero.classList.contains('is-shifted')) hero.style.translate = `${heroShift.toFixed(1)}px 0`;
}
let heroShift = 0;
addEventListener('resize', layoutAlbumDiscs);

function buildAlbumDiscs(album) {
  clearAlbumDiscs();
  const many = album.tracks.length > 1;
  albumDiscs = album.tracks.map((track, i) => {
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'vinyl album-disc';
    d.innerHTML = vinylInner();
    paintVinyl(d, track);
    d.tabIndex = -1;
    d.setAttribute('aria-label', `Play ${track.title}`);
    d.addEventListener('click', e => { e.stopPropagation(); hideDiscTip(); chooseDisc(track, d); });
    const label = many ? `${String(i + 1).padStart(2, '0')} · ${track.title}` : track.title;
    const enter = () => { hoveredAlbum = track; playDiscHoverSound(); showDiscTip(d, label); syncPreview(); };
    const leave = () => { if (hoveredAlbum === track) { hoveredAlbum = null; hideDiscTip(); syncPreview(); } };
    d.addEventListener('mouseenter', enter);
    d.addEventListener('mouseleave', leave);
    d.addEventListener('focus', enter);
    d.addEventListener('blur', leave);
    hero.insertBefore(d, heroFront);
    return d;
  });
  layoutAlbumDiscs();
}

async function fanOutDiscs() {
  void hero.offsetWidth;
  hero.classList.add('is-shifted');
  hero.style.translate = `${heroShift.toFixed(1)}px 0`;
  albumDiscs.forEach((d, i) => {
    d.style.transitionDelay = `${T(i * 90)}ms`;
    d.classList.add('is-moving', 'is-out');
  });
  await sleep(760 + (albumDiscs.length - 1) * 90 + 40);
  albumDiscs.forEach(d => {
    d.style.transitionDelay = '';
    d.classList.remove('is-moving');
    d.classList.add('is-ready');
    d.tabIndex = 0;
  });
}

async function retractDiscs(keep = null) {
  const others = albumDiscs.filter(d => d !== keep);
  const wasShifted = hero.classList.contains('is-shifted');
  hero.classList.remove('is-shifted');
  hero.style.translate = '';
  others.reverse().forEach((d, i) => {
    d.classList.remove('is-ready', 'is-out', 'is-moving');
    d.classList.add('is-retreating');
    d.style.transitionDelay = `${T(i * 60)}ms`;
    d.tabIndex = -1;
  });
  await sleep(Math.max(560 + others.length * 60 + 30, wasShifted ? 720 : 0));
  others.forEach(d => d.remove());
  albumDiscs = keep ? [keep] : [];
  hoveredAlbum = null;
}

async function openSleeve() {
  if (busy || stage !== 'closed' || !sel) return;
  window.playFocusSound();
  setBusy(true); stage = 'opening';
  hero.classList.remove('is-clickable'); hero.tabIndex = -1;
  buildAlbumDiscs(sel.album);
  anim(heroFront, [{ transform: 'translateY(0)' }, { transform: 'translateY(5%)' }, { transform: 'translateY(0)' }], { duration: CFG.animations.openSleeveFrontMs, easing: 'ease-in-out' });
  await fanOutDiscs();
  stage = 'opened';
  hero.classList.add('is-clickable'); hero.tabIndex = 0;
  showUI(albumDiscs.length > 1 ? 'Hover a disc to see its track, click it to play.' : 'Click the disc to play it.');
  setBusy(false);
}

/* Clicking the sleeve while its discs are out tucks them back in */
async function closeSleeve() {
  if (busy || stage !== 'opened') return;
  window.playFocusSound(0.8);
  setBusy(true); stage = 'closing';
  hero.classList.remove('is-clickable'); hero.tabIndex = -1;
  hideDiscTip();
  showUI('Click the sleeve to open it.');
  await retractDiscs();
  await anim(heroFront, [{ transform: 'translateY(0)' }, { transform: 'translateY(3%)' }, { transform: 'translateY(0)' }], { duration: CFG.animations.ejectFrontBounceMs, easing: 'ease-in-out' });
  stage = 'closed';
  hero.classList.add('is-clickable'); hero.tabIndex = 0; hero.focus({ preventScroll: true });
  setBusy(false);
}
const onSleeveActivate = () => (stage === 'opened' ? closeSleeve() : openSleeve());

/* 3a — choose a disc: the others slip back in, the chosen one rises to center */
async function chooseDisc(track, d) {
  if (busy || stage !== 'opened') return;
  window.playFocusSound(1.05);
  setBusy(true); stage = 'choosing';
  sel.track = track;
  hideUI();
  // The chosen disc leaves the sleeve from where it is; the others slip back in
  const from = rc(d.getBoundingClientRect());
  albumDiscs = albumDiscs.filter(x => x !== d);
  d.remove();
  paintVinyl(heroVinyl, track);
  heroDisc().style.transform = '';
  vinylToGlobal(from);
  const retract = retractDiscs();
  stage = 'opened'; setBusy(false);
  takeDisc(track, from, retract);
}
/* 3 — take disc: fly straight from its current spot to the turntable */
async function takeDisc(a, start, retract) {
  if (busy || stage !== 'opened' || !a) return;
  window.playFocusSound(1.25);
  stage = 'taking'; setBusy(true);
  syncPreview();
  const url = a.src;
  if (!url) {
    toast('Unable to play this disc in this browser.');
  } else {
    audio.src = url;
    audio.load();
    unlockAudio();
  }
  hideUI();
  await ensureVisible(deckEl);

  const target = rc(recordSlot.getBoundingClientRect());
  const stand = rc(nowSleeve.getBoundingClientRect());
  const endRot = 720 + rot;
  const disc = heroDisc();

  const flyDisc = Promise.all([
    anim(heroVinyl, arcFrames(start, target, 120), { duration: CFG.animations.takeDiscFlyMs, easing: EASE.inout }),
    anim(disc, [{ transform: 'rotate(0deg)' }, { transform: `rotate(${endRot}deg)` }], { duration: CFG.animations.takeDiscFlyMs, easing: EASE.inout }),
  ]);
  const flySleeve = (async () => {
    await Promise.all([retract, sleep(CFG.animations.takeSleeveDelayMs)]);
    const H = hero.getBoundingClientRect();
    anim(backdrop, [{ opacity: 1 }, { opacity: 0 }], { duration: CFG.animations.backdropFadeOutMs, easing: 'ease' });
    await anim(hero, [{ transform: 'none' }, { transform: flyTf(stand, H) }], { duration: CFG.animations.takeSleeveFlyMs, easing: EASE.inout });
  })();
  await Promise.all([flyDisc, flySleeve]);

  // Landing: the platter disc takes over
  paintVinyl(platterRecord, a);
  platterRecord.hidden = false;
  disc.style.transform = '';
  heroVinyl.hidden = true;
  nowSleeve.querySelector('svg, img')?.remove();
  nowSleeve.insertAdjacentHTML('afterbegin', coverMarkup(sel.album));
  nowSleeve.classList.add('has-sleeve');
  closeOverlay(); vinylToHero(); heroVinyl.style.transform = '';
  anim(platterRecord, [{ transform: 'scale(1.035)' }, { transform: 'scale(1)' }], { duration: CFG.animations.platterLandMs }).then(() => { platterRecord.style.transform = ''; });

  deck.album = a; deck.cover = sel.album; deck.slot = sel.slot;
  deck.ready = audio.readyState >= 1 && !audio.error;
  deck.error = Boolean(audio.error);
  stage = null;
  tDur.textContent = deck.ready ? fmt(audio.duration) : '0:00'; tCur.textContent = '0:00'; seek.value = 0; seek.style.setProperty('--p', '0%');
  audio.playbackRate = 1;
  if (deck.error) toast('Unable to load audio file from assets/discs.');
  setMode(url && !deck.error ? 'dropping' : 'ready'); setBusy(false);
}

/* Cancel: return the sleeve to the shelf */
async function cancelPick() {
  if (busy || !['closed', 'opened'].includes(stage)) return;
  window.playFocusSound(0.8);
  setBusy(true);
  const was = stage; stage = 'leaving';
  syncPreview();
  hideUI(); hero.classList.remove('is-clickable');
  if (was === 'opened') {
    await retractDiscs();
    await anim(heroFront, [{ transform: 'translateY(0)' }, { transform: 'translateY(3%)' }, { transform: 'translateY(0)' }], { duration: CFG.animations.ejectFrontBounceMs, easing: 'ease-in-out' });
  }
  const H = hero.getBoundingClientRect();
  const to = rc(sel.slot.getBoundingClientRect());
  anim(backdrop, [{ opacity: 1 }, { opacity: 0 }], { duration: CFG.animations.backdropFadeOutMs, easing: 'ease' });
  await anim(hero, [{ transform: 'none' }, { transform: flyTf(to, H) }], { duration: CFG.animations.cancelSleeveReturnMs, easing: EASE.inout });
  sel.slot.classList.remove('is-out');
  closeOverlay(); stage = null; sel = null;
  setBusy(false);
}

/* 4 — eject disc: reverse path back to the shelf */
async function eject() {
  if (busy || deck.mode === 'empty' || deck.mode === 'returning') return;
  window.playFocusSound(0.8);
  ejectInProgress = true;
  setBusy(true);
  if (deck.mode !== 'ready') setMode('returning');
  await waitUntil(() => deck.mode === 'ready');
  const a = deck.album, slot = deck.slot;

  buildHero(deck.cover || a, a);
  heroVinyl.hidden = true;
  openOverlay();
  hero.style.transform = 'none';
  const H = hero.getBoundingClientRect();
  const stand = rc(nowSleeve.getBoundingClientRect());
  hero.style.transform = flyTf(stand, H);
  nowSleeve.classList.remove('has-sleeve');

  // Disc leaves the turntable and arrives clear above the sleeve
  const from = rc(recordSlot.getBoundingClientRect());
  const disc = heroDisc();
  const endRot = Math.ceil(rot / 360) * 360 + 360;
  disc.style.transform = `rotate(${rot}deg)`;
  vinylToGlobal(from);
  platterRecord.hidden = true;

  const out = { cx: H.left + H.width / 2 + H.width / 2 + ALBUM_DISC_GAP + H.width * .46, cy: H.top + H.height / 2, d: H.width * .92 };
  const pBack = anim(backdrop, [{ opacity: 0 }, { opacity: 1 }], { duration: CFG.animations.backdropFadeInMs, easing: 'ease' });
  const pHero = anim(hero, [{ transform: flyTf(stand, H) }, { transform: 'none' }], { duration: CFG.animations.ejectSleeveFlyMs });
  const pDisc = (async () => {
    await sleep(CFG.animations.ejectDiscDelayMs);
    await Promise.all([
      anim(heroVinyl, arcFrames(from, out, 140), { duration: CFG.animations.ejectDiscFlyMs, easing: EASE.inout }),
      anim(disc, [{ transform: `rotate(${rot}deg)` }, { transform: `rotate(${endRot}deg)` }], { duration: CFG.animations.ejectDiscFlyMs, easing: EASE.inout }),
    ]);
  })();
  await Promise.all([pBack, pHero, pDisc]);

  // Disc slides back into the sleeve from the right side
  disc.style.transform = '';
  const sideX = `${(H.width / 2 + ALBUM_DISC_GAP + H.width * .46).toFixed(1)}px`;
  vinylToHero(); heroVinyl.style.transform = `translateX(${sideX})`;
  await anim(heroVinyl, [{ transform: `translateX(${sideX})` }, { transform: 'translateX(0)' }], { duration: CFG.animations.ejectVinylInMs, easing: EASE.inout });
  heroVinyl.style.transform = '';
  await anim(heroFront, [{ transform: 'translateY(0)' }, { transform: 'translateY(3%)' }, { transform: 'translateY(0)' }], { duration: CFG.animations.ejectFrontBounceMs, easing: 'ease-in-out' });

  // Sleeve returns to the shelf
  await ensureVisible(slot);
  const to = rc(slot.getBoundingClientRect());
  const p1 = anim(backdrop, [{ opacity: 1 }, { opacity: 0 }], { duration: CFG.animations.backdropFadeOutMs, easing: 'ease' });
  const p2 = anim(hero, [{ transform: 'none' }, { transform: flyTf(to, H) }], { duration: CFG.animations.ejectShelfReturnMs, easing: EASE.inout });
  await Promise.all([p1, p2]);
  slot.classList.remove('is-out');
  closeOverlay();
  heroVinyl.style.transform = '';

  audio.removeAttribute('src'); audio.load();
  deck.album = null; deck.cover = null; deck.slot = null; deck.ready = false; deck.error = false; sel = null;
  tCur.textContent = '0:00'; tDur.textContent = '0:00'; seek.value = 0; seek.style.setProperty('--p', '0%');
  ejectInProgress = false;
  setMode('empty'); setBusy(false);
}

/* Overlay interactions */
hero.addEventListener('click', onSleeveActivate);
hero.addEventListener('mouseenter', () => {
  if (sel && stage === 'closed') { hoveredAlbum = sel.album.tracks[0]; syncPreview(); }
});
hero.addEventListener('mouseleave', () => {
  if (sel && sel.album.tracks.includes(hoveredAlbum)) { hoveredAlbum = null; syncPreview(); }
});
hero.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSleeveActivate(); } });
backdrop.addEventListener('click', cancelPick);

/* ---------------------------------------------------------
   Startup
   --------------------------------------------------------- */
new ResizeObserver(layoutDeck).observe(turntable);
addEventListener('resize', layoutDeck);
layoutDeck(); ui();
loadDiscs().then(renderShelf);
requestAnimationFrame(frame);

window.MNSX_SHELF = {
  async addDiscBlob(blob, title, artist = 'STUDIO') {
    const cleanTitle = (title && String(title).trim()) || 'Untitled Track';
    const cleanArtist = (artist && String(artist).trim()) || 'STUDIO';
    const safeName = cleanTitle.replace(/[^a-z0-9_\-\s]/gi, '_').trim() || 'track';
    const file = blob instanceof File ? blob : new File([blob], `${safeName}.wav`, { type: blob.type || 'audio/wav' });
    const emptyMsg = shelfEl.querySelector('.shelf-empty');
    if (emptyMsg) emptyMsg.remove();
    const albumMeta = {
      albumId: 'album-usr-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      albumTitle: cleanTitle,
    };
    const disc = await saveUserDisc(file, { ...albumMeta, title: cleanTitle, artist: cleanArtist });
    const album = userAlbumFromTracks([disc], albumMeta);
    const idx = shelfEl.querySelectorAll('.slot').length;
    shelfEl.appendChild(createSlotElement(album, Math.min(idx, 6)));
    toast(`Added "${cleanTitle}" to shelf.`);
    return album;
  },
  toast,
};

})();
