(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./chess'));
  } else {
    root.ChessAI = factory(root.ChessEngine);
  }
})(typeof self !== 'undefined' ? self : this, function (ChessEngine) {
  'use strict';

  const { WHITE, BLACK } = ChessEngine;

  const PIECE_VALUES = {
    p: 100,
    n: 320,
    b: 330,
    r: 500,
    q: 900,
    k: 20000,
  };

  // Piece-square tables from White's perspective (row 0 = rank 8, row 7 = rank 1)
  const PST = {
    p: [
      [0,  0,  0,  0,  0,  0,  0,  0],
      [50, 50, 50, 50, 50, 50, 50, 50],
      [10, 10, 20, 30, 30, 20, 10, 10],
      [5,  5, 10, 25, 25, 10,  5,  5],
      [0,  0,  0, 20, 20,  0,  0,  0],
      [5, -5,-10,  0,  0,-10, -5,  5],
      [5, 10, 10,-20,-20, 10, 10,  5],
      [0,  0,  0,  0,  0,  0,  0,  0],
    ],
    n: [
      [-50,-40,-30,-30,-30,-30,-40,-50],
      [-40,-20,  0,  0,  0,  0,-20,-40],
      [-30,  0, 10, 15, 15, 10,  0,-30],
      [-30,  5, 15, 20, 20, 15,  5,-30],
      [-30,  0, 15, 20, 20, 15,  0,-30],
      [-30,  5, 10, 15, 15, 10,  5,-30],
      [-40,-20,  0,  5,  5,  0,-20,-40],
      [-50,-40,-30,-30,-30,-30,-40,-50],
    ],
    b: [
      [-20,-10,-10,-10,-10,-10,-10,-20],
      [-10,  0,  0,  0,  0,  0,  0,-10],
      [-10,  0,  5, 10, 10,  5,  0,-10],
      [-10,  5,  5, 10, 10,  5,  5,-10],
      [-10,  0, 10, 10, 10, 10,  0,-10],
      [-10, 10, 10, 10, 10, 10, 10,-10],
      [-10,  5,  0,  0,  0,  0,  5,-10],
      [-20,-10,-10,-10,-10,-10,-10,-20],
    ],
    r: [
      [0,  0,  0,  0,  0,  0,  0,  0],
      [5, 10, 10, 10, 10, 10, 10,  5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [0,  0,  0,  5,  5,  0,  0,  0],
    ],
    q: [
      [-20,-10,-10, -5, -5,-10,-10,-20],
      [-10,  0,  0,  0,  0,  0,  0,-10],
      [-10,  0,  5,  5,  5,  5,  0,-10],
      [-5,  0,  5,  5,  5,  5,  0, -5],
      [0,  0,  5,  5,  5,  5,  0, -5],
      [-10,  5,  5,  5,  5,  5,  0,-10],
      [-10,  0,  5,  0,  0,  0,  0,-10],
      [-20,-10,-10, -5, -5,-10,-10,-20],
    ],
    kMid: [
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-20,-30,-30,-40,-40,-30,-30,-20],
      [-10,-20,-20,-20,-20,-20,-20,-10],
      [20, 20,  0,  0,  0,  0, 20, 20],
      [20, 30, 10,  0,  0, 10, 30, 20],
    ],
    kEnd: [
      [-50,-40,-30,-20,-20,-30,-40,-50],
      [-30,-20,-10,  0,  0,-10,-20,-30],
      [-30,-10, 20, 30, 30, 20,-10,-30],
      [-30,-10, 30, 40, 40, 30,-10,-30],
      [-30,-10, 30, 40, 40, 30,-10,-30],
      [-30,-10, 20, 30, 30, 20,-10,-30],
      [-30,-30,  0,  0,  0,  0,-30,-30],
      [-50,-30,-30,-30,-30,-30,-30,-50],
    ],
  };

  function isEndgame(board) {
    let nonPawnMaterial = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (p && p.type !== 'k' && p.type !== 'p') {
          nonPawnMaterial += PIECE_VALUES[p.type];
        }
      }
    }
    return nonPawnMaterial <= 2600;
  }

  // Evaluation always returned from White's perspective (+good for White, -good for Black)
  function evaluateBoard(game, options = {}) {
    const usePst = options.usePst !== false;
    const endgame = usePst ? isEndgame(game.board) : false;
    let score = 0;
    let wBishops = 0;
    let bBishops = 0;

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = game.board[r][c];
        if (!p) continue;
        const val = PIECE_VALUES[p.type];
        let positional = 0;
        if (usePst) {
          const table = p.type === 'k' ? (endgame ? PST.kEnd : PST.kMid) : PST[p.type];
          const tableRow = p.color === WHITE ? r : 7 - r;
          positional = table[tableRow][c];
        }
        if (p.type === 'b') {
          if (p.color === WHITE) wBishops++;
          else bBishops++;
        }
        const total = val + positional;
        score += p.color === WHITE ? total : -total;
      }
    }

    if (usePst) {
      if (wBishops >= 2) score += 30;
      if (bBishops >= 2) score -= 30;
    }

    return score;
  }

  function orderMoves(moves) {
    return moves.slice().sort((a, b) => scoreMoveHeuristic(b) - scoreMoveHeuristic(a));
  }

  function scoreMoveHeuristic(move) {
    let s = 0;
    if (move.capture) {
      s += 10 * PIECE_VALUES[move.capture] - PIECE_VALUES[move.piece];
    }
    if (move.promotion) {
      s += PIECE_VALUES[move.promotion] * 2;
    }
    if (move.castle) {
      s += 60;
    }
    return s;
  }

  const MATE_SCORE = 100000;

  function quiescence(game, alpha, beta, maximizing, qDepth) {
    const standPat = evaluateBoard(game, { usePst: true });
    if (qDepth <= 0) return standPat;

    if (maximizing) {
      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;
    } else {
      if (standPat <= alpha) return alpha;
      if (standPat < beta) beta = standPat;
    }

    const captures = orderMoves(game.getLegalMoves(game.turn, { onlyCaptures: true }));
    for (const move of captures) {
      const undo = game._applyRaw(move);
      const score = quiescence(game, alpha, beta, !maximizing, qDepth - 1);
      game._revertRaw(undo);

      if (maximizing) {
        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      } else {
        if (score <= alpha) return alpha;
        if (score < beta) beta = score;
      }
    }
    return maximizing ? alpha : beta;
  }

  function minimax(game, depth, alpha, beta, maximizing, config) {
    const moves = game.getLegalMoves(game.turn);
    if (moves.length === 0) {
      if (game.isInCheck(game.turn)) {
        // Prefer faster mates and delay getting mated
        return maximizing ? -MATE_SCORE - depth : MATE_SCORE + depth;
      }
      return 0; // stalemate
    }

    if (game.halfMoveClock >= 100 || game.isInsufficientMaterial()) {
      return 0;
    }

    if (depth === 0) {
      if (config.quiescenceDepth > 0) {
        return quiescence(game, alpha, beta, maximizing, config.quiescenceDepth);
      }
      return evaluateBoard(game, { usePst: config.usePst });
    }

    const ordered = orderMoves(moves);

    if (maximizing) {
      let best = -Infinity;
      for (const move of ordered) {
        const undo = game._applyRaw(move);
        const val = minimax(game, depth - 1, alpha, beta, false, config);
        game._revertRaw(undo);
        if (val > best) best = val;
        if (val > alpha) alpha = val;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const move of ordered) {
        const undo = game._applyRaw(move);
        const val = minimax(game, depth - 1, alpha, beta, true, config);
        game._revertRaw(undo);
        if (val < best) best = val;
        if (val < beta) beta = val;
        if (beta <= alpha) break;
      }
      return best;
    }
  }

  const DIFFICULTY_CONFIGS = {
    easy: {
      label: 'Easy',
      description: 'Casual play with frequent mistakes — great for learning.',
      depth: 1,
      quiescenceDepth: 0,
      usePst: false,
      randomness: 260,
      blunderChance: 0.35,
    },
    medium: {
      label: 'Medium',
      description: 'Balanced tactical play looking two moves ahead.',
      depth: 2,
      quiescenceDepth: 0,
      usePst: true,
      randomness: 35,
      blunderChance: 0.05,
    },
    hard: {
      label: 'Hard',
      description: 'Strong alpha-beta search with capture extensions.',
      depth: 3,
      quiescenceDepth: 2,
      usePst: true,
      randomness: 8,
      blunderChance: 0,
    },
  };

  function chooseMove(game, difficulty = 'medium') {
    const config = DIFFICULTY_CONFIGS[difficulty] || DIFFICULTY_CONFIGS.medium;
    const legalMoves = game.getLegalMoves(game.turn);
    if (legalMoves.length === 0) return null;
    if (legalMoves.length === 1) return legalMoves[0];

    // Easy mode occasionally plays a purely random legal move
    if (config.blunderChance > 0 && Math.random() < config.blunderChance) {
      return legalMoves[Math.floor(Math.random() * legalMoves.length)];
    }

    const work = game.clone();
    const maximizing = work.turn === WHITE;
    const ordered = orderMoves(legalMoves);

    let bestMove = ordered[0];
    let bestScore = maximizing ? -Infinity : Infinity;
    let alpha = -Infinity;
    let beta = Infinity;

    const scoredMoves = [];

    for (const move of ordered) {
      const undo = work._applyRaw(move);
      let score = minimax(work, config.depth - 1, alpha, beta, !maximizing, config);
      work._revertRaw(undo);

      // Avoid immediate threefold draw if we are clearly ahead
      const jitter = config.randomness > 0 ? (Math.random() * 2 - 1) * config.randomness : 0;
      const adjusted = score + jitter;
      scoredMoves.push({ move, score, adjusted });

      if (maximizing) {
        if (adjusted > bestScore) {
          bestScore = adjusted;
          bestMove = move;
        }
        if (score > alpha && config.randomness === 0) alpha = score;
      } else {
        if (adjusted < bestScore) {
          bestScore = adjusted;
          bestMove = move;
        }
        if (score < beta && config.randomness === 0) beta = score;
      }
    }

    // Double check forced mate is never jittered away on medium/hard, and pick the fastest mate
    if (difficulty !== 'easy') {
      const mateMoves = scoredMoves.filter((entry) =>
        maximizing ? entry.score >= MATE_SCORE - 10 : entry.score <= -MATE_SCORE + 10
      );
      if (mateMoves.length > 0) {
        mateMoves.sort((a, b) => (maximizing ? b.score - a.score : a.score - b.score));
        return mateMoves[0].move;
      }
    }

    return bestMove;
  }

  return {
    PIECE_VALUES,
    DIFFICULTY_CONFIGS,
    evaluateBoard,
    chooseMove,
  };
});
