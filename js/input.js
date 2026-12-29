(() => {
  'use strict';

  const MC = (window.MagneticClimber = window.MagneticClimber || {});

  /**
   * Unified keyboard, pointer, and touch input controller.
   * Translates raw DOM events into buffered game input state and action callbacks.
   */
  class InputController {
    constructor(config, canvas, touchButtons, callbacks) {
      this.cfg = config.controls;
      this.playerCfg = config.player;
      this.canvas = canvas;
      this.touchButtons = touchButtons || {};
      this.cb = callbacks || {};

      this.state = {
        left: false,
        right: false,
        up: false,
        down: false,
        jumpHeld: false,
        jumpBuffer: 0,
        flipBuffer: 0,
        usedMove: false,
        usedJump: false,
        usedFlip: false,
      };

      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onKeyUp = this._handleKeyUp.bind(this);
      this._onBlur = this.clearHeld.bind(this);
      this._onCanvasPointerDown = this._handleCanvasPointerDown.bind(this);
    }

    attach() {
      window.addEventListener('keydown', this._onKeyDown, { passive: false });
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onBlur);
      if (this.canvas) {
        this.canvas.addEventListener('pointerdown', this._onCanvasPointerDown);
      }

      this._bindTouch(this.touchButtons.left, () => { this.state.left = true; }, () => { this.state.left = false; });
      this._bindTouch(this.touchButtons.right, () => { this.state.right = true; }, () => { this.state.right = false; });
      this._bindTouch(
        this.touchButtons.jump,
        () => {
          this.state.jumpBuffer = this.playerCfg.JUMP_BUFFER;
          this.state.jumpHeld = true;
        },
        () => {
          this.state.jumpHeld = false;
        }
      );
      this._bindTouch(this.touchButtons.flip, () => {
        this.state.flipBuffer = this.playerCfg.FLIP_BUFFER;
      });
    }

    detach() {
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      window.removeEventListener('blur', this._onBlur);
      if (this.canvas) {
        this.canvas.removeEventListener('pointerdown', this._onCanvasPointerDown);
      }
    }

    resetProgressFlags() {
      this.state.usedMove = false;
      this.state.usedJump = false;
      this.state.usedFlip = false;
      this.state.jumpBuffer = 0;
      this.state.flipBuffer = 0;
    }

    clearHeld() {
      this.state.left = false;
      this.state.right = false;
      this.state.up = false;
      this.state.down = false;
      this.state.jumpHeld = false;
    }

    _handleCanvasPointerDown(e) {
      if (e.button !== 0) return;
      if (this.cb.onUnlockAudio) this.cb.onUnlockAudio();
      if (this.cb.getMode && this.cb.getMode() === 'playing') {
        this.state.flipBuffer = this.playerCfg.FLIP_BUFFER;
      }
    }

    _handleKeyDown(e) {
      const code = e.code;
      if (this.cfg.PREVENT_DEFAULT.includes(code)) {
        e.preventDefault();
      }
      if (this.cb.onUnlockAudio) this.cb.onUnlockAudio();

      const mode = this.cb.getMode ? this.cb.getMode() : 'title';

      if (mode === 'title' && (code === 'Space' || code === 'Enter')) {
        if (this.cb.onStart) this.cb.onStart();
        return;
      }
      if (mode === 'gameover' && (code === 'Space' || code === 'Enter' || this.cfg.RESTART.includes(code))) {
        if (this.cb.onStart) this.cb.onStart();
        return;
      }
      if (this.cfg.MUTE.includes(code)) {
        if (this.cb.onToggleMute) this.cb.onToggleMute();
        return;
      }
      if (this.cfg.PAUSE.includes(code)) {
        if ((mode === 'playing' || mode === 'paused') && this.cb.onTogglePause) {
          this.cb.onTogglePause();
        }
        return;
      }
      if (this.cfg.RESTART.includes(code) && (mode === 'playing' || mode === 'paused')) {
        if (this.cb.onStart) this.cb.onStart();
        return;
      }

      if (mode !== 'playing') return;

      if (this.cfg.LEFT.includes(code)) this.state.left = true;
      if (this.cfg.RIGHT.includes(code)) this.state.right = true;
      if (this.cfg.DOWN.includes(code)) this.state.down = true;

      if (this.cfg.UP.includes(code)) {
        if (!e.repeat) {
          this.state.jumpBuffer = this.playerCfg.JUMP_BUFFER;
          this.state.jumpHeld = true;
        }
        this.state.up = true;
      }
      if (this.cfg.JUMP.includes(code) && !e.repeat) {
        this.state.jumpBuffer = this.playerCfg.JUMP_BUFFER;
        this.state.jumpHeld = true;
      }
      if (this.cfg.FLIP.includes(code) && !e.repeat) {
        this.state.flipBuffer = this.playerCfg.FLIP_BUFFER;
      }
    }

    _handleKeyUp(e) {
      const code = e.code;
      if (this.cfg.LEFT.includes(code)) this.state.left = false;
      if (this.cfg.RIGHT.includes(code)) this.state.right = false;
      if (this.cfg.DOWN.includes(code)) this.state.down = false;
      if (this.cfg.UP.includes(code)) {
        this.state.up = false;
        this.state.jumpHeld = false;
      }
      if (this.cfg.JUMP.includes(code)) this.state.jumpHeld = false;
    }

    _bindTouch(el, onDown, onUp) {
      if (!el) return;
      const start = (e) => {
        e.preventDefault();
        if (this.cb.onUnlockAudio) this.cb.onUnlockAudio();
        el.classList.add('pressed');
        onDown();
      };
      const end = (e) => {
        e.preventDefault();
        el.classList.remove('pressed');
        if (onUp) onUp();
      };
      el.addEventListener('pointerdown', start);
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      el.addEventListener('pointerleave', end);
    }
  }

  MC.InputController = InputController;
})();
