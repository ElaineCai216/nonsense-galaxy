// 声音：全部 Web Audio 合成，离线可用。
// 音效：点击 / 发射爆破 / 星火闪烁 / 凝聚轰鸣 / 选中轻拨 / 删除下滑；配乐：深空氛围铺底。

export function createAudioEngine() {
  let ctx = null;
  let master = null;
  let musicGain = null;
  let noiseBuf = null;
  let musicTimer = null;
  let musicOn = true;
  let soundOn = true;
  let musicNodes = null;

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.85;
      master.connect(ctx.destination);
      musicGain = ctx.createGain();
      musicGain.gain.value = 0;
      musicGain.connect(master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function noiseSource() {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    return src;
  }

  function blip(freq, dur, type = 'sine', gain = 0.2, when = 0, glideTo = null) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, ctx.currentTime + when);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, ctx.currentTime + when + dur);
    g.gain.setValueAtTime(0.0001, ctx.currentTime + when);
    g.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + when + dur);
    o.connect(g);
    g.connect(master);
    o.start(ctx.currentTime + when);
    o.stop(ctx.currentTime + when + dur + 0.05);
  }

  function noiseBurst(dur, gain, filterFrom, filterTo, when = 0) {
    const src = noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.9;
    f.frequency.setValueAtTime(filterFrom, ctx.currentTime + when);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, filterTo), ctx.currentTime + when + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime + when);
    g.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + when + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + when + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(ctx.currentTime + when);
    src.stop(ctx.currentTime + when + dur + 0.05);
  }

  const api = {
    setSound(on) { soundOn = on; },
    get soundOn() { return soundOn; },
    setMusic(on) { musicOn = on; if (ctx) on ? startMusic() : stopMusic(); },
    get musicOn() { return musicOn; },
    unlock() { ensureCtx(); },

    click() {
      if (!soundOn) return;
      if (!ensureCtx()) return;
      blip(760, 0.07, 'triangle', 0.12, 0, 520);
    },
    hover() {
      if (!soundOn) return;
      if (!ensureCtx()) return;
      blip(980, 0.05, 'sine', 0.05, 0, 880);
    },
    launch() {
      if (!soundOn) return;
      if (!ensureCtx()) return;
      noiseBurst(0.7, 0.5, 2400, 180);
      blip(120, 0.6, 'sine', 0.4, 0, 42);
    },
    shimmer() {
      if (!soundOn) return;
      if (!ensureCtx()) return;
      const n = 6;
      for (let i = 0; i < n; i++) {
        const f = 1200 + Math.random() * 1800;
        blip(f, 0.16, 'sine', 0.06, i * 0.05, f * 1.5);
      }
    },
    form() {
      if (!soundOn) return;
      if (!ensureCtx()) return;
      noiseBurst(1.4, 0.22, 900, 60);
      blip(88, 1.3, 'sine', 0.32, 0, 30);
      blip(176, 1.1, 'sine', 0.1, 0.1, 88);
      for (let i = 0; i < 5; i++) {
        const f = 1400 + Math.random() * 2200;
        blip(f, 0.35, 'sine', 0.05, 0.25 + i * 0.06);
      }
    },
    select() {
      if (!soundOn) return;
      if (!ensureCtx()) return;
      const scale = [392, 523.25, 659.25, 783.99, 1046.5];
      const f = scale[Math.floor(Math.random() * scale.length)];
      blip(f, 0.32, 'sine', 0.1, 0, f * 0.5);
    },
    remove() {
      if (!soundOn) return;
      if (!ensureCtx()) return;
      blip(880, 0.3, 'sine', 0.08, 0, 220);
      noiseBurst(0.3, 0.1, 3000, 400);
    },
    clear() {
      if (!soundOn) return;
      if (!ensureCtx()) return;
      noiseBurst(1.1, 0.28, 1400, 60);
      blip(140, 0.9, 'sine', 0.22, 0, 36);
    },
  };

  // 深空铺底：缓慢的暗和弦 + 星尘噪声风声
  function startMusic() {
    if (!ctx || musicTimer) return;
    musicTimer = setInterval(tick, 8000);
    tick();
    const wind = noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 420;
    const wg = ctx.createGain();
    wg.gain.value = 0.05;
    wind.connect(f);
    f.connect(wg);
    wg.connect(musicGain);
    wind.start();
    musicNodes = { wind, wg };
  }

  function stopMusic() {
    if (musicTimer) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
    if (musicNodes) {
      try { musicNodes.wind.stop(); } catch { /* noop */ }
      musicNodes = null;
    }
    if (musicGain) musicGain.gain.cancelScheduledValues(ctx.currentTime);
  }

  const CHORDS = [
    [55, 82.41, 110, 164.81],   // A 低沉
    [49, 73.42, 98, 146.83],    // G 低沉
    [65.41, 98, 130.81, 196],   // C
    [58.27, 87.31, 116.54, 174.61], // Bb
  ];
  let chordIdx = 0;

  function tick() {
    if (!ctx || !musicGain) return;
    const chord = CHORDS[chordIdx % CHORDS.length];
    chordIdx += 1;
    musicGain.gain.cancelScheduledValues(ctx.currentTime);
    musicGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    musicGain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 3);
    musicGain.gain.setValueAtTime(0.16, ctx.currentTime + 6);
    musicGain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 7.8);
    for (const f of chord) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0.22;
      // 缓慢的颤音让声音「呼吸」
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.06 + Math.random() * 0.05;
      const lfoG = ctx.createGain();
      lfoG.gain.value = 0.05;
      lfo.connect(lfoG);
      lfoG.connect(g.gain);
      o.connect(g);
      g.connect(musicGain);
      o.start(ctx.currentTime);
      o.stop(ctx.currentTime + 8.2);
      lfo.start(ctx.currentTime);
      lfo.stop(ctx.currentTime + 8.2);
    }
  }

  return api;
}
