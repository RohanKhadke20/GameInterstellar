import { STATE } from '../state/gameState.js';

export class ProceduralAudioEngine {
  constructor() {
    this.ctx = null;
    this.initialized = false;
    this.masterGain = null;
    this.thrusterBus = null;
    this.sfxBus = null;
    this.sawOsc = null;
    this.sawGain = null;
    this.brownSrc = null;
    this.brownGain = null;
    this.thrusterFilter = null;
    this.laserOsc1 = null;
    this.laserOsc2 = null;
    this.laserHarmGain = null;
    this.crackleSrc = null;
    this.crackleGain = null;
    this.crackleFilter = null;
    this.crackleLfo = null;
    this.cleanupTimers = new Set();
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = STATE.audioEnabled ? STATE.volumes.master * 0.5 : 0;
      this.masterGain.connect(this.ctx.destination);

      this.thrusterBus = this.ctx.createGain();
      this.thrusterBus.gain.value = STATE.volumes.thrusters;
      this.thrusterBus.connect(this.masterGain);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = STATE.volumes.sfx;
      this.sfxBus.connect(this.masterGain);

      // 1. Continuous Thruster Hum: Low-pass filtered sawtooth + brown-noise buffer
      this.thrusterFilter = this.ctx.createBiquadFilter();
      this.thrusterFilter.type = 'lowpass';
      this.thrusterFilter.frequency.value = 115;
      this.thrusterFilter.Q.value = 1.4;
      this.thrusterFilter.connect(this.thrusterBus);

      this.sawOsc = this.ctx.createOscillator();
      this.sawOsc.type = 'sawtooth';
      this.sawOsc.frequency.value = 44;
      this.sawGain = this.ctx.createGain();
      this.sawGain.gain.value = 0.08;
      this.sawOsc.connect(this.sawGain);
      this.sawGain.connect(this.thrusterFilter);
      this.sawOsc.start();

      // Brown noise (integrated white noise) for deep submersible rumble
      const sr = this.ctx.sampleRate;
      const brownBuf = this.ctx.createBuffer(1, sr * 2, sr);
      const bData = brownBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bData.length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        bData[i] = lastOut * 3.5;
      }
      this.brownSrc = this.ctx.createBufferSource();
      this.brownSrc.buffer = brownBuf;
      this.brownSrc.loop = true;
      this.brownGain = this.ctx.createGain();
      this.brownGain.gain.value = 0.14;
      this.brownSrc.connect(this.brownGain);
      this.brownGain.connect(this.thrusterFilter);
      this.brownSrc.start();

      // 2. Thermal Mining Laser: High-frequency harmonic hum + crackle modulation
      this.laserOsc1 = this.ctx.createOscillator();
      this.laserOsc2 = this.ctx.createOscillator();
      this.laserOsc1.type = 'sawtooth';
      this.laserOsc2.type = 'sine';
      this.laserOsc1.frequency.value = 310;
      this.laserOsc2.frequency.value = 620;
      const laserFilter = this.ctx.createBiquadFilter();
      laserFilter.type = 'bandpass';
      laserFilter.frequency.value = 920;
      laserFilter.Q.value = 2.5;
      this.laserHarmGain = this.ctx.createGain();
      this.laserHarmGain.gain.value = 0;
      this.laserOsc1.connect(laserFilter);
      this.laserOsc2.connect(laserFilter);
      laserFilter.connect(this.laserHarmGain);
      this.laserHarmGain.connect(this.sfxBus);
      this.laserOsc1.start();
      this.laserOsc2.start();

      // Crackle noise buffer modulated when extracting ore
      const crackleBuf = this.ctx.createBuffer(1, sr * 2, sr);
      const cData = crackleBuf.getChannelData(0);
      for (let i = 0; i < cData.length; i++) {
        cData[i] = Math.random() > 0.965 ? (Math.random() * 2 - 1) : (Math.random() * 0.15 - 0.075);
      }
      this.crackleSrc = this.ctx.createBufferSource();
      this.crackleSrc.buffer = crackleBuf;
      this.crackleSrc.loop = true;
      this.crackleFilter = this.ctx.createBiquadFilter();
      this.crackleFilter.type = 'highpass';
      this.crackleFilter.frequency.value = 1600;
      this.crackleGain = this.ctx.createGain();
      this.crackleGain.gain.value = 0;

      this.crackleLfo = this.ctx.createOscillator();
      this.crackleLfo.frequency.value = 26;
      const lfoDepth = this.ctx.createGain();
      lfoDepth.gain.value = 0.08;
      this.crackleLfo.connect(lfoDepth);
      lfoDepth.connect(this.crackleGain.gain);
      this.crackleLfo.start();

