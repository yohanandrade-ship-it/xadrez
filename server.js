import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { Chess } from 'chess.js';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: process.env.CLIENT_ORIGIN || true } });
const PORT = process.env.PORT || 3000;
const root = path.dirname(fileURLToPath(import.meta.url));
const games = new Map();
const waitingPlayers = [];

app.use(express.static(path.join(root, 'dist')));
app.get('/health', (_req, res) => res.json({ ok: true, games: games.size }));
app.get('*', (_req, res) => res.sendFile(path.join(root, 'dist', 'index.html')));

function makeCode() {
  let code;
  do { code = Math.random().toString(36).slice(2, 8).toUpperCase(); } while (games.has(code));
  return code;
}
function snapshot(game) {
  const chess = game.chess;
  return {
    room: game.code,
    fen: chess.fen(),
    pgn: chess.pgn(),
    turn: chess.turn(),
    history: chess.history({ verbose: true }).map(m => ({ san: m.san, color: m.color, from: m.from, to: m.to })),
    players: game.players,
    status: chess.isCheckmate() ? 'checkmate' : chess.isStalemate() ? 'stalemate' : chess.isDraw() ? 'draw' : chess.isCheck() ? 'check' : 'playing',
    winner: chess.isCheckmate() ? (chess.turn() === 'w' ? 'b' : 'w') : null,
    drawOffer: game.drawOffer,
  };
}
function emitState(game) { io.to(game.code).emit('game:state', snapshot(game)); }
function cleanName(value) { return String(value || 'Jogador').trim().slice(0, 20) || 'Jogador'; }
function setupPlayer(socket, game, color, name) {
  game.players[color] = { name: cleanName(name), connected: true };
  game.sockets[color] = socket.id;
  socket.join(game.code);
  socket.data.room = game.code;
  socket.data.color = color;
  socket.emit('room:joined', { room: game.code, color });
  emitState(game);
}

io.on('connection', socket => {
  socket.on('room:create', ({ name } = {}) => {
    const code = makeCode();
    const game = { code, chess: new Chess(), players: { w: null, b: null }, sockets: { w: null, b: null }, drawOffer: null };
    games.set(code, game);
    setupPlayer(socket, game, 'w', name);
  });

  socket.on('room:join', ({ room, name } = {}) => {
    const code = String(room || '').trim().toUpperCase();
    const game = games.get(code);
    if (!game) return socket.emit('app:error', 'Sala não encontrada. Confira o código e tente novamente.');
    const color = game.players.w ? (game.players.b ? null : 'b') : 'w';
    if (!color) return socket.emit('app:error', 'Esta sala já está cheia.');
    setupPlayer(socket, game, color, name);
  });

  socket.on('match:find', ({ name } = {}) => {
    const availableIndex = waitingPlayers.findIndex(entry => {
      const g = games.get(entry.room);
      return g && !g.players.b && g.sockets.w === entry.socketId;
    });
    if (availableIndex >= 0) {
      const opponent = waitingPlayers.splice(availableIndex, 1)[0];
      const game = games.get(opponent.room);
      if (game) return setupPlayer(socket, game, 'b', name);
    }
    const code = makeCode();
    const game = { code, chess: new Chess(), players: { w: null, b: null }, sockets: { w: null, b: null }, drawOffer: null };
    games.set(code, game);
    setupPlayer(socket, game, 'w', name);
    waitingPlayers.push({ room: code, socketId: socket.id });
    socket.emit('match:waiting');
  });

  socket.on('move:play', ({ from, to, promotion } = {}) => {
    const game = games.get(socket.data.room);
    if (!game || game.sockets[socket.data.color] !== socket.id) return;
    if (game.chess.isGameOver()) return;
    if (game.chess.turn() !== socket.data.color) return socket.emit('app:error', 'Aguarde a jogada do outro jogador.');
    try {
      const move = game.chess.move({ from, to, promotion: ['q', 'r', 'b', 'n'].includes(promotion) ? promotion : 'q' });
      if (!move) return;
      game.drawOffer = null;
      emitState(game);
    } catch { socket.emit('app:error', 'Jogada inválida.'); }
  });

  socket.on('game:resign', () => {
    const game = games.get(socket.data.room);
    if (!game || game.chess.isGameOver()) return;
    game.chess.set打法?.();
    // Resignation is represented as a separate room event, without altering chess rules or PGN.
    game.result = socket.data.color === 'w' ? '0-1' : '1-0';
    game.finishedBy = 'resignation';
    io.to(game.code).emit('game:ended', { result: game.result, reason: 'resignation', resigned: socket.data.color });
  });

  socket.on('draw:offer', () => {
    const game = games.get(socket.data.room);
    if (!game || game.chess.isGameOver() || game.drawOffer) return;
    game.drawOffer = socket.data.color;
    emitState(game);
  });
  socket.on('draw:respond', ({ accept } = {}) => {
    const game = games.get(socket.data.room);
    if (!game || !game.drawOffer || game.drawOffer === socket.data.color) return;
    if (accept) {
      game.result = '1/2-1/2';
      game.finishedBy = 'agreement';
      io.to(game.code).emit('game:ended', { result: game.result, reason: 'agreement' });
    } else {
      game.drawOffer = null;
      emitState(game);
    }
  });
  socket.on('game:rematch', () => {
    const game = games.get(socket.data.room);
    if (!game || !game.chess.isGameOver()) return;
    game.rematch = game.rematch || new Set();
    game.rematch.add(socket.data.color);
    if (game.rematch.size === 2) {
      game.chess = new Chess(); game.drawOffer = null; game.result = null; game.finishedBy = null; game.rematch.clear();
      emitState(game);
    } else io.to(game.code).emit('game:rematch-waiting');
  });

  socket.on('disconnect', () => {
    const game = games.get(socket.data.room);
    if (!game) return;
    const color = socket.data.color;
    if (game.sockets[color] === socket.id && game.players[color]) {
      game.players[color].connected = false;
      io.to(game.code).emit('player:disconnected', { color, name: game.players[color].name });
      emitState(game);
    }
    const index = waitingPlayers.findIndex(entry => entry.socketId === socket.id);
    if (index >= 0) waitingPlayers.splice(index, 1);
  });
});

httpServer.listen(PORT, () => console.log(`Xadrez online disponível na porta ${PORT}`));
