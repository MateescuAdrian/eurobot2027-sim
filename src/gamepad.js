/**
 * GamepadInput — Standard Gamepad API handler for CAMELOT 2027 AAA
 * Supports Xbox, DualSense / DualShock, Switch Pro, and generic XInput/HID controllers.
 *
 * Sign conventions returned by poll():
 *   fwd       : [-1, +1]  (+1 = stick up / forward, -1 = stick down / reverse)
 *   str       : [-1, +1]  (-1 = stick left, +1 = stick right)
 *   rot       : [-1, +1]  (-1 = right stick left, +1 = right stick right)
 *   liftDelta : [-1, +1]  (+1 = RT/RB lift up, -1 = LT/LB lower)
 *   flipDelta : [-1, +1]  (+1 = Y/D-Pad Up, -1 = X/D-Pad Down)
 *   *Pressed  : boolean edge-triggered on button press
 */

const DEADZONE = 0.14;

/** Smooth cubic response curve (fine low-end precision, full top-end authority). */
function cubicCurve(t) {
  const c = Math.max(0, Math.min(1, t));
  return 0.25 * c + 0.75 * c * c * c;
}

function applyRadialDeadzone(x, y, deadzone = DEADZONE) {
  const mag = Math.hypot(x, y);
  if (mag <= deadzone) return { x: 0, y: 0 };
  const norm = Math.min(1, (mag - deadzone) / (1 - deadzone));
  const scaled = cubicCurve(norm);
  const ratio = scaled / mag;
  return { x: x * ratio, y: y * ratio };
}

function applyAxisDeadzone(v, deadzone = DEADZONE) {
  const abs = Math.abs(v);
  if (abs <= deadzone) return 0;
  const norm = Math.min(1, (abs - deadzone) / (1 - deadzone));
  return Math.sign(v) * cubicCurve(norm);
}

function friendlyLabel(id = '') {
  const lower = id.toLowerCase();
  if (lower.includes('dualsense') || lower.includes('054c')) {
    if (lower.includes('0ce6') || lower.includes('dualsense')) return 'DualSense';
    return 'PlayStation';
  }
  if (lower.includes('xbox') || lower.includes('045e') || lower.includes('xinput')) {
    return 'Xbox';
  }
  if (
    lower.includes('switch') ||
    lower.includes('pro controller') ||
    lower.includes('nintendo') ||
    lower.includes('057e')
  ) {
    return 'Switch Pro';
  }
  if (lower.includes('8bitdo')) return '8BitDo';
  const cleaned = id.split('(')[0].trim();
  return cleaned ? cleaned.slice(0, 18) : 'Gamepad';
}

function isBtnDown(gp, index) {
  const b = gp.buttons?.[index];
  return Boolean(b && (b.pressed || b.value > 0.5));
}

function btnValue(gp, index) {
  const b = gp.buttons?.[index];
  if (!b) return 0;
  return typeof b.value === 'number' ? b.value : b.pressed ? 1 : 0;
}

export class GamepadInput {
  constructor() {
    this._activeIndex = null;
    this._prevButtons = new Map();
    this._onConnected = (e) => {
      if (this._activeIndex === null) {
        this._activeIndex = e.gamepad.index;
      }
    };
    this._onDisconnected = (e) => {
      if (this._activeIndex === e.gamepad.index) {
        this._activeIndex = null;
        this._prevButtons.clear();
      }
    };

    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('gamepadconnected', this._onConnected);
      window.addEventListener('gamepaddisconnected', this._onDisconnected);
    }
  }

  _getGamepad() {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }
    const pads = navigator.getGamepads();
    if (!pads) return null;

    if (this._activeIndex !== null && pads[this._activeIndex]?.connected) {
      return pads[this._activeIndex];
    }

    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected) {
        this._activeIndex = p.index;
        return p;
      }
    }

    this._activeIndex = null;
    return null;
  }

  _edge(gp, index) {
    const down = isBtnDown(gp, index);
    const prev = this._prevButtons.get(index) || false;
    this._prevButtons.set(index, down);
    return down && !prev;
  }

  poll() {
    const gp = this._getGamepad();
    if (!gp) {
      return {
        connected: false,
        id: '',
        label: '',
        fwd: 0,
        str: 0,
        rot: 0,
        liftDelta: 0,
        flipDelta: 0,
        vacPressed: false,
        resetPressed: false,
        pausePressed: false,
        spawnPressed: false,
        camPressed: false
      };
    }

    // Left stick: drive / strafe (radial deadzone + cubic curve)
    const lx = gp.axes?.[0] ?? 0;
    const ly = gp.axes?.[1] ?? 0;
    const left = applyRadialDeadzone(lx, ly, DEADZONE);
    const str = left.x;
    const fwd = -left.y;

    // Right stick X: rotate
    const rx = gp.axes?.[2] ?? 0;
    const rot = applyAxisDeadzone(rx, DEADZONE);

    // Triggers (RT=7 up, LT=6 down) and bumpers (RB=5 up, LB=4 down)
    const rt = applyAxisDeadzone(btnValue(gp, 7), 0.06);
    const lt = applyAxisDeadzone(btnValue(gp, 6), 0.06);
    const rb = isBtnDown(gp, 5) ? 1 : 0;
    const lb = isBtnDown(gp, 4) ? 1 : 0;
    const liftDelta = Math.max(-1, Math.min(1, rt - lt + (rb - lb)));

    // Flip plaque: Y/Triangle (3) or D-Pad Up (12) = +1; X/Square (2) or D-Pad Down (13) = -1
    const flipUp = isBtnDown(gp, 3) || isBtnDown(gp, 12) ? 1 : 0;
    const flipDown = isBtnDown(gp, 2) || isBtnDown(gp, 13) ? 1 : 0;
    const flipDelta = flipUp - flipDown;

    // Edge-triggered actions
    const vacPressed = this._edge(gp, 0);     // A / Cross
    const resetPressed = this._edge(gp, 1);   // B / Circle
    const camPressed = this._edge(gp, 8);     // Select / Share / Minus
    const pausePressed = this._edge(gp, 9);   // Start / Options / Plus
    const l3Pressed = this._edge(gp, 10);     // L3
    const r3Pressed = this._edge(gp, 11);     // R3
    const spawnPressed = l3Pressed || r3Pressed;

    return {
      connected: true,
      id: gp.id || '',
      label: friendlyLabel(gp.id || ''),
      fwd,
      str,
      rot,
      liftDelta,
      flipDelta,
      vacPressed,
      resetPressed,
      pausePressed,
      spawnPressed,
      camPressed
    };
  }

  rumble(weak = 0.5, strong = 0.5, ms = 120) {
    try {
      const gp = this._getGamepad();
      const actuator = gp?.vibrationActuator;
      if (!actuator || typeof actuator.playEffect !== 'function') return;
      const weakMagnitude = Math.max(0, Math.min(1, weak));
      const strongMagnitude = Math.max(0, Math.min(1, strong));
      const duration = Math.max(10, Math.min(2000, ms));
      const promise = actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration,
        weakMagnitude,
        strongMagnitude
      });
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {});
      }
    } catch {
      // Safely ignore unsupported browsers / devices
    }
  }

  dispose() {
    if (typeof window !== 'undefined' && window.removeEventListener) {
      window.removeEventListener('gamepadconnected', this._onConnected);
      window.removeEventListener('gamepaddisconnected', this._onDisconnected);
    }
    this._prevButtons.clear();
  }
}
