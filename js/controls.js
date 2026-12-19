export class InputController {
  constructor(callbacks) {
    this.cb = callbacks;
    this.moveX = 0;
    this.moveY = 0;
    this.firing = false;
    this.ads = false;
    this.crouching = false;

    this.keys = {};
    this.joyTouchId = null;
    this.aimTouchId = null;
    this.aimLastX = 0;
    this.aimLastY = 0;
    this.fireRightTouchId = null;
    this.fireRightLastX = 0;
    this.fireRightLastY = 0;

    this.joyBase = document.getElementById('joy-base');
    this.joyKnob = document.getElementById('joy-knob');
    this.joyZone = document.getElementById('joy-zone');
    this.aimZone = document.getElementById('aim-zone');
    this.btnFireR = document.getElementById('btn-fire-right');
    this.btnFireL = document.getElementById('btn-fire-left');
    this.btnAds = document.getElementById('btn-ads');
    this.btnReload = document.getElementById('btn-reload');
    this.btnJump = document.getElementById('btn-jump');
    this.btnCrouch = document.getElementById('btn-crouch');

    this._bindTouch();
    this._bindDesktop();
  }

  _bindTouch() {
    const maxR = 42;

    this.joyZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this.joyTouchId !== null) return;
      const t = e.changedTouches[0];
      this.joyTouchId = t.identifier;
      this._updateJoystick(t.clientX, t.clientY, maxR);
    }, { passive: false });

    this.joyZone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === this.joyTouchId) {
          this._updateJoystick(t.clientX, t.clientY, maxR);
        }
      }
    }, { passive: false });

    const endJoy = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joyTouchId) {
          this.joyTouchId = null;
          this.moveX = 0;
          this.moveY = 0;
          this.joyKnob.style.transform = 'translate(0px, 0px)';
        }
      }
    };
    this.joyZone.addEventListener('touchend', endJoy);
    this.joyZone.addEventListener('touchcancel', endJoy);

    // Swipe Aim Zone
    this.aimZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this.aimTouchId !== null) return;
      const t = e.changedTouches[0];
      this.aimTouchId = t.identifier;
      this.aimLastX = t.clientX;
      this.aimLastY = t.clientY;
    }, { passive: false });

    this.aimZone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === this.aimTouchId) {
          const dx = t.clientX - this.aimLastX;
          const dy = t.clientY - this.aimLastY;
          this.aimLastX = t.clientX;
          this.aimLastY = t.clientY;
          this.cb.onLook(dx, dy);
        }
      }
    }, { passive: false });

    const endAim = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.aimTouchId) this.aimTouchId = null;
      }
    };
    this.aimZone.addEventListener('touchend', endAim);
    this.aimZone.addEventListener('touchcancel', endAim);

    // Right Fire Button (also allows drag-to-aim while firing!)
    this.btnFireR.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const t = e.changedTouches[0];
      this.fireRightTouchId = t.identifier;
      this.fireRightLastX = t.clientX;
      this.fireRightLastY = t.clientY;
      this.firing = true;
      this.btnFireR.classList.add('active');
      this.cb.onTriggerPress();
    }, { passive: false });

    this.btnFireR.addEventListener('touchmove', (e) => {
      e.preventDefault();
      e.stopPropagation();
      for (const t of e.changedTouches) {
        if (t.identifier === this.fireRightTouchId) {
          const dx = t.clientX - this.fireRightLastX;
          const dy = t.clientY - this.fireRightLastY;
          this.fireRightLastX = t.clientX;
          this.fireRightLastY = t.clientY;
          this.cb.onLook(dx, dy);
        }
      }
    }, { passive: false });

    const endFireR = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.fireRightTouchId) {
          this.fireRightTouchId = null;
          this.firing = false;
          this.btnFireR.classList.remove('active');
        }
      }
    };
    this.btnFireR.addEventListener('touchend', endFireR);
    this.btnFireR.addEventListener('touchcancel', endFireR);

    // Left Fire Button (for 3-finger claw)
    this.btnFireL.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.firing = true;
      this.btnFireL.classList.add('active');
      this.cb.onTriggerPress();
    }, { passive: false });
    const endFireL = () => {
      this.firing = false;
      this.btnFireL.classList.remove('active');
    };
    this.btnFireL.addEventListener('touchend', endFireL);
    this.btnFireL.addEventListener('touchcancel', endFireL);

    // Toggle ADS
    this.btnAds.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.ads = !this.ads;
      this.btnAds.classList.toggle('active', this.ads);
    }, { passive: false });

    // Reload / Jump / Crouch
    this.btnReload.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.cb.onReload();
    }, { passive: false });

    this.btnJump.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.cb.onJump();
    }, { passive: false });

    this.btnCrouch.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.crouching = !this.crouching;
      this.btnCrouch.classList.toggle('active', this.crouching);
    }, { passive: false });
  }

  _updateJoystick(cx, cy, maxR) {
    const rect = this.joyBase.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    let dx = cx - centerX;
    let dy = cy - centerY;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    this.joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    this.moveX = dx / maxR;
    this.moveY = -dy / maxR; // forward positive
  }

  _bindDesktop() {
    const canvas = document.getElementById('game-canvas');
    canvas.addEventListener('click', () => {
      if (this.cb.isRunning() && document.pointerLockElement !== canvas && !('ontouchstart' in window)) {
        canvas.requestPointerLock?.();
      }
    });

    this._onKeyDown = (e) => {
      this.keys[e.code] = true;
      if (e.code === 'KeyR') this.cb.onReload();
      if (e.code === 'Space') this.cb.onJump();
      if (e.code === 'KeyC') {
        this.crouching = !this.crouching;
        this.btnCrouch.classList.toggle('active', this.crouching);
      }
      if (e.code === 'Digit1') this.cb.onSwitchSlot(0);
      if (e.code === 'Digit2') this.cb.onSwitchSlot(1);
      if (e.code === 'Digit3') this.cb.onSwitchSlot(2);
    };

    this._onKeyUp = (e) => { this.keys[e.code] = false; };

    this._onMouseMove = (e) => {
      if (document.pointerLockElement === canvas) {
        this.cb.onLook(e.movementX * 0.55, e.movementY * 0.55);
      }
    };

    this._onMouseDown = (e) => {
      if (document.pointerLockElement !== canvas) return;
      if (e.button === 0) {
        this.firing = true;
        this.cb.onTriggerPress();
      } else if (e.button === 2) {
        this.ads = !this.ads;
        this.btnAds.classList.toggle('active', this.ads);
      }
    };

    this._onMouseUp = (e) => {
      if (e.button === 0) this.firing = false;
    };

    this._onCtx = (e) => e.preventDefault();

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    canvas.addEventListener('contextmenu', this._onCtx);
  }

  getMoveVector() {
    let x = this.moveX;
    let y = this.moveY;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) y += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) y -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) x += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) x -= 1;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }

  resetAds() {
    this.ads = false;
    this.btnAds.classList.remove('active');
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
  }
}
