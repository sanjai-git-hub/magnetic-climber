(() => {
  'use strict';

  const MC = (window.MagneticClimber = window.MagneticClimber || {});
  const { config, utils, world } = MC;
  const {
    clamp,
    lerp,
    rand,
    oppositePolarity: opp,
    closestPointOnRect,
    rectsOverlap,
    getPlateEffectivePolarity,
    loadSave,
    persistSave,
  } = utils;
  const {
    world: W_CFG,
    player: P_CFG,
    magnet: M_CFG,
    tide: T_CFG,
    colors: COLORS,
    zones: ZONES,
    storage: S_CFG,
  } = config;

  /**
   * Core game logic & fixed-timestep simulation engine.
   * Contains zero Canvas 2D drawing calls; delegates rendering to GameRenderer.
   */
  class GameEngine {
    constructor({ renderer, audio, input, uiCallbacks }) {
      this.renderer = renderer;
      this.sfx = audio;
      this.input = input;
      this.ui = uiCallbacks || {};

      this.save = loadSave(S_CFG.KEY);
      this.sfx.setMuted(this.save.muted);

      this.running = false;
      this.rafId = null;
      this.frameCount = 0;
      this.lastDelta = 0;
      this.state = this._createEmptyState();
      this._tick = this._loop.bind(this);
      this._onVisibilityChange = this._handleVisibilityChange.bind(this);
    }

    _createEmptyState() {
      return {
        mode: 'title',
        gameMode: 'endless',
        campaignLevel: 1,
        elapsedTime: 0,
        attempts: 1,
        goal: null,
        staticObstacles: [],
        movingHazards: [],
        spawnX: W_CFG.SHAFT_WIDTH / 2 - P_CFG.W / 2 - 70,
        spawnY: -P_CFG.H,
        time: 0,
        accumulator: 0,
        lastFrame: 0,
        hitstop: 0,
        shakeMag: 0,
        shakeX: 0,
        shakeY: 0,

        cameraY: -520,
        highestY: 0,
        startY: 0,
        altitude: 0,
        bonusScore: 0,
        score: 0,
        combo: 1,
        maxCombo: 1,
        comboTimer: 0,
        zoneIndex: 0,
        zoneFlash: 0,
        lastClungId: null,
        lastRepulsedId: null,

        nextPlateId: 1,
        generatedTopY: 0,
        lastAnchorX: W_CFG.SHAFT_WIDTH / 2,
        patternCount: 0,

        tideY: T_CFG.START_Y,
        tideSpeed: T_CFG.START_SPEED,
        tideGrace: T_CFG.GRACE_SECONDS,

        plates: [],
        collectibles: [],
        hazards: [],
        signs: [],
        particles: [],
        rings: [],
        floatTexts: [],
        ambientMotes: [],

        player: null,
        titleFlipTimer: 2.2,
        gameoverReason: 'Swallowed by the demagnetizer tide',
        newRecord: false,
      };
    }

    _createPlayer(x, y) {
      return {
        x,
        y,
        w: P_CFG.W,
        h: P_CFG.H,
        vx: 0,
        vy: 0,
        facing: 1,
        polarity: 'N',
        grounded: false,
        coyote: 0,
        clungPlate: null,
        clingSide: null,
        clingGrace: 0,
        flipCooldown: 0,
        squashX: 1,
        squashY: 1,
        surgeTimer: 0,
        shieldHits: 0,
        invulnTimer: 0,
        blinkTimer: 2.8,
        blinkAmt: 0,
        stepPhase: 0,
        flipFlash: 0,
        trail: [],
        cable: Array.from({ length: 6 }, (_, i) => ({ x: x + P_CFG.W / 2, y: y + i * 5 })),
        magnetTarget: null,
        magnetMode: null,
        phasePlateId: null,
        phaseTimer: 0,
      };
    }

    boot() {
      // Ensure only one requestAnimationFrame loop can ever be active
      if (this.running || this.rafId !== null) return;
      this.running = true;
      this.resetWorld('title');
      if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('visibilitychange', this._onVisibilityChange);
      }
      this.rafId = requestAnimationFrame(this._tick);
    }

    stop() {
      this.running = false;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (typeof document !== 'undefined' && document.removeEventListener) {
        document.removeEventListener('visibilitychange', this._onVisibilityChange);
      }
    }

    _handleVisibilityChange() {
      if (typeof document !== 'undefined' && !document.hidden) {
        this.state.lastFrame = 0;
        this.state.accumulator = 0;
      }
    }

    getMode() {
      return this.state.mode;
    }

    getPublicState() {
      const s = this.state;
      const vp = this.renderer.getViewport();
      return {
        mode: s.mode,
        gameMode: s.gameMode,
        campaignLevel: s.campaignLevel,
        elapsedTime: Number(s.elapsedTime.toFixed(2)),
        attempts: s.attempts,
        running: this.running,
        frameCount: this.frameCount,
        lastDelta: Number(this.lastDelta.toFixed(4)),
        altitude: s.altitude,
        score: s.score,
        combo: s.combo,
        polarity: s.player ? s.player.polarity : null,
        x: Math.round(s.player ? s.player.x : 0),
        y: Math.round(s.player ? s.player.y : 0),
        plateCount: s.plates.length,
        hazardCount: s.movingHazards.length + s.staticObstacles.length,
        canvasSize: {
          width: vp.canvasW,
          height: vp.canvasH,
          viewW: vp.viewW,
          viewH: vp.viewH,
        },
        modules: ['config', 'utils', 'audio', 'world', 'input', 'renderer', 'engine', 'main'],
      };
    }

    resetWorld(forMode = 'playing', opts = {}) {
      const prevGameMode = this.state ? this.state.gameMode : 'endless';
      const prevLevel = this.state ? this.state.campaignLevel : 1;
      const prevAttempts = this.state ? this.state.attempts : 1;

      const s = this._createEmptyState();
      s.mode = forMode;
      s.gameMode = opts.gameMode || prevGameMode || 'endless';
      s.campaignLevel = opts.campaignLevel || prevLevel || 1;
      s.attempts = opts.keepAttempts ? prevAttempts : (opts.attempts || 1);
      this.state = s;

      if (s.gameMode === 'campaign' && forMode !== 'title') {
        world.buildCampaignLevel(s, s.campaignLevel);
        s.startY = s.spawnY;
        s.highestY = s.startY;
        s.player = this._createPlayer(s.spawnX, s.spawnY);
        s.cameraY = s.spawnY - 340;
      } else {
        world.buildStarterBay(s);
        s.startY = -P_CFG.H;
        s.highestY = s.startY;
        s.player = this._createPlayer(W_CFG.SHAFT_WIDTH / 2 - P_CFG.W / 2 - 70, -P_CFG.H);
        s.cameraY = forMode === 'title' ? -520 : -340;
      }

      this.input.resetProgressFlags();
      this._initAmbientMotes();
      if (s.gameMode === 'endless') {
        this._ensureGenerated();
      }
      this._notifyHud(true);
      this._notifyOverlays();
    }

    startGame() {
      this.sfx.unlock();
      if (this.state.gameMode === 'campaign') {
        this.resetWorld('playing', { gameMode: 'campaign', campaignLevel: this.state.campaignLevel, attempts: 1 });
      } else {
        this.resetWorld('playing', { gameMode: 'endless', attempts: 1 });
      }
      if (this.ui.onShowHintBar) this.ui.onShowHintBar(true);
    }

    startEndless() {
      this.sfx.unlock();
      this.resetWorld('playing', { gameMode: 'endless', attempts: 1 });
      if (this.ui.onShowHintBar) this.ui.onShowHintBar(true);
    }

    startCampaign(levelNum = 1) {
      this.sfx.unlock();
      this.resetWorld('playing', { gameMode: 'campaign', campaignLevel: levelNum, attempts: 1 });
      if (this.ui.onShowHintBar) this.ui.onShowHintBar(true);
    }

    nextCampaignLevel() {
      this.sfx.unlock();
      const next = this.state.campaignLevel === 1 ? 2 : 1;
      this.resetWorld('playing', { gameMode: 'campaign', campaignLevel: next, attempts: 1 });
      if (this.ui.onShowHintBar) this.ui.onShowHintBar(true);
    }

    togglePause() {
      const s = this.state;
      if (s.mode === 'playing') {
        s.mode = 'paused';
        this._notifyOverlays();
      } else if (s.mode === 'paused') {
        s.mode = 'playing';
        s.lastFrame = 0;
        s.accumulator = 0;
        this._notifyOverlays();
      }
    }

    toggleMute() {
      this.save.muted = !this.save.muted;
      this.sfx.setMuted(this.save.muted);
      persistSave(S_CFG.KEY, this.save);
      this._notifyHud(true);
    }

    _notifyHud(force = false) {
      if (this.ui.onHudUpdate) {
        this.ui.onHudUpdate(this.state, this.save, force);
      }
    }

    _notifyOverlays() {
      if (this.ui.onOverlaysUpdate) {
        this.ui.onOverlaysUpdate(this.state, this.save);
      }
    }

    // -------------------------------------------------------------------------
    // Effects & Scoring Helpers
    // -------------------------------------------------------------------------
    _spawnSparks(x, y, color, count = 12, speedMin = 90, speedMax = 300, angleCenter = null, spread = Math.PI * 2) {
      for (let i = 0; i < count; i++) {
        const a = angleCenter === null ? Math.random() * Math.PI * 2 : angleCenter + (Math.random() - 0.5) * spread;
        const sp = rand(speedMin, speedMax);
        this.state.particles.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          size: rand(2, 4.8),
          life: 0,
          maxLife: rand(0.22, 0.55),
          color,
          gravity: rand(160, 420),
          shape: Math.random() < 0.35 ? 'spark' : 'square',
        });
      }
    }

    _spawnRing(x, y, color, startR = 12, endR = 96, duration = 0.32, lineWidth = 4) {
      this.state.rings.push({ x, y, color, startR, endR, duration, life: 0, lineWidth });
    }

    _spawnFloatText(x, y, text, color = '#fff', size = 15) {
      this.state.floatTexts.push({ x, y, vy: -64, text, color, size, life: 0, maxLife: 0.78 });
    }

    _addShake(amount) {
      this.state.shakeMag = Math.min(18, Math.max(this.state.shakeMag, amount));
    }

    _addCombo(amount = 1) {
      const s = this.state;
      s.combo = clamp(s.combo + amount, 1, 12);
      s.maxCombo = Math.max(s.maxCombo, s.combo);
      s.comboTimer = 3.2;
      if (this.ui.onComboPop) this.ui.onComboPop(s.combo);
    }

    _initAmbientMotes() {
      const s = this.state;
      s.ambientMotes = [];
      for (let i = 0; i < 42; i++) {
        s.ambientMotes.push({
          x: Math.random() * W_CFG.SHAFT_WIDTH,
          y: Math.random() * 1100 - 700,
          vy: rand(-18, -45),
          vx: rand(-10, 10),
          r: rand(1, 2.8),
          alpha: rand(0.18, 0.55),
          phase: Math.random() * Math.PI * 2,
        });
      }
    }

    _ensureGenerated() {
      const s = this.state;
      while (s.generatedTopY > s.cameraY - W_CFG.GEN_AHEAD_PX) {
        world.generateNextPattern(s);
      }
    }

    _pruneBelow() {
      const s = this.state;
      const cutoff = Math.max(s.cameraY + W_CFG.PRUNE_BELOW_CAM_PX, s.tideY + W_CFG.PRUNE_BELOW_TIDE_PX);
      s.plates = s.plates.filter((p) => p.y < cutoff);
      s.collectibles = s.collectibles.filter((c) => !c.collected && c.y < cutoff);
      s.hazards = s.hazards.filter((h) => h.y < cutoff);
      s.signs = s.signs.filter((sg) => sg.y < cutoff);
    }

    _triggerGameOver(reason) {
      const s = this.state;
      if (s.mode !== 'playing') return;
      s.mode = 'gameover';
      s.gameoverReason = reason;
      this.sfx.gameOver();
      this._addShake(14);
      const p = s.player;
      this._spawnSparks(p.x + p.w / 2, p.y + p.h / 2, COLORS[p.polarity], 26, 80, 380);
      this._spawnRing(p.x + p.w / 2, p.y + p.h / 2, COLORS[p.polarity], 14, 120, 0.45, 5);

      s.newRecord = s.altitude > this.save.bestAlt || s.score > this.save.bestScore;
      if (s.altitude > this.save.bestAlt) this.save.bestAlt = s.altitude;
      if (s.score > this.save.bestScore) this.save.bestScore = s.score;
      persistSave(S_CFG.KEY, this.save);

      this._notifyHud(true);
      this._notifyOverlays();
    }

    // -------------------------------------------------------------------------
    // Polarity Flip & Magnetic Impulse
    // -------------------------------------------------------------------------
    _performPolarityFlip() {
      const s = this.state;
      const p = s.player;
      if (!p || p.flipCooldown > 0) return;

      p.polarity = opp(p.polarity);
      p.flipCooldown = P_CFG.FLIP_COOLDOWN;
      p.flipFlash = 0.24;
      p.squashX = 1.18;
      p.squashY = 0.84;
      this.input.state.usedFlip = true;
      this.sfx.flip(p.polarity);

      if (this.ui.onPolarityPop) this.ui.onPolarityPop();

      const pcx = p.x + p.w / 2;
      const pcy = p.y + p.h / 2;
      this._spawnRing(pcx, pcy, COLORS[p.polarity], 10, 56, 0.22, 3);
      this._spawnSparks(pcx, pcy, COLORS[p.polarity], 8, 70, 210);

      let repulseX = 0;
      let repulseY = 0;
      let triggeredPlate = null;
      let isBooster = false;
      let strongestFactor = 0;

      for (const plate of s.plates) {
        const pol = getPlateEffectivePolarity(plate);
        if (!pol || pol !== p.polarity) continue;

        const cp = closestPointOnRect(pcx, pcy, plate);
        const dx = pcx - cp.x;
        const dy = pcy - cp.y;
        const dist = Math.hypot(dx, dy);
        const range = plate.fieldPad + 28;
        if (dist <= range) {
          const strength = 1 - clamp(dist / range, 0, 0.72);
          let nx = dist > 0.001 ? dx / dist : 0;
          let ny = dist > 0.001 ? dy / dist : -1;

          if (p.clungPlate && plate.id === p.clungPlate.id) {
            if (p.clingSide === 'left') {
              nx = -0.58;
              ny = -0.82;
            } else if (p.clingSide === 'right') {
              nx = 0.58;
              ny = -0.82;
            } else if (p.clingSide === 'top') {
              nx *= 0.25;
              ny = -1;
            } else if (p.clingSide === 'bottom') {
              nx = this.input.state.right ? 0.34 : this.input.state.left ? -0.34 : 0;
              ny = -0.94;
              p.phasePlateId = plate.id;
              p.phaseTimer = M_CFG.PHASE_DURATION;
            }
          } else {
            ny = Math.min(ny, -0.45);
            const len = Math.hypot(nx, ny) || 1;
            nx /= len;
            ny /= len;
          }

          repulseX += nx * strength;
          repulseY += ny * strength;
          if (strength > strongestFactor) {
            strongestFactor = strength;
            triggeredPlate = plate;
            isBooster = plate.kind === 'booster';
          }
        }
      }

      if (triggeredPlate) {
        const len = Math.hypot(repulseX, repulseY) || 1;
        const surgeBonus = p.surgeTimer > 0 ? 1.15 : 1;
        const boostMult = (isBooster ? M_CFG.REPULSE_BOOST_MULT : 1) * surgeBonus;
        const power = M_CFG.REPULSE_SPEED * lerp(0.84, 1.08, strongestFactor) * boostMult;

        p.vx = clamp((repulseX / len) * power * 0.78 + p.vx * 0.22, -560, 560);
        p.vy = clamp((repulseY / len) * power, -980, -340);
        p.clungPlate = null;
        p.clingSide = null;
        p.clingGrace = 0.14;
        p.grounded = false;
        p.coyote = 0;
        p.squashX = 0.72;
        p.squashY = 1.36;

        triggeredPlate.hitFlash = 1;

        if (s.lastRepulsedId !== triggeredPlate.id) {
          this._addCombo(1);
          s.bonusScore += (isBooster ? 80 : 40) * s.combo;
          s.lastRepulsedId = triggeredPlate.id;
        }

        s.hitstop = isBooster ? 0.042 : 0.026;
        this._addShake(isBooster ? 10 : 6);
        this.sfx.repulse(s.combo, isBooster);

        const burstColor = isBooster ? COLORS.gold : COLORS[p.polarity];
        this._spawnRing(pcx, pcy, burstColor, 16, isBooster ? 132 : 94, isBooster ? 0.36 : 0.28, isBooster ? 6 : 4);
        this._spawnSparks(pcx, pcy, burstColor, isBooster ? 22 : 15, 130, isBooster ? 460 : 340, Math.atan2(repulseY, repulseX), Math.PI * 0.9);
        const label = p.phaseTimer > 0
          ? 'MAG-VAULT!'
          : isBooster
            ? 'SURGE LAUNCH!'
            : s.combo >= 3
              ? `REPULSE x${s.combo}!`
              : 'REPULSE!';
        this._spawnFloatText(pcx, pcy - 28, label, burstColor, isBooster ? 18 : 15);
      } else if (p.clungPlate) {
        p.clungPlate = null;
        p.clingSide = null;
      }

      this._notifyHud();
    }

    // -------------------------------------------------------------------------
    // Subsystem Steps
    // -------------------------------------------------------------------------
    _stepPlates(dt) {
      const s = this.state;
      for (const plate of s.plates) {
        plate.prevX = plate.x;
        plate.prevY = plate.y;

        if (plate.hitFlash > 0) plate.hitFlash = Math.max(0, plate.hitFlash - dt * 3.5);

        if (plate.kind === 'shuttle') {
          plate.movePhase += plate.moveSpeed * dt;
          plate.x = plate.baseX + Math.sin(plate.movePhase) * plate.moveX;
          plate.y = plate.baseY + Math.cos(plate.movePhase * 0.5) * plate.moveY;
        }

        if (plate.kind === 'pulse') {
          plate.pulseTimer += dt;
          const remain = plate.pulsePeriod - plate.pulseTimer;
          if (remain <= 0.72 && remain > 0) {
            if (!plate.pulseWarning) {
              plate.pulseWarning = true;
              if (Math.abs(plate.y - s.player.y) < 380) this.sfx.pulseWarn();
            }
          }
          if (plate.pulseTimer >= plate.pulsePeriod) {
            plate.pulseTimer -= plate.pulsePeriod;
            plate.pulseWarning = false;
            plate.polarity = opp(plate.polarity);
            plate.hitFlash = 0.85;
            this._spawnRing(plate.x + plate.w / 2, plate.y + plate.h / 2, COLORS[plate.polarity], 10, 62, 0.25, 3);
          }
        }

        if (plate.kind === 'fragile') {
          if (plate.fragileState === 1) {
            plate.fragileTimer -= dt;
            if (plate.fragileTimer <= 0) {
              plate.fragileState = 2;
              plate.fragileTimer = 3.2;
              this._spawnSparks(plate.x + plate.w / 2, plate.y + plate.h / 2, '#b9936c', 12, 40, 180);
            }
          } else if (plate.fragileState === 2) {
            plate.fragileTimer -= dt;
            if (plate.fragileTimer <= 0) {
              plate.fragileState = 0;
              plate.hitFlash = 0.6;
            }
          }
        }

        plate.dx = plate.x - plate.prevX;
        plate.dy = plate.y - plate.prevY;
      }
    }

    _stepPlayer(dt) {
      const s = this.state;
      const p = s.player;
      const inp = this.input.state;

      if (p.flipCooldown > 0) p.flipCooldown -= dt;
      if (p.clingGrace > 0) p.clingGrace -= dt;
      if (p.flipFlash > 0) p.flipFlash -= dt;
      if (p.phaseTimer > 0) {
        p.phaseTimer = Math.max(0, p.phaseTimer - dt);
        if (p.phaseTimer <= 0) p.phasePlateId = null;
      }
      if (p.surgeTimer > 0) p.surgeTimer = Math.max(0, p.surgeTimer - dt);
      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
      if (inp.jumpBuffer > 0) inp.jumpBuffer -= dt;
      if (inp.flipBuffer > 0) inp.flipBuffer -= dt;

      p.blinkTimer -= dt;
      if (p.blinkTimer <= 0) {
        p.blinkAmt = 1;
        p.blinkTimer = rand(2.3, 4.8);
      } else if (p.blinkAmt > 0) {
        p.blinkAmt = Math.max(0, p.blinkAmt - dt * 7);
      }

      if (inp.flipBuffer > 0 && p.flipCooldown <= 0) {
        inp.flipBuffer = 0;
        this._performPolarityFlip();
      }

      if (p.clungPlate) {
        const cpPol = getPlateEffectivePolarity(p.clungPlate);
        if (!cpPol) {
          p.clungPlate = null;
          p.clingSide = null;
        } else if (cpPol === p.polarity) {
          const pcx = p.x + p.w / 2;
          const pcy = p.y + p.h / 2;
          p.vx = p.clingSide === 'left' ? -300 : p.clingSide === 'right' ? 300 : p.vx;
          p.vy = -520;
          p.clungPlate = null;
          p.clingSide = null;
          p.clingGrace = 0.14;
          this.sfx.repulse(s.combo, false);
          this._spawnRing(pcx, pcy, COLORS[p.polarity], 12, 74, 0.25, 4);
        }
      }

      const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      if (moveDir !== 0) {
        p.facing = moveDir;
        inp.usedMove = true;
      }

      p.magnetTarget = null;
      p.magnetMode = null;

      if (p.clungPlate) {
        const pl = p.clungPlate;
        p.x += pl.dx;
        p.y += pl.dy;
        p.grounded = p.clingSide === 'top';
        p.coyote = P_CFG.COYOTE_TIME;

        if (p.clingSide === 'left' || p.clingSide === 'right') {
          p.x = p.clingSide === 'left' ? pl.x - p.w : pl.x + pl.w;
          p.vy = inp.up ? -M_CFG.CLING_UP_SPEED : inp.down ? M_CFG.CLING_WALL_SLIDE * 1.6 : 0;
          p.y += p.vy * dt;
          if (p.y + p.h < pl.y + 4 || p.y > pl.y + pl.h - 4) {
            p.clungPlate = null;
            p.clingSide = null;
          } else if ((p.clingSide === 'left' && inp.left) || (p.clingSide === 'right' && inp.right)) {
            p.vx = p.clingSide === 'left' ? -210 : 210;
            p.vy = Math.min(p.vy, -140);
            p.clungPlate = null;
            p.clingSide = null;
            p.clingGrace = 0.16;
          }
          p.magnetTarget = pl;
          p.magnetMode = 'attract';
        } else if (p.clingSide === 'bottom') {
          p.vx = moveDir * M_CFG.CLING_CEIL_SPEED;
          p.x += p.vx * dt;
          p.vy = 0;
          if (p.x + p.w < pl.x + 6 || p.x > pl.x + pl.w - 6 || inp.down) {
            p.clungPlate = null;
            p.clingSide = null;
            p.clingGrace = 0.16;
          }
          p.magnetTarget = pl;
          p.magnetMode = 'attract';
        } else if (p.clingSide === 'top') {
          p.vx += moveDir * P_CFG.MOVE_ACCEL_GROUND * dt;
          p.vx = clamp(p.vx, -P_CFG.MAX_RUN_SPEED, P_CFG.MAX_RUN_SPEED);
          if (moveDir === 0) p.vx *= Math.pow(P_CFG.FRICTION_GROUND, dt * 60);
          p.x += p.vx * dt;
          if (p.x + p.w < pl.x + 2 || p.x > pl.x + pl.w - 2) {
            p.clungPlate = null;
            p.clingSide = null;
            p.grounded = false;
          }
          p.magnetTarget = pl;
          p.magnetMode = 'attract';
        }
      } else {
        const accel = p.grounded ? P_CFG.MOVE_ACCEL_GROUND : P_CFG.MOVE_ACCEL_AIR;
        if (moveDir !== 0) {
          p.vx += moveDir * accel * dt;
        } else {
          p.vx *= Math.pow(p.grounded ? P_CFG.FRICTION_GROUND : P_CFG.FRICTION_AIR, dt * 60);
          if (Math.abs(p.vx) < 4) p.vx = 0;
        }
        const speedCap = P_CFG.MAX_RUN_SPEED * (p.surgeTimer > 0 ? 1.15 : 1);
        p.vx = clamp(p.vx, -speedCap, speedCap);
        p.vy += P_CFG.GRAVITY * dt;

        const pcx = p.x + p.w / 2;
        const pcy = p.y + p.h / 2;
        let bestDist = Infinity;

        for (const plate of s.plates) {
          const pol = getPlateEffectivePolarity(plate);
          if (!pol) continue;
          const cp = closestPointOnRect(pcx, pcy, plate);
          const dx = pcx - cp.x;
          const dy = pcy - cp.y;
          const dist = Math.hypot(dx, dy);
          const activeAttract = inp.attractHeld;
          const fieldPad = plate.fieldPad * (activeAttract ? M_CFG.ACTIVE_ATTRACT_RANGE_MULT : 1);
          if (dist > fieldPad) continue;

          if (dist < bestDist) {
            bestDist = dist;
            p.magnetTarget = plate;
            p.magnetMode = pol === p.polarity ? 'repulse' : 'attract';
          }

          if (pol !== p.polarity && p.clingGrace <= 0) {
            const pullFactor = 1 - dist / fieldPad;
            const attractMult = activeAttract ? M_CFG.ACTIVE_ATTRACT_MULT : 1;
            const force = M_CFG.PULL_ACCEL * attractMult * (0.45 + 0.75 * pullFactor);
            const nx = dist > 0.001 ? -dx / dist : 0;
            const ny = dist > 0.001 ? -dy / dist : 0;
            p.vx += nx * force * dt;
            p.vy += ny * force * dt;
            if (dist < 44) {
              const dampScale = dt * 60;
              p.vx *= Math.pow(0.96, dampScale);
              p.vy *= Math.pow(0.94, dampScale);
            }
          }
        }

        p.vy = clamp(p.vy, -1000, P_CFG.MAX_FALL);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      if (inp.jumpBuffer > 0 && (p.coyote > 0 || p.clungPlate)) {
        const surgeMult = p.surgeTimer > 0 ? 1.12 : 1;
        const wasWall = p.clungPlate && (p.clingSide === 'left' || p.clingSide === 'right');
        const wasCeil = p.clungPlate && p.clingSide === 'bottom';

        if (wasWall) {
          const side = p.clingSide;
          p.vx = side === 'left' ? -360 : 360;
          p.vy = P_CFG.JUMP_VEL * 1.03 * surgeMult;
          p.facing = side === 'left' ? -1 : 1;
          p.clingGrace = 0.14;
          this.sfx.jump(true);
          this._spawnSparks(p.x + p.w / 2, p.y + p.h / 2, COLORS[p.polarity], 10, 70, 240);
        } else if (wasCeil) {
          p.vy = 140;
          p.clingGrace = 0.18;
          this.sfx.jump(true);
        } else {
          p.vy = P_CFG.JUMP_VEL * surgeMult;
          this.sfx.jump(false);
          this._spawnSparks(p.x + p.w / 2, p.y + p.h, '#dceaff', 7, 50, 150, -Math.PI / 2, Math.PI * 0.9);
        }

        p.clungPlate = null;
        p.clingSide = null;
        p.grounded = false;
        p.coyote = 0;
        inp.jumpBuffer = 0;
        inp.usedJump = true;
        p.squashX = 0.78;
        p.squashY = 1.28;
      }

      if (!inp.jumpHeld && p.vy < -220 && p.flipFlash <= 0.12) {
        p.vy *= Math.pow(P_CFG.JUMP_CUT, dt * 8);
      }

      const wallLeft = W_CFG.WALL_THICKNESS;
      const wallRight = W_CFG.SHAFT_WIDTH - W_CFG.WALL_THICKNESS;
      if (p.x < wallLeft) {
        p.x = wallLeft;
        if (p.vx < 0) p.vx = -p.vx * 0.25;
        if (p.clungPlate && p.clingSide === 'left') {
          p.clungPlate = null;
          p.clingSide = null;
        }
      } else if (p.x + p.w > wallRight) {
        p.x = wallRight - p.w;
        if (p.vx > 0) p.vx = -p.vx * 0.25;
        if (p.clungPlate && p.clingSide === 'right') {
          p.clungPlate = null;
          p.clingSide = null;
        }
      }

      const wasGrounded = p.grounded;
      if (!p.clungPlate) p.grounded = false;

      if (!p.clungPlate) {
        for (const plate of s.plates) {
          if (plate.kind === 'fragile' && plate.fragileState === 2) continue;
          if (p.phaseTimer > 0 && plate.id === p.phasePlateId) continue;
          if (!rectsOverlap(p, plate)) continue;

          const overlapLeft = p.x + p.w - plate.x;
          const overlapRight = plate.x + plate.w - p.x;
          const overlapTop = p.y + p.h - plate.y;
          const overlapBottom = plate.y + plate.h - p.y;
          const minOverlap = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom);
          const pol = getPlateEffectivePolarity(plate);

          if (minOverlap === overlapTop && p.vy >= -40) {
            p.y = plate.y - p.h;

            if (pol && pol === p.polarity) {
              const isBoost = plate.kind === 'booster';
              const bounce = (isBoost ? M_CFG.REPULSE_PAD_BOUNCE * 1.38 : M_CFG.REPULSE_PAD_BOUNCE) * (p.surgeTimer > 0 ? 1.12 : 1);
              p.vy = -bounce;
              p.grounded = false;
              p.squashX = 0.72;
              p.squashY = 1.36;
              plate.hitFlash = 1;
              this._addShake(isBoost ? 9 : 5);
              this.sfx.repulse(s.combo, isBoost);
              if (s.lastRepulsedId !== plate.id) {
                this._addCombo(1);
                s.bonusScore += (isBoost ? 75 : 35) * s.combo;
                s.lastRepulsedId = plate.id;
              }
              const c = isBoost ? COLORS.gold : COLORS[p.polarity];
              this._spawnRing(p.x + p.w / 2, plate.y, c, 14, isBoost ? 115 : 80, 0.3, 4);
              this._spawnSparks(p.x + p.w / 2, plate.y, c, isBoost ? 20 : 12, 110, 380, -Math.PI / 2, Math.PI * 0.85);
              if (isBoost) this._spawnFloatText(p.x + p.w / 2, p.y - 16, 'BOOST!', COLORS.gold, 17);
              continue;
            }

            if (!wasGrounded && p.vy > 210) {
              p.squashX = 1.24;
              p.squashY = 0.78;
              this._spawnSparks(p.x + p.w / 2, plate.y, '#cfe2fa', 5, 40, 120, -Math.PI / 2, Math.PI);
            }

            p.vy = 0;
            p.grounded = true;
            p.coyote = P_CFG.COYOTE_TIME;
            p.x += plate.dx;

            if (plate.kind === 'fragile' && plate.fragileState === 0) {
              plate.fragileState = 1;
              plate.fragileTimer = 0.58;
            }

            if (pol && pol !== p.polarity && p.clingGrace <= 0) {
              p.clungPlate = plate;
              p.clingSide = 'top';
            }
          } else if (minOverlap === overlapBottom && p.vy <= 40) {
            p.y = plate.y + plate.h;
            if (pol && pol !== p.polarity && p.clingGrace <= 0) {
              p.clungPlate = plate;
              p.clingSide = 'bottom';
              p.vy = 0;
              this.sfx.cling();
              this._spawnSparks(p.x + p.w / 2, p.y, COLORS[pol], 8, 50, 160);
              if (s.lastClungId !== plate.id) {
                s.lastClungId = plate.id;
                s.bonusScore += 20;
              }
            } else {
              p.vy = Math.max(0, p.vy);
              if (pol === p.polarity) {
                p.vy = 260;
                plate.hitFlash = 0.8;
                this._spawnRing(p.x + p.w / 2, plate.y + plate.h, COLORS[pol], 8, 52, 0.2, 3);
              }
            }
          } else if (minOverlap === overlapLeft) {
            p.x = plate.x - p.w;
            if (pol && pol !== p.polarity && p.clingGrace <= 0) {
              p.clungPlate = plate;
              p.clingSide = 'left';
              p.vx = 0;
              p.vy = 0;
              this.sfx.cling();
              this._spawnSparks(plate.x, p.y + p.h / 2, COLORS[pol], 9, 50, 170, Math.PI, Math.PI * 0.9);
              if (s.lastClungId !== plate.id) {
                s.lastClungId = plate.id;
                s.bonusScore += 20;
              }
            } else if (pol && pol === p.polarity) {
              p.vx = -310;
              p.vy = Math.min(p.vy, -190);
              plate.hitFlash = 0.7;
              this._spawnSparks(plate.x, p.y + p.h / 2, COLORS[pol], 8, 90, 220, Math.PI, Math.PI * 0.7);
            } else {
              p.vx = 0;
            }
          } else if (minOverlap === overlapRight) {
            p.x = plate.x + plate.w;
            if (pol && pol !== p.polarity && p.clingGrace <= 0) {
              p.clungPlate = plate;
              p.clingSide = 'right';
              p.vx = 0;
              p.vy = 0;
              this.sfx.cling();
              this._spawnSparks(plate.x + plate.w, p.y + p.h / 2, COLORS[pol], 9, 50, 170, 0, Math.PI * 0.9);
              if (s.lastClungId !== plate.id) {
                s.lastClungId = plate.id;
                s.bonusScore += 20;
              }
            } else if (pol && pol === p.polarity) {
              p.vx = 310;
              p.vy = Math.min(p.vy, -190);
              plate.hitFlash = 0.7;
              this._spawnSparks(plate.x + plate.w, p.y + p.h / 2, COLORS[pol], 8, 90, 220, 0, Math.PI * 0.7);
            } else {
              p.vx = 0;
            }
          }
        }
      }

      if (!p.grounded && !p.clungPlate && p.coyote > 0) {
        p.coyote = Math.max(0, p.coyote - dt);
      }

      p.squashX = lerp(p.squashX, 1, clamp(dt * 12, 0, 1));
      p.squashY = lerp(p.squashY, 1, clamp(dt * 12, 0, 1));

      if (p.grounded && Math.abs(p.vx) > 20) {
        p.stepPhase += Math.abs(p.vx) * dt * 0.055;
      }

      if (Math.hypot(p.vx, p.vy) > 430 || p.surgeTimer > 0) {
        p.trail.push({
          x: p.x + p.w / 2,
          y: p.y + p.h / 2,
          life: 0,
          maxLife: 0.24,
          color: p.surgeTimer > 0 ? COLORS.gold : COLORS[p.polarity],
        });
      }

      const headX = p.x + p.w / 2 - p.facing * 5;
      const headY = p.clingSide === 'bottom' ? p.y + p.h : p.y + 4;
      p.cable[0].x = headX;
      p.cable[0].y = headY;
      const cableDirY = p.clingSide === 'bottom' ? 1 : -1;
      for (let i = 1; i < p.cable.length; i++) {
        const prev = p.cable[i - 1];
        const curr = p.cable[i];
        curr.y += (cableDirY * 90 + 180) * dt * 0.2;
        curr.x += Math.sin(s.time * 5 + i) * 18 * dt;
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        if (dist > 5.6) {
          curr.x = prev.x + (dx / dist) * 5.6;
          curr.y = prev.y + (dy / dist) * 5.6;
        }
      }

      if (p.y < s.highestY) {
        s.highestY = p.y;
        s.altitude = Math.floor((s.startY - s.highestY) / W_CFG.PIXELS_PER_METER);
      }
      s.score = s.altitude * 10 + s.bonusScore;

      let newZone = 0;
      for (let i = ZONES.length - 1; i >= 0; i--) {
        if (s.altitude >= ZONES[i].minAlt) {
          newZone = i;
          break;
        }
      }
      if (newZone > s.zoneIndex) {
        s.zoneIndex = newZone;
        s.zoneFlash = 2.0;
        this.sfx.zoneUp();
        this._spawnFloatText(W_CFG.SHAFT_WIDTH / 2, s.cameraY + 180, ZONES[newZone].name, ZONES[newZone].accent, 22);
      }

      if (s.combo > 1) {
        s.comboTimer -= dt;
        if (s.comboTimer <= 0) s.combo = 1;
      }

      if (inp.usedMove && inp.usedJump && inp.usedFlip && this.ui.onShowHintBar) {
        this.ui.onShowHintBar(false);
      }
    }

    _stepCollectibles(dt) {
      const s = this.state;
      const p = s.player;
      const pcx = p.x + p.w / 2;
      const pcy = p.y + p.h / 2;
      const magnetRange = p.surgeTimer > 0 ? 145 : 44;

      for (const c of s.collectibles) {
        if (c.collected) continue;
        c.phase += dt * 3.4;
        c.y = c.baseY + Math.sin(c.phase) * 5;

        const dx = pcx - c.x;
        const dy = pcy - c.y;
        const dist = Math.hypot(dx, dy);

        if (dist < magnetRange && dist > 1) {
          const pull = (p.surgeTimer > 0 ? 480 : 210) * dt;
          c.x += (dx / dist) * pull;
          c.baseY += (dy / dist) * pull;
        }

        if (dist < c.r + 19) {
          c.collected = true;
          if (c.kind === 'cell') {
            this._addCombo(1);
            const pts = 50 * s.combo;
            s.bonusScore += pts;
            this.sfx.collect(s.combo);
            this._spawnSparks(c.x, c.y, COLORS.gold, 8, 60, 180);
            this._spawnFloatText(c.x, c.y - 12, `+${pts}`, COLORS.gold, 14);
          } else {
            p.surgeTimer = P_CFG.SURGE_DURATION;
            p.shieldHits = 1;
            s.bonusScore += 250;
            this._addCombo(2);
            this.sfx.surge();
            this._spawnRing(c.x, c.y, COLORS.gold, 12, 118, 0.4, 5);
            this._spawnSparks(c.x, c.y, COLORS.gold, 22, 80, 340);
            this._spawnFloatText(c.x, c.y - 20, 'SURGE SHIELD!', COLORS.gold, 18);
          }
        }
      }
    }

    _stepHazards(dt) {
      const s = this.state;
      const p = s.player;
      const pcx = p.x + p.w / 2;
      const pcy = p.y + p.h / 2;

      for (const h of s.hazards) {
        h.phase += dt * 4.5;
        h.timer = (h.timer + dt) % h.period;
        const t = h.timer / h.period;
        if (t < 0.46) h.state = 'idle';
        else if (t < 0.66) h.state = 'warn';
        else h.state = 'active';

        if (h.state === 'active' && p.invulnTimer <= 0) {
          const dist = Math.hypot(pcx - h.x, pcy - h.y);
          if (dist < h.r + 12) {
            if (p.shieldHits > 0) {
              p.shieldHits--;
              p.invulnTimer = P_CFG.INVULN_DURATION;
              p.surgeTimer = Math.min(p.surgeTimer, 0.6);
              p.vy = -440;
              p.vx = (pcx >= h.x ? 1 : -1) * 260;
              p.clungPlate = null;
              this._addShake(11);
              this.sfx.shieldBreak();
              this._spawnRing(pcx, pcy, COLORS.gold, 14, 105, 0.35, 5);
              this._spawnSparks(pcx, pcy, COLORS.gold, 20, 100, 340);
              this._spawnFloatText(pcx, pcy - 22, 'SHIELD BROKEN!', COLORS.gold, 16);
            } else {
              this._triggerGameOver('Overloaded by an arc coil');
              return;
            }
          }
        }
      }
    }

    _stepTide(dt) {
      const s = this.state;
      if (s.tideGrace > 0) {
        s.tideGrace -= dt;
        return;
      }
      const baseSpeed = T_CFG.BASE_SPEED + Math.min(s.altitude * T_CFG.ALT_SPEED_SCALE, T_CFG.MAX_BONUS_SPEED);
      const distBelow = s.tideY - s.player.y;
      const catchup = distBelow > T_CFG.RUBBER_BAND_DIST ? (distBelow - T_CFG.RUBBER_BAND_DIST) * T_CFG.RUBBER_BAND_FACTOR : 0;
      s.tideSpeed = baseSpeed + catchup;
      s.tideY -= s.tideSpeed * dt;

      if (s.player.y + s.player.h * 0.72 > s.tideY) {
        this._triggerGameOver('Swallowed by the demagnetizer tide');
      }
    }

    _stepEffects(dt) {
      const s = this.state;
      for (let i = s.particles.length - 1; i >= 0; i--) {
        const pt = s.particles[i];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          s.particles.splice(i, 1);
          continue;
        }
        pt.vy += pt.gravity * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
      }

      for (let i = s.rings.length - 1; i >= 0; i--) {
        const r = s.rings[i];
        r.life += dt;
        if (r.life >= r.duration) s.rings.splice(i, 1);
      }

      for (let i = s.floatTexts.length - 1; i >= 0; i--) {
        const ft = s.floatTexts[i];
        ft.life += dt;
        if (ft.life >= ft.maxLife) {
          s.floatTexts.splice(i, 1);
          continue;
        }
        ft.y += ft.vy * dt;
        ft.vy *= Math.pow(0.96, dt * 60);
      }

      const p = s.player;
      for (let i = p.trail.length - 1; i >= 0; i--) {
        p.trail[i].life += dt;
        if (p.trail[i].life >= p.trail[i].maxLife) p.trail.splice(i, 1);
      }

      for (const m of s.ambientMotes) {
        m.x += m.vx * dt + Math.sin(s.time + m.phase) * 8 * dt;
        m.y += m.vy * dt;
        if (m.y < s.cameraY - 450) {
          m.y = s.cameraY + 620;
          m.x = Math.random() * W_CFG.SHAFT_WIDTH;
        } else if (m.y > s.cameraY + 680) {
          m.y = s.cameraY - 420;
          m.x = Math.random() * W_CFG.SHAFT_WIDTH;
        }
      }

      if (s.shakeMag > 0.1) {
        s.shakeX = (Math.random() - 0.5) * s.shakeMag * 2;
        s.shakeY = (Math.random() - 0.5) * s.shakeMag * 2;
        s.shakeMag *= Math.pow(0.002, dt);
      } else {
        s.shakeMag = 0;
        s.shakeX = 0;
        s.shakeY = 0;
      }

      if (s.zoneFlash > 0) s.zoneFlash = Math.max(0, s.zoneFlash - dt);
    }

    _stepTitleDemo(dt) {
      const s = this.state;
      const p = s.player;
      s.time += dt;
      this._stepPlates(dt);
      this._stepEffects(dt);

      s.titleFlipTimer -= dt;
      if (s.titleFlipTimer <= 0) {
        s.titleFlipTimer = rand(1.9, 3.1);
        p.polarity = opp(p.polarity);
        p.flipFlash = 0.25;
        p.squashX = 1.15;
        p.squashY = 0.86;
        const cx = p.x + p.w / 2;
        const cy = p.y + p.h / 2;
        this._spawnRing(cx, cy, COLORS[p.polarity], 10, 56, 0.34, 3);
        this._spawnSparks(cx, cy, COLORS[p.polarity], 7, 50, 150);
      }

      p.squashX = lerp(p.squashX, 1, 1 - Math.exp(-8 * dt));
      p.squashY = lerp(p.squashY, 1, 1 - Math.exp(-8 * dt));
      if (p.flipFlash > 0) p.flipFlash = Math.max(0, p.flipFlash - dt);

      p.cable[0].x = p.x + p.w / 2 - 5;
      p.cable[0].y = p.y + 4;
      for (let i = 1; i < p.cable.length; i++) {
        const prev = p.cable[i - 1];
        const curr = p.cable[i];
        curr.y -= 18 * dt;
        curr.x += Math.sin(s.time * 3 + i * 0.7) * 26 * dt;
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d > 5.5) {
          curr.x = prev.x + (dx / d) * 5.5;
          curr.y = prev.y + (dy / d) * 5.5;
        }
      }

      const { visibleH } = this.renderer.getViewport();
      const targetCam = -visibleH * 0.78 + Math.sin(s.time * 0.45) * 14;
      s.cameraY = lerp(s.cameraY, targetCam, 1 - Math.exp(-2.5 * dt));
    }

    _stepCampaign(dt) {
      const s = this.state;
      const p = s.player;
      if (!p) return;

      // Update moving hazards (horizontal and vertical ping-pong)
      for (const h of s.movingHazards) {
        if (h.axis === 'x') {
          h.x += h.speed * h.dir * dt;
          if (h.x <= h.min) {
            h.x = h.min;
            h.dir = 1;
          } else if (h.x + h.w >= h.max) {
            h.x = h.max - h.w;
            h.dir = -1;
          }
        } else {
          h.y += h.speed * h.dir * dt;
          if (h.y <= h.min) {
            h.y = h.min;
            h.dir = 1;
          } else if (h.y + h.h >= h.max) {
            h.y = h.max - h.h;
            h.dir = -1;
          }
        }
        h.phase += dt * 6;
      }

      const failAndReset = (reason) => {
        s.attempts += 1;
        this.sfx.gameOver();
        this._addShake(10);
        this._spawnSparks(p.x + p.w / 2, p.y + p.h / 2, '#ff4d5f', 18, 60, 280);
        this._spawnFloatText(p.x + p.w / 2, p.y - 10, reason, '#ff96a1', 14);
        // Reset player to level start while preserving elapsed time and attempts
        p.x = s.spawnX;
        p.y = s.spawnY;
        p.vx = 0;
        p.vy = 0;
        p.polarity = 'N';
        p.clungPlate = null;
        p.clingSide = null;
        p.grounded = false;
        p.invulnTimer = 0.6;
        for (const h of s.movingHazards) {
          h.x = h.baseX;
          h.y = h.baseY;
          h.dir = 1;
        }
      };

      // Check fall out of campaign arena
      if (p.y > 190) {
        failAndReset('FELL — RETRY');
        return;
      }

      // Check static obstacle collisions
      for (const obs of s.staticObstacles) {
        if (rectsOverlap(p, obs)) {
          failAndReset('OBSTACLE HIT');
          return;
        }
      }

      // Check moving hazard collisions
      for (const h of s.movingHazards) {
        if (rectsOverlap(p, h)) {
          failAndReset('HAZARD HIT');
          return;
        }
      }

      // Check goal zone completion
      if (s.goal && rectsOverlap(p, s.goal)) {
        const timeBonus = Math.max(200, Math.round(1500 - s.elapsedTime * 15));
        s.bonusScore += 1000 * s.campaignLevel + timeBonus;
        s.score = s.bonusScore;
        if (s.score > this.save.bestScore) {
          this.save.bestScore = s.score;
          persistSave(S_CFG.KEY, this.save);
        }
        s.mode = 'levelcomplete';
        this.sfx.surge();
        this._spawnRing(s.goal.x + s.goal.w / 2, s.goal.y + s.goal.h / 2, '#52f7b8', 14, 130, 0.5, 5);
        this._spawnSparks(s.goal.x + s.goal.w / 2, s.goal.y + s.goal.h / 2, '#52f7b8', 28, 80, 340);
        this._notifyHud(true);
        this._notifyOverlays();
      }
    }

    _stepPlaying(dt) {
      const s = this.state;
      if (s.hitstop > 0) {
        s.hitstop = Math.max(0, s.hitstop - dt);
        return;
      }

      s.time += dt;
      s.elapsedTime += dt;
      this._stepPlates(dt);
      this._stepPlayer(dt);
      this._stepCollectibles(dt);

      if (s.gameMode === 'campaign') {
        this._stepCampaign(dt);
      } else {
        this._stepHazards(dt);
        this._stepTide(dt);
      }

      this._stepEffects(dt);

      const { visibleH } = this.renderer.getViewport();
      const lookAhead = s.player.vy < -180 ? -95 : -45;
      const targetCam = s.player.y - visibleH * 0.56 + lookAhead;
      const rate = targetCam < s.cameraY ? 8.5 : 4.2;
      s.cameraY = lerp(s.cameraY, targetCam, 1 - Math.exp(-rate * dt));

      if (s.gameMode === 'endless') {
        this._ensureGenerated();
        this._pruneBelow();
      }
      this._notifyHud();
    }

    /**
     * Advances simulation state using a clamped delta time (seconds).
     * Active gameplay runs through a fixed-timestep accumulator for smooth,
     * deterministic physics across 60Hz, 120Hz, and 144Hz+ displays.
     */
    update(deltaTime) {
      const s = this.state;
      const dt = clamp(deltaTime, 0, W_CFG.MAX_FRAME_DT);
      this.lastDelta = dt;

      if (s.mode === 'title') {
        this._stepTitleDemo(dt);
      } else if (s.mode === 'playing') {
        s.accumulator += dt;
        const maxSteps = W_CFG.MAX_SUBSTEPS || 5;
        let steps = 0;
        while (s.accumulator >= W_CFG.FIXED_DT && steps < maxSteps) {
          this._stepPlaying(W_CFG.FIXED_DT);
          s.accumulator -= W_CFG.FIXED_DT;
          steps++;
        }
        // Discard excessive backlog so slow tabs never spiral
        if (steps >= maxSteps && s.accumulator > W_CFG.FIXED_DT) {
          s.accumulator = 0;
        }
      } else if (s.mode === 'gameover') {
        this._stepEffects(dt);
      }
    }

    /**
     * Draws the current simulation snapshot without mutating game logic.
     */
    render() {
      this.renderer.render(this.state);
    }

    _loop(now) {
      this.rafId = null;
      if (!this.running) return;

      const s = this.state;
      if (!s.lastFrame) s.lastFrame = now;
      const rawDt = Math.max(0, (now - s.lastFrame) / 1000);
      s.lastFrame = now;

      this.update(rawDt);
      this.render();
      this.input.endFrame();
      this.frameCount++;

      if (this.running) {
        this.rafId = requestAnimationFrame(this._tick);
      }
    }
  }

  MC.GameEngine = GameEngine;
})();
