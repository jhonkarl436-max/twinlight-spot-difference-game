import { SCENES, drawScene } from './scenes.js';

// --- Game State ---
const state = {
  sceneIndex: 0,
  found: new Set(),
  score: 0,
  streak: 0,
  hearts: 3,
  hints: 3,
  time: 0,
  timeLeft: 300,
  difficulty: 'Normal',
  isPaused: false,
  gameOver: null, // 'win', 'lose', null
  lensActive: false,
  mousePos: { x: -1, y: -1 },
  hoveredPanel: null, // 'A', 'B', null
  flickerActive: false,
  flickerTimer: 0,
  flickerVariantToggle: false,
  flickerIntervalCounter: 0,
  hintActiveIndex: null,
  hintTimer: 0,
  crosshair: { x: 300, y: 260 },
  crosshairActive: false,
  wrongFlash: null, // { x, y, time }
  shotMode: null,
  freezeTimer: false,
  logMessage: "Welcome to The Lantern Rooms. Spot the differences between the rooms!"
};

// Difficulty settings (seconds)
const DIFF_TIMES = {
  Easy: 300,
  Normal: 210,
  Hard: 150
};

// --- WebAudio Sound Engine ---
let audioCtx = null;

function initAudio() {
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) {
      audioCtx = new AudioContext();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

function playTone(freq, type, duration, gainVal = 0.1, delay = 0) {
  if (!audioCtx) return;
  try {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime + delay);
    gain.gain.setValueAtTime(gainVal, audioCtx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(audioCtx.currentTime + delay);
    osc.stop(audioCtx.currentTime + delay + duration);
  } catch (e) {
    // Ignore audio errors
  }
}

function playClickSound() {
  initAudio();
  playTone(600, 'sine', 0.05, 0.05);
}

function playChimeSound() {
  initAudio();
  // Arpeggio chime
  [523.25, 659.25, 783.99, 1046.50].forEach((f, i) => {
    playTone(f, 'triangle', 0.25, 0.08, i * 0.06);
  });
}

function playWrongSound() {
  initAudio();
  playTone(180, 'sawtooth', 0.3, 0.1);
  playTone(130, 'sawtooth', 0.3, 0.1, 0.1);
}

function playHintSound() {
  initAudio();
  [880, 1108.73, 1318.51].forEach((f, i) => {
    playTone(f, 'sine', 0.3, 0.06, i * 0.08);
  });
}

function playWinSound() {
  initAudio();
  const notes = [523.25, 587.33, 659.25, 698.46, 783.99, 880, 987.77, 1046.50];
  notes.forEach((f, i) => {
    playTone(f, 'triangle', 0.2, 0.1, i * 0.08);
  });
}

// --- DOM Elements ---
const canvasA = document.getElementById('panelA');
const canvasB = document.getElementById('panelB');
const ctxA = canvasA.getContext('2d');
const ctxB = canvasB.getContext('2d');

const hudScene = document.getElementById('hudScene');
const hudLeft = document.getElementById('hudLeft');
const hudTimer = document.getElementById('hudTimer');
const hudScore = document.getElementById('hudScore');
const hudStreak = document.getElementById('hudStreak');
const hudHearts = document.getElementById('hudHearts');

const btnHint = document.getElementById('btnHint');
const btnFlicker = document.getElementById('btnFlicker');
const btnLens = document.getElementById('btnLens');
const btnPause = document.getElementById('btnPause');

const sceneStrip = document.getElementById('sceneStrip');
const logLine = document.getElementById('logLine');

const overlayStart = document.getElementById('overlayStart');
const overlayWin = document.getElementById('overlayWin');
const overlayLose = document.getElementById('overlayLose');
const overlayPause = document.getElementById('overlayPause');

const startSceneGrid = document.getElementById('startSceneGrid');
const btnStartGame = document.getElementById('btnStartGame');
const winStats = document.getElementById('winStats');
const btnNextScene = document.getElementById('btnNextScene');
const btnWinMenu = document.getElementById('btnWinMenu');
const btnRetry = document.getElementById('btnRetry');
const btnLoseMenu = document.getElementById('btnLoseMenu');
const btnResume = document.getElementById('btnResume');
const btnRestart = document.getElementById('btnRestart');
const btnPauseMenu = document.getElementById('btnPauseMenu');

// --- Initialization & UI Building ---
function init() {
  buildSceneGrid();
  buildBottomStrip();
  setupEventListeners();
  parseURLParams();
}

function buildSceneGrid() {
  startSceneGrid.innerHTML = '';
  SCENES.forEach((scene, idx) => {
    const card = document.createElement('div');
    card.className = `scene-card ${idx === state.sceneIndex ? 'active' : ''}`;
    card.innerHTML = `<strong>${scene.id}. ${scene.name}</strong><br><small>${scene.subtitle}</small>`;
    card.addEventListener('click', () => {
      playClickSound();
      state.sceneIndex = idx;
      document.querySelectorAll('.scene-card').forEach(c => c.classList.remove('active'));
      card.classList.add('active');
    });
    startSceneGrid.appendChild(card);
  });
}

function buildBottomStrip() {
  sceneStrip.innerHTML = '';
  SCENES.forEach((scene, idx) => {
    const chip = document.createElement('div');
    const isCompleted = idx < state.sceneIndex; // simple progress heuristic or storage
    const isActive = idx === state.sceneIndex;
    chip.className = `scene-chip ${isActive ? 'active' : ''} ${isCompleted ? 'completed' : ''}`;
    chip.textContent = `${scene.id}: ${scene.name}`;
    chip.addEventListener('click', () => {
      playClickSound();
      loadScene(idx);
    });
    sceneStrip.appendChild(chip);
  });
}

function loadScene(idx) {
  state.sceneIndex = idx;
  state.found.clear();
  state.timeLeft = DIFF_TIMES[state.difficulty] || 210;
  state.streak = 0;
  state.gameOver = null;
  state.hintActiveIndex = null;
  state.flickerActive = false;
  state.crosshairActive = false;
  overlayWin.classList.add('hidden');
  overlayLose.classList.add('hidden');
  overlayPause.classList.add('hidden');
  overlayStart.classList.add('hidden');
  setLog(`Loaded room: ${SCENES[idx].name}. Spot the differences!`);
  buildBottomStrip();
}

function setLog(msg) {
  state.logMessage = msg;
  if (logLine) logLine.textContent = msg;
}

// --- URL Query Params & Shot Modes ---
function parseURLParams() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  const seed = params.get('seed');
  state.shotMode = shot;

  if (shot) {
    state.freezeTimer = true;
    overlayStart.classList.add('hidden');

    if (shot === 'levels') {
      overlayStart.classList.remove('hidden');
    } else if (shot === 'play') {
      // Scene 1 mid-game: 4 found, 6 remaining, timer 02:47 (167s), streak 4, hint ring visible
      state.sceneIndex = 0;
      state.found = new Set([0, 1, 2, 3]);
      state.timeLeft = 167;
      state.streak = 4;
      state.score = 1450;
      state.hintActiveIndex = 4;
      state.hintTimer = 999; // permanent in shot mode
    } else if (shot === 'night') {
      // Scene 2 (Night Market) with 5 found
      state.sceneIndex = 1;
      state.found = new Set([0, 1, 2, 3, 4]);
      state.timeLeft = 180;
      state.streak = 2;
      state.score = 2200;
    } else if (shot === 'win') {
      // Win overlay over completed scene with all 10 markers
      state.sceneIndex = 0;
      state.found = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
      state.score = 3500;
      state.timeLeft = 120;
      overlayWin.classList.remove('hidden');
      winStats.textContent = `Score: ${state.score} | Time Left: 02:00`;
    }
  }
}

