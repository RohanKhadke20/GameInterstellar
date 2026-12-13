import { STATE } from '../state/gameState.js';
import { sessionMode } from '../state/sessionMode.js';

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
    this.magOsc1 = null;
    this.magOsc2 = null;
    this.magFilter = null;
    this.magGain = null;
    this.magLfo = null;
    this.droneOsc1 = null;
    this.droneOsc2 = null;
    this.droneOsc3 = null;
    this.droneFilter = null;
    this.droneGain = null;
    this.droneLfo = null;
    this.noiseBurstBuf = null;
    this.pinkNoiseBuf = null;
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

      // 3. Shared reusable noise buffers for hull impact crunch & emergency thermal vent hiss
      const impactBuf = this.ctx.createBuffer(1, Math.floor(sr * 0.25), sr);
      const impData = impactBuf.getChannelData(0);
      for (let i = 0; i < impData.length; i++) {
        impData[i] = Math.random() * 2 - 1;
      }
      this.noiseBurstBuf = impactBuf;

      // Pink-weighted noise buffer (Paul Kellet's 3-pole approximation) for pressurized steam/coolant vent
      const pinkBuf = this.ctx.createBuffer(1, Math.floor(sr * 1.8), sr);
      const pData = pinkBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < pData.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.96300 * b1 + white * 0.2965164;
        b2 = 0.57000 * b2 + white * 1.0526913;
        pData[i] = (b0 + b1 + b2 + white * 0.1848) * 0.16;
      }
      this.pinkNoiseBuf = pinkBuf;

      // 4. Abyssal Magnetar Trench low-frequency electromagnetic hum modulation
      this.magFilter = this.ctx.createBiquadFilter();
      this.magFilter.type = 'lowpass';
      this.magFilter.frequency.value = 115;
      this.magFilter.Q.value = 3.2;

      this.magGain = this.ctx.createGain();
      this.magGain.gain.value = 0;

      this.magOsc1 = this.ctx.createOscillator();
      this.magOsc1.type = 'sine';
      this.magOsc1.frequency.value = 54;

      this.magOsc2 = this.ctx.createOscillator();
      this.magOsc2.type = 'triangle';
      this.magOsc2.frequency.value = 108;

      this.magLfo = this.ctx.createOscillator();
      this.magLfo.type = 'sine';
      this.magLfo.frequency.value = 4.2;
      const magLfoDepth = this.ctx.createGain();
      magLfoDepth.gain.value = 58;
      this.magLfo.connect(magLfoDepth);
      magLfoDepth.connect(this.magFilter.frequency);

      this.magOsc1.connect(this.magFilter);
      this.magOsc2.connect(this.magFilter);
      this.magFilter.connect(this.magGain);
      this.magGain.connect(this.sfxBus);

      this.magOsc1.start();
      this.magOsc2.start();
      this.magLfo.start();

      // 5. Deep-space harmonic ambient drone (subtle warm pad)
      this.droneFilter = this.ctx.createBiquadFilter();
      this.droneFilter.type = 'lowpass';
      this.droneFilter.frequency.value = 185;
      this.droneFilter.Q.value = 1.5;

      this.droneGain = this.ctx.createGain();
      this.droneGain.gain.value = 0.045;

      this.droneOsc1 = this.ctx.createOscillator();
      this.droneOsc1.type = 'sine';
      this.droneOsc1.frequency.value = 55.0;

      this.droneOsc2 = this.ctx.createOscillator();
      this.droneOsc2.type = 'triangle';
      this.droneOsc2.frequency.value = 82.41;

      this.droneOsc3 = this.ctx.createOscillator();
      this.droneOsc3.type = 'sine';
      this.droneOsc3.frequency.value = 110.0;

      this.droneLfo = this.ctx.createOscillator();
      this.droneLfo.type = 'sine';
      this.droneLfo.frequency.value = 0.18;
      const droneLfoDepth = this.ctx.createGain();
      droneLfoDepth.gain.value = 42;
      this.droneLfo.connect(droneLfoDepth);
      droneLfoDepth.connect(this.droneFilter.frequency);

      this.droneOsc1.connect(this.droneFilter);
      this.droneOsc2.connect(this.droneFilter);
      this.droneOsc3.connect(this.droneFilter);
      this.droneFilter.connect(this.droneGain);
      this.droneGain.connect(this.masterGain);

      this.droneOsc1.start();
      this.droneOsc2.start();
      this.droneOsc3.start();
      this.droneLfo.start();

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

  updateContinuous(speedRatio, boosting, mining, extracting, magnetarShear = 0) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const menuDuck = sessionMode.shouldDuckAudio() ? 0.52 : 1.0;

    const freq = 38 + speedRatio * 42 + (boosting ? 34 : 0);
    const cutoff = 95 + speedRatio * 290 + (boosting ? 320 : 0);
    this.sawOsc.frequency.setTargetAtTime(freq, now, 0.08);
    this.thrusterFilter.frequency.setTargetAtTime(cutoff, now, 0.08);
    this.sawGain.gain.setTargetAtTime((0.06 + speedRatio * 0.14 + (boosting ? 0.12 : 0)) * menuDuck, now, 0.08);
    this.brownGain.gain.setTargetAtTime((0.12 + speedRatio * 0.24 + (boosting ? 0.18 : 0)) * menuDuck, now, 0.08);

    this.laserHarmGain.gain.setTargetAtTime(mining ? (extracting ? 0.14 : 0.08) : 0, now, 0.04);
    this.laserOsc1.frequency.setTargetAtTime(extracting ? 360 : 300, now, 0.05);
    this.laserOsc2.frequency.setTargetAtTime(extracting ? 720 : 600, now, 0.05);
    this.crackleGain.gain.setTargetAtTime(mining && extracting ? 0.18 : 0, now, 0.04);

    if (this.droneFilter && this.droneLfo && this.droneGain) {
      const threat = sessionMode.isFlightActive() && STATE.droneThreatActive ? 1.0 : 0.0;
      this.droneFilter.frequency.setTargetAtTime(185 + threat * 225, now, 0.25);
      this.droneLfo.frequency.setTargetAtTime(0.18 + threat * 1.65, now, 0.25);
      this.droneGain.gain.setTargetAtTime((0.045 + threat * 0.032) * menuDuck, now, 0.2);
    }

    if (this.magGain && this.magOsc1 && this.magOsc2 && this.magFilter && this.magLfo) {
      const shear = Math.max(0, Math.min(1, magnetarShear));
      const targetMagGain = (shear > 0.005 ? 0.03 + shear * 0.13 : 0) * menuDuck;
      this.magGain.gain.setTargetAtTime(targetMagGain, now, 0.12);
      this.magOsc1.frequency.setTargetAtTime(52 + shear * 24, now, 0.12);
      this.magOsc2.frequency.setTargetAtTime(104 + shear * 48, now, 0.12);
      this.magFilter.frequency.setTargetAtTime(110 + shear * 210, now, 0.12);
      this.magLfo.frequency.setTargetAtTime(3.5 + shear * 7.5, now, 0.12);
    }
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

  // 4. Crystalline ascending chime when ore enters cargo (pitch-escalating combo harmonic)
  playCrystalPickup(mineralType = 0, comboStep = 0) {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const bases = [523.25, 587.33, 659.25];
    const pitchEscalation = Math.pow(1.059463, Math.max(0, Math.min(8, comboStep)));
    const b = (bases[mineralType] || 523.25) * pitchEscalation;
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

  // Derelict Black-Box Signal Flare decryption harmonic
  playBeaconDecrypt() {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    [440, 554.37, 659.25, 880, 1108.73].forEach((freq, idx) => {
      const t = now + idx * 0.06;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.36);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.38);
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

  playHoverTick() {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1120, now);
    osc.frequency.exponentialRampToValueAtTime(1380, now + 0.024);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.024, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + 0.028);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.032);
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

  // 5c. Crisp drydock purchase confirmation chime & heavy mechanical Star-Forge segment lock resonance
  playPurchaseChime() {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    [880, 1174.66, 1567.98].forEach((freq, idx) => {
      const t = now + idx * 0.045;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(idx === 2 ? 0.13 : 0.09, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  playSegmentLockResonance() {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Deep hydraulic clamp lock thud
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(98, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.42);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.26, now + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.5);
    sub.connect(subGain);
    subGain.connect(this.sfxBus);
    sub.start(now);
    sub.stop(now + 0.54);

    // Metallic structural lock resonance harmonic
    const chime = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const cGain = this.ctx.createGain();
    chime.type = 'sawtooth';
    chime.frequency.setValueAtTime(196, now + 0.06);
    chime.frequency.exponentialRampToValueAtTime(293.66, now + 0.35);
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(640, now);
    bp.Q.value = 3.4;
    cGain.gain.setValueAtTime(0.001, now + 0.06);
    cGain.gain.linearRampToValueAtTime(0.14, now + 0.1);
    cGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.72);
    chime.connect(bp);
    bp.connect(cGain);
    cGain.connect(this.sfxBus);
    chime.start(now + 0.06);
    chime.stop(now + 0.75);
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

  // Velocity-scaled & stereo-panned metallic hull thud (110Hz -> 38Hz) + filtered noise crunch
  playHullImpact(vRel = 14, pan = 0) {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const clampedPan = Math.max(-0.95, Math.min(0.95, pan || 0));
    const speedNorm = Math.max(0.16, Math.min(1.0, (Math.max(8, vRel) - 8) / 26 + 0.16));

    const panner = this.ctx.createStereoPanner();
    panner.pan.value = clampedPan;
    panner.connect(this.sfxBus);

    // 1. Metallic hull thud (110Hz -> 38Hz exponential drop + metallic overtone)
    const thudOsc = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thudOsc.type = 'triangle';
    thudOsc.frequency.setValueAtTime(110, now);
    thudOsc.frequency.exponentialRampToValueAtTime(38, now + 0.26);
    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.linearRampToValueAtTime(0.14 + speedNorm * 0.28, now + 0.008);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    thudOsc.connect(thudGain);
    thudGain.connect(panner);
    thudOsc.start(now);
    thudOsc.stop(now + 0.30);

    const clangOsc = this.ctx.createOscillator();
    const clangGain = this.ctx.createGain();
    clangOsc.type = 'sine';
    clangOsc.frequency.setValueAtTime(248, now);
    clangOsc.frequency.exponentialRampToValueAtTime(132, now + 0.15);
    clangGain.gain.setValueAtTime(0.001, now);
    clangGain.gain.linearRampToValueAtTime(0.05 + speedNorm * 0.09, now + 0.006);
    clangGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.17);
    clangOsc.connect(clangGain);
    clangGain.connect(panner);
    clangOsc.start(now);
    clangOsc.stop(now + 0.19);

    // 2. Short filtered noise crunch
    if (this.noiseBurstBuf) {
      const crunchSrc = this.ctx.createBufferSource();
      crunchSrc.buffer = this.noiseBurstBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(980, now);
      bp.frequency.exponentialRampToValueAtTime(320, now + 0.14);
      bp.Q.value = 1.6;

      const crunchGain = this.ctx.createGain();
      crunchGain.gain.setValueAtTime(0.001, now);
      crunchGain.gain.linearRampToValueAtTime(0.08 + speedNorm * 0.22, now + 0.005);
      crunchGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.15);

      crunchSrc.connect(bp);
      bp.connect(crunchGain);
      crunchGain.connect(panner);
      crunchSrc.start(now);
      crunchSrc.stop(now + 0.17);
    }

    const tid = setTimeout(() => {
      this.cleanupTimers.delete(tid);
      try { panner.disconnect(); } catch {}
    }, 450);
    this.cleanupTimers.add(tid);
  }

  playThud(intensity = 0.5, pan = 0) {
    const approxVRel = 8 + Math.max(0.1, intensity) * 24;
    this.playHullImpact(approxVRel, pan);
  }

  // Rhythmic dual-tone amber warning pulse (680Hz / 880Hz square-sine blend through bandpass)
  playThermalWarningPulse() {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const tones = [680, 880];
    tones.forEach((freq, idx) => {
      const t = now + idx * 0.11;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(freq, t);
      bp.Q.value = 2.4;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.09);

      const sq = this.ctx.createOscillator();
      const sqGain = this.ctx.createGain();
      sq.type = 'square';
      sq.frequency.setValueAtTime(freq, t);
      sqGain.gain.value = 0.38;

      const sn = this.ctx.createOscillator();
      const snGain = this.ctx.createGain();
      sn.type = 'sine';
      sn.frequency.setValueAtTime(freq, t);
      snGain.gain.value = 0.62;

      sq.connect(sqGain);
      sn.connect(snGain);
      sqGain.connect(bp);
      snGain.connect(bp);
      bp.connect(gain);
      gain.connect(this.sfxBus);

      sq.start(t);
      sn.start(t);
      sq.stop(t + 0.105);
      sn.stop(t + 0.105);
    });
  }

  // Pressurized steam/coolant release hiss (pink noise routed through sweeping high-pass filter)
  playEmergencyVentHiss(duration = 1.65) {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.pinkNoiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuf;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(420, now);
      hp.frequency.exponentialRampToValueAtTime(3600, now + duration);
      hp.Q.value = 1.2;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.28, now + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      src.connect(hp);
      hp.connect(gain);
      gain.connect(this.sfxBus);
      src.start(now);
      src.stop(now + Math.min(duration + 0.05, 1.78));
    }

    // Pneumatic valve drop layer
    const valve = this.ctx.createOscillator();
    const vGain = this.ctx.createGain();
    valve.type = 'sawtooth';
    valve.frequency.setValueAtTime(195, now);
    valve.frequency.exponentialRampToValueAtTime(52, now + 0.35);
    vGain.gain.setValueAtTime(0.001, now);
    vGain.gain.linearRampToValueAtTime(0.11, now + 0.015);
    vGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.38);
    valve.connect(vGain);
    vGain.connect(this.sfxBus);
    valve.start(now);
    valve.stop(now + 0.40);
  }

  playThermalWarning(isLockout = false) {
    if (isLockout) this.playEmergencyVentHiss(1.65);
    else this.playThermalWarningPulse();
  }

  // Mechanical relay click + ascending/descending two-note confirmation chirp for Flight Assist [Z]
  playFlightAssistToggle(enabled = true) {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Mechanical relay click transient
    if (this.noiseBurstBuf) {
      const clickSrc = this.ctx.createBufferSource();
      clickSrc.buffer = this.noiseBurstBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2400;
      const cGain = this.ctx.createGain();
      cGain.gain.setValueAtTime(0.18, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
      clickSrc.connect(hp);
      hp.connect(cGain);
      cGain.connect(this.sfxBus);
      clickSrc.start(now);
      clickSrc.stop(now + 0.022);
    }

    const notes = enabled ? [520, 780] : [780, 460];
    notes.forEach((freq, idx) => {
      const t = now + 0.025 + idx * 0.065;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.085);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.095);
    });
  }

  playArcShock() {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    this.playStaticPulse(0.28);
    this.playThud(0.55);
  }

  // Twin-pulse plasma cannon discharge (swept triangle + high-pass snap)
  playPulseCannon() {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.018;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(920 + i * 65, t);
      osc.frequency.exponentialRampToValueAtTime(195, t + 0.11);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.125);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.14);
    }

    if (this.noiseBurstBuf) {
      const snapSrc = this.ctx.createBufferSource();
      snapSrc.buffer = this.noiseBurstBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2200, now);
      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(0.14, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      snapSrc.connect(hp);
      hp.connect(sGain);
      sGain.connect(this.sfxBus);
      snapSrc.start(now);
      snapSrc.stop(now + 0.04);
    }
  }

  // Shield absorption harmonic shimmer
  playShieldImpact(intensity = 0.7) {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(680, now);
    bp.frequency.exponentialRampToValueAtTime(1480, now + 0.22);
    bp.Q.value = 3.2;

    const bus = this.ctx.createGain();
    bus.gain.setValueAtTime(0.001, now);
    bus.gain.linearRampToValueAtTime(0.14 * Math.max(0.4, Math.min(1.2, intensity)), now + 0.014);
    bus.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
    bp.connect(bus);
    bus.connect(this.sfxBus);

    [520, 780, 1170].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx === 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.24);
      osc.connect(bp);
      osc.start(now);
      osc.stop(now + 0.29);
    });
  }

  // Distant Magnetar defense drone explosion rumble
  playDroneExplosion(dist = 60, pan = 0) {
    if (!this.initialized || !STATE.audioEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const atten = Math.max(0.28, Math.min(1.0, 1.15 - dist / 240));
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = Math.max(-0.95, Math.min(0.95, pan || 0));
    panner.connect(this.sfxBus);

    const sub = this.ctx.createOscillator();
    const sGain = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(145, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.55);
    sGain.gain.setValueAtTime(0.001, now);
    sGain.gain.linearRampToValueAtTime(0.26 * atten, now + 0.015);
    sGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.62);
    sub.connect(sGain);
    sGain.connect(panner);
    sub.start(now);
    sub.stop(now + 0.65);

    if (this.pinkNoiseBuf) {
      const rumbleSrc = this.ctx.createBufferSource();
      rumbleSrc.buffer = this.pinkNoiseBuf;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(380, now);
      lp.frequency.exponentialRampToValueAtTime(58, now + 0.68);
      lp.Q.value = 1.4;

      const rGain = this.ctx.createGain();
      rGain.gain.setValueAtTime(0.001, now);
      rGain.gain.linearRampToValueAtTime(0.24 * atten, now + 0.025);
      rGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.72);
      rumbleSrc.connect(lp);
      lp.connect(rGain);
      rGain.connect(panner);
      rumbleSrc.start(now);
      rumbleSrc.stop(now + 0.75);
    }

    const tid = setTimeout(() => {
      this.cleanupTimers.delete(tid);
      try { panner.disconnect(); } catch {}
    }, 850);
    this.cleanupTimers.add(tid);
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
      this.magOsc1?.stop();
      this.magOsc2?.stop();
      this.magLfo?.stop();
      this.droneOsc1?.stop();
      this.droneOsc2?.stop();
      this.droneOsc3?.stop();
      this.droneLfo?.stop();
      this.ctx.close();
    } catch {}
    this.ctx = null;
    this.initialized = false;
  }
}

export const audioEngine = new ProceduralAudioEngine();