      this.crackleSrc.connect(this.crackleFilter);
      this.crackleFilter.connect(this.crackleGain);
      this.crackleGain.connect(this.sfxBus);
      this.crackleSrc.start();

      this.initialized = true;
    } catch {
      this.initialized = false;
    }
  }

  syncVolumes() {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(STATE.audioEnabled ? STATE.volumes.master * 0.5 : 0, now, 0.05);
    this.thrusterBus.gain.setTargetAtTime(STATE.volumes.thrusters, now, 0.05);
    this.sfxBus.gain.setTargetAtTime(STATE.volumes.sfx, now, 0.05);
  }

  updateContinuous(speedRatio, boosting, mining, extracting) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freq = 38 + speedRatio * 42 + (boosting ? 34 : 0);
    const cutoff = 95 + speedRatio * 290 + (boosting ? 320 : 0);
    this.sawOsc.frequency.setTargetAtTime(freq, now, 0.08);
    this.thrusterFilter.frequency.setTargetAtTime(cutoff, now, 0.08);
    this.sawGain.gain.setTargetAtTime(0.06 + speedRatio * 0.14 + (boosting ? 0.12 : 0), now, 0.08);
    this.brownGain.gain.setTargetAtTime(0.12 + speedRatio * 0.24 + (boosting ? 0.18 : 0), now, 0.08);

    this.laserHarmGain.gain.setTargetAtTime(mining ? (extracting ? 0.14 : 0.08) : 0, now, 0.04);
    this.laserOsc1.frequency.setTargetAtTime(extracting ? 360 : 300, now, 0.05);
    this.laserOsc2.frequency.setTargetAtTime(extracting ? 720 : 600, now, 0.05);
    this.crackleGain.gain.setTargetAtTime(mining && extracting ? 0.18 : 0, now, 0.04);
  }

  // 3. Sonar Scanner Ping: Deep resonant sine sweep with stereo delay feedback echo
  playSonarPing() {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.52);
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.32, now + 0.02);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    osc.connect(env);
    env.connect(this.sfxBus);

    const delayL = this.ctx.createDelay(1.0);
    const delayR = this.ctx.createDelay(1.0);
    delayL.delayTime.value = 0.24;
    delayR.delayTime.value = 0.34;
    const fbL = this.ctx.createGain();
    const fbR = this.ctx.createGain();
    fbL.gain.value = 0.45;
    fbR.gain.value = 0.42;
    const panL = this.ctx.createStereoPanner();
    const panR = this.ctx.createStereoPanner();
    panL.pan.value = -0.65;
    panR.pan.value = 0.65;

    env.connect(delayL);
    delayL.connect(fbL);
    fbL.connect(delayR);
    delayR.connect(fbR);
    fbR.connect(delayL);

    delayL.connect(panL);
    delayR.connect(panR);
    panL.connect(this.sfxBus);
    panR.connect(this.sfxBus);

    osc.start(now);
    osc.stop(now + 0.7);
    const tid = setTimeout(() => {
      this.cleanupTimers.delete(tid);
      try { delayL.disconnect(); delayR.disconnect(); panL.disconnect(); panR.disconnect(); } catch {}
    }, 2400);
    this.cleanupTimers.add(tid);
  }

  // 4. Crystalline ascending chime when ore enters cargo
  playCrystalPickup(mineralType = 0) {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const bases = [523.25, 587.33, 659.25];
    const b = bases[mineralType] || 523.25;
    [b, b * 1.25, b * 1.5, b * 2.0].forEach((freq, idx) => {
      const t = now + idx * 0.045;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11 / (idx * 0.4 + 1), t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  // 5a. Tactical hover, UI selection ticks & purchase feedback
  playTacticalClick(isPurchase = false) {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isPurchase ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isPurchase ? 1240 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(isPurchase ? 1680 : 620, now + (isPurchase ? 0.09 : 0.035));
    gain.gain.setValueAtTime(isPurchase ? 0.14 : 0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + (isPurchase ? 0.11 : 0.04));
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playSelectionTick(accent = false) {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1380 : 960, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 1920 : 680, now + 0.045);
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(accent ? 1750 : 1200, now);
    filt.Q.value = 2.2;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(accent ? 0.12 : 0.065, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);
    osc.connect(filt);
    filt.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  // Beat 2: Drydock deployment sonar chime
  playDockSonarChime() {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const tones = [523.25, 783.99, 1046.5];
    tones.forEach((freq, idx) => {
      const t = now + idx * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.985, t + 0.85);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.16 : 0.08, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.9);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.95);
    });
  }

  // 5b. Deep harmonic chord swell when a Star-Forge Ring segment is constructed
  playMegastructureSwell() {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const chord = [65.41, 98.0, 130.81, 164.81, 196.0, 246.94];
    chord.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = idx < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(240, now);
      filt.frequency.exponentialRampToValueAtTime(1400, now + 0.65);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.09, now + 0.35);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.65);
      osc.connect(filt);
      filt.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 1.7);
    });
  }

  playContractChime() {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const t = now + idx * 0.065;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.45);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  playThud(intensity = 0.5) {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.22);
    gain.gain.setValueAtTime(Math.min(0.4, intensity * 0.35), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playThermalWarning(isLockout = false) {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = isLockout ? [880, 620, 440] : [980, 740];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = isLockout ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(isLockout ? 0.14 : 0.10, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.18);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  playArcShock() {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    this.playStaticPulse(0.28);
    this.playThud(0.55);
  }

  // Phase 1: Low static crackle & Unknown Voice transmission cut-off
  playStaticPulse(duration = 0.48) {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const sr = this.ctx.sampleRate;
    const len = Math.max(1024, Math.floor(sr * duration));
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const burst = Math.random() > 0.85 ? 1.0 : 0.28;
      data[i] = (Math.random() * 2 - 1) * burst;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1150, now);
    bp.Q.value = 1.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.sfxBus);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  // Phase 1: ORION degraded diagnostic warning & identity confirmation chime
  playRebootWarning(stabilized = false) {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = stabilized ? [330, 440, 659.25] : [480, 320];
    notes.forEach((freq, idx) => {
      const t = now + idx * (stabilized ? 0.08 : 0.14);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = stabilized ? 'sine' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(stabilized ? 0.13 : 0.07, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.22);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  // Beat 3: Overdrive launch chord + thruster swell
  playOverdriveLaunch(duration = 2.6) {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Sub thruster turbine swell
    const turbine = this.ctx.createOscillator();
    const tFilt = this.ctx.createBiquadFilter();
    const tGain = this.ctx.createGain();
    turbine.type = 'sawtooth';
    turbine.frequency.setValueAtTime(38, now);
    turbine.frequency.exponentialRampToValueAtTime(168, now + duration * 0.72);
    turbine.frequency.exponentialRampToValueAtTime(64, now + duration);
    tFilt.type = 'lowpass';
    tFilt.frequency.setValueAtTime(130, now);
    tFilt.frequency.exponentialRampToValueAtTime(1750, now + duration * 0.65);
    tFilt.frequency.exponentialRampToValueAtTime(340, now + duration);
    tGain.gain.setValueAtTime(0.001, now);
    tGain.gain.linearRampToValueAtTime(0.28, now + 0.35);
    tGain.gain.exponentialRampToValueAtTime(0.015, now + duration);
    turbine.connect(tFilt);
    tFilt.connect(tGain);
    tGain.connect(this.thrusterBus);
    turbine.start(now);
    turbine.stop(now + duration + 0.05);

    // Overdrive harmonic chord swell (Csus2 / add9)
    const chord = [65.41, 130.81, 196.0, 293.66, 392.0];
    chord.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = idx < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq * 0.98, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.02, now + duration * 0.68);
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(220, now);
      filt.frequency.exponentialRampToValueAtTime(2200, now + duration * 0.55);
      gain.gain.setValueAtTime(0.001, now + 0.08);
      gain.gain.linearRampToValueAtTime(0.075 / (idx * 0.25 + 1), now + duration * 0.38);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
      osc.connect(filt);
      filt.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(now + 0.08);
      osc.stop(now + duration + 0.05);
    });
  }

  playLaunchSpoolUp(duration = 1.4) {
    this.playOverdriveLaunch(duration);
  }

  dispose() {
    for (const tid of this.cleanupTimers) clearTimeout(tid);
    this.cleanupTimers.clear();
    if (!this.ctx) return;
    try {
      this.sawOsc?.stop();
      this.brownSrc?.stop();
      this.laserOsc1?.stop();
      this.laserOsc2?.stop();
      this.crackleSrc?.stop();
      this.crackleLfo?.stop();
      this.ctx.close();
    } catch {}
    this.ctx = null;
    this.initialized = false;
  }
}

export const audioEngine = new ProceduralAudioEngine();
