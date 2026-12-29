(() => {
  'use strict';

  const MC = (window.MagneticClimber = window.MagneticClimber || {});

  /**
   * Pure math, geometry, color interpolation, and safe storage helpers.
   */
  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const oppositePolarity = (p) => (p === 'N' ? 'S' : 'N');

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

  function closestPointOnRect(px, py, rect) {
    return {
      x: clamp(px, rect.x, rect.x + rect.w),
      y: clamp(py, rect.y, rect.y + rect.h),
    };
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function getPlateEffectivePolarity(plate) {
    if (!plate || !plate.polarity) return null;
    if (plate.kind === 'fragile' && plate.fragileState === 2) return null;
    return plate.polarity;
  }

  function loadSave(storageKey) {
    try {
      const raw = localStorage.getItem(storageKey);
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

  function persistSave(storageKey, save) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(save));
    } catch {
      // ignore storage errors in restricted browsing modes
    }
  }

  MC.utils = {
    clamp,
    lerp,
    rand,
    pick,
    oppositePolarity,
    hexToRgb,
    lerpColor,
    closestPointOnRect,
    rectsOverlap,
    getPlateEffectivePolarity,
    loadSave,
    persistSave,
  };
})();
