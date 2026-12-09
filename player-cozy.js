'use strict';
/* =========================================================
   VINYL ROOM — Cozy Listening 3D Mode
   - Fullscreen 3D isometric-style room (Three.js)
   - Coherent time-of-day outdoor & window-projected lighting
     (physically-based sun direction, window-shaped sunlit patches,
      analytic volumetric light shaft, inverse-square lamp falloff)
   - Auto time progression (adjustable speed) & IRL time sync
   - Outdoor weather system (Clear, Cloudy, Rain, Storm, Snow)
   - Auto-hiding HUD on mouse inactivity
   ========================================================= */
(() => {

const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
const IDLE_HIDE_MS = 2600;
const WEATHER_AUDIO_VOLUME = 0.35;
const WEATHER_AUDIO_FADE_MS = 1000;

/* Lighting model constants */
const SUN_DISTANCE = 12;            // distance of the sun/moon directional light from the room centre
const SEALED_ROOM_SHADOWS = true;   // invisible ceiling + front wall: sunlight only enters through the window
const SHAFT_GAIN = 0.3;             // strength of the volumetric light shaft (0 disables it)
const SHAFT_STEPS = 14;             // ray-march samples per pixel for the shaft (quality / cost)
const LAMP_CANDELA = 1.55;          // lamp intensity scale for the inverse-square falloff
const LAMP_RANGE = 14;              // lamp light range / shadow far plane (metres)
const MIN_LIGHTNING_INTERVAL_SECONDS = 21; // Three intervals span more than one minute.
const MAX_LIGHTNING_INTERVAL_SECONDS = 30;

const btnEnter = document.getElementById('btnCozy');
const overlay = document.getElementById('cozyOverlay');
const canvas = document.getElementById('cozyCanvas');
const loadingEl = document.getElementById('cozyLoading');
const hudEl = document.getElementById('cozyHud');
const exitBtn = document.getElementById('cozyExitBtn');
const timeSlider = document.getElementById('cozyTimeSlider');
const timeReadout = document.getElementById('cozyTimeReadout');
const autoBtn = document.getElementById('cozyAutoBtn');
const speedButton = document.getElementById('cozySpeedSelect');
const speedMenu = document.getElementById('cozySpeedMenu');
const speedWrap = document.getElementById('cozySpeedWrap');
const speedValue = document.getElementById('cozySpeedValue');
const speedOptions = Array.from(document.querySelectorAll('.cozy-speed-option'));
const irlBtn = document.getElementById('cozyIrlBtn');
const presetBtns = Array.from(document.querySelectorAll('.cozy-preset-btn'));
const weatherBtns = Array.from(document.querySelectorAll('.cozy-weather-btn'));

if (!btnEnter || !overlay || !canvas) return;

const cozyOpenSound = new Audio('assets/sounds/ui/deep.mp3');
cozyOpenSound.preload = 'auto';

function playCozyOpenSound() {
  cozyOpenSound.pause();
  cozyOpenSound.currentTime = 0;
  cozyOpenSound.play().catch(error => {
    console.error('Unable to play assets/sounds/ui/deep.mp3.', error);
  });
}

let isOpen = false;
let idleTimer = null;
let pointerInteracting = false;
let currentHour = parseFloat(timeSlider ? timeSlider.value : '17.75') || 17.75;
let autoMode = false;
let autoSpeed = parseFloat(speedButton ? speedButton.dataset.speed : '300') || 300;
let irlSync = false;
let currentWeather = 'clear';
const weatherAudio = new Audio();
weatherAudio.loop = true;
weatherAudio.preload = 'none';
weatherAudio.volume = WEATHER_AUDIO_VOLUME;
let weatherAudioSource = '';
let weatherAudioFadeTimer = null;
let weatherAudioFadeTarget = null;
const STRIKE_AUDIO_SOURCES = Array.from({ length: 5 }, (_, i) =>
  new URL(`assets/sounds/strike/thunder${i + 1}.mp3`, document.baseURI).href
);
const activeStrikeAudios = new Set();

let THREE = null;
let sceneReady = false;
let renderer = null;
let scene = null;
let camera = null;
let rafId = null;
let lastFrameT = 0;

// Scene references for animation & lighting
let sunLight = null;
let hemiLight = null;
let lampLight = null;
let candleLight = null;
let candleFlame = null;
let lampShadeMat = null;
let skyMeshMat = null;
let windowGlassMat = null;
let beamMat = null;
let beamMesh = null;
let shaftUniforms = null;
let dustMat = null;
let toSunDir = null;        // unit vector: room -> sun
let shadowSunDir = null;    // sun direction used for the last sun shadow-map render
let whiteColor = null;
let vinylGroup = null;
let dustPoints = null;
let starPoints = null;
let rainPoints = null;
let snowPoints = null;
let steamParticles = [];
let lightningFlash = 0;
let nextLightningAt = 4;
let mouseNX = 0;
let mouseNY = 0;

/* ---------------------------------------------------------
   Time of Day & Weather Lighting
   --------------------------------------------------------- */
const KEYFRAMES = [
  { h: 0.0,  skyTop: '#060914', skyBot: '#121a30', sun: '#7d9cff', sunI: 0.55, ambSky: '#1b2647', ambGnd: '#121014', ambI: 0.42, lampI: 2.7, beam: 0.05, elev: 24, azim: -18 },
  { h: 5.5,  skyTop: '#24223d', skyBot: '#8f5559', sun: '#ff8e6b', sunI: 1.0,  ambSky: '#4a3d59', ambGnd: '#261c1a', ambI: 0.55, lampI: 1.8, beam: 0.11, elev: 7,  azim: -24 },
  { h: 6.5,  skyTop: '#4e6794', skyBot: '#f0a27a', sun: '#ffaa70', sunI: 1.9,  ambSky: '#8c7a8a', ambGnd: '#4a382c', ambI: 0.72, lampI: 0.8, beam: 0.16, elev: 12, azim: -20 },
  { h: 9.5,  skyTop: '#4f8ec9', skyBot: '#c7e2f5', sun: '#fff1d6', sunI: 2.6,  ambSky: '#b8d7f0', ambGnd: '#6b5a4a', ambI: 0.95, lampI: 0.0, beam: 0.12, elev: 34, azim: -10 },
  { h: 13.0, skyTop: '#3e80c2', skyBot: '#d9ecfa', sun: '#fff9ed', sunI: 2.85, ambSky: '#cce3f7', ambGnd: '#7a6a58', ambI: 1.05, lampI: 0.0, beam: 0.09, elev: 52, azim: 4   },
  { h: 17.75,skyTop: '#47436e', skyBot: '#f08a4b', sun: '#ff9d42', sunI: 2.75, ambSky: '#b57b65', ambGnd: '#543828', ambI: 0.82, lampI: 1.15,beam: 0.18, elev: 13, azim: 18  },
  { h: 20.25,skyTop: '#12152b', skyBot: '#39335c', sun: '#7f8cd9', sunI: 0.8,  ambSky: '#2a2f52', ambGnd: '#18141c', ambI: 0.50, lampI: 2.45,beam: 0.07, elev: 10, azim: 22  },
  { h: 24.0, skyTop: '#060914', skyBot: '#121a30', sun: '#7d9cff', sunI: 0.55, ambSky: '#1b2647', ambGnd: '#121014', ambI: 0.42, lampI: 2.7, beam: 0.05, elev: 24, azim: -18 }
];

const WEATHER_MODS = {
  clear:  { sunMul: 1.0,  ambMul: 1.0,  beamMul: 1.0,  skyTint: null,     tintAmt: 0.0,  lampBoost: 0.0 },
  // Overcast sky = (almost) no direct sun: no crisp sunlit patch, no light shaft, light comes from the diffuse sky.
  cloudy: { sunMul: 0.22, ambMul: 1.10, beamMul: 0.10, skyTint: '#7a828c', tintAmt: 0.52, lampBoost: 0.35 },
  rain:   { sunMul: 0.12, ambMul: 0.90, beamMul: 0.00, skyTint: '#485466', tintAmt: 0.68, lampBoost: 0.65 },
  storm:  { sunMul: 0.07, ambMul: 0.65, beamMul: 0.00, skyTint: '#252b38', tintAmt: 0.82, lampBoost: 0.95 },
  snow:   { sunMul: 0.28, ambMul: 1.20, beamMul: 0.12, skyTint: '#b9c6d4', tintAmt: 0.55, lampBoost: 0.40 }
};

function lerp(a, b, t) { return a + (b - a) * t; }

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHexNum(r, g, b) {
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

function lerpColor(c1, c2, t) {
  const a = hexToRgb(c1), b = hexToRgb(c2);
  return rgbToHexNum(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));
}

function blendHexNum(num, tintHex, amt) {
  if (!tintHex || amt <= 0) return num;
  const r = (num >> 16) & 255, g = (num >> 8) & 255, b = num & 255;
  const t = hexToRgb(tintHex);
  return rgbToHexNum(lerp(r, t[0], amt), lerp(g, t[1], amt), lerp(b, t[2], amt));
}

function sampleLighting(hour) {
  const h = ((hour % 24) + 24) % 24;
  let k0 = KEYFRAMES[0], k1 = KEYFRAMES[KEYFRAMES.length - 1];
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (h >= KEYFRAMES[i].h && h <= KEYFRAMES[i + 1].h) {
      k0 = KEYFRAMES[i];
      k1 = KEYFRAMES[i + 1];
      break;
    }
  }
  const span = Math.max(0.0001, k1.h - k0.h);
  const t = (h - k0.h) / span;
  return {
    skyTop: lerpColor(k0.skyTop, k1.skyTop, t),
    skyBot: lerpColor(k0.skyBot, k1.skyBot, t),
    sun: lerpColor(k0.sun, k1.sun, t),
    sunI: lerp(k0.sunI, k1.sunI, t),
    ambSky: lerpColor(k0.ambSky, k1.ambSky, t),
    ambGnd: lerpColor(k0.ambGnd, k1.ambGnd, t),
    ambI: lerp(k0.ambI, k1.ambI, t),
    lampI: lerp(k0.lampI, k1.lampI, t),
    beam: lerp(k0.beam, k1.beam, t),
    elev: lerp(k0.elev, k1.elev, t),
    azim: lerp(k0.azim, k1.azim, t)
  };
}

function formatHour(hour) {
  const totalMin = Math.round((((hour % 24) + 24) % 24) * 60) % (24 * 60);
  const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const mm = String(totalMin % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function getIrlHour() {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

function updateModeButtons() {
  if (autoBtn) {
    autoBtn.classList.toggle('is-active', autoMode);
    autoBtn.setAttribute('aria-pressed', String(autoMode));
  }
  if (speedButton) speedButton.disabled = !autoMode;
  if (!autoMode) setSpeedMenuOpen(false);
  if (irlBtn) {
    irlBtn.classList.toggle('is-active', irlSync);
    irlBtn.setAttribute('aria-pressed', String(irlSync));
  }
}

function setSpeedMenuOpen(open) {
  if (!speedButton || !speedMenu) return;
  const isMenuOpen = open && autoMode;
  speedMenu.hidden = !isMenuOpen;
  speedButton.setAttribute('aria-expanded', String(isMenuOpen));
}

function applyWeather(weather) {
  currentWeather = WEATHER_MODS[weather] ? weather : 'clear';
  weatherBtns.forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.weather === currentWeather);
  });
  syncWeatherAudio();
  if (currentWeather !== 'storm') stopLightningAudio();
  if (sceneReady) {
    if (rainPoints) rainPoints.visible = currentWeather === 'rain' || currentWeather === 'storm';
    if (snowPoints) snowPoints.visible = currentWeather === 'snow';
  }
  applyTimeOfDay(currentHour);
}

const WEATHER_SOUNDS = {
  rain: 'assets/sounds/ambient/rain.mp3',
  storm: 'assets/sounds/ambient/rain.mp3',
  cloudy: 'assets/sounds/ambient/wind.mp3',
  snow: 'assets/sounds/ambient/snow.mp3'
};

function syncWeatherAudio() {
  const asset = isOpen ? (WEATHER_SOUNDS[currentWeather] || '') : '';
  const source = asset ? new URL(asset, document.baseURI).href : '';

  if (!source) {
    if (!weatherAudioSource) return;
    const fadingSource = weatherAudioSource;
    fadeWeatherAudio(0, () => {
      if (weatherAudioSource !== fadingSource || (isOpen && WEATHER_SOUNDS[currentWeather])) return;
      weatherAudio.pause();
      weatherAudio.currentTime = 0;
      weatherAudio.removeAttribute('src');
      weatherAudio.load();
      weatherAudioSource = '';
    });
    return;
  }

  if (source !== weatherAudioSource) {
    weatherAudio.pause();
    weatherAudioSource = source;
    weatherAudio.src = source;
    weatherAudio.currentTime = 0;
    weatherAudio.volume = 0;
  }

  if (source && weatherAudio.paused) {
    weatherAudio.volume = 0;
    const playRequest = weatherAudio.play();
    if (playRequest && typeof playRequest.catch === 'function') {
      playRequest.catch(error => {
        if (weatherAudioSource === source && isOpen && WEATHER_SOUNDS[currentWeather]) {
          console.warn('Unable to play Cozy weather ambience.', error);
        }
      });
    }
  }
  fadeWeatherAudio(WEATHER_AUDIO_VOLUME);
}

function fadeWeatherAudio(targetVolume, onComplete) {
  if (weatherAudioFadeTimer !== null && weatherAudioFadeTarget === targetVolume) return;
  if (weatherAudioFadeTimer !== null) clearInterval(weatherAudioFadeTimer);

  const startVolume = weatherAudio.volume;
  const startTime = performance.now();
  weatherAudioFadeTarget = targetVolume;
  if (Math.abs(startVolume - targetVolume) < 0.001) {
    weatherAudio.volume = targetVolume;
    weatherAudioFadeTarget = null;
    if (onComplete) onComplete();
    return;
  }

  const updateVolume = () => {
    const progress = Math.min(1, (performance.now() - startTime) / WEATHER_AUDIO_FADE_MS);
    weatherAudio.volume = startVolume + (targetVolume - startVolume) * progress;
    if (progress >= 1) {
      clearInterval(weatherAudioFadeTimer);
      weatherAudioFadeTimer = null;
      weatherAudioFadeTarget = null;
      if (onComplete) onComplete();
    }
  };
  weatherAudioFadeTimer = setInterval(updateVolume, 16);
  updateVolume();
}

function playLightningStrike() {
  const index = Math.floor(Math.random() * STRIKE_AUDIO_SOURCES.length);
  const source = STRIKE_AUDIO_SOURCES[index];
  const audio = new Audio(source);
  audio.volume = 0.75;
  activeStrikeAudios.add(audio);
  audio.addEventListener('ended', () => activeStrikeAudios.delete(audio), { once: true });
  let failureLogged = false;
  const handlePlaybackFailure = error => {
    activeStrikeAudios.delete(audio);
    if (!failureLogged && isOpen && currentWeather === 'storm') {
      failureLogged = true;
      console.warn('Unable to play Cozy lightning strike audio.', error);
    }
  };
  audio.addEventListener('error', () => handlePlaybackFailure(audio.error), { once: true });

  const playRequest = audio.play();
  if (playRequest && typeof playRequest.catch === 'function') {
    playRequest.catch(handlePlaybackFailure);
  }
}

function stopLightningAudio() {
  for (const audio of activeStrikeAudios) {
    audio.pause();
    audio.currentTime = 0;
  }
  activeStrikeAudios.clear();
}

function applyTimeOfDay(hour) {
  currentHour = ((hour % 24) + 24) % 24;
  if (timeReadout) {
    const txt = formatHour(currentHour);
    if (timeReadout.textContent !== txt) timeReadout.textContent = txt;
  }
  if (timeSlider) {
    const v = String(currentHour);
    if (timeSlider.value !== v) timeSlider.value = v;
    const pct = ((currentHour / 24) * 100).toFixed(2) + '%';
    if (timeSlider.style.getPropertyValue('--p') !== pct) timeSlider.style.setProperty('--p', pct);
  }
  presetBtns.forEach(btn => {
    const h = parseFloat(btn.dataset.hour);
    btn.classList.toggle('is-active', !autoMode && !irlSync && Math.abs(h - currentHour) < 0.35);
  });

  if (!sceneReady || !THREE) return;
  const L = sampleLighting(currentHour);
  const W = WEATHER_MODS[currentWeather] || WEATHER_MODS.clear;

  const skyTop = blendHexNum(L.skyTop, W.skyTint, W.tintAmt);
  const skyBot = blendHexNum(L.skyBot, W.skyTint, W.tintAmt);
  const sunCol = blendHexNum(L.sun, W.skyTint, W.tintAmt * 0.5);
  const ambSky = blendHexNum(L.ambSky, W.skyTint, W.tintAmt * 0.45);

  const elevRad = (L.elev * Math.PI) / 180;
  const azimRad = (L.azim * Math.PI) / 180;
  // Unit vector room -> sun. The window is on the -X wall, so the sun is always on the -X side.
  // True elevation (no artificial height offset), azimuth measured in the horizontal plane.
  const cosE = Math.cos(elevRad);
  toSunDir.set(-cosE * Math.cos(azimRad), Math.sin(elevRad), cosE * Math.sin(azimRad));
  sunLight.position.copy(sunLight.target.position).addScaledVector(toSunDir, SUN_DISTANCE);

  // The room is static, so the sun shadow map only needs re-rendering when the sun really moved.
  if (shadowSunDir.dot(toSunDir) < 0.999999) {
    shadowSunDir.copy(toSunDir);
    sunLight.shadow.needsUpdate = true;
  }
  if (lightningFlash > 0.05) {
    sunLight.color.setHex(0xdbe8ff);
    sunLight.intensity = L.sunI * W.sunMul + lightningFlash * 4.5;
  } else {
    sunLight.color.setHex(sunCol);
    sunLight.intensity = L.sunI * W.sunMul;
  }

  hemiLight.color.setHex(ambSky);
  hemiLight.groundColor.setHex(L.ambGnd);
  hemiLight.intensity = L.ambI * W.ambMul + lightningFlash * 0.9;

  const lampIntensity = Math.min(2.9, L.lampI + W.lampBoost);
  lampLight.intensity = lampIntensity * LAMP_CANDELA;
  if (lampShadeMat) {
    const warmFactor = Math.min(1, lampIntensity / 2.2);
    lampShadeMat.emissiveIntensity = 0.08 + warmFactor * 0.85;
  }

  if (skyMeshMat) {
    if (lightningFlash > 0.05) {
      skyMeshMat.color.setHex(0x9fb8e0);
      skyMeshMat.emissive.setHex(0xcce0ff);
      skyMeshMat.emissiveIntensity = 0.9 + lightningFlash * 0.8;
    } else {
      skyMeshMat.color.setHex(skyBot);
      skyMeshMat.emissive.setHex(skyTop);
      skyMeshMat.emissiveIntensity = 0.65;
    }
  }

  if (starPoints) {
    const isNight = currentHour < 5.6 || currentHour > 20.1;
    starPoints.visible = currentWeather === 'clear' && isNight;
  }

  if (windowGlassMat) {
    windowGlassMat.color.setHex(skyBot);
    windowGlassMat.emissive.setHex(sunCol);
    windowGlassMat.emissiveIntensity = 0.08 + ((L.sunI * W.sunMul) / 3) * 0.16;
  }

  if (shaftUniforms && beamMesh) {
    // Light travels from the sun through the window: direction = -toSun
    shaftUniforms.uSunDir.value.copy(toSunDir).negate();
    shaftUniforms.uSunColor.value.setHex(sunCol);
    const gain = L.beam * W.beamMul * SHAFT_GAIN;
    shaftUniforms.uGain.value = gain;
    beamMesh.visible = gain > 0.004;          // no shader cost when there is no direct sun
    shaftUniforms.uDustAmt.value = Math.min(1, (L.sunI * W.sunMul) / 2.0);
    if (dustMat) dustMat.color.setHex(sunCol).lerp(whiteColor, 0.4);
  }
}

/* ---------------------------------------------------------
   Procedural Canvas Textures
   --------------------------------------------------------- */
function makeWoodTexture(baseHex, grainHex, planks = 8) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 512, 512);

  const plankH = 512 / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = p * plankH;
    g.fillStyle = p % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
    g.fillRect(0, y0, 512, plankH);
    g.strokeStyle = 'rgba(0,0,0,0.24)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, y0);
    g.lineTo(512, y0);
    g.stroke();

    g.strokeStyle = grainHex;
    g.lineWidth = 1;
    for (let i = 0; i < 20; i++) {
      const yy = y0 + (i / 20) * plankH;
      g.beginPath();
      g.moveTo(0, yy);
      g.bezierCurveTo(170, yy + (Math.random() - 0.5) * 4, 340, yy + (Math.random() - 0.5) * 4, 512, yy);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRugTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#c4bcb0';
  g.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 3) {
    g.fillStyle = y % 6 === 0 ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.04)';
    g.fillRect(0, y, 512, 1.5);
  }
  g.strokeStyle = '#3b3733';
  g.lineWidth = 12;
  g.strokeRect(24, 24, 464, 464);
  g.strokeStyle = '#a84438';
  g.lineWidth = 4;
  g.strokeRect(48, 48, 416, 416);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFabricTexture(baseHex) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    for (let x = 0; x < 256; x += 2) {
      if ((x + y) % 4 === 0) {
        g.fillStyle = 'rgba(255,255,255,0.035)';
        g.fillRect(x, y, 1, 1);
      } else {
        g.fillStyle = 'rgba(0,0,0,0.04)';
        g.fillRect(x, y, 1, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------------------------------------------------------
   Light shaft shaders
   The shaft is the volume of air lit by the sun through the window opening.
   Every point P of the room is traced back along the sun direction to the window
   plane: P is lit only if that point falls inside the window opening. The volume is
   integrated analytically per view ray (no extra geometry, no extra render pass).
   --------------------------------------------------------- */
const SHAFT_COMMON_GLSL = /* glsl */`
uniform vec3 uSunDir;      // direction the sunlight travels (unit, x > 0)
uniform float uTime;
const float SH_XW = -3.45;   // window plane (x)
const float SH_Z0 = 1.09;    // half width of the clear opening (between curtains)
const float SH_Y0 = 1.09;    // opening bottom (sill)
const float SH_Y1 = 3.21;    // opening top (casing)

float shaftDensity(vec3 P) {
  float s = max(P.x - SH_XW, 0.0) / uSunDir.x;       // path length of the light since the window
  float zw = P.z - uSunDir.z * s;                    // where this light ray crossed the window plane
  float yw = P.y - uSunDir.y * s;
  float m = 0.05 + 0.035 * s;                        // penumbra grows with distance from the opening
  float fz = smoothstep(-m, m, SH_Z0 - abs(zw));
  float fy = smoothstep(-m, m, min(yw - SH_Y0, SH_Y1 - yw));
  float drift = 0.92 + 0.08 * sin(P.x * 2.3 + uTime * 0.15) * sin(P.y * 3.1 - uTime * 0.11) * sin(P.z * 1.7 + uTime * 0.09);
  return fz * fy * exp(-0.12 * s) * drift;
}
`;

const SHAFT_VERT = /* glsl */`
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SHAFT_FRAG = /* glsl */`
${SHAFT_COMMON_GLSL}
uniform vec3 uSunColor;
uniform float uGain;
varying vec3 vWorldPos;

const vec3 ROOM_MIN = vec3(-3.40, 0.00, -3.40);
const vec3 ROOM_MAX = vec3( 3.40, 4.20,  3.40);
const float SH_MARGIN = 0.5;

// Clip the ray interval iv (t range) to the slab lo <= o + v t <= hi
vec2 clipRange(vec2 iv, float o, float v, float lo, float hi) {
  if (abs(v) < 1e-5) {
    return (o >= lo && o <= hi) ? iv : vec2(1.0, 0.0);
  }
  float a = (lo - o) / v;
  float b = (hi - o) / v;
  return vec2(max(iv.x, min(a, b)), min(iv.y, max(a, b)));
}

void main() {
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vWorldPos - cameraPosition);
  vec3 d = uSunDir;

  // 1) view ray inside the room (floor, walls and ceiling stop the haze)
  vec2 iv = vec2(0.0, 1.0e5);
  iv = clipRange(iv, ro.x, rd.x, ROOM_MIN.x, ROOM_MAX.x);
  iv = clipRange(iv, ro.y, rd.y, ROOM_MIN.y, ROOM_MAX.y);
  iv = clipRange(iv, ro.z, rd.z, ROOM_MIN.z, ROOM_MAX.z);
  if (iv.y <= iv.x) discard;

  // 2) view ray inside the (softened) prism made by the window opening projected along the sun
  //    In (path length, zw, yw) space the prism is a box and the view ray is still a straight line.
  float s0 = (ro.x - SH_XW) / d.x;
  float s1 = rd.x / d.x;
  iv = clipRange(iv, ro.z - d.z * s0, rd.z - d.z * s1, -(SH_Z0 + SH_MARGIN), SH_Z0 + SH_MARGIN);
  iv = clipRange(iv, ro.y - d.y * s0, rd.y - d.y * s1, SH_Y0 - SH_MARGIN, SH_Y1 + SH_MARGIN);
  if (iv.y <= iv.x) discard;

  // 3) integrate the lit dust along the ray (jittered to hide banding)
  float dt = (iv.y - iv.x) / float(SHAFT_STEPS);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float acc = 0.0;
  for (int i = 0; i < SHAFT_STEPS; i++) {
    float t = iv.x + (float(i) + jitter) * dt;
    acc += shaftDensity(ro + rd * t);
  }
  acc *= dt;

  // 4) Henyey-Greenstein phase function: dust scatters more light forward (towards the viewer looking at the sun)
  float cosT = dot(d, -rd);
  float g = 0.4;
  float phase = (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * cosT, 1.0e-3), 1.5);

  float a = clamp(uGain * acc * phase, 0.0, 0.35);
  gl_FragColor = vec4(uSunColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ---------------------------------------------------------
   Build 3D Scene
   --------------------------------------------------------- */
async function initScene() {
  if (sceneReady) return;
  try {
    THREE = await import(THREE_CDN);
  } catch (err) {
    console.error('Failed to load Three.js for Cozy Listening mode.', err);
    if (loadingEl) loadingEl.textContent = 'UNABLE TO LOAD 3D ROOM';
    return;
  }

  toSunDir = new THREE.Vector3(-1, 0.3, 0).normalize();
  shadowSunDir = new THREE.Vector3(0, 0, 0);   // zero vector => first update always renders the sun shadow
  whiteColor = new THREE.Color(1, 1, 1);

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0c0b);

  camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.1, 60);
  camera.position.set(5.6, 4.35, 5.75);
  camera.lookAt(-0.2, 1.15, -0.35);

  hemiLight = new THREE.HemisphereLight(0xb57b65, 0x543828, 0.82);
  scene.add(hemiLight);

  sunLight = new THREE.DirectionalLight(0xff9d42, 2.75);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  // Shadow frustum fitted around the room's bounding sphere (centre (0, 2.1, 0), radius ~5.5)
  sunLight.shadow.camera.near = 3;
  sunLight.shadow.camera.far = SUN_DISTANCE + 7;
  sunLight.shadow.camera.left = -5.8;
  sunLight.shadow.camera.right = 5.8;
  sunLight.shadow.camera.top = 5.8;
  sunLight.shadow.camera.bottom = -5.8;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.02;
  sunLight.shadow.autoUpdate = false;          // re-rendered on demand (see applyTimeOfDay)
  sunLight.target.position.set(0, 2.1, 0);
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Materials
  const floorTex = makeWoodTexture('#6b4d38', 'rgba(38,24,15,0.35)', 10);
  floorTex.repeat.set(2, 2);
  const walnutTex = makeWoodTexture('#4a3223', 'rgba(20,12,7,0.4)', 5);
  const oakTex = makeWoodTexture('#78583e', 'rgba(35,20,10,0.28)', 6);
  const rugTex = makeRugTexture();
  const chairTex = makeFabricTexture('#465249');
  const throwTex = makeFabricTexture('#b87449');

  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72, metalness: 0.04 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c7, roughness: 0.92, metalness: 0.0 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.65, metalness: 0.05 });
  const walnutMat = new THREE.MeshStandardMaterial({ map: walnutTex, roughness: 0.52, metalness: 0.08 });
  const oakMat = new THREE.MeshStandardMaterial({ map: oakTex, roughness: 0.58, metalness: 0.05 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x222221, roughness: 0.42, metalness: 0.6 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc5a059, roughness: 0.32, metalness: 0.85 });

  const room = new THREE.Group();
  scene.add(room);

  // Floor
  const floor = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.16, 6.8), floorMat);
  floor.position.set(0, -0.08, 0);
  floor.receiveShadow = true;
  room.add(floor);

  // Back wall + baseboard
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(6.96, 4.2, 0.18), wallMat);
  backWall.position.set(0, 2.1, -3.49);
  backWall.receiveShadow = true;
  backWall.castShadow = true;
  room.add(backWall);

  const baseBack = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.14, 0.04), trimMat);
  baseBack.position.set(0, 0.07, -3.38);
  baseBack.receiveShadow = true;
  room.add(baseBack);

  const baseLeft = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 6.8), trimMat);
  baseLeft.position.set(-3.38, 0.07, 0);
  baseLeft.receiveShadow = true;
  room.add(baseLeft);

  // Left wall with window opening (z: -1.35..1.35, y: 1.05..3.25)
  const addWallSeg = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    room.add(m);
  };
  addWallSeg(0.18, 1.05, 6.8, -3.49, 0.525, 0);
  addWallSeg(0.18, 0.95, 6.8, -3.49, 3.725, 0);
  addWallSeg(0.18, 2.2, 2.05, -3.49, 2.15, -2.375);
  addWallSeg(0.18, 2.2, 2.05, -3.49, 2.15, 2.375);

  // Invisible light blockers. The room is a cut-away diorama (no ceiling, no front wall), so without them
  // the sun would flood the room from above/the front instead of only entering through the window.
  // They write neither colour nor depth: they only cast shadows.
  if (SEALED_ROOM_SHADOWS) {
    const blockerMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const addBlocker = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), blockerMat);
      m.position.set(x, y, z);
      m.castShadow = true;
      room.add(m);
    };
    addBlocker(7.7, 0.12, 7.7, -0.05, 4.26, 0);      // ceiling
    addBlocker(7.7, 4.5, 0.12, -0.05, 2.05, 3.46);   // front wall
  }

  // Window frame, deep sill & mullions
  const addMullion = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trimMat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    room.add(m);
  };
  addMullion(0.32, 0.08, 2.86, -3.42, 1.05, 0);   // deep sill
  addMullion(0.24, 0.08, 2.8, -3.46, 3.25, 0);    // top casing
  addMullion(0.24, 2.2, 0.08, -3.46, 2.15, -1.35);
  addMullion(0.24, 2.2, 0.08, -3.46, 2.15, 1.35);
  addMullion(0.08, 2.2, 0.055, -3.47, 2.15, 0);   // vertical crossbar
  addMullion(0.08, 0.055, 2.7, -3.47, 2.25, 0);   // horizontal crossbar

  // Small succulent pot on window sill
  const sillPot = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.05, 0.08, 14), new THREE.MeshStandardMaterial({ color: 0xc97b5d, roughness: 0.8 }));
  sillPot.position.set(-3.36, 1.13, 0.85);
  sillPot.castShadow = true;
  room.add(sillPot);
  const succMat = new THREE.MeshStandardMaterial({ color: 0x4c7a52, roughness: 0.55 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 6), succMat);
    petal.position.set(-3.36 + Math.cos(a) * 0.03, 1.18, 0.85 + Math.sin(a) * 0.03);
    petal.rotation.z = -Math.cos(a) * 0.5;
    petal.rotation.x = Math.sin(a) * 0.5;
    room.add(petal);
  }

  // Window glass
  windowGlassMat = new THREE.MeshStandardMaterial({
    color: 0xf08a4b,
    emissive: 0xff9d42,
    emissiveIntensity: 0.18,
    transparent: true,
    opacity: 0.16,
    roughness: 0.08
  });
  const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 2.15), windowGlassMat);
  glassPane.rotation.y = Math.PI / 2;
  glassPane.position.set(-3.48, 2.15, 0);
  room.add(glassPane);

  // Pleated curtains & brass rod
  const curtainMat = new THREE.MeshStandardMaterial({ color: 0xeae5dc, roughness: 0.94, transparent: true, opacity: 0.86 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 3.3, 12), brassMat);
  rod.rotation.x = Math.PI / 2;
  rod.position.set(-3.3, 3.44, 0);
  room.add(rod);
  [-1.65, 1.65].forEach(zFin => {
    const fin = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 10), brassMat);
    fin.position.set(-3.3, 3.44, zFin);
    room.add(fin);
  });
  [-1.28, 1.28].forEach(zBase => {
    for (let f = -2; f <= 2; f++) {
      const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 2.75, 10), curtainMat);
      fold.position.set(-3.3 + Math.abs(f % 2) * 0.018, 2.04, zBase + f * 0.072);
      fold.castShadow = true;
      room.add(fold);
    }
  });

  // Outdoor sky backdrop
  skyMeshMat = new THREE.MeshStandardMaterial({ color: 0xf08a4b, emissive: 0x47436e, emissiveIntensity: 0.65, roughness: 1 });
  const skyPlane = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), skyMeshMat);
  skyPlane.rotation.y = Math.PI / 2;
  skyPlane.position.set(-6.8, 2.6, 0);
  scene.add(skyPlane);

  // Night stars outside window
  const starPos = new Float32Array(90 * 3);
  for (let i = 0; i < 90; i++) {
    starPos[i * 3]     = -6.65;
    starPos[i * 3 + 1] = 1.4 + Math.random() * 4.5;
    starPos[i * 3 + 2] = -4.5 + Math.random() * 9.0;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starPoints = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xe8eeff, size: 0.045, transparent: true, opacity: 0.85 })
  );
  starPoints.visible = false;
  scene.add(starPoints);

  // Outdoor Rain particles
  const rainCount = 240;
  const rainPos = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 3]     = -4.1 - Math.random() * 2.0;
    rainPos[i * 3 + 1] = Math.random() * 4.6;
    rainPos[i * 3 + 2] = -2.4 + Math.random() * 4.8;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  rainPoints = new THREE.Points(
    rainGeo,
    new THREE.PointsMaterial({ color: 0xbcd0e8, size: 0.04, transparent: true, opacity: 0.65 })
  );
  rainPoints.visible = false;
  scene.add(rainPoints);

  // Outdoor Snow particles
  const snowCount = 170;
  const snowPos = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3]     = -4.1 - Math.random() * 2.1;
    snowPos[i * 3 + 1] = Math.random() * 4.6;
    snowPos[i * 3 + 2] = -2.4 + Math.random() * 4.8;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  snowPoints = new THREE.Points(
    snowGeo,
    new THREE.PointsMaterial({ color: 0xffffff, size: 0.055, transparent: true, opacity: 0.85 })
  );
  snowPoints.visible = false;
  scene.add(snowPoints);

  // Volumetric window light shaft: lit dust inside the window opening projected along the sun direction.
  // The mesh is only a bounding box (back faces) that makes the pixel shader run; the shape comes from the shader.
  shaftUniforms = {
    uSunDir:   { value: new THREE.Vector3(0.9, -0.3, -0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xff9d42) },
    uGain:     { value: 0 },
    uTime:     { value: 0 },
    uDustAmt:  { value: 0 }
  };
  beamMat = new THREE.ShaderMaterial({
    uniforms: shaftUniforms,
    defines: { SHAFT_STEPS: SHAFT_STEPS },
    vertexShader: SHAFT_VERT,
    fragmentShader: SHAFT_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide
  });
  beamMesh = new THREE.Mesh(new THREE.BoxGeometry(7.4, 4.6, 7.4), beamMat);
  beamMesh.position.set(0, 2.1, 0);
  beamMesh.frustumCulled = false;
  beamMesh.renderOrder = 5;
  beamMesh.visible = false;
  scene.add(beamMesh);

  // Woven Area Rug
  const rug = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.022, 2.8), new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 }));
  rug.position.set(0.15, 0.011, 0.45);
  rug.receiveShadow = true;
  room.add(rug);

  // Media Credenza (detailed mid-century walnut cabinet)
  const credenza = new THREE.Group();
  credenza.position.set(0.15, 0, -2.75);
  const cabBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.54, 0.68), walnutMat);
  cabBody.position.y = 0.51;
  cabBody.castShadow = true; cabBody.receiveShadow = true;
  credenza.add(cabBody);

  const cabTop = new THREE.Mesh(new THREE.BoxGeometry(2.64, 0.035, 0.71), oakMat);
  cabTop.position.y = 0.79;
  cabTop.castShadow = true; cabTop.receiveShadow = true;
  credenza.add(cabTop);

  // Slatted cabinet doors & brass pulls
  [-0.62, 0.62].forEach(dx => {
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.46, 0.02), oakMat);
    door.position.set(dx, 0.51, 0.345);
    credenza.add(door);
    const pull = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.12, 0.02), brassMat);
    pull.position.set(dx + (dx < 0 ? 0.5 : -0.5), 0.51, 0.36);
    credenza.add(pull);
  });

  [[-1.15, -0.24], [1.15, -0.24], [-1.15, 0.24], [1.15, 0.24]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.015, 0.24, 10), walnutMat);
    leg.position.set(lx, 0.12, lz);
    leg.castShadow = true;
    credenza.add(leg);
  });

  // Left & Right Bookshelf Speakers
  [-1.02, 1.02].forEach(sx => {
    const spk = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.52, 0.34), walnutMat);
    spk.position.set(sx, 1.07, 0);
    spk.castShadow = true; spk.receiveShadow = true;
    credenza.add(spk);
    const baffle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.48, 0.02), darkMetalMat);
    baffle.position.set(sx, 1.07, 0.17);
    credenza.add(baffle);
    const woofer = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.02, 24), new THREE.MeshStandardMaterial({ color: 0x353532, roughness: 0.55 }));
    woofer.rotation.x = Math.PI / 2;
    woofer.position.set(sx, 0.98, 0.18);
    credenza.add(woofer);
    const dustCap = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), new THREE.MeshStandardMaterial({ color: 0xb87333, roughness: 0.35, metalness: 0.6 }));
    dustCap.position.set(sx, 0.98, 0.185);
    credenza.add(dustCap);
    const tweeter = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.02, 18), new THREE.MeshStandardMaterial({ color: 0xc1c1bd, roughness: 0.35, metalness: 0.5 }));
    tweeter.rotation.x = Math.PI / 2;
    tweeter.position.set(sx, 1.19, 0.18);
    credenza.add(tweeter);
  });

  // Vintage Stereo Amplifier next to Turntable
  const amp = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.38), darkMetalMat);
  amp.position.set(-0.54, 0.88, 0.03);
  amp.castShadow = true;
  credenza.add(amp);
  const ampDial = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.04),
    new THREE.MeshStandardMaterial({ color: 0xffb86c, emissive: 0xff9d42, emissiveIntensity: 0.9 })
  );
  ampDial.position.set(-0.6, 0.89, 0.222);
  credenza.add(ampDial);
  [-0.42, -0.36].forEach(kx => {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 14), brassMat);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(kx, 0.88, 0.225);
    credenza.add(knob);
  });

  // 418 Turntable
  const ttPlinth = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.075, 0.48), darkMetalMat);
  ttPlinth.position.set(0.06, 0.845, 0.03);
  ttPlinth.castShadow = true; ttPlinth.receiveShadow = true;
  credenza.add(ttPlinth);

  const ttLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.011, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xff4040, emissive: 0xff4040, emissiveIntensity: 1.5 })
  );
  ttLed.position.set(0.31, 0.885, 0.21);
  credenza.add(ttLed);

  vinylGroup = new THREE.Group();
  vinylGroup.position.set(0.0, 0.895, 0.03);
  const platterRim = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.016, 36), new THREE.MeshStandardMaterial({ color: 0x9e9d99, metalness: 0.75, roughness: 0.3 }));
  vinylGroup.add(platterRim);
  const discMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.202, 0.202, 0.019, 36), new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.28, metalness: 0.2 }));
  discMesh.castShadow = true;
  vinylGroup.add(discMesh);
  const labelMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.021, 24), new THREE.MeshStandardMaterial({ color: 0xff4040, roughness: 0.5 }));
  vinylGroup.add(labelMesh);
  credenza.add(vinylGroup);

  const tonearm = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.25, 8), new THREE.MeshStandardMaterial({ color: 0xd0cfc9, metalness: 0.85, roughness: 0.2 }));
  tonearm.rotation.z = Math.PI / 2;
  tonearm.rotation.y = 0.45;
  tonearm.position.set(0.22, 0.915, -0.05);
  credenza.add(tonearm);

  // Acrylic dust cover (ajar)
  const dustCover = new THREE.Mesh(
    new THREE.BoxGeometry(0.61, 0.012, 0.47),
    new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, roughness: 0.1 })
  );
  dustCover.position.set(0.06, 1.06, -0.14);
  dustCover.rotation.x = -0.62;
  credenza.add(dustCover);

  // Leaning vinyl sleeves on right side of credenza
  const sleeveCols = [0x2b2b2b, 0xff4040, 0xc1c1bd, 0x3a4d5c, 0xd4a373];
  sleeveCols.forEach((col, i) => {
    const sl = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.31, 0.31), new THREE.MeshStandardMaterial({ color: col, roughness: 0.75 }));
    sl.position.set(0.5 + i * 0.032, 0.96, 0.04);
    sl.rotation.z = -0.16;
    sl.castShadow = true;
    credenza.add(sl);
  });

  room.add(credenza);

  // Two Framed Artworks on back wall
  const addArt = (x, y, accentCol) => {
    const fr = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.88, 0.04), darkMetalMat);
    fr.position.set(x, y, -3.38);
    fr.castShadow = true;
    room.add(fr);
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.76), new THREE.MeshStandardMaterial({ color: 0xe6e1d6, roughness: 0.88 }));
    mat.position.set(x, y, -3.356);
    room.add(mat);
    const shape = new THREE.Mesh(new THREE.CircleGeometry(0.18, 32), new THREE.MeshStandardMaterial({ color: accentCol, roughness: 0.65 }));
    shape.position.set(x, y + 0.04, -3.35);
    room.add(shape);
  };
  addArt(-1.2, 2.38, 0xff4040);
  addArt(-0.25, 2.38, 0x3b4d5e);

  // Floating wall shelf + books + trailing plant
  const wallShelf = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.05, 0.28), walnutMat);
  wallShelf.position.set(1.15, 2.15, -3.26);
  wallShelf.castShadow = true; wallShelf.receiveShadow = true;
  room.add(wallShelf);
  const bookColors = [0x3d4849, 0xb85042, 0xd8c3a5, 0x2b2b2b, 0x6b705c, 0x4a5759];
  bookColors.forEach((col, i) => {
    const h = 0.23 + (i % 3) * 0.032;
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.065, h, 0.19), new THREE.MeshStandardMaterial({ color: col, roughness: 0.8 }));
    bk.position.set(0.62 + i * 0.075, 2.175 + h / 2, -3.26);
    bk.castShadow = true;
    room.add(bk);
  });
  const shelfPot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.065, 0.11, 14), new THREE.MeshStandardMaterial({ color: 0xd9d2c7, roughness: 0.6 }));
  shelfPot.position.set(1.62, 2.23, -3.24);
  shelfPot.castShadow = true;
  room.add(shelfPot);
  for (let v = 0; v < 5; v++) {
    const vineLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), succMat);
    vineLeaf.scale.set(0.8, 0.2, 1.2);
    vineLeaf.position.set(1.62 + Math.sin(v) * 0.04, 2.27 - v * 0.07, -3.14 + v * 0.015);
    room.add(vineLeaf);
  }

  // Cozy Armchair with rounded cushions & draped throw blanket
  const chair = new THREE.Group();
  chair.position.set(1.68, 0, 0.65);
  chair.rotation.y = -0.62;
  const fabricMat = new THREE.MeshStandardMaterial({ map: chairTex, roughness: 0.92 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0xc98a5b, roughness: 0.88 });
  const throwMat = new THREE.MeshStandardMaterial({ map: throwTex, roughness: 0.94 });

  const seatBase = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.12, 0.98), oakMat);
  seatBase.position.y = 0.26;
  seatBase.castShadow = true; seatBase.receiveShadow = true;
  chair.add(seatBase);

  const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.88), fabricMat);
  seatCushion.position.set(0, 0.4, 0.02);
  seatCushion.castShadow = true; seatCushion.receiveShadow = true;
  chair.add(seatCushion);

  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.68, 0.22), fabricMat);
  backrest.position.set(0, 0.74, -0.36);
  backrest.rotation.x = -0.14;
  backrest.castShadow = true; backrest.receiveShadow = true;
  chair.add(backrest);

  [-0.49, 0.49].forEach(ax => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.94), fabricMat);
    arm.position.set(ax, 0.52, 0);
    arm.castShadow = true; arm.receiveShadow = true;
    chair.add(arm);
    const armCap = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.03, 0.95), oakMat);
    armCap.position.set(ax, 0.67, 0);
    chair.add(armCap);
  });

  [[-0.44, -0.4], [0.44, -0.4], [-0.44, 0.4], [0.44, 0.4]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.015, 0.24, 8), oakMat);
    leg.position.set(lx, 0.12, lz);
    leg.castShadow = true;
    chair.add(leg);
  });

  const throwPillow = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.14), cushionMat);
  throwPillow.position.set(-0.18, 0.64, -0.18);
  throwPillow.rotation.set(-0.25, 0.2, 0.12);
  throwPillow.castShadow = true;
  chair.add(throwPillow);

  // Draped blanket over right arm
  const blanketTop = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.52), throwMat);
  blanketTop.position.set(0.49, 0.695, 0.05);
  blanketTop.castShadow = true;
  chair.add(blanketTop);
  const blanketSide = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.36, 0.5), throwMat);
  blanketSide.position.set(0.56, 0.52, 0.05);
  blanketSide.castShadow = true;
  chair.add(blanketSide);
  room.add(chair);

  // Coffee Table + Mug + Art Books + Flickering Candle
  const table = new THREE.Group();
  table.position.set(-0.15, 0, 0.55);
  const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.54, 0.048, 36), walnutMat);
  tableTop.position.y = 0.42;
  tableTop.castShadow = true; tableTop.receiveShadow = true;
  table.add(tableTop);
  [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].forEach(ang => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.015, 0.41, 8), darkMetalMat);
    leg.position.set(Math.cos(ang) * 0.36, 0.205, Math.sin(ang) * 0.36);
    leg.castShadow = true;
    table.add(leg);
  });

  // Coaster + Mug with handle
  const coaster = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.008, 20), new THREE.MeshStandardMaterial({ color: 0x8f6b4e, roughness: 0.9 }));
  coaster.position.set(0.16, 0.448, 0.09);
  table.add(coaster);
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.046, 0.105, 18), new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.38 }));
  mug.position.set(0.16, 0.504, 0.09);
  mug.castShadow = true;
  table.add(mug);
  const mugHandle = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.007, 8, 16, Math.PI), new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.38 }));
  mugHandle.rotation.z = -Math.PI / 2;
  mugHandle.position.set(0.214, 0.504, 0.09);
  table.add(mugHandle);

  // Stack of 2 books
  const bk1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.028, 0.21), new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.8 }));
  bk1.position.set(-0.15, 0.458, -0.08);
  bk1.rotation.y = 0.32;
  bk1.castShadow = true;
  table.add(bk1);
  const bk2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.18), new THREE.MeshStandardMaterial({ color: 0xf2ede4, roughness: 0.85 }));
  bk2.position.set(-0.15, 0.483, -0.08);
  bk2.rotation.y = 0.44;
  bk2.castShadow = true;
  table.add(bk2);

  // Scented Candle with warm flickering light
  const candleJar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.04, 0.085, 16),
    new THREE.MeshStandardMaterial({ color: 0xd9a773, transparent: true, opacity: 0.65, roughness: 0.2 })
  );
  candleJar.position.set(0.02, 0.486, -0.22);
  candleJar.castShadow = true;
  table.add(candleJar);
  candleFlame = new THREE.Mesh(
    new THREE.SphereGeometry(0.013, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffc86b })
  );
  candleFlame.scale.set(0.7, 1.6, 0.7);
  candleFlame.position.set(0.02, 0.54, -0.22);
  table.add(candleFlame);
  candleLight = new THREE.PointLight(0xffa94d, 0.45, 2.2, 2);
  candleLight.position.set(0.02, 0.57, -0.22);
  table.add(candleLight);
  room.add(table);

  // Steam wisps above mug
  const steamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false });
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), steamMat.clone());
    s.userData = { phase: i * 1.1, baseX: 0.01, baseZ: 0.64 };
    s.position.set(0.01, 0.58 + i * 0.06, 0.64);
    room.add(s);
    steamParticles.push(s);
  }

  // Standing Floor Lamp (back right corner)
  const lamp = new THREE.Group();
  lamp.position.set(2.35, 0, -2.05);
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.038, 24), darkMetalMat);
  lampBase.position.y = 0.019;
  lampBase.castShadow = true;
  lamp.add(lampBase);
  const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 1.75, 12), brassMat);
  lampPole.position.y = 0.89;
  lampPole.castShadow = true;
  lamp.add(lampPole);
  lampShadeMat = new THREE.MeshStandardMaterial({
    color: 0xefe3ce,
    emissive: 0xffaa55,
    emissiveIntensity: 0.45,
    roughness: 0.85,
    side: THREE.DoubleSide
  });
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.34, 24, 1, true), lampShadeMat);
  lampShade.position.y = 1.76;
  lamp.add(lampShade);

  // Physically-based falloff: inverse-square law (decay 2). Range only acts as a soft far cut-off.
  lampLight = new THREE.PointLight(0xffa64d, 1.15 * LAMP_CANDELA, LAMP_RANGE, 2);
  lampLight.position.set(0, 1.68, 0);
  lampLight.castShadow = true;
  lampLight.shadow.bias = -0.0005;
  lampLight.shadow.camera.near = 0.5;
  lampLight.shadow.camera.far = LAMP_RANGE;
  lampLight.shadow.autoUpdate = false;   // the lamp and the room never move: render its cube shadow map once
  lampLight.shadow.needsUpdate = true;
  lamp.add(lampLight);
  room.add(lamp);

  // Potted Monstera Plant near window
  const plant = new THREE.Group();
  plant.position.set(-2.55, 0, -2.45);
  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.03, 20), new THREE.MeshStandardMaterial({ color: 0xa65238, roughness: 0.85 }));
  saucer.position.y = 0.015;
  plant.add(saucer);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.34, 20), new THREE.MeshStandardMaterial({ color: 0xb86245, roughness: 0.82 }));
  pot.position.y = 0.19;
  pot.castShadow = true; pot.receiveShadow = true;
  plant.add(pot);
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 16), new THREE.MeshStandardMaterial({ color: 0x2b211a, roughness: 0.95 }));
  soil.position.y = 0.35;
  plant.add(soil);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b6642, roughness: 0.56, side: THREE.DoubleSide });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x2f5235, roughness: 0.7 });
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2 + (i % 2) * 0.2;
    const h = 0.48 + (i % 3) * 0.18;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, h - 0.32, 6), stemMat);
    stem.position.set(Math.cos(ang) * 0.1, 0.34 + (h - 0.32) / 2, Math.sin(ang) * 0.1);
    stem.rotation.z = -Math.cos(ang) * 0.32;
    stem.rotation.x = Math.sin(ang) * 0.32;
    plant.add(stem);

    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), leafMat);
    leaf.scale.set(0.68, 0.1, 1.45);
    leaf.position.set(Math.cos(ang) * 0.24, h, Math.sin(ang) * 0.24);
    leaf.rotation.y = -ang + Math.PI / 2;
    leaf.rotation.x = 0.4;
    leaf.castShadow = true;
    plant.add(leaf);
  }
  room.add(plant);

  // Floating dust motes
  const dustCount = 110;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3]     = -2.8 + Math.random() * 4.8;
    dustPos[i * 3 + 1] = 0.3 + Math.random() * 2.8;
    dustPos[i * 3 + 2] = -2.2 + Math.random() * 4.2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  // Motes only scatter visible light where the sun actually reaches them (inside the shaft)
  dustMat = new THREE.PointsMaterial({ color: 0xfff0d4, size: 0.03, transparent: true, opacity: 0.85, depthWrite: false });
  dustMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = shaftUniforms.uSunDir;
    shader.uniforms.uTime = shaftUniforms.uTime;
    shader.uniforms.uDustAmt = shaftUniforms.uDustAmt;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', SHAFT_COMMON_GLSL + '\nvarying float vDustLit;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vDustLit = shaftDensity((modelMatrix * vec4(transformed, 1.0)).xyz);');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying float vDustLit;\nuniform float uDustAmt;\nvoid main() {')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );',
               'vec4 diffuseColor = vec4( diffuse, opacity * (0.05 + 0.95 * clamp(vDustLit * uDustAmt, 0.0, 1.0)) );');
  };
  dustPoints = new THREE.Points(dustGeo, dustMat);
  room.add(dustPoints);

  sceneReady = true;
  if (loadingEl) loadingEl.classList.add('is-hidden');
  applyWeather(currentWeather);
}

