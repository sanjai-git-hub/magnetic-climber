(() => {
  'use strict';

  const MC = (window.MagneticClimber = window.MagneticClimber || {});

  /**
   * Unified keyboard, pointer, and touch input controller.
   * Tracks distinct key press (edge), hold (continuous), and release (edge)
   * states, handles multi-key overlap safely, and prevents browser scrolling
   * on navigation/game keys.
   */
  class InputController {
    constructor(config, canvas, touchButtons, callbacks) {
      this.cfg = config.controls;
      this.playerCfg = config.player;
      this.canvas = canvas;
      this.touchButtons = touchButtons || {};
      this.cb = callbacks || {};

      // Raw key tracking sets
      this.heldKeys = new Set();
      this.justPressedKeys = new Set();
      this.justReleasedKeys = new Set();

      // Touch virtual flags (combined with keyboard in _syncDerivedState)
      this._touch = {
        left: false,
        right: false,
        jump: false,
        attract: false,
      };

      // Action-level edge tracking
      this.actionPressed = new Set();
      this.actionReleased = new Set();

      this.state = {
        left: false,
        right: false,
        up: false,
        down: false,
        jumpHeld: false,
        attractHeld: false,
        jumpBuffer: 0,
        flipBuffer: 0,
        usedMove: false,
        usedJump: false,
        usedAttract: false,
        usedFlip: false,
      };

      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onKeyUp = this._handleKeyUp.bind(this);
      this._onBlur = this.clearHeld.bind(this);
      this._onCanvasPointerDown = this._handleCanvasPointerDown.bind(this);
    }

    attach() {
      window.addEventListener('keydown', this._onKeyDown, { passive: false });
      window.addEventListener('keyup', this._onKeyUp, { passive: false });
      window.addEventListener('blur', this._onBlur);
      if (this.canvas) {
        this.canvas.addEventListener('pointerdown', this._onCanvasPointerDown);
      }

      this._bindTouch(
        this.touchButtons.left,
        () => {
          this._touch.left = true;
          this.actionPressed.add('LEFT');
          this._syncDerivedState();
        },
        () => {
          this._touch.left = false;
          this.actionReleased.add('LEFT');
          this._syncDerivedState();
        }
      );

      this._bindTouch(
        this.touchButtons.right,
        () => {
          this._touch.right = true;
          this.actionPressed.add('RIGHT');
          this._syncDerivedState();
        },
        () => {
          this._touch.right = false;
          this.actionReleased.add('RIGHT');
          this._syncDerivedState();
        }
      );

      this._bindTouch(
        this.touchButtons.jump,
        () => {
          this._touch.jump = true;
          this.actionPressed.add('JUMP');
          this.state.jumpBuffer = this.playerCfg.JUMP_BUFFER;
          this._syncDerivedState();
        },
        () => {
          this._touch.jump = false;
          this.actionReleased.add('JUMP');
          this._syncDerivedState();
        }
      );

      this._bindTouch(this.touchButtons.flip, () => {
        this.actionPressed.add('FLIP');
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

    // -------------------------------------------------------------------------
    // Public Query API (Press / Hold / Release)
    // -------------------------------------------------------------------------
    isKeyDown(code) {
      return this.heldKeys.has(code);
    }

    wasKeyPressed(code) {
      return this.justPressedKeys.has(code);
    }

    wasKeyReleased(code) {
      return this.justReleasedKeys.has(code);
    }

    isActionHeld(action) {
      switch (action) {
        case 'LEFT': return this.state.left;
        case 'RIGHT': return this.state.right;
        case 'UP': return this.state.up;
        case 'DOWN': return this.state.down;
        case 'JUMP': return this.state.jumpHeld;
        case 'ATTRACT': return this.state.attractHeld;
        default: return false;
      }
    }

    wasActionPressed(action) {
      return this.actionPressed.has(action);
    }

    wasActionReleased(action) {
      return this.actionReleased.has(action);
    }

    /**
     * Clears single-frame press and release edge flags.
     * Should be called at the end of each rendered frame.
     */
    endFrame() {
      this.justPressedKeys.clear();
      this.justReleasedKeys.clear();
      this.actionPressed.clear();
      this.actionReleased.clear();
    }

    resetProgressFlags() {
      this.state.usedMove = false;
      this.state.usedJump = false;
      this.state.usedAttract = false;
      this.state.usedFlip = false;
      this.state.jumpBuffer = 0;
      this.state.flipBuffer = 0;
    }

    clearHeld() {
      const prev = {
        left: this.state.left,
        right: this.state.right,
        up: this.state.up,
        down: this.state.down,
        jumpHeld: this.state.jumpHeld,
        attractHeld: this.state.attractHeld,
      };
      for (const code of this.heldKeys) {
        this.justReleasedKeys.add(code);
      }
      this.heldKeys.clear();
      this._touch.left = false;
      this._touch.right = false;
      this._touch.jump = false;
      this._touch.attract = false;
      this._syncDerivedState();
      this._recordActionReleases(prev);
    }

    getDebugSnapshot() {
      return {
        heldKeys: [...this.heldKeys],
        pressedThisFrame: [...this.justPressedKeys],
        releasedThisFrame: [...this.justReleasedKeys],
        actions: {
          left: this.state.left,
          right: this.state.right,
          up: this.state.up,
          down: this.state.down,
          jumpHeld: this.state.jumpHeld,
          attractHeld: this.state.attractHeld,
        },
      };
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------
    _hasAnyKey(codes) {
      if (!codes) return false;
      for (let i = 0; i < codes.length; i++) {
        if (this.heldKeys.has(codes[i])) return true;
      }
      return false;
    }

    _syncDerivedState() {
      this.state.left = this._touch.left || this._hasAnyKey(this.cfg.LEFT);
      this.state.right = this._touch.right || this._hasAnyKey(this.cfg.RIGHT);
      this.state.up = this._hasAnyKey(this.cfg.UP);
      this.state.down = this._hasAnyKey(this.cfg.DOWN);
      this.state.jumpHeld = this._touch.jump || this._hasAnyKey(this.cfg.JUMP) || this._hasAnyKey(this.cfg.UP);
      this.state.attractHeld = this._touch.attract || this._hasAnyKey(this.cfg.ATTRACT);
    }

    _isTypingTarget(target) {
      if (!target || !target.tagName) return false;
      const tag = target.tagName.toUpperCase();
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target.isContentEditable);
    }

    _preventScrollIfNeeded(e) {
      if (this.cfg.PREVENT_DEFAULT.includes(e.code) && !this._isTypingTarget(e.target)) {
        e.preventDefault();
      }
    }

    _handleCanvasPointerDown(e) {
      if (e.button !== 0) return;
      if (this.cb.onUnlockAudio) this.cb.onUnlockAudio();
      if (this.cb.getMode && this.cb.getMode() === 'playing') {
        this.actionPressed.add('FLIP');
        this.state.flipBuffer = this.playerCfg.FLIP_BUFFER;
      }
    }

    _handleKeyDown(e) {
      const code = e.code;
      this._preventScrollIfNeeded(e);
      if (this._isTypingTarget(e.target)) return;

      if (this.cb.onUnlockAudio) this.cb.onUnlockAudio();

      const isFreshPress = !e.repeat && !this.heldKeys.has(code);
      this.heldKeys.add(code);
      if (isFreshPress) {
        this.justPressedKeys.add(code);
      }

      const mode = this.cb.getMode ? this.cb.getMode() : 'title';

      if (isFreshPress && mode === 'title' && (code === 'Space' || code === 'Enter')) {
        if (this.cb.onStart) this.cb.onStart();
        this._syncDerivedState();
        return;
      }
      if (isFreshPress && mode === 'gameover' && (code === 'Space' || code === 'Enter' || this.cfg.RESTART.includes(code))) {
        if (this.cb.onStart) this.cb.onStart();
        this._syncDerivedState();
        return;
      }
      if (isFreshPress && this.cfg.MUTE.includes(code)) {
        if (this.cb.onToggleMute) this.cb.onToggleMute();
        this._syncDerivedState();
        return;
      }
      if (isFreshPress && this.cfg.PAUSE.includes(code)) {
        if ((mode === 'playing' || mode === 'paused') && this.cb.onTogglePause) {
          this.cb.onTogglePause();
        }
        this._syncDerivedState();
        return;
      }
      if (isFreshPress && this.cfg.RESTART.includes(code) && (mode === 'playing' || mode === 'paused')) {
        if (this.cb.onStart) this.cb.onStart();
        this._syncDerivedState();
        return;
      }

      this._syncDerivedState();

      if (mode !== 'playing' || !isFreshPress) return;

      if (this.cfg.LEFT.includes(code)) this.actionPressed.add('LEFT');
      if (this.cfg.RIGHT.includes(code)) this.actionPressed.add('RIGHT');
      if (this.cfg.UP.includes(code)) {
        this.actionPressed.add('UP');
        this.actionPressed.add('JUMP');
        this.state.jumpBuffer = this.playerCfg.JUMP_BUFFER;
      }
      if (this.cfg.DOWN.includes(code)) this.actionPressed.add('DOWN');
      if (this.cfg.JUMP.includes(code)) {
        this.actionPressed.add('JUMP');
        this.state.jumpBuffer = this.playerCfg.JUMP_BUFFER;
      }
      if (this.cfg.ATTRACT.includes(code)) {
        this.actionPressed.add('ATTRACT');
        this.state.usedAttract = true;
      }
      if (this.cfg.FLIP.includes(code)) {
        this.actionPressed.add('FLIP');
        this.state.flipBuffer = this.playerCfg.FLIP_BUFFER;
      }
    }

    _handleKeyUp(e) {
      const code = e.code;
      this._preventScrollIfNeeded(e);

      const wasHeld = this.heldKeys.delete(code);
      if (wasHeld) {
        this.justReleasedKeys.add(code);
      }

      const prev = {
        left: this.state.left,
        right: this.state.right,
        up: this.state.up,
        down: this.state.down,
        jumpHeld: this.state.jumpHeld,
        attractHeld: this.state.attractHeld,
      };

      this._syncDerivedState();

      this._recordActionReleases(prev);
    }

    _recordActionReleases(prev) {
      if (prev.left && !this.state.left) this.actionReleased.add('LEFT');
      if (prev.right && !this.state.right) this.actionReleased.add('RIGHT');
      if (prev.up && !this.state.up) this.actionReleased.add('UP');
      if (prev.down && !this.state.down) this.actionReleased.add('DOWN');
      if (prev.jumpHeld && !this.state.jumpHeld) this.actionReleased.add('JUMP');
      if (prev.attractHeld && !this.state.attractHeld) this.actionReleased.add('ATTRACT');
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
