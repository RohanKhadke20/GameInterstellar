import * as THREE from 'three';
import {
  CONFIG,
  SHIP_CLASSES,
  MINERAL_TYPES,
  TRAIL_COLORS,
  DRYDOCK_UPGRADES,
  ONBOARDING_TIPS,
  STATE,
  SCRATCH,
  sanitizeCallsign,
  computeMiningDistanceAttenuation,
  getUpgradeCost,
  getCargoTotal,
  getConstructedSegments,
  getStarForgeProgressPct,
  getRefineryBonusMultiplier,
  advanceStationMarket,
  getPilotProfiles,
  persistProfiles,
  recomputeProgression,
  loadPilotProfile,
  createNewPilotProfile,
  resetPilotProfile,
  sellMineral,
  sellAncientShards,
  sellAllMinerals,
  purchaseUpgrade,
  purchaseRepairKit,
  useRepairKit,
  setThrusterTrail,
  contributeMineral,
  contributeAllMinerals,
  advanceOnboardingStep,
  getOnboardingStepProgress,
  replayOnboarding,
  skipOnboarding,
  getContractStreakMultiplier,
  recordSafeDockingSortie,
  claimContract,
  rotateContracts,
  advanceContract,
  subscribeState
} from '../state/gameState.js';
import { sessionMode } from '../state/sessionMode.js';