/* ---------------------------------------------------------
   Render Loop
   --------------------------------------------------------- */
function renderLoop(now) {
  if (!isOpen) return;
  rafId = requestAnimationFrame(renderLoop);
  if (!sceneReady || !renderer || !scene || !camera) return;

  const dt = lastFrameT ? Math.min(0.1, (now - lastFrameT) / 1000) : 0.016;
  lastFrameT = now;
  const t = now * 0.001;
  if (shaftUniforms) shaftUniforms.uTime.value = t;

  // Time progression (Auto or IRL Sync)
  if (irlSync) {
    applyTimeOfDay(getIrlHour());
  } else if (autoMode) {
    applyTimeOfDay(currentHour + (dt * autoSpeed) / 3600);
  }

  // Storm lightning flashes
  if (currentWeather === 'storm') {
    if (t > nextLightningAt) {
      lightningFlash = 1.0;
      nextLightningAt = t + MIN_LIGHTNING_INTERVAL_SECONDS
        + Math.random() * (MAX_LIGHTNING_INTERVAL_SECONDS - MIN_LIGHTNING_INTERVAL_SECONDS);
      playLightningStrike();
    }
    if (lightningFlash > 0.01) {
      lightningFlash *= Math.exp(-9 * dt);
      applyTimeOfDay(currentHour);
    } else if (lightningFlash !== 0) {
      lightningFlash = 0;
      applyTimeOfDay(currentHour);
    }
  } else if (lightningFlash !== 0) {
    lightningFlash = 0;
    applyTimeOfDay(currentHour);
  }

  // Outdoor Rain animation
  if (rainPoints && rainPoints.visible) {
    const pos = rainPoints.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - dt * (currentWeather === 'storm' ? 9.5 : 7.0);
      let z = pos.getZ(i) + dt * (currentWeather === 'storm' ? 1.4 : 0.4);
      if (y < 0) y = 4.6;
      if (z > 2.4) z = -2.4;
      pos.setY(i, y);
      pos.setZ(i, z);
    }
    pos.needsUpdate = true;
  }

  // Outdoor Snow animation
  if (snowPoints && snowPoints.visible) {
    const pos = snowPoints.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - dt * 0.75;
      let z = pos.getZ(i) + Math.sin(t * 1.2 + i) * dt * 0.25;
      if (y < 0) y = 4.6;
      pos.setY(i, y);
      pos.setZ(i, z);
    }
    pos.needsUpdate = true;
  }

  // Spin 3D turntable platter if the player's turntable is spinning
  if (vinylGroup) {
    const ttEl = document.getElementById('turntable');
    if (ttEl && ttEl.classList.contains('is-spinning')) {
      const sp = parseFloat(ttEl.dataset.speed || '1') || 1;
      vinylGroup.rotation.y -= 0.032 * sp;
    }
  }

  // Candle flicker
  if (candleFlame && candleLight) {
    const fl = 0.88 + Math.sin(t * 11) * 0.08 + Math.cos(t * 17) * 0.06;
    candleFlame.scale.set(0.7 * fl, 1.6 * fl, 0.7 * fl);
    candleLight.intensity = 0.42 * fl;
  }

  // Gentle mug steam animation
  for (let i = 0; i < steamParticles.length; i++) {
    const s = steamParticles[i];
    const cyc = (t * 0.35 + s.userData.phase) % 1;
    s.position.y = 0.56 + cyc * 0.36;
    s.position.x = s.userData.baseX + Math.sin(t * 1.4 + s.userData.phase) * 0.025;
    s.material.opacity = Math.sin(cyc * Math.PI) * 0.22;
    const sc = 0.7 + cyc * 1.1;
    s.scale.set(sc, sc, sc);
  }

  // Gentle floating dust motes
  if (dustPoints) {
    dustPoints.position.y = Math.sin(t * 0.4) * 0.05;
    dustPoints.rotation.y = Math.sin(t * 0.12) * 0.03;
  }

  // Subtle relaxing camera breathing + slight mouse parallax
  const targetCamX = 5.6 + mouseNX * 0.22 + Math.sin(t * 0.22) * 0.04;
  const targetCamY = 4.35 - mouseNY * 0.14 + Math.cos(t * 0.18) * 0.03;
  camera.position.x += (targetCamX - camera.position.x) * 0.04;
  camera.position.y += (targetCamY - camera.position.y) * 0.04;
  camera.lookAt(-0.2, 1.15, -0.35);

  renderer.render(scene, camera);
}

