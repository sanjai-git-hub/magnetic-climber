(() => {
  'use strict';

  const {
    CONSTANTS: C,
    ZONES,
    COLORS,
    clamp,
    lerp,
    rand,
    opp,
    lerpColor,
    buildStarterBay,
    generateNextPattern,
  } = window.MC_WORLD;
  const SoundEngine = window.MC_SoundEngine;

  // ---------------------------------------------------------------------------
  // Geometry & Storage Helpers
  // ---------------------------------------------------------------------------
  function closestPointOnRect(px, py, rect) {
    return {
      x: clamp(px, rect.x, rect.x + rect.w),
      y: clamp(py, rect.y, rect.y + rect.h),
    };
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function loadSave() {
    try {
      const raw = localStorage.getItem(C.STORAGE_KEY);
      if (!raw) return { bestAlt: 0, bestScore: 0, muted: false };
      const parsed = JSON.parse(raw);
      return {
        bestAlt: Number(parsed.bestAlt) || 0,
        bestScore: Number(parsed.bestScore) || 0,
        muted: Boolean(parsed.muted),
      };
    } catch {
      return { bestAlt: 0, bestScore: 0, muted: false };
    }
  }

  function persistSave(save) {
    try {
      localStorage.setItem(C.STORAGE_KEY, JSON.stringify(save));
    } catch {
      // ignore storage errors
    }
  }

  // ---------------------------------------------------------------------------
  // DOM References & Core Setup
  // ---------------------------------------------------------------------------
  const shell = document.getElementById('game-shell');
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const ui = {
    hud: document.getElementById('hud'),
    altitude: document.getElementById('hud-altitude'),
    score: document.getElementById('hud-score'),
    combo: document.getElementById('hud-combo'),
    best: document.getElementById('hud-best'),
    polarityPill: document.getElementById('polarity-pill'),
    polarityText: document.getElementById('polarity-text'),
    zoneBadge: document.getElementById('zone-badge'),
    btnMute: document.getElementById('btn-mute'),
    iconSoundOn: document.getElementById('icon-sound-on'),
    iconSoundOff: document.getElementById('icon-sound-off'),
    btnPause: document.getElementById('btn-pause'),
    hintBar: document.getElementById('hint-bar'),
    overlayTitle: document.getElementById('overlay-title'),
    overlayPause: document.getElementById('overlay-pause'),
    overlayGameover: document.getElementById('overlay-gameover'),
    titleBestAlt: document.getElementById('title-best-alt'),
    titleBestScore: document.getElementById('title-best-score'),
    btnPlay: document.getElementById('btn-play'),
    btnResume: document.getElementById('btn-resume'),
    btnRestartPause: document.getElementById('btn-restart-pause'),
    btnRetry: document.getElementById('btn-retry'),
    btnMenu: document.getElementById('btn-menu'),
    goAltitude: document.getElementById('go-altitude'),
    goScore: document.getElementById('go-score'),
    goBestAlt: document.getElementById('go-best-alt'),
    goMaxCombo: document.getElementById('go-max-combo'),
    gameoverReason: document.getElementById('gameover-reason'),
    newRecordBadge: document.getElementById('new-record-badge'),
    touchControls: document.getElementById('touch-controls'),
    touchLeft: document.getElementById('touch-left'),
    touchRight: document.getElementById('touch-right'),
    touchFlip: document.getElementById('touch-flip'),
    touchJump: document.getElementById('touch-jump'),
  };

  const save = loadSave();
  const sfx = new SoundEngine(save.muted);

  let viewW = 1280;
  let viewH = 720;
  let dpr = 1;
  let worldScale = 1;
  let shaftScreenX = 0;

  const input = {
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

  const game = {
    mode: 'title',
    time: 0,
    accumulator: 0,
    lastFrame: 0,
    hitstop: 0,
    shakeMag: 0,
    shakeX: 0,
    shakeY: 0,

    cameraY: -360,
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
    lastAnchorX: C.SHAFT_WIDTH / 2,
    patternCount: 0,

    tideY: 230,
    tideSpeed: 40,
    tideGrace: 5.0,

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
  };

  function createPlayer(x, y) {
    return {
      x,
      y,
      w: C.PLAYER_W,
      h: C.PLAYER_H,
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
      cable: Array.from({ length: 6 }, (_, i) => ({ x: x + C.PLAYER_W / 2, y: y + i * 5 })),
      magnetTarget: null,
      magnetMode: null,
      phasePlateId: null,
      phaseTimer: 0,
    };
  }

  // ---------------------------------------------------------------------------
  // Effects / Juice
  // ---------------------------------------------------------------------------
  function spawnSparks(x, y, color, count = 12, speedMin = 90, speedMax = 300, angleCenter = null, spread = Math.PI * 2) {
    for (let i = 0; i < count; i++) {
      const a = angleCenter === null ? Math.random() * Math.PI * 2 : angleCenter + (Math.random() - 0.5) * spread;
      const sp = rand(speedMin, speedMax);
      game.particles.push({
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

  function spawnRing(x, y, color, startR = 12, endR = 96, duration = 0.32, lineWidth = 4) {
    game.rings.push({ x, y, color, startR, endR, duration, life: 0, lineWidth });
  }

  function spawnFloatText(x, y, text, color = '#fff', size = 15) {
    game.floatTexts.push({ x, y, vy: -64, text, color, size, life: 0, maxLife: 0.78 });
  }

  function addShake(amount) {
    game.shakeMag = Math.min(18, Math.max(game.shakeMag, amount));
  }

  function addCombo(amount = 1) {
    game.combo = clamp(game.combo + amount, 1, 12);
    game.maxCombo = Math.max(game.maxCombo, game.combo);
    game.comboTimer = 3.2;
    ui.combo.textContent = `x${game.combo}`;
    ui.combo.classList.remove('hidden');
    ui.combo.style.animation = 'none';
    void ui.combo.offsetWidth;
    ui.combo.style.animation = '';
  }

  function initAmbientMotes() {
    game.ambientMotes = [];
    for (let i = 0; i < 42; i++) {
      game.ambientMotes.push({
        x: Math.random() * C.SHAFT_WIDTH,
        y: Math.random() * 1100 - 700,
        vy: rand(-18, -45),
        vx: rand(-10, 10),
        r: rand(1, 2.8),
        alpha: rand(0.18, 0.55),
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  function ensureGenerated() {
    while (game.generatedTopY > game.cameraY - 1100) {
      generateNextPattern(game);
    }
  }

  function pruneBelow() {
    const cutoff = Math.max(game.cameraY + 1150, game.tideY + 260);
    game.plates = game.plates.filter((p) => p.y < cutoff);
    game.collectibles = game.collectibles.filter((c) => !c.collected && c.y < cutoff);
    game.hazards = game.hazards.filter((h) => h.y < cutoff);
    game.signs = game.signs.filter((s) => s.y < cutoff);
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------
  function resetWorld(forMode = 'playing') {
    game.mode = forMode;
    game.time = 0;
    game.hitstop = 0;
    game.shakeMag = 0;
    game.nextPlateId = 1;
    game.plates = [];
    game.collectibles = [];
    game.hazards = [];
    game.signs = [];
    game.particles = [];
    game.rings = [];
    game.floatTexts = [];
    game.patternCount = 0;

    buildStarterBay(game);
    game.startY = -C.PLAYER_H;
    game.highestY = game.startY;
    game.altitude = 0;
    game.bonusScore = 0;
    game.score = 0;
    game.combo = 1;
    game.maxCombo = 1;
    game.comboTimer = 0;
    game.zoneIndex = 0;
    game.zoneFlash = 0;
    game.lastClungId = null;
    game.lastRepulsedId = null;

    game.player = createPlayer(C.SHAFT_WIDTH / 2 - C.PLAYER_W / 2 - 70, -C.PLAYER_H);
    game.cameraY = forMode === 'title' ? -520 : -340;
    game.tideY = 230;
    game.tideSpeed = 38;
    game.tideGrace = 5.0;

    input.usedMove = false;
    input.usedJump = false;
    input.usedFlip = false;
    input.jumpBuffer = 0;
    input.flipBuffer = 0;

    initAmbientMotes();
    ensureGenerated();
    syncHUD(true);
    updateOverlays();
  }

  function startGame() {
    sfx.unlock();
    resetWorld('playing');
    ui.hintBar.classList.remove('faded');
  }

  function togglePause() {
    if (game.mode === 'playing') {
      game.mode = 'paused';
      updateOverlays();
    } else if (game.mode === 'paused') {
      game.mode = 'playing';
      game.lastFrame = performance.now();
      updateOverlays();
    }
  }

  function triggerGameOver(reason) {
    if (game.mode !== 'playing') return;
    game.mode = 'gameover';
    game.gameoverReason = reason;
    sfx.gameOver();
    addShake(14);
    const p = game.player;
    spawnSparks(p.x + p.w / 2, p.y + p.h / 2, COLORS[p.polarity], 26, 80, 380);
    spawnRing(p.x + p.w / 2, p.y + p.h / 2, COLORS[p.polarity], 14, 120, 0.45, 5);

    const newRecord = game.altitude > save.bestAlt || game.score > save.bestScore;
    if (game.altitude > save.bestAlt) save.bestAlt = game.altitude;
    if (game.score > save.bestScore) save.bestScore = game.score;
    persistSave(save);

    ui.goAltitude.textContent = `${game.altitude}m`;
    ui.goScore.textContent = game.score.toLocaleString();
    ui.goBestAlt.textContent = `${save.bestAlt}m`;
    ui.goMaxCombo.textContent = `x${game.maxCombo}`;
    ui.gameoverReason.textContent = reason;
    ui.newRecordBadge.classList.toggle('hidden', !newRecord || (game.altitude === 0 && game.score === 0));
    syncHUD(true);
    updateOverlays();
  }

  function updateOverlays() {
    ui.overlayTitle.classList.toggle('hidden', game.mode !== 'title');
    ui.overlayPause.classList.toggle('hidden', game.mode !== 'paused');
    ui.overlayGameover.classList.toggle('hidden', game.mode !== 'gameover');
    ui.hud.classList.toggle('hidden', game.mode === 'title');
    ui.hintBar.classList.toggle('hidden', game.mode !== 'playing');
    ui.titleBestAlt.textContent = `${save.bestAlt}m`;
    ui.titleBestScore.textContent = save.bestScore.toLocaleString();

    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    ui.touchControls.classList.toggle('hidden', !isTouch || game.mode !== 'playing');
  }

  function syncHUD(force = false) {
    ui.altitude.innerHTML = `${game.altitude}<small>m</small>`;
    ui.score.textContent = game.score.toLocaleString();
    ui.best.innerHTML = `${Math.max(save.bestAlt, game.altitude)}<small>m</small>`;

    if (game.combo > 1) {
      ui.combo.textContent = `x${game.combo}`;
      ui.combo.classList.remove('hidden');
    } else {
      ui.combo.classList.add('hidden');
    }

    const p = game.player;
    if (p) {
      const isNorth = p.polarity === 'N';
      ui.polarityPill.classList.toggle('polarity-north', isNorth);
      ui.polarityPill.classList.toggle('polarity-south', !isNorth);
      ui.polarityText.textContent = isNorth ? 'NORTH' : 'SOUTH';
      ui.touchFlip.classList.toggle('is-south', !isNorth);
      ui.touchFlip.textContent = isNorth ? 'N' : 'S';
    }

    ui.zoneBadge.textContent = ZONES[game.zoneIndex].name;

    if (force) {
      ui.iconSoundOn.classList.toggle('hidden', save.muted);
      ui.iconSoundOff.classList.toggle('hidden', !save.muted);
    }
  }

  // ---------------------------------------------------------------------------
  // Polarity Flip & Magnetic Impulse
  // ---------------------------------------------------------------------------
  function getPlateEffectivePolarity(plate) {
    if (!plate.polarity) return null;
    if (plate.kind === 'fragile' && plate.fragileState === 2) return null;
    return plate.polarity;
  }

  function performPolarityFlip() {
    const p = game.player;
    if (!p || p.flipCooldown > 0) return;

    p.polarity = opp(p.polarity);
    p.flipCooldown = C.FLIP_COOLDOWN;
    p.flipFlash = 0.24;
    p.squashX = 1.18;
    p.squashY = 0.84;
    input.usedFlip = true;
    sfx.flip(p.polarity);

    ui.polarityPill.classList.add('polarity-flip-pop');
    setTimeout(() => ui.polarityPill.classList.remove('polarity-flip-pop'), 110);

    const pcx = p.x + p.w / 2;
    const pcy = p.y + p.h / 2;
    spawnRing(pcx, pcy, COLORS[p.polarity], 10, 56, 0.22, 3);
    spawnSparks(pcx, pcy, COLORS[p.polarity], 8, 70, 210);

    let repulseX = 0;
    let repulseY = 0;
    let triggeredPlate = null;
    let isBooster = false;
    let strongestFactor = 0;

    for (const plate of game.plates) {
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

        if (plate.id === p.clungPlate?.id) {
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
            nx = input.right ? 0.34 : input.left ? -0.34 : 0;
            ny = -0.94;
            p.phasePlateId = plate.id;
            p.phaseTimer = 0.28;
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
      const boostMult = (isBooster ? C.REPULSE_BOOST_MULT : 1) * surgeBonus;
      const power = C.REPULSE_SPEED * lerp(0.84, 1.08, strongestFactor) * boostMult;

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

      if (game.lastRepulsedId !== triggeredPlate.id) {
        addCombo(1);
        game.bonusScore += (isBooster ? 80 : 40) * game.combo;
        game.lastRepulsedId = triggeredPlate.id;
      }

      game.hitstop = isBooster ? 0.042 : 0.026;
      addShake(isBooster ? 10 : 6);
      sfx.repulse(game.combo, isBooster);

      const burstColor = isBooster ? COLORS.gold : COLORS[p.polarity];
      spawnRing(pcx, pcy, burstColor, 16, isBooster ? 132 : 94, isBooster ? 0.36 : 0.28, isBooster ? 6 : 4);
      spawnSparks(pcx, pcy, burstColor, isBooster ? 22 : 15, 130, isBooster ? 460 : 340, Math.atan2(repulseY, repulseX), Math.PI * 0.9);
      const label = p.phaseTimer > 0
        ? 'MAG-VAULT!'
        : isBooster
          ? 'SURGE LAUNCH!'
          : game.combo >= 3
            ? `REPULSE x${game.combo}!`
            : 'REPULSE!';
      spawnFloatText(pcx, pcy - 28, label, burstColor, isBooster ? 18 : 15);
    } else if (p.clungPlate) {
      p.clungPlate = null;
      p.clingSide = null;
    }

    syncHUD();
  }

  // ---------------------------------------------------------------------------
  // Fixed-Timestep Simulation
  // ---------------------------------------------------------------------------
  function stepPlates(dt) {
    for (const plate of game.plates) {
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
            if (Math.abs(plate.y - game.player.y) < 380) sfx.pulseWarn();
          }
        }
        if (plate.pulseTimer >= plate.pulsePeriod) {
          plate.pulseTimer -= plate.pulsePeriod;
          plate.pulseWarning = false;
          plate.polarity = opp(plate.polarity);
          plate.hitFlash = 0.85;
          spawnRing(plate.x + plate.w / 2, plate.y + plate.h / 2, COLORS[plate.polarity], 10, 62, 0.25, 3);
        }
      }

      if (plate.kind === 'fragile') {
        if (plate.fragileState === 1) {
          plate.fragileTimer -= dt;
          if (plate.fragileTimer <= 0) {
            plate.fragileState = 2;
            plate.fragileTimer = 3.2;
            spawnSparks(plate.x + plate.w / 2, plate.y + plate.h / 2, '#b9936c', 12, 40, 180);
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

  function stepPlayer(dt) {
    const p = game.player;

    if (p.flipCooldown > 0) p.flipCooldown -= dt;
    if (p.clingGrace > 0) p.clingGrace -= dt;
    if (p.flipFlash > 0) p.flipFlash -= dt;
    if (p.phaseTimer > 0) {
      p.phaseTimer = Math.max(0, p.phaseTimer - dt);
      if (p.phaseTimer <= 0) p.phasePlateId = null;
    }
    if (p.surgeTimer > 0) p.surgeTimer = Math.max(0, p.surgeTimer - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (input.jumpBuffer > 0) input.jumpBuffer -= dt;
    if (input.flipBuffer > 0) input.flipBuffer -= dt;

    p.blinkTimer -= dt;
    if (p.blinkTimer <= 0) {
      p.blinkAmt = 1;
      p.blinkTimer = rand(2.3, 4.8);
    } else if (p.blinkAmt > 0) {
      p.blinkAmt = Math.max(0, p.blinkAmt - dt * 7);
    }

    if (input.flipBuffer > 0 && p.flipCooldown <= 0) {
      input.flipBuffer = 0;
      performPolarityFlip();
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
        sfx.repulse(game.combo, false);
        spawnRing(pcx, pcy, COLORS[p.polarity], 12, 74, 0.25, 4);
      }
    }

    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (moveDir !== 0) {
      p.facing = moveDir;
      input.usedMove = true;
    }

    p.magnetTarget = null;
    p.magnetMode = null;

    if (p.clungPlate) {
      const pl = p.clungPlate;
      p.x += pl.dx;
      p.y += pl.dy;
      p.grounded = p.clingSide === 'top';
      p.coyote = C.COYOTE_TIME;

      if (p.clingSide === 'left' || p.clingSide === 'right') {
        p.x = p.clingSide === 'left' ? pl.x - p.w : pl.x + pl.w;
        p.vy = input.up ? -C.CLING_UP_SPEED : input.down ? C.CLING_WALL_SLIDE * 1.6 : 0;
        p.y += p.vy * dt;
        if (p.y + p.h < pl.y + 4 || p.y > pl.y + pl.h - 4) {
          p.clungPlate = null;
          p.clingSide = null;
        } else if ((p.clingSide === 'left' && input.left) || (p.clingSide === 'right' && input.right)) {
          p.vx = p.clingSide === 'left' ? -210 : 210;
          p.vy = Math.min(p.vy, -140);
          p.clungPlate = null;
          p.clingSide = null;
          p.clingGrace = 0.16;
        }
        p.magnetTarget = pl;
        p.magnetMode = 'attract';
      } else if (p.clingSide === 'bottom') {
        p.vx = moveDir * C.CLING_CEIL_SPEED;
        p.x += p.vx * dt;
        p.vy = 0;
        if (p.x + p.w < pl.x + 6 || p.x > pl.x + pl.w - 6 || input.down) {
          p.clungPlate = null;
          p.clingSide = null;
          p.clingGrace = 0.16;
        }
        p.magnetTarget = pl;
        p.magnetMode = 'attract';
      } else if (p.clingSide === 'top') {
        p.vx += moveDir * C.MOVE_ACCEL_GROUND * dt;
        p.vx = clamp(p.vx, -C.MAX_RUN_SPEED, C.MAX_RUN_SPEED);
        if (moveDir === 0) p.vx *= Math.pow(C.FRICTION_GROUND, dt * 60);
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
      const accel = p.grounded ? C.MOVE_ACCEL_GROUND : C.MOVE_ACCEL_AIR;
      if (moveDir !== 0) {
        p.vx += moveDir * accel * dt;
      } else {
        p.vx *= Math.pow(p.grounded ? C.FRICTION_GROUND : C.FRICTION_AIR, dt * 60);
        if (Math.abs(p.vx) < 4) p.vx = 0;
      }
      const speedCap = C.MAX_RUN_SPEED * (p.surgeTimer > 0 ? 1.15 : 1);
      p.vx = clamp(p.vx, -speedCap, speedCap);
      p.vy += C.GRAVITY * dt;

      const pcx = p.x + p.w / 2;
      const pcy = p.y + p.h / 2;
      let bestDist = Infinity;

      for (const plate of game.plates) {
        const pol = getPlateEffectivePolarity(plate);
        if (!pol) continue;
        const cp = closestPointOnRect(pcx, pcy, plate);
        const dx = pcx - cp.x;
        const dy = pcy - cp.y;
        const dist = Math.hypot(dx, dy);
        if (dist > plate.fieldPad) continue;

        if (dist < bestDist) {
          bestDist = dist;
          p.magnetTarget = plate;
          p.magnetMode = pol === p.polarity ? 'repulse' : 'attract';
        }

        if (pol !== p.polarity && p.clingGrace <= 0) {
          const pullFactor = 1 - dist / plate.fieldPad;
          const force = C.MAGNET_PULL_ACCEL * (0.45 + 0.75 * pullFactor);
          const nx = dist > 0.001 ? -dx / dist : 0;
          const ny = dist > 0.001 ? -dy / dist : 0;
          p.vx += nx * force * dt;
          p.vy += ny * force * dt;
          if (dist < 44) {
            p.vx *= 0.96;
            p.vy *= 0.94;
          }
        }
      }

      p.vy = clamp(p.vy, -1000, C.MAX_FALL);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    if (input.jumpBuffer > 0 && (p.coyote > 0 || p.clungPlate)) {
      const surgeMult = p.surgeTimer > 0 ? 1.12 : 1;
      const wasWall = p.clungPlate && (p.clingSide === 'left' || p.clingSide === 'right');
      const wasCeil = p.clungPlate && p.clingSide === 'bottom';

      if (wasWall) {
        const side = p.clingSide;
        p.vx = side === 'left' ? -360 : 360;
        p.vy = C.JUMP_VEL * 1.03 * surgeMult;
        p.facing = side === 'left' ? -1 : 1;
        p.clingGrace = 0.14;
        sfx.jump(true);
        spawnSparks(p.x + p.w / 2, p.y + p.h / 2, COLORS[p.polarity], 10, 70, 240);
      } else if (wasCeil) {
        p.vy = 140;
        p.clingGrace = 0.18;
        sfx.jump(true);
      } else {
        p.vy = C.JUMP_VEL * surgeMult;
        sfx.jump(false);
        spawnSparks(p.x + p.w / 2, p.y + p.h, '#dceaff', 7, 50, 150, -Math.PI / 2, Math.PI * 0.9);
      }

      p.clungPlate = null;
      p.clingSide = null;
      p.grounded = false;
      p.coyote = 0;
      input.jumpBuffer = 0;
      input.usedJump = true;
      p.squashX = 0.78;
      p.squashY = 1.28;
    }

    if (!input.jumpHeld && p.vy < -220 && p.flipFlash <= 0.12) {
      p.vy *= Math.pow(C.JUMP_CUT, dt * 8);
    }

    const wallLeft = 28;
    const wallRight = C.SHAFT_WIDTH - 28;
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
      for (const plate of game.plates) {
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
            const bounce = (isBoost ? C.REPULSE_PAD_BOUNCE * 1.38 : C.REPULSE_PAD_BOUNCE) * (p.surgeTimer > 0 ? 1.12 : 1);
            p.vy = -bounce;
            p.grounded = false;
            p.squashX = 0.72;
            p.squashY = 1.36;
            plate.hitFlash = 1;
            addShake(isBoost ? 9 : 5);
            sfx.repulse(game.combo, isBoost);
            if (game.lastRepulsedId !== plate.id) {
              addCombo(1);
              game.bonusScore += (isBoost ? 75 : 35) * game.combo;
              game.lastRepulsedId = plate.id;
            }
            const c = isBoost ? COLORS.gold : COLORS[p.polarity];
            spawnRing(p.x + p.w / 2, plate.y, c, 14, isBoost ? 115 : 80, 0.3, 4);
            spawnSparks(p.x + p.w / 2, plate.y, c, isBoost ? 20 : 12, 110, 380, -Math.PI / 2, Math.PI * 0.85);
            if (isBoost) spawnFloatText(p.x + p.w / 2, p.y - 16, 'BOOST!', COLORS.gold, 17);
            continue;
          }

          if (!wasGrounded && p.vy > 210) {
            p.squashX = 1.24;
            p.squashY = 0.78;
            spawnSparks(p.x + p.w / 2, plate.y, '#cfe2fa', 5, 40, 120, -Math.PI / 2, Math.PI);
          }

          p.vy = 0;
          p.grounded = true;
          p.coyote = C.COYOTE_TIME;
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
            sfx.cling();
            spawnSparks(p.x + p.w / 2, p.y, COLORS[pol], 8, 50, 160);
            if (game.lastClungId !== plate.id) {
              game.lastClungId = plate.id;
              game.bonusScore += 20;
            }
          } else {
            p.vy = Math.max(0, p.vy);
            if (pol === p.polarity) {
              p.vy = 260;
              plate.hitFlash = 0.8;
              spawnRing(p.x + p.w / 2, plate.y + plate.h, COLORS[pol], 8, 52, 0.2, 3);
            }
          }
        } else if (minOverlap === overlapLeft) {
          p.x = plate.x - p.w;
          if (pol && pol !== p.polarity && p.clingGrace <= 0) {
            p.clungPlate = plate;
            p.clingSide = 'left';
            p.vx = 0;
            p.vy = 0;
            sfx.cling();
            spawnSparks(plate.x, p.y + p.h / 2, COLORS[pol], 9, 50, 170, Math.PI, Math.PI * 0.9);
            if (game.lastClungId !== plate.id) {
              game.lastClungId = plate.id;
              game.bonusScore += 20;
            }
          } else if (pol && pol === p.polarity) {
            p.vx = -310;
            p.vy = Math.min(p.vy, -190);
            plate.hitFlash = 0.7;
            spawnSparks(plate.x, p.y + p.h / 2, COLORS[pol], 8, 90, 220, Math.PI, Math.PI * 0.7);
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
            sfx.cling();
            spawnSparks(plate.x + plate.w, p.y + p.h / 2, COLORS[pol], 9, 50, 170, 0, Math.PI * 0.9);
            if (game.lastClungId !== plate.id) {
              game.lastClungId = plate.id;
              game.bonusScore += 20;
            }
          } else if (pol && pol === p.polarity) {
            p.vx = 310;
            p.vy = Math.min(p.vy, -190);
            plate.hitFlash = 0.7;
            spawnSparks(plate.x + plate.w, p.y + p.h / 2, COLORS[pol], 8, 90, 220, 0, Math.PI * 0.7);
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
      curr.x += Math.sin(game.time * 5 + i) * 18 * dt;
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      if (dist > 5.6) {
        curr.x = prev.x + (dx / dist) * 5.6;
        curr.y = prev.y + (dy / dist) * 5.6;
      }
    }

    if (p.y < game.highestY) {
      game.highestY = p.y;
      game.altitude = Math.floor((game.startY - game.highestY) / C.PIXELS_PER_METER);
    }
    game.score = game.altitude * 10 + game.bonusScore;

    let newZone = 0;
    for (let i = ZONES.length - 1; i >= 0; i--) {
      if (game.altitude >= ZONES[i].minAlt) {
        newZone = i;
        break;
      }
    }
    if (newZone > game.zoneIndex) {
      game.zoneIndex = newZone;
      game.zoneFlash = 2.0;
      sfx.zoneUp();
      spawnFloatText(C.SHAFT_WIDTH / 2, game.cameraY + 180, ZONES[newZone].name, ZONES[newZone].accent, 22);
    }

    if (game.combo > 1) {
      game.comboTimer -= dt;
      if (game.comboTimer <= 0) game.combo = 1;
    }

    if (input.usedMove && input.usedJump && input.usedFlip) {
      ui.hintBar.classList.add('faded');
    }
  }

  function stepCollectibles(dt) {
    const p = game.player;
    const pcx = p.x + p.w / 2;
    const pcy = p.y + p.h / 2;
    const magnetRange = p.surgeTimer > 0 ? 145 : 44;

    for (const c of game.collectibles) {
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
          addCombo(1);
          const pts = 50 * game.combo;
          game.bonusScore += pts;
          sfx.collect(game.combo);
          spawnSparks(c.x, c.y, COLORS.gold, 8, 60, 180);
          spawnFloatText(c.x, c.y - 12, `+${pts}`, COLORS.gold, 14);
        } else {
          p.surgeTimer = 7.0;
          p.shieldHits = 1;
          game.bonusScore += 250;
          addCombo(2);
          sfx.surge();
          spawnRing(c.x, c.y, COLORS.gold, 12, 118, 0.4, 5);
          spawnSparks(c.x, c.y, COLORS.gold, 22, 80, 340);
          spawnFloatText(c.x, c.y - 20, 'SURGE SHIELD!', COLORS.gold, 18);
        }
      }
    }
  }

  function stepHazards(dt) {
    const p = game.player;
    const pcx = p.x + p.w / 2;
    const pcy = p.y + p.h / 2;

    for (const h of game.hazards) {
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
            p.invulnTimer = 1.25;
            p.surgeTimer = Math.min(p.surgeTimer, 0.6);
            p.vy = -440;
            p.vx = (pcx >= h.x ? 1 : -1) * 260;
            p.clungPlate = null;
            addShake(11);
            sfx.shieldBreak();
            spawnRing(pcx, pcy, COLORS.gold, 14, 105, 0.35, 5);
            spawnSparks(pcx, pcy, COLORS.gold, 20, 100, 340);
            spawnFloatText(pcx, pcy - 22, 'SHIELD BROKEN!', COLORS.gold, 16);
          } else {
            triggerGameOver('Overloaded by an arc coil');
            return;
          }
        }
      }
    }
  }

  function stepTide(dt) {
    if (game.tideGrace > 0) {
      game.tideGrace -= dt;
      return;
    }
    const baseSpeed = 42 + Math.min(game.altitude * 0.34, 98);
    const distBelow = game.tideY - game.player.y;
    const catchup = distBelow > 760 ? (distBelow - 760) * 0.85 : 0;
    game.tideSpeed = baseSpeed + catchup;
    game.tideY -= game.tideSpeed * dt;

    if (game.player.y + game.player.h * 0.72 > game.tideY) {
      triggerGameOver('Swallowed by the demagnetizer tide');
    }
  }

  function stepEffects(dt) {
    for (let i = game.particles.length - 1; i >= 0; i--) {
      const pt = game.particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        game.particles.splice(i, 1);
        continue;
      }
      pt.vy += pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }

    for (let i = game.rings.length - 1; i >= 0; i--) {
      const r = game.rings[i];
      r.life += dt;
      if (r.life >= r.duration) game.rings.splice(i, 1);
    }

    for (let i = game.floatTexts.length - 1; i >= 0; i--) {
      const ft = game.floatTexts[i];
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        game.floatTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= 0.96;
    }

    const p = game.player;
    for (let i = p.trail.length - 1; i >= 0; i--) {
      p.trail[i].life += dt;
      if (p.trail[i].life >= p.trail[i].maxLife) p.trail.splice(i, 1);
    }

    for (const m of game.ambientMotes) {
      m.x += m.vx * dt + Math.sin(game.time + m.phase) * 8 * dt;
      m.y += m.vy * dt;
      if (m.y < game.cameraY - 450) {
        m.y = game.cameraY + 620;
        m.x = Math.random() * C.SHAFT_WIDTH;
      } else if (m.y > game.cameraY + 680) {
        m.y = game.cameraY - 420;
        m.x = Math.random() * C.SHAFT_WIDTH;
      }
    }

    if (game.shakeMag > 0.1) {
      game.shakeX = (Math.random() - 0.5) * game.shakeMag * 2;
      game.shakeY = (Math.random() - 0.5) * game.shakeMag * 2;
      game.shakeMag *= Math.pow(0.002, dt);
    } else {
      game.shakeMag = 0;
      game.shakeX = 0;
      game.shakeY = 0;
    }

    if (game.zoneFlash > 0) game.zoneFlash = Math.max(0, game.zoneFlash - dt);
  }

  function stepTitleDemo(dt) {
    const p = game.player;
    game.time += dt;
    stepPlates(dt);
    stepEffects(dt);

    game.titleFlipTimer -= dt;
    if (game.titleFlipTimer <= 0) {
      game.titleFlipTimer = rand(1.9, 3.1);
      p.polarity = opp(p.polarity);
      p.flipFlash = 0.25;
      p.squashX = 1.15;
      p.squashY = 0.86;
      const cx = p.x + p.w / 2;
      const cy = p.y + p.h / 2;
      spawnRing(cx, cy, COLORS[p.polarity], 10, 56, 0.34, 3);
      spawnSparks(cx, cy, COLORS[p.polarity], 7, 50, 150);
    }

    p.squashX = lerp(p.squashX, 1, dt * 8);
    p.squashY = lerp(p.squashY, 1, dt * 8);
    if (p.flipFlash > 0) p.flipFlash = Math.max(0, p.flipFlash - dt);

    p.cable[0].x = p.x + p.w / 2 - 5;
    p.cable[0].y = p.y + 4;
    for (let i = 1; i < p.cable.length; i++) {
      const prev = p.cable[i - 1];
      const curr = p.cable[i];
      curr.y -= 18 * dt;
      curr.x += Math.sin(game.time * 3 + i * 0.7) * 26 * dt;
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const d = Math.hypot(dx, dy) || 0.001;
      if (d > 5.5) {
        curr.x = prev.x + (dx / d) * 5.5;
        curr.y = prev.y + (dy / d) * 5.5;
      }
    }

    const visibleH = viewH / worldScale;
    const targetCam = -visibleH * 0.78 + Math.sin(game.time * 0.45) * 14;
    game.cameraY = lerp(game.cameraY, targetCam, dt * 2.5);
  }

  function stepPlaying(dt) {
    if (game.hitstop > 0) {
      game.hitstop = Math.max(0, game.hitstop - dt);
      return;
    }

    game.time += dt;
    stepPlates(dt);
    stepPlayer(dt);
    stepCollectibles(dt);
    stepHazards(dt);
    stepTide(dt);
    stepEffects(dt);

    const visibleH = viewH / worldScale;
    const lookAhead = game.player.vy < -180 ? -95 : -45;
    const targetCam = game.player.y - visibleH * 0.56 + lookAhead;
    const rate = targetCam < game.cameraY ? 8.5 : 4.2;
    game.cameraY = lerp(game.cameraY, targetCam, clamp(dt * rate, 0, 1));

    ensureGenerated();
    pruneBelow();
    syncHUD();
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function getBlendedZone() {
    const alt = game.altitude;
    let idx = 0;
    for (let i = ZONES.length - 1; i >= 0; i--) {
      if (alt >= ZONES[i].minAlt) {
        idx = i;
        break;
      }
    }
    const cur = ZONES[idx];
    const next = ZONES[Math.min(idx + 1, ZONES.length - 1)];
    if (cur === next) return cur;
    const t = clamp((alt - (next.minAlt - 28)) / 28, 0, 1);
    if (t <= 0) return cur;
    return {
      ...cur,
      skyTop: lerpColor(cur.skyTop, next.skyTop, t),
      skyBot: lerpColor(cur.skyBot, next.skyBot, t),
      shaftBg: lerpColor(cur.shaftBg, next.shaftBg, t),
      shaftWall: lerpColor(cur.shaftWall, next.shaftWall, t),
      wallTrim: lerpColor(cur.wallTrim, next.wallTrim, t),
      accent: lerpColor(cur.accent, next.accent, t),
    };
  }

  function roundedRectPath(c, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rad, y);
    c.arcTo(x + w, y, x + w, y + h, rad);
    c.arcTo(x + w, y + h, x, y + h, rad);
    c.arcTo(x, y + h, x, y, rad);
    c.arcTo(x, y, x + w, y, rad);
    c.closePath();
  }

  function drawBackground(zone) {
    const grad = ctx.createLinearGradient(0, 0, 0, viewH);
    grad.addColorStop(0, zone.skyTop);
    grad.addColorStop(1, zone.skyBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, viewW, viewH);

    const scrollSlow = (-game.cameraY * 0.22) % 160;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 2;
    for (let y = scrollSlow - 160; y < viewH + 160; y += 160) {
      if (shaftScreenX > 20) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(shaftScreenX, y + 80);
        ctx.moveTo(0, y + 80);
        ctx.lineTo(shaftScreenX, y);
        ctx.stroke();
      }
      const rightStart = shaftScreenX + C.SHAFT_WIDTH * worldScale;
      if (rightStart < viewW - 20) {
        ctx.beginPath();
        ctx.moveTo(rightStart, y);
        ctx.lineTo(viewW, y + 80);
        ctx.moveTo(rightStart, y + 80);
        ctx.lineTo(viewW, y);
        ctx.stroke();
      }
    }

    ctx.fillStyle = zone.beamColor;
    for (let i = 0; i < 3; i++) {
      const bx = viewW * (0.18 + i * 0.34) + Math.sin(game.time * 0.2 + i) * 28;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx + 110, 0);
      ctx.lineTo(bx - 160, viewH);
      ctx.lineTo(bx - 270, viewH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawShaftInterior(zone) {
    const visibleH = viewH / worldScale;
    const topY = game.cameraY - 40;
    const botY = game.cameraY + visibleH + 80;

    ctx.fillStyle = zone.shaftBg;
    ctx.fillRect(0, topY, C.SHAFT_WIDTH, botY - topY);

    const gridSize = 80;
    const firstGY = Math.floor(topY / gridSize) * gridSize;
    ctx.strokeStyle = zone.gridColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = 0; gx <= C.SHAFT_WIDTH; gx += gridSize) {
      ctx.moveTo(gx, topY);
      ctx.lineTo(gx, botY);
    }
    for (let gy = firstGY; gy <= botY; gy += gridSize) {
      ctx.moveTo(0, gy);
      ctx.lineTo(C.SHAFT_WIDTH, gy);
    }
    ctx.stroke();

    const bgStep = 260;
    const bgStart = Math.floor((topY * 0.45) / bgStep) * bgStep;
    ctx.save();
    for (let by = bgStart; by < botY * 0.45 + bgStep; by += bgStep) {
      const sy = by + game.cameraY * 0.55;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(40, sy);
      ctx.lineTo(C.SHAFT_WIDTH - 40, sy);
      ctx.stroke();

      if (game.altitude >= 75) {
        ctx.save();
        ctx.translate(C.SHAFT_WIDTH / 2, sy + 130);
        ctx.rotate(game.time * 0.18 + by * 0.01);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.024)';
        ctx.lineWidth = 18;
        for (let k = 0; k < 4; k++) {
          ctx.rotate(Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(145, 0);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    ctx.restore();

    const firstM = Math.max(0, Math.floor(((game.startY - botY) / C.PIXELS_PER_METER) / 25) * 25);
    const lastM = Math.ceil(((game.startY - topY) / C.PIXELS_PER_METER) / 25) * 25;
    ctx.save();
    ctx.font = '700 11px "Cascadia Code", Consolas, monospace';
    ctx.fillStyle = 'rgba(210, 228, 252, 0.25)';
    for (let m = firstM; m <= lastM; m += 25) {
      const my = game.startY - m * C.PIXELS_PER_METER;
      ctx.strokeStyle = 'rgba(210, 228, 252, 0.075)';
      ctx.setLineDash([8, 10]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(32, my);
      ctx.lineTo(C.SHAFT_WIDTH - 32, my);
      ctx.stroke();
      ctx.setLineDash([]);
      if (m > 0) {
        ctx.textAlign = 'left';
        ctx.fillText(`${m}m`, 38, my - 5);
        ctx.textAlign = 'right';
        ctx.fillText(`${m}m`, C.SHAFT_WIDTH - 38, my - 5);
      }
    }
    ctx.restore();

    ctx.fillStyle = zone.shaftWall;
    ctx.fillRect(0, topY, 28, botY - topY);
    ctx.fillRect(C.SHAFT_WIDTH - 28, topY, 28, botY - topY);

    ctx.fillStyle = zone.wallTrim;
    ctx.fillRect(25, topY, 3, botY - topY);
    ctx.fillRect(C.SHAFT_WIDTH - 28, topY, 3, botY - topY);

    const rivStep = 48;
    const firstRiv = Math.floor(topY / rivStep) * rivStep;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    for (let ry = firstRiv; ry < botY; ry += rivStep) {
      ctx.beginPath();
      ctx.arc(13, ry, 2.3, 0, Math.PI * 2);
      ctx.arc(C.SHAFT_WIDTH - 13, ry, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.textAlign = 'center';
    for (const s of game.signs) {
      if (s.y < topY - 80 || s.y > botY + 80) continue;
      ctx.font = '900 18px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = s.color;
      ctx.fillText(s.text, s.x, s.y);
      if (s.sub) {
        ctx.font = '700 11px "Cascadia Code", Consolas, monospace';
        ctx.fillStyle = 'rgba(225, 238, 255, 0.4)';
        ctx.fillText(s.sub, s.x, s.y + 16);
      }
    }
    ctx.restore();
  }

  function drawPlates() {
    const p = game.player;
    const pcx = p.x + p.w / 2;
    const pcy = p.y + p.h / 2;
    const visibleTop = game.cameraY - 120;
    const visibleBot = game.cameraY + viewH / worldScale + 140;

    for (const plate of game.plates) {
      if (plate.y + plate.h < visibleTop || plate.y > visibleBot) continue;

      const pol = getPlateEffectivePolarity(plate);

      if (pol) {
        const cp = closestPointOnRect(pcx, pcy, plate);
        const dist = Math.hypot(pcx - cp.x, pcy - cp.y);
        const near = clamp(1 - dist / (plate.fieldPad * 1.4), 0, 1);
        const baseColor = pol === 'N' ? '255, 77, 95' : '43, 212, 255';
        const isSame = pol === p.polarity;
        const pulse = 0.5 + 0.5 * Math.sin(game.time * (isSame ? 7 : 4.2) + plate.id);

        if (near > 0.05 || plate.kind === 'booster') {
          ctx.save();
          const pad = 16 + (isSame ? 8 : 2) * pulse;
          ctx.strokeStyle = `rgba(${baseColor}, ${0.09 + near * 0.24})`;
          ctx.lineWidth = plate.kind === 'booster' ? 2.5 : 1.5;
          ctx.setLineDash(isSame ? [10, 7] : [6, 6]);
          roundedRectPath(ctx, plate.x - pad, plate.y - pad, plate.w + pad * 2, plate.h + pad * 2, 16);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (plate.kind === 'fragile') {
        if (plate.fragileState === 2) {
          ctx.save();
          ctx.strokeStyle = 'rgba(204, 154, 102, 0.22)';
          ctx.setLineDash([5, 5]);
          ctx.strokeRect(plate.x, plate.y, plate.w, plate.h);
          ctx.restore();
          continue;
        }
        const shakeX = plate.fragileState === 1 ? (Math.random() - 0.5) * 5 : 0;
        const shakeY = plate.fragileState === 1 ? (Math.random() - 0.5) * 3 : 0;
        ctx.save();
        ctx.translate(shakeX, shakeY);
        ctx.fillStyle = plate.fragileState === 1 ? '#b86c48' : '#7d5a44';
        roundedRectPath(ctx, plate.x, plate.y, plate.w, plate.h, 4);
        ctx.fill();
        ctx.strokeStyle = '#d1a27e';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(30, 18, 12, 0.45)';
        ctx.lineWidth = 3;
        for (let gx = plate.x + 12; gx < plate.x + plate.w - 6; gx += 18) {
          ctx.beginPath();
          ctx.moveTo(gx, plate.y + 2);
          ctx.lineTo(gx - 8, plate.y + plate.h - 2);
          ctx.stroke();
        }
        ctx.restore();
        continue;
      }

      if (!pol) {
        ctx.save();
        ctx.fillStyle = '#2d3a4f';
        roundedRectPath(ctx, plate.x, plate.y, plate.w, plate.h, 5);
        ctx.fill();
        ctx.fillStyle = '#758bae';
        roundedRectPath(ctx, plate.x, plate.y, plate.w, Math.min(6, plate.h), 4);
        ctx.fill();
        ctx.strokeStyle = '#182130';
        ctx.lineWidth = 1.5;
        roundedRectPath(ctx, plate.x, plate.y, plate.w, plate.h, 5);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.beginPath();
        ctx.arc(plate.x + 9, plate.y + plate.h * 0.62, 2, 0, Math.PI * 2);
        ctx.arc(plate.x + plate.w - 9, plate.y + plate.h * 0.62, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }

      const isNorth = pol === 'N';
      const mainCol = isNorth ? COLORS.N : COLORS.S;
      const lightCol = isNorth ? COLORS.NLight : COLORS.SLight;
      const darkCol = isNorth ? COLORS.NDark : COLORS.SDark;
      const flashAlpha = plate.pulseWarning ? 0.45 + 0.55 * Math.sin(game.time * 28) : 1;

      ctx.save();
      ctx.globalAlpha = flashAlpha;
      ctx.shadowColor = isNorth ? COLORS.NGlow : COLORS.SGlow;
      ctx.shadowBlur = plate.hitFlash > 0 ? 28 : 14;

      const grad = plate.h > plate.w
        ? ctx.createLinearGradient(plate.x, plate.y, plate.x + plate.w, plate.y)
        : ctx.createLinearGradient(plate.x, plate.y, plate.x, plate.y + plate.h);
      grad.addColorStop(0, lightCol);
      grad.addColorStop(0.28, mainCol);
      grad.addColorStop(1, darkCol);
      ctx.fillStyle = grad;
      roundedRectPath(ctx, plate.x, plate.y, plate.w, plate.h, 7);
      ctx.fill();

      ctx.shadowBlur = 0;

      if (plate.kind === 'booster') {
        ctx.strokeStyle = COLORS.gold;
        ctx.lineWidth = 3;
        roundedRectPath(ctx, plate.x + 1.5, plate.y + 1.5, plate.w - 3, plate.h - 3, 6);
        ctx.stroke();

        const cy = plate.y - 8 - ((game.time * 32) % 18);
        const cx = plate.x + plate.w / 2;
        ctx.strokeStyle = 'rgba(255, 207, 86, 0.72)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(cx - 16, cy + 7);
        ctx.lineTo(cx, cy - 3);
        ctx.lineTo(cx + 16, cy + 7);
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 1.5;
        roundedRectPath(ctx, plate.x + 1, plate.y + 1, plate.w - 2, plate.h - 2, 6);
        ctx.stroke();
      }

      if (plate.kind === 'shuttle') {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(plate.baseX - plate.moveX + 12, plate.baseY + plate.h / 2);
        ctx.lineTo(plate.baseX + plate.w + plate.moveX - 12, plate.baseY + plate.h / 2);
        ctx.stroke();
        ctx.restore();
      }

      if (plate.kind === 'pulse') {
        const pct = clamp(1 - plate.pulseTimer / plate.pulsePeriod, 0, 1);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
        if (plate.h > plate.w) {
          ctx.fillRect(plate.x + plate.w / 2 - 2, plate.y + 10, 4, (plate.h - 20) * pct);
        } else {
          ctx.fillRect(plate.x + 10, plate.y + plate.h - 5, (plate.w - 20) * pct, 3);
        }
      }

      if (plate.hitFlash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${plate.hitFlash * 0.55})`;
        roundedRectPath(ctx, plate.x, plate.y, plate.w, plate.h, 7);
        ctx.fill();
      }

      ctx.fillStyle = isNorth ? '#ffffff' : '#05222e';
      ctx.font = '900 13px "Cascadia Code", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (plate.h > plate.w) {
        const count = Math.max(1, Math.floor(plate.h / 56));
        for (let i = 0; i < count; i++) {
          ctx.fillText(pol, plate.x + plate.w / 2, plate.y + ((i + 0.5) / count) * plate.h);
        }
      } else {
        const count = plate.w > 160 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          ctx.fillText(pol, plate.x + ((i + 0.5) / count) * plate.w, plate.y + plate.h / 2 + 0.5);
        }
      }
      ctx.restore();
    }
  }

  function drawMagnetTether() {
    const p = game.player;
    if (!p.magnetTarget) return;
    const pcx = p.x + p.w / 2;
    const pcy = p.y + p.h / 2;
    const cp = closestPointOnRect(pcx, pcy, p.magnetTarget);
    const isAttract = p.magnetMode === 'attract';
    const color = isAttract ? COLORS[p.magnetTarget.polarity] : COLORS[p.polarity];

    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = isAttract ? 0.8 : 0.6;
    ctx.lineWidth = isAttract ? 2.5 : 2;
    ctx.beginPath();
    ctx.moveTo(pcx, pcy);
    for (let i = 1; i < 5; i++) {
      const t = i / 5;
      const jitter = (isAttract ? 6 : 11) * (Math.random() - 0.5);
      ctx.lineTo(lerp(pcx, cp.x, t) + jitter, lerp(pcy, cp.y, t) + jitter);
    }
    ctx.lineTo(cp.x, cp.y);
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cp.x, cp.y, isAttract ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawCollectibles() {
    for (const c of game.collectibles) {
      if (c.collected) continue;
      if (c.y < game.cameraY - 60 || c.y > game.cameraY + viewH / worldScale + 60) continue;

      ctx.save();
      ctx.translate(c.x, c.y);

      if (c.kind === 'cell') {
        ctx.rotate(game.time * 2.2 + c.phase);
        ctx.shadowColor = 'rgba(255, 207, 86, 0.7)';
        ctx.shadowBlur = 12;
        ctx.fillStyle = '#ffcf56';
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(8, 0);
        ctx.lineTo(0, 10);
        ctx.lineTo(-8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fff6d6';
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(4, 0);
        ctx.lineTo(0, 5);
        ctx.lineTo(-4, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.shadowColor = 'rgba(255, 212, 92, 0.85)';
        ctx.shadowBlur = 22;
        ctx.strokeStyle = '#ffdf78';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 16 + Math.sin(game.time * 6) * 2.5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.rotate(game.time * 2.6);
        ctx.fillStyle = '#ffae34';
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const r = i % 2 === 0 ? 12 : 6;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fff9e6';
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawHazards() {
    for (const h of game.hazards) {
      if (h.y < game.cameraY - 80 || h.y > game.cameraY + viewH / worldScale + 80) continue;

      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.fillStyle = '#242d3d';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#60728f';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (h.state === 'warn') {
        const blink = 0.4 + 0.6 * Math.sin(game.time * 28);
        ctx.strokeStyle = `rgba(255, 196, 61, ${blink})`;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, h.r + 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#ffc43d';
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (h.state === 'active') {
        ctx.shadowColor = 'rgba(255, 72, 196, 0.9)';
        ctx.shadowBlur = 22;
        ctx.fillStyle = 'rgba(255, 86, 150, 0.34)';
        ctx.beginPath();
        ctx.arc(0, 0, h.r + 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#ff92f2';
        ctx.lineWidth = 2.6;
        for (let k = 0; k < 4; k++) {
          const ang = h.phase + (k * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(ang + 0.25) * h.r * 0.55, Math.sin(ang + 0.25) * h.r * 0.55);
          ctx.lineTo(Math.cos(ang) * (h.r + 2), Math.sin(ang) * (h.r + 2));
          ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#4c5e78';
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawPlayer() {
    const p = game.player;
    const isNorth = p.polarity === 'N';
    const polColor = isNorth ? COLORS.N : COLORS.S;
    const polLight = isNorth ? COLORS.NLight : COLORS.SLight;

    for (const tr of p.trail) {
      const alpha = (1 - tr.life / tr.maxLife) * 0.34;
      const r = (1 - tr.life / tr.maxLife) * 14;
      ctx.fillStyle = tr.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.strokeStyle = polLight;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    p.cable.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    const tip = p.cable[p.cable.length - 1];
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2;

    ctx.save();
    ctx.translate(cx, cy);
    if (p.invulnTimer > 0 && Math.floor(game.time * 16) % 2 === 0) ctx.globalAlpha = 0.52;

    if (p.clingSide === 'bottom') ctx.scale(1, -1);
    else if (p.clingSide === 'left') ctx.rotate(-0.14);
    else if (p.clingSide === 'right') ctx.rotate(0.14);
    else ctx.rotate(clamp(p.vx / 2100, -0.15, 0.15));
    ctx.scale(p.squashX, p.squashY);

    if (p.magnetTarget) {
      const mColor = p.magnetMode === 'attract' ? COLORS[p.magnetTarget.polarity] : COLORS[p.polarity];
      const pulseR = 28 + Math.sin(game.time * (p.magnetMode === 'repulse' ? 12 : 6)) * 3.5;
      ctx.save();
      ctx.strokeStyle = mColor;
      ctx.globalAlpha = 0.36;
      ctx.lineWidth = 2;
      ctx.setLineDash(p.magnetMode === 'repulse' ? [6, 5] : [10, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (p.surgeTimer > 0) {
      ctx.save();
      ctx.strokeStyle = COLORS.gold;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(game.time * 9);
      ctx.beginPath();
      ctx.arc(0, 0, 27, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 207, 86, 0.12)';
      ctx.fill();
      ctx.restore();
    }

    ctx.shadowColor = isNorth ? COLORS.NGlow : COLORS.SGlow;
    ctx.shadowBlur = p.flipFlash > 0 ? 28 : 16;

    const footSwing = p.grounded && Math.abs(p.vx) > 20 ? Math.sin(p.stepPhase) * 4 : 0;
    ctx.fillStyle = polColor;
    roundedRectPath(ctx, -11, p.h / 2 - 5 + footSwing * 0.5, 9, 6, 3);
    ctx.fill();
    roundedRectPath(ctx, 2, p.h / 2 - 5 - footSwing * 0.5, 9, 6, 3);
    ctx.fill();

    ctx.fillStyle = '#e7effa';
    roundedRectPath(ctx, -p.w / 2, -p.h / 2, p.w, p.h - 4, 9);
    ctx.fill();

    ctx.shadowBlur = 0;

    ctx.fillStyle = polColor;
    roundedRectPath(ctx, -p.w / 2, 1, p.w, 12, 4);
    ctx.fill();

    ctx.strokeStyle = '#1b2638';
    ctx.lineWidth = 2;
    roundedRectPath(ctx, -p.w / 2, -p.h / 2, p.w, p.h - 4, 9);
    ctx.stroke();

    ctx.fillStyle = '#121a28';
    roundedRectPath(ctx, -11, -13, 22, 12, 5);
    ctx.fill();

    const lookX = clamp(p.vx / 260, -2.5, 2.5) + p.facing * 1.4;
    const lookY = clamp(p.vy / 480, -1.8, 1.8);
    const eyeH = p.blinkAmt > 0.2 ? 1.2 : 4.2;
    ctx.fillStyle = polLight;
    roundedRectPath(ctx, -6 + lookX - 1.5, -7 + lookY - eyeH / 2, 3.8, eyeH, 1.8);
    ctx.fill();
    roundedRectPath(ctx, 4 + lookX - 1.5, -7 + lookY - eyeH / 2, 3.8, eyeH, 1.8);
    ctx.fill();

    ctx.fillStyle = isNorth ? '#fff' : '#062532';
    ctx.font = '900 10px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.polarity, 0, 7.5);
    ctx.restore();

    if (p.surgeTimer > 0) {
      const pct = clamp(p.surgeTimer / 7.0, 0, 1);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(p.x - 4, p.y - 12, p.w + 8, 4);
      ctx.fillStyle = COLORS.gold;
      ctx.fillRect(p.x - 4, p.y - 12, (p.w + 8) * pct, 4);
    }
  }

  function drawTide() {
    const visibleBot = game.cameraY + viewH / worldScale + 120;
    if (game.tideY > visibleBot) return;

    ctx.save();
    const grad = ctx.createLinearGradient(0, game.tideY - 40, 0, visibleBot);
    grad.addColorStop(0, 'rgba(255, 65, 118, 0.0)');
    grad.addColorStop(0.14, 'rgba(255, 58, 108, 0.48)');
    grad.addColorStop(0.32, 'rgba(130, 18, 72, 0.92)');
    grad.addColorStop(1, 'rgba(34, 6, 26, 0.98)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, visibleBot);
    for (let x = 0; x <= C.SHAFT_WIDTH; x += 24) {
      const wave = Math.sin(x * 0.032 + game.time * 4.5) * 7 + Math.cos(x * 0.07 - game.time * 3.1) * 4;
      ctx.lineTo(x, game.tideY + wave);
    }
    ctx.lineTo(C.SHAFT_WIDTH, visibleBot);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#ff88a8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= C.SHAFT_WIDTH; x += 24) {
      const wave = Math.sin(x * 0.032 + game.time * 4.5) * 7 + Math.cos(x * 0.07 - game.time * 3.1) * 4;
      if (x === 0) ctx.moveTo(x, game.tideY + wave);
      else ctx.lineTo(x, game.tideY + wave);
    }
    ctx.stroke();

    if (game.tideY - game.player.y < 280 && game.mode === 'playing') {
      ctx.fillStyle = 'rgba(255, 180, 200, 0.72)';
      ctx.font = '800 11px "Cascadia Code", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('▲ DEMAGNETIZER TIDE ▲', C.SHAFT_WIDTH / 2, game.tideY + 28);
    }
    ctx.restore();
  }

  function drawParticlesAndFX() {
    ctx.save();
    for (const m of game.ambientMotes) {
      ctx.fillStyle = `rgba(215, 232, 255, ${m.alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const r of game.rings) {
      const t = r.life / r.duration;
      const rad = lerp(r.startR, r.endR, 1 - Math.pow(1 - t, 3));
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.lineWidth = r.lineWidth * (1 - t * 0.6);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (const pt of game.particles) {
      ctx.globalAlpha = 1 - pt.life / pt.maxLife;
      ctx.fillStyle = pt.color;
      if (pt.shape === 'spark') {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
      }
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    for (const ft of game.floatTexts) {
      const t = ft.life / ft.maxLife;
      ctx.globalAlpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      ctx.font = `900 ${ft.size}px "Segoe UI", system-ui, sans-serif`;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.lineWidth = 4;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  function render() {
    const zone = getBlendedZone();
    drawBackground(zone);

    ctx.save();
    ctx.translate(shaftScreenX + game.shakeX * worldScale, game.shakeY * worldScale);
    ctx.scale(worldScale, worldScale);
    ctx.translate(0, -game.cameraY);

    drawShaftInterior(zone);
    drawPlates();
    drawCollectibles();
    drawHazards();
    drawMagnetTether();
    drawPlayer();
    drawTide();
    drawParticlesAndFX();

    ctx.restore();

    if (game.mode === 'playing' && game.player.vy < -560) {
      const intensity = clamp((-game.player.vy - 560) / 340, 0, 0.45);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 255, 255, ${intensity * 0.55})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const lx = ((i * 197 + Math.floor(game.time * 40) * 13) % C.SHAFT_WIDTH) * worldScale + shaftScreenX;
        const ly = (i * 211 + game.time * 1600) % viewH;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx, ly + 70);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (game.zoneFlash > 0) {
      ctx.fillStyle = ZONES[game.zoneIndex].accent;
      ctx.globalAlpha = Math.min(1, game.zoneFlash) * 0.14;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.globalAlpha = 1;
    }
  }

  // ---------------------------------------------------------------------------
  // Responsive Canvas Resize & Main Loop
  // ---------------------------------------------------------------------------
  function resize() {
    const rect = shell && shell.getBoundingClientRect ? shell.getBoundingClientRect() : null;
    viewW = Math.max(1, Math.round((rect && rect.width) || window.innerWidth));
    viewH = Math.max(1, Math.round((rect && rect.height) || window.innerHeight));
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const scaleW = viewW / C.SHAFT_WIDTH;
    const scaleH = viewH / 760;
    worldScale = clamp(Math.min(scaleW, Math.max(0.86, scaleH * 1.05)), 0.52, 1.24);
    shaftScreenX = (viewW - C.SHAFT_WIDTH * worldScale) / 2;
  }

  function tick(now) {
    if (!game.lastFrame) game.lastFrame = now;
    const rawDt = Math.min((now - game.lastFrame) / 1000, 0.05);
    game.lastFrame = now;

    if (game.mode === 'title') {
      stepTitleDemo(rawDt);
    } else if (game.mode === 'playing') {
      game.accumulator += rawDt;
      while (game.accumulator >= C.FIXED_DT) {
        stepPlaying(C.FIXED_DT);
        game.accumulator -= C.FIXED_DT;
      }
    } else if (game.mode === 'gameover') {
      stepEffects(rawDt);
    }

    render();
    requestAnimationFrame(tick);
  }

  // ---------------------------------------------------------------------------
  // Input Events
  // ---------------------------------------------------------------------------
  function handleKeyDown(e) {
    const code = e.code;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) {
      e.preventDefault();
    }
    sfx.unlock();

    if (game.mode === 'title' && (code === 'Space' || code === 'Enter')) {
      startGame();
      return;
    }
    if (game.mode === 'gameover' && (code === 'Space' || code === 'Enter' || code === 'KeyR')) {
      startGame();
      return;
    }
    if (code === 'KeyM') {
      toggleMute();
      return;
    }
    if (code === 'KeyP' || code === 'Escape') {
      if (game.mode === 'playing' || game.mode === 'paused') togglePause();
      return;
    }
    if (code === 'KeyR' && (game.mode === 'playing' || game.mode === 'paused')) {
      startGame();
      return;
    }

    if (game.mode !== 'playing') return;

    if (code === 'ArrowLeft' || code === 'KeyA') input.left = true;
    if (code === 'ArrowRight' || code === 'KeyD') input.right = true;
    if (code === 'ArrowDown' || code === 'KeyS') input.down = true;
    if (code === 'ArrowUp' || code === 'KeyW') {
      if (!e.repeat) {
        input.jumpBuffer = C.JUMP_BUFFER;
        input.jumpHeld = true;
      }
      input.up = true;
    }
    if (code === 'Space' && !e.repeat) {
      input.jumpBuffer = C.JUMP_BUFFER;
      input.jumpHeld = true;
    }
    if (['ShiftLeft', 'ShiftRight', 'KeyE', 'KeyJ', 'KeyZ', 'KeyF'].includes(code) && !e.repeat) {
      input.flipBuffer = C.FLIP_BUFFER;
    }
  }

  function handleKeyUp(e) {
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') input.left = false;
    if (code === 'ArrowRight' || code === 'KeyD') input.right = false;
    if (code === 'ArrowDown' || code === 'KeyS') input.down = false;
    if (code === 'ArrowUp' || code === 'KeyW') {
      input.up = false;
      input.jumpHeld = false;
    }
    if (code === 'Space') input.jumpHeld = false;
  }

  function toggleMute() {
    save.muted = !save.muted;
    sfx.setMuted(save.muted);
    persistSave(save);
    syncHUD(true);
  }

  function bindTouchButton(el, onDown, onUp) {
    const start = (e) => {
      e.preventDefault();
      sfx.unlock();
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

  window.addEventListener('resize', resize);
  if (typeof ResizeObserver === 'function' && shell) {
    const observer = new ResizeObserver(resize);
    observer.observe(shell);
  }
  window.addEventListener('keydown', handleKeyDown, { passive: false });
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', () => {
    input.left = false;
    input.right = false;
    input.up = false;
    input.down = false;
    input.jumpHeld = false;
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (game.mode === 'playing' && e.button === 0) {
      sfx.unlock();
      input.flipBuffer = C.FLIP_BUFFER;
    }
  });

  ui.btnPlay.addEventListener('click', startGame);
  ui.btnRetry.addEventListener('click', startGame);
  ui.btnRestartPause.addEventListener('click', startGame);
  ui.btnResume.addEventListener('click', togglePause);
  ui.btnPause.addEventListener('click', togglePause);
  ui.btnMute.addEventListener('click', toggleMute);
  ui.btnMenu.addEventListener('click', () => resetWorld('title'));

  bindTouchButton(ui.touchLeft, () => { input.left = true; }, () => { input.left = false; });
  bindTouchButton(ui.touchRight, () => { input.right = true; }, () => { input.right = false; });
  bindTouchButton(ui.touchJump, () => { input.jumpBuffer = C.JUMP_BUFFER; input.jumpHeld = true; }, () => { input.jumpHeld = false; });
  bindTouchButton(ui.touchFlip, () => { input.flipBuffer = C.FLIP_BUFFER; });

  window.__MAGNETIC_CLIMBER__ = {
    getState: () => ({
      mode: game.mode,
      altitude: game.altitude,
      score: game.score,
      combo: game.combo,
      polarity: game.player?.polarity,
      x: Math.round(game.player?.x || 0),
      y: Math.round(game.player?.y || 0),
      plateCount: game.plates.length,
      canvasSize: { width: canvas.width, height: canvas.height, viewW, viewH },
    }),
  };

  resize();
  resetWorld('title');
  requestAnimationFrame(tick);
})();
