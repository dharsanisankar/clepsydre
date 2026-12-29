const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const W = canvas.width;
const H = canvas.height;
const FLOOR_Y = 475;

let time = 0;
let lastTime = 0;

// Player character (conservatory keeper with lantern)
const player = {
  x: W / 2,
  y: FLOOR_Y + 26,
  speed: 190,
  dir: 1, // 1 = right, -1 = left
  moving: false,
  walkCycle: 0,
  interactPulse: 0,
};

// Keyboard input state
const keys = {
  left: false,
  right: false,
};

// Pressed-flora clepsydra devices with vessel alignment puzzle targets (0..1)
const clepsydras = [
  {
    id: "clepsydra-lavender",
    x: 245,
    name: "Lavender Clepsydra",
    fluidColor: "#b892d4",
    fluidGlow: "rgba(184, 146, 212, 0.35)",
    floraColor: "#2d1f3d",
    level: 1.0,
    targetLevel: 0.5, // Puzzle target: 50%
    drainRate: 0,
    dropTimer: 0,
    drops: [],
    note: "Click or press E to step level toward the 50% target.",
  },
  {
    id: "clepsydra-moonflower",
    x: W / 2,
    name: "Moonflower Clepsydra",
    fluidColor: "#7fd8cf",
    fluidGlow: "rgba(127, 216, 207, 0.38)",
    floraColor: "#163834",
    level: 0.25,
    targetLevel: 0.75, // Puzzle target: 75%
    drainRate: 0,
    dropTimer: 0.4,
    drops: [],
    note: "Click or press E to step level toward the 75% target.",
  },
  {
    id: "clepsydra-amber",
    x: 555,
    name: "Amber Blossom Clepsydra",
    fluidColor: "#e6b86a",
    fluidGlow: "rgba(230, 184, 106, 0.36)",
    floraColor: "#422c10",
    level: 0.75,
    targetLevel: 0.5, // Puzzle target: 50%
    drainRate: 0,
    dropTimer: 0.8,
    drops: [],
    note: "Click or press E to step level toward the 50% target.",
  },
];

function adjustClepsydra(c) {
  // Cycle cleanly through 100% -> 75% -> 50% -> 25% -> 100%
  const steps = [1.0, 0.75, 0.5, 0.25];
  const idx = steps.findIndex((s) => Math.abs(c.level - s) < 0.08);
  c.level = steps[(idx + 1) % steps.length];
  c.drops.push({ y: FLOOR_Y - 108, speed: 65 });
  emitNoise(c.x, FLOOR_Y - 90, 0.65, 190);

  // Trigger linked timed botanical gate countdown
  for (const tg of timedGates) {
    if (tg.triggerId === c.id) {
      tg.timer = tg.maxTime;
    }
  }
  playHorrorCue(290, 0.32, "sine");
}

// Interactive objects in the conservatory
const interactables = clepsydras.map((c) => ({
  id: c.id,
  x: c.x,
  label: c.name,
  message: c.note,
  clepsydra: c,
}));

let activeInteractable = null;
let openMessage = null;
let ripple = null; // { x, y, radius, alpha }

// Locked botanical gate opened by aligning all 3 clepsydra meters
const gate = {
  unlocked: false,
  sequenceTimer: 0, // 0..1s seal charge, 1..2s lock release, 2..3.5s doors open
  stage: "locked", // "locked" | "charging" | "releasing" | "opening" | "open"
  openProgress: 0, // 0 = closed, 1 = fully open
  unlockFlash: 0,
};

// Multiple timed botanical gates requiring coordinated clepsydra activation
const timedGates = [
  { id: "west-timed", label: "WEST SEAL GATE", x: 128, triggerId: "clepsydra-lavender", timer: 0, maxTime: 12 },
  { id: "east-timed", label: "EAST SEAL GATE", x: 672, triggerId: "clepsydra-amber", timer: 0, maxTime: 12 },
];

// Tutorial conservatory step progress
const tutorial = {
  moved: false,
  interacted: false,
};

let levelComplete = false;
let gameOver = false;

function resetGame() {
  levelComplete = false;
  gameOver = false;
  currentChamber = 1;
  currentSequence = 0;
  applySequenceTargets();
  player.x = W / 2;
  player.dir = 1;
  gate.unlocked = false;
  gate.stage = "locked";
  gate.sequenceTimer = 0;
  gate.openProgress = 0;
  gate.unlockFlash = 0;
  for (const tg of timedGates) tg.timer = 0;
  for (const s of sentries) {
    s.alert = 0;
    s.state = "calm";
  }
  soundWaves.length = 0;
  contamination.level = 0.12;
  clepsydras[0].level = 1.0;
  clepsydras[1].level = 0.25;
  clepsydras[2].level = 0.75;
  openMessage = null;
}

// Multi-stage vessel alignment meter sequences
const meterSequences = [
  { name: "DAWN", targets: [0.5, 0.75, 0.5] },
  { name: "DUSK", targets: [0.25, 0.5, 1.0] },
  { name: "ECLIPSE", targets: [0.75, 0.25, 0.75] },
];
let currentSequence = 0;

function applySequenceTargets() {
  const seq = meterSequences[currentSequence];
  clepsydras.forEach((c, idx) => {
    c.targetLevel = seq.targets[idx];
  });
}

// Multiple connected glass chambers in the larger botanical conservatory
const chambers = [
  { id: "west", name: "West Orchid Wing", skyTop: "#070914", skyMid: "#13172b", skyBot: "#1b2433", accent: "#c79de8" },
  { id: "center", name: "Central Clepsydra Atrium", skyTop: "#050a12", skyMid: "#0b1926", skyBot: "#12262e", accent: "#7fd8cf" },
  { id: "east", name: "East Amber Sanctuary", skyTop: "#0a0c0e", skyMid: "#151e1e", skyBot: "#1f2a24", accent: "#e6b86a" },
];
let currentChamber = 1; // Start in Central Clepsydra Atrium

// Environment horror audio (Web Audio API, starts on first user gesture)
let audioCtx = null;
let masterGain = null;
let audioMuted = false;

function initHorrorAudio() {
  if (audioCtx) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  audioCtx = new AudioContextClass();
  masterGain = audioCtx.createGain();
  masterGain.gain.value = audioMuted ? 0 : 0.16;
  masterGain.connect(audioCtx.destination);

  // Low eerie conservatory ambient drone
  for (const freq of [52, 77.8, 103.5]) {
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = freq === 52 ? "sine" : "triangle";
    osc.frequency.value = freq;
    g.gain.value = freq === 52 ? 0.35 : 0.08;
    osc.connect(g);
    g.connect(masterGain);
    osc.start();
  }
}

function playHorrorCue(freq = 220, duration = 0.28, type = "sine") {
  if (!audioCtx || audioMuted) return;
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.45), audioCtx.currentTime + duration);
  g.gain.setValueAtTime(0.22, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(g);
  g.connect(masterGain);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

// Rolling low fog banks
const fogBanks = [
  { x: 0, y: FLOOR_Y - 12, w: 420, h: 74, speed: 14, alpha: 0.16 },
  { x: 380, y: FLOOR_Y + 6, w: 460, h: 82, speed: -11, alpha: 0.19 },
  { x: 640, y: FLOOR_Y - 22, w: 360, h: 66, speed: 9, alpha: 0.13 },
];

// Multiple moving sound-sensitive sentries patrolling the central walkway
const sentries = [
  {
    name: "WEST SENTRY",
    x: 185,
    y: FLOOR_Y + 4,
    minX: 110,
    maxX: 385,
    speed: 48,
    dir: 1,
    hearingRadius: 230,
    alert: 0,
    state: "calm",
  },
  {
    name: "EAST SENTRY",
    x: 655,
    y: FLOOR_Y + 4,
    minX: 415,
    maxX: 700,
    speed: 58,
    dir: -1,
    hearingRadius: 230,
    alert: 0,
    state: "calm",
  },
];
const soundWaves = []; // { x, y, radius, maxRadius, alpha, color }

function emitNoise(x, y, intensity, maxRadius = 150) {
  soundWaves.push({
    x,
    y,
    radius: 6,
    maxRadius,
    alpha: Math.min(0.8, 0.3 + intensity * 0.4),
    color: intensity > 0.5 ? "rgba(255, 195, 120, " : "rgba(155, 215, 225, ",
  });

  for (const s of sentries) {
    const dist = Math.hypot(x - s.x, y - (s.y - 60));
    if (dist < s.hearingRadius) {
      const falloff = 1 - dist / s.hearingRadius;
      s.alert = Math.min(1, s.alert + intensity * falloff);
    }
  }
}

window.addEventListener("keydown", (e) => {
  initHorrorAudio();
  const key = e.key.toLowerCase();
  if (key === "m") {
    audioMuted = !audioMuted;
    if (masterGain) masterGain.gain.value = audioMuted ? 0 : 0.16;
    return;
  }
  if (key === "r" && (levelComplete || gameOver)) {
    resetGame();
    return;
  }
  if (key === "a" || e.key === "ArrowLeft") {
    keys.left = true;
  } else if (key === "d" || e.key === "ArrowRight") {
    keys.right = true;
  } else if ((key === "e" || e.key === " ") && !e.repeat) {
    e.preventDefault();
    if (gate.stage === "open" && Math.abs(player.x - W / 2) < 76) {
      levelComplete = true;
      openMessage = null;
      return;
    }
    if (openMessage) {
      openMessage = null;
    } else if (activeInteractable) {
      if (activeInteractable.clepsydra) {
        adjustClepsydra(activeInteractable.clepsydra);
      }
      tutorial.interacted = true;
      const pct = Math.round(activeInteractable.clepsydra.level * 100);
      const tgt = Math.round(activeInteractable.clepsydra.targetLevel * 100);
      openMessage = `${activeInteractable.label}: ${pct}% / target ${tgt}%. ${activeInteractable.message}`;
      player.interactPulse = 0.6;
      ripple = { x: activeInteractable.x, y: FLOOR_Y + 18, radius: 10, alpha: 0.7 };
    }
  }
});

window.addEventListener("keyup", (e) => {
  const key = e.key.toLowerCase();
  if (key === "a" || e.key === "ArrowLeft") {
    keys.left = false;
  } else if (key === "d" || e.key === "ArrowRight") {
    keys.right = false;
  }
});

// Mouse interaction state for clicking clepsydra devices
const mouse = { x: 0, y: 0 };
let hoveredClepsydra = null;

function getCanvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * W,
    y: ((e.clientY - rect.top) / rect.height) * H,
  };
}