// --- Event Listeners ---
function setupEventListeners() {
  // Difficulty buttons in start overlay
  document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      playClickSound();
      document.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      const diff = e.target.getAttribute('data-diff');
      state.difficulty = diff;
      state.timeLeft = DIFF_TIMES[diff] || 210;
    });
  });

  btnStartGame.addEventListener('click', () => {
    playClickSound();
    loadScene(state.sceneIndex);
  });

  // HUD buttons
  btnHint.addEventListener('click', triggerHint);
  btnFlicker.addEventListener('click', triggerFlicker);
  btnLens.addEventListener('click', () => {
    playClickSound();
    state.lensActive = !state.lensActive;
    btnLens.style.borderColor = state.lensActive ? 'var(--gold)' : '';
  });
  btnPause.addEventListener('click', togglePause);

  // Canvas interaction
  canvasA.addEventListener('mousemove', (e) => handleMouseMove(e, 'A'));
  canvasB.addEventListener('mousemove', (e) => handleMouseMove(e, 'B'));
  canvasA.addEventListener('mouseleave', () => handleMouseLeave());
  canvasB.addEventListener('mouseleave', () => handleMouseLeave());

  canvasA.addEventListener('click', (e) => handleClick(e, 'A'));
  canvasB.addEventListener('click', (e) => handleClick(e, 'B'));

  // Overlays buttons
  btnNextScene.addEventListener('click', () => {
    playClickSound();
    const nextIdx = (state.sceneIndex + 1) % SCENES.length;
    loadScene(nextIdx);
  });
  btnWinMenu.addEventListener('click', () => {
    playClickSound();
    overlayWin.classList.add('hidden');
    overlayStart.classList.remove('hidden');
  });
  btnRetry.addEventListener('click', () => {
    playClickSound();
    loadScene(state.sceneIndex);
  });
  btnLoseMenu.addEventListener('click', () => {
    playClickSound();
    overlayLose.classList.add('hidden');
    overlayStart.classList.remove('hidden');
  });
  btnResume.addEventListener('click', togglePause);
  btnRestart.addEventListener('click', () => {
    playClickSound();
    loadScene(state.sceneIndex);
  });
  btnPauseMenu.addEventListener('click', () => {
    playClickSound();
    overlayPause.classList.add('hidden');
    overlayStart.classList.remove('hidden');
  });

  // Keyboard controls
  window.addEventListener('keydown', handleKeyDown);
}