/* ---------------------------------------------------------
   Auto-hide HUD on mouse inactivity
   --------------------------------------------------------- */
function wakeHud() {
  if (!isOpen) return;
  overlay.classList.remove('is-idle');
  clearTimeout(idleTimer);
  if (!pointerInteracting) {
    idleTimer = setTimeout(() => {
      if (isOpen && !pointerInteracting) {
        overlay.classList.add('is-idle');
      }
    }, IDLE_HIDE_MS);
  }
}

function handleResize() {
  if (!isOpen || !renderer || !camera) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function openCozyMode() {
  if (isOpen) return;
  isOpen = true;
  playCozyOpenSound();
  lastFrameT = 0;
  syncWeatherAudio();
  document.body.classList.add('is-cozy-active');
  overlay.hidden = false;
  overlay.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => overlay.classList.add('is-open'));

  wakeHud();
  initScene().then(() => {
    if (isOpen) {
      handleResize();
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(renderLoop);
    }
  });
}

function closeCozyMode() {
  if (!isOpen) return;
  isOpen = false;
  if (window.playFocusSound) window.playFocusSound(0.8);
  syncWeatherAudio();
  stopLightningAudio();
  setSpeedMenuOpen(false);
  clearTimeout(idleTimer);
  cancelAnimationFrame(rafId);
  document.body.classList.remove('is-cozy-active');
  overlay.classList.remove('is-open', 'is-idle');
  overlay.setAttribute('aria-hidden', 'true');
  setTimeout(() => {
    if (!isOpen) overlay.hidden = true;
  }, 420);
}

