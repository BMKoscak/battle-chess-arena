// Alpha-beta chess AI running off the main thread.
import { Chess } from 'chess.js';

const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATE = 100000;

function evaluate(g) {
  const b = g.board();
  let s = 0;
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = b[r][f];
      if (!p) continue;
      let v = VAL[p.type];
      const center = (3.5 - Math.abs(f - 3.5)) + (3.5 - Math.abs(r - 3.5));
      if (p.type === 'p') {
        const adv = p.color === 'w' ? 6 - r : r - 1;
        v += adv * adv * 3 + (f >= 2 && f <= 5 ? adv * 4 : 0);
      } else if (p.type === 'n' || p.type === 'b') {
        v += center * 7;
      } else if (p.type === 'r') {
        v += center * 2;
      } else if (p.type === 'q') {
        v += center * 2;
      } else if (p.type === 'k') {
        const home = p.color === 'w' ? r === 7 : r === 0;
        v += home ? 18 : -8;
      }
      s += p.color === 'w' ? v : -v;
    }
  }
  return g.turn() === 'w' ? s : -s;
}

function movePriority(m) {
  let s = 0;
  if (m.captured) s += 10 * VAL[m.captured] - VAL[m.piece] / 10 + 1000;
  if (m.promotion) s += 850 + VAL[m.promotion];
  if (m.san && m.san.includes('+')) s += 45;
  return s;
}

function order(moves) {
  return moves.sort((a, b) => movePriority(b) - movePriority(a));
}

function quiesce(g, alpha, beta, depth) {
  const stand = evaluate(g);
  if (depth <= 0) return stand;
  if (stand >= beta) return beta;
  if (stand > alpha) alpha = stand;
  const caps = order(g.moves({ verbose: true }).filter((m) => m.captured));
  for (const m of caps) {
    g.move(m);
    const sc = -quiesce(g, -beta, -alpha, depth - 1);
    g.undo();
    if (sc >= beta) return beta;
    if (sc > alpha) alpha = sc;
  }
  return alpha;
}

function negamax(g, depth, alpha, beta, ply) {
  const moves = g.moves({ verbose: true });
  if (moves.length === 0) return g.inCheck() ? -MATE + ply : 0;
  if (g.isDraw()) return 0;
  if (depth === 0) return quiesce(g, alpha, beta, 2);
  for (const m of order(moves)) {
    g.move(m);
    const sc = -negamax(g, depth - 1, -beta, -alpha, ply + 1);
    g.undo();
    if (sc >= beta) return beta;
    if (sc > alpha) alpha = sc;
  }
  return alpha;
}

self.onmessage = (e) => {
  const { fen, depth = 2 } = e.data;
  const g = new Chess(fen);
  const moves = order(g.moves({ verbose: true }));
  if (moves.length === 0) {
    self.postMessage(null);
    return;
  }
  const scored = [];
  let alpha = -MATE * 2;
  const beta = MATE * 2;
  for (const m of moves) {
    g.move(m);
    // Keep window slightly open around best score for slight variety without slowing Hard search
    const searchAlpha = scored.length === 0 ? -beta : Math.max(-beta, alpha - 14);
    const sc = -negamax(g, depth - 1, -beta, -searchAlpha, 1);
    g.undo();
    scored.push({ m, sc });
    if (sc > alpha) alpha = sc;
  }
  scored.sort((a, b) => b.sc - a.sc);
  const topThreshold = scored[0].sc - 12;
  const candidates = scored.filter((x) => x.sc >= topThreshold).slice(0, 3);
  const pick = candidates[Math.floor(Math.random() * candidates.length)].m;
  self.postMessage({ from: pick.from, to: pick.to, promotion: pick.promotion });
};
