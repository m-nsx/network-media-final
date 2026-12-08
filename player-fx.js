'use strict';
/* =========================================================
   VINYL ROOM — Modular Audio FX Rack (Web Audio API)
   - Default: no active modules
   - Modules: Equalizer, Compressor, Delay, Reverb, Vinyl Grain, Phaser/Flanger
   - Real-time chaining, per-module bypass, reset & removal
   ========================================================= */
(() => {

const MODULE_DEFS = {
  eq: {
    name: 'EQUALIZER',
    params: [
      { key: 'low',     label: 'LOW 120HZ',  min: -12,  max: 12,    step: 0.5, def: 0,    unit: 'dB' },
      { key: 'mid',     label: 'MID GAIN',   min: -12,  max: 12,    step: 0.5, def: 0,    unit: 'dB' },
      { key: 'midFreq', label: 'MID FREQ',   min: 300,  max: 4000,  step: 10,  def: 1000, unit: 'Hz' },
      { key: 'high',    label: 'HIGH 4.5K',  min: -12,  max: 12,    step: 0.5, def: 0,    unit: 'dB' },
    ],
    create(ctx, values) {
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 120;

      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.Q.value = 1.0;

      const high = ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 4500;

      low.connect(mid);
      mid.connect(high);

      const apply = (v) => {
        const t = ctx.currentTime;
        low.gain.setTargetAtTime(v.low, t, 0.015);
        mid.gain.setTargetAtTime(v.mid, t, 0.015);
        mid.frequency.setTargetAtTime(v.midFreq, t, 0.015);
        high.gain.setTargetAtTime(v.high, t, 0.015);
      };
      apply(values);

      return { input: low, output: high, apply, dispose() {} };
    }
  },

  compressor: {
    name: 'COMPRESSOR',
    params: [
      { key: 'threshold', label: 'THRESHOLD', min: -50, max: 0,    step: 1,   def: -24, unit: 'dB' },
      { key: 'ratio',     label: 'RATIO',     min: 1,   max: 20,   step: 0.5, def: 4,   unit: ':1' },
      { key: 'attack',    label: 'ATTACK',    min: 1,   max: 200,  step: 1,   def: 10,  unit: 'ms' },
      { key: 'release',   label: 'RELEASE',   min: 50,  max: 1000, step: 10,  def: 250, unit: 'ms' },
      { key: 'makeup',    label: 'MAKEUP',    min: 0,   max: 18,   step: 0.5, def: 2,   unit: 'dB' },
    ],
    create(ctx, values) {
      const comp = ctx.createDynamicsCompressor();
      comp.knee.value = 12;
      const makeup = ctx.createGain();
      comp.connect(makeup);

      const apply = (v) => {
        const t = ctx.currentTime;
        comp.threshold.setTargetAtTime(v.threshold, t, 0.015);
        comp.ratio.setTargetAtTime(v.ratio, t, 0.015);
        comp.attack.setTargetAtTime(v.attack / 1000, t, 0.015);
        comp.release.setTargetAtTime(v.release / 1000, t, 0.015);
        makeup.gain.setTargetAtTime(Math.pow(10, v.makeup / 20), t, 0.015);
      };
      apply(values);

      return { input: comp, output: makeup, apply, dispose() {} };
    }
  },

  delay: {
    name: 'DELAY',
    params: [
      { key: 'time',     label: 'TIME',     min: 20,  max: 1000,  step: 5,   def: 320,  unit: 'ms' },
      { key: 'feedback', label: 'FEEDBACK', min: 0,   max: 85,    step: 1,   def: 35,   unit: '%' },
      { key: 'tone',     label: 'TONE',     min: 800, max: 12000, step: 100, def: 4500, unit: 'Hz' },
      { key: 'mix',      label: 'MIX',      min: 0,   max: 100,   step: 1,   def: 30,   unit: '%' },
    ],
    create(ctx, values) {
      const input = ctx.createGain();
      const output = ctx.createGain();
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const delay = ctx.createDelay(2.0);
      const feedback = ctx.createGain();
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';

      input.connect(dry);
      dry.connect(output);

      input.connect(delay);
      delay.connect(tone);
      tone.connect(wet);
      wet.connect(output);

      tone.connect(feedback);
      feedback.connect(delay);

      const apply = (v) => {
        const t = ctx.currentTime;
        const m = v.mix / 100;
        delay.delayTime.setTargetAtTime(v.time / 1000, t, 0.02);
        feedback.gain.setTargetAtTime(v.feedback / 100, t, 0.015);
        tone.frequency.setTargetAtTime(v.tone, t, 0.015);
        dry.gain.setTargetAtTime(Math.cos(m * Math.PI * 0.5), t, 0.015);
        wet.gain.setTargetAtTime(Math.sin(m * Math.PI * 0.5), t, 0.015);
      };
      apply(values);

      return { input, output, apply, dispose() {} };
    }
  },

  reverb: {
    name: 'REVERB',
    params: [
      { key: 'decay',   label: 'DECAY',   min: 0.4,  max: 5.0,   step: 0.1, def: 2.2,  unit: 's' },
      { key: 'damping', label: 'DAMPING', min: 1000, max: 14000, step: 100, def: 6000, unit: 'Hz' },
      { key: 'mix',     label: 'MIX',     min: 0,    max: 100,   step: 1,   def: 35,   unit: '%' },
    ],
    create(ctx, values) {
      const input = ctx.createGain();
      const output = ctx.createGain();
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const convolver = ctx.createConvolver();
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';

      input.connect(dry);
      dry.connect(output);

      input.connect(convolver);
      convolver.connect(damp);
      damp.connect(wet);
      wet.connect(output);

      let lastDecay = null;
      let irTimer = null;

      function buildImpulse(seconds) {
        const rate = ctx.sampleRate;
        const length = Math.max(1, Math.floor(rate * seconds));
        const buffer = ctx.createBuffer(2, length, rate);
        for (let ch = 0; ch < 2; ch++) {
          const data = buffer.getChannelData(ch);
          for (let i = 0; i < length; i++) {
            const env = Math.pow(1 - i / length, 2.6);
            data[i] = (Math.random() * 2 - 1) * env;
          }
        }
        convolver.buffer = buffer;
      }

      const apply = (v, immediate) => {
        const t = ctx.currentTime;
        const m = v.mix / 100;
        damp.frequency.setTargetAtTime(v.damping, t, 0.015);
        dry.gain.setTargetAtTime(Math.cos(m * Math.PI * 0.5), t, 0.015);
        wet.gain.setTargetAtTime(Math.sin(m * Math.PI * 0.5), t, 0.015);

        if (v.decay !== lastDecay) {
          lastDecay = v.decay;
          if (immediate) {
            buildImpulse(v.decay);
          } else {
            clearTimeout(irTimer);
            irTimer = setTimeout(() => buildImpulse(lastDecay), 45);
          }
        }
      };
      apply(values, true);

      return {
        input,
        output,
        apply,
        dispose() { clearTimeout(irTimer); }
      };
    }
  },

  vinyl: {
    name: 'VINYL GRAIN',
    params: [
      { key: 'surface',  label: 'SURFACE',  min: 0,    max: 100,   step: 1,   def: 18,   unit: '%' },
      { key: 'crackle',  label: 'CRACKLE',  min: 0,    max: 100,   step: 1,   def: 20,   unit: '%' },
      { key: 'tone',     label: 'TONE',     min: 2000, max: 12000, step: 100, def: 7000, unit: 'Hz' },
    ],
    create(ctx, values, audio) {
      const input = ctx.createGain();
      const output = ctx.createGain();
      const dry = ctx.createGain();
      const highpass = ctx.createBiquadFilter();
      const tone = ctx.createBiquadFilter();
      const surfaceGain = ctx.createGain();
      const crackleGain = ctx.createGain();
      const playbackGate = ctx.createGain();

      highpass.type = 'highpass';
      highpass.frequency.value = 120;
      tone.type = 'lowpass';

      input.connect(dry);
      dry.connect(output);
      highpass.connect(tone);
      tone.connect(surfaceGain);
      tone.connect(crackleGain);
      surfaceGain.connect(playbackGate);
      crackleGain.connect(playbackGate);
      playbackGate.connect(output);

      const bufferLength = Math.floor(ctx.sampleRate * 6);
      const surfaceBuffer = ctx.createBuffer(1, bufferLength, ctx.sampleRate);
      const surfaceSamples = surfaceBuffer.getChannelData(0);
      let lowFrequencyNoise = 0;
      for (let i = 0; i < bufferLength; i++) {
        const whiteNoise = Math.random() * 2 - 1;
        lowFrequencyNoise = lowFrequencyNoise * 0.985 + whiteNoise * 0.015;
        surfaceSamples[i] = whiteNoise * 0.15 + lowFrequencyNoise * 0.2;
      }

      const crackleBuffer = ctx.createBuffer(1, bufferLength, ctx.sampleRate);
      const crackleSamples = crackleBuffer.getChannelData(0);
      for (let i = 0; i < bufferLength; i++) {
        if (Math.random() >= 1.5 / ctx.sampleRate) continue;
        const pulseLength = Math.max(2, Math.floor(ctx.sampleRate * (0.0006 + Math.random() * 0.0014)));
        const amplitude = (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.6);
        for (let j = 0; j < pulseLength && i + j < bufferLength; j++) {
          crackleSamples[i + j] += amplitude * Math.exp(-j / (pulseLength * 0.2));
        }
      }

      const surfaceSource = ctx.createBufferSource();
      surfaceSource.buffer = surfaceBuffer;
      surfaceSource.loop = true;
      surfaceSource.connect(highpass);

      const crackleSource = ctx.createBufferSource();
      crackleSource.buffer = crackleBuffer;
      crackleSource.loop = true;
      crackleSource.connect(highpass);

      const applyPlaybackGate = () => {
        const audible = !audio.paused && !audio.ended && !audio.muted && audio.volume > 0;
        playbackGate.gain.setTargetAtTime(audible ? audio.volume : 0, ctx.currentTime, 0.025);
      };
      ['play', 'playing', 'pause', 'ended', 'volumechange'].forEach((event) => {
        audio.addEventListener(event, applyPlaybackGate);
      });

      const apply = (v) => {
        const t = ctx.currentTime;
        tone.frequency.setTargetAtTime(v.tone, t, 0.02);
        surfaceGain.gain.setTargetAtTime(v.surface / 100 * 0.035, t, 0.02);
        crackleGain.gain.setTargetAtTime(v.crackle / 100 * 0.07, t, 0.02);
      };
      apply(values);
      applyPlaybackGate();
      surfaceSource.start();
      crackleSource.start();

      return {
        input,
        output,
        apply,
        dispose() {
          ['play', 'playing', 'pause', 'ended', 'volumechange'].forEach((event) => {
            audio.removeEventListener(event, applyPlaybackGate);
          });
          surfaceSource.stop();
          crackleSource.stop();
        }
      };
    }
  },

  phaser: {
    name: 'PHASER / FLANGER',
    params: [
      { key: 'rate',     label: 'RATE',     min: 0.1,  max: 5,   step: 0.1, def: 0.4, unit: 'Hz' },
      { key: 'depth',    label: 'DEPTH',    min: 0,    max: 100, step: 1,   def: 60,  unit: '%' },
      { key: 'feedback', label: 'FEEDBACK', min: 0,    max: 85,  step: 1,   def: 25,  unit: '%' },
      { key: 'mix',      label: 'MIX',      min: 0,    max: 100, step: 1,   def: 35,  unit: '%' },
    ],
    create(ctx, values) {
      const input = ctx.createGain();
      const output = ctx.createGain();
      const dry = ctx.createGain();
      const phaseWet = ctx.createGain();
      const phaseFeedback = ctx.createGain();
      const flangerWet = ctx.createGain();
      const flangerFeedback = ctx.createGain();
      const delay = ctx.createDelay(0.05);
      const lfo = ctx.createOscillator();
      const delayDepth = ctx.createGain();
      const stageFrequencies = [350, 700, 1400, 2800];
      const stages = stageFrequencies.map((frequency) => {
        const filter = ctx.createBiquadFilter();
        filter.type = 'allpass';
        filter.frequency.value = frequency;
        filter.Q.value = 0.7;
        const depth = ctx.createGain();
        lfo.connect(depth);
        depth.connect(filter.frequency);
        return { filter, depth, frequency };
      });

      lfo.type = 'sine';
      lfo.connect(delayDepth);
      delayDepth.connect(delay.delayTime);

      input.connect(dry);
      dry.connect(output);
      input.connect(stages[0].filter);
      for (let i = 0; i < stages.length - 1; i++) {
        stages[i].filter.connect(stages[i + 1].filter);
      }
      stages[stages.length - 1].filter.connect(phaseWet);
      phaseWet.connect(output);
      stages[stages.length - 1].filter.connect(phaseFeedback);
      phaseFeedback.connect(stages[0].filter);

      input.connect(delay);
      delay.connect(flangerWet);
      flangerWet.connect(output);
      delay.connect(flangerFeedback);
      flangerFeedback.connect(delay);

      const apply = (v) => {
        const t = ctx.currentTime;
        const mix = v.mix / 100;
        const depth = v.depth / 100;
        const wet = Math.sin(mix * Math.PI * 0.5);
        lfo.frequency.setTargetAtTime(v.rate, t, 0.02);
        delay.delayTime.setTargetAtTime(0.006, t, 0.02);
        delayDepth.gain.setTargetAtTime(depth * 0.0045, t, 0.02);
        stages.forEach((stage) => {
          stage.depth.gain.setTargetAtTime(stage.frequency * depth * 0.45, t, 0.02);
        });
        phaseFeedback.gain.setTargetAtTime(v.feedback / 100 * 0.72, t, 0.02);
        flangerFeedback.gain.setTargetAtTime(v.feedback / 100 * 0.72, t, 0.02);
        dry.gain.setTargetAtTime(Math.cos(mix * Math.PI * 0.5), t, 0.02);
        phaseWet.gain.setTargetAtTime(wet * 0.5, t, 0.02);
        flangerWet.gain.setTargetAtTime(wet * 0.5, t, 0.02);
      };
      apply(values);
      lfo.start();

      return {
        input,
        output,
        apply,
        dispose() { lfo.stop(); }
      };
    }
  }
};

function formatParamValue(param, val) {
  const num = Number(val);
  const str = Number.isInteger(param.step) ? String(Math.round(num)) : num.toFixed(1);
  if (param.unit === 'dB') return (num > 0 ? '+' : '') + str + ' dB';
  if (param.unit === ':1') return str + ':1';
  if (param.unit === '%') return str + '%';
  return str + ' ' + param.unit;
}

window.createPlayerFX = function createPlayerFX(audio) {
  const rack = document.getElementById('fxRack');
  const rackCount = document.getElementById('fxRackCount');
  const clearBtn = document.getElementById('fxClearBtn');
  const addWrap = document.getElementById('fxAddWrap');
  const addBtn = document.getElementById('fxAddBtn');
  const addMenu = document.getElementById('fxAddMenu');
  const footer = document.querySelector('.footer');
  const emptyState = document.getElementById('fxEmptyState');
  const modulesEl = document.getElementById('fxModules');

  if (!rack || !modulesEl) {
    return { ensureContext() {}, getAnalyser() { return null; } };
  }

  let ctx = null;
  let source = null;
  let preFxAnalyserTap = null;
  let postFxAnalyserTap = null;
  let nextId = 1;
  const modules = [];

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        ctx = new AudioCtx();
        source = ctx.createMediaElementSource(audio);
        modules.forEach((mod) => {
          if (!mod.dsp) mod.dsp = MODULE_DEFS[mod.type].create(ctx, mod.values, audio);
        });
        rebuildChain();
      } catch {
        ctx = null;
        source = null;
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function rebuildChain() {
    if (!ctx || !source) return;
    try { source.disconnect(); } catch {}
    disconnectAnalyserTap(preFxAnalyserTap);
    disconnectAnalyserTap(postFxAnalyserTap);
    modules.forEach((mod) => {
      if (mod.dsp && mod.dsp.output) {
        try { mod.dsp.output.disconnect(); } catch {}
      }
    });

    if (preFxAnalyserTap) connectAnalyserTap(preFxAnalyserTap, source);
    let prev = source;
    modules.forEach((mod) => {
      if (!mod.bypassed && mod.dsp) {
        prev.connect(mod.dsp.input);
        prev = mod.dsp.output;
      }
    });
    prev.connect(ctx.destination);
    if (postFxAnalyserTap) connectAnalyserTap(postFxAnalyserTap, prev);
  }

  function createAnalyserTap(audioContext) {
    const tap = {
      splitter: audioContext.createChannelSplitter(2),
      mute: audioContext.createGain(),
      left: audioContext.createAnalyser(),
      right: audioContext.createAnalyser(),
    };
    tap.mute.gain.value = 0;
    [tap.left, tap.right].forEach((node) => {
      node.fftSize = 512;
      node.smoothingTimeConstant = 0.72;
    });
    return tap;
  }

  function disconnectAnalyserTap(tap) {
    if (!tap) return;
    [tap.splitter, tap.mute, tap.left, tap.right].forEach((node) => {
      try { node.disconnect(); } catch {}
    });
  }

  function connectAnalyserTap(tap, input) {
    input.connect(tap.splitter);
    tap.splitter.connect(tap.left, 0);
    tap.splitter.connect(tap.right, 1);
    tap.left.connect(tap.mute);
    tap.right.connect(tap.mute);
    tap.mute.connect(ctx.destination);
  }

  function getAnalyser(position = 'post') {
    if (position !== 'pre' && position !== 'post') {
      throw new TypeError(`Unknown level meter position: ${position}`);
    }
    const audioContext = ensureContext();
    if (!audioContext) return null;
    let tap = position === 'pre' ? preFxAnalyserTap : postFxAnalyserTap;
    if (!tap) {
      tap = createAnalyserTap(audioContext);
      if (position === 'pre') preFxAnalyserTap = tap;
      else postFxAnalyserTap = tap;
      rebuildChain();
    }
    return { left: tap.left, right: tap.right };
  }

  function updateHeader() {
    const activeCount = modules.filter((m) => !m.bypassed).length;
    rack.classList.toggle('has-active', activeCount > 0);
    rackCount.textContent = `${activeCount} ACTIVE`;
    emptyState.hidden = modules.length > 0;
    clearBtn.hidden = modules.length === 0;
  }

  function refreshIndices() {
    const cards = modulesEl.querySelectorAll('.fx-module');
    cards.forEach((card, idx) => {
      const idxEl = card.querySelector('.fx-mod-index');
      if (idxEl) idxEl.textContent = String(idx + 1).padStart(2, '0');
    });
  }

  function createModuleCard(mod) {
    const def = MODULE_DEFS[mod.type];
    const card = document.createElement('div');
    card.className = 'fx-module';
    card.dataset.id = String(mod.id);

    const head = document.createElement('div');
    head.className = 'fx-mod-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'fx-mod-title-wrap';

    const idxSpan = document.createElement('span');
    idxSpan.className = 'fx-mod-index';
    idxSpan.textContent = String(modules.length).padStart(2, '0');

    const nameSpan = document.createElement('span');
    nameSpan.className = 'fx-mod-name';
    nameSpan.textContent = def.name;

    titleWrap.append(idxSpan, nameSpan);

    const controls = document.createElement('div');
    controls.className = 'fx-mod-controls';

    const btnBypass = document.createElement('button');
    btnBypass.type = 'button';
    btnBypass.className = 'fx-mod-btn is-on';
    btnBypass.textContent = 'ON';
    btnBypass.setAttribute('aria-pressed', 'true');
    btnBypass.setAttribute('aria-label', `Toggle ${def.name}`);
    btnBypass.addEventListener('click', () => {
      mod.bypassed = !mod.bypassed;
      const on = !mod.bypassed;
      btnBypass.textContent = on ? 'ON' : 'OFF';
      btnBypass.classList.toggle('is-on', on);
      btnBypass.setAttribute('aria-pressed', String(on));
      card.classList.toggle('is-bypassed', mod.bypassed);
      rebuildChain();
      updateHeader();
    });

    const btnReset = document.createElement('button');
    btnReset.type = 'button';
    btnReset.className = 'fx-mod-btn';
    btnReset.textContent = 'RST';
    btnReset.setAttribute('aria-label', `Reset ${def.name} parameters`);

    const btnRemove = document.createElement('button');
    btnRemove.type = 'button';
    btnRemove.className = 'fx-mod-btn fx-mod-remove';
    btnRemove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    btnRemove.setAttribute('aria-label', `Remove ${def.name}`);
    btnRemove.addEventListener('click', () => removeModule(mod.id));

    controls.append(btnBypass, btnReset, btnRemove);
    head.append(titleWrap, controls);

    const paramsEl = document.createElement('div');
    paramsEl.className = 'fx-params';

    const sliders = [];
    let resetFrame = 0;
    def.params.forEach((p) => {
      const wrap = document.createElement('label');
      wrap.className = 'fx-param';

      const row = document.createElement('div');
      row.className = 'fx-param-row';

      const lbl = document.createElement('span');
      lbl.className = 'fx-param-label';
      lbl.textContent = p.label;

      const valEl = document.createElement('span');
      valEl.className = 'fx-param-val';
      valEl.textContent = formatParamValue(p, mod.values[p.key]);

      row.append(lbl, valEl);

      const input = document.createElement('input');
      input.type = 'range';
      input.className = 'range';
      input.min = String(p.min);
      input.max = String(p.max);
      input.step = String(p.step);
      input.value = String(mod.values[p.key]);
      input.setAttribute('aria-label', `${def.name} ${p.label}`);

      const syncFill = (v) => {
        const pct = ((v - p.min) / (p.max - p.min)) * 100;
        input.style.setProperty('--p', pct.toFixed(2) + '%');
      };
      syncFill(mod.values[p.key]);

      input.addEventListener('input', () => {
        if (resetFrame) {
          cancelAnimationFrame(resetFrame);
          resetFrame = 0;
        }
        const num = parseFloat(input.value);
        mod.values[p.key] = num;
        valEl.textContent = formatParamValue(p, num);
        syncFill(num);
        if (mod.dsp) mod.dsp.apply(mod.values);
      });

      sliders.push({ param: p, input, valEl, syncFill });
      wrap.append(row, input);
      paramsEl.appendChild(wrap);
    });

    btnReset.addEventListener('click', () => {
      if (resetFrame) cancelAnimationFrame(resetFrame);
      const startValues = sliders.map(({ input }) => parseFloat(input.value));
      const startTime = performance.now();
      const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 500;

      function animateReset(now) {
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = progress < 0.5
          ? 4 * progress * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 3) / 2;

        sliders.forEach(({ param, input, valEl, syncFill }, index) => {
          input.value = String(startValues[index] + (param.def - startValues[index]) * eased);
          const value = parseFloat(input.value);
          mod.values[param.key] = value;
          valEl.textContent = formatParamValue(param, value);
          syncFill(value);
        });

        if (mod.dsp) mod.dsp.apply(mod.values);
        if (progress < 1) {
          resetFrame = requestAnimationFrame(animateReset);
          return;
        }

        resetFrame = 0;
      }

      resetFrame = requestAnimationFrame(animateReset);
    });

    card.append(head, paramsEl);
    return card;
  }

  function addModule(type) {
    const def = MODULE_DEFS[type];
    if (!def) return;

    const values = {};
    def.params.forEach((p) => { values[p.key] = p.def; });

    const audioCtx = ensureContext();
    const mod = {
      id: nextId++,
      type,
      bypassed: false,
      values,
      dsp: audioCtx ? def.create(audioCtx, values, audio) : null,
      el: null,
    };

    modules.push(mod);
    mod.el = createModuleCard(mod);
    modulesEl.appendChild(mod.el);
    refreshIndices();
    rebuildChain();
    updateHeader();
  }

  function removeModule(id) {
    const idx = modules.findIndex((m) => m.id === id);
    if (idx === -1) return;
    const [mod] = modules.splice(idx, 1);
    if (mod.dsp) mod.dsp.dispose();
    if (mod.el) mod.el.remove();
    refreshIndices();
    rebuildChain();
    updateHeader();
  }

  function clearModules() {
    while (modules.length) {
      const mod = modules.pop();
      if (mod.dsp) mod.dsp.dispose();
      if (mod.el) mod.el.remove();
    }
    rebuildChain();
    updateHeader();
  }

  function dispose() {
    clearModules();
    if (!ctx || ctx.state === 'closed') return;
    const context = ctx;
    ctx = null;
    source = null;
    preFxAnalyserTap = null;
    postFxAnalyserTap = null;
    context.close().catch((error) => {
      console.error('Unable to close player effects audio context.', error);
    });
  }

  function setMenuOpen(open) {
    if (open) {
      const buttonRect = addBtn.getBoundingClientRect();
      addMenu.hidden = false;
      const menuHeight = addMenu.getBoundingClientRect().height;
      let spaceBelow = window.innerHeight - buttonRect.bottom;
      if (footer) {
        spaceBelow = Math.min(spaceBelow, footer.getBoundingClientRect().top - buttonRect.bottom);
      }
      const opensUp = spaceBelow < menuHeight + 6;
      addMenu.classList.toggle('is-open-up', opensUp);
      const spaceAbove = buttonRect.top - 6;
      if (opensUp && spaceAbove < menuHeight) {
        addMenu.style.maxHeight = `${Math.max(0, spaceAbove)}px`;
      } else {
        addMenu.style.removeProperty('max-height');
      }
    } else {
      addMenu.hidden = true;
      addMenu.classList.remove('is-open-up');
      addMenu.style.removeProperty('max-height');
    }
    addBtn.setAttribute('aria-expanded', String(open));
  }

  addBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setMenuOpen(addMenu.hidden);
  });

  addMenu.addEventListener('click', (e) => {
    const opt = e.target.closest('.fx-add-option');
    if (!opt) return;
    const type = opt.dataset.fxType;
    setMenuOpen(false);
    addModule(type);
  });

  clearBtn.addEventListener('click', clearModules);

  document.addEventListener('click', (e) => {
    if (!addMenu.hidden && !addWrap.contains(e.target)) {
      setMenuOpen(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !addMenu.hidden) {
      setMenuOpen(false);
      addBtn.focus();
    }
  });

  updateHeader();

  return { ensureContext, getAnalyser, dispose };
};
})();