function getClepsydraAt(mx, my) {
  if (currentChamber !== 1) return null;
  for (const c of clepsydras) {
    const left = c.x - 32;
    const right = c.x + 32;
    const top = FLOOR_Y - 178;
    const bottom = FLOOR_Y + 6;
    if (mx >= left && mx <= right && my >= top && my <= bottom) {
      return c;
    }
  }
  return null;
}

canvas.addEventListener("mousemove", (e) => {
  const pt = getCanvasPoint(e);
  mouse.x = pt.x;
  mouse.y = pt.y;
  hoveredClepsydra = getClepsydraAt(pt.x, pt.y);
  canvas.style.cursor = hoveredClepsydra ? "pointer" : "default";
});

canvas.addEventListener("mouseleave", () => {
  hoveredClepsydra = null;
  canvas.style.cursor = "default";
});

canvas.addEventListener("click", (e) => {
  initHorrorAudio();
  const pt = getCanvasPoint(e);
  const clicked = getClepsydraAt(pt.x, pt.y);
  if (clicked) {
    adjustClepsydra(clicked);
    tutorial.interacted = true;
    const pct = Math.round(clicked.level * 100);
    const tgt = Math.round(clicked.targetLevel * 100);
    openMessage = `${clicked.name}: ${pct}% / target ${tgt}%. ${clicked.note}`;
    player.interactPulse = 0.6;
    ripple = { x: clicked.x, y: FLOOR_Y + 18, radius: 10, alpha: 0.7 };
  } else if (openMessage) {
    openMessage = null;
  }
});

// Slow spore-drift contamination state
const contamination = {
  level: 0.12, // 0..1
  rate: 0.014,
};

const spores = Array.from({ length: 34 }, () => ({
  x: Math.random() * W,
  y: 80 + Math.random() * (FLOOR_Y - 60),
  r: 1.8 + Math.random() * 2.8,
  speedX: 8 + Math.random() * 14,
  speedY: -2 + Math.random() * 6,
  phase: Math.random() * Math.PI * 2,
}));

// Moving spore drift clouds & changing floor contamination zones
const sporeClouds = [
  { x: 160, y: 310, rx: 95, ry: 44, speedX: 22, phase: 0.4 },
  { x: 460, y: 365, rx: 115, ry: 48, speedX: -18, phase: 1.9 },
  { x: 690, y: 275, rx: 88, ry: 38, speedX: 15, phase: 3.1 },
];
let playerInSporeZone = false;

// Ambient floating dust motes / fireflies
const motes = Array.from({ length: 42 }, (_, i) => ({
  x: Math.random() * W,
  y: 60 + Math.random() * (FLOOR_Y - 40),
  r: 1 + Math.random() * 2.2,
  speedY: -6 - Math.random() * 10,
  driftAmp: 10 + Math.random() * 22,
  driftFreq: 0.4 + Math.random() * 0.8,
  phase: Math.random() * Math.PI * 2,
  isFirefly: i % 4 === 0,
}));

// Hanging vines along the glass arch ceiling
const hangingVines = [
  { x: 110, len: 135, leaves: 7, phase: 0.3 },
  { x: 190, len: 170, leaves: 9, phase: 1.1 },
  { x: 270, len: 115, leaves: 6, phase: 2.0 },
  { x: 350, len: 95, leaves: 5, phase: 2.8 },
  { x: 460, len: 105, leaves: 6, phase: 0.7 },
  { x: 540, len: 155, leaves: 8, phase: 1.9 },
  { x: 620, len: 185, leaves: 9, phase: 3.1 },
  { x: 700, len: 130, leaves: 7, phase: 4.0 },
];

// Flowers placed across the conservatory beds
const flowers = [
  { x: 95, y: 418, h: 65, color: "#d8b4e2", glow: "rgba(216,180,226,0.22)", petals: 5, size: 7, phase: 0.2 },
  { x: 122, y: 428, h: 52, color: "#f3d5a5", glow: "rgba(243,213,165,0.20)", petals: 6, size: 6, phase: 1.4 },
  { x: 158, y: 440, h: 48, color: "#a5e3dc", glow: "rgba(165,227,220,0.25)", petals: 5, size: 8, phase: 2.1 },
  { x: 235, y: 448, h: 55, color: "#e8a8b8", glow: "rgba(232,168,184,0.22)", petals: 6, size: 7, phase: 0.9 },
  { x: 268, y: 454, h: 42, color: "#f7ecd0", glow: "rgba(247,236,208,0.24)", petals: 5, size: 6, phase: 3.0 },
  { x: 530, y: 452, h: 46, color: "#a5e3dc", glow: "rgba(165,227,220,0.25)", petals: 5, size: 7, phase: 1.7 },
  { x: 562, y: 444, h: 60, color: "#e8a8b8", glow: "rgba(232,168,184,0.22)", petals: 6, size: 8, phase: 2.5 },
  { x: 635, y: 436, h: 56, color: "#f3d5a5", glow: "rgba(243,213,165,0.20)", petals: 5, size: 7, phase: 0.5 },
  { x: 678, y: 426, h: 68, color: "#d8b4e2", glow: "rgba(216,180,226,0.24)", petals: 6, size: 8, phase: 1.8 },
  { x: 710, y: 416, h: 58, color: "#f7ecd0", glow: "rgba(247,236,208,0.22)", petals: 5, size: 6, phase: 3.6 },
];