function handleMouseMove(e, panel) {
  state.hoveredPanel = panel;
  const rect = (panel === 'A' ? canvasA : canvasB).getBoundingClientRect();
  state.mousePos.x = e.clientX - rect.left;
  state.mousePos.y = e.clientY - rect.top;
}

function handleMouseLeave() {
  state.hoveredPanel = null;
  state.mousePos.x = -1;
  state.mousePos.y = -1;
}

function handleClick(e, panel) {
  initAudio();
  if (state.isPaused || state.gameOver) return;

  const rect = (panel === 'A' ? canvasA : canvasB).getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;

  processClickCoords(x, y);
}

function processClickCoords(x, y) {
  const scene = SCENES[state.sceneIndex];
  let matchedIdx = -1;

  for (let i = 0; i < scene.diffs.length; i++) {
    if (state.found.has(i)) continue;
    const d = scene.diffs[i];
    const dist = Math.hypot(x - d.x, y - d.y);
    const hitRadius = Math.max(d.r, 25);
    if (dist <= hitRadius) {
      matchedIdx = i;
      break;
    }
  }

  if (matchedIdx !== -1) {
    // Correct find!
    state.found.add(matchedIdx);
    playChimeSound();
    const pts = Math.round(100 * (1 + state.streak * 0.5));
    state.score += pts;
    state.streak++;
    const dObj = scene.diffs[matchedIdx];
    setLog(`Found difference: ${dObj.label}! (+${pts} pts, Streak x${state.streak})`);

    // Check win condition
    if (state.found.size >= scene.diffs.length) {
      triggerWin();
    }
  } else {
    // Wrong click
    playWrongSound();
    state.hearts = Math.max(0, state.hearts - 1);
    state.streak = 0;
    state.timeLeft = Math.max(0, state.timeLeft - 5);
    state.wrongFlash = { x, y, time: performance.now() };
    setLog(`Wrong click! Lost a heart and 5 seconds.`);

    if (state.hearts <= 0) {
      triggerLose();
    }
  }
}

// --- Features & Actions ---
function triggerHint() {
  if (state.hints <= 0 || state.isPaused || state.gameOver) return;
  const scene = SCENES[state.sceneIndex];
  const unfound = [];
  for (let i = 0; i < scene.diffs.length; i++) {
    if (!state.found.has(i)) unfound.push(i);
  }
  if (unfound.length === 0) return;

  state.hints--;
  playHintSound();
  const randIdx = unfound[Math.floor(Math.random() * unfound.length)];
  state.hintActiveIndex = randIdx;
  state.hintTimer = 2.0; // 2 seconds
  setLog(`Hint: Check near ${scene.diffs[randIdx].label}!`);
}

