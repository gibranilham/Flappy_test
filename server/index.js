const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");
const {
  CLIENT_EVENTS,
  SERVER_EVENTS,
  COLORS,
  safeParse,
  isValidColor
} = require("../shared/protocol");

const PORT = process.env.PORT || 8080;
const ROOM_CAPACITY = 2;
const START_DELAY_MS = 3000;

const rooms = new Map();
const players = new Map();

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let value = "";
  for (let i = 0; i < 5; i += 1) {
    value += chars[Math.floor(Math.random() * chars.length)];
  }
  return value;
}

function makeRoomCode() {
  let code = makeCode();
  while (rooms.has(code)) {
    code = makeCode();
  }
  return code;
}

function send(ws, type, payload = {}) {
  if (ws.readyState !== 1) return;
  ws.send(JSON.stringify({ type, payload }));
}

function broadcast(room, type, payload = {}) {
  for (const player of room.players) {
    send(player.ws, type, payload);
  }
}

function summarizePlayer(player) {
  return {
    playerId: player.playerId,
    color: player.color,
    score: player.score,
    alive: player.alive
  };
}

function maybeStartRoom(room) {
  if (room.players.length !== ROOM_CAPACITY || room.started) return;
  room.started = true;
  room.startTime = Date.now() + START_DELAY_MS;
  room.seed = Math.floor(Math.random() * 1_000_000_000);

  broadcast(room, SERVER_EVENTS.ROOM_READY, {
    roomCode: room.code,
    hostId: room.hostId,
    players: room.players.map(summarizePlayer)
  });
  broadcast(room, SERVER_EVENTS.START_MATCH, {
    roomCode: room.code,
    seed: room.seed,
    startTime: room.startTime,
    players: room.players.map(summarizePlayer)
  });
}

function getOpponent(room, playerId) {
  return room.players.find((p) => p.playerId !== playerId) || null;
}

function maybeFinishRoom(room) {
  const alivePlayers = room.players.filter((p) => p.alive);
  if (alivePlayers.length > 0) return;

  const [a, b] = room.players;
  let winnerId = null;
  let reason = "draw";
  if (a.score > b.score) {
    winnerId = a.playerId;
    reason = "score";
  } else if (b.score > a.score) {
    winnerId = b.playerId;
    reason = "score";
  } else if (a.lastAliveAt > b.lastAliveAt) {
    winnerId = a.playerId;
    reason = "survival_tiebreak";
  } else if (b.lastAliveAt > a.lastAliveAt) {
    winnerId = b.playerId;
    reason = "survival_tiebreak";
  }

  broadcast(room, SERVER_EVENTS.MATCH_RESULT, {
    roomCode: room.code,
    winnerId,
    reason,
    players: room.players.map(summarizePlayer)
  });
}

function removePlayer(player) {
  const room = rooms.get(player.roomCode);
  if (!room) return;
  room.players = room.players.filter((p) => p.playerId !== player.playerId);
  players.delete(player.ws);

  if (room.players.length === 0) {
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === player.playerId) {
    room.hostId = room.players[0].playerId;
  }

  broadcast(room, SERVER_EVENTS.PLAYER_LEFT, {
    playerId: player.playerId,
    hostId: room.hostId,
    players: room.players.map(summarizePlayer)
  });
}

function createRoomForPlayer(ws) {
  const roomCode = makeRoomCode();
  const room = {
    code: roomCode,
    players: [],
    hostId: null,
    started: false,
    startTime: null,
    seed: null
  };
  rooms.set(roomCode, room);

  const player = {
    ws,
    playerId: `p_${Math.random().toString(36).slice(2, 8)}`,
    roomCode,
    color: COLORS[0],
    score: 0,
    alive: true,
    lastAliveAt: Date.now()
  };
  room.players.push(player);
  room.hostId = player.playerId;
  players.set(ws, player);

  send(ws, SERVER_EVENTS.ROOM_CREATED, {
    roomCode,
    hostId: room.hostId,
    player: summarizePlayer(player)
  });
}

function joinRoom(ws, roomCodeRaw) {
  const roomCode = String(roomCodeRaw || "").trim().toUpperCase();
  const room = rooms.get(roomCode);
  if (!room) {
    send(ws, SERVER_EVENTS.ERROR, { message: "Room not found." });
    return;
  }
  if (room.players.length >= ROOM_CAPACITY) {
    send(ws, SERVER_EVENTS.ERROR, { message: "Room is full." });
    return;
  }
  if (room.started) {
    send(ws, SERVER_EVENTS.ERROR, { message: "Match already started." });
    return;
  }

  const player = {
    ws,
    playerId: `p_${Math.random().toString(36).slice(2, 8)}`,
    roomCode,
    color: COLORS[1],
    score: 0,
    alive: true,
    lastAliveAt: Date.now()
  };
  room.players.push(player);
  players.set(ws, player);

  send(ws, SERVER_EVENTS.ROOM_JOINED, {
    roomCode,
    hostId: room.hostId,
    player: summarizePlayer(player)
  });
  broadcast(room, SERVER_EVENTS.PLAYER_UPDATE, {
    hostId: room.hostId,
    players: room.players.map(summarizePlayer)
  });
  broadcast(room, SERVER_EVENTS.ROOM_READY, {
    roomCode: room.code,
    hostId: room.hostId,
    players: room.players.map(summarizePlayer)
  });
}