function drawNightSkyAndMoon() {
  const ch = chambers[currentChamber];
  const skyGrad = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
  skyGrad.addColorStop(0, ch.skyTop);
  skyGrad.addColorStop(0.5, ch.skyMid);
  skyGrad.addColorStop(1, ch.skyBot);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, FLOOR_Y);

  // Subtle stars behind the glass
  ctx.fillStyle = "rgba(220, 238, 255, 0.45)";
  for (let i = 0; i < 45; i++) {
    const sx = (i * 97 + 41) % W;
    const sy = (i * 53 + 17) % 240;
    const twinkle = 0.5 + 0.5 * Math.sin(time * 1.2 + i);
    ctx.globalAlpha = 0.25 + twinkle * 0.45;
    ctx.beginPath();
    ctx.arc(sx, sy, (i % 3 === 0 ? 1.5 : 1), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Moon glow
  const moonX = 590;
  const moonY = 120;
  const halo = ctx.createRadialGradient(moonX, moonY, 12, moonX, moonY, 170);
  halo.addColorStop(0, "rgba(205, 230, 245, 0.35)");
  halo.addColorStop(0.35, "rgba(110, 165, 195, 0.12)");
  halo.addColorStop(1, "rgba(10, 25, 38, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 170, 0, Math.PI * 2);
  ctx.fill();

  // Moon disc
  ctx.fillStyle = "#dcebf5";
  ctx.beginPath();
  ctx.arc(moonX, moonY, 32, 0, Math.PI * 2);
  ctx.fill();
}

function drawGlassConservatory() {
  // Subtle glass reflection tint
  const glassTint = ctx.createLinearGradient(0, 0, W, FLOOR_Y);
  glassTint.addColorStop(0, "rgba(110, 170, 185, 0.04)");
  glassTint.addColorStop(0.5, "rgba(180, 225, 235, 0.09)");
  glassTint.addColorStop(1, "rgba(60, 120, 130, 0.03)");
  ctx.fillStyle = glassTint;
  ctx.fillRect(0, 0, W, FLOOR_Y);

  // Diagonal moonlight beams through glass panes
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  const beams = [
    { xTop: 520, wTop: 95, xBot: 260, wBot: 210, alpha: 0.065 },
    { xTop: 640, wTop: 70, xBot: 430, wBot: 170, alpha: 0.05 },
  ];
  for (const b of beams) {
    const beamGrad = ctx.createLinearGradient(b.xTop, 0, b.xBot, FLOOR_Y);
    beamGrad.addColorStop(0, `rgba(185, 225, 240, ${b.alpha})`);
    beamGrad.addColorStop(1, "rgba(120, 180, 195, 0)");
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(b.xTop, 0);
    ctx.lineTo(b.xTop + b.wTop, 0);
    ctx.lineTo(b.xBot + b.wBot, FLOOR_Y);
    ctx.lineTo(b.xBot, FLOOR_Y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Horizontal wrought-iron mullions
  ctx.strokeStyle = "#121b20";
  ctx.lineWidth = 4;
  for (const y of [150, 260, 370]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Vertical wrought-iron ribs
  ctx.lineWidth = 5;
  for (let x = 80; x < W; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, FLOOR_Y);
    ctx.stroke();
  }

  // Grand arched dome ribs
  ctx.strokeStyle = "#0e151a";
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(W / 2, FLOOR_Y, 390, Math.PI, 0, false);
  ctx.stroke();

  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(W / 2, FLOOR_Y, 270, Math.PI, 0, false);
  ctx.stroke();

  // Inner gothic glass arch highlight
  ctx.strokeStyle = "rgba(130, 185, 195, 0.14)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W / 2, FLOOR_Y, 384, Math.PI, 0, false);
  ctx.stroke();

  // Side pillars
  ctx.fillStyle = "#0b1115";
  ctx.fillRect(0, 0, 24, H);
  ctx.fillRect(W - 24, 0, 24, H);
}

function drawFloor() {
  const floorGrad = ctx.createLinearGradient(0, FLOOR_Y, 0, H);
  floorGrad.addColorStop(0, "#101a1d");
  floorGrad.addColorStop(0.5, "#0b1214");
  floorGrad.addColorStop(1, "#070b0d");
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, FLOOR_Y, W, H - FLOOR_Y);

  // Subtle tile perspective lines
  ctx.strokeStyle = "rgba(120, 165, 170, 0.08)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, FLOOR_Y);
  ctx.lineTo(W, FLOOR_Y);
  ctx.stroke();

  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + i * 70, FLOOR_Y);
    ctx.lineTo(W / 2 + i * 165, H);
    ctx.stroke();
  }

  for (const y of [FLOOR_Y + 28, FLOOR_Y + 64, FLOOR_Y + 106]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Moonlit reflection pool on the center stone path
  const refl = ctx.createRadialGradient(W / 2, FLOOR_Y + 45, 10, W / 2, FLOOR_Y + 45, 180);
  refl.addColorStop(0, "rgba(130, 195, 210, 0.12)");
  refl.addColorStop(1, "rgba(10, 20, 24, 0)");
  ctx.fillStyle = refl;
  ctx.fillRect(150, FLOOR_Y, W - 300, H - FLOOR_Y);
}

function drawFern(x, y, height, angle, color, swayPhase) {
  const sway = Math.sin(time * 0.9 + swayPhase) * 0.05;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle + sway);

  // Stem
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(8, -height * 0.5, 0, -height);
  ctx.stroke();

  // Leaflets
  const pairs = 8;
  ctx.fillStyle = color;
  for (let i = 1; i <= pairs; i++) {
    const t = i / (pairs + 1);
    const ly = -height * t;
    const size = (1 - t * 0.55) * 18;

    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, ly);
      ctx.quadraticCurveTo(dir * size * 0.6, ly - 8, dir * size, ly - 4);
      ctx.quadraticCurveTo(dir * size * 0.5, ly + 4, 0, ly);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawBroadLeaf(x, y, scale, angle, color, swayPhase) {
  const sway = Math.sin(time * 0.7 + swayPhase) * 0.04;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle + sway);
  ctx.scale(scale, scale);

  // Stem
  ctx.strokeStyle = "#163329";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -45);
  ctx.stroke();

  // Leaf blade
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -40);
  ctx.bezierCurveTo(-28, -55, -24, -100, 0, -112);
  ctx.bezierCurveTo(24, -100, 28, -55, 0, -40);
  ctx.fill();

  // Center vein
  ctx.strokeStyle = "rgba(120, 185, 145, 0.25)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -42);
  ctx.lineTo(0, -106);
  ctx.stroke();

  ctx.restore();
}

