const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

canvas.width = 1920;
canvas.height = 1080;

const socket = io();

// ---------------- STATE ----------------
let myId;
let players = {};
let box;

let matchOver = false;
let winnerName = null;

let keys = {};
let mouse = { x: 0, y: 0 };

// ---------------- VISUAL EFFECTS ----------------
let screenShake = 0;
let flash = 0;

// trail system
let trails = {};

// ---------------- PROFILE ----------------
const params = new URLSearchParams(window.location.search);
const myName = params.get("name") || "Player";
const myColor = params.get("color") || "#4dd4ff";

// ---------------- SOCKET ----------------
socket.on("connect", () => {
  socket.emit("setProfile", {
    name: myName,
    color: myColor
  });
});

socket.on("init", (data) => {
  myId = data.id;
  players = data.players;
  box = data.box;
});

socket.on("state", (data) => {
  players = data;

  // store trails per player
  for (let id in players) {
    if (!trails[id]) trails[id] = [];
    const p = players[id];

    trails[id].push({ x: p.x, y: p.y });

    if (trails[id].length > 8) {
      trails[id].shift();
    }
  }
});

socket.on("matchOver", (winner) => {
  matchOver = true;
  winnerName = winner;
});

// ---------------- INPUT ----------------
window.addEventListener("keydown", (e) => {
  keys[e.code] = true;

  if (e.code === "Space") {
    const p = players[myId];
    if (p && p.grounded && !matchOver) {
      p.vy = -12;
      p.grounded = false;

      socket.emit("jump");
    }
  }
});

window.addEventListener("keyup", (e) => {
  keys[e.code] = false;
});

window.addEventListener("mousemove", (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
});

// ---------------- DASH (WITH VISUAL FEEDBACK) ----------------
let dashBurst = 0;

window.addEventListener("mousedown", () => {
  if (matchOver) return;

  const p = players[myId];
  if (!p) return;

  const dx = mouse.x - p.x;
  const dy = mouse.y - p.y;

  const len = Math.sqrt(dx * dx + dy * dy);
  if (!len) return;

  const DASH_SPEED = 20;

  p.vx = (dx / len) * DASH_SPEED;
  p.vy = (dy / len) * DASH_SPEED;

  dashBurst++;

  socket.emit("dash", {
    dx: dx / len,
    dy: dy / len,
    burst: dashBurst
  });

  setTimeout(() => dashBurst--, 120);
});

// ---------------- INPUT SEND ----------------
function sendInput() {
  socket.emit("input", {
    left: keys["KeyA"] || false,
    right: keys["KeyD"] || false
  });
}

// ---------------- DRAW HELPERS ----------------
function drawTrails() {
  for (let id in trails) {
    const t = trails[id];
    const p = players[id];
    if (!p) continue;

    for (let i = 0; i < t.length; i++) {
      const alpha = i / t.length;

      ctx.fillStyle = `rgba(0,200,255,${alpha * 0.2})`;
      ctx.fillRect(t[i].x, t[i].y, 40, 40);
    }
  }
}

function shake() {
  if (screenShake > 0) {
    const dx = (Math.random() - 0.5) * screenShake;
    const dy = (Math.random() - 0.5) * screenShake;
    ctx.setTransform(1, 0, 0, 1, dx, dy);
    screenShake *= 0.9;
  } else {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}

// ---------------- DRAW ----------------
function draw() {
  ctx.fillStyle = "#111";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  shake();

  // match over
  if (matchOver) {
    ctx.fillStyle = "rgba(0,0,0,0.85)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.textAlign = "center";

    ctx.fillStyle = "#4dd4ff";
    ctx.font = "80px Arial";
    ctx.fillText("WINNER", canvas.width / 2, canvas.height / 2 - 80);

    ctx.fillStyle = "white";
    ctx.font = "50px Arial";
    ctx.fillText(winnerName, canvas.width / 2, canvas.height / 2);

    return;
  }

  // box
  if (box) {
    ctx.strokeStyle = "white";
    ctx.strokeRect(box.x, box.y, box.w, box.h);
  }

  // trails FIRST (behind players)
  drawTrails();

  // players
  for (let id in players) {
    const p = players[id];

    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, 40, 40);

    ctx.fillStyle = "white";
    ctx.font = "12px Arial";
    ctx.fillText(p.name, p.x, p.y - 5);

    if (id === myId) sendInput();
  }

  // scoreboard
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(canvas.width - 260, 20, 240, 120);

  ctx.fillStyle = "white";
  ctx.font = "18px Arial";
  ctx.fillText("SCORES", canvas.width - 240, 50);

  let y = 80;
  for (let id in players) {
    const p = players[id];
    ctx.fillText(`${p.name}: ${p.score}`, canvas.width - 240, y);
    y += 25;
  }
}

// ---------------- LOOP ----------------
function loop() {
  draw();
  requestAnimationFrame(loop);
}

loop();