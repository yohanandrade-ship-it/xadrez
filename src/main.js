import { io } from 'socket.io-client';
import { Chess } from 'chess.js';
import './style.css';

const socket = io({ autoConnect: true });
const app = document.querySelector('#app');
const pieces = { w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' }, b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' } };
let gameState = null;
let myColor = null;
let selected = null;
let legalTargets = [];
let flipped = false;
let resultNotice = '';
let rematchWaiting = false;
const getName = () => localStorage.getItem('chess-name') || 'Yohan';

function escapeHtml(text) { return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function showError(message) { const el = document.querySelector('#toast'); if (!el) return; el.textContent = message; el.classList.add('visible'); clearTimeout(showError.timer); showError.timer = setTimeout(() => el.classList.remove('visible'), 3200); }
function saveName() { const input = document.querySelector('#player-name'); if (!input) return; localStorage.setItem('chess-name', input.value.trim() || 'Yohan'); }

function home() {
  app.innerHTML = `<main class="home-shell"><header class="topbar"><a class="brand" href="#"><span class="brand-icon">♞</span><span>XADREZ <b>DO YOHAN</b></span></a><span class="online-pill"><i></i> ONLINE</span></header><section class="hero"><div class="hero-copy"><span class="eyebrow">JOGUE COM QUEM VOCÊ QUISER</span><h1>Uma partida.<br><em>Do seu jeito.</em></h1><p>Xadrez online em tempo real. Crie uma sala privada para desafiar alguém ou encontre um adversário.</p><div class="name-field"><label for="player-name">SEU NOME</label><input id="player-name" maxlength="20" value="${escapeHtml(getName())}" /></div><div class="actions"><button class="primary" id="create-room">Criar partida <span>↗</span></button><button class="secondary" id="find-match">Jogar agora <span>→</span></button></div><div class="join-row"><input id="room-code" maxlength="6" placeholder="CÓDIGO DA SALA" autocomplete="off"/><button id="join-room" aria-label="Entrar na sala">Entrar <span>→</span></button></div><small class="privacy">Salas privadas são compartilhadas por código. Sem cadastro.</small></div><div class="hero-board" aria-hidden="true"><div class="board-art">${['♜♞♝♛♚♝♞♜','♟♟♟♟♟♟♟♟','','','', '', '♙♙♙♙♙♙♙♙','♖♘♗♕♔♗♘♖'].map((row, r) => `<div class="art-row">${Array.from({ length: 8 }, (_, c) => `<div class="art-square ${(r+c)%2 ? 'dark' : ''}">${row ? row[c] || '' : ''}</div>`).join('')}</div>`).join('')}</div><div class="board-caption"><span>♟</span> A próxima jogada é sua.</div></div></section><footer>FEITO PARA JOGAR · <span>♞</span> · XADREZ DO YOHAN</footer><div id="toast" class="toast"></div></main>`;
  document.querySelector('#create-room').onclick = () => { saveName(); socket.emit('room:create', { name: getName() }); };
  document.querySelector('#find-match').onclick = () => { saveName(); socket.emit('match:find', { name: getName() }); };
  document.querySelector('#join-room').onclick = join;
  document.querySelector('#room-code').onkeydown = e => { if (e.key === 'Enter') join(); };
  document.querySelector('#room-code').oninput = e => e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  document.querySelector('#player-name').onkeydown = e => { if (e.key === 'Enter') saveName(); };
  function join() { const room = document.querySelector('#room-code').value.trim(); if (!room) return showError('Digite o código da sala.'); saveName(); socket.emit('room:join', { room, name: getName() }); }
}

function render() {
  if (!gameState) return home();
  const board = new Chess(gameState.fen);
  const files = flipped ? 'hgfedcba' : 'abcdefgh';
  const ranks = flipped ? '12345678' : '87654321';
  const checkedKing = board.isCheck() ? board.board().flat().find(p => p && p.type === 'k' && p.color === gameState.turn) : null;
  const squares = [];
  for (const rank of ranks) for (const file of files) {
    const square = file + rank;
    const piece = board.get(square);
    const last = gameState.history.at(-1);
    const isLast = last && (last.from === square || last.to === square);
    const isTarget = legalTargets.includes(square);
    const isCapture = isTarget && !!piece;
    const isChecked = checkedKing && checkedKing.square === square;
    squares.push(`<button class="square ${(file.charCodeAt(0)-97 + Number(rank))%2 ? 'light' : 'dark'} ${selected === square ? 'selected' : ''} ${isLast ? 'last-move' : ''} ${isChecked ? 'in-check' : ''}" data-square="${square}" aria-label="${square}${piece ? ` ${piece.color === 'w' ? 'branca' : 'preta'} ${piece.type}` : ''}">${piece ? `<span class="piece ${piece.color === 'w' ? 'white-piece' : 'black-piece'}">${pieces[piece.color][piece.type]}</span>` : ''}${isTarget ? `<span class="move-dot ${isCapture ? 'capture' : ''}"></span>` : ''}${!flipped && file === 'a' ? `<span class="coordinate rank-coordinate">${rank}</span>` : ''}${!flipped && rank === '1' ? `<span class="coordinate file-coordinate">${file}</span>` : ''}${flipped && file === 'h' ? `<span class="coordinate rank-coordinate">${rank}</span>` : ''}${flipped && rank === '8' ? `<span class="coordinate file-coordinate">${file}</span>` : ''}</button>`);
  }
  const currentTurn = gameState.turn === 'w' ? 'Brancas' : 'Pretas';
  const opponentColor = myColor === 'w' ? 'b' : 'w';
  const myPlayer = gameState.players[myColor] || { name: getName() };
  const opponent = gameState.players[opponentColor] || { name: 'Aguardando jogador…' };
  const waiting = !gameState.players[opponentColor];
  const gameOver = gameState.status !== 'playing';
  let status = waiting ? 'Aguardando adversário entrar na sala…' : (gameState.turn === myColor ? 'Sua vez de jogar' : 'Vez do adversário');
  if (gameState.status === 'check') status = gameState.turn === myColor ? 'Xeque — sua vez!' : 'Xeque no adversário';
  if (gameState.status === 'checkmate') status = `Xeque-mate · ${gameState.winner === myColor ? 'Você venceu!' : 'Você perdeu'}`;
  if (['stalemate', 'draw'].includes(gameState.status)) status = 'Partida empatada';
  app.innerHTML = `<main class="game-shell"><header class="game-header"><a class="brand" href="#" id="leave-game"><span class="brand-icon">♞</span><span>XADREZ <b>DO YOHAN</b></span></a><div class="room-label">SALA <strong>${gameState.room}</strong><button class="copy-code" id="copy-code" title="Copiar código">▢</button></div><button class="quiet-button" id="back-home">Sair</button></header><section class="play-layout"><div class="board-column"><div class="player-card ${gameState.turn === opponentColor && !gameOver ? 'active-turn' : ''}"><div class="avatar ${opponentColor}">${pieces[opponentColor].k}</div><div class="player-info"><strong>${escapeHtml(opponent.name)}</strong><small>${opponentColor === 'w' ? 'BRANCAS' : 'PRETAS'}${opponent.connected === false ? ' · desconectado' : ''}</small></div><div class="player-tag">${waiting ? '...' : '♟'}</div></div><div class="board ${gameOver ? 'board-ended' : ''}">${squares.join('')}</div><div class="player-card ${gameState.turn === myColor && !gameOver ? 'active-turn' : ''}"><div class="avatar ${myColor}">${pieces[myColor].k}</div><div class="player-info"><strong>${escapeHtml(myPlayer.name)} <span class="you-label">(você)</span></strong><small>${myColor === 'w' ? 'BRANCAS' : 'PRETAS'}</small></div><div class="player-tag">${gameState.turn === myColor && !gameOver ? '●' : '♟'}</div></div></div><aside class="side-panel"><div class="match-status"><span class="status-indicator ${gameOver ? 'finished' : ''}"></span><span>${status}</span></div><div class="moves-head"><span>JOGADAS</span><span>${gameState.history.length} lances</span></div><div class="move-list" id="move-list">${moveRows(gameState.history)}</div><div class="game-actions"><button id="flip-board"><span>⤾</span> Virar tabuleiro</button><button id="offer-draw" ${waiting || gameOver ? 'disabled' : ''}><span>＝</span> Oferecer empate</button><button id="resign" ${waiting || gameOver ? 'disabled' : ''}><span>⚑</span> Desistir</button></div><div class="share-box"><strong>Convide alguém para jogar</strong><p>Compartilhe o código desta sala.</p><button id="share-room">Copiar convite <span>↗</span></button></div>${gameOver || resultNotice ? `<div class="result-box"><strong>${resultNotice || status}</strong><button id="rematch">Jogar revanche ↻</button>${rematchWaiting ? '<small>Aguardando o adversário…</small>' : ''}</div>` : ''}</aside></section><div id="toast" class="toast"></div><div id="modal-root"></div></main>`;
  document.querySelector('#leave-game').onclick = e => { e.preventDefault(); gameState = null; myColor = null; selected = null; resultNotice = ''; home(); };
  document.querySelector('#back-home').onclick = () => { gameState = null; myColor = null; selected = null; resultNotice = ''; home(); };
  document.querySelector('#copy-code').onclick = () => copyText(gameState.room);
  document.querySelector('#share-room').onclick = () => copyText(`${location.origin} — Código da sala: ${gameState.room}`);
  document.querySelector('#flip-board').onclick = () => { flipped = !flipped; render(); };
  document.querySelector('#offer-draw').onclick = () => socket.emit('draw:offer');
  document.querySelector('#resign').onclick = () => { if (confirm('Tem certeza que deseja desistir da partida?')) socket.emit('game:resign'); };
  document.querySelector('#rematch')?.addEventListener('click', () => { rematchWaiting = true; socket.emit('game:rematch'); render(); });
  document.querySelectorAll('.square').forEach(button => button.onclick = () => clickSquare(button.dataset.square));
  const list = document.querySelector('#move-list'); list.scrollTop = list.scrollHeight;
  if (gameState.drawOffer && gameState.drawOffer !== myColor) showDrawModal();
}
function moveRows(history) {
  if (!history.length) return '<div class="empty-moves">As jogadas aparecerão aqui.</div>';
  let rows = ''; for (let i=0; i<history.length; i+=2) rows += `<div class="move-row"><span class="move-number">${Math.floor(i/2)+1}.</span><span>${history[i].san}</span><span>${history[i+1]?.san || ''}</span></div>`;
  return rows;
}
function clickSquare(square) {
  if (!gameState || gameState.turn !== myColor || gameState.status !== 'playing') return;
  const chess = new Chess(gameState.fen);
  const piece = chess.get(square);
  if (selected && legalTargets.includes(square)) {
    const moving = chess.get(selected);
    const promotion = moving?.type === 'p' && (square[1] === '8' || square[1] === '1');
    if (promotion) return showPromotion(selected, square);
    socket.emit('move:play', { from: selected, to: square }); selected = null; legalTargets = []; render(); return;
  }
  if (piece?.color === myColor) {
    selected = square; legalTargets = chess.moves({ square, verbose: true }).map(move => move.to);
  } else { selected = null; legalTargets = []; }
  render();
}
function showPromotion(from, to) {
  const modal = document.querySelector('#modal-root');
  modal.innerHTML = `<div class="modal-backdrop"><div class="modal"><h3>Promover peão</h3><p>Escolha a peça para a promoção.</p><div class="promotion-options">${['q','r','b','n'].map(type => `<button data-piece="${type}">${pieces[myColor][type]}</button>`).join('')}</div><button class="cancel-promotion">Cancelar</button></div></div>`;
  modal.querySelectorAll('[data-piece]').forEach(button => button.onclick = () => { socket.emit('move:play', { from, to, promotion: button.dataset.piece }); selected = null; legalTargets = []; modal.innerHTML = ''; });
  modal.querySelector('.cancel-promotion').onclick = () => { modal.innerHTML = ''; };
}
function showDrawModal() {
  const modal = document.querySelector('#modal-root'); if (modal.querySelector('.modal-backdrop')) return;
  modal.innerHTML = `<div class="modal-backdrop"><div class="modal"><h3>Proposta de empate</h3><p>O adversário está oferecendo empate.</p><div class="modal-actions"><button id="decline-draw">Recusar</button><button class="primary" id="accept-draw">Aceitar</button></div></div></div>`;
  modal.querySelector('#decline-draw').onclick = () => { socket.emit('draw:respond', { accept: false }); modal.innerHTML = ''; };
  modal.querySelector('#accept-draw').onclick = () => { socket.emit('draw:respond', { accept: true }); modal.innerHTML = ''; };
}
async function copyText(value) { try { await navigator.clipboard.writeText(value); showError('Copiado para a área de transferência!'); } catch { showError(value); } }

socket.on('room:joined', ({ room, color }) => { myColor = color; selected = null; legalTargets = []; resultNotice = ''; rematchWaiting = false; });
socket.on('game:state', state => { gameState = state; if (state.status === 'playing') resultNotice = ''; render(); });
socket.on('game:ended', ({ reason, resigned }) => { resultNotice = reason === 'agreement' ? 'Empate por acordo' : resigned === myColor ? 'Você desistiu da partida' : 'Seu adversário desistiu'; gameState.status = reason === 'agreement' ? 'draw' : 'checkmate'; rematchWaiting = false; render(); });
socket.on('game:rematch-waiting', () => { rematchWaiting = true; render(); });
socket.on('player:disconnected', ({ name }) => showError(`${name} desconectou.`));
socket.on('match:waiting', () => showError('Procurando adversário… compartilhe o código da sala para convidar alguém.'));
socket.on('app:error', showError);
socket.on('connect_error', () => showError('Não foi possível conectar ao servidor. Tente novamente.'));
home();
