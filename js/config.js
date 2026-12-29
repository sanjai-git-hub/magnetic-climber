(() => {
  'use strict';

  const MC = (window.MagneticClimber = window.MagneticClimber || {});

  /**
   * Central configuration for physics, magnetism, rendering palettes,
   * altitude zones, key bindings, and persistence.
   */
  MC.config = {
    world: {
      SHAFT_WIDTH: 640,
      PIXELS_PER_METER: 26,
      FIXED_DT: 1 / 60,
      MAX_FRAME_DT: 0.05,
      MAX_SUBSTEPS: 5,
      WALL_THICKNESS: 28,
      GEN_AHEAD_PX: 1100,
      PRUNE_BELOW_CAM_PX: 1150,
      PRUNE_BELOW_TIDE_PX: 260,
    },

    player: {
      W: 30,
      H: 34,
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
      SURGE_DURATION: 7.0,
      INVULN_DURATION: 1.25,
    },

    magnet: {
      PULL_ACCEL: 2300,
      FIELD_PAD: 104,
      BOOSTER_FIELD_PAD: 120,
      REPULSE_SPEED: 665,
      REPULSE_BOOST_MULT: 1.38,
      REPULSE_PAD_BOUNCE: 610,
      CLING_WALL_SLIDE: 95,
      CLING_UP_SPEED: 145,
      CLING_CEIL_SPEED: 240,
      PHASE_DURATION: 0.28,
    },

    tide: {
      START_Y: 230,
      START_SPEED: 38,
      BASE_SPEED: 42,
      ALT_SPEED_SCALE: 0.34,
      MAX_BONUS_SPEED: 98,
      GRACE_SECONDS: 5.0,
      RUBBER_BAND_DIST: 760,
      RUBBER_BAND_FACTOR: 0.85,
    },

    canvas: {
      TARGET_HEIGHT: 760,
      MIN_SCALE: 0.52,
      MAX_SCALE: 1.24,
      MIN_HEIGHT_SCALE: 0.86,
      HEIGHT_SCALE_BIAS: 1.05,
      MAX_DPR: 2,
    },

    storage: {
      KEY: 'magnetic_climber_save_v1',
    },

    controls: {
      LEFT: ['ArrowLeft', 'KeyA'],
      RIGHT: ['ArrowRight', 'KeyD'],
      UP: ['ArrowUp', 'KeyW'],
      DOWN: ['ArrowDown', 'KeyS'],
      JUMP: ['Space'],
      FLIP: ['ShiftLeft', 'ShiftRight', 'KeyE', 'KeyJ', 'KeyZ', 'KeyF'],
      PAUSE: ['KeyP', 'Escape'],
      RESTART: ['KeyR'],
      MUTE: ['KeyM'],
      PREVENT_DEFAULT: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'],
    },

    colors: {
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
    },

    zones: [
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
    ],
  };
})();
