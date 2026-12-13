import {
  CONFIG,
  PHYSICS_DEFAULTS,
  SHIP_CLASSES,
  STATE,
  recomputeProgression,
  resetPhysicsTuning,
  emitStateChange
} from '../state/gameState.js';

const UPDATE_INTERVAL = 1 / 15; // 15Hz DOM update throttle

export function createTelemetryOverlay({ world, flight, audio }) {
  const { renderer } = world;
  let visible = false;
  let tuningMode = false;
  let accum = 0;
  let copyResetTimer = 0;

  const styleEl = document.createElement('style');
  styleEl.textContent = `
    #f3-telemetry {
      position: fixed;
      top: max(12px, env(safe-area-inset-top));
      left: 50%;
      transform: translateX(-50%);
      width: min(408px, 94vw);
      max-height: 82vh;
      overflow-y: auto;
      z-index: 36;
      background: linear-gradient(165deg, rgba(20, 33, 61, 0.88), rgba(0, 0, 0, 0.93));
      border: 1px solid rgba(252, 163, 17, 0.55);
      border-top: 3px solid #FCA311;
      border-radius: 4px;
      padding: 10px 12px;
      color: #E5E5E5;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
      font-size: 10px;
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.85);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      pointer-events: none;
    }
    #f3-telemetry.hidden { display: none; }
    #f3-telemetry.tuning-active {
      pointer-events: auto;
      border-color: #FCA311;
      box-shadow: 0 0 28px rgba(252, 163, 17, 0.25), 0 18px 48px rgba(0, 0, 0, 0.9);
    }
    .f3-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      padding-bottom: 6px;
      margin-bottom: 7px;
      border-bottom: 1px solid rgba(229, 229, 229, 0.18);
    }
    .f3-title {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.14em;
      color: #FCA311;
    }
    .f3-sub-hint {
      font-size: 9px;
      color: #E5E5E5;
      opacity: 0.72;
    }
    .f3-btn {
      pointer-events: auto;
      cursor: pointer;
      background: #000000;
      border: 1px solid rgba(252, 163, 17, 0.55);
      color: #E5E5E5;
      font-family: inherit;
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.08em;
      padding: 4px 8px;
      border-radius: 3px;
      text-transform: uppercase;
    }
    .f3-btn:hover { border-color: #FCA311; color: #FFFFFF; }
    .f3-btn.active { background: #FCA311; color: #000000; border-color: #FCA311; }
    .f3-section {
      background: rgba(0, 0, 0, 0.52);
      border: 1px solid rgba(20, 33, 61, 0.95);
      border-left: 2px solid #FCA311;
      border-radius: 3px;
      padding: 6px 8px;
      margin-bottom: 7px;
    }
    .f3-sec-hdr {
      font-size: 9px;
      font-weight: 800;
      letter-spacing: 0.12em;
      color: #FCA311;
      margin-bottom: 4px;
    }
    .f3-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 3px 10px;
    }
    .f3-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
      line-height: 1.35;
    }
    .f3-lbl { color: #E5E5E5; opacity: 0.74; font-size: 9px; }
    .f3-val { color: #FFFFFF; font-weight: 700; font-size: 10px; }
    .f3-slider-row {
      display: grid;
      grid-template-columns: 142px 1fr 52px;
      align-items: center;
      gap: 8px;
      margin: 4px 0;
    }
    .f3-slider-row input[type="range"] {
      width: 100%;
      accent-color: #FCA311;
      cursor: pointer;
    }
    .f3-slider-row input[type="range"]:disabled {
      opacity: 0.48;
      cursor: not-allowed;
    }
    .f3-actions {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      margin-top: 6px;
    }
    .f3-actions .f3-btn { flex: 1; text-align: center; padding: 5px 8px; }
    @media (max-width: 440px) {
      #f3-telemetry { width: 96vw; padding: 8px 9px; }
      .f3-grid { grid-template-columns: 1fr; }
      .f3-slider-row { grid-template-columns: 112px 1fr 46px; gap: 6px; }
    }
  `;
  document.head.appendChild(styleEl);

  const root = document.createElement('div');
  root.id = 'f3-telemetry';
  root.className = 'hidden';
  root.innerHTML = `
    <div class="f3-head">
      <div>
        <div class="f3-title">F3 // PHYSICS &amp; MATH TELEMETRY</div>
        <div class="f3-sub-hint" id="f3-lock-hint">[F3] HIDE &bull; [SHIFT+F3] INTERACTIVE TUNING</div>
      </div>
      <button type="button" class="f3-btn" id="f3-btn-tune">TUNING: OFF</button>
    </div>

    <div class="f3-section">
      <div class="f3-sec-hdr">ENGINE &amp; PERFORMANCE (15HZ)</div>
      <div class="f3-grid">
        <div class="f3-row"><span class="f3-lbl">FPS / FRAME</span><span class="f3-val" id="f3-fps">60 / 16.6ms</span></div>
        <div class="f3-row"><span class="f3-lbl">DRAW CALLS</span><span class="f3-val" id="f3-calls">0</span></div>
        <div class="f3-row"><span class="f3-lbl">QUALITY</span><span class="f3-val" id="f3-qual">HIGH (AUTO)</span></div>
        <div class="f3-row"><span class="f3-lbl">DPR</span><span class="f3-val" id="f3-dpr">1.00x</span></div>
      </div>
    </div>

    <div class="f3-section">
      <div class="f3-sec-hdr">NEWTONIAN FLIGHT DYNAMICS</div>
      <div class="f3-grid">
        <div class="f3-row"><span class="f3-lbl">MASS (M_TOTAL)</span><span class="f3-val" id="f3-mass">10.00 t</span></div>
        <div class="f3-row"><span class="f3-lbl">TWR</span><span class="f3-val" id="f3-twr">0.00</span></div>
        <div class="f3-row"><span class="f3-lbl">SCALAR SPD</span><span class="f3-val" id="f3-spd">0.00 u/s</span></div>
        <div class="f3-row"><span class="f3-lbl">ACCEL |a|</span><span class="f3-val" id="f3-accel">0.00 u/s²</span></div>
        <div class="f3-row" style="grid-column:span 2;"><span class="f3-lbl">VEL (vx, vy, vz)</span><span class="f3-val" id="f3-vel">0.0, 0.0, 0.0</span></div>
        <div class="f3-row" style="grid-column:span 2;"><span class="f3-lbl">FLIGHT ASSIST [Z]</span><span class="f3-val" id="f3-fa" style="color:#FCA311;">FA-ON</span></div>
      </div>
    </div>

    <div class="f3-section">
      <div class="f3-sec-hdr">SYSTEMS &amp; SECTOR HAZARDS</div>
      <div class="f3-grid">
        <div class="f3-row"><span class="f3-lbl">CAPACITOR</span><span class="f3-val" id="f3-cap">100.0 (+14.0/s)</span></div>
        <div class="f3-row"><span class="f3-lbl">THERMAL HEAT</span><span class="f3-val" id="f3-heat">0.0%</span></div>
        <div class="f3-row"><span class="f3-lbl">REGION</span><span class="f3-val" id="f3-region">OPEN_SPACE</span></div>
        <div class="f3-row"><span class="f3-lbl">MAGNETAR F_MAG</span><span class="f3-val" id="f3-fmag">0.00 N</span></div>
      </div>
    </div>

    <div class="f3-section">
      <div class="f3-sec-hdr">LIVE PHYSICS TUNING CONSTANTS</div>
      <div class="f3-slider-row">
        <span class="f3-lbl">INERTIAL DAMPING</span>
        <input type="range" id="f3-sld-damp" min="0.10" max="3.00" step="0.05" value="1.00" disabled />
        <span class="f3-val" id="f3-val-damp" style="text-align:right;">1.00x</span>
      </div>
      <div class="f3-slider-row">
        <span class="f3-lbl">BASE THRUST MULT</span>
        <input type="range" id="f3-sld-thrust" min="0.25" max="3.00" step="0.05" value="1.00" disabled />
        <span class="f3-val" id="f3-val-thrust" style="text-align:right;">1.00x</span>
      </div>
      <div class="f3-slider-row">
        <span class="f3-lbl">CAP RECHARGE R_CAP</span>
        <input type="range" id="f3-sld-rcap" min="2.0" max="40.0" step="0.5" value="14.0" disabled />
        <span class="f3-val" id="f3-val-rcap" style="text-align:right;">14.0/s</span>
      </div>
      <div class="f3-slider-row">
        <span class="f3-lbl">THERMAL COOL RATE</span>
        <input type="range" id="f3-sld-cool" min="4.0" max="45.0" step="0.5" value="18.5" disabled />
        <span class="f3-val" id="f3-val-cool" style="text-align:right;">18.5/s</span>
      </div>
      <div class="f3-slider-row">
        <span class="f3-lbl">MAGNETAR k_mag</span>
        <input type="range" id="f3-sld-magk" min="2000" max="80000" step="500" value="24000" disabled />
        <span class="f3-val" id="f3-val-magk" style="text-align:right;">24000</span>
      </div>
      <div class="f3-actions">
        <button type="button" class="f3-btn" id="f3-btn-reset">RESET DEFAULTS</button>
        <button type="button" class="f3-btn" id="f3-btn-copy">COPY TUNED CONSTANTS</button>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  const els = {
    btnTune: root.querySelector('#f3-btn-tune'),
    lockHint: root.querySelector('#f3-lock-hint'),
    fps: root.querySelector('#f3-fps'),
    calls: root.querySelector('#f3-calls'),
    qual: root.querySelector('#f3-qual'),
    dpr: root.querySelector('#f3-dpr'),
    mass: root.querySelector('#f3-mass'),
    twr: root.querySelector('#f3-twr'),
    spd: root.querySelector('#f3-spd'),
    accel: root.querySelector('#f3-accel'),
    vel: root.querySelector('#f3-vel'),
    fa: root.querySelector('#f3-fa'),
    cap: root.querySelector('#f3-cap'),
    heat: root.querySelector('#f3-heat'),
    region: root.querySelector('#f3-region'),
    fmag: root.querySelector('#f3-fmag'),
    sldDamp: root.querySelector('#f3-sld-damp'),
    valDamp: root.querySelector('#f3-val-damp'),
    sldThrust: root.querySelector('#f3-sld-thrust'),
    valThrust: root.querySelector('#f3-val-thrust'),
    sldRcap: root.querySelector('#f3-sld-rcap'),
    valRcap: root.querySelector('#f3-val-rcap'),
    sldCool: root.querySelector('#f3-sld-cool'),
    valCool: root.querySelector('#f3-val-cool'),
    sldMagK: root.querySelector('#f3-sld-magk'),
    valMagK: root.querySelector('#f3-val-magk'),
    btnReset: root.querySelector('#f3-btn-reset'),
    btnCopy: root.querySelector('#f3-btn-copy')
  };

  const sliderEls = [els.sldDamp, els.sldThrust, els.sldRcap, els.sldCool, els.sldMagK];

  function syncSlidersFromState() {
    const t = STATE.tuning;
    els.sldDamp.value = t.dampingMult.toFixed(2);
    els.valDamp.textContent = `${t.dampingMult.toFixed(2)}x`;
    els.sldThrust.value = t.thrustMult.toFixed(2);
    els.valThrust.textContent = `${t.thrustMult.toFixed(2)}x`;
    els.sldRcap.value = t.energyRegenBase.toFixed(1);
    els.valRcap.textContent = `${t.energyRegenBase.toFixed(1)}/s`;
    els.sldCool.value = t.thermalCoolRate.toFixed(1);
    els.valCool.textContent = `${t.thermalCoolRate.toFixed(1)}/s`;
    els.sldMagK.value = String(Math.round(t.magnetarK));
    els.valMagK.textContent = String(Math.round(t.magnetarK));
  }

  function setTuningMode(next) {
    tuningMode = Boolean(next);
    STATE.telemetryTuning = tuningMode;
    root.classList.toggle('tuning-active', tuningMode);
    els.btnTune.textContent = tuningMode ? 'TUNING: ON (UNLOCKED)' : 'TUNING: OFF';
    els.btnTune.classList.toggle('active', tuningMode);
    els.lockHint.textContent = tuningMode
      ? 'CURSOR UNLOCKED — ADJUST SLIDERS OR CLICK TUNING TO LOCK'
      : '[F3] HIDE • [SHIFT+F3] INTERACTIVE TUNING';
    for (let i = 0; i < sliderEls.length; i++) {
      sliderEls[i].disabled = !tuningMode;
    }

    if (tuningMode) {
      flight.exitSafePointerLock();
    } else if (STATE.playing && !STATE.paused && !STATE.drydockOpen) {
      flight.requestSafePointerLock();
    }
  }

  function toggle(shiftKey = false) {
    if (shiftKey) {
      if (!visible) {
        visible = true;
        root.classList.remove('hidden');
        syncSlidersFromState();
        renderReadouts();
        setTuningMode(true);
      } else {
        setTuningMode(!tuningMode);
      }
      audio?.playSelectionTick(tuningMode);
      return;
    }

    visible = !visible;
    root.classList.toggle('hidden', !visible);
    if (visible) {
      syncSlidersFromState();
      renderReadouts();
    } else if (tuningMode) {
      setTuningMode(false);
    }
    audio?.playSelectionTick(visible);
  }

  function renderReadouts() {
    const cls = SHIP_CLASSES[STATE.shipClass] || SHIP_CLASSES.vanguard;
    const calls = renderer?.info?.render?.calls ?? 0;
    const modeTag = STATE.autoQuality ? 'AUTO' : 'MAN';
    els.fps.textContent = `${STATE.fps} / ${STATE.avgFrameMs.toFixed(1)}ms`;
    els.calls.textContent = String(calls);
    els.qual.textContent = `${(CONFIG.qualityPresets[STATE.quality]?.label || STATE.quality).toUpperCase()} (${modeTag})`;
    els.dpr.textContent = `${STATE.appliedDpr.toFixed(2)}x`;

    const spd = STATE.velocity.length();
    els.mass.textContent = `${STATE.currentMass.toFixed(2)} t`;
    els.twr.textContent = STATE.telemetry.twr.toFixed(2);
    els.spd.textContent = `${spd.toFixed(2)} u/s`;
    els.accel.textContent = `${STATE.telemetry.accelMag.toFixed(2)} u/s²`;
    els.vel.textContent = `${STATE.velocity.x.toFixed(1)}, ${STATE.velocity.y.toFixed(1)}, ${STATE.velocity.z.toFixed(1)}`;
    els.fa.textContent = STATE.flightAssist ? 'FA-ON' : 'FA-OFF';
    els.fa.style.color = STATE.flightAssist ? '#FCA311' : '#FFFFFF';

    const netCap = STATE.telemetry.capNetRate;
    const netSign = netCap >= 0 ? '+' : '';
    els.cap.textContent = `${STATE.energy.toFixed(1)} (${netSign}${netCap.toFixed(1)}/s)`;
    els.heat.textContent = STATE.thermalLockout
      ? `${STATE.heat.toFixed(1)}% [VENT]`
      : `${STATE.heat.toFixed(1)}%`;
    els.heat.style.color = (STATE.thermalLockout || STATE.heat > 85) ? '#FCA311' : '#FFFFFF';
    els.region.textContent = STATE.currentRegion;
    els.fmag.textContent = `${STATE.telemetry.magnetarForce.toFixed(2)} N`;
  }

  function update(dt) {
    if (!visible) return;
    accum += dt;
    if (accum < UPDATE_INTERVAL) return;
    accum %= UPDATE_INTERVAL;
    renderReadouts();
  }

  const onTuneClick = (e) => {
    e.stopPropagation();
    audio?.unlock();
    if (!visible) return;
    setTuningMode(!tuningMode);
    audio?.playSelectionTick(tuningMode);
  };

  const onDampInput = () => {
    STATE.tuning.dampingMult = Number(els.sldDamp.value);
    els.valDamp.textContent = `${STATE.tuning.dampingMult.toFixed(2)}x`;
  };
  const onThrustInput = () => {
    STATE.tuning.thrustMult = Number(els.sldThrust.value);
    els.valThrust.textContent = `${STATE.tuning.thrustMult.toFixed(2)}x`;
  };
  const onRcapInput = () => {
    STATE.tuning.energyRegenBase = Number(els.sldRcap.value);
    els.valRcap.textContent = `${STATE.tuning.energyRegenBase.toFixed(1)}/s`;
    recomputeProgression(false);
  };
  const onCoolInput = () => {
    STATE.tuning.thermalCoolRate = Number(els.sldCool.value);
    els.valCool.textContent = `${STATE.tuning.thermalCoolRate.toFixed(1)}/s`;
  };
  const onMagKInput = () => {
    STATE.tuning.magnetarK = Number(els.sldMagK.value);
    els.valMagK.textContent = String(Math.round(STATE.tuning.magnetarK));
  };

  const onResetClick = () => {
    audio?.unlock();
    resetPhysicsTuning();
    syncSlidersFromState();
    audio?.playSelectionTick(false);
    emitStateChange('toast', { message: 'PHYSICS CONSTANTS RESET TO DEFAULTS' });
  };

  const onCopyClick = async () => {
    audio?.unlock();
    const cls = SHIP_CLASSES[STATE.shipClass] || SHIP_CLASSES.vanguard;
    const payload = {
      shipClass: STATE.shipClass,
      totalMassTons: Number(STATE.currentMass.toFixed(2)),
      dampingMult: STATE.tuning.dampingMult,
      effectiveLinearDrag: Number((cls.drag * STATE.tuning.dampingMult).toFixed(3)),
      baseThrustMult: STATE.tuning.thrustMult,
      capacitorRechargeRateRcap: STATE.tuning.energyRegenBase,
      thermalCoolingRate: STATE.tuning.thermalCoolRate,
      magnetarShearK: STATE.tuning.magnetarK,
      defaults: PHYSICS_DEFAULTS
    };
    const jsonText = JSON.stringify(payload, null, 2);
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(jsonText);
        copied = true;
      }
    } catch {}
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = jsonText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        ta.remove();
      } catch {}
    }
    audio?.playSelectionTick(true);
    els.btnCopy.textContent = copied ? 'COPIED JSON!' : 'EXPORT READY';
    clearTimeout(copyResetTimer);
    copyResetTimer = setTimeout(() => {
      els.btnCopy.textContent = 'COPY TUNED CONSTANTS';
    }, 1500);
    emitStateChange('toast', { message: copied ? 'TUNED PHYSICS JSON COPIED TO CLIPBOARD' : 'CLIPBOARD UNAVAILABLE' });
  };

  els.btnTune.addEventListener('click', onTuneClick);
  els.sldDamp.addEventListener('input', onDampInput);
  els.sldThrust.addEventListener('input', onThrustInput);
  els.sldRcap.addEventListener('input', onRcapInput);
  els.sldCool.addEventListener('input', onCoolInput);
  els.sldMagK.addEventListener('input', onMagKInput);
  els.btnReset.addEventListener('click', onResetClick);
  els.btnCopy.addEventListener('click', onCopyClick);

  function dispose() {
    clearTimeout(copyResetTimer);
    els.btnTune.removeEventListener('click', onTuneClick);
    els.sldDamp.removeEventListener('input', onDampInput);
    els.sldThrust.removeEventListener('input', onThrustInput);
    els.sldRcap.removeEventListener('input', onRcapInput);
    els.sldCool.removeEventListener('input', onCoolInput);
    els.sldMagK.removeEventListener('input', onMagKInput);
    els.btnReset.removeEventListener('click', onResetClick);
    els.btnCopy.removeEventListener('click', onCopyClick);
    STATE.telemetryTuning = false;
    root.remove();
    styleEl.remove();
  }

  return {
    toggle,
    setTuningMode,
    isVisible: () => visible,
    isTuningMode: () => tuningMode,
    update,
    dispose
  };
}
