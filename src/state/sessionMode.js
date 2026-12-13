export const SESSION_PHASES = Object.freeze({
  BOOT_BLACKOUT: 'BOOT_BLACKOUT',
  ORION_REBOOT: 'ORION_REBOOT',
  DOCKSIDE_ORBIT: 'DOCKSIDE_ORBIT',
  LAUNCH_TRANSITION: 'LAUNCH_TRANSITION',
  ACTIVE_FLIGHT: 'ACTIVE_FLIGHT'
});

export const SESSION_OVERLAYS = Object.freeze({
  NONE: 'none',
  DRYDOCK: 'drydock',
  PAUSE: 'pause',
  CONTROLS: 'controls',
  MANUAL: 'manual'
});

/**
 * Creates a DOM-free SessionMode state machine that owns the active phase,
 * cockpit overlay stack, transition validation, and read predicates.
 */
export function createSessionMode() {
  let phase = SESSION_PHASES.BOOT_BLACKOUT;
  let overlay = SESSION_OVERLAYS.NONE;
  const listeners = new Set();

  function notify(payload) {
    for (const fn of listeners) fn(payload);
  }

  function transition(nextPhase, nextOverlay, reason) {
    const prevPhase = phase;
    const prevOverlay = overlay;
    if (nextPhase === prevPhase && nextOverlay === prevOverlay) return false;

    const wasFlightActive = prevPhase === SESSION_PHASES.ACTIVE_FLIGHT && prevOverlay === SESSION_OVERLAYS.NONE;
    phase = nextPhase;
    overlay = nextOverlay;
    const flightActive = phase === SESSION_PHASES.ACTIVE_FLIGHT && overlay === SESSION_OVERLAYS.NONE;

    notify({
      prevPhase,
      phase,
      prevOverlay,
      overlay,
      wasFlightActive,
      flightActive,
      reason
    });
    return true;
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function resetBoot() {
    return transition(SESSION_PHASES.BOOT_BLACKOUT, SESSION_OVERLAYS.NONE, 'reset_boot');
  }

  function enterOrionReboot() {
    if (phase !== SESSION_PHASES.BOOT_BLACKOUT) return false;
    return transition(SESSION_PHASES.ORION_REBOOT, SESSION_OVERLAYS.NONE, 'orion_reboot');
  }

  function enterDocksideOrbit() {
    return transition(SESSION_PHASES.DOCKSIDE_ORBIT, SESSION_OVERLAYS.NONE, 'dockside_orbit');
  }

  function beginLaunch() {
    if (phase !== SESSION_PHASES.DOCKSIDE_ORBIT) return false;
    return transition(SESSION_PHASES.LAUNCH_TRANSITION, SESSION_OVERLAYS.NONE, 'begin_launch');
  }

  function completeLaunch() {
    if (phase !== SESSION_PHASES.LAUNCH_TRANSITION) return false;
    return transition(SESSION_PHASES.ACTIVE_FLIGHT, SESSION_OVERLAYS.NONE, 'complete_launch');
  }

  function abortToHangar() {
    return transition(SESSION_PHASES.DOCKSIDE_ORBIT, SESSION_OVERLAYS.NONE, 'abort_to_hangar');
  }

  function openDrydock() {
    if (phase !== SESSION_PHASES.ACTIVE_FLIGHT || overlay !== SESSION_OVERLAYS.NONE) return false;
    return transition(phase, SESSION_OVERLAYS.DRYDOCK, 'open_drydock');
  }

  function closeDrydock() {
    if (overlay !== SESSION_OVERLAYS.DRYDOCK) return false;
    return transition(phase, SESSION_OVERLAYS.NONE, 'close_drydock');
  }

  function openPause() {
    if (phase !== SESSION_PHASES.ACTIVE_FLIGHT || overlay !== SESSION_OVERLAYS.NONE) return false;
    return transition(phase, SESSION_OVERLAYS.PAUSE, 'open_pause');
  }

  function resumeFlight() {
    if (phase !== SESSION_PHASES.ACTIVE_FLIGHT || overlay === SESSION_OVERLAYS.NONE) return false;
    return transition(phase, SESSION_OVERLAYS.NONE, 'resume_flight');
  }

  function openControls() {
    if (phase !== SESSION_PHASES.ACTIVE_FLIGHT || overlay !== SESSION_OVERLAYS.PAUSE) return false;
    return transition(phase, SESSION_OVERLAYS.CONTROLS, 'open_controls');
  }

  function closeControls() {
    if (overlay !== SESSION_OVERLAYS.CONTROLS) return false;
    return transition(phase, SESSION_OVERLAYS.PAUSE, 'close_controls');
  }

  function toggleManual(forceOpen = null) {
    if (phase !== SESSION_PHASES.ACTIVE_FLIGHT || overlay === SESSION_OVERLAYS.DRYDOCK) return false;
    const isCurrentlyOpen = overlay === SESSION_OVERLAYS.MANUAL;
    const nextOpen = forceOpen !== null ? Boolean(forceOpen) : !isCurrentlyOpen;
    const nextOverlay = nextOpen ? SESSION_OVERLAYS.MANUAL : SESSION_OVERLAYS.NONE;
    if (overlay === nextOverlay) return false;
    return transition(phase, nextOverlay, nextOpen ? 'open_manual' : 'close_manual');
  }

  function handleEscape() {
    if (phase !== SESSION_PHASES.ACTIVE_FLIGHT) return 'ignored';
    if (overlay === SESSION_OVERLAYS.CONTROLS) {
      closeControls();
      return 'close_controls';
    }
    if (overlay === SESSION_OVERLAYS.MANUAL) {
      toggleManual(false);
      return 'close_manual';
    }
    if (overlay === SESSION_OVERLAYS.DRYDOCK) {
      closeDrydock();
      return 'close_drydock';
    }
    if (overlay === SESSION_OVERLAYS.PAUSE) {
      resumeFlight();
      return 'resume_flight';
    }
    openPause();
    return 'open_pause';
  }

  const getPhase = () => phase;
  const getOverlay = () => overlay;
  const isBootSequence = () => phase === SESSION_PHASES.BOOT_BLACKOUT || phase === SESSION_PHASES.ORION_REBOOT;
  const isDockShowcase = () => phase === SESSION_PHASES.DOCKSIDE_ORBIT;
  const isLaunching = () => phase === SESSION_PHASES.LAUNCH_TRANSITION;
  const isInSortie = () => phase === SESSION_PHASES.ACTIVE_FLIGHT;
  const isFlightActive = () => phase === SESSION_PHASES.ACTIVE_FLIGHT && overlay === SESSION_OVERLAYS.NONE;
  const isDrydockOpen = () => phase === SESSION_PHASES.ACTIVE_FLIGHT && overlay === SESSION_OVERLAYS.DRYDOCK;
  const isPauseOpen = () =>
    phase === SESSION_PHASES.ACTIVE_FLIGHT && (overlay === SESSION_OVERLAYS.PAUSE || overlay === SESSION_OVERLAYS.CONTROLS);
  const isControlsOpen = () => phase === SESSION_PHASES.ACTIVE_FLIGHT && overlay === SESSION_OVERLAYS.CONTROLS;
  const isManualOpen = () => phase === SESSION_PHASES.ACTIVE_FLIGHT && overlay === SESSION_OVERLAYS.MANUAL;
  const shouldDuckAudio = () => phase === SESSION_PHASES.ACTIVE_FLIGHT && overlay !== SESSION_OVERLAYS.NONE;
  const getCameraStageMode = () => (isDrydockOpen() ? 'DRYDOCK_INSPECT' : phase);

  return {
    subscribe,
    resetBoot,
    enterOrionReboot,
    enterDocksideOrbit,
    beginLaunch,
    completeLaunch,
    abortToHangar,
    openDrydock,
    closeDrydock,
    openPause,
    resumeFlight,
    openControls,
    closeControls,
    toggleManual,
    handleEscape,
    getPhase,
    getOverlay,
    isBootSequence,
    isDockShowcase,
    isLaunching,
    isInSortie,
    isFlightActive,
    isDrydockOpen,
    isPauseOpen,
    isControlsOpen,
    isManualOpen,
    shouldDuckAudio,
    getCameraStageMode
  };
}

export const sessionMode = createSessionMode();
