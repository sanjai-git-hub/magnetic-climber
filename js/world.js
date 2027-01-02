(() => {
  'use strict';

  const MC = (window.MagneticClimber = window.MagneticClimber || {});
  const { config, utils } = MC;
  const { clamp, rand, pick, oppositePolarity: opp } = utils;
  const { world: W_CFG, magnet: M_CFG, colors: COLORS } = config;

  /**
   * Level generation module: entity factories, hand-crafted Starter Bay,
   * and guaranteed-reachable procedural climb patterns.
   */
  function addPlate(state, opts) {
    const p = {
      id: state.nextPlateId++,
      x: opts.x,
      y: opts.y,
      w: opts.w,
      h: opts.h,
      kind: opts.kind || 'neutral',
      polarity: opts.polarity || null,
      fieldPad: opts.fieldPad || (opts.kind === 'booster' ? M_CFG.BOOSTER_FIELD_PAD : M_CFG.FIELD_PAD),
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
    state.plates.push(p);
    return p;
  }

  function addCell(state, x, y) {
    state.collectibles.push({
      kind: 'cell',
      x,
      y,
      baseY: y,
      r: 10,
      collected: false,
      phase: Math.random() * Math.PI * 2,
    });
  }

  function addSurgeCore(state, x, y) {
    state.collectibles.push({
      kind: 'surge',
      x,
      y,
      baseY: y,
      r: 14,
      collected: false,
      phase: Math.random() * Math.PI * 2,
    });
  }

  function addHazard(state, x, y, radius = 20, period = 3.2, offset = 0) {
    state.hazards.push({
      x,
      y,
      r: radius,
      period,
      timer: offset,
      state: 'idle',
      phase: Math.random() * Math.PI * 2,
    });
  }

  function addSign(state, x, y, text, sub = '', color = 'rgba(235, 244, 255, 0.52)') {
    state.signs.push({ x, y, text, sub, color });
  }

  function addStaticObstacle(state, x, y, w, h, label = '') {
    state.staticObstacles.push({ x, y, w, h, label });
  }

  function addMovingHazard(state, opts) {
    state.movingHazards.push({
      x: opts.x,
      y: opts.y,
      w: opts.w || 28,
      h: opts.h || 28,
      baseX: opts.x,
      baseY: opts.y,
      axis: opts.axis || 'x',
      min: opts.min,
      max: opts.max,
      speed: opts.speed || 120,
      dir: opts.dir || 1,
      phase: Math.random() * Math.PI * 2,
    });
  }

  /**
   * Two-level Campaign Mode builder.
   * Level 1: Magnetic Climbing (two-step magnetic climb, static obstacles, clear goal)
   * Level 2: Advanced Magnetic Challenge (dual magnetic targets, narrow platforms, moving hazards)
   */
  function buildCampaignLevel(state, levelNum) {
    const W = W_CFG.SHAFT_WIDTH;
    state.staticObstacles = [];
    state.movingHazards = [];
    state.goal = null;
    state.spawnX = 110;
    state.spawnY = -P_CFG_H();

    function P_CFG_H() {
      return MC.config.player.H;
    }

    if (levelNum === 1) {
      // Starting platform
      addPlate(state, { x: 40, y: 0, w: 220, h: 26, kind: 'neutral' });
      addSign(state, 150, -68, 'LEVEL 1', 'MAGNETIC CLIMBING', COLORS.SLight);

      // Step 1: First strategic magnetic surface (South pole - attracts player's North pole)
      addPlate(state, { x: 355, y: -185, w: 28, h: 165, kind: 'magnet', polarity: 'S', fieldPad: 130 });
      addSign(state, 285, -135, 'HOLD E', 'ATTRACT', COLORS.SLight);
      addCell(state, 315, -110);
      addCell(state, 315, -155);

      // Elevated mid platform + static obstacle barrier
      addPlate(state, { x: 140, y: -230, w: 170, h: 22, kind: 'neutral' });
      addStaticObstacle(state, 285, -14, 150, 14, 'HAZARD');

      // Step 2: Second strategic magnetic surface (vertical cyan surface higher up)
      addPlate(state, { x: 52, y: -445, w: 28, h: 175, kind: 'magnet', polarity: 'S', fieldPad: 130 });
      addSign(state, 175, -370, 'STEP 2', 'CLIMB UP', COLORS.SLight);
      addCell(state, 118, -335);
      addCell(state, 118, -390);

      // Upper resting platform before final jump
      addPlate(state, { x: 255, y: -455, w: 135, h: 22, kind: 'neutral' });
      addStaticObstacle(state, 180, -244, 34, 14);

      // Goal platform & destination beacon
      addPlate(state, { x: 430, y: -510, w: 165, h: 24, kind: 'neutral' });
      addSign(state, 512, -595, 'EXIT', 'LEVEL 1 CLEAR', '#52f7b8');
      state.goal = { x: 472, y: -578, w: 80, h: 68, label: 'EXIT' };
      addCell(state, 512, -535);

      state.spawnX = 110;
      state.spawnY = -P_CFG_H();
      state.generatedTopY = -650;
      state.lastAnchorX = 512;
      return;
    }

    // Level 2: Advanced Magnetic Challenge
    state.spawnX = 85;
    state.spawnY = -P_CFG_H();

    // Starting platform
    addPlate(state, { x: 40, y: 0, w: 155, h: 26, kind: 'neutral' });
    addSign(state, 130, -68, 'LEVEL 2', 'DUAL MAGNET CHALLENGE', COLORS.gold);

    // Narrow platform section 1 with horizontal moving hazard
    addPlate(state, { x: 270, y: -65, w: 95, h: 20, kind: 'neutral' });
    addMovingHazard(state, { x: 240, y: -115, w: 30, h: 24, axis: 'x', min: 195, max: 430, speed: 125 });

    // Dual Magnetic Target Pair 1 (left & right vertical magnets pull together toward center)
    addPlate(state, { x: 52, y: -335, w: 28, h: 170, kind: 'magnet', polarity: 'S', fieldPad: 155 });
    addPlate(state, { x: W - 80, y: -335, w: 28, h: 170, kind: 'magnet', polarity: 'S', fieldPad: 155 });
    addSign(state, W / 2, -255, 'DUAL TARGET', 'HOLD E TO BALANCE', COLORS.SLight);
    addCell(state, W / 2 - 45, -225);
    addCell(state, W / 2 + 45, -225);

    // Narrow center platform with vertical moving hazard nearby
    addPlate(state, { x: W / 2 - 50, y: -335, w: 100, h: 20, kind: 'neutral' });
    addMovingHazard(state, { x: 165, y: -380, w: 26, h: 26, axis: 'y', min: -505, max: -290, speed: 110 });
    addMovingHazard(state, { x: W - 191, y: -475, w: 26, h: 26, axis: 'y', min: -505, max: -290, speed: 110, dir: -1 });

    // Dual Magnetic Target Pair 2 (upper overhead pair leading to goal)
    addPlate(state, { x: 135, y: -515, w: 105, h: 24, kind: 'magnet', polarity: 'S', fieldPad: 145 });
    addPlate(state, { x: W - 240, y: -515, w: 105, h: 24, kind: 'magnet', polarity: 'S', fieldPad: 145 });
    addMovingHazard(state, { x: W / 2 - 15, y: -565, w: 30, h: 22, axis: 'x', min: 150, max: W - 180, speed: 145 });
    addCell(state, W / 2, -460);

    // Final narrow goal platform (visible within one screen from upper section)
    addPlate(state, { x: W / 2 - 75, y: -620, w: 150, h: 24, kind: 'neutral' });
    addSign(state, W / 2, -708, 'VICTORY', 'FINAL EXIT', '#52f7b8');
    state.goal = { x: W / 2 - 42, y: -688, w: 84, h: 68, label: 'EXIT' };

    state.generatedTopY = -740;
    state.lastAnchorX = W / 2;
  }

  function buildStarterBay(state) {
    const W = W_CFG.SHAFT_WIDTH;

    addPlate(state, { x: 80, y: 0, w: W - 160, h: 28, kind: 'neutral' });
    addSign(state, W / 2, -62, 'BAY 00', 'CLIMB TO THE SKY');

    addPlate(state, { x: 350, y: -110, w: 170, h: 20, kind: 'neutral' });
    addCell(state, 435, -148);
    addSign(state, 215, -110, 'SPACE', 'JUMP');

    addPlate(state, { x: 40, y: -330, w: 26, h: 175, kind: 'magnet', polarity: 'S' });
    addSign(state, 145, -268, 'N ↔ S', 'CLING', COLORS.SLight);
    addCell(state, 102, -255);
    addCell(state, 102, -300);

    addPlate(state, { x: 300, y: -325, w: 140, h: 20, kind: 'neutral' });
    addSign(state, 235, -365, 'SHIFT / J', 'FLIP → LAUNCH!', COLORS.NLight);

    addPlate(state, { x: W - 66, y: -555, w: 26, h: 180, kind: 'magnet', polarity: 'N' });
    addCell(state, W - 102, -455);
    addCell(state, W - 102, -505);

    addPlate(state, { x: 205, y: -580, w: 195, h: 26, kind: 'magnet', polarity: 'S' });
    addCell(state, 300, -520);
    addCell(state, 345, -520);

    addPlate(state, { x: 95, y: -690, w: 150, h: 20, kind: 'neutral' });
    addPlate(state, { x: 275, y: -700, w: 110, h: 24, kind: 'booster', polarity: 'N', fieldPad: 115 });
    addSign(state, 330, -752, 'BOOST PAD', 'MATCH TO LAUNCH', COLORS.gold);
    addCell(state, 330, -810);
    addCell(state, 330, -870);
    addCell(state, 330, -930);

    addPlate(state, { x: 180, y: -965, w: 280, h: 22, kind: 'neutral' });
    addSign(state, 320, -1012, 'SECTOR 01', 'IGNITION');

    state.generatedTopY = -965;
    state.lastAnchorX = 320;
  }

  function generateNextPattern(state) {
    const W = W_CFG.SHAFT_WIDTH;
    const topAlt = Math.max(0, Math.round((state.startY - state.generatedTopY) / W_CFG.PIXELS_PER_METER));
    const y0 = state.generatedTopY;
    state.patternCount++;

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

      addPlate(state, { x: side === 'left' ? 110 : W - 240, y: curY - 108, w: 130, h: 18, kind: 'neutral' });
      curY -= 115;

      for (let i = 0; i < rows; i++) {
        const wallX = side === 'left' ? 54 + rand(0, 26) : W - 80 - rand(0, 26);
        const wallH = rand(145, 175);
        addPlate(state, { x: wallX, y: curY - wallH, w: 26, h: wallH, kind: 'magnet', polarity: pol });

        const cx = side === 'left' ? wallX + 54 : wallX - 28;
        addCell(state, cx, curY - wallH * 0.35);
        addCell(state, cx, curY - wallH * 0.72);

        if (i === 1 && rows === 3) {
          addPlate(state, { x: W / 2 - 48, y: curY - wallH * 0.5, w: 96, h: 18, kind: 'neutral' });
        }

        curY -= wallH + rand(24, 48);
        side = side === 'left' ? 'right' : 'left';
        pol = opp(pol);
      }

      const exitX = clamp(side === 'left' ? 170 : 300, 90, W - 260);
      addPlate(state, { x: exitX, y: curY, w: 170, h: 20, kind: 'neutral' });
      if (Math.random() < 0.32 && topAlt >= 45) {
        addSurgeCore(state, exitX + 85, curY - 46);
      }
      state.generatedTopY = curY;
      state.lastAnchorX = exitX + 85;
    } else if (chosen === 'stagger') {
      let curY = y0;
      let curX = state.lastAnchorX;
      for (let i = 0; i < 4; i++) {
        curY -= rand(105, 130);
        const dir = curX < W / 2 ? 1 : -1;
        const nextX = clamp(curX + dir * rand(110, 200), 80, W - 190);
        const isMag = i === 1 || i === 3 || Math.random() < 0.55;
        const w = isMag ? rand(96, 135) : rand(110, 155);
        addPlate(state, {
          x: nextX,
          y: curY,
          w,
          h: isMag ? 26 : 18,
          kind: isMag ? 'magnet' : 'neutral',
          polarity: isMag ? (i % 2 === 0 ? pStart : opp(pStart)) : null,
        });
        addCell(state, nextX + w / 2, curY - 38);
        if (topAlt >= 80 && i === 2 && Math.random() < 0.55) {
          addHazard(state, clamp(nextX + (dir > 0 ? -75 : w + 75), 95, W - 95), curY - 40, 18, 3.0, rand(0, 2));
        }
        curX = nextX + w / 2;
      }
      state.generatedTopY = curY;
      state.lastAnchorX = curX;
    } else if (chosen === 'trampoline') {
      let curY = y0 - 110;
      const padX = clamp(rand(170, W - 290), 120, W - 240);
      addPlate(state, { x: padX, y: curY, w: 120, h: 26, kind: 'booster', polarity: pStart, fieldPad: 120 });
      const perchX = padX < W / 2 ? padX + 165 : padX - 155;
      addPlate(state, { x: clamp(perchX, 55, W - 175), y: curY - 125, w: 120, h: 18, kind: 'neutral' });
      addCell(state, padX + 60, curY - 95);
      addCell(state, padX + 60, curY - 155);
      addCell(state, padX + 60, curY - 215);

      curY -= 260;
      const topX = clamp(padX - 55, 80, W - 310);
      addPlate(state, { x: topX, y: curY, w: 230, h: 20, kind: 'neutral' });
      const wallLeft = padX > W / 2;
      addPlate(state, { x: wallLeft ? 58 : W - 84, y: curY + 55, w: 26, h: 135, kind: 'magnet', polarity: opp(pStart) });
      state.generatedTopY = curY;
      state.lastAnchorX = topX + 115;
    } else if (chosen === 'ceiling') {
      let curY = y0 - 110;
      const startLeft = state.lastAnchorX < W / 2;
      addPlate(state, { x: startLeft ? 85 : W - 215, y: curY, w: 130, h: 18, kind: 'neutral' });

      const railW = 240;
      const railX = W / 2 - railW / 2;
      const railY = curY - 115;
      addPlate(state, { x: railX, y: railY, w: railW, h: 26, kind: 'magnet', polarity: pStart });
      addCell(state, railX + 55, railY + 56);
      addCell(state, railX + 120, railY + 56);
      addCell(state, railX + 185, railY + 56);
      addPlate(state, { x: W / 2 - 58, y: curY - 10, w: 116, h: 16, kind: 'fragile' });

      const exitX = startLeft ? W - 220 : 85;
      curY -= 215;
      addPlate(state, { x: exitX, y: curY, w: 135, h: 20, kind: 'neutral' });
      addCell(state, exitX + 68, curY - 38);
      addPlate(state, { x: startLeft ? W - 76 : 50, y: curY + 25, w: 26, h: 135, kind: 'magnet', polarity: opp(pStart) });

      state.generatedTopY = curY;
      state.lastAnchorX = exitX + 68;
    } else if (chosen === 'pulseGate') {
      let curY = y0 - 112;
      addPlate(state, { x: clamp(rand(85, 220), 75, W - 210), y: curY, w: 135, h: 18, kind: 'neutral' });

      const period = clamp(3.6 - topAlt * 0.003, 2.3, 3.6);
      curY -= 120;
      addPlate(state, { x: 75, y: curY - 95, w: 28, h: 135, kind: 'pulse', polarity: 'N', pulsePeriod: period, pulseOffset: 0 });
      addPlate(state, { x: W - 103, y: curY - 95, w: 28, h: 135, kind: 'pulse', polarity: 'S', pulsePeriod: period, pulseOffset: 0 });
      addPlate(state, { x: W / 2 - 55, y: curY, w: 110, h: 24, kind: 'pulse', polarity: 'N', pulsePeriod: period + 0.8, pulseOffset: 1.0 });
      addCell(state, W / 2, curY - 46);
      addCell(state, W / 2, curY - 96);

      curY -= 165;
      const exitX = clamp(rand(150, 320), 100, W - 260);
      addPlate(state, { x: exitX, y: curY, w: 160, h: 20, kind: 'neutral' });
      state.generatedTopY = curY;
      state.lastAnchorX = exitX + 80;
    } else if (chosen === 'fragileSteps') {
      let curY = y0;
      const sideLeft = Math.random() < 0.5;
      addPlate(state, { x: sideLeft ? 54 : W - 80, y: curY - 340, w: 26, h: 220, kind: 'magnet', polarity: pStart });

      let curX = state.lastAnchorX;
      for (let i = 0; i < 3; i++) {
        curY -= 112;
        const nx = clamp(curX + (i % 2 === 0 ? 120 : -130), 120, W - 230);
        addPlate(state, { x: nx, y: curY, w: 110, h: 17, kind: 'fragile' });
        addCell(state, nx + 55, curY - 36);
        curX = nx + 55;
      }

      curY -= 108;
      const topX = clamp(W / 2 - 80, 90, W - 250);
      addPlate(state, { x: topX, y: curY, w: 160, h: 20, kind: 'neutral' });
      state.generatedTopY = curY;
      state.lastAnchorX = topX + 80;
    } else if (chosen === 'shuttle') {
      let curY = y0 - 115;
      addPlate(state, {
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
      addCell(state, W / 2 - 90, curY - 40);
      addCell(state, W / 2 + 90, curY - 40);

      curY -= 122;
      addPlate(state, { x: 95, y: curY, w: 115, h: 22, kind: 'magnet', polarity: opp(pStart) });
      addPlate(state, { x: W - 210, y: curY, w: 115, h: 22, kind: 'magnet', polarity: pStart });

      curY -= 118;
      addPlate(state, {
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
      addCell(state, W / 2, curY - 44);

      curY -= 110;
      addPlate(state, { x: W / 2 - 85, y: curY, w: 170, h: 20, kind: 'neutral' });
      state.generatedTopY = curY;
      state.lastAnchorX = W / 2;
    } else if (chosen === 'spire') {
      let curY = y0;
      for (let i = 0; i < 4; i++) {
        curY -= 112;
        const bx = W / 2 - 46 + (i % 2 === 0 ? -1 : 1) * rand(38, 72);
        addPlate(state, {
          x: bx,
          y: curY,
          w: 92,
          h: 34,
          kind: i === 0 ? 'booster' : 'magnet',
          polarity: i % 2 === 0 ? pStart : opp(pStart),
        });
        addCell(state, bx + 46, curY - 38);
      }
      if (Math.random() < 0.45) addSurgeCore(state, W / 2, curY - 68);
      curY -= 115;
      addPlate(state, { x: W / 2 - 90, y: curY, w: 180, h: 20, kind: 'neutral' });
      state.generatedTopY = curY;
      state.lastAnchorX = W / 2;
    } else if (chosen === 'arcGauntlet') {
      let curY = y0 - 115;
      addPlate(state, { x: 75, y: curY, w: 115, h: 18, kind: 'neutral' });
      addPlate(state, { x: W - 190, y: curY, w: 115, h: 18, kind: 'neutral' });
      addPlate(state, { x: W / 2 - 52, y: curY + 12, w: 104, h: 26, kind: 'booster', polarity: pStart });

      addHazard(state, W / 2, curY - 98, 22, 3.0, 0.2);
      addCell(state, W / 2, curY - 160);
      addCell(state, W / 2, curY - 210);

      curY -= 125;
      addPlate(state, { x: 88, y: curY, w: 105, h: 24, kind: 'magnet', polarity: opp(pStart) });
      addPlate(state, { x: W - 193, y: curY, w: 105, h: 24, kind: 'magnet', polarity: pStart });

      curY -= 130;
      addPlate(state, { x: W / 2 - 95, y: curY, w: 190, h: 20, kind: 'neutral' });
      addSurgeCore(state, W / 2, curY - 46);
      state.generatedTopY = curY;
      state.lastAnchorX = W / 2;
    } else {
      let curY = y0 - 110;
      addPlate(state, { x: 135, y: curY, w: 110, h: 26, kind: 'booster', polarity: pStart });
      addPlate(state, { x: W - 245, y: curY - 180, w: 110, h: 26, kind: 'booster', polarity: opp(pStart) });
      addPlate(state, { x: W / 2 - 52, y: curY - 100, w: 104, h: 18, kind: 'neutral' });

      addCell(state, 190, curY - 78);
      addCell(state, 190, curY - 135);
      addCell(state, W - 190, curY - 260);
      addCell(state, W - 190, curY - 320);

      curY -= 380;
      addPlate(state, { x: W / 2 - 95, y: curY, w: 190, h: 20, kind: 'neutral' });
      state.generatedTopY = curY;
      state.lastAnchorX = W / 2;
    }
  }

  MC.world = {
    addPlate,
    addCell,
    addSurgeCore,
    addHazard,
    addSign,
    addStaticObstacle,
    addMovingHazard,
    buildStarterBay,
    buildCampaignLevel,
    generateNextPattern,
  };
})();