/* ---------------------------------------------------------
   Events
   --------------------------------------------------------- */
btnEnter.addEventListener('click', openCozyMode);
if (exitBtn) exitBtn.addEventListener('click', closeCozyMode);

overlay.addEventListener('mousemove', (e) => {
  mouseNX = (e.clientX / window.innerWidth) * 2 - 1;
  mouseNY = (e.clientY / window.innerHeight) * 2 - 1;
  wakeHud();
});
overlay.addEventListener('pointerdown', wakeHud);
overlay.addEventListener('touchstart', wakeHud, { passive: true });

if (hudEl) {
  hudEl.addEventListener('mouseenter', () => { pointerInteracting = true; wakeHud(); });
  hudEl.addEventListener('mouseleave', () => { pointerInteracting = false; wakeHud(); });
}

if (timeSlider) {
  timeSlider.addEventListener('input', () => {
    autoMode = false;
    irlSync = false;
    updateModeButtons();
    applyTimeOfDay(parseFloat(timeSlider.value));
    wakeHud();
  });
}

presetBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const h = parseFloat(btn.dataset.hour);
    autoMode = false;
    irlSync = false;
    updateModeButtons();
    if (!Number.isNaN(h)) applyTimeOfDay(h);
    wakeHud();
  });
});

if (autoBtn) {
  autoBtn.addEventListener('click', () => {
    autoMode = !autoMode;
    if (autoMode) irlSync = false;
    updateModeButtons();
    applyTimeOfDay(currentHour);
    wakeHud();
  });
}

