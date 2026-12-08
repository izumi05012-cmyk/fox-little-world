// Bind a permission button. A separate manual button can call trigger().
export function bindShake(button, onShake, onStatus = () => {}) {
  const motion = window.DeviceMotionEvent;
  const needsPermission = typeof motion?.requestPermission === 'function';
  const coolDown = 950;
  const now = () => window.performance.now();
  let state;
  let listening = false;
  let disposed = false;
  let lastShake = -Infinity;
  let lastSample = -Infinity;
  let quietSince = null;
  let armed = true;
  let gravity = null;
  let waitForSample;

  function report(next) {
    if (disposed || state === next) return;
    state = next;
    if (button) {
      button.dataset.motionState = state;
      button.setAttribute('aria-pressed', String(state === 'enabled'));
    }
    onStatus(state);
  }

  function trigger() {
    const time = now();
    if (disposed || time - lastShake < coolDown) return false;
    lastShake = time;
    onShake();
    return true;
  }

  function hasVector(v) {
    return v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
  }

  function sample(event) {
    const time = now();
    const dt = time - lastSample;
    if (dt > 600) {
      gravity = null;
      armed = true;
      quietSince = null;
    }
    let intensity;
    if (hasVector(event.acceleration)) {
      const { x, y, z } = event.acceleration;
      intensity = Math.hypot(x, y, z);
    } else if (hasVector(event.accelerationIncludingGravity)) {
      const { x, y, z } = event.accelerationIncludingGravity;
      if (!gravity) gravity = { x, y, z };
      // Track changing orientation slowly enough to retain a quick jolt.
      const decay = Math.exp(-Math.min(dt, 150) / 230);
      gravity.x = decay * gravity.x + (1 - decay) * x;
      gravity.y = decay * gravity.y + (1 - decay) * y;
      gravity.z = decay * gravity.z + (1 - decay) * z;
      intensity = Math.hypot(x - gravity.x, y - gravity.y, z - gravity.z);
    } else {
      return;
    }
    lastSample = time;
    clearTimeout(waitForSample);
    report('enabled');
    if (intensity < 4) {
      if (quietSince === null) quietSince = time;
      if (time - quietSince >= 200) armed = true;
    } else {
      // The first peak after a quiet interval can also be the next sensor event.
      if (quietSince !== null && time - quietSince >= 200) armed = true;
      quietSince = null;
      if (armed && intensity >= 13) {
        armed = false;
        trigger();
      }
    }
  }

  function listen() {
    if (!listening) {
      window.addEventListener('devicemotion', sample, { passive: true });
      listening = true;
    }
    if (state === 'enabled') return;
    report('ready');
    clearTimeout(waitForSample);
    // Some desktop browsers expose the API without an accelerometer.
    waitForSample = setTimeout(() => report('unavailable'), 2500);
  }

  async function enable() {
    if (disposed || state === 'requesting') return;
    if (!motion && !('ondevicemotion' in window)) {
      report('unavailable');
      return;
    }
    if (needsPermission && !listening) {
      report('requesting');
      try {
        // iOS requires this call inside the click's user activation.
        const permission = await motion.requestPermission();
        if (disposed) return;
        if (permission !== 'granted') {
          report('denied');
          return;
        }
      } catch {
        report('denied');
        return;
      }
    }
    listen();
  }

  button?.addEventListener('click', enable);
  if (needsPermission) report('ready');
  else enable();

  return {
    enable,
    trigger,
    dispose() {
      disposed = true;
      button?.removeEventListener('click', enable);
      window.removeEventListener('devicemotion', sample);
      clearTimeout(waitForSample);
    }
  };
}
