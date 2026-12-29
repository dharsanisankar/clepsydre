const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const W = canvas.width;
const H = canvas.height;
const FLOOR_Y = 475;

let time = 0;
let lastTime = 0;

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
  const skyGrad = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
  skyGrad.addColorStop(0, "#050a12");
  skyGrad.addColorStop(0.5, "#0b1926");
  skyGrad.addColorStop(1, "#12262e");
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

function drawVignette() {
  const vig = ctx.createRadialGradient(W / 2, H / 2, 180, W / 2, H / 2, 520);
  vig.addColorStop(0, "rgba(0, 0, 0, 0)");
  vig.addColorStop(1, "rgba(3, 7, 10, 0.62)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

function update(dt) {
  time += dt;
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
  drawMotes();
  drawVignette();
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