function triggerFlicker() {
  if (state.isPaused || state.gameOver || state.flickerActive) return;
  state.flickerActive = true;
  state.flickerTimer = 3.0; // 3 seconds
  state.flickerIntervalCounter = 0;
  setLog(`Flicker compare active for 3 seconds!`);
}

function togglePause() {
  if (state.gameOver) return;
  state.isPaused = !state.isPaused;
  if (state.isPaused) {
    overlayPause.classList.remove('hidden');
  } else {
    overlayPause.classList.add('hidden');
  }
}

function triggerWin() {
  state.gameOver = 'win';
  playWinSound();
  winStats.textContent = `Score: ${state.score} | Time Left: ${formatTime(state.timeLeft)}`;
  overlayWin.classList.remove('hidden');
  setLog(`Room Mastered! Excellent spotting.`);
}

function triggerLose() {
  state.gameOver = 'lose';
  overlayLose.classList.remove('hidden');
  setLog(`Lanterns faded. Try again!`);
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

// --- Keyboard Handling ---
function handleKeyDown(e) {
  if (e.key === 'h' || e.key === 'H') {
    triggerHint();
  } else if (e.key === 'f' || e.key === 'F') {
    triggerFlicker();
  } else if (e.key === 'l' || e.key === 'L') {
    state.lensActive = !state.lensActive;
    btnLens.style.borderColor = state.lensActive ? 'var(--gold)' : '';
  } else if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
    togglePause();
  } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    state.crosshairActive = true;
    const step = e.shiftKey ? 20 : 10;
    if (e.key === 'ArrowUp') state.crosshair.y = Math.max(10, state.crosshair.y - step);
    if (e.key === 'ArrowDown') state.crosshair.y = Math.min(510, state.crosshair.y + step);
    if (e.key === 'ArrowLeft') state.crosshair.x = Math.max(10, state.crosshair.x - step);
    if (e.key === 'ArrowRight') state.crosshair.x = Math.min(590, state.crosshair.x + step);
  } else if (e.key === 'Enter') {
    if (state.crosshairActive && !state.isPaused && !state.gameOver) {
      processClickCoords(state.crosshair.x, state.crosshair.y);
    }
  }
}

// --- Main Render & Update Loop ---
let lastTime = performance.now();

function gameLoop(now) {
  const dt = (now - lastTime) / 1000;
  lastTime = now;

  // Update timers
  if (!state.isPaused && !state.gameOver && !state.freezeTimer && overlayStart.classList.contains('hidden')) {
    if (state.timeLeft > 0) {
      state.timeLeft -= dt;
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        triggerLose();
      }
    }
  }

  // Flicker timer update
  if (state.flickerActive) {
    state.flickerTimer -= dt;
    state.flickerIntervalCounter += dt;
    if (state.flickerIntervalCounter >= 0.45) {
      state.flickerVariantToggle = !state.flickerVariantToggle;
      state.flickerIntervalCounter = 0;
    }
    if (state.flickerTimer <= 0) {
      state.flickerActive = false;
      state.flickerVariantToggle = false;
    }
  }

  // Hint timer update
  if (state.hintActiveIndex !== null && state.hintTimer < 900) {
    state.hintTimer -= dt;
    if (state.hintTimer <= 0) {
      state.hintActiveIndex = null;
    }
  }

  // Render scenes & UI
  renderScenes(now / 1000);
  updateHUD();

  requestAnimationFrame(gameLoop);
}