export function createUIManager({ world, audio, flight, onToggleTelemetry }) {
  const { camera, shipGroup } = world;
  const DRYDOCK_TABS = ['refinery', 'upgrades', 'cosmetics', 'megastructure', 'contracts'];

  const dom = {
    hud: document.getElementById('hud'),
    overlayBlackout: document.getElementById('overlay-blackout'),
    blackoutPhaseTag: document.getElementById('blackout-phase-tag'),
    blackoutIntegrityVal: document.getElementById('blackout-integrity-val'),
    blackoutIntegrityFill: document.getElementById('blackout-integrity-fill'),
    blackoutLine0: document.getElementById('blackout-line-0'),
    blackoutLine1: document.getElementById('blackout-line-1'),
    blackoutLine2: document.getElementById('blackout-line-2'),
    btnSkipIntro: document.getElementById('btn-skip-intro'),
    overlayMenu: document.getElementById('overlay-menu'),
    overlayDrydock: document.getElementById('overlay-drydock'),
    overlayManual: document.getElementById('overlay-manual'),
    overlayPause: document.getElementById('overlay-pause'),
    overlayControls: document.getElementById('overlay-controls'),
    inputCallsign: document.getElementById('input-callsign'),
    btnNewPilot: document.getElementById('btn-new-pilot'),
    btnContinue: document.getElementById('btn-continue'),
    btnResetSave: document.getElementById('btn-reset-save'),
    pilotStatusBadge: document.getElementById('pilot-status-badge'),
    savedPilotsList: document.getElementById('saved-pilots-list'),
    btnLaunch: document.getElementById('btn-launch'),
    dockRail: document.getElementById('dock-rail'),
    dockStageRigLbl: document.getElementById('dock-stage-rig-lbl'),
    launchCapWrap: document.getElementById('launch-capacitor-wrap'),
    launchCapFill: document.getElementById('launch-cap-fill'),
    launchCapPct: document.getElementById('launch-cap-pct'),
    commsTipCard: document.getElementById('comms-tip-card'),
    toast: document.getElementById('toast'),
    boostVignette: document.getElementById('boost-vignette'),
    damageFlash: document.getElementById('damage-flash'),
    sonarContacts: document.getElementById('sonar-contacts'),
    radarCanvas: document.getElementById('radar-canvas'),
    radarRangeLbl: document.getElementById('radar-range-lbl')
  };

  // Pre-cached HUD node references & dirty-check state (zero per-frame DOM queries)
  const hudEls = {
    speed: document.getElementById('val-speed'),
    mass: document.getElementById('val-mass'),
    pos: document.getElementById('val-pos'),
    shieldVal: document.getElementById('val-shield'),
    shieldBar: document.getElementById('bar-shield'),
    hullVal: document.getElementById('val-hull'),
    hullBar: document.getElementById('bar-hull'),
    credits: document.getElementById('val-credits'),
    energyVal: document.getElementById('val-energy'),
    energyArc: document.getElementById('arc-cap-path'),
    heatVal: document.getElementById('val-heat'),
    heatArc: document.getElementById('arc-heat-path'),
    ventAlert: document.getElementById('arc-vent-alert'),
    ventState: document.getElementById('val-vent-state'),
    fa: document.getElementById('val-fa'),
    dockClr: document.getElementById('val-dock-clearance'),
    forgeBanner: document.getElementById('forge-status'),
    dockPrompt: document.getElementById('dock-prompt-pill'),
    boost: document.getElementById('val-boost'),
    fps: document.getElementById('hud-fps'),
    zone: document.getElementById('val-zone'),
    lockRing: document.getElementById('mining-lock-ring'),
    lockArc: document.getElementById('mining-lock-arc'),
    effTag: document.getElementById('mining-eff-tag'),
    targetName: document.getElementById('target-name'),
    targetDist: document.getElementById('target-dist'),
    targetSub: document.getElementById('target-sub'),
    prograde: document.getElementById('prograde-marker'),
    rollRing: document.getElementById('roll-ring'),
    threatInd: document.getElementById('threat-indicator'),
    droneBracket: document.getElementById('drone-target-bracket'),
    droneLockLbl: document.getElementById('drone-lock-label'),
    droneHpFill: document.getElementById('drone-hp-fill'),
    tipFill: document.getElementById('tip-progress-fill'),
    tipPctLbl: document.getElementById('tip-pct-lbl'),
    advisoryBanner: document.getElementById('orion-advisory-banner')
  };
  const prevHud = Object.create(null);

  function setTextDirty(key, el, text) {
    if (el && prevHud[key] !== text) {
      prevHud[key] = text;
      el.textContent = text;
    }
  }

  function setWidthDirty(key, el, pctStr) {
    if (el && prevHud[key] !== pctStr) {
      prevHud[key] = pctStr;
      el.style.width = pctStr;
    }
  }

  const radarCtx = dom.radarCanvas.getContext('2d');
  let toastTimer = 0;
  const trackedTimers = new Set();
  const trackedRafs = new Set();
  let launchSpooling = false;
  let displayedCredits = STATE.credits || 0;
  let advisoryTimer = 0;
  const ARC_FLANK_LEN = 158;
  const LOCK_RING_LEN = 176;

  function scheduleTimer(fn, delayMs) {
    const id = setTimeout(() => {
      trackedTimers.delete(id);
      fn();
    }, delayMs);
    trackedTimers.add(id);
    return id;
  }

  function scheduleRaf(fn) {
    const id = requestAnimationFrame((ts) => {
      trackedRafs.delete(id);
      fn(ts);
    });
    trackedRafs.add(id);
    return id;
  }

  function clearIntroTimers() {
    for (const id of trackedTimers) clearTimeout(id);
    trackedTimers.clear();
    for (const id of trackedRafs) cancelAnimationFrame(id);
    trackedRafs.clear();
  }

  function triggerDockDeployment() {
    dom.overlayMenu.classList.remove('hidden', 'dock-deployed', 'dock-sweeping', 'dock-exit');
    dom.launchCapWrap.classList.add('hidden');
    dom.launchCapWrap.classList.remove('active');
    dom.launchCapFill.style.transform = 'scaleX(0)';
    dom.launchCapPct.textContent = '0%';
    dom.btnLaunch.disabled = false;
    launchSpooling = false;
    dom.hud.classList.remove('hud-hidden');
    dom.hud.classList.add('hud-dockside');

    // Trigger laser sweep & staggered dock reveal reliably
    void dom.overlayMenu.offsetWidth;
    dom.overlayMenu.classList.add('dock-sweeping', 'dock-deployed');
    scheduleTimer(() => {
      dom.overlayMenu.classList.remove('dock-sweeping');
    }, 760);
  }

  function enterDocksideOrbit(withIrisFade = true) {
    clearIntroTimers();
    sessionMode.enterDocksideOrbit();
    triggerDockDeployment();
    audio.playDockSonarChime();
    if (withIrisFade) {
      dom.overlayBlackout.classList.add('iris-open');
      scheduleTimer(() => {
        dom.overlayBlackout.classList.add('hidden');
      }, 780);
    } else {
      dom.overlayBlackout.classList.add('hidden');
    }
  }

  function skipIntro() {
    if (!sessionMode.isBootSequence()) return;
    audio.unlock();
    audio.playStaticPulse(0.18);
    audio.playRebootWarning(true);
    dom.blackoutPhaseTag.textContent = 'ORION REBOOTED';
    dom.blackoutPhaseTag.style.color = '#FCA311';
    dom.blackoutIntegrityVal.textContent = '23% — CONTAINMENT HOLDING';
    dom.blackoutIntegrityFill.style.width = '23%';
    enterDocksideOrbit(true);
  }

  function startIntroSequence() {
    clearIntroTimers();
    sessionMode.resetBoot();
    dom.overlayMenu.classList.add('hidden');
    dom.overlayMenu.classList.remove('dock-deployed', 'dock-sweeping', 'dock-exit');
    dom.hud.classList.add('hud-hidden');
    dom.hud.classList.remove('hud-dockside');
    dom.overlayBlackout.classList.remove('hidden', 'iris-open', 'ramp-focus');
    dom.blackoutPhaseTag.textContent = 'EMERGENCY BLACKOUT';
    dom.blackoutPhaseTag.style.color = '#FF2A54';
    dom.blackoutIntegrityVal.textContent = 'CRITICAL';
    dom.blackoutIntegrityFill.style.width = '8%';

    [dom.blackoutLine0, dom.blackoutLine1, dom.blackoutLine2].forEach((el) => {
      el.textContent = '';
      el.classList.remove('visible');
    });

    scheduleTimer(() => {
      dom.blackoutLine0.textContent = '[ORION // DEGRADED]: "Warning... critical hull stress. Six-DOF attitude control... failing. Unknown external interference detected."';
      dom.blackoutLine0.classList.add('visible');
      dom.blackoutIntegrityVal.textContent = '11% — ANOMALY SURGE';
      dom.blackoutIntegrityFill.style.width = '11%';
      audio.playRebootWarning(false);
    }, 80);

    scheduleTimer(() => {
      sessionMode.enterOrionReboot();
      dom.overlayBlackout.classList.add('ramp-focus');
      dom.blackoutLine1.textContent = '[UNKNOWN VOICE]: "Can anyone hear me? Do not let it reach the-"';
      dom.blackoutLine1.classList.add('visible');
      dom.blackoutPhaseTag.textContent = 'SIGNAL INTRUSION';
      dom.blackoutIntegrityFill.style.width = '16%';
      audio.playStaticPulse(0.32);
    }, 820);

    scheduleTimer(() => {
      dom.blackoutLine2.textContent = '[ORION // REBOOTING]: "Pilot identity confirmed. Welcome back, Commander. Structural integrity at 23 percent. Emergency containment holding."';
      dom.blackoutLine2.classList.add('visible');
      dom.blackoutPhaseTag.textContent = 'ORION REBOOTED';
      dom.blackoutPhaseTag.style.color = '#FCA311';
      dom.blackoutIntegrityVal.textContent = '23% — CONTAINMENT HOLDING';
      dom.blackoutIntegrityFill.style.width = '23%';
      audio.playRebootWarning(true);
      dom.overlayBlackout.classList.add('iris-open');
    }, 1550);

    scheduleTimer(() => {
      enterDocksideOrbit(false);
    }, 2400);
  }

  function showToast(msg) {
    dom.toast.textContent = msg;
    dom.toast.style.opacity = '1';
    toastTimer = 2.6;
  }

  function syncAudioButtons() {
    document.getElementById('btn-hud-audio').textContent = STATE.audioEnabled ? 'SFX: ON' : 'SFX: OFF';
    const menuAudioBtn = document.getElementById('btn-menu-audio');
    if (menuAudioBtn) {
      menuAudioBtn.textContent = STATE.audioEnabled ? 'AMBIENT AUDIO: ON' : 'AMBIENT AUDIO: OFF';
      menuAudioBtn.classList.toggle('active', STATE.audioEnabled);
    }
    const rmBtn = document.getElementById('btn-pause-reduced-motion');
    if (rmBtn) {
      rmBtn.textContent = STATE.reducedMotion ? 'REDUCED MOTION: ON' : 'REDUCED MOTION: OFF';
      rmBtn.classList.toggle('active', STATE.reducedMotion);
    }
  }

  function toggleAudioMute() {
    audio.unlock();
    STATE.audioEnabled = !STATE.audioEnabled;
    audio.syncVolumes();
    syncAudioButtons();
    persistProfiles();
  }

  function syncQualityUI(label) {
    const p = CONFIG.qualityPresets[STATE.quality] || CONFIG.qualityPresets.high;
    const lbl = (label || p.label).slice(0, 3);
    document.getElementById('btn-hud-qual').textContent = `${STATE.autoQuality ? 'AU' : 'MN'}:${lbl}`;
    document.querySelectorAll('#quality-selector .seg-btn, #pause-quality-selector .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.q === STATE.quality);
    });
  }

  function syncShipClassUI() {
    const cls = SHIP_CLASSES[STATE.shipClass] || SHIP_CLASSES.vanguard;
    document.getElementById('hud-pilot-label').textContent = `${STATE.callsign} // ${cls.short}`;
    if (dom.dockStageRigLbl) {
      dom.dockStageRigLbl.textContent = `DRYDOCK BAY 07 // ${cls.name.toUpperCase()}`;
    }
    document.querySelectorAll('#ship-selector .ship-card').forEach((c) => {
      c.classList.toggle('selected', c.dataset.ship === STATE.shipClass);
    });
    const tc = TRAIL_COLORS[STATE.thrusterTrail] || TRAIL_COLORS.amber;
    dom.boostVignette.style.background = `radial-gradient(circle at center, transparent 54%, ${tc.vig} 88%, rgba(20, 33, 61, 0.55) 100%)`;
    document.querySelectorAll('#trail-color-selector .trail-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.trail === STATE.thrusterTrail);
    });
  }

  function updateHudCargoAndForge() {
    const built = getConstructedSegments();
    const pct = getStarForgeProgressPct();
    document.getElementById('val-forge-pct').textContent = `${pct}% (${built}/${CONFIG.world.starForgeSegments})`;
    document.getElementById('bar-forge').style.width = `${pct}%`;

    const tot = getCargoTotal();
    document.getElementById('val-cargo-cap').textContent = `${tot} / ${STATE.cargoCapacity}`;
    document.getElementById('bar-cargo').style.width = `${Math.min(100, (tot / STATE.cargoCapacity) * 100)}%`;
    document.getElementById('val-ore-ti').textContent = STATE.cargo[0];
    document.getElementById('val-ore-he').textContent = STATE.cargo[1];
    document.getElementById('val-ore-ae').textContent = STATE.cargo[2];
    const shardsHud = document.getElementById('val-shards');
    if (shardsHud) shardsHud.textContent = STATE.ancientShards || 0;
    document.getElementById('val-credits').textContent = `${Math.round(displayedCredits).toLocaleString()} CR`;
    document.getElementById('val-kits').textContent = STATE.repairKits;
    document.getElementById('val-lvl-thrust').textContent = `LV ${STATE.thrustLevel}`;
    document.getElementById('val-lvl-scan').textContent = `${STATE.scannerRange}m`;
  }

  function refreshPilotUI() {
    const cs = sanitizeCallsign(dom.inputCallsign.value || STATE.callsign);
    const profiles = getPilotProfiles();
    const existing = profiles[cs];
    dom.btnContinue.disabled = !existing;
    if (existing) {
      const maxPts = CONFIG.world.starForgeSegments * CONFIG.world.pointsPerSegment;
      const pct = Math.min(100, Math.round(((existing.forgePoints || 0) / maxPts) * 100));
      dom.pilotStatusBadge.textContent = `SAVED PROFILE: ${cs} (${pct}% FORGE • ${existing.credits || 0} CR)`;
      dom.pilotStatusBadge.style.color = '#FCA311';
    } else {
      dom.pilotStatusBadge.textContent = `NEW CALLSIGN READY: ${cs}`;
      dom.pilotStatusBadge.style.color = '#9aa7bd';
    }

    const keys = Object.keys(profiles);
    dom.savedPilotsList.innerHTML = keys.length
      ? '<span>SAVED:</span>' + keys.slice(0, 5).map((k) => `<button class="pilot-chip ${k === STATE.callsign ? 'active' : ''}" data-pilot="${k}">${k}</button>`).join('')
      : '';
    dom.savedPilotsList.querySelectorAll('.pilot-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        if (loadPilotProfile(chip.dataset.pilot)) {
          dom.inputCallsign.value = STATE.callsign;
        }
      });
    });
  }

  function showFieldAdvisory(tag, text) {
    const banner = document.getElementById('orion-advisory-banner');
    const tagEl = document.getElementById('advisory-tag');
    const textEl = document.getElementById('advisory-text');
    if (!banner || !tagEl || !textEl) return;
    tagEl.textContent = `ORION // ${tag}`;
    textEl.textContent = text;
    banner.classList.remove('hidden');
    advisoryTimer = 5.5;
    audio.playSelectionTick(true);
  }

  function renderOnboardingTip() {
    if (STATE.tourCompleted || !sessionMode.isFlightActive()) {
      dom.commsTipCard.classList.add('hidden');
      return;
    }
    const idx = Math.max(0, Math.min(ONBOARDING_TIPS.length - 1, STATE.tourStep));
    const tip = ONBOARDING_TIPS[idx];
    document.getElementById('tip-step').textContent = `${idx + 1}/${ONBOARDING_TIPS.length}`;
    document.getElementById('tip-title').textContent = tip.title;
    document.getElementById('tip-body').textContent = tip.body;
    const pct = Math.round(getOnboardingStepProgress() * 100);
    const fillEl = document.getElementById('tip-progress-fill');
    const pctEl = document.getElementById('tip-pct-lbl');
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (pctEl) pctEl.textContent = `PROGRESS ${pct}%`;
    dom.commsTipCard.classList.remove('hidden');
  }

  function refreshDrydockUI() {
    const built = getConstructedSegments();
    const maxPts = CONFIG.world.starForgeSegments * CONFIG.world.pointsPerSegment;
    const pct = getStarForgeProgressPct();
    document.getElementById('drydock-credits').textContent = `${STATE.credits} CR`;
    document.getElementById('drydock-forge').textContent = `${pct}%`;

    document.getElementById('shop-qty-ti').textContent = STATE.cargo[0];
    document.getElementById('shop-qty-he').textContent = STATE.cargo[1];
    document.getElementById('shop-qty-ae').textContent = STATE.cargo[2];
    const shardsCount = STATE.ancientShards || 0;
    const shardQtyEl = document.getElementById('shop-qty-shards');
    const shardPriceEl = document.getElementById('shop-price-shards');
    const shardBtnEl = document.getElementById('btn-sell-shards');
    const bonusMult = getRefineryBonusMultiplier();
    if (shardQtyEl) shardQtyEl.textContent = shardsCount;
    if (shardPriceEl) shardPriceEl.textContent = `${Math.round(CONFIG.world.ancientShardValue * bonusMult)} CR / shard • Drone Salvage`;
    if (shardBtnEl) shardBtnEl.disabled = shardsCount <= 0;
    const priceSpecs = [
      ['shop-price-ti', 0],
      ['shop-price-he', 1],
      ['shop-price-ae', 2]
    ];
    for (const [elId, idx] of priceSpecs) {
      const mRate = STATE.marketRates?.[idx] ?? 1;
      const unitCr = Math.round(MINERAL_TYPES[idx].creditValue * mRate * bonusMult);
      const deltaPct = Math.round((mRate - 1) * 100);
      const deltaStr = deltaPct === 0 ? '' : ` (${deltaPct > 0 ? '+' : ''}${deltaPct}% MKT)`;
      document.getElementById(elId).textContent = `${unitCr} CR / unit${deltaStr}`;
    }
    document.getElementById('mega-qty-ti').textContent = STATE.cargo[0];
    document.getElementById('mega-qty-he').textContent = STATE.cargo[1];
    document.getElementById('mega-qty-ae').textContent = STATE.cargo[2];
    document.getElementById('mega-seg-count').textContent = `${built} / ${CONFIG.world.starForgeSegments}`;
    document.getElementById('shop-kits').textContent = STATE.repairKits;
    document.getElementById('btn-buy-kit').disabled = STATE.credits < 120;
    document.getElementById('btn-use-kit').disabled = STATE.repairKits <= 0 || STATE.hull >= STATE.maxHull;

    const tot = getCargoTotal();
    document.getElementById('btn-sell-all').disabled = tot <= 0 && shardsCount <= 0;
    document.getElementById('btn-build-ring').disabled = tot <= 0 || STATE.forgePoints >= maxPts;
    document.querySelectorAll('[data-sell]').forEach((b) => { b.disabled = STATE.cargo[Number(b.dataset.sell)] <= 0; });
    document.querySelectorAll('[data-contrib]').forEach((b) => {
      b.disabled = STATE.cargo[Number(b.dataset.contrib)] <= 0 || STATE.forgePoints >= maxPts;
    });

    document.getElementById('mega-segment-strip').innerHTML = Array.from({ length: CONFIG.world.starForgeSegments }, (_, i) =>
      `<div style="height:14px; border-radius:2px; border:1px solid ${i < built ? '#FCA311' : 'rgba(229,229,229,0.22)'}; background:${i < built ? '#FCA311' : 'rgba(20,33,61,0.55)'};"></div>`
    ).join('');

    const upgBox = document.getElementById('drydock-upgrades');
    upgBox.innerHTML = DRYDOCK_UPGRADES.map((u, idx) => {
      const lvl = STATE.upgrades[u.key] || 1;
      const maxed = lvl >= 5;
      const cost = getUpgradeCost(u.baseCost, lvl);
      const tierPct = Math.round((lvl / 5) * 100);
      return `
        <div class="upg-card" style="--stagger:${idx};">
          <div class="upg-card-top"><span>${u.name}</span><span>LV ${lvl}/5</span></div>
          <div class="upg-tier-bar"><div class="upg-tier-fill" style="width:${tierPct}%;"></div></div>
          <div class="upg-card-desc">${u.desc}</div>
          <button class="btn-profile primary-prof" data-buy-upg="${u.key}" ${maxed || STATE.credits < cost ? 'disabled' : ''}>
            ${maxed ? 'MAXED TIER 5' : `UPGRADE (${cost} CR)`}
          </button>
        </div>
      `;
    }).join('');

    upgBox.querySelectorAll('[data-buy-upg]').forEach((btn) => {
      btn.addEventListener('mouseenter', () => audio.playHoverTick());
      btn.addEventListener('click', () => {
        audio.unlock();
        if (purchaseUpgrade(btn.dataset.buyUpg)) refreshDrydockUI();
      });
    });

    const streakMult = getContractStreakMultiplier();
    const safeCount = STATE.safeSorties || 0;
    const streakPillEl = document.getElementById('contract-streak-pill');
    if (streakPillEl) {
      streakPillEl.textContent = streakMult > 1
        ? `STREAK: ${safeCount} SORTIES (+15% BONUS)`
        : `SAFE SORTIES: ${safeCount}/3 (+15% @ 3)`;
      streakPillEl.classList.toggle('active', streakMult > 1);
    }

    const contractCards = STATE.contracts.map((c, idx) => {
      const pctC = Math.min(100, Math.round((c.progress / c.target) * 100));
      const ready = c.progress >= c.target;
      const bonusCredit = Math.round(c.reward * streakMult);
      const resParts = [];
      if (c.bonusRes?.[0]) resParts.push(`+${c.bonusRes[0]} Ti`);
      if (c.bonusRes?.[1]) resParts.push(`+${c.bonusRes[1]} He3`);
      if (c.bonusRes?.[2]) resParts.push(`+${c.bonusRes[2]} Ae`);
      const resText = resParts.length ? ` • ${resParts.join(' ')}` : '';
      return `
        <div class="contract-card" style="--stagger:${idx}; ${ready ? 'border-color:#00F5D4;' : ''}">
          <div class="contract-head">
            <span><em style="color:var(--cyan); font-style:normal; font-size:9px; margin-right:6px;">${c.category || 'ASSIGNMENT'}</em>${c.title}</span>
            <span style="color:var(--amber);">+${bonusCredit} CR${resText}</span>
          </div>
          <div class="contract-desc">${c.desc}</div>
          <div class="stat-row" style="font-size:10px;">
            <span>PROGRESS: ${c.progress} / ${c.target}</span>
            ${ready
              ? `<button class="btn-profile primary-prof" data-claim-contract="${idx}" style="border-color:#00F5D4; color:#00F5D4;">CLAIM REWARD</button>`
              : `<span style="color:var(--dim);">${pctC}%</span>`}
          </div>
          <div class="bar-wrap" style="margin-bottom:0; margin-top:4px;"><div class="bar-fill" style="width:${pctC}%; background:${ready ? '#00F5D4' : 'var(--amber)'};"></div></div>
        </div>
      `;
    });
    contractCards.push(`
      <div class="contract-card" style="border-left-color:#00F5D4;">
        <div class="contract-head"><span>ORION CHRONICLE // LOG SEGMENT ${Math.max(1, built)}/12</span><span style="color:#00F5D4;">ARCHIVE</span></div>
        <div class="contract-desc">
          ${built >= 8
            ? 'STAR-FORGE Phase-2 harmonic conduit online (+25% Refinery yield unlocked). Deep trench Magnetar oscillations stabilizing.'
            : (built >= 1
              ? 'Orbital Ring foundation locked. Continue delivering Titanium, Helium-3, and Aether Crystals from outlying hazards.'
              : 'ORION Core operating on emergency backup (23%). Harvest Sector 00 resources to initiate Star-Forge reconstruction.')}
        </div>
      </div>
    `);
    const listBox = document.getElementById('contract-list');
    listBox.innerHTML = contractCards.join('');
    listBox.querySelectorAll('[data-claim-contract]').forEach((btn) => {
      btn.addEventListener('mouseenter', () => audio.playHoverTick());
      btn.addEventListener('click', () => {
        audio.unlock();
        claimContract(Number(btn.dataset.claimContract));
      });
    });
    const bayLbl = document.getElementById('drydock-bay-lbl');
    if (bayLbl) {
      const cls = SHIP_CLASSES[STATE.shipClass] || SHIP_CLASSES.vanguard;
      bayLbl.textContent = `LIVE BAY FEED // ${cls.short} • RING ${built}/${CONFIG.world.starForgeSegments}`;
    }
  }

  function setDrydockTab(tab) {
    const target = DRYDOCK_TABS.includes(tab) ? tab : 'refinery';
    DRYDOCK_TABS.forEach((t) => {
      document.getElementById(`tab-btn-${t}`).classList.toggle('active', t === target);
      document.getElementById(`pane-${t}`).classList.toggle('hidden', t !== target);
    });
  }

  function applyDrydockClosedDOM() {
    STATE.dockAutoSuppressed = true;
    dom.overlayDrydock.classList.add('hidden');
    world.restoreCockpitCamera?.();
    if (sessionMode.isFlightActive()) {
      dom.hud.classList.remove('hud-hidden');
      renderOnboardingTip();
    }
  }

  function applyPauseOpenDOM() {
    document.getElementById('vol-master').value = Math.round(STATE.volumes.master * 100);
    document.getElementById('vol-thrusters').value = Math.round(STATE.volumes.thrusters * 100);
    document.getElementById('vol-sfx').value = Math.round(STATE.volumes.sfx * 100);
    document.getElementById('vol-master-val').textContent = `${Math.round(STATE.volumes.master * 100)}%`;
    document.getElementById('vol-thrusters-val').textContent = `${Math.round(STATE.volumes.thrusters * 100)}%`;
    document.getElementById('vol-sfx-val').textContent = `${Math.round(STATE.volumes.sfx * 100)}%`;
    dom.overlayPause.classList.remove('hidden');
  }

  function applyResumeDOM() {
    dom.overlayPause.classList.add('hidden');
    dom.overlayControls.classList.add('hidden');
    if (sessionMode.isFlightActive()) renderOnboardingTip();
  }

  function applyManualDOM(isOpen) {
    if (isOpen) {
      dom.overlayPause.classList.add('hidden');
      dom.overlayManual.classList.remove('hidden');
    } else {
      dom.overlayManual.classList.add('hidden');
      if (sessionMode.isFlightActive()) renderOnboardingTip();
    }
  }

  function openDrydock(tab = 'refinery') {
    if (!sessionMode.openDrydock()) return;
    recordSafeDockingSortie();
    advanceStationMarket();
    advanceOnboardingStep(4);
    setDrydockTab(tab);
    refreshDrydockUI();
    dom.toast.style.opacity = '0';
    dom.hud.classList.add('hud-hidden');
    dom.overlayDrydock.classList.remove('hidden');
  }

  function closeDrydock() {
    if (!sessionMode.closeDrydock()) return;
    applyDrydockClosedDOM();
  }

  function setManualTab(idx) {
    document.querySelectorAll('[data-manual-tab]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.manualTab) === idx);
    });
    for (let i = 0; i < 4; i++) {
      const p = document.getElementById(`manual-pane-${i}`);
      if (p) p.classList.toggle('hidden', i !== idx);
    }
  }

  function toggleFieldManual(forceOpen = null) {
    if (!dom.overlayManual) return;
    if (!sessionMode.toggleManual(forceOpen)) return;
    const isOpen = sessionMode.isManualOpen();
    audio.unlock();
    audio.playSelectionTick(isOpen);
    applyManualDOM(isOpen);
  }
  function openPauseMenu() {
    if (!sessionMode.openPause()) return;
    applyPauseOpenDOM();
  }

  function resumeFromPause() {
    if (!sessionMode.resumeFlight()) return;
    applyResumeDOM();
  }

  function launchFlight() {
    if (launchSpooling || sessionMode.isLaunching()) return;
    audio.unlock();

    const rawInput = dom.inputCallsign.value.trim();
    const cleaned = rawInput.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 18);
    if (cleaned.length < 2) {
      dom.inputCallsign.classList.add('invalid');
      dom.pilotStatusBadge.textContent = 'CALLSIGN REQUIRED (MIN 2 CHARS: A-Z, 0-9, _ -)';
      dom.pilotStatusBadge.style.color = '#FF2A54';
      audio.playRebootWarning(false);
      dom.inputCallsign.focus();
      scheduleTimer(() => dom.inputCallsign.classList.remove('invalid'), 900);
      return;
    }

    dom.inputCallsign.classList.remove('invalid');
    STATE.callsign = cleaned;
    dom.inputCallsign.value = STATE.callsign;
    persistProfiles();
    recomputeProgression(false);

    launchSpooling = true;
    dom.btnLaunch.disabled = true;
    audio.playSelectionTick(true);
    audio.playOverdriveLaunch(2.35);

    dom.launchCapWrap.classList.remove('hidden');
    scheduleRaf(() => dom.launchCapWrap.classList.add('active'));

    const chargeStart = performance.now();
    const chargeMs = 420;
    const stepCharge = (now) => {
      if (!launchSpooling) return;
      const p = Math.min(1, (now - chargeStart) / chargeMs);
      dom.launchCapFill.style.transform = `scaleX(${p.toFixed(3)})`;
      dom.launchCapPct.textContent = `${Math.round(p * 100)}%`;
      if (p < 1) {
        scheduleRaf(stepCharge);
        return;
      }

      launchSpooling = false;
      world.captureLaunchCameraPose();
      STATE.launchProgress = 0;
      sessionMode.beginLaunch();

      dom.hud.classList.remove('hud-dockside');
      dom.hud.classList.add('hud-hidden');
      dom.overlayMenu.classList.add('dock-exit');
      scheduleTimer(() => {
        if (sessionMode.isLaunching() || sessionMode.isInSortie()) {
          dom.overlayMenu.classList.add('hidden');
          dom.overlayMenu.classList.remove('dock-exit');
        }
      }, 520);
      flight.requestSafePointerLock();
    };
    scheduleRaf(stepCharge);
  }

  function returnToMainMenu() {
    clearIntroTimers();
    launchSpooling = false;
    persistProfiles();
    world.resetToDrydock();
    sessionMode.abortToHangar();
    dom.commsTipCard.classList.add('hidden');
    document.getElementById('orion-advisory-banner')?.classList.add('hidden');
    dom.overlayPause.classList.add('hidden');
    dom.overlayDrydock.classList.add('hidden');
    dom.overlayManual?.classList.add('hidden');
    dom.overlayControls.classList.add('hidden');
    triggerDockDeployment();
    refreshPilotUI();
  }

  function updateSonarList(list) {
    if (!list) return;
    dom.sonarContacts.innerHTML =
      list.slice(0, 3).map((x) => `<div class="sonar-line"><span>${x.name.toUpperCase()}</span><span>${Math.round(x.d)}m</span></div>`).join('') ||
      '<div class="sonar-line"><span>NO NODES IN RANGE</span><span>--</span></div>';
    dom.sonarContacts.classList.add('active');
  }

  // HUD_NAVIGATION: 3D Holographic Radar Minimap & Directional Waypoints
  const HUDNavigation = (() => {
    const cacheWp = (elId, txtId) => {
      const el = document.getElementById(elId);
      return { el, arrow: el.querySelector('.wp-arrow'), txt: document.getElementById(txtId) };
    };

    const wpForge = cacheWp('waypoint-forge', 'wp-forge-txt');
    const wpShip = cacheWp('waypoint-ship', 'wp-ship-txt');
    const wpMinerals = [
      { ...cacheWp('waypoint-ore-0', 'wp-ore-txt-0'), astId: -1, position: new THREE.Vector3(), mineralType: 0, distOnScan: 0 },
      { ...cacheWp('waypoint-ore-1', 'wp-ore-txt-1'), astId: -1, position: new THREE.Vector3(), mineralType: 0, distOnScan: 0 },
      { ...cacheWp('waypoint-ore-2', 'wp-ore-txt-2'), astId: -1, position: new THREE.Vector3(), mineralType: 0, distOnScan: 0 },
      { ...cacheWp('waypoint-ore-3', 'wp-ore-txt-3'), astId: -1, position: new THREE.Vector3(), mineralType: 0, distOnScan: 0 }
    ];

    const invCamQuat = new THREE.Quaternion();
    const invShipQuat = new THREE.Quaternion();
    const dockCamWorldQuat = new THREE.Quaternion();
    const dockCamWorldPos = new THREE.Vector3();
    const showcaseOrePos = new THREE.Vector3();
    const sonarCandidates = [];
    const sonarBatch = { slots: [], count: 0 };
    const radarBatch = { slots: [], count: 0 };
    let lastScanHighlight = 0;
    let lastRadarPx = 0;

    function syncRadarCanvasSize() {
      const wrap = dom.radarCanvas.parentElement;
      if (!wrap) return;
      const cssW = Math.max(88, wrap.clientWidth || 148);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetPx = Math.round(cssW * dpr);
      if (Math.abs(targetPx - lastRadarPx) > 1) {
        dom.radarCanvas.width = targetPx;
        dom.radarCanvas.height = targetPx;
        lastRadarPx = targetPx;
      }
    }

    function refreshSonarClusterTargets() {
      sonarCandidates.length = 0;
      const maxRange = Math.max(STATE.scannerRange, 180);
      world.sampleSonarTargets(shipGroup.position, maxRange, sonarBatch);
      for (let i = 0; i < sonarBatch.count; i++) {
        const s = sonarBatch.slots[i];
        sonarCandidates.push({ s, d: s.dist, tier: s.mineralType });
      }
      sonarCandidates.sort((u, v) => {
        const uHigh = u.tier >= 1 ? u.tier + 10 : 0;
        const vHigh = v.tier >= 1 ? v.tier + 10 : 0;
        if (vHigh !== uHigh) return vHigh - uHigh;
        return u.d - v.d;
      });

      let slotIdx = 0;
      for (let i = 0; i < sonarCandidates.length && slotIdx < wpMinerals.length; i++) {
        const cand = sonarCandidates[i];
        let tooClose = false;
        for (let j = 0; j < slotIdx; j++) {
          if (wpMinerals[j].position.distanceToSquared(cand.s.position) < 85 * 85) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        const slot = wpMinerals[slotIdx++];
        slot.astId = cand.s.astId;
        slot.position.copy(cand.s.position);
        slot.mineralType = cand.s.mineralType;
        slot.distOnScan = cand.d;
        const col = cand.tier === 2 ? '#FCA311' : (cand.tier === 1 ? '#6cc8ff' : '#E5E5E5');
        slot.el.style.color = col;
        const dia = slot.el.querySelector('.wp-diamond');
        if (dia) dia.style.borderColor = col;
      }
      for (let i = slotIdx; i < wpMinerals.length; i++) {
        wpMinerals[i].astId = -1;
        wpMinerals[i].el.style.opacity = '0';
      }
    }

    function projectWaypoint(wp, worldPos, label, dist, hidden, isDockShowcase = false) {
      const activePlay = sessionMode.isFlightActive();
      if (hidden || (!activePlay && !isDockShowcase)) {
        wp.el.style.opacity = '0';
        return;
      }
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dockMinX = isDockShowcase && vw > 860 ? Math.min(500, Math.max(380, vw * 0.375)) : 0;
      const padX = Math.max(58, vw * 0.045);
      const padY = Math.max(36, vh * 0.05);

      camera.getWorldQuaternion(invCamQuat).invert();
      camera.getWorldPosition(SCRATCH.navCamLocal);
      SCRATCH.navCamLocal.subVectors(worldPos, SCRATCH.navCamLocal).applyQuaternion(invCamQuat);
      const isInFront = SCRATCH.navCamLocal.z < -0.5;

      SCRATCH.wpProj.copy(worldPos).project(camera);
      const sx = (SCRATCH.wpProj.x * 0.5 + 0.5) * vw;
      const sy = (-SCRATCH.wpProj.y * 0.5 + 0.5) * vh;

      if (isDockShowcase) {
        if (!isInFront || sx < dockMinX || sx > vw - padX || sy < padY || sy > vh - padY) {
          wp.el.style.opacity = '0';
          return;
        }
        wp.el.classList.remove('offscreen');
        wp.el.style.left = `${sx.toFixed(1)}px`;
        wp.el.style.top = `${sy.toFixed(1)}px`;
        wp.el.style.opacity = '0.9';
        wp.txt.textContent = `${label} • ${Math.round(dist)}m`;
        return;
      }

      const onScreen = isInFront && sx >= padX && sx <= vw - padX && sy >= padY && sy <= vh - padY;
      if (onScreen) {
        wp.el.classList.remove('offscreen');
        wp.el.style.left = `${sx.toFixed(1)}px`;
        wp.el.style.top = `${sy.toFixed(1)}px`;
        wp.el.style.opacity = '0.92';
      } else {
        wp.el.classList.add('offscreen');
        const cx = vw * 0.5;
        const cy = vh * 0.5;
        let dx = isInFront ? (sx - cx) : SCRATCH.navCamLocal.x;
        let dy = isInFront ? (sy - cy) : -SCRATCH.navCamLocal.y;
        const len = Math.hypot(dx, dy);
        if (len < 0.0001) { dx = 0; dy = 1; }
        else { dx /= len; dy /= len; }

        const halfW = cx - padX;
        const halfH = cy - padY;
        const tx = Math.abs(dx) > 0.0001 ? halfW / Math.abs(dx) : 1e6;
        const ty = Math.abs(dy) > 0.0001 ? halfH / Math.abs(dy) : 1e6;
        const t = Math.min(tx, ty);

        wp.el.style.left = `${(cx + dx * t).toFixed(1)}px`;
        wp.el.style.top = `${(cy + dy * t).toFixed(1)}px`;
        wp.arrow.style.transform = `rotate(${(Math.atan2(dy, dx) * 180 / Math.PI).toFixed(1)}deg)`;
        wp.el.style.opacity = '0.94';
      }
      wp.txt.textContent = `${label} • ${Math.round(dist)}m`;
    }

    function drawRadarTarget(ctx, cx, cy, maxR, radarRange, localX, localY, localZ, clampRim, dotColor, ringColor, stemColor, radiusPx, isDiamond) {
      const planarDist = Math.hypot(localX, localZ);
      let nx = localX / radarRange;
      let nz = localZ / radarRange;
      let clamped = false;
      if (planarDist > radarRange) {
        if (!clampRim) return;
        const inv = 0.94 / (planarDist / radarRange);
        nx *= inv;
        nz *= inv;
        clamped = true;
      }
      const ny = Math.max(-0.9, Math.min(0.9, localY / radarRange));
      const px = cx + nx * maxR;
      const baseY = cy + nz * maxR * 0.72;
      const py = baseY - ny * maxR * 0.44;

      if (Math.abs(py - baseY) > 1.2) {
        ctx.strokeStyle = stemColor;
        ctx.lineWidth = Math.max(1, maxR * 0.016);
        ctx.beginPath();
        ctx.moveTo(px, baseY);
        ctx.lineTo(px, py);
        ctx.stroke();

        ctx.fillStyle = stemColor;
        ctx.fillRect(px - 1.4, baseY - 0.7, 2.8, 1.4);
      }

      if (ringColor) {
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = Math.max(1, maxR * 0.02);
        ctx.beginPath();
        ctx.arc(px, py, radiusPx * (clamped ? 1.55 : 1.75), 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = dotColor;
      if (isDiamond) {
        ctx.beginPath();
        ctx.moveTo(px, py - radiusPx * 1.45);
        ctx.lineTo(px + radiusPx * 1.45, py);
        ctx.lineTo(px, py + radiusPx * 1.45);
        ctx.lineTo(px - radiusPx * 1.45, py);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, radiusPx, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function renderRadar() {
      syncRadarCanvasSize();
      const w = dom.radarCanvas.width;
      const h = dom.radarCanvas.height;
      const ctx = radarCtx;
      const cx = w * 0.5;
      const cy = h * 0.52;
      const maxR = Math.min(w, h) * 0.44;
      const radarRange = Math.max(STATE.scannerRange, 420);
      if (dom.radarRangeLbl) dom.radarRangeLbl.textContent = `${Math.round(radarRange)}M`;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(252, 163, 17, 0.08)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.ellipse(cx, cy, maxR, maxR * 0.72, 0, -Math.PI * 0.7, -Math.PI * 0.3);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#14213D';
      ctx.lineWidth = Math.max(1, w * 0.008);
      for (const f of [0.33, 0.66, 1.0]) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, maxR * f, maxR * f * 0.72, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.strokeStyle = 'rgba(20, 33, 61, 0.9)';
      ctx.lineWidth = Math.max(1, w * 0.006);
      ctx.beginPath();
      ctx.moveTo(cx - maxR, cy);
      ctx.lineTo(cx + maxR, cy);
      ctx.moveTo(cx, cy - maxR * 0.72);
      ctx.lineTo(cx, cy + maxR * 0.72);
      ctx.stroke();

      if (STATE.sonarRadius >= 0) {
        const rf = Math.min(1, STATE.sonarRadius / radarRange);
        ctx.strokeStyle = `rgba(252, 163, 17, ${(0.75 * (1 - rf)).toFixed(2)})`;
        ctx.lineWidth = Math.max(1.2, w * 0.012);
        ctx.beginPath();
        ctx.ellipse(cx, cy, maxR * rf, maxR * rf * 0.72, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (sessionMode.isFlightActive()) {
        invShipQuat.copy(shipGroup.quaternion).invert();
        dockCamWorldPos.copy(shipGroup.position);
      } else {
        camera.getWorldQuaternion(dockCamWorldQuat);
        invShipQuat.copy(dockCamWorldQuat).invert();
        camera.getWorldPosition(dockCamWorldPos);
      }
      const scanActive = STATE.scanHighlight > 0.01;
      const unitPx = Math.max(1.6, w * 0.013);
      world.sampleRadarContacts(dockCamWorldPos, radarRange, radarBatch);

      for (let i = 0; i < radarBatch.count; i++) {
        const contact = radarBatch.slots[i];
        SCRATCH.radarLocal.subVectors(contact.position, dockCamWorldPos);
        const distSq = SCRATCH.radarLocal.lengthSq();
        SCRATCH.radarLocal.applyQuaternion(invShipQuat);

        const isRich = contact.mineralType >= 1;
        const sonarRevealed = scanActive && (STATE.sonarRadius < 0 || distSq <= STATE.sonarRadius * STATE.sonarRadius);
        if (sonarRevealed && isRich) {
          const col = contact.mineralType === 2 ? '#FCA311' : '#6cc8ff';
          drawRadarTarget(
            ctx, cx, cy, maxR, radarRange,
            SCRATCH.radarLocal.x, SCRATCH.radarLocal.y, SCRATCH.radarLocal.z,
            false, col, 'rgba(252,163,17,0.42)', 'rgba(229,229,229,0.45)', unitPx * 1.15, false
          );
        } else {
          const dotCol = contact.mineralType === 2 ? 'rgba(252,163,17,0.68)' : 'rgba(229,229,229,0.45)';
          drawRadarTarget(
            ctx, cx, cy, maxR, radarRange,
            SCRATCH.radarLocal.x, SCRATCH.radarLocal.y, SCRATCH.radarLocal.z,
            false, dotCol, null, 'rgba(127,168,255,0.28)', unitPx * 0.75, false
          );
        }
      }

      SCRATCH.radarLocal.subVectors(CONFIG.world.megashipPos, dockCamWorldPos).applyQuaternion(invShipQuat);
      drawRadarTarget(
        ctx, cx, cy, maxR, radarRange,
        SCRATCH.radarLocal.x, SCRATCH.radarLocal.y, SCRATCH.radarLocal.z,
        true, '#E5E5E5', null, 'rgba(229,229,229,0.55)', unitPx * 1.25, true
      );

      SCRATCH.radarLocal.subVectors(CONFIG.world.starForgePos, dockCamWorldPos).applyQuaternion(invShipQuat);
      drawRadarTarget(
        ctx, cx, cy, maxR, radarRange,
        SCRATCH.radarLocal.x, SCRATCH.radarLocal.y, SCRATCH.radarLocal.z,
        true, '#FCA311', 'rgba(252,163,17,0.6)', 'rgba(252,163,17,0.72)', unitPx * 1.45, true
      );

      const chev = Math.max(4.5, w * 0.036);
      ctx.fillStyle = '#FCA311';
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = Math.max(1, w * 0.008);
      ctx.beginPath();
      ctx.moveTo(cx, cy - chev * 1.15);
      ctx.lineTo(cx + chev * 0.85, cy + chev * 0.9);
      ctx.lineTo(cx, cy + chev * 0.35);
      ctx.lineTo(cx - chev * 0.85, cy + chev * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    function update(dForge, inShip) {
      if (STATE.scanHighlight > lastScanHighlight + 0.05) {
        refreshSonarClusterTargets();
      }
      lastScanHighlight = STATE.scanHighlight;

      const isDockShowcase = sessionMode.isDockShowcase();
      if (sessionMode.isFlightActive() || isDockShowcase) renderRadar();

      if (isDockShowcase) {
        projectWaypoint(wpForge, CONFIG.world.starForgePos, '◆ STAR-FORGE', dForge, false, true);
        const dShip = shipGroup.position.distanceTo(CONFIG.world.megashipPos);
        projectWaypoint(wpShip, CONFIG.world.megashipPos, 'TITAN-IX', dShip, false, true);

        if (world.getShowcaseOrePosition(showcaseOrePos)) {
          const dAst = shipGroup.position.distanceTo(showcaseOrePos);
          wpMinerals[0].el.style.color = '#00F5D4';
          const dia = wpMinerals[0].el.querySelector('.wp-diamond');
          if (dia) dia.style.borderColor = '#00F5D4';
          projectWaypoint(wpMinerals[0], showcaseOrePos, 'ORE CLUSTER', dAst, false, true);
        } else {
          wpMinerals[0].el.style.opacity = '0';
        }
        for (let i = 1; i < wpMinerals.length; i++) {
          wpMinerals[i].el.style.opacity = '0';
        }
        return;
      }

      projectWaypoint(wpForge, CONFIG.world.starForgePos, 'STAR-FORGE', dForge, dForge < 46);
      const dShip = shipGroup.position.distanceTo(CONFIG.world.megashipPos);
      projectWaypoint(wpShip, CONFIG.world.megashipPos, 'TITAN-IX', dShip, inShip || dShip < 90);

      const showMinerals = sessionMode.isFlightActive() && STATE.scanHighlight > 0.01;
      for (let i = 0; i < wpMinerals.length; i++) {
        const slot = wpMinerals[i];
        if (!showMinerals || slot.astId < 0 || !world.isAsteroidActive(slot.astId)) {
          slot.el.style.opacity = '0';
          continue;
        }
        const dAst = shipGroup.position.distanceTo(slot.position);
        const wavePassed = STATE.sonarRadius < 0 || dAst <= STATE.sonarRadius;
        const mName = slot.mineralType === 2 ? 'AETHER' : (slot.mineralType === 1 ? 'HELIUM-3' : 'TITANIUM');
        projectWaypoint(slot, slot.position, mName, dAst, !wavePassed || dAst < 16);
      }
    }

    return { update, syncRadarCanvasSize };
  })();

  function updateFrame(dt, { curSpd, isBoosting, bestAst, bestDist, dForge, inShip }) {
    dom.boostVignette.style.opacity = isBoosting ? '0.95' : '0';
    if (STATE.scanHighlight <= 0 && dom.sonarContacts.classList.contains('active')) {
      dom.sonarContacts.classList.remove('active');
    }

    setTextDirty('speed', hudEls.speed, `${curSpd.toFixed(1)} m/s`);
    setTextDirty('mass', hudEls.mass, `${(STATE.currentMass || 10).toFixed(1)} t`);
    setTextDirty(
      'pos',
      hudEls.pos,
      `${Math.round(shipGroup.position.x)}, ${Math.round(shipGroup.position.y)}, ${Math.round(shipGroup.position.z)}`
    );

    const shieldPct = Math.max(0, Math.min(100, (STATE.shield / Math.max(1, STATE.maxShield)) * 100));
    setTextDirty('shieldVal', hudEls.shieldVal, `${Math.round(STATE.shield)} / ${STATE.maxShield}`);
    if (hudEls.shieldVal) {
      const sCol = STATE.shield <= 0 ? '#FF2A54' : (STATE.shieldRegenerating ? '#FCA311' : '#00F5D4');
      if (prevHud.sCol !== sCol) {
        prevHud.sCol = sCol;
        hudEls.shieldVal.style.color = sCol;
      }
    }
    if (hudEls.shieldBar) {
      setWidthDirty('shieldW', hudEls.shieldBar, `${shieldPct.toFixed(1)}%`);
      hudEls.shieldBar.classList.toggle('regen', Boolean(STATE.shieldRegenerating));
    }

    setTextDirty('hullVal', hudEls.hullVal, `${Math.round(STATE.hull)} / ${STATE.maxHull}`);
    setWidthDirty('hullW', hudEls.hullBar, `${((STATE.hull / Math.max(1, STATE.maxHull)) * 100).toFixed(1)}%`);

    // Animated digit roll-up for Credits counter
    if (Math.abs(STATE.credits - displayedCredits) > 0.4) {
      displayedCredits += (STATE.credits - displayedCredits) * Math.min(1, dt * 10);
      setTextDirty('credits', hudEls.credits, `${Math.round(displayedCredits).toLocaleString()} CR`);
    } else if (displayedCredits !== STATE.credits) {
      displayedCredits = STATE.credits;
      setTextDirty('credits', hudEls.credits, `${STATE.credits.toLocaleString()} CR`);
    }

    // Curved Center-Flank Arcs: Reactor Capacitor % (Left) & Thermal Heat % (Right)
    const eFrac = Math.max(0, Math.min(1, STATE.energy / Math.max(1, STATE.maxEnergy)));
    const ePct = eFrac * 100;
    setTextDirty('eVal', hudEls.energyVal, `${Math.round(ePct)}%`);
    if (hudEls.energyVal) {
      const eCol = ePct < 30 ? '#FCA311' : '#00F5D4';
      if (prevHud.eCol !== eCol) {
        prevHud.eCol = eCol;
        hudEls.energyVal.style.color = eCol;
      }
    }
    if (hudEls.energyArc) {
      const capOff = (ARC_FLANK_LEN * (1 - eFrac)).toFixed(2);
      if (prevHud.capOff !== capOff) {
        prevHud.capOff = capOff;
        hudEls.energyArc.style.strokeDashoffset = capOff;
      }
      hudEls.energyArc.classList.toggle('low-cap', ePct < 30);
    }

    const heatPct = Math.max(0, Math.min(100, STATE.heat || 0));
    const heatFrac = heatPct / 100;
    const heatStr = STATE.thermalLockout ? `VENT ${STATE.thermalLockoutTimer.toFixed(1)}S` : `${Math.round(heatPct)}%`;
    setTextDirty('hVal', hudEls.heatVal, heatStr);
    if (hudEls.heatVal) {
      const hCol = STATE.thermalLockout ? '#FF2A54' : (heatPct > 85 ? '#FCA311' : '#FFFFFF');
      if (prevHud.hCol !== hCol) {
        prevHud.hCol = hCol;
        hudEls.heatVal.style.color = hCol;
      }
    }
    if (hudEls.heatArc) {
      const heatOff = (ARC_FLANK_LEN * (1 - heatFrac)).toFixed(2);
      if (prevHud.heatOff !== heatOff) {
        prevHud.heatOff = heatOff;
        hudEls.heatArc.style.strokeDashoffset = heatOff;
      }
      hudEls.heatArc.classList.toggle('hot', STATE.thermalLockout || heatPct > 85);
    }
    if (hudEls.ventAlert) hudEls.ventAlert.classList.toggle('active', Boolean(STATE.thermalLockout));
    setTextDirty('ventState', hudEls.ventState, STATE.thermalLockout ? 'LOCKED' : (heatPct > 85 ? 'WARN' : 'NOMINAL'));
    if (hudEls.ventState) {
      const vCol = STATE.thermalLockout ? '#FF2A54' : '#FCA311';
      if (prevHud.vCol !== vCol) {
        prevHud.vCol = vCol;
        hudEls.ventState.style.color = vCol;
      }
    }

    setTextDirty('fa', hudEls.fa, STATE.flightAssist ? 'FA-ON' : 'FA-OFF');
    if (hudEls.fa) {
      const faCol = STATE.flightAssist ? '#FCA311' : '#00F5D4';
      if (prevHud.faCol !== faCol) {
        prevHud.faCol = faCol;
        hudEls.fa.style.color = faCol;
      }
    }

    const inDockRange = dForge <= CONFIG.world.dockMaxRange;
    const dockVelOk = curSpd < CONFIG.world.dockMaxSpeed;
    if (inDockRange && dockVelOk) {
      setTextDirty('dockClr', hudEls.dockClr, 'CLR OK');
      if (hudEls.dockClr && prevHud.dCol !== '#00F5D4') { prevHud.dCol = '#00F5D4'; hudEls.dockClr.style.color = '#00F5D4'; }
      setTextDirty('forgeBnr', hudEls.forgeBanner, 'DOCK CLEARANCE GRANTED — PRESS [B]');
    } else if (inDockRange) {
      setTextDirty('dockClr', hudEls.dockClr, `FAST >${CONFIG.world.dockMaxSpeed}`);
      if (hudEls.dockClr && prevHud.dCol !== '#FF2A54') { prevHud.dCol = '#FF2A54'; hudEls.dockClr.style.color = '#FF2A54'; }
      setTextDirty('forgeBnr', hudEls.forgeBanner, `REDUCE SPEED < ${CONFIG.world.dockMaxSpeed} u/s TO DOCK`);
    } else {
      setTextDirty('dockClr', hudEls.dockClr, `>${CONFIG.world.dockMaxRange}M`);
      if (hudEls.dockClr && prevHud.dCol !== '#9aa7bd') { prevHud.dCol = '#9aa7bd'; hudEls.dockClr.style.color = '#9aa7bd'; }
      setTextDirty('forgeBnr', hudEls.forgeBanner, `APPROACH <${CONFIG.world.dockMaxRange}M & <${CONFIG.world.dockMaxSpeed} u/s TO DOCK [B]`);
    }
    if (hudEls.dockPrompt) {
      hudEls.dockPrompt.classList.toggle('visible', Boolean(sessionMode.isFlightActive() && inDockRange && dockVelOk));
    }

    setTextDirty('boost', hudEls.boost, isBoosting ? 'BOOST' : (STATE.flightAssist ? 'CRUISE' : 'DRIFT'));
    setTextDirty('fps', hudEls.fps, `${STATE.fps} FPS (${STATE.avgFrameMs.toFixed(0)}ms)`);

    const magTag = STATE.magnetarCycle?.phase === 'CALM' ? 'ABYSSAL MAGNETAR TRENCH • CALM 2X' : 'ABYSSAL MAGNETAR TRENCH • SURGE';
    const zoneLabel = inShip
      ? 'LEVIATHAN DERELICT GRAVEYARD // HULL'
      : (STATE.currentRegion === 'KELP_NEBULA'
        ? 'CRYSTALLINE KELP NEBULA'
        : (STATE.currentRegion === 'MAGNETAR_TRENCH'
          ? magTag
          : (STATE.currentRegion === 'DERELICT_GRAVEYARD'
            ? 'LEVIATHAN DERELICT GRAVEYARD'
            : (dForge < 95 ? 'CENTRAL ORBITAL STATION' : 'SHALLOW ASTEROID BELT'))));
    setTextDirty('zone', hudEls.zone, zoneLabel);

    // Mining beam lock-on ring + distance attenuation efficiency readout
    const maxLaserReach = 65 + 10 * STATE.upgrades.laser + 55;
    if (bestAst && bestDist <= maxLaserReach) {
      const atten = computeMiningDistanceAttenuation(bestDist, STATE.upgrades.laser);
      const effPct = Math.round(atten * 100);
      if (hudEls.lockRing) hudEls.lockRing.classList.add('active');
      if (hudEls.lockArc) {
        const lOff = (LOCK_RING_LEN * (1 - atten)).toFixed(1);
        if (prevHud.lOff !== lOff) { prevHud.lOff = lOff; hudEls.lockArc.style.strokeDashoffset = lOff; }
        const lCol = effPct < 100 ? '#FCA311' : '#00F5D4';
        if (prevHud.lCol !== lCol) { prevHud.lCol = lCol; hudEls.lockArc.style.stroke = lCol; }
      }
      if (hudEls.effTag) {
        hudEls.effTag.classList.add('active');
        setTextDirty('effTag', hudEls.effTag, `EFF ${effPct}% • ${Math.round(bestDist)}M`);
        const tCol = effPct < 100 ? '#FCA311' : '#00F5D4';
        if (prevHud.tCol !== tCol) {
          prevHud.tCol = tCol;
          hudEls.effTag.style.color = tCol;
          hudEls.effTag.style.borderColor = effPct < 100 ? 'rgba(252,163,17,0.55)' : 'rgba(0,245,212,0.55)';
        }
      }
      setTextDirty('tName', hudEls.targetName, `${MINERAL_TYPES[bestAst.mineralType].name.toUpperCase()} VEIN`);
      setTextDirty('tDist', hudEls.targetDist, `${Math.round(bestDist)} m`);
      setTextDirty('tSub', hudEls.targetSub, `Purity: ${Math.max(0, Math.round((bestAst.ore / bestAst.maxOre) * 100))}% • Eff ${effPct}% • Hold [F]/LMB`);
    } else {
      if (hudEls.lockRing) hudEls.lockRing.classList.remove('active');
      if (hudEls.effTag) hudEls.effTag.classList.remove('active');
      if (bestAst) {
        setTextDirty('tName', hudEls.targetName, `${MINERAL_TYPES[bestAst.mineralType].name.toUpperCase()} VEIN`);
        setTextDirty('tDist', hudEls.targetDist, `${Math.round(bestDist)} m`);
        setTextDirty('tSub', hudEls.targetSub, `Out of beam range (${maxLaserReach}m) • Close distance`);
      } else {
        setTextDirty('tName', hudEls.targetName, dForge < 110 ? 'STAR-FORGE ORBITAL RING' : 'NO LOCK');
        setTextDirty('tDist', hudEls.targetDist, dForge < 110 ? `${Math.round(dForge)} m` : '-- m');
        setTextDirty('tSub', hudEls.targetSub, 'Hold [F] to mine • [LMB/C] Pulse • [TAB] Sonar');
      }
    }

    if (hudEls.prograde) {
      if (curSpd > 1.2) {
        SCRATCH.invQuat.copy(shipGroup.quaternion).invert();
        SCRATCH.velLocal.copy(STATE.velocity).applyQuaternion(SCRATCH.invQuat);
        if (SCRATCH.velLocal.z < -0.5) {
          const px = (SCRATCH.velLocal.x / -SCRATCH.velLocal.z) * 180;
          const py = (-SCRATCH.velLocal.y / -SCRATCH.velLocal.z) * 180;
          hudEls.prograde.style.opacity = '0.88';
          hudEls.prograde.style.transform = `translate(calc(-50% + ${Math.max(-150, Math.min(150, px))}px), calc(-50% + ${Math.max(-110, Math.min(110, py))}px))`;
        } else hudEls.prograde.style.opacity = '0.2';
      } else {
        hudEls.prograde.style.opacity = '0';
      }
    }

    if (hudEls.rollRing) {
      hudEls.rollRing.style.transform = `translate(-50%, -50%) rotate(${(-STATE.angVel.z * 14).toFixed(1)}deg)`;
    }

    // Directional Threat Indicator & Active Drone Target Lock Bracket
    const flightActive = sessionMode.isFlightActive();
    if (hudEls.threatInd) {
      const showThreat = Boolean(flightActive && STATE.droneThreatActive);
      hudEls.threatInd.classList.toggle('active', showThreat);
      if (showThreat) {
        const deg = (STATE.droneThreatAngle * 180) / Math.PI;
        hudEls.threatInd.style.transform = `translate(-50%, -50%) rotate(${deg.toFixed(1)}deg)`;
      }
    }

    if (hudEls.droneBracket) {
      const info = flightActive ? STATE.lockedDroneInfo : null;
      if (info) {
        SCRATCH.wpProj.copy(info.pos).project(camera);
        if (SCRATCH.wpProj.z < 1) {
          const sx = (SCRATCH.wpProj.x * 0.5 + 0.5) * window.innerWidth;
          const sy = (-SCRATCH.wpProj.y * 0.5 + 0.5) * window.innerHeight;
          const hpPct = Math.max(0, Math.round((info.hp / Math.max(1, info.maxHp)) * 100));
          hudEls.droneBracket.style.left = `${sx.toFixed(1)}px`;
          hudEls.droneBracket.style.top = `${sy.toFixed(1)}px`;
          hudEls.droneBracket.style.opacity = '1';
          setTextDirty('droneLbl', hudEls.droneLockLbl, `DRONE • ${Math.round(info.dist)}M • ${hpPct}%`);
          setWidthDirty('droneHpW', hudEls.droneHpFill, `${hpPct}%`);
        } else {
          hudEls.droneBracket.style.opacity = '0';
        }
      } else {
        hudEls.droneBracket.style.opacity = '0';
      }
    }

    HUDNavigation.update(dForge, inShip);

    if (STATE.damageFlash > 0) {
      STATE.damageFlash = Math.max(0, STATE.damageFlash - dt * 2.2);
      dom.damageFlash.style.opacity = String(STATE.damageFlash);
    }
    if (!STATE.tourCompleted && sessionMode.isFlightActive()) {
      const pct = Math.round(getOnboardingStepProgress() * 100);
      setWidthDirty('tipW', hudEls.tipFill, `${pct}%`);
      setTextDirty('tipPct', hudEls.tipPctLbl, `PROGRESS ${pct}%`);
    }
    if (advisoryTimer > 0) {
      advisoryTimer -= dt;
      if (advisoryTimer <= 0) hudEls.advisoryBanner?.classList.add('hidden');
    }
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) dom.toast.style.opacity = '0';
    }
  }

  // Subscribe to event-driven state notifications
  const unsubscribe = subscribeState((type, payload) => {
    if (type === 'progression') {
      world.syncProgressionVisuals();
      syncShipClassUI();
      updateHudCargoAndForge();
    } else if (type === 'segmentBuilt') {
      audio.playSegmentLockResonance();
      audio.playMegastructureSwell();
    } else if (type === 'forgeContribution') {
      world.spawnForgeSparks(payload.typeIndex, payload.all ? 22 : 18);
      if (payload.all) {
        audio.playSegmentLockResonance();
        audio.playMegastructureSwell();
      } else {
        audio.playPurchaseChime();
      }
    } else if (type === 'contractComplete') {
      audio.playContractChime();
    } else if (type === 'contractReady') {
      audio.playPurchaseChime();
    } else if (type === 'advisory') {
      showFieldAdvisory(payload.tag, payload.text);
    } else if (type === 'purchase') {
      audio.playPurchaseChime();
    } else if (type === 'toast') {
      showToast(payload.message);
    } else if (type === 'onboarding') {
      if (payload?.advanced) audio.playContractChime();
      renderOnboardingTip();
    } else if (type === 'hudUpdate') {
      updateHudCargoAndForge();
      if (sessionMode.isDrydockOpen()) refreshDrydockUI();
    } else if (type === 'qualityChanged') {
      syncQualityUI(payload.label);
    } else if (type === 'profileLoaded') {
      audio.syncVolumes();
      syncAudioButtons();
      if (payload.quality) world.applyQualityPreset(payload.quality);
      refreshPilotUI();
    } else if (type === 'profileCreated') {
      refreshPilotUI();
    }
  });

  // Bind DOM event listeners
  dom.inputCallsign.value = STATE.callsign;
  dom.inputCallsign.addEventListener('input', () => {
    dom.inputCallsign.classList.remove('invalid');
    refreshPilotUI();
  });
  dom.btnNewPilot.addEventListener('click', () => {
    audio.unlock();
    audio.playSelectionTick(true);
    const raw = dom.inputCallsign.value.trim();
    const profiles = getPilotProfiles();
    const cs = createNewPilotProfile(raw ? sanitizeCallsign(raw) : `PILOT-${String(Object.keys(profiles).length + 1).padStart(2, '0')}`);
    dom.inputCallsign.value = cs;
  });
  dom.btnContinue.addEventListener('click', () => {
    audio.unlock();
    audio.playSelectionTick(true);
    if (loadPilotProfile(dom.inputCallsign.value || STATE.callsign)) {
      dom.inputCallsign.value = STATE.callsign;
      launchFlight();
    }
  });
  dom.btnResetSave.addEventListener('click', () => {
    audio.unlock();
    audio.playSelectionTick(false);
    resetPilotProfile(dom.inputCallsign.value || STATE.callsign);
    dom.inputCallsign.value = STATE.callsign;
  });

  // Blackout / Reboot Intro Skip Listeners & Drydock Tab Hotkeys (1-5)
  const onIntroKeyDown = (e) => {
    if (sessionMode.isBootSequence()) {
      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        skipIntro();
      }
      return;
    }
    if (sessionMode.isDrydockOpen() && !isCallsignFocused()) {
      const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code);
      if (idx !== -1) {
        e.preventDefault();
        audio.unlock();
        audio.playSelectionTick(false);
        setDrydockTab(DRYDOCK_TABS[idx]);
      }
    }
  };
  dom.overlayBlackout.addEventListener('click', skipIntro);
  dom.btnSkipIntro.addEventListener('click', (e) => { e.stopPropagation(); skipIntro(); });
  window.addEventListener('keydown', onIntroKeyDown);

  const SHIP_COMPARE_STATS = {
    vanguard: { thrust: 45, cargo: 120, hull: 100, mining: 1.0 },
    titan: { thrust: 28, cargo: 350, hull: 220, mining: 1.35 },
    specter: { thrust: 52, cargo: 80, hull: 130, mining: 1.1 }
  };

  function clearShipDeltaIndicators() {
    document.querySelectorAll('#ship-selector .ship-stat-delta').forEach((el) => {
      el.textContent = '';
      el.classList.remove('pos', 'neg', 'eq');
    });
  }

  function showShipDeltaComparison(card, candidateKey) {
    clearShipDeltaIndicators();
    const base = SHIP_COMPARE_STATS[STATE.shipClass] || SHIP_COMPARE_STATS.vanguard;
    const cand = SHIP_COMPARE_STATS[candidateKey];
    if (!cand || candidateKey === STATE.shipClass) return;

    card.querySelectorAll('.ship-stat-delta').forEach((el) => {
      const key = el.dataset.stat;
      if (!key) return;
      const diff = cand[key] - base[key];
      if (Math.abs(diff) < 0.001) {
        el.textContent = '0';
        el.classList.add('eq');
        return;
      }
      const isPos = diff > 0;
      el.classList.add(isPos ? 'pos' : 'neg');
      if (key === 'mining') {
        const pct = Math.round(diff * 100);
        el.textContent = `${isPos ? '+' : ''}${pct}%`;
      } else {
        el.textContent = `${isPos ? '+' : ''}${Math.round(diff)}`;
      }
    });
  }

  document.querySelectorAll('#ship-selector .ship-card').forEach((card) => {
    card.addEventListener('mouseenter', () => {
      audio.playHoverTick();
      showShipDeltaComparison(card, card.dataset.ship);
    });
    card.addEventListener('mouseleave', clearShipDeltaIndicators);
    card.addEventListener('click', () => {
      audio.unlock();
      audio.playSelectionTick(true);
      const k = card.dataset.ship;
      if (!SHIP_CLASSES[k]) return;
      STATE.shipClass = k;
      clearShipDeltaIndicators();
      world.triggerHullMaterialize(k);
      recomputeProgression(false);
      STATE.hull = STATE.maxHull;
      persistProfiles();
    });
  });
  dom.btnLaunch.addEventListener('click', launchFlight);

  document.getElementById('btn-tip-skip').addEventListener('click', () => {
    audio.unlock();
    skipOnboarding();
  });

  document.getElementById('btn-close-manual')?.addEventListener('click', () => toggleFieldManual(false));
  document.getElementById('btn-hud-manual')?.addEventListener('click', () => toggleFieldManual());
  document.getElementById('btn-pause-manual')?.addEventListener('click', () => toggleFieldManual(true));
  document.getElementById('btn-pause-replay-tour')?.addEventListener('click', () => {
    audio.unlock();
    audio.playSelectionTick(true);
    replayOnboarding();
    resumeFromPause();
  });
  document.querySelectorAll('[data-manual-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      audio.playSelectionTick(false);
      setManualTab(Number(btn.dataset.manualTab));
    });
  });

  DRYDOCK_TABS.forEach((t) => {
    document.getElementById(`tab-btn-${t}`).addEventListener('click', () => {
      audio.playTacticalClick(false);
      setDrydockTab(t);
    });
  });
  document.getElementById('btn-close-drydock').addEventListener('click', closeDrydock);

  document.querySelectorAll('[data-sell]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      sellMineral(Number(btn.dataset.sell));
    });
  });
  document.getElementById('btn-sell-all').addEventListener('click', () => {
    audio.unlock();
    sellAllMinerals();
  });
  document.getElementById('btn-sell-shards')?.addEventListener('click', () => {
    audio.unlock();
    sellAncientShards();
  });
  document.querySelectorAll('[data-contrib]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      contributeMineral(Number(btn.dataset.contrib));
    });
  });
  document.getElementById('btn-build-ring').addEventListener('click', () => {
    audio.unlock();
    contributeAllMinerals();
  });
  document.getElementById('btn-buy-kit').addEventListener('click', () => {
    audio.unlock();
    purchaseRepairKit();
  });
  document.getElementById('btn-use-kit').addEventListener('click', () => {
    audio.unlock();
    useRepairKit();
  });

  document.querySelectorAll('#trail-color-selector .trail-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      setThrusterTrail(btn.dataset.trail);
    });
  });

  document.getElementById('btn-rotate-contracts').addEventListener('click', () => {
    audio.playTacticalClick(false);
    rotateContracts();
  });

  document.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('mouseenter', () => audio.playHoverTick());
  });

  document.getElementById('btn-hud-audio').addEventListener('click', toggleAudioMute);
  document.getElementById('btn-hud-telemetry')?.addEventListener('click', () => {
    audio.unlock();
    audio.playSelectionTick(true);
    onToggleTelemetry?.();
  });
  document.getElementById('btn-menu-audio').addEventListener('click', toggleAudioMute);
  document.getElementById('btn-pause-reduced-motion').addEventListener('click', () => {
    audio.unlock();
    STATE.reducedMotion = !STATE.reducedMotion;
    audio.playSelectionTick(STATE.reducedMotion);
    syncAudioButtons();
    persistProfiles();
    showToast(STATE.reducedMotion ? 'REDUCED MOTION: ON (SHAKE OFF)' : 'REDUCED MOTION: OFF (FULL SHAKE)');
  });

  for (const [id, key] of [['vol-master', 'master'], ['vol-thrusters', 'thrusters'], ['vol-sfx', 'sfx']]) {
    document.getElementById(id).addEventListener('input', (e) => {
      STATE.volumes[key] = Number(e.target.value) / 100;
      document.getElementById(`${id}-val`).textContent = `${e.target.value}%`;
      audio.syncVolumes();
      persistProfiles();
    });
  }

  document.getElementById('btn-menu').addEventListener('click', openPauseMenu);
  document.getElementById('btn-pause-resume').addEventListener('click', resumeFromPause);
  document.getElementById('btn-pause-controls').addEventListener('click', () => {
    if (sessionMode.openControls()) dom.overlayControls.classList.remove('hidden');
  });
  document.getElementById('btn-close-controls').addEventListener('click', () => {
    if (sessionMode.closeControls()) dom.overlayControls.classList.add('hidden');
  });
  document.getElementById('btn-pause-mainmenu').addEventListener('click', returnToMainMenu);

  document.getElementById('btn-hud-qual').addEventListener('click', () => {
    const order = ['high', 'medium', 'low'];
    STATE.autoQuality = false;
    world.applyQualityPreset(order[(order.indexOf(STATE.quality) + 1) % order.length]);
    persistProfiles();
  });
  document.querySelectorAll('#quality-selector .seg-btn, #pause-quality-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      audio.playSelectionTick(false);
      STATE.autoQuality = false;
      world.applyQualityPreset(btn.dataset.q);
      persistProfiles();
    });
  });

  function isCallsignFocused() {
    return document.activeElement === dom.inputCallsign;
  }

  function blurCallsign() {
    dom.inputCallsign.blur();
  }

  function handleEscape() {
    const action = sessionMode.handleEscape();
    if (action === 'close_controls') dom.overlayControls.classList.add('hidden');
    else if (action === 'close_manual') {
      audio.unlock();
      audio.playSelectionTick(false);
      applyManualDOM(false);
    } else if (action === 'close_drydock') applyDrydockClosedDOM();
    else if (action === 'resume_flight') applyResumeDOM();
    else if (action === 'open_pause') applyPauseOpenDOM();
  }

  function showHud() {
    dom.hud.classList.remove('hud-hidden', 'hud-dockside');
  }

  function onLaunchComplete(cls) {
    dom.hud.classList.remove('hud-hidden', 'hud-dockside');
    renderOnboardingTip();
    showToast(`${STATE.callsign} // ${cls.name.toUpperCase()} ENGAGED`);
  }

  function dispose() {
    clearIntroTimers();
    window.removeEventListener('keydown', onIntroKeyDown);
    unsubscribe();
  }

  return {
    startIntroSequence,
    skipIntro,
    showToast,
    syncAudioButtons,
    toggleAudioMute,
    syncQualityUI,
    syncShipClassUI,
    updateHudCargoAndForge,
    refreshPilotUI,
    renderOnboardingTip,
    refreshDrydockUI,
    openDrydock,
    closeDrydock,
    openPauseMenu,
    resumeFromPause,
    toggleFieldManual,
    updateSonarList,
    updateFrame,
    isCallsignFocused,
    blurCallsign,
    handleEscape,
    showHud,
    onLaunchComplete,
    dispose
  };
}
