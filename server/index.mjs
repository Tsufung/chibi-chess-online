import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '../dist');
const PORT = Number(process.env.PORT || 8080);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** @type {Set<import('ws').WebSocket>} */
const allClients = new Set();
/** @type {Array<{ ws: import('ws').WebSocket, name: string, skin: string, elo: number }>} */
const matchQueue = [];
/**
 * @type {Map<string, {
 *   code: string,
 *   roomName: string,
 *   isPublic: boolean,
 *   createdAt: number,
 *   white: { ws: import('ws').WebSocket, name: string, skin: string, elo: number },
 *   black: { ws: import('ws').WebSocket, name: string, skin: string, elo: number } | null,
 *   turn: 'w' | 'b',
 *   rematchVotes: Set<import('ws').WebSocket>
 * }>}
 */
const rooms = new Map();
/** @type {Map<import('ws').WebSocket, string>} */
const clientRoom = new Map();

function safeSend(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function getPublicRoomList() {
  const list = [];
  for (const r of rooms.values()) {
    if (!r.isPublic) continue;
    list.push({
      code: r.code,
      roomName: r.roomName,
      hostName: r.white.name,
      hostSkin: r.white.skin,
      hostElo: r.white.elo || 1000,
      guestName: r.black ? r.black.name : null,
      playersCount: r.black ? 2 : 1,
      status: r.black ? 'playing' : 'waiting',
      createdAt: r.createdAt,
    });
  }
  // Waiting rooms first, newest first
  list.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'waiting' ? -1 : 1;
    return b.createdAt - a.createdAt;
  });
  return list.slice(0, 30);
}

function makeLobbyStatsPayload() {
  return {
    type: 'lobby_stats',
    onlinePlayers: allClients.size,
    waitingCount: matchQueue.length,
    activeRooms: rooms.size,
    rooms: getPublicRoomList(),
  };
}

function broadcastLobbyStats() {
  const payload = makeLobbyStatsPayload();
  for (const ws of allClients) safeSend(ws, payload);
}

function generateRoomCode() {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `R${Math.floor(100 + Math.random() * 899)}`;
}

function removeFromQueue(ws) {
  const idx = matchQueue.findIndex((item) => item.ws === ws);
  if (idx !== -1) matchQueue.splice(idx, 1);
}

function leaveCurrentRoom(ws, notifyOpponent = true) {
  const code = clientRoom.get(ws);
  if (!code) return;
  clientRoom.delete(ws);
  const room = rooms.get(code);
  if (!room) return;

  const other =
    room.white?.ws === ws ? room.black?.ws : room.black?.ws === ws ? room.white?.ws : null;

  rooms.delete(code);
  if (other) {
    clientRoom.delete(other);
    if (notifyOpponent) {
      safeSend(other, { type: 'opponent_left' });
    }
  }
}

function sanitizeName(raw) {
  const s = String(raw || '').trim().slice(0, 20);
  return s || `Kỳ Thủ ${Math.floor(100 + Math.random() * 899)}`;
}

function sanitizeRoomName(raw, hostName) {
  const s = String(raw || '').trim().slice(0, 28);
  return s || `Phòng của ${hostName}`;
}

function sanitizeSkin(raw) {
  const allowed = new Set(['classic', 'japan', 'england', 'rome', 'china', 'egypt']);
  const s = String(raw || 'classic');
  return allowed.has(s) ? s : 'classic';
}

function sanitizeElo(raw) {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(600, Math.min(3000, Math.round(n))) : 1000;
}