function handleClientEvent(ws, message) {
  const data = safeParse(message.toString("utf8"));
  if (!data || typeof data.type !== "string") return;
  const player = players.get(ws);

  switch (data.type) {
    case CLIENT_EVENTS.CREATE_ROOM:
      if (player) return;
      createRoomForPlayer(ws);
      return;
    case CLIENT_EVENTS.JOIN_ROOM:
      if (player) return;
      joinRoom(ws, data.payload && data.payload.roomCode);
      return;
    case CLIENT_EVENTS.SELECT_COLOR: {
      if (!player) return;
      const room = rooms.get(player.roomCode);
      if (!room || room.started) return;
      const color = data.payload && data.payload.color;
      if (!isValidColor(color)) return;
      player.color = color;
      broadcast(room, SERVER_EVENTS.PLAYER_UPDATE, {
        hostId: room.hostId,
        players: room.players.map(summarizePlayer)
      });
      return;
    }
    case CLIENT_EVENTS.START_MATCH: {
      if (!player) return;
      const room = rooms.get(player.roomCode);
      if (!room || room.started) return;
      if (room.players.length !== ROOM_CAPACITY) {
        send(ws, SERVER_EVENTS.ERROR, { message: "Need 2 players to start." });
        return;
      }
      if (player.playerId !== room.hostId) {
        send(ws, SERVER_EVENTS.ERROR, { message: "Only host can start." });
        return;
      }
      maybeStartRoom(room);
      return;
    }
    case CLIENT_EVENTS.FLAP: {
      if (!player) return;
      const room = rooms.get(player.roomCode);
      if (!room || !room.started) return;
      const opponent = getOpponent(room, player.playerId);
      if (!opponent) return;
      send(opponent.ws, SERVER_EVENTS.PLAYER_UPDATE, {
        players: room.players.map(summarizePlayer),
        flapBy: player.playerId
      });
      return;
    }
    case CLIENT_EVENTS.STATE_UPDATE: {
      if (!player) return;
      const room = rooms.get(player.roomCode);
      if (!room || !room.started) return;
      const payload = data.payload || {};
      player.score = Number.isFinite(payload.score) ? payload.score : player.score;
      player.alive = payload.alive !== false;
      if (player.alive) player.lastAliveAt = Date.now();

      broadcast(room, SERVER_EVENTS.PLAYER_UPDATE, {
        hostId: room.hostId,
        players: room.players.map(summarizePlayer),
        positions: {
          [player.playerId]: {
            y: Number.isFinite(payload.y) ? payload.y : null,
            velocityY: Number.isFinite(payload.velocityY) ? payload.velocityY : null
          }
        }
      });
      maybeFinishRoom(room);
      return;
    }
    case CLIENT_EVENTS.PLAYER_DEAD: {
      if (!player) return;
      const room = rooms.get(player.roomCode);
      if (!room || !room.started) return;
      player.alive = false;
      player.lastAliveAt = Date.now();
      const payload = data.payload || {};
      if (Number.isFinite(payload.score)) player.score = payload.score;
      broadcast(room, SERVER_EVENTS.PLAYER_UPDATE, {
        hostId: room.hostId,
        players: room.players.map(summarizePlayer)
      });
      maybeFinishRoom(room);
      return;
    }
    default:
      return;
  }
}

const server = http.createServer((req, res) => {
  const requestUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = requestUrl.pathname;
  const filePath =
    pathname === "/" ? path.join(__dirname, "../frontend/index.html") : path.join(__dirname, "../frontend", pathname);
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    const typeByExt = {
      ".html": "text/html",
      ".js": "application/javascript",
      ".css": "text/css"
    };
    res.writeHead(200, { "Content-Type": typeByExt[ext] || "text/plain" });
    res.end(content);
  });
});

const wss = new WebSocketServer({ server });

wss.on("connection", (ws) => {
  ws.on("message", (message) => handleClientEvent(ws, message));
  ws.on("close", () => {
    const player = players.get(ws);
    if (player) removePlayer(player);
  });
});

server.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