function drawHangingVines() {
  for (const v of hangingVines) {
    const sway = Math.sin(time * 0.8 + v.phase) * 8;
    ctx.strokeStyle = "#173328";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(v.x, 0);
    ctx.quadraticCurveTo(v.x + sway * 0.5, v.len * 0.5, v.x + sway, v.len);
    ctx.stroke();

    for (let i = 1; i <= v.leaves; i++) {
      const t = i / (v.leaves + 1);
      const lx = v.x + sway * t * t;
      const ly = v.len * t;
      const dir = i % 2 === 0 ? 1 : -1;

      ctx.fillStyle = i % 3 === 0 ? "#245440" : "#1b4031";
      ctx.beginPath();
      ctx.ellipse(lx + dir * 7, ly, 8, 4.2, dir * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawPlanters() {
  // Left dark stone planter
  ctx.fillStyle = "#162022";
  ctx.fillRect(28, FLOOR_Y - 38, 255, 42);
  ctx.fillStyle = "#1e2c2f";
  ctx.fillRect(22, FLOOR_Y - 44, 267, 8);

  // Right dark stone planter
  ctx.fillStyle = "#162022";
  ctx.fillRect(517, FLOOR_Y - 38, 255, 42);
  ctx.fillStyle = "#1e2c2f";
  ctx.fillRect(511, FLOOR_Y - 44, 267, 8);
}

function drawPlantsAndFlowers() {
  // Back layer ferns
  drawFern(75, FLOOR_Y - 38, 170, -0.35, "#102820", 0.2);
  drawFern(135, FLOOR_Y - 38, 200, -0.1, "#143429", 1.1);
  drawFern(210, FLOOR_Y - 38, 155, 0.22, "#102820", 2.0);
  drawFern(585, FLOOR_Y - 38, 165, -0.24, "#102820", 0.8);
  drawFern(665, FLOOR_Y - 38, 210, 0.12, "#143429", 1.7);
  drawFern(725, FLOOR_Y - 38, 165, 0.36, "#102820", 2.6);

  // Broad-leaf botanical plants
  drawBroadLeaf(100, FLOOR_Y - 38, 1.0, -0.38, "#1b4536", 0.5);
  drawBroadLeaf(175, FLOOR_Y - 38, 0.9, 0.18, "#215240", 1.4);
  drawBroadLeaf(250, FLOOR_Y - 38, 0.72, 0.42, "#183c2f", 2.3);
  drawBroadLeaf(555, FLOOR_Y - 38, 0.75, -0.4, "#183c2f", 0.9);
  drawBroadLeaf(625, FLOOR_Y - 38, 0.92, -0.15, "#215240", 1.9);
  drawBroadLeaf(700, FLOOR_Y - 38, 1.02, 0.34, "#1b4536", 2.8);

  drawPlanters();

  // Foreground flowers with soft moonlight glow
  for (const f of flowers) {
    const sway = Math.sin(time * 1.1 + f.phase) * 5;
    const headX = f.x + sway;
    const headY = f.y - f.h;

    // Stem
    ctx.strokeStyle = "#225742";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(f.x, FLOOR_Y - 40);
    ctx.quadraticCurveTo(f.x + sway * 0.4, f.y - f.h * 0.5, headX, headY);
    ctx.stroke();

    // Soft bloom glow
    const glow = ctx.createRadialGradient(headX, headY, 2, headX, headY, f.size * 3.2);
    glow.addColorStop(0, f.glow);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(headX, headY, f.size * 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Petals
    ctx.fillStyle = f.color;
    for (let p = 0; p < f.petals; p++) {
      const a = (p / f.petals) * Math.PI * 2 + time * 0.1;
      ctx.beginPath();
      ctx.ellipse(
        headX + Math.cos(a) * f.size * 0.65,
        headY + Math.sin(a) * f.size * 0.65,
        f.size * 0.6,
        f.size * 0.35,
        a,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    // Center
    ctx.fillStyle = "#ffe8a3";
    ctx.beginPath();
    ctx.arc(headX, headY, f.size * 0.32, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMotes() {
  for (const m of motes) {
    const mx = m.x + Math.sin(time * m.driftFreq + m.phase) * m.driftAmp;
    const my = m.y;

    if (m.isFirefly) {
      const pulse = 0.45 + 0.55 * Math.sin(time * 2.2 + m.phase);
      const glow = ctx.createRadialGradient(mx, my, 0.5, mx, my, m.r * 6);
      glow.addColorStop(0, `rgba(250, 232, 160, ${0.75 * pulse})`);
      glow.addColorStop(1, "rgba(250, 232, 160, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mx, my, m.r * 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(255, 248, 210, ${pulse})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = "rgba(190, 225, 230, 0.28)";
      ctx.beginPath();
      ctx.arc(mx, my, m.r * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawPressedFlora(cx, bottomY, height, color) {
  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 1.6;

  // Delicate pressed stem
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(2, -height * 0.5, -1, -height);
  ctx.stroke();

  // Tiny pressed leaves along the stem
  for (let i = 1; i <= 4; i++) {
    const t = i / 5;
    const ly = -height * t;
    const dir = i % 2 === 0 ? 1 : -1;
    ctx.beginPath();
    ctx.ellipse(dir * 5.5, ly, 5, 2.2, dir * -0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  // Top blossom silhouette
  ctx.beginPath();
  ctx.arc(-1, -height - 2, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawClepsydra(c) {
  const x = c.x;
  const baseY = FLOOR_Y + 4;
  const pedW = 54;
  const pedH = 38;

  // Pedestal base
  ctx.fillStyle = "#162024";
  ctx.fillRect(x - pedW / 2, baseY - pedH, pedW, pedH);
  ctx.fillStyle = "#243238";
  ctx.fillRect(x - pedW / 2 - 4, baseY - pedH - 5, pedW + 8, 6);
  ctx.fillStyle = "#0e1518";
  ctx.fillRect(x - pedW / 2 - 5, baseY - 4, pedW + 10, 6);

  // Brass frame pillars
  const standTop = baseY - pedH - 134;
  const standBot = baseY - pedH - 6;
  ctx.strokeStyle = "#b89552";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x - 24, standBot);
  ctx.lineTo(x - 24, standTop);
  ctx.moveTo(x + 24, standBot);
  ctx.lineTo(x + 24, standTop);
  ctx.stroke();

  // Top & bottom brass caps
  ctx.fillStyle = "#c9a45c";
  ctx.fillRect(x - 28, standTop - 4, 56, 6);
  ctx.fillRect(x - 28, standBot - 2, 56, 5);

  // Upper vessel geometry
  const vw = 34;
  const vh = 48;
  const upperTop = standTop + 8;
  const upperBot = upperTop + vh;

  // Lower vessel geometry
  const lowerBot = standBot - 6;
  const lowerTop = lowerBot - vh;

  // Brass drip spout connecting vessels
  ctx.fillStyle = "#9c7c3e";
  ctx.fillRect(x - 2.5, upperBot, 5, lowerTop - upperBot);

  // Soft fluid glow behind device
  const glow = ctx.createRadialGradient(x, (upperTop + lowerBot) / 2, 8, x, (upperTop + lowerBot) / 2, 68);
  glow.addColorStop(0, c.fluidGlow);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, (upperTop + lowerBot) / 2, 68, 0, Math.PI * 2);
  ctx.fill();

  // Draw Upper Vessel (draining)
  const upperFillH = vh * c.level;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x - vw / 2, upperTop, vw, vh, 6);
  ctx.clip();

  ctx.fillStyle = "rgba(180, 220, 230, 0.08)";
  ctx.fillRect(x - vw / 2, upperTop, vw, vh);

  if (upperFillH > 0.5) {
    ctx.fillStyle = c.fluidColor;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(x - vw / 2, upperBot - upperFillH, vw, upperFillH);

    // Subtle meniscus highlight
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - vw / 2, upperBot - upperFillH, vw, 1.5);
  }
  ctx.globalAlpha = 1;
  drawPressedFlora(x, upperBot - 3, vh - 14, c.floraColor);
  ctx.restore();

  // Upper vessel glass outline & tick marks
  ctx.strokeStyle = "rgba(210, 238, 245, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x - vw / 2, upperTop, vw, vh, 6);
  ctx.stroke();

  // Etched level indicator ticks (upper)
  ctx.strokeStyle = "rgba(220, 200, 150, 0.65)";
  ctx.lineWidth = 1;
  for (let i = 1; i <= 3; i++) {
    const ty = upperBot - (vh * i) / 4;
    ctx.beginPath();
    ctx.moveTo(x + vw / 2 - 6, ty);
    ctx.lineTo(x + vw / 2, ty);
    ctx.stroke();
  }

  // Puzzle target level marker on upper vessel
  const targetY = upperBot - vh * c.targetLevel;
  const onTarget = Math.abs(c.level - c.targetLevel) < 0.05;
  ctx.save();
  ctx.strokeStyle = onTarget ? "#9de8c2" : "#ffe28a";
  ctx.lineWidth = 1.8;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(x - vw / 2 - 5, targetY);
  ctx.lineTo(x + vw / 2 + 5, targetY);
  ctx.stroke();
  ctx.restore();

  // Draw Lower Vessel (filling)
  const lowerLevel = 1 - c.level;
  const lowerFillH = vh * lowerLevel;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x - vw / 2, lowerTop, vw, vh, 6);
  ctx.clip();

  ctx.fillStyle = "rgba(180, 220, 230, 0.08)";
  ctx.fillRect(x - vw / 2, lowerTop, vw, vh);

  if (lowerFillH > 0.5) {
    ctx.fillStyle = c.fluidColor;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(x - vw / 2, lowerBot - lowerFillH, vw, lowerFillH);

    // Meniscus highlight
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - vw / 2, lowerBot - lowerFillH, vw, 1.5);
  }
  ctx.globalAlpha = 1;
  drawPressedFlora(x, lowerBot - 3, vh - 16, c.floraColor);
  ctx.restore();

  // Lower vessel glass outline & tick marks
  ctx.strokeStyle = "rgba(210, 238, 245, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x - vw / 2, lowerTop, vw, vh, 6);
  ctx.stroke();

  ctx.strokeStyle = "rgba(220, 200, 150, 0.65)";
  ctx.lineWidth = 1;
  for (let i = 1; i <= 3; i++) {
    const ty = lowerBot - (vh * i) / 4;
    ctx.beginPath();
    ctx.moveTo(x + vw / 2 - 6, ty);
    ctx.lineTo(x + vw / 2, ty);
    ctx.stroke();
  }

  // Falling water drops between upper & lower vessels
  ctx.fillStyle = c.fluidColor;
  for (const drop of c.drops) {
    ctx.beginPath();
    ctx.ellipse(x, drop.y, 1.8, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hover highlight when mouse is over this clepsydra
  if (hoveredClepsydra === c) {
    ctx.save();
    ctx.strokeStyle = "rgba(255, 240, 185, 0.7)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - 32, standTop - 10, 64, standBot - standTop + 18, 8);
    ctx.stroke();
    ctx.restore();
  }

  // Diegetic vessel level indicator bar & % readout on pedestal
  const barW = 38;
  const barH = 5;
  const barX = x - barW / 2;
  const barY = baseY - pedH + 10;

  ctx.fillStyle = "#0b1114";
  ctx.fillRect(barX, barY, barW, barH);
  ctx.fillStyle = c.fluidColor;
  ctx.fillRect(barX, barY, barW * c.level, barH);
  ctx.strokeStyle = c.matched ? "#fff0b5" : "rgba(200, 180, 130, 0.5)";
  ctx.lineWidth = c.matched ? 1.5 : 1;
  ctx.strokeRect(barX, barY, barW, barH);

  ctx.fillStyle = c.matched ? "#fff0b5" : "#dce6ea";
  ctx.font = "10px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(`${Math.round(c.level * 100)}% • ${Math.round(c.level * 250)}mL`, x, barY + 8);
}

function drawMatchingLinks() {
  for (let i = 0; i < clepsydras.length; i++) {
    for (let j = i + 1; j < clepsydras.length; j++) {
      const a = clepsydras[i];
      const b = clepsydras[j];
      if (Math.abs(a.level - b.level) <= 0.05) {
        const pulse = 0.4 + 0.35 * Math.sin(time * 4);
        const yA = FLOOR_Y - 122 + (1 - a.level) * 48;
        const yB = FLOOR_Y - 122 + (1 - b.level) * 48;

        ctx.save();
        ctx.strokeStyle = `rgba(255, 240, 180, ${pulse})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(a.x, yA);
        ctx.lineTo(b.x, yB);
        ctx.stroke();
        ctx.restore();
      }
    }
  }
}

function drawMeasurementHUD() {
  const panelW = 248;
  const panelH = 96;
  const panelX = W - panelW - 32;
  const panelY = 14;

  ctx.fillStyle = "rgba(10, 16, 22, 0.82)";
  ctx.strokeStyle = "rgba(190, 175, 130, 0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(panelX, panelY, panelW, panelH, 8);
  ctx.fill();
  ctx.stroke();

  const allMatched = clepsydras.every((c) => Math.abs(c.level - clepsydras[0].level) <= 0.05);
  const anyMatched = clepsydras.some((c) => c.matched);

  ctx.fillStyle = "#e8e3d3";
  ctx.font = "bold 11px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const seq = meterSequences[Math.min(currentSequence, meterSequences.length - 1)];
  ctx.fillText(`SEQ ${Math.min(currentSequence + 1, meterSequences.length)}/${meterSequences.length} • ${seq.name}`, panelX + 12, panelY + 9);

  if (gate.unlocked) {
    ctx.fillStyle = "#9de8c2";
    ctx.textAlign = "right";
    ctx.fillText("GATE OPEN", panelX + panelW - 12, panelY + 9);
  } else if (allMatched) {
    ctx.fillStyle = "#ffe596";
    ctx.textAlign = "right";
    ctx.fillText("ALL MATCHED", panelX + panelW - 12, panelY + 9);
  } else if (anyMatched) {
    ctx.fillStyle = "#ffe596";
    ctx.textAlign = "right";
    ctx.fillText("MATCH FOUND", panelX + panelW - 12, panelY + 9);
  } else {
    ctx.fillStyle = "#7e8e9b";
    ctx.textAlign = "right";
    ctx.fillText("±5% TOL", panelX + panelW - 12, panelY + 9);
  }

  clepsydras.forEach((c, idx) => {
    const ry = panelY + 30 + idx * 20;
    const pct = Math.round(c.level * 100);
    const ml = Math.round(c.level * 250);

    // Name dot
    ctx.fillStyle = c.fluidColor;
    ctx.beginPath();
    ctx.arc(panelX + 16, ry + 6, 4, 0, Math.PI * 2);
    ctx.fill();

    // Short label
    ctx.fillStyle = c.matched ? "#fff0b5" : "#c7d4da";
    ctx.font = "11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(c.name.split(" ")[0], panelX + 26, ry + 1);

    // Mini level bar
    const bx = panelX + 94;
    const bw = 64;
    ctx.fillStyle = "#0b1114";
    ctx.fillRect(bx, ry + 3, bw, 6);
    ctx.fillStyle = c.fluidColor;
    ctx.fillRect(bx, ry + 3, bw * c.level, 6);
    if (c.matched) {
      ctx.strokeStyle = "#ffe596";
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, ry + 3, bw, 6);
    }

    // Readout
    const tgtPct = Math.round(c.targetLevel * 100);
    ctx.fillStyle = c.matched ? "#9de8c2" : "#dce6ea";
    ctx.textAlign = "right";
    ctx.fillText(`${pct}% / ${tgtPct}%`, panelX + panelW - 12, ry + 1);
  });
}

function drawBotanicalGate() {
  const gateW = 148;
  const gateH = 220;
  const gateX = W / 2 - gateW / 2;
  const gateTop = FLOOR_Y - gateH;
  const slide = gate.openProgress * (gateW / 2 - 8);

  // Soft golden-teal garden glow pouring through the open gate
  if (gate.openProgress > 0.02) {
    ctx.save();
    const glowGrad = ctx.createRadialGradient(
      W / 2,
      FLOOR_Y - 80,
      10,
      W / 2,
      FLOOR_Y - 80,
      130 * gate.openProgress + 30
    );
    glowGrad.addColorStop(0, `rgba(195, 240, 210, ${0.38 * gate.openProgress})`);
    glowGrad.addColorStop(0.55, `rgba(110, 185, 155, ${0.14 * gate.openProgress})`);
    glowGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glowGrad;
    ctx.fillRect(gateX - 40, gateTop - 20, gateW + 80, gateH + 30);
    ctx.restore();
  }

  // Dark archway stone frame
  ctx.strokeStyle = "#1c282c";
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(gateX - 4, FLOOR_Y);
  ctx.lineTo(gateX - 4, gateTop + 68);
  ctx.arc(W / 2, gateTop + 68, gateW / 2 + 4, Math.PI, 0, false);
  ctx.lineTo(gateX + gateW + 4, FLOOR_Y);
  ctx.stroke();

  // Clip gate doors inside archway opening
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(gateX, FLOOR_Y);
  ctx.lineTo(gateX, gateTop + 68);
  ctx.arc(W / 2, gateTop + 68, gateW / 2, Math.PI, 0, false);
  ctx.lineTo(gateX + gateW, FLOOR_Y);
  ctx.closePath();
  ctx.clip();

  // Left and right wrought-iron botanical gate panels
  for (const side of [-1, 1]) {
    const panelW = gateW / 2;
    const px = side === -1 ? gateX - slide : W / 2 + slide;

    // Backing tint
    ctx.fillStyle = "rgba(8, 16, 18, 0.72)";
    ctx.fillRect(px, gateTop, panelW, gateH);

    // Outer frame
    ctx.strokeStyle = "#1a2826";
    ctx.lineWidth = 4;
    ctx.strokeRect(px + 2, gateTop + 2, panelW - 4, gateH - 4);

    // Vertical iron bars
    ctx.strokeStyle = "#263b36";
    ctx.lineWidth = 2.5;
    for (let b = 1; b <= 3; b++) {
      const bx = px + (panelW * b) / 4;
      ctx.beginPath();
      ctx.moveTo(bx, gateTop + 8);
      ctx.lineTo(bx, FLOOR_Y);
      ctx.stroke();
    }

    // Botanical curved vine scrollwork & brass leaves
    ctx.strokeStyle = "#3f6354";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + panelW / 2, FLOOR_Y - 12);
    ctx.bezierCurveTo(
      px + (side === -1 ? 10 : panelW - 10),
      FLOOR_Y - 75,
      px + (side === -1 ? panelW - 10 : 10),
      gateTop + 100,
      px + panelW / 2,
      gateTop + 56
    );
    ctx.stroke();

    ctx.fillStyle = "#b89552";
    for (let l = 0; l < 4; l++) {
      const ly = FLOOR_Y - 38 - l * 38;
      const lx = px + panelW / 2 + (l % 2 === 0 ? -12 : 12);
      ctx.beginPath();
      ctx.ellipse(lx, ly, 7, 3.2, l % 2 === 0 ? -0.5 : 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Central brass seal / lock when closed
  if (gate.openProgress < 0.15) {
    const lockAlpha = 1 - gate.openProgress / 0.15;
    ctx.globalAlpha = lockAlpha;
    const sealY = FLOOR_Y - 108;

    ctx.fillStyle = gate.unlocked ? "#ffe8a3" : "#223034";
    ctx.strokeStyle = gate.unlocked ? "#ffe8a3" : "#9c834c";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(W / 2, sealY, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Lock keyhole or unlocked ring
    ctx.fillStyle = gate.unlocked ? "#234a3a" : "#d4b46c";
    if (!gate.unlocked) {
      ctx.beginPath();
      ctx.arc(W / 2, sealY - 2, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(W / 2 - 2, sealY + 1, 4, 6);
    }
    ctx.globalAlpha = 1;
  }

  ctx.restore();

  // Status badge above the gate arch
  ctx.font = "bold 11px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillStyle = gate.unlocked ? "#9de8c2" : "rgba(220, 200, 145, 0.8)";
  ctx.fillText(
    gate.unlocked ? "BOTANICAL GATE OPEN" : "LOCKED • ALIGN ALL 3 VESSELS",
    W / 2,
    gateTop - 12
  );

  // Golden flash when unlocking
  if (gate.unlockFlash > 0) {
    ctx.fillStyle = `rgba(255, 240, 185, ${gate.unlockFlash * 0.4})`;
    ctx.fillRect(0, 0, W, H);
  }

  // Draw flanking timed botanical gates
  for (const tg of timedGates) {
    const isOpen = tg.timer > 0;
    const progress = isOpen ? Math.min(1, tg.timer / tg.maxTime) : 0;
    const gw = 58;
    const gh = 132;
    const gx = tg.x - gw / 2;
    const gTop = FLOOR_Y - gh;

    ctx.strokeStyle = isOpen ? "#9de8c2" : "#2d3c3b";
    ctx.lineWidth = 3;
    ctx.strokeRect(gx, gTop, gw, gh);

    if (!isOpen) {
      ctx.fillStyle = "rgba(10, 18, 20, 0.75)";
      ctx.fillRect(gx + 2, gTop + 2, gw - 4, gh - 4);
      ctx.strokeStyle = "#3f6354";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(gx + gw * 0.33, gTop + 6);
      ctx.lineTo(gx + gw * 0.33, FLOOR_Y - 4);
      ctx.moveTo(gx + gw * 0.67, gTop + 6);
      ctx.lineTo(gx + gw * 0.67, FLOOR_Y - 4);
      ctx.stroke();
    } else {
      ctx.fillStyle = "rgba(157, 232, 194, 0.14)";
      ctx.fillRect(gx + 2, gTop + 2, gw - 4, gh - 4);
    }

    // Countdown bar above timed gate
    ctx.fillStyle = "#0b1114";
    ctx.fillRect(gx, gTop - 10, gw, 5);
    ctx.fillStyle = isOpen ? "#9de8c2" : "#516164";
    ctx.fillRect(gx, gTop - 10, gw * progress, 5);

    ctx.font = "bold 9px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = isOpen ? "#9de8c2" : "#95a6aa";
    ctx.fillText(
      isOpen ? `${tg.label} • ${tg.timer.toFixed(1)}s` : tg.label,
      tg.x,
      gTop - 14
    );
  }
}

function drawSentry() {
  // Draw central walkway patrol route rails for each sentry
  for (const s of sentries) {
    ctx.save();
    ctx.strokeStyle = "rgba(184, 149, 82, 0.35)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(s.minX, s.y - 2);
    ctx.lineTo(s.maxX, s.y - 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Patrol endpoint markers
    ctx.fillStyle = "rgba(184, 149, 82, 0.55)";
    ctx.beginPath();
    ctx.arc(s.minX, s.y - 2, 3, 0, Math.PI * 2);
    ctx.arc(s.maxX, s.y - 2, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const s of sentries) {
    const x = s.x;
    const y = s.y;
    const eyeY = y - 102;

    const stateColor =
      s.state === "alert"
        ? "#ff7a6b"
        : s.state === "listening"
        ? "#ffd178"
        : "#7fd8cf";
    const glowColor =
      s.state === "alert"
        ? "rgba(255, 122, 107, 0.35)"
        : s.state === "listening"
        ? "rgba(255, 209, 120, 0.28)"
        : "rgba(127, 216, 207, 0.16)";

    if (s.alert > 0.08) {
      ctx.save();
      ctx.strokeStyle = glowColor;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(x, eyeY, s.hearingRadius * 0.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Moving brass track carriage base
    ctx.fillStyle = "#161f22";
    ctx.fillRect(x - 20, y - 22, 40, 22);
    ctx.fillStyle = "#243034";
    ctx.fillRect(x - 24, y - 26, 48, 5);

    // Brass-and-iron body column
    ctx.fillStyle = "#1d272b";
    ctx.fillRect(x - 10, y - 88, 20, 62);
    ctx.strokeStyle = "#9c8049";
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 10, y - 88, 20, 62);

    // Acoustic bell head
    ctx.fillStyle = "#2a3538";
    ctx.beginPath();
    ctx.arc(x, eyeY, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#b89552";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Glowing acoustic eye/lens
    const eyeGlow = ctx.createRadialGradient(x, eyeY, 2, x, eyeY, 34);
    eyeGlow.addColorStop(0, glowColor);
    eyeGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = eyeGlow;
    ctx.beginPath();
    ctx.arc(x, eyeY, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = stateColor;
    ctx.beginPath();
    ctx.arc(x + s.dir * 3, eyeY, 6 + (s.state === "alert" ? Math.sin(time * 12) * 1.5 : 0), 0, Math.PI * 2);
    ctx.fill();

    // Status badge above sentry
    ctx.font = "bold 10px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = stateColor;
    const label =
      s.state === "alert"
        ? `${s.name} • ALERT!`
        : s.state === "listening"
        ? `${s.name} • LISTENING`
        : s.name;
    ctx.fillText(label, x, eyeY - 22);

    // Compact noise meter bar on sentry base
    const bw = 34;
    ctx.fillStyle = "#0b1114";
    ctx.fillRect(x - bw / 2, y - 14, bw, 5);
    ctx.fillStyle = stateColor;
    ctx.fillRect(x - bw / 2, y - 14, bw * s.alert, 5);
    ctx.strokeStyle = "rgba(200, 180, 130, 0.45)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x - bw / 2, y - 14, bw, 5);
  }
}

function drawSoundWaves() {
  for (const sw of soundWaves) {
    ctx.strokeStyle = `${sw.color}${sw.alpha})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawClepsydras() {
  drawMatchingLinks();
  for (const c of clepsydras) {
    drawClepsydra(c);
  }
}

function drawPlayer() {
  const bob = player.moving ? Math.abs(Math.sin(player.walkCycle)) * 4 : Math.sin(time * 2) * 1.2;
  const px = player.x;
  const py = player.y - bob;
  const d = player.dir;
  const lanternSwing = player.moving ? Math.sin(player.walkCycle) * 4 : Math.sin(time * 1.6) * 1.5;

  const lanternX = px + d * 24 + lanternSwing * 0.6;
  const lanternY = py - 28;

  // Warm lantern light pool illuminating the conservatory
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  const lightRadius = 145 + player.interactPulse * 55;
  const light = ctx.createRadialGradient(lanternX, lanternY, 6, lanternX, lanternY, lightRadius);
  light.addColorStop(0, "rgba(255, 224, 150, 0.42)");
  light.addColorStop(0.4, "rgba(235, 180, 95, 0.14)");
  light.addColorStop(1, "rgba(200, 140, 60, 0)");
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.arc(lanternX, lanternY, lightRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Ground shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.beginPath();
  ctx.ellipse(px, player.y + 2, 18, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Boots (animated when walking)
  const step = player.moving ? Math.sin(player.walkCycle) * 6 : 0;
  ctx.fillStyle = "#0e1217";
  ctx.fillRect(px - 8 + step, player.y - 8, 7, 8);
  ctx.fillRect(px + 2 - step, player.y - 8, 7, 8);

  // Flowing dark botanical cloak
  ctx.fillStyle = "#1b2833";
  ctx.beginPath();
  ctx.moveTo(px - 10, py - 52);
  ctx.lineTo(px + 10, py - 52);
  ctx.lineTo(px + 17 - d * 3, py - 6);
  ctx.lineTo(px - 17 - d * 3, py - 6);
  ctx.closePath();
  ctx.fill();

  // Cloak trim highlight
  ctx.strokeStyle = "#354b57";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px - 14 - d * 2, py - 10);
  ctx.lineTo(px + 14 - d * 2, py - 10);
  ctx.stroke();

  // Scarf
  ctx.fillStyle = "#5c3b45";
  ctx.beginPath();
  ctx.roundRect(px - 11, py - 56, 22, 8, 4);
  ctx.fill();
  // Scarf tail
  ctx.beginPath();
  ctx.moveTo(px - d * 6, py - 50);
  ctx.quadraticCurveTo(px - d * 18, py - 42 + bob, px - d * 22, py - 32 + bob * 1.2);
  ctx.lineTo(px - d * 15, py - 30 + bob * 1.2);
  ctx.quadraticCurveTo(px - d * 12, py - 40, px - d * 4, py - 48);
  ctx.closePath();
  ctx.fill();

  // Head & face
  ctx.fillStyle = "#d8c4b6";
  ctx.beginPath();
  ctx.arc(px + d * 1, py - 64, 9, 0, Math.PI * 2);
  ctx.fill();

  // Hood
  ctx.fillStyle = "#22323d";
  ctx.beginPath();
  ctx.arc(px - d * 1, py - 65, 11, Math.PI * 0.85, Math.PI * 2.15);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(px - d * 11, py - 62);
  ctx.lineTo(px - d * 15, py - 52);
  ctx.lineTo(px - d * 3, py - 54);
  ctx.closePath();
  ctx.fill();

  // Arm holding lantern
  ctx.strokeStyle = "#263844";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(px + d * 6, py - 46);
  ctx.lineTo(lanternX, lanternY - 12);
  ctx.stroke();

  // Brass lantern handle & frame
  ctx.strokeStyle = "#c9a45c";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(lanternX, lanternY - 12);
  ctx.lineTo(lanternX, lanternY - 6);
  ctx.stroke();

  ctx.fillStyle = "#ffe5a3";
  ctx.beginPath();
  ctx.roundRect(lanternX - 4.5, lanternY - 6, 9, 12, 2);
  ctx.fill();

  ctx.strokeStyle = "#8a6a32";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(lanternX - 5, lanternY - 6, 10, 12);
}

function drawInteractionUI() {
  // Expanding ripple when interacting
  if (ripple) {
    ctx.strokeStyle = `rgba(245, 224, 155, ${ripple.alpha})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(ripple.x, ripple.y, ripple.radius, ripple.radius * 0.32, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Floating [E] prompt when near an interactable
  if (activeInteractable && !openMessage) {
    const floatY = Math.sin(time * 3) * 3;
    const promptX = activeInteractable.x;
    const promptY = FLOOR_Y - 196 + floatY;
    const text = `[E] ${activeInteractable.label}`;

    ctx.font = "13px system-ui, -apple-system, sans-serif";
    const textW = ctx.measureText(text).width;
    const boxW = textW + 20;
    const boxH = 26;

    ctx.fillStyle = "rgba(11, 18, 24, 0.85)";
    ctx.strokeStyle = "rgba(210, 195, 145, 0.55)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(promptX - boxW / 2, promptY - boxH / 2, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f2e5bd";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, promptX, promptY);
  }

  // Message panel after pressing E / Space
  if (openMessage) {
    const panelW = 540;
    const panelH = 62;
    const panelX = (W - panelW) / 2;
    const panelY = H - panelH - 18;

    ctx.fillStyle = "rgba(10, 16, 22, 0.9)";
    ctx.strokeStyle = "rgba(195, 180, 130, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e8e3d3";
    ctx.font = "14px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(openMessage, W / 2, panelY + 26);

    ctx.fillStyle = "#8c9aa8";
    ctx.font = "11px system-ui, -apple-system, sans-serif";
    ctx.fillText("Press E or Space to close", W / 2, panelY + 47);
  }

  // Subtle controls hint in top-left corner
  ctx.fillStyle = "rgba(195, 215, 225, 0.55)";
  ctx.font = "12px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("A / D or ← / →  Move    •    Click or E / Space  Interact", 36, 18);

  // Tutorial conservatory checklist card
  const tx = 36;
  const ty = 42;
  const tw = 248;
  const th = 76;
  ctx.fillStyle = "rgba(10, 16, 22, 0.78)";
  ctx.strokeStyle = "rgba(190, 175, 130, 0.3)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(tx, ty, tw, th, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#e8e3d3";
  ctx.font = "bold 10px system-ui, -apple-system, sans-serif";
  ctx.fillText("TUTORIAL CONSERVATORY", tx + 12, ty + 9);

  const steps = [
    { done: tutorial.moved, text: "Move to a station (A/D or ←/→)" },
    { done: tutorial.interacted, text: "Refill a clepsydra (Click or E)" },
    { done: gate.unlocked, text: "Align all 3 stations to open gate" },
  ];

  ctx.font = "11px system-ui, -apple-system, sans-serif";
  steps.forEach((s, i) => {
    const sy = ty + 28 + i * 16;
    ctx.fillStyle = s.done ? "#9de8c2" : "#b6c5cc";
    ctx.fillText(`${s.done ? "✓" : "○"} ${s.text}`, tx + 12, sy);
  });
}

function drawSporeDrift() {
  const level = contamination.level;
  if (level <= 0.02) return;

  // Subtle green atmospheric haze proportional to contamination
  const hazeGrad = ctx.createLinearGradient(0, FLOOR_Y - 140, 0, H);
  hazeGrad.addColorStop(0, "rgba(130, 175, 95, 0)");
  hazeGrad.addColorStop(1, `rgba(120, 168, 82, ${0.22 * level})`);
  ctx.fillStyle = hazeGrad;
  ctx.fillRect(0, FLOOR_Y - 140, W, H - (FLOOR_Y - 140));

  // Moving spore drift clouds & changing floor contamination zones
  for (const cl of sporeClouds) {
    const bob = Math.sin(time * 0.7 + cl.phase) * 8;
    const cy = cl.y + bob;

    // Cloud mist
    const cloudGrad = ctx.createRadialGradient(cl.x, cy, 8, cl.x, cy, cl.rx);
    cloudGrad.addColorStop(0, `rgba(170, 218, 108, ${0.22 + level * 0.16})`);
    cloudGrad.addColorStop(0.55, `rgba(128, 178, 85, ${0.1 + level * 0.08})`);
    cloudGrad.addColorStop(1, "rgba(100, 150, 70, 0)");
    ctx.fillStyle = cloudGrad;
    ctx.beginPath();
    ctx.ellipse(cl.x, cy, cl.rx, cl.ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Changing contamination zone directly beneath each moving cloud
    const zW = cl.rx * 1.4;
    const zX = cl.x - zW / 2;
    const zoneAlpha = 0.25 + 0.18 * Math.sin(time * 2.5 + cl.phase);
    const zGrad = ctx.createLinearGradient(0, FLOOR_Y - 2, 0, FLOOR_Y + 34);
    zGrad.addColorStop(0, `rgba(182, 224, 118, ${zoneAlpha})`);
    zGrad.addColorStop(1, "rgba(120, 168, 82, 0)");
    ctx.fillStyle = zGrad;
    ctx.fillRect(zX, FLOOR_Y - 2, zW, 36);

    ctx.strokeStyle = `rgba(210, 240, 140, ${zoneAlpha * 1.4})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(zX, FLOOR_Y);
    ctx.lineTo(zX + zW, FLOOR_Y);
    ctx.stroke();
  }

  // Subtle warning badge above player when inside an active contamination zone
  if (playerInSporeZone && !gate.unlocked) {
    ctx.font = "bold 10px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "#e8f29e";
    ctx.fillText("⚠ SPORE ZONE", player.x, player.y - 84);
  }

  // Slow drifting glowing spore particles
  const activeCount = Math.floor(spores.length * (0.25 + level * 0.75));
  for (let i = 0; i < activeCount; i++) {
    const s = spores[i];
    const pulse = 0.55 + 0.45 * Math.sin(time * 2 + s.phase);
    const alpha = (0.18 + level * 0.55) * pulse;

    const glow = ctx.createRadialGradient(s.x, s.y, 0.5, s.x, s.y, s.r * 3.8);
    glow.addColorStop(0, `rgba(182, 224, 118, ${alpha})`);
    glow.addColorStop(1, "rgba(140, 190, 80, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r * 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(218, 244, 165, ${alpha * 1.1})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r * 0.65, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawContaminationHUD() {
  const level = contamination.level;
  const pct = Math.round(level * 100);
  const status =
    level >= 0.65 ? "HIGH" : level >= 0.3 ? "RISING" : "LOW";
  const barColor =
    level >= 0.65 ? "#ff7a6b" : level >= 0.3 ? "#d8e06c" : "#8fd19e";

  // Compact bottom-right contamination meter
  const pw = 196;
  const ph = 42;
  const px = W - pw - 32;
  const py = H - ph - 16;

  ctx.fillStyle = "rgba(10, 16, 22, 0.82)";
  ctx.strokeStyle = level >= 0.65 ? "rgba(255, 122, 107, 0.65)" : "rgba(160, 190, 125, 0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 7);
  ctx.fill();
  ctx.stroke();

  ctx.font = "bold 10px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#dce6da";
  ctx.fillText("SPORE CONTAMINATION", px + 10, py + 7);

  ctx.textAlign = "right";
  ctx.fillStyle = barColor;
  ctx.fillText(`${status} ${pct}%`, px + pw - 10, py + 7);

  // Progress bar
  const bx = px + 10;
  const by = py + 24;
  const bw = pw - 20;
  ctx.fillStyle = "#0b1114";
  ctx.fillRect(bx, by, bw, 6);
  ctx.fillStyle = barColor;
  ctx.fillRect(bx, by, bw * level, 6);

  // Pulsing warning banner at top-center when contamination is high
  if (level >= 0.65 && !gate.unlocked) {
    const pulse = 0.72 + 0.28 * Math.sin(time * 5);
    const text = "⚠ HIGH SPORE CONTAMINATION — ALIGN VESSELS TO OPEN GATE";
    ctx.font = "bold 11px system-ui, -apple-system, sans-serif";
    const tw = ctx.measureText(text).width + 24;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = "rgba(38, 18, 16, 0.88)";
    ctx.strokeStyle = "rgba(255, 122, 107, 0.75)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(W / 2 - tw / 2, 14, tw, 24, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffd6cf";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, W / 2, 26);
    ctx.restore();
  }
  // Level completion overlay
  if (levelComplete) {
    ctx.fillStyle = "rgba(6, 12, 16, 0.78)";
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "#9de8c2";
    ctx.font = "bold 36px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("CONSERVATORY CLEARED", W / 2, H / 2 - 18);

    ctx.fillStyle = "#e8e3d3";
    ctx.font = "15px system-ui, -apple-system, sans-serif";
    ctx.fillText("All three clepsydra stations aligned • Exit gate unlocked", W / 2, H / 2 + 18);

    ctx.fillStyle = "#9bb2ba";
    ctx.font = "13px system-ui, -apple-system, sans-serif";
    ctx.fillText("Press R to restart", W / 2, H / 2 + 48);
  }
}

function drawChamberPassages() {
  // Left doorway if there is a connected chamber to the west
  if (currentChamber > 0) {
    ctx.fillStyle = "rgba(15, 25, 30, 0.55)";
    ctx.beginPath();
    ctx.roundRect(24, FLOOR_Y - 165, 22, 165, [0, 12, 0, 0]);
    ctx.fill();
    ctx.strokeStyle = "rgba(180, 210, 200, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "rgba(215, 232, 228, 0.72)";
    ctx.font = "11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText(`← ${chambers[currentChamber - 1].name}`, 34, FLOOR_Y - 174);
  }

  // Right doorway if there is a connected chamber to the east
  if (currentChamber < chambers.length - 1) {
    ctx.fillStyle = "rgba(15, 25, 30, 0.55)";
    ctx.beginPath();
    ctx.roundRect(W - 46, FLOOR_Y - 165, 22, 165, [12, 0, 0, 0]);
    ctx.fill();
    ctx.strokeStyle = "rgba(180, 210, 200, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "rgba(215, 232, 228, 0.72)";
    ctx.font = "11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText(`${chambers[currentChamber + 1].name} →`, W - 34, FLOOR_Y - 174);
  }
}

function drawChamberMap() {
  const mx = 36;
  const my = H - 56;
  const cw = 64;
  const ch = 22;
  const gap = 8;

  ctx.fillStyle = "rgba(10, 16, 22, 0.78)";
  ctx.strokeStyle = "rgba(190, 175, 130, 0.3)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(mx - 8, my - 18, cw * 3 + gap * 2 + 16, 48, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#c9d4d8";
  ctx.font = "bold 9px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(`CHAMBER: ${chambers[currentChamber].name.toUpperCase()}`, mx, my - 12);

  chambers.forEach((c, i) => {
    const rx = mx + i * (cw + gap);
    const active = i === currentChamber;
    ctx.fillStyle = active ? "rgba(127, 216, 207, 0.25)" : "rgba(25, 35, 42, 0.65)";
    ctx.strokeStyle = active ? c.accent : "rgba(160, 180, 185, 0.3)";
    ctx.lineWidth = active ? 1.5 : 1;
    ctx.beginPath();
    ctx.roundRect(rx, my + 2, cw, ch, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = active ? "#f0f4f2" : "#8ea0a6";
    ctx.font = "9px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(c.id.toUpperCase(), rx + cw / 2, my + 13);

    // Connecting corridor line
    if (i < chambers.length - 1) {
      ctx.strokeStyle = "rgba(190, 210, 205, 0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rx + cw, my + 13);
      ctx.lineTo(rx + cw + gap, my + 13);
      ctx.stroke();
    }
  });
}

function drawFogAndFlicker() {
  // Rolling low fog banks drifting across the conservatory floor
  for (const f of fogBanks) {
    const grad = ctx.createRadialGradient(
      f.x + f.w / 2,
      f.y + f.h / 2,
      20,
      f.x + f.w / 2,
      f.y + f.h / 2,
      f.w * 0.55
    );
    grad.addColorStop(0, `rgba(155, 182, 180, ${f.alpha})`);
    grad.addColorStop(1, "rgba(20, 32, 34, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(f.x, f.y, f.w, f.h);
  }

  // Subtle eerie flickering light modulation
  const flickerWave =
    Math.sin(time * 7.3) * Math.sin(time * 17.1) * Math.sin(time * 3.2);
  if (flickerWave > 0.72) {
    const darkAlpha = (flickerWave - 0.72) * 0.55;
    ctx.fillStyle = `rgba(3, 6, 8, ${Math.min(0.28, darkAlpha)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function drawVignette() {
  const vig = ctx.createRadialGradient(W / 2, H / 2, 180, W / 2, H / 2, 520);
  vig.addColorStop(0, "rgba(0, 0, 0, 0)");
  vig.addColorStop(1, "rgba(3, 7, 10, 0.62)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

function update(dt) {
  time += dt;

  // Player movement
  const moveDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (moveDir !== 0) {
    player.x += moveDir * player.speed * dt;
    // Transition seamlessly between connected glass chambers
    if (player.x < 42 && currentChamber > 0) {
      currentChamber -= 1;
      player.x = W - 64;
      openMessage = null;
    } else if (player.x > W - 42 && currentChamber < chambers.length - 1) {
      currentChamber += 1;
      player.x = 64;
      openMessage = null;
    } else {
      player.x = Math.max(54, Math.min(W - 54, player.x));
    }
    player.dir = moveDir;
    player.moving = true;
    player.walkCycle += dt * 9;
    tutorial.moved = true;
  } else {
    player.moving = false;
  }

  if (player.interactPulse > 0) {
    player.interactPulse = Math.max(0, player.interactPulse - dt * 1.4);
  }

  // Check nearest interactable (only active in Central Clepsydra Atrium)
  let nearest = null;
  let bestDist = 72;
  if (currentChamber === 1) {
    for (const item of interactables) {
      const dist = Math.abs(player.x - item.x);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = item;
      }
    }
  }
  activeInteractable = nearest;
  if (!activeInteractable && openMessage) {
    openMessage = null;
  }

  // Update interaction ripple
  if (ripple) {
    ripple.radius += dt * 70;
    ripple.alpha -= dt * 1.1;
    if (ripple.alpha <= 0) {
      ripple = null;
    }
  }

  // Update pressed-flora clepsydra vessels & dripping water
  for (const c of clepsydras) {
    if (c.level > 0) {
      c.level = Math.max(0, c.level - c.drainRate * dt);
      c.dropTimer += dt;
      if (c.dropTimer > 0.55) {
        c.dropTimer = 0;
        c.drops.push({ y: FLOOR_Y - 108, speed: 65 });
      }
    }
    for (let i = c.drops.length - 1; i >= 0; i--) {
      const drop = c.drops[i];
      drop.y += drop.speed * dt;
      if (drop.y > FLOOR_Y - 50) {
        c.drops.splice(i, 1);
      }
    }
  }

  // Detect matching vessel levels (aligned to each vessel's puzzle target)
  for (const c of clepsydras) {
    c.matched = Math.abs(c.level - c.targetLevel) <= 0.05;
  }

  // Advance through all 3 meter sequences, then trigger the exit gate opening sequence
  const allAligned = clepsydras.every((c) => c.matched);
  if (allAligned && !gate.unlocked) {
    if (currentSequence < meterSequences.length - 1) {
      currentSequence += 1;
      applySequenceTargets();
      gate.unlockFlash = 0.7;
      ripple = { x: W / 2, y: FLOOR_Y - 108, radius: 14, alpha: 0.8 };
      const nextSeq = meterSequences[currentSequence];
      openMessage = `Sequence matched! Next combination: ${nextSeq.name} (${currentSequence + 1}/${meterSequences.length}).`;
    } else {
      gate.unlocked = true;
      gate.stage = "charging";
      gate.sequenceTimer = 0;
      openMessage = "All 3 sequences aligned! Initiating botanical gate opening sequence...";
    }
  }
  if (gate.unlocked && gate.stage !== "open") {
    gate.sequenceTimer += dt;
    if (gate.sequenceTimer < 1.0) {
      gate.stage = "charging";
    } else if (gate.sequenceTimer < 2.0) {
      if (gate.stage !== "releasing") {
        gate.stage = "releasing";
        gate.unlockFlash = 1;
        ripple = { x: W / 2, y: FLOOR_Y - 108, radius: 14, alpha: 0.9 };
      }
    } else if (gate.sequenceTimer < 3.5) {
      gate.stage = "opening";
      gate.openProgress = Math.min(1, (gate.sequenceTimer - 2.0) / 1.5);
    } else {
      gate.stage = "open";
      gate.openProgress = 1;
      openMessage = "The botanical gate is now open.";
    }
  }
  if (gate.unlockFlash > 0) {
    gate.unlockFlash = Math.max(0, gate.unlockFlash - dt * 1.4);
  }

  // Countdown timed botanical gates
  for (const tg of timedGates) {
    if (tg.timer > 0) {
      tg.timer = Math.max(0, tg.timer - dt);
    }
  }

  // Patrol each moving sentry along its central walkway route
  for (const s of sentries) {
    const speedMult = s.state === "alert" ? 0.35 : s.state === "listening" ? 0.65 : 1.0;
    s.x += s.dir * s.speed * speedMult * dt;
    if (s.x <= s.minX) {
      s.x = s.minX;
      s.dir = 1;
    } else if (s.x >= s.maxX) {
      s.x = s.maxX;
      s.dir = -1;
    }
    s.alert = Math.max(0, s.alert - dt * 0.14);
    s.state = s.alert > 0.72 ? "alert" : s.alert > 0.3 ? "listening" : "calm";
  }

  // Update expanding visual sound wave rings
  for (let i = soundWaves.length - 1; i >= 0; i--) {
    const sw = soundWaves[i];
    sw.radius += dt * 180;
    sw.alpha -= dt * 0.9;
    if (sw.radius >= sw.maxRadius || sw.alpha <= 0) {
      soundWaves.splice(i, 1);
    }
  }

  // Move spore drift clouds & check changing contamination zones
  playerInSporeZone = false;
  for (const cl of sporeClouds) {
    cl.x += cl.speedX * dt;
    if (cl.x > W + cl.rx) cl.x = -cl.rx;
    if (cl.x < -cl.rx) cl.x = W + cl.rx;
    if (Math.abs(player.x - cl.x) < cl.rx * 0.7) {
      playerInSporeZone = true;
    }
  }

  // Slow spore-drift contamination (rises faster inside a zone, clears once gate opens)
  if (gate.unlocked) {
    contamination.level = Math.max(0, contamination.level - dt * 0.08);
  } else {
    const zoneBoost = playerInSporeZone ? 2.4 : 1.0;
    contamination.level = Math.min(1, contamination.level + contamination.rate * zoneBoost * dt);
  }
  for (const s of spores) {
    s.x += s.speedX * dt;
    s.y += (s.speedY + Math.sin(time * 0.9 + s.phase) * 6) * dt;
    if (s.x > W + 16) {
      s.x = -16;
      s.y = 80 + Math.random() * (FLOOR_Y - 60);
    }
    if (s.y < 60) s.y = FLOOR_Y - 20;
    if (s.y > FLOOR_Y + 30) s.y = 80;
  }

  // Animate rolling low fog banks
  for (const f of fogBanks) {
    f.x += f.speed * dt;
    if (f.x > W + 60) f.x = -f.w - 40;
    if (f.x < -f.w - 60) f.x = W + 40;
  }

  for (const m of motes) {
    m.y += m.speedY * dt;
    if (m.y < 30) {
      m.y = FLOOR_Y - 20;
      m.x = Math.random() * W;
    }
  }
}

function render() {
  drawNightSkyAndMoon();
  drawGlassConservatory();
  drawFloor();
  drawHangingVines();
  drawPlantsAndFlowers();
  drawChamberPassages();
  if (currentChamber === 1) {
    drawBotanicalGate();
    drawClepsydras();
    drawSentry();
  }
  drawPlayer();
  drawSoundWaves();
  drawMotes();
  drawSporeDrift();
  drawFogAndFlicker();
  drawVignette();
  drawInteractionUI();
  drawMeasurementHUD();
  drawContaminationHUD();
  drawChamberMap();
}

function gameLoop(timestamp) {
  const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
  lastTime = timestamp;

  update(dt);
  render();

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame((timestamp) => {
  lastTime = timestamp;
  gameLoop(timestamp);
});
