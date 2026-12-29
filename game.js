const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const GAME_WIDTH = canvas.width;
const GAME_HEIGHT = canvas.height;

let lastTime = 0;

function update(dt) {
  // Game logic updates will go here
}

function render() {
  // Clear screen
  ctx.fillStyle = "#161b24";
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  // Center title text
  ctx.fillStyle = "#e6e8ee";
  ctx.font = "bold 40px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("CLEPSYDRE", GAME_WIDTH / 2, GAME_HEIGHT / 2 - 20);

  // Subtitle
  ctx.fillStyle = "#8b95a7";
  ctx.font = "18px system-ui, -apple-system, sans-serif";
  ctx.fillText("Game screen ready", GAME_WIDTH / 2, GAME_HEIGHT / 2 + 24);
}

function gameLoop(timestamp) {
  const dt = (timestamp - lastTime) / 1000;
  lastTime = timestamp;

  update(dt);
  render();

  requestAnimationFrame(gameLoop);
}

// Start the game loop
requestAnimationFrame((timestamp) => {
  lastTime = timestamp;
  gameLoop(timestamp);
});
