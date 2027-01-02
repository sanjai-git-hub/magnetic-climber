(() => {
  'use strict';

  const MC = (window.MagneticClimber = window.MagneticClimber || {});
  const { config, utils } = MC;
  const { clamp, lerp, lerpColor, closestPointOnRect, getPlateEffectivePolarity } = utils;
  const { world: W_CFG, player: P_CFG, canvas: CV_CFG, colors: COLORS, zones: ZONES } = config;

  /**
   * Pure Canvas 2D renderer and responsive viewport manager.
   * Contains zero physics or game-state mutation logic.
   */
  class GameRenderer {
    constructor(shell, canvas) {
      if (!canvas) {
        throw new Error('MagneticClimber.GameRenderer: missing #game-canvas element.');
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('MagneticClimber.GameRenderer: could not initialize 2D canvas context.');
      }

      this.shell = shell;
      this.canvas = canvas;
      this.ctx = ctx;

      this.viewW = 1280;
      this.viewH = 720;
      this.dpr = 1;
      this.worldScale = 1;
      this.shaftScreenX = 0;

      this._onResize = this.resize.bind(this);
      this._observer = null;
    }

    attach() {
      this.resize();
      window.addEventListener('resize', this._onResize);
      if (typeof ResizeObserver === 'function' && this.shell) {
        this._observer = new ResizeObserver(this._onResize);
        this._observer.observe(this.shell);
      }
    }

    detach() {
      window.removeEventListener('resize', this._onResize);
      if (this._observer) {
        this._observer.disconnect();
        this._observer = null;
      }
    }

    resize() {
      const rect = this.shell && this.shell.getBoundingClientRect ? this.shell.getBoundingClientRect() : null;
      const nextW = Math.max(1, Math.round((rect && rect.width) || window.innerWidth));
      const nextH = Math.max(1, Math.round((rect && rect.height) || window.innerHeight));
      const nextDpr = Math.min(window.devicePixelRatio || 1, CV_CFG.MAX_DPR);

      const pixelW = Math.round(nextW * nextDpr);
      const pixelH = Math.round(nextH * nextDpr);

      this.viewW = nextW;
      this.viewH = nextH;
      this.dpr = nextDpr;

      // Only reallocate the backing canvas buffer when dimensions actually change
      if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
        this.canvas.width = pixelW;
        this.canvas.height = pixelH;
      }
      this.canvas.style.width = `${this.viewW}px`;
      this.canvas.style.height = `${this.viewH}px`;
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      const scaleW = this.viewW / W_CFG.SHAFT_WIDTH;
      const scaleH = this.viewH / CV_CFG.TARGET_HEIGHT;
      this.worldScale = clamp(
        Math.min(scaleW, Math.max(CV_CFG.MIN_HEIGHT_SCALE, scaleH * CV_CFG.HEIGHT_SCALE_BIAS)),
        CV_CFG.MIN_SCALE,
        CV_CFG.MAX_SCALE
      );
      this.shaftScreenX = (this.viewW - W_CFG.SHAFT_WIDTH * this.worldScale) / 2;
    }

    getViewport() {
      return {
        viewW: this.viewW,
        viewH: this.viewH,
        visibleH: this.viewH / this.worldScale,
        worldScale: this.worldScale,
        shaftScreenX: this.shaftScreenX,
        canvasW: this.canvas.width,
        canvasH: this.canvas.height,
      };
    }

    _drawCampaignEntities(state) {
      if (state.gameMode !== 'campaign') return;
      const ctx = this.ctx;

      // Static obstacles (industrial hazard barriers)
      if (state.staticObstacles) {
        for (const obs of state.staticObstacles) {
          ctx.save();
          ctx.fillStyle = '#3d1520';
          ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
          ctx.strokeStyle = '#ff4d5f';
          ctx.lineWidth = 2;
          ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);
          // Diagonal hazard stripes
          ctx.beginPath();
          for (let sx = obs.x; sx < obs.x + obs.w; sx += 12) {
            ctx.moveTo(sx, obs.y + obs.h);
            ctx.lineTo(Math.min(sx + 8, obs.x + obs.w), obs.y);
          }
          ctx.strokeStyle = 'rgba(255, 77, 95, 0.55)';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }
      }

      // Moving hazards (horizontal/vertical plasma drones with track guide)
      if (state.movingHazards) {
        for (const h of state.movingHazards) {
          ctx.save();
          // Guide track line
          ctx.strokeStyle = 'rgba(255, 92, 92, 0.25)';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          if (h.axis === 'x') {
            ctx.moveTo(h.min, h.y + h.h / 2);
            ctx.lineTo(h.max, h.y + h.h / 2);
          } else {
            ctx.moveTo(h.x + h.w / 2, h.min);
            ctx.lineTo(h.x + h.w / 2, h.max);
          }
          ctx.stroke();
          ctx.setLineDash([]);

          // Hazard body
          const cx = h.x + h.w / 2;
          const cy = h.y + h.h / 2;
          const pulse = 0.75 + Math.sin(h.phase) * 0.25;
          ctx.shadowColor = '#ff3b5c';
          ctx.shadowBlur = 14 * pulse;
          ctx.fillStyle = '#ff3b5c';
          ctx.beginPath();
          ctx.roundRect(h.x, h.y, h.w, h.h, 6);
          ctx.fill();
          ctx.shadowBlur = 0;

          ctx.fillStyle = '#fff1f3';
          ctx.beginPath();
          ctx.arc(cx, cy, Math.min(h.w, h.h) * 0.24, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Goal destination zone
      if (state.goal) {
        const g = state.goal;
        const cx = g.x + g.w / 2;
        const cy = g.y + g.h / 2;
        const pulse = 0.65 + Math.sin(state.time * 4.5) * 0.35;
        ctx.save();
        ctx.shadowColor = '#52f7b8';
        ctx.shadowBlur = 20 * pulse;
        ctx.fillStyle = 'rgba(82, 247, 184, 0.16)';
        ctx.strokeStyle = '#52f7b8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(g.x, g.y, g.w, g.h, 10);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.fillStyle = '#b9ffe2';
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(g.label || 'EXIT', cx, cy);
        ctx.restore();
      }
    }

    render(state) {
      // Keep crisp scaling if the window moves between 1x and HiDPI monitors
      const currentDpr = Math.min(window.devicePixelRatio || 1, CV_CFG.MAX_DPR);
      if (currentDpr !== this.dpr) {
        this.resize();
      }

      const ctx = this.ctx;
      const zone = this._getBlendedZone(state.altitude);
      this._drawBackground(zone, state);

      ctx.save();
      ctx.translate(
        this.shaftScreenX + state.shakeX * this.worldScale,
        state.shakeY * this.worldScale
      );
      ctx.scale(this.worldScale, this.worldScale);
      ctx.translate(0, -state.cameraY);

      this._drawShaftInterior(zone, state);
      this._drawPlates(state);
      this._drawCampaignEntities(state);
      this._drawCollectibles(state);
      this._drawHazards(state);
      this._drawMagnetTether(state);
      this._drawPlayer(state);
      if (state.gameMode !== 'campaign') {
        this._drawTide(state);
      }
      this._drawParticlesAndFX(state);

      ctx.restore();

      // Speed lines during high-velocity launches
      if (state.mode === 'playing' && state.player.vy < -560) {
        const intensity = clamp((-state.player.vy - 560) / 340, 0, 0.45);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 255, 255, ${intensity * 0.55})`;
        ctx.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
          const lx = ((i * 197 + Math.floor(state.time * 40) * 13) % W_CFG.SHAFT_WIDTH) * this.worldScale + this.shaftScreenX;
          const ly = (i * 211 + state.time * 1600) % this.viewH;
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx, ly + 70);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Brief zone transition color flash
      if (state.zoneFlash > 0) {
        ctx.fillStyle = ZONES[state.zoneIndex].accent;
        ctx.globalAlpha = Math.min(1, state.zoneFlash) * 0.14;
        ctx.fillRect(0, 0, this.viewW, this.viewH);
        ctx.globalAlpha = 1;
      }
    }

    _getBlendedZone(alt) {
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

    _roundedRectPath(x, y, w, h, r) {
      const c = this.ctx;
      const rad = Math.min(r, w / 2, h / 2);
      c.beginPath();
      c.moveTo(x + rad, y);
      c.arcTo(x + w, y, x + w, y + h, rad);
      c.arcTo(x + w, y + h, x, y + h, rad);
      c.arcTo(x, y + h, x, y, rad);
      c.arcTo(x, y, x + w, y, rad);
      c.closePath();
    }

    _drawBackground(zone, state) {
      const ctx = this.ctx;
      const grad = ctx.createLinearGradient(0, 0, 0, this.viewH);
      grad.addColorStop(0, zone.skyTop);
      grad.addColorStop(1, zone.skyBot);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.viewW, this.viewH);

      const scrollSlow = (-state.cameraY * 0.22) % 160;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.lineWidth = 2;
      for (let y = scrollSlow - 160; y < this.viewH + 160; y += 160) {
        if (this.shaftScreenX > 20) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(this.shaftScreenX, y + 80);
          ctx.moveTo(0, y + 80);
          ctx.lineTo(this.shaftScreenX, y);
          ctx.stroke();
        }
        const rightStart = this.shaftScreenX + W_CFG.SHAFT_WIDTH * this.worldScale;
        if (rightStart < this.viewW - 20) {
          ctx.beginPath();
          ctx.moveTo(rightStart, y);
          ctx.lineTo(this.viewW, y + 80);
          ctx.moveTo(rightStart, y + 80);
          ctx.lineTo(this.viewW, y);
          ctx.stroke();
        }
      }

      ctx.fillStyle = zone.beamColor;
      for (let i = 0; i < 3; i++) {
        const bx = this.viewW * (0.18 + i * 0.34) + Math.sin(state.time * 0.2 + i) * 28;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx + 110, 0);
        ctx.lineTo(bx - 160, this.viewH);
        ctx.lineTo(bx - 270, this.viewH);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    _drawShaftInterior(zone, state) {
      const ctx = this.ctx;
      const W = W_CFG.SHAFT_WIDTH;
      const visibleH = this.viewH / this.worldScale;
      const topY = state.cameraY - 40;
      const botY = state.cameraY + visibleH + 80;

      ctx.fillStyle = zone.shaftBg;
      ctx.fillRect(0, topY, W, botY - topY);

      const gridSize = 80;
      const firstGY = Math.floor(topY / gridSize) * gridSize;
      ctx.strokeStyle = zone.gridColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = 0; gx <= W; gx += gridSize) {
        ctx.moveTo(gx, topY);
        ctx.lineTo(gx, botY);
      }
      for (let gy = firstGY; gy <= botY; gy += gridSize) {
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
      }
      ctx.stroke();

      const bgStep = 260;
      const bgStart = Math.floor((topY * 0.45) / bgStep) * bgStep;
      ctx.save();
      for (let by = bgStart; by < botY * 0.45 + bgStep; by += bgStep) {
        const sy = by + state.cameraY * 0.55;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(40, sy);
        ctx.lineTo(W - 40, sy);
        ctx.stroke();

        if (state.altitude >= 75) {
          ctx.save();
          ctx.translate(W / 2, sy + 130);
          ctx.rotate(state.time * 0.18 + by * 0.01);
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

      const firstM = Math.max(0, Math.floor(((state.startY - botY) / W_CFG.PIXELS_PER_METER) / 25) * 25);
      const lastM = Math.ceil(((state.startY - topY) / W_CFG.PIXELS_PER_METER) / 25) * 25;
      ctx.save();
      ctx.font = '700 11px "Cascadia Code", Consolas, monospace';
      ctx.fillStyle = 'rgba(210, 228, 252, 0.25)';
      for (let m = firstM; m <= lastM; m += 25) {
        const my = state.startY - m * W_CFG.PIXELS_PER_METER;
        ctx.strokeStyle = 'rgba(210, 228, 252, 0.075)';
        ctx.setLineDash([8, 10]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(32, my);
        ctx.lineTo(W - 32, my);
        ctx.stroke();
        ctx.setLineDash([]);
        if (m > 0) {
          ctx.textAlign = 'left';
          ctx.fillText(`${m}m`, 38, my - 5);
          ctx.textAlign = 'right';
          ctx.fillText(`${m}m`, W - 38, my - 5);
        }
      }
      ctx.restore();

      ctx.fillStyle = zone.shaftWall;
      ctx.fillRect(0, topY, W_CFG.WALL_THICKNESS, botY - topY);
      ctx.fillRect(W - W_CFG.WALL_THICKNESS, topY, W_CFG.WALL_THICKNESS, botY - topY);

      ctx.fillStyle = zone.wallTrim;
      ctx.fillRect(W_CFG.WALL_THICKNESS - 3, topY, 3, botY - topY);
      ctx.fillRect(W - W_CFG.WALL_THICKNESS, topY, 3, botY - topY);

      const rivStep = 48;
      const firstRiv = Math.floor(topY / rivStep) * rivStep;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      for (let ry = firstRiv; ry < botY; ry += rivStep) {
        ctx.beginPath();
        ctx.arc(13, ry, 2.3, 0, Math.PI * 2);
        ctx.arc(W - 13, ry, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.textAlign = 'center';
      for (const s of state.signs) {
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

    _drawPlates(state) {
      const ctx = this.ctx;
      const p = state.player;
      const pcx = p.x + p.w / 2;
      const pcy = p.y + p.h / 2;
      const visibleTop = state.cameraY - 120;
      const visibleBot = state.cameraY + this.viewH / this.worldScale + 140;

      for (const plate of state.plates) {
        if (plate.y + plate.h < visibleTop || plate.y > visibleBot) continue;

        const pol = getPlateEffectivePolarity(plate);

        if (pol) {
          const cp = closestPointOnRect(pcx, pcy, plate);
          const dist = Math.hypot(pcx - cp.x, pcy - cp.y);
          const near = clamp(1 - dist / (plate.fieldPad * 1.4), 0, 1);
          const baseColor = pol === 'N' ? '255, 77, 95' : '43, 212, 255';
          const isSame = pol === p.polarity;
          const pulse = 0.5 + 0.5 * Math.sin(state.time * (isSame ? 7 : 4.2) + plate.id);

          if (near > 0.05 || plate.kind === 'booster') {
            ctx.save();
            const pad = 16 + (isSame ? 8 : 2) * pulse;
            ctx.strokeStyle = `rgba(${baseColor}, ${0.09 + near * 0.24})`;
            ctx.lineWidth = plate.kind === 'booster' ? 2.5 : 1.5;
            ctx.setLineDash(isSame ? [10, 7] : [6, 6]);
            this._roundedRectPath(plate.x - pad, plate.y - pad, plate.w + pad * 2, plate.h + pad * 2, 16);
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
          this._roundedRectPath(plate.x, plate.y, plate.w, plate.h, 4);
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
          this._roundedRectPath(plate.x, plate.y, plate.w, plate.h, 5);
          ctx.fill();
          ctx.fillStyle = '#758bae';
          this._roundedRectPath(plate.x, plate.y, plate.w, Math.min(6, plate.h), 4);
          ctx.fill();
          ctx.strokeStyle = '#182130';
          ctx.lineWidth = 1.5;
          this._roundedRectPath(plate.x, plate.y, plate.w, plate.h, 5);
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
        const flashAlpha = plate.pulseWarning ? 0.45 + 0.55 * Math.sin(state.time * 28) : 1;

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
        this._roundedRectPath(plate.x, plate.y, plate.w, plate.h, 7);
        ctx.fill();

        ctx.shadowBlur = 0;

        if (plate.kind === 'booster') {
          ctx.strokeStyle = COLORS.gold;
          ctx.lineWidth = 3;
          this._roundedRectPath(plate.x + 1.5, plate.y + 1.5, plate.w - 3, plate.h - 3, 6);
          ctx.stroke();

          const cy = plate.y - 8 - ((state.time * 32) % 18);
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
          this._roundedRectPath(plate.x + 1, plate.y + 1, plate.w - 2, plate.h - 2, 6);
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
          this._roundedRectPath(plate.x, plate.y, plate.w, plate.h, 7);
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

    _drawMagnetTether(state) {
      const p = state.player;
      if (!p.magnetTarget) return;
      const ctx = this.ctx;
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

    _drawCollectibles(state) {
      const ctx = this.ctx;
      for (const c of state.collectibles) {
        if (c.collected) continue;
        if (c.y < state.cameraY - 60 || c.y > state.cameraY + this.viewH / this.worldScale + 60) continue;

        ctx.save();
        ctx.translate(c.x, c.y);

        if (c.kind === 'cell') {
          ctx.rotate(state.time * 2.2 + c.phase);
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
          ctx.arc(0, 0, 16 + Math.sin(state.time * 6) * 2.5, 0, Math.PI * 2);
          ctx.stroke();

          ctx.rotate(state.time * 2.6);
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

    _drawHazards(state) {
      const ctx = this.ctx;
      for (const h of state.hazards) {
        if (h.y < state.cameraY - 80 || h.y > state.cameraY + this.viewH / this.worldScale + 80) continue;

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
          const blink = 0.4 + 0.6 * Math.sin(state.time * 28);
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

    _drawPlayer(state) {
      const ctx = this.ctx;
      const p = state.player;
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
      if (p.invulnTimer > 0 && Math.floor(state.time * 16) % 2 === 0) ctx.globalAlpha = 0.52;

      if (p.clingSide === 'bottom') ctx.scale(1, -1);
      else if (p.clingSide === 'left') ctx.rotate(-0.14);
      else if (p.clingSide === 'right') ctx.rotate(0.14);
      else ctx.rotate(clamp(p.vx / 2100, -0.15, 0.15));
      ctx.scale(p.squashX, p.squashY);

      if (p.magnetTarget) {
        const mColor = p.magnetMode === 'attract' ? COLORS[p.magnetTarget.polarity] : COLORS[p.polarity];
        const pulseR = 28 + Math.sin(state.time * (p.magnetMode === 'repulse' ? 12 : 6)) * 3.5;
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
        ctx.globalAlpha = 0.55 + 0.35 * Math.sin(state.time * 9);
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
      this._roundedRectPath(-11, p.h / 2 - 5 + footSwing * 0.5, 9, 6, 3);
      ctx.fill();
      this._roundedRectPath(2, p.h / 2 - 5 - footSwing * 0.5, 9, 6, 3);
      ctx.fill();

      ctx.fillStyle = '#e7effa';
      this._roundedRectPath(-p.w / 2, -p.h / 2, p.w, p.h - 4, 9);
      ctx.fill();

      ctx.shadowBlur = 0;

      ctx.fillStyle = polColor;
      this._roundedRectPath(-p.w / 2, 1, p.w, 12, 4);
      ctx.fill();

      ctx.strokeStyle = '#1b2638';
      ctx.lineWidth = 2;
      this._roundedRectPath(-p.w / 2, -p.h / 2, p.w, p.h - 4, 9);
      ctx.stroke();

      ctx.fillStyle = '#121a28';
      this._roundedRectPath(-11, -13, 22, 12, 5);
      ctx.fill();

      const lookX = clamp(p.vx / 260, -2.5, 2.5) + p.facing * 1.4;
      const lookY = clamp(p.vy / 480, -1.8, 1.8);
      const eyeH = p.blinkAmt > 0.2 ? 1.2 : 4.2;
      ctx.fillStyle = polLight;
      this._roundedRectPath(-6 + lookX - 1.5, -7 + lookY - eyeH / 2, 3.8, eyeH, 1.8);
      ctx.fill();
      this._roundedRectPath(4 + lookX - 1.5, -7 + lookY - eyeH / 2, 3.8, eyeH, 1.8);
      ctx.fill();

      ctx.fillStyle = isNorth ? '#fff' : '#062532';
      ctx.font = '900 10px "Cascadia Code", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.polarity, 0, 7.5);
      ctx.restore();

      if (p.surgeTimer > 0) {
        const pct = clamp(p.surgeTimer / P_CFG.SURGE_DURATION, 0, 1);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.fillRect(p.x - 4, p.y - 12, p.w + 8, 4);
        ctx.fillStyle = COLORS.gold;
        ctx.fillRect(p.x - 4, p.y - 12, (p.w + 8) * pct, 4);
      }
    }

    _drawTide(state) {
      const ctx = this.ctx;
      const W = W_CFG.SHAFT_WIDTH;
      const visibleBot = state.cameraY + this.viewH / this.worldScale + 120;
      if (state.tideY > visibleBot) return;

      ctx.save();
      const grad = ctx.createLinearGradient(0, state.tideY - 40, 0, visibleBot);
      grad.addColorStop(0, 'rgba(255, 65, 118, 0.0)');
      grad.addColorStop(0.14, 'rgba(255, 58, 108, 0.48)');
      grad.addColorStop(0.32, 'rgba(130, 18, 72, 0.92)');
      grad.addColorStop(1, 'rgba(34, 6, 26, 0.98)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, visibleBot);
      for (let x = 0; x <= W; x += 24) {
        const wave = Math.sin(x * 0.032 + state.time * 4.5) * 7 + Math.cos(x * 0.07 - state.time * 3.1) * 4;
        ctx.lineTo(x, state.tideY + wave);
      }
      ctx.lineTo(W, visibleBot);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#ff88a8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 24) {
        const wave = Math.sin(x * 0.032 + state.time * 4.5) * 7 + Math.cos(x * 0.07 - state.time * 3.1) * 4;
        if (x === 0) ctx.moveTo(x, state.tideY + wave);
        else ctx.lineTo(x, state.tideY + wave);
      }
      ctx.stroke();

      if (state.tideY - state.player.y < 280 && state.mode === 'playing') {
        ctx.fillStyle = 'rgba(255, 180, 200, 0.72)';
        ctx.font = '800 11px "Cascadia Code", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('▲ DEMAGNETIZER TIDE ▲', W / 2, state.tideY + 28);
      }
      ctx.restore();
    }

    _drawParticlesAndFX(state) {
      const ctx = this.ctx;
      ctx.save();
      for (const m of state.ambientMotes) {
        ctx.fillStyle = `rgba(215, 232, 255, ${m.alpha})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const r of state.rings) {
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

      for (const pt of state.particles) {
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
      for (const ft of state.floatTexts) {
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
  }

  MC.GameRenderer = GameRenderer;
})();