if (speedButton && speedMenu) {
  speedButton.addEventListener('click', () => {
    const shouldOpen = speedMenu.hidden;
    setSpeedMenuOpen(shouldOpen);
    if (shouldOpen) {
      const selectedOption = speedOptions.find(option => Number(option.dataset.speed) === autoSpeed);
      (selectedOption || speedOptions[0]).focus();
    }
    wakeHud();
  });

  speedMenu.addEventListener('click', (e) => {
    const option = e.target.closest('.cozy-speed-option');
    if (!option) return;
    autoSpeed = parseFloat(option.dataset.speed) || 300;
    speedButton.dataset.speed = String(autoSpeed);
    speedValue.textContent = option.textContent.trim();
    speedOptions.forEach(speedOption => {
      speedOption.setAttribute('aria-checked', String(speedOption === option));
    });
    setSpeedMenuOpen(false);
    speedButton.focus();
    wakeHud();
  });

  speedMenu.addEventListener('keydown', (e) => {
    const currentIndex = speedOptions.indexOf(document.activeElement);
    let nextIndex = currentIndex;
    if (e.key === 'ArrowDown') nextIndex = (currentIndex + 1) % speedOptions.length;
    else if (e.key === 'ArrowUp') nextIndex = (currentIndex - 1 + speedOptions.length) % speedOptions.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = speedOptions.length - 1;
    else return;
    e.preventDefault();
    speedOptions[nextIndex].focus();
  });

  overlay.addEventListener('click', (e) => {
    if (!speedMenu.hidden && !speedWrap.contains(e.target)) setSpeedMenuOpen(false);
  });
}

if (irlBtn) {
  irlBtn.addEventListener('click', () => {
    irlSync = !irlSync;
    if (irlSync) {
      autoMode = false;
      applyTimeOfDay(getIrlHour());
    }
    updateModeButtons();
    wakeHud();
  });
}

weatherBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    applyWeather(btn.dataset.weather);
    wakeHud();
  });
});

window.addEventListener('resize', handleResize);
window.addEventListener('keydown', (e) => {
  if (!isOpen) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    if (speedMenu && !speedMenu.hidden) {
      setSpeedMenuOpen(false);
      speedButton.focus();
      return;
    }
    closeCozyMode();
  } else {
    wakeHud();
  }
});

updateModeButtons();
applyWeather(currentWeather);
})();