function startRoomMatch(room) {
  if (!room.white || !room.black) return;
  room.turn = 'w';
  room.rematchVotes.clear();
  const base = {
    type: 'match_start',
    roomCode: room.code,
    roomName: room.roomName,
    white: { name: room.white.name, skin: room.white.skin, elo: room.white.elo },
    black: { name: room.black.name, skin: room.black.skin, elo: room.black.elo },
  };
  safeSend(room.white.ws, { ...base, color: 'w' });
  safeSend(room.black.ws, { ...base, color: 'b' });
}

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (parsedUrl.pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        ok: true,
        onlinePlayers: allClients.size,
        waitingCount: matchQueue.length,
        activeRooms: rooms.size,
        openWaitingRooms: getPublicRoomList().filter((r) => r.status === 'waiting').length,
      })
    );
    return;
  }

  let reqPath = decodeURIComponent(parsedUrl.pathname);
  if (reqPath === '/') reqPath = '/index.html';

  const candidate = path.normalize(path.join(DIST_DIR, reqPath));
  if (!candidate.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let filePath = candidate;
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Chibi Chess 3D Online Server is running.');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
  });
  fs.createReadStream(filePath).pipe(res);
});

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  allClients.add(ws);
  broadcastLobbyStats();

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'get_rooms') {
      safeSend(ws, makeLobbyStatsPayload());
      return;
    }

    if (msg.type === 'quick_match') {
      removeFromQueue(ws);
      leaveCurrentRoom(ws, true);
      const name = sanitizeName(msg.name);
      const skin = sanitizeSkin(msg.skin);
      const elo = sanitizeElo(msg.elo);

      // 1) Pair with anyone waiting in quick-match queue
      while (matchQueue.length > 0) {
        const opp = matchQueue.shift();
        if (opp && opp.ws !== ws && opp.ws.readyState === 1) {
          const code = generateRoomCode();
          const swap = Math.random() < 0.5;
          const white = swap ? { ws, name, skin, elo } : opp;
          const black = swap ? opp : { ws, name, skin, elo };
          const room = {
            code,
            roomName: `Rank ${white.name} vs ${black.name}`,
            isPublic: true,
            createdAt: Date.now(),
            white,
            black,
            turn: 'w',
            rematchVotes: new Set(),
          };
          rooms.set(code, room);
          clientRoom.set(white.ws, code);
          clientRoom.set(black.ws, code);
          startRoomMatch(room);
          broadcastLobbyStats();
          return;
        }
      }

      // 2) Or join an open public waiting room immediately!
      for (const room of rooms.values()) {
        if (room.isPublic && room.black === null && room.white.ws !== ws && room.white.ws.readyState === 1) {
          room.black = { ws, name, skin, elo };
          clientRoom.set(ws, room.code);
          startRoomMatch(room);
          broadcastLobbyStats();
          return;
        }
      }

      matchQueue.push({ ws, name, skin, elo });
      safeSend(ws, { type: 'queue_waiting' });
      broadcastLobbyStats();
      return;
    }

    if (msg.type === 'cancel_queue') {
      removeFromQueue(ws);
      broadcastLobbyStats();
      return;
    }

    if (msg.type === 'create_room') {
      removeFromQueue(ws);
      leaveCurrentRoom(ws, true);
      const code = generateRoomCode();
      const hostName = sanitizeName(msg.name);
      const roomName = sanitizeRoomName(msg.roomName, hostName);
      const isPublic = msg.isPublic !== false;
      const room = {
        code,
        roomName,
        isPublic,
        createdAt: Date.now(),
        white: { ws, name: hostName, skin: sanitizeSkin(msg.skin), elo: sanitizeElo(msg.elo) },
        black: null,
        turn: 'w',
        rematchVotes: new Set(),
      };
      rooms.set(code, room);
      clientRoom.set(ws, code);
      safeSend(ws, { type: 'room_created', roomCode: code, roomName, isPublic });
      broadcastLobbyStats();
      return;
    }

    if (msg.type === 'join_room') {
      removeFromQueue(ws);
      leaveCurrentRoom(ws, true);
      const code = String(msg.roomCode || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room || room.black !== null || room.white.ws === ws) {
        safeSend(ws, {
          type: 'error_msg',
          message: 'Phòng không tồn tại hoặc đã đủ 2 kỳ thủ!',
        });
        safeSend(ws, makeLobbyStatsPayload());
        return;
      }
      room.black = {
        ws,
        name: sanitizeName(msg.name),
        skin: sanitizeSkin(msg.skin),
        elo: sanitizeElo(msg.elo),
      };
      clientRoom.set(ws, code);
      startRoomMatch(room);
      broadcastLobbyStats();
      return;
    }

    if (msg.type === 'make_move') {
      const code = clientRoom.get(ws);
      const room = code ? rooms.get(code) : null;
      if (!room || !room.black) return;
      const myColor = room.white.ws === ws ? 'w' : 'b';
      if (room.turn !== myColor) return;
      room.turn = myColor === 'w' ? 'b' : 'w';
      const oppWs = myColor === 'w' ? room.black.ws : room.white.ws;
      safeSend(oppWs, {
        type: 'opponent_move',
        move: msg.move,
        promoChoice: msg.promoChoice || 'q',
      });
      return;
    }

    if (msg.type === 'emote') {
      const code = clientRoom.get(ws);
      const room = code ? rooms.get(code) : null;
      if (!room || !room.black) return;
      const oppWs = room.white.ws === ws ? room.black.ws : room.white.ws;
      const text = String(msg.text || '').trim().slice(0, 36);
      if (text) safeSend(oppWs, { type: 'opponent_emote', text });
      return;
    }

    if (msg.type === 'resign') {
      const code = clientRoom.get(ws);
      const room = code ? rooms.get(code) : null;
      if (!room || !room.black) return;
      const loser = room.white.ws === ws ? 'w' : 'b';
      const winnerColor = loser === 'w' ? 'b' : 'w';
      safeSend(room.white.ws, { type: 'opponent_resigned', winnerColor });
      safeSend(room.black.ws, { type: 'opponent_resigned', winnerColor });
      return;
    }

    if (msg.type === 'rematch_request') {
      const code = clientRoom.get(ws);
      const room = code ? rooms.get(code) : null;
      if (!room || !room.black) return;
      room.rematchVotes.add(ws);
      const oppWs = room.white.ws === ws ? room.black.ws : room.white.ws;
      if (room.rematchVotes.size >= 2) {
        const prevWhite = room.white;
        room.white = room.black;
        room.black = prevWhite;
        startRoomMatch(room);
        broadcastLobbyStats();
      } else {
        safeSend(oppWs, { type: 'rematch_offered' });
      }
      return;
    }

    if (msg.type === 'leave_room') {
      removeFromQueue(ws);
      leaveCurrentRoom(ws, true);
      broadcastLobbyStats();
    }
  });

  ws.on('close', () => {
    allClients.delete(ws);
    removeFromQueue(ws);
    leaveCurrentRoom(ws, true);
    broadcastLobbyStats();
  });
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 25_000);

wss.on('close', () => clearInterval(heartbeat));

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[Chibi Chess 3D Online] Listening on http://0.0.0.0:${PORT}`);
});