function renderScenes(timeSec) {
  const scene = SCENES[state.sceneIndex];
  const stateObj = { time: timeSec };

  // Panel A variant 1
  drawScene(ctxA, scene, 1, stateObj);

  // Panel B variant (variant 2, or flickering variant)
  const panelBVariant = (state.flickerActive && state.flickerVariantToggle) ? 1 : 2;
  drawScene(ctxB, scene, panelBVariant, stateObj);

  // Draw markers on both panels for found diffs
  state.found.forEach(idx => {
    const d = scene.diffs[idx];
    drawGoldMarker(ctxA, d.x, d.y, d.r);
    drawGoldMarker(ctxB, d.x, d.y, d.r);
  });

  // Draw hint pulsing ring
  if (state.hintActiveIndex !== null) {
    const d = scene.diffs[state.hintActiveIndex];
    const pulseRadius = d.r + Math.sin(timeSec * 8) * 6 + 8;
    drawHintRing(ctxA, d.x, d.y, pulseRadius);
    drawHintRing(ctxB, d.x, d.y, pulseRadius);
  }

  // Draw wrong click red X flash
  if (state.wrongFlash) {
    const elapsed = (performance.now() - state.wrongFlash.time) / 1000;
    if (elapsed < 0.4) {
      drawRedFlash(ctxA, state.wrongFlash.x, state.wrongFlash.y);
      drawRedFlash(ctxB, state.wrongFlash.x, state.wrongFlash.y);
    } else {
      state.wrongFlash = null;
    }
  }

  // Draw Magnifier Lens if active
  if (state.lensActive && state.hoveredPanel) {
    const targetCtx = state.hoveredPanel === 'A' ? ctxA : ctxB;
    drawLens(targetCtx, state.mousePos.x, state.mousePos.y, state.hoveredPanel === 'A' ? 1 : panelBVariant);
  }

  // Draw Crosshair if active
  if (state.crosshairActive) {
    drawCrosshair(ctxA, state.crosshair.x, state.crosshair.y);
    drawCrosshair(ctxB, state.crosshair.x, state.crosshair.y);
  }
}

function drawGoldMarker(ctx, x, y, r) {
  ctx.save();
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 3;
  ctx.shadowColor = '#d4af37';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(r, 22), 0, Math.PI * 2);
  ctx.stroke();
  // Inner ring
  ctx.strokeStyle = '#f3c653';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(r, 22) - 5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawHintRing(ctx, x, y, r) {
  ctx.save();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 4;
  ctx.shadowColor = '#f59e0b';
  ctx.shadowBlur = 15;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawRedFlash(ctx, x, y) {
  ctx.save();
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - 15, y - 15);
  ctx.lineTo(x + 15, y + 15);
  ctx.moveTo(x + 15, y - 15);
  ctx.lineTo(x - 15, y + 15);
  ctx.stroke();
  ctx.restore();
}

function drawLens(ctx, mx, my, variant) {
  const radius = 90;
  const zoom = 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(mx, my, radius, 0, Math.PI * 2);
  ctx.clip();

  // Clear area inside lens
  ctx.fillStyle = '#050a10';
  ctx.fillRect(mx - radius, my - radius, radius * 2, radius * 2);

  ctx.save();
  ctx.translate(mx, my);
  ctx.scale(zoom, zoom);
  ctx.translate(-mx, -my);

  const scene = SCENES[state.sceneIndex];
  const stateObj = { time: performance.now() / 1000 };
  drawScene(ctx, scene, variant, stateObj);

  // Redraw markers inside lens
  state.found.forEach(idx => {
    const d = scene.diffs[idx];
    drawGoldMarker(ctx, d.x, d.y, d.r);
  });

  ctx.restore();

  // Lens glass border & highlight
  ctx.strokeStyle = 'var(--gold)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(mx, my, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(mx, my, radius - 4, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawCrosshair(ctx, x, y) {
  ctx.save();
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 18, y);
  ctx.lineTo(x + 18, y);
  ctx.moveTo(x, y - 18);
  ctx.lineTo(x, y + 18);
  ctx.stroke();
  ctx.restore();
}

function updateHUD() {
  const scene = SCENES[state.sceneIndex];
  const remaining = scene.diffs.length - state.found.size;

  hudScene.textContent = scene.name;
  hudLeft.textContent = remaining;
  hudTimer.textContent = formatTime(state.timeLeft);
  if (state.timeLeft <= 30) {
    hudTimer.classList.add('urgency-red');
  } else {
    hudTimer.classList.remove('urgency-red');
  }

  hudScore.textContent = state.score;
  hudStreak.textContent = `🔥 x${state.streak}`;
  hudHearts.textContent = '❤️'.repeat(state.hearts) + '🖤'.repeat(3 - state.hearts);
  btnHint.textContent = `💡 Hint (${state.hints})`;
}

// Start game on load
window.addEventListener('DOMContentLoaded', () => {
  init();
  requestAnimationFrame(gameLoop);
});
