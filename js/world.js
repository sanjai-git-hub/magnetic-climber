(() => {
  'use strict';

  /**
   * Shared constants, zone themes, helpers, Starter Bay layout,
   * and procedural pattern generator for Magnetic Climber.
   */
  const CONSTANTS = {
    SHAFT_WIDTH: 640,
    PIXELS_PER_METER: 26,
    FIXED_DT: 1 / 60,

    PLAYER_W: 30,
    PLAYER_H: 34,

    GRAVITY: 1480,
    MAX_FALL: 880,
    MOVE_ACCEL_GROUND: 2500,
    MOVE_ACCEL_AIR: 1750,
    MAX_RUN_SPEED: 315,
    FRICTION_GROUND: 0.80,
    FRICTION_AIR: 0.94,
    JUMP_VEL: -595,
    JUMP_CUT: 0.56,
    COYOTE_TIME: 0.12,
    JUMP_BUFFER: 0.12,
    FLIP_COOLDOWN: 0.085,
    FLIP_BUFFER: 0.095,

    MAGNET_PULL_ACCEL: 2300,
    MAGNET_FIELD_PAD: 104,
    BOOSTER_FIELD_PAD: 120,
    REPULSE_SPEED: 665,
    REPULSE_BOOST_MULT: 1.38,
    REPULSE_PAD_BOUNCE: 610,
    CLING_WALL_SLIDE: 95,
    CLING_UP_SPEED: 145,
    CLING_CEIL_SPEED: 240,

    STORAGE_KEY: 'magnetic_climber_save_v1',
  };

  const ZONES = [
    {
      name: 'FOUNDRY BAY',
      minAlt: 0,
      skyTop: '#0b0f18',
      skyBot: '#1b141a',
      shaftBg: '#0f1420',
      shaftWall: '#1b2333',
      wallTrim: '#344158',
      accent: '#f09d51',
      ambient: 'rgba(255, 148, 77, 0.09)',
      gridColor: 'rgba(255, 195, 130, 0.04)',
      beamColor: 'rgba(255, 162, 82, 0.045)',
    },
    {
      name: 'TURBINE SHAFT',
      minAlt: 100,
      skyTop: '#081820',
      skyBot: '#102930',
      shaftBg: '#0a1720',
      shaftWall: '#152c36',
      wallTrim: '#2a5363',
      accent: '#48e0c2',
      ambient: 'rgba(72, 224, 194, 0.08)',
      gridColor: 'rgba(110, 235, 220, 0.045)',
      beamColor: 'rgba(78, 226, 200, 0.045)',
    },
    {
      name: 'SKY GANTRY',
      minAlt: 200,
      skyTop: '#0f1f3a',
      skyBot: '#1e3656',
      shaftBg: '#101f36',
      shaftWall: '#1b2f4e',
      wallTrim: '#3d5f8d',
      accent: '#ffd87a',
      ambient: 'rgba(255, 225, 148, 0.09)',
      gridColor: 'rgba(180, 218, 255, 0.05)',
      beamColor: 'rgba(255, 240, 185, 0.055)',
    },
    {
      name: 'STRATOSPHERE',
      minAlt: 300,
      skyTop: '#060b20',
      skyBot: '#131942',
      shaftBg: '#090e21',
      shaftWall: '#151d3f',
      wallTrim: '#425293',
      accent: '#a99cff',
      ambient: 'rgba(148, 130, 255, 0.1)',
      gridColor: 'rgba(170, 165, 255, 0.05)',
      beamColor: 'rgba(140, 210, 255, 0.05)',
    },
  ];

  const COLORS = {
    N: '#ff4d5f',
    NLight: '#ff96a1',
    NDark: '#8f1928',
    NGlow: 'rgba(255, 77, 95, 0.55)',
    S: '#2bd4ff',
    SLight: '#9beeff',
    SDark: '#0a6585',
    SGlow: 'rgba(43, 212, 255, 0.55)',
    gold: '#ffcf56',
    steel: '#687996',
    steelDark: '#2d3748',
    steelLight: '#9cb0cc',
    brass: '#d59a4a',
  };

  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const opp = (p) => (p === 'N' ? 'S' : 'N');

  function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  function lerpColor(hexA, hexB, t) {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    return `rgb(${Math.round(lerp(a[0], b[0], t))}, ${Math.round(lerp(a[1], b[1], t))}, ${Math.round(lerp(a[2], b[2], t))})`;
  }

  function addPlate(game, opts) {
    const p = {
      id: game.nextPlateId++,
      x: opts.x,
      y: opts.y,
      w: opts.w,
      h: opts.h,
      kind: opts.kind || 'neutral',
      polarity: opts.polarity || null,
      fieldPad: opts.fieldPad || (opts.kind === 'booster' ? CONSTANTS.BOOSTER_FIELD_PAD : CONSTANTS.MAGNET_FIELD_PAD),
      baseX: opts.x,
      baseY: opts.y,
      moveX: opts.moveX || 0,
      moveY: opts.moveY || 0,
      moveSpeed: opts.moveSpeed || 0,
      movePhase: opts.movePhase || 0,
      prevX: opts.x,
      prevY: opts.y,
      dx: 0,
      dy: 0,
      pulsePeriod: opts.pulsePeriod || 3.4,
      pulseTimer: opts.pulseOffset || 0,
      pulseWarning: false,
      fragileState: 0,
      fragileTimer: 0,
      hitFlash: 0,
    };
    game.plates.push(p);
    return p;
  }

  function addCell(game, x, y) {
    game.collectibles.push({
      kind: 'cell',
      x,
      y,
      baseY: y,
      r: 10,
      collected: false,
      phase: Math.random() * Math.PI * 2,
    });
  }

  function addSurgeCore(game, x, y) {
    game.collectibles.push({
      kind: 'surge',
      x,
      y,
      baseY: y,
      r: 14,
      collected: false,
      phase: Math.random() * Math.PI * 2,
    });
  }

  function addHazard(game, x, y, radius = 20, period = 3.2, offset = 0) {
    game.hazards.push({
      x,
      y,
      r: radius,
      period,
      timer: offset,
      state: 'idle',
      phase: Math.random() * Math.PI * 2,
    });
  }

  function addSign(game, x, y, text, sub = '', color = 'rgba(235, 244, 255, 0.52)') {
    game.signs.push({ x, y, text, sub, color });
  }

  function buildStarterBay(game) {
    const W = CONSTANTS.SHAFT_WIDTH;

    // Launch floor
    addPlate(game, { x: 80, y: 0, w: W - 160, h: 28, kind: 'neutral' });
    addSign(game, W / 2, -62, 'BAY 00', 'CLIMB TO THE SKY');

    // Step 1: Neutral girder up-right
    addPlate(game, { x: 350, y: -110, w: 170, h: 20, kind: 'neutral' });
    addCell(game, 435, -148);
    addSign(game, 215, -110, 'SPACE', 'JUMP');

    // Step 2: Left South magnet wall (player starts N -> attract & cling)
    addPlate(game, { x: 40, y: -330, w: 26, h: 175, kind: 'magnet', polarity: 'S' });
    addSign(game, 145, -268, 'N ↔ S', 'CLING', COLORS.SLight);
    addCell(game, 102, -255);
    addCell(game, 102, -300);

    // Step 3: Neutral landing ledge on right
    addPlate(game, { x: 300, y: -325, w: 140, h: 20, kind: 'neutral' });
    addSign(game, 235, -365, 'SHIFT / E', 'FLIP → LAUNCH!', COLORS.NLight);

    // Step 4: Right North wall
    addPlate(game, { x: W - 66, y: -555, w: 26, h: 180, kind: 'magnet', polarity: 'N' });
    addCell(game, W - 102, -455);
    addCell(game, W - 102, -505);

    // Step 5: Overhead South magnet rail bridging toward center
    addPlate(game, { x: 205, y: -580, w: 195, h: 26, kind: 'magnet', polarity: 'S' });
    addCell(game, 300, -520);
    addCell(game, 345, -520);

    // Step 6: Mid-bay girder + booster pad introduction
    addPlate(game, { x: 95, y: -690, w: 150, h: 20, kind: 'neutral' });
    addPlate(game, { x: 275, y: -700, w: 110, h: 24, kind: 'booster', polarity: 'N', fieldPad: 115 });
    addSign(game, 330, -752, 'BOOST PAD', 'MATCH TO LAUNCH', COLORS.gold);
    addCell(game, 330, -810);
    addCell(game, 330, -870);
    addCell(game, 330, -930);

    // Step 7: Landing balcony leading into procedural tower
    addPlate(game, { x: 180, y: -965, w: 280, h: 22, kind: 'neutral' });
    addSign(game, 320, -1012, 'SECTOR 01', 'IGNITION');

    game.generatedTopY = -965;
    game.lastAnchorX = 320;
  }

  function generateNextPattern(game) {
    const W = CONSTANTS.SHAFT_WIDTH;
    const topAlt = Math.max(0, Math.round((game.startY - game.generatedTopY) / CONSTANTS.PIXELS_PER_METER));
    const y0 = game.generatedTopY;
    game.patternCount++;

    const pool = ['chimney', 'stagger', 'trampoline', 'ceiling'];
    if (topAlt >= 35) pool.push('pulseGate', 'fragileSteps');
    if (topAlt >= 60) pool.push('shuttle', 'spire');
    if (topAlt >= 90) pool.push('arcGauntlet', 'boosterRun');

    const chosen = pick(pool);
    const pStart = Math.random() < 0.5 ? 'N' : 'S';

    if (chosen === 'chimney') {
      const rows = Math.random() < 0.5 ? 2 : 3;
      let curY = y0;
      let side = Math.random() < 0.5 ? 'left' : 'right';
      let pol = pStart;

      addPlate(game, { x: side === 'left' ? 110 : W - 240, y: curY - 108, w: 130, h: 18, kind: 'neutral' });
      curY -= 115;

      for (let i = 0; i < rows; i++) {
        const wallX = side === 'left' ? 54 + rand(0, 26) : W - 80 - rand(0, 26);
        const wallH = rand(145, 175);
        addPlate(game, { x: wallX, y: curY - wallH, w: 26, h: wallH, kind: 'magnet', polarity: pol });

        const cx = side === 'left' ? wallX + 54 : wallX - 28;
        addCell(game, cx, curY - wallH * 0.35);
        addCell(game, cx, curY - wallH * 0.72);

        if (i === 1 && rows === 3) {
          addPlate(game, { x: W / 2 - 48, y: curY - wallH * 0.5, w: 96, h: 18, kind: 'neutral' });
        }

        curY -= wallH + rand(24, 48);
        side = side === 'left' ? 'right' : 'left';
        pol = opp(pol);
      }

      const exitX = clamp(side === 'left' ? 170 : 300, 90, W - 260);
      addPlate(game, { x: exitX, y: curY, w: 170, h: 20, kind: 'neutral' });
      if (Math.random() < 0.32 && topAlt >= 45) {
        addSurgeCore(game, exitX + 85, curY - 46);
      }
      game.generatedTopY = curY;
      game.lastAnchorX = exitX + 85;
    } else if (chosen === 'stagger') {
      let curY = y0;
      let curX = game.lastAnchorX;
      for (let i = 0; i < 4; i++) {
        curY -= rand(105, 130);
        const dir = curX < W / 2 ? 1 : -1;
        const nextX = clamp(curX + dir * rand(110, 200), 80, W - 190);
        const isMag = i === 1 || i === 3 || Math.random() < 0.55;
        const w = isMag ? rand(96, 135) : rand(110, 155);
        addPlate(game, {
          x: nextX,
          y: curY,
          w,
          h: isMag ? 26 : 18,
          kind: isMag ? 'magnet' : 'neutral',
          polarity: isMag ? (i % 2 === 0 ? pStart : opp(pStart)) : null,
        });
        addCell(game, nextX + w / 2, curY - 38);
        if (topAlt >= 80 && i === 2 && Math.random() < 0.55) {
          addHazard(game, clamp(nextX + (dir > 0 ? -75 : w + 75), 95, W - 95), curY - 40, 18, 3.0, rand(0, 2));
        }
        curX = nextX + w / 2;
      }
      game.generatedTopY = curY;
      game.lastAnchorX = curX;
    } else if (chosen === 'trampoline') {
      let curY = y0 - 110;
      const padX = clamp(rand(170, W - 290), 120, W - 240);
      addPlate(game, { x: padX, y: curY, w: 120, h: 26, kind: 'booster', polarity: pStart, fieldPad: 120 });
      const perchX = padX < W / 2 ? padX + 165 : padX - 155;
      addPlate(game, { x: clamp(perchX, 55, W - 175), y: curY - 125, w: 120, h: 18, kind: 'neutral' });
      addCell(game, padX + 60, curY - 95);
      addCell(game, padX + 60, curY - 155);
      addCell(game, padX + 60, curY - 215);

      curY -= 260;
      const topX = clamp(padX - 55, 80, W - 310);
      addPlate(game, { x: topX, y: curY, w: 230, h: 20, kind: 'neutral' });
      const wallLeft = padX > W / 2;
      addPlate(game, { x: wallLeft ? 58 : W - 84, y: curY + 55, w: 26, h: 135, kind: 'magnet', polarity: opp(pStart) });
      game.generatedTopY = curY;
      game.lastAnchorX = topX + 115;
    } else if (chosen === 'ceiling') {
      let curY = y0 - 110;
      const startLeft = game.lastAnchorX < W / 2;
      addPlate(game, { x: startLeft ? 85 : W - 215, y: curY, w: 130, h: 18, kind: 'neutral' });

      const railW = 240;
      const railX = W / 2 - railW / 2;
      const railY = curY - 115;
      addPlate(game, { x: railX, y: railY, w: railW, h: 26, kind: 'magnet', polarity: pStart });
      addCell(game, railX + 55, railY + 56);
      addCell(game, railX + 120, railY + 56);
      addCell(game, railX + 185, railY + 56);
      addPlate(game, { x: W / 2 - 58, y: curY - 10, w: 116, h: 16, kind: 'fragile' });

      const exitX = startLeft ? W - 220 : 85;
      curY -= 215;
      addPlate(game, { x: exitX, y: curY, w: 135, h: 20, kind: 'neutral' });
      addCell(game, exitX + 68, curY - 38);
      addPlate(game, { x: startLeft ? W - 76 : 50, y: curY + 25, w: 26, h: 135, kind: 'magnet', polarity: opp(pStart) });

      game.generatedTopY = curY;
      game.lastAnchorX = exitX + 68;
    } else if (chosen === 'pulseGate') {
      let curY = y0 - 112;
      addPlate(game, { x: clamp(rand(85, 220), 75, W - 210), y: curY, w: 135, h: 18, kind: 'neutral' });

      const period = clamp(3.6 - topAlt * 0.003, 2.3, 3.6);
      curY -= 120;
      addPlate(game, { x: 75, y: curY - 95, w: 28, h: 135, kind: 'pulse', polarity: 'N', pulsePeriod: period, pulseOffset: 0 });
      addPlate(game, { x: W - 103, y: curY - 95, w: 28, h: 135, kind: 'pulse', polarity: 'S', pulsePeriod: period, pulseOffset: 0 });
      addPlate(game, { x: W / 2 - 55, y: curY, w: 110, h: 24, kind: 'pulse', polarity: 'N', pulsePeriod: period + 0.8, pulseOffset: 1.0 });
      addCell(game, W / 2, curY - 46);
      addCell(game, W / 2, curY - 96);

      curY -= 165;
      const exitX = clamp(rand(150, 320), 100, W - 260);
      addPlate(game, { x: exitX, y: curY, w: 160, h: 20, kind: 'neutral' });
      game.generatedTopY = curY;
      game.lastAnchorX = exitX + 80;
    } else if (chosen === 'fragileSteps') {
      let curY = y0;
      const sideLeft = Math.random() < 0.5;
      addPlate(game, { x: sideLeft ? 54 : W - 80, y: curY - 340, w: 26, h: 220, kind: 'magnet', polarity: pStart });

      let curX = game.lastAnchorX;
      for (let i = 0; i < 3; i++) {
        curY -= 112;
        const nx = clamp(curX + (i % 2 === 0 ? 120 : -130), 120, W - 230);
        addPlate(game, { x: nx, y: curY, w: 110, h: 17, kind: 'fragile' });
        addCell(game, nx + 55, curY - 36);
        curX = nx + 55;
      }

      curY -= 108;
      const topX = clamp(W / 2 - 80, 90, W - 250);
      addPlate(game, { x: topX, y: curY, w: 160, h: 20, kind: 'neutral' });
      game.generatedTopY = curY;
      game.lastAnchorX = topX + 80;
    } else if (chosen === 'shuttle') {
      let curY = y0 - 115;
      addPlate(game, {
        x: W / 2 - 58,
        y: curY,
        w: 116,
        h: 24,
        kind: 'shuttle',
        polarity: pStart,
        moveX: 165,
        moveSpeed: clamp(1.15 + topAlt * 0.002, 1.15, 2.0),
        movePhase: Math.random() * Math.PI * 2,
      });
      addCell(game, W / 2 - 90, curY - 40);
      addCell(game, W / 2 + 90, curY - 40);

      curY -= 122;
      addPlate(game, { x: 95, y: curY, w: 115, h: 22, kind: 'magnet', polarity: opp(pStart) });
      addPlate(game, { x: W - 210, y: curY, w: 115, h: 22, kind: 'magnet', polarity: pStart });

      curY -= 118;
      addPlate(game, {
        x: W / 2 - 58,
        y: curY,
        w: 116,
        h: 24,
        kind: 'shuttle',
        polarity: opp(pStart),
        moveX: 145,
        moveSpeed: clamp(1.3 + topAlt * 0.002, 1.3, 2.2),
        movePhase: Math.PI * 0.5,
      });
      addCell(game, W / 2, curY - 44);

      curY -= 110;
      addPlate(game, { x: W / 2 - 85, y: curY, w: 170, h: 20, kind: 'neutral' });
      game.generatedTopY = curY;
      game.lastAnchorX = W / 2;
    } else if (chosen === 'spire') {
      let curY = y0;
      for (let i = 0; i < 4; i++) {
        curY -= 112;
        const bx = W / 2 - 46 + (i % 2 === 0 ? -1 : 1) * rand(38, 72);
        addPlate(game, {
          x: bx,
          y: curY,
          w: 92,
          h: 34,
          kind: i === 0 ? 'booster' : 'magnet',
          polarity: i % 2 === 0 ? pStart : opp(pStart),
        });
        addCell(game, bx + 46, curY - 38);
      }
      if (Math.random() < 0.45) addSurgeCore(game, W / 2, curY - 68);
      curY -= 115;
      addPlate(game, { x: W / 2 - 90, y: curY, w: 180, h: 20, kind: 'neutral' });
      game.generatedTopY = curY;
      game.lastAnchorX = W / 2;
    } else if (chosen === 'arcGauntlet') {
      let curY = y0 - 115;
      addPlate(game, { x: 75, y: curY, w: 115, h: 18, kind: 'neutral' });
      addPlate(game, { x: W - 190, y: curY, w: 115, h: 18, kind: 'neutral' });
      addPlate(game, { x: W / 2 - 52, y: curY + 12, w: 104, h: 26, kind: 'booster', polarity: pStart });

      addHazard(game, W / 2, curY - 98, 22, 3.0, 0.2);
      addCell(game, W / 2, curY - 160);
      addCell(game, W / 2, curY - 210);

      curY -= 125;
      addPlate(game, { x: 88, y: curY, w: 105, h: 24, kind: 'magnet', polarity: opp(pStart) });
      addPlate(game, { x: W - 193, y: curY, w: 105, h: 24, kind: 'magnet', polarity: pStart });

      curY -= 130;
      addPlate(game, { x: W / 2 - 95, y: curY, w: 190, h: 20, kind: 'neutral' });
      addSurgeCore(game, W / 2, curY - 46);
      game.generatedTopY = curY;
      game.lastAnchorX = W / 2;
    } else {
      let curY = y0 - 110;
      addPlate(game, { x: 135, y: curY, w: 110, h: 26, kind: 'booster', polarity: pStart });
      addPlate(game, { x: W - 245, y: curY - 180, w: 110, h: 26, kind: 'booster', polarity: opp(pStart) });
      addPlate(game, { x: W / 2 - 52, y: curY - 100, w: 104, h: 18, kind: 'neutral' });

      addCell(game, 190, curY - 78);
      addCell(game, 190, curY - 135);
      addCell(game, W - 190, curY - 260);
      addCell(game, W - 190, curY - 320);

      curY -= 380;
      addPlate(game, { x: W / 2 - 95, y: curY, w: 190, h: 20, kind: 'neutral' });
      game.generatedTopY = curY;
      game.lastAnchorX = W / 2;
    }
  }

  window.MC_WORLD = {
    CONSTANTS,
    ZONES,
    COLORS,
    clamp,
    lerp,
    rand,
    opp,
    lerpColor,
    buildStarterBay,
    generateNextPattern,
  };
})();
