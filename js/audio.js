(() => {
  'use strict';

  const MC = (window.MagneticClimber = window.MagneticClimber || {});

  /**
   * Procedural Web Audio sound engine for Magnetic Climber.
   * Requires zero external audio files.
   */
  class SoundEngine {
    constructor(muted = false) {
      this.ctx = null;
      this.muted = Boolean(muted);
    }

    unlock() {
      if (this.muted) return;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    setMuted(flag) {
      this.muted = Boolean(flag);
      if (!this.muted) this.unlock();
    }

    _tone(type, freqStart, freqEnd, duration, gainVal, delay = 0) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainVal, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    jump(isWall = false) {
      this._tone('triangle', isWall ? 220 : 175, isWall ? 520 : 410, 0.13, 0.11);
      this._tone('sine', isWall ? 340 : 250, isWall ? 660 : 500, 0.09, 0.05);
    }

    flip(polarity) {
      if (polarity === 'N') {
        this._tone('square', 280, 420, 0.065, 0.045);
        this._tone('sine', 520, 660, 0.07, 0.04);
      } else {
        this._tone('square', 390, 260, 0.065, 0.045);
        this._tone('sine', 640, 480, 0.07, 0.04);
      }
    }

    cling() {
      this._tone('triangle', 190, 95, 0.075, 0.09);
      this._tone('sine', 820, 540, 0.06, 0.035);
    }

    repulse(combo = 1, isBoost = false) {
      const pitch = 1 + Math.min(combo - 1, 8) * 0.07;
      this._tone('sawtooth', (isBoost ? 140 : 165) * pitch, (isBoost ? 640 : 440) * pitch, isBoost ? 0.24 : 0.17, 0.085);
      this._tone('triangle', 110 * pitch, 55, 0.16, 0.14);
      this._tone('sine', 420 * pitch, (isBoost ? 1240 : 880) * pitch, isBoost ? 0.22 : 0.14, 0.06);
    }

    collect(combo = 1) {
      const base = 523.25 * Math.pow(1.06, Math.min(combo - 1, 12));
      this._tone('sine', base, base * 1.15, 0.11, 0.085);
      this._tone('triangle', base * 1.5, base * 1.6, 0.14, 0.055, 0.04);
    }

    surge() {
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((n, i) => {
        this._tone('triangle', n, n * 1.04, 0.28, 0.07, i * 0.055);
      });
    }

    shieldBreak() {
      this._tone('sawtooth', 420, 120, 0.28, 0.09);
      this._tone('square', 680, 220, 0.18, 0.05);
    }

    pulseWarn() {
      this._tone('sine', 740, 740, 0.045, 0.018);
    }

    zoneUp() {
      this._tone('triangle', 392, 523.25, 0.22, 0.065);
      this._tone('sine', 587.33, 783.99, 0.28, 0.055, 0.09);
    }

    gameOver() {
      this._tone('sawtooth', 260, 72, 0.45, 0.11);
      this._tone('triangle', 190, 52, 0.52, 0.12, 0.08);
    }
  }

  MC.SoundEngine = SoundEngine;
})();
