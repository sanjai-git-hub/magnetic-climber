(() => {
  'use strict';

  const MC = window.MagneticClimber;
  if (!MC || !MC.config || !MC.utils || !MC.SoundEngine || !MC.world || !MC.InputController || !MC.GameRenderer || !MC.GameEngine) {
    throw new Error('Magnetic Climber failed to boot: missing required module scripts.');
  }

  const { config, SoundEngine, InputController, GameRenderer, GameEngine } = MC;

  // Collect DOM references in one place
  const shell = document.getElementById('game-shell');
  const canvas = document.getElementById('game-canvas');

  const ui = {
    hud: document.getElementById('hud'),
    altitude: document.getElementById('hud-altitude'),
    score: document.getElementById('hud-score'),
    timer: document.getElementById('hud-timer'),
    attemptsPill: document.getElementById('hud-attempts-pill'),
    attempts: document.getElementById('hud-attempts'),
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
    overlayLevelComplete: document.getElementById('overlay-levelcomplete'),
    lcTitle: document.getElementById('lc-title'),
    lcSub: document.getElementById('lc-sub'),
    lcScore: document.getElementById('lc-score'),
    lcTime: document.getElementById('lc-time'),
    lcAttempts: document.getElementById('lc-attempts'),
    lcBest: document.getElementById('lc-best'),
    titleBestAlt: document.getElementById('title-best-alt'),
    titleBestScore: document.getElementById('title-best-score'),
    btnPlay: document.getElementById('btn-play'),
    btnCampaign: document.getElementById('btn-campaign'),
    btnNextLevel: document.getElementById('btn-next-level'),
    btnReplayLevel: document.getElementById('btn-replay-level'),
    btnMenuComplete: document.getElementById('btn-menu-complete'),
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

  // Instantiate decoupled subsystems
  const audio = new SoundEngine(false);
  const renderer = new GameRenderer(shell, canvas);

  let engine = null;

  const input = new InputController(
    config,
    canvas,
    {
      left: ui.touchLeft,
      right: ui.touchRight,
      flip: ui.touchFlip,
      jump: ui.touchJump,
    },
    {
      getMode: () => (engine ? engine.getMode() : 'title'),
      onUnlockAudio: () => audio.unlock(),
      onStart: () => engine && engine.startGame(),
      onTogglePause: () => engine && engine.togglePause(),
      onToggleMute: () => engine && engine.toggleMute(),
    }
  );

  const uiCallbacks = {
    onHudUpdate(state, save, force) {
      ui.altitude.innerHTML = `${state.altitude}<small>m</small>`;
      ui.score.textContent = state.score.toLocaleString();
      ui.best.innerHTML = `${Math.max(save.bestAlt, state.altitude)}<small>m</small>`;

      if (ui.timer) {
        const total = Math.max(0, Math.floor(state.elapsedTime || 0));
        const mins = Math.floor(total / 60);
        const secs = String(total % 60).padStart(2, '0');
        ui.timer.textContent = `${mins}:${secs}`;
      }

      if (ui.attemptsPill && ui.attempts) {
        const isCampaign = state.gameMode === 'campaign';
        ui.attemptsPill.classList.toggle('hidden', !isCampaign);
        ui.attempts.textContent = String(state.attempts || 1);
      }

      if (state.combo > 1) {
        ui.combo.textContent = `x${state.combo}`;
        ui.combo.classList.remove('hidden');
      } else {
        ui.combo.classList.add('hidden');
      }

      if (state.player) {
        const isNorth = state.player.polarity === 'N';
        ui.polarityPill.classList.toggle('polarity-north', isNorth);
        ui.polarityPill.classList.toggle('polarity-south', !isNorth);
        ui.polarityText.textContent = isNorth ? 'NORTH' : 'SOUTH';
        ui.touchFlip.classList.toggle('is-south', !isNorth);
        ui.touchFlip.textContent = isNorth ? 'N' : 'S';
      }

      ui.zoneBadge.textContent =
        state.gameMode === 'campaign'
          ? `CAMPAIGN LV ${state.campaignLevel}`
          : config.zones[state.zoneIndex].name;

      if (force) {
        ui.iconSoundOn.classList.toggle('hidden', save.muted);
        ui.iconSoundOff.classList.toggle('hidden', !save.muted);
      }
    },

    onOverlaysUpdate(state, save) {
      ui.overlayTitle.classList.toggle('hidden', state.mode !== 'title');
      ui.overlayPause.classList.toggle('hidden', state.mode !== 'paused');
      ui.overlayGameover.classList.toggle('hidden', state.mode !== 'gameover');
      if (ui.overlayLevelComplete) {
        ui.overlayLevelComplete.classList.toggle('hidden', state.mode !== 'levelcomplete');
      }
      ui.hud.classList.toggle('hidden', state.mode === 'title');
      ui.hintBar.classList.toggle('hidden', state.mode !== 'playing');
      ui.titleBestAlt.textContent = `${save.bestAlt}m`;
      ui.titleBestScore.textContent = save.bestScore.toLocaleString();

      if (state.mode === 'levelcomplete' && ui.overlayLevelComplete) {
        const total = Math.max(0, Math.floor(state.elapsedTime || 0));
        const mins = Math.floor(total / 60);
        const secs = String(total % 60).padStart(2, '0');
        const isFinal = state.campaignLevel >= 2;
        ui.lcTitle.textContent = isFinal ? 'CAMPAIGN COMPLETE!' : `LEVEL ${state.campaignLevel} COMPLETE`;
        ui.lcSub.textContent = isFinal
          ? 'Both magnetic sectors cleared! Ready to replay or climb endlessly.'
          : 'Great climb! Ready for the dual-magnet hazard challenge?';
        ui.lcScore.textContent = state.score.toLocaleString();
        ui.lcTime.textContent = `${mins}:${secs}`;
        ui.lcAttempts.textContent = String(state.attempts || 1);
        ui.lcBest.textContent = save.bestScore.toLocaleString();
        if (ui.btnNextLevel) {
          ui.btnNextLevel.textContent = isFinal ? 'PLAY AGAIN' : 'NEXT LEVEL';
        }
      }

      if (state.mode === 'gameover') {
        ui.goAltitude.textContent = `${state.altitude}m`;
        ui.goScore.textContent = state.score.toLocaleString();
        ui.goBestAlt.textContent = `${save.bestAlt}m`;
        ui.goMaxCombo.textContent = `x${state.maxCombo}`;
        ui.gameoverReason.textContent = state.gameoverReason;
        const showBadge = state.newRecord && !(state.altitude === 0 && state.score === 0);
        ui.newRecordBadge.classList.toggle('hidden', !showBadge);
      }

      const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      ui.touchControls.classList.toggle('hidden', !isTouch || state.mode !== 'playing');
    },

    onComboPop(combo) {
      ui.combo.textContent = `x${combo}`;
      ui.combo.classList.remove('hidden');
      ui.combo.style.animation = 'none';
      void ui.combo.offsetWidth;
      ui.combo.style.animation = '';
    },

    onPolarityPop() {
      ui.polarityPill.classList.add('polarity-flip-pop');
      setTimeout(() => ui.polarityPill.classList.remove('polarity-flip-pop'), 110);
    },

    onShowHintBar(visible) {
      ui.hintBar.classList.toggle('faded', !visible);
    },
  };

  engine = new GameEngine({ renderer, audio, input, uiCallbacks });

  // Bind UI buttons
  ui.btnPlay.addEventListener('click', () => engine.startEndless());
  if (ui.btnCampaign) {
    ui.btnCampaign.addEventListener('click', () => engine.startCampaign(1));
  }
  if (ui.btnNextLevel) {
    ui.btnNextLevel.addEventListener('click', () => engine.nextCampaignLevel());
  }
  if (ui.btnReplayLevel) {
    ui.btnReplayLevel.addEventListener('click', () => engine.startCampaign(engine.getPublicState().campaignLevel));
  }
  if (ui.btnMenuComplete) {
    ui.btnMenuComplete.addEventListener('click', () => engine.resetWorld('title'));
  }
  ui.btnRetry.addEventListener('click', () => engine.startGame());
  ui.btnRestartPause.addEventListener('click', () => engine.startGame());
  ui.btnResume.addEventListener('click', () => engine.togglePause());
  ui.btnPause.addEventListener('click', () => engine.togglePause());
  ui.btnMute.addEventListener('click', () => engine.toggleMute());
  ui.btnMenu.addEventListener('click', () => engine.resetWorld('title'));

  // Attach listeners & start!
  renderer.attach();
  input.attach();
  engine.boot();

  // Read-only diagnostic handle for inspection & automated checks
  window.__MAGNETIC_CLIMBER__ = {
    getState: () => engine.getPublicState(),
  };
})();
