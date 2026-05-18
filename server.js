const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");
const readline = require("readline");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, "../client")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "../client/lobby.html"));
});

// ---------------- STATE ----------------
let players = {};

let matchState = {
  roundActive: true,
  matchOver: false,
  winner: null,
  restartVotes: {}
};

const BOX = { x: 200, y: 100, w: 1000, h: 700 };
const SIZE = 40;
const WIN_SCORE = 3;

// ---------------- PLAYER ----------------
function createPlayer() {
  return {
    x: BOX.x + 100 + Math.random() * 300,
    y: BOX.y + 100,
    vx: 0,
    vy: 0,
    grounded: false,
    input: { left: false, right: false },
    name: "Player",
    color: "#4dd4ff",
    score: 0,
    dashCooldown: 0
  };
}

// ---------------- SOCKETS ----------------
io.on("connection", (socket) => {
  players[socket.id] = createPlayer();

  socket.emit("init", {
    id: socket.id,
    players,
    box: BOX
  });

  socket.on("setProfile", (data) => {
    const p = players[socket.id];
    if (!p) return;

    p.name = data.name || "Player";
    p.color = data.color || "#4dd4ff";
  });

  socket.on("input", (data) => {
    if (!players[socket.id]) return;
    players[socket.id].input = data;
  });

  socket.on("dash", (data) => {
    const p = players[socket.id];
    if (!p || p.dashCooldown > 0 || !matchState.roundActive) return;

    const len = Math.sqrt(data.dx * data.dx + data.dy * data.dy);
    if (!len) return;

    const DASH_SPEED = 18;

    p.vx = (data.dx / len) * DASH_SPEED;
    p.vy = (data.dy / len) * DASH_SPEED;

    p.dashCooldown = 20;
  });

  socket.on("restart", () => {
    matchState.restartVotes[socket.id] = true;

    const total = Object.keys(players).length;
    const votes = Object.keys(matchState.restartVotes).length;

    io.emit("restartState", { votes, total });

    if (votes >= total) {
      resetMatch();
    }
  });

  socket.on("disconnect", () => {
    delete players[socket.id];
    delete matchState.restartVotes[socket.id];
  });
});

// ---------------- GAME LOOP ----------------
setInterval(() => {
  const ids = Object.keys(players);

  if (matchState.matchOver) {
    io.emit("matchOver", matchState.winner);
    return;
  }

  // ---------------- MOVEMENT ----------------
  for (let id of ids) {
    const p = players[id];
    const i = p.input;

    if (p.dashCooldown > 0) p.dashCooldown--;

    // left/right
    if (i.left) p.vx -= 0.75;
    if (i.right) p.vx += 0.75;

    // clamp speed (prevents desync + jitter)
    p.vx = Math.max(-11, Math.min(11, p.vx));
    p.vx *= 0.86;

    // gravity
    p.vy += 0.65;
    p.vy = Math.min(p.vy, 13);

    p.x += p.vx;
    p.y += p.vy;

    // ---------------- GROUND COLLISION ----------------
    if (p.y >= BOX.y + BOX.h - SIZE) {
      p.y = BOX.y + BOX.h - SIZE;
      p.vy = 0;
      p.grounded = true;
    } else {
      p.grounded = false;
    }

    // bounds
    if (p.x < BOX.x) p.x = BOX.x;
    if (p.x > BOX.x + BOX.w - SIZE) p.x = BOX.x + BOX.w - SIZE;
  }

  // ---------------- COLLISION (FIXED: NO RANDOM WINNER) ----------------
  if (matchState.roundActive) {
    for (let a = 0; a < ids.length; a++) {
      for (let b = a + 1; b < ids.length; b++) {

        const p1 = players[ids[a]];
        const p2 = players[ids[b]];
        if (!p1 || !p2) continue;

        const dx = (p1.x + SIZE / 2) - (p2.x + SIZE / 2);
        const dy = (p1.y + SIZE / 2) - (p2.y + SIZE / 2);

        const overlapX = SIZE - Math.abs(dx);
        const overlapY = SIZE - Math.abs(dy);

        if (overlapX > 0 && overlapY > 0) {

          // ---------------- REAL HIT DETERMINATION ----------------
          const p1Speed = Math.abs(p1.vx) + Math.abs(p1.vy);
          const p2Speed = Math.abs(p2.vx) + Math.abs(p2.vy);

          let attacker = p1Speed >= p2Speed ? p1 : p2;
          let defender = attacker === p1 ? p2 : p1;

          // ---------------- PUSH APART ----------------
          if (overlapX < overlapY) {
            const push = overlapX / 2;
            if (dx > 0) {
              p1.x += push;
              p2.x -= push;
            } else {
              p1.x -= push;
              p2.x += push;
            }
          } else {
            const push = overlapY / 2;
            if (dy > 0) {
              p1.y += push;
              p2.y -= push;
            } else {
              p1.y -= push;
              p2.y += push;
            }
          }

          // ---------------- SCORE (CONSISTENT) ----------------
          attacker.score++;

          if (attacker.score >= WIN_SCORE) {
            matchState.matchOver = true;
matchState.winner = attacker.name;

io.emit("matchOver", {
  winner: attacker.name,
  scores: players
});

          matchState.roundActive = false;
          setTimeout(resetRound, 350);

          break;
        }
      }
    }
  }

  io.emit("state", players);

}, 16);

// ---------------- RESET ROUND ----------------
function resetRound() {
  for (let id in players) {
    players[id].x = BOX.x + 100 + Math.random() * 300;
    players[id].y = BOX.y + 100;
    players[id].vx = 0;
    players[id].vy = 0;
    players[id].grounded = false;
    players[id].dashCooldown = 0;
  }

  matchState.roundActive = true;
}

// ---------------- RESET MATCH ----------------
function resetMatch() {
  for (let id in players) {
    players[id].score = 0;
    players[id].x = BOX.x + 100 + Math.random() * 300;
    players[id].y = BOX.y + 100;
    players[id].vx = 0;
    players[id].vy = 0;
    players[id].grounded = false;
    players[id].dashCooldown = 0;
  }

  matchState = {
    roundActive: true,
    matchOver: false,
    winner: null,
    restartVotes: {}
  };

  io.emit("restartState", { votes: 0, total: Object.keys(players).length });
}

// ---------------- CMD TERMINAL RESTART ----------------
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

console.log("Server running. Type /restart to reset match.");

rl.on("line", (input) => {
  const cmd = input.trim().toLowerCase();

  if (cmd === "/restart") {
    console.log("Manual restart triggered from CMD");
    resetMatch();

    io.emit("systemMessage", {
      message: "Server restarted the match"
    });
  }
});

// ---------------- START ----------------
server.listen(3000, "0.0.0.0", () => {
  console.log("Server running on http://localhost:3000");
});