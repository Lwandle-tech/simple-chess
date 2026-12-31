(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ChessEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WHITE = 'w';
  const BLACK = 'b';
  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const PROMOTION_PIECES = ['q', 'r', 'b', 'n'];

  function opponent(color) {
    return color === WHITE ? BLACK : WHITE;
  }

  function inBounds(r, c) {
    return r >= 0 && r < 8 && c >= 0 && c < 8;
  }

  function coordsToAlgebraic(r, c) {
    return FILES[c] + String(8 - r);
  }

  function algebraicToCoords(sq) {
    if (!sq || sq.length !== 2) return null;
    const c = FILES.indexOf(sq[0]);
    const r = 8 - parseInt(sq[1], 10);
    if (!inBounds(r, c)) return null;
    return { r, c };
  }

  function cloneBoard(board) {
    return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
  }

  function createEmptyBoard() {
    return Array.from({ length: 8 }, () => Array(8).fill(null));
  }

  function parseFen(fen) {
    const parts = fen.trim().split(/\s+/);
    const board = createEmptyBoard();
    const rows = parts[0].split('/');
    for (let r = 0; r < 8; r++) {
      let c = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') {
          c += parseInt(ch, 10);
        } else {
          const color = ch === ch.toUpperCase() ? WHITE : BLACK;
          board[r][c] = { color, type: ch.toLowerCase() };
          c++;
        }
      }
    }
    const turn = parts[1] === 'b' ? BLACK : WHITE;
    const castlingStr = parts[2] || '-';
    const castling = {
      wK: castlingStr.includes('K'),
      wQ: castlingStr.includes('Q'),
      bK: castlingStr.includes('k'),
      bQ: castlingStr.includes('q'),
    };
    const ep = parts[3] && parts[3] !== '-' ? algebraicToCoords(parts[3]) : null;
    const halfMoveClock = parts[4] ? parseInt(parts[4], 10) : 0;
    const fullMoveNumber = parts[5] ? parseInt(parts[5], 10) : 1;
    return { board, turn, castling, ep, halfMoveClock, fullMoveNumber };
  }

  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  class ChessGame {
    constructor(fen = START_FEN) {
      this.reset(fen);
    }

    reset(fen = START_FEN) {
      const parsed = parseFen(fen);
      this.board = parsed.board;
      this.turn = parsed.turn;
      this.castling = parsed.castling;
      this.ep = parsed.ep;
      this.halfMoveClock = parsed.halfMoveClock;
      this.fullMoveNumber = parsed.fullMoveNumber;
      this.history = [];
      this.captured = { w: [], b: [] };
      this.positionCounts = new Map();
      this._recordPosition();
    }

    clone() {
      const g = new ChessGame();
      g.board = cloneBoard(this.board);
      g.turn = this.turn;
      g.castling = { ...this.castling };
      g.ep = this.ep ? { ...this.ep } : null;
      g.halfMoveClock = this.halfMoveClock;
      g.fullMoveNumber = this.fullMoveNumber;
      g.history = this.history.slice();
      g.captured = { w: this.captured.w.slice(), b: this.captured.b.slice() };
      g.positionCounts = new Map(this.positionCounts);
      return g;
    }

    getPositionKey() {
      let rows = [];
      for (let r = 0; r < 8; r++) {
        let empty = 0;
        let line = '';
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p) {
            empty++;
          } else {
            if (empty > 0) {
              line += empty;
              empty = 0;
            }
            line += p.color === WHITE ? p.type.toUpperCase() : p.type;
          }
        }
        if (empty > 0) line += empty;
        rows.push(line);
      }
      const cStr =
        (this.castling.wK ? 'K' : '') +
        (this.castling.wQ ? 'Q' : '') +
        (this.castling.bK ? 'k' : '') +
        (this.castling.bQ ? 'q' : '') || '-';
      const epStr = this.ep ? coordsToAlgebraic(this.ep.r, this.ep.c) : '-';
      return `${rows.join('/')} ${this.turn} ${cStr} ${epStr}`;
    }

    toFen() {
      return `${this.getPositionKey()} ${this.halfMoveClock} ${this.fullMoveNumber}`;
    }

    _recordPosition() {
      const key = this.getPositionKey();
      this.positionCounts.set(key, (this.positionCounts.get(key) || 0) + 1);
    }

    _unrecordPosition() {
      const key = this.getPositionKey();
      const count = this.positionCounts.get(key) || 0;
      if (count <= 1) {
        this.positionCounts.delete(key);
      } else {
        this.positionCounts.set(key, count - 1);
      }
    }

    getPiece(r, c) {
      if (!inBounds(r, c)) return null;
      return this.board[r][c];
    }

    findKing(color) {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.color === color && p.type === 'k') {
            return { r, c };
          }
        }
      }
      return null;
    }

    isSquareAttacked(r, c, byColor) {
      // Pawns
      const pawnRow = byColor === WHITE ? r + 1 : r - 1;
      for (const dc of [-1, 1]) {
        const pc = c + dc;
        if (inBounds(pawnRow, pc)) {
          const p = this.board[pawnRow][pc];
          if (p && p.color === byColor && p.type === 'p') return true;
        }
      }

      // Knights
      const knightOffsets = [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1],
      ];
      for (const [dr, dc] of knightOffsets) {
        const nr = r + dr;
        const nc = c + dc;
        if (inBounds(nr, nc)) {
          const p = this.board[nr][nc];
          if (p && p.color === byColor && p.type === 'n') return true;
        }
      }

      // King
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (inBounds(nr, nc)) {
            const p = this.board[nr][nc];
            if (p && p.color === byColor && p.type === 'k') return true;
          }
        }
      }

      // Diagonals (Bishop / Queen)
      const diagDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
      for (const [dr, dc] of diagDirs) {
        let nr = r + dr;
        let nc = c + dc;
        while (inBounds(nr, nc)) {
          const p = this.board[nr][nc];
          if (p) {
            if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
            break;
          }
          nr += dr;
          nc += dc;
        }
      }

      // Orthogonals (Rook / Queen)
      const orthoDirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      for (const [dr, dc] of orthoDirs) {
        let nr = r + dr;
        let nc = c + dc;
        while (inBounds(nr, nc)) {
          const p = this.board[nr][nc];
          if (p) {
            if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
            break;
          }
          nr += dr;
          nc += dc;
        }
      }

      return false;
    }

    isInCheck(color = this.turn) {
      const king = this.findKing(color);
      if (!king) return false;
      return this.isSquareAttacked(king.r, king.c, opponent(color));
    }

    generatePseudoMoves(color = this.turn, opts = {}) {
      const onlyCaptures = Boolean(opts.onlyCaptures);
      const moves = [];
      const enemy = opponent(color);

      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const piece = this.board[r][c];
          if (!piece || piece.color !== color) continue;

          if (piece.type === 'p') {
            const dir = color === WHITE ? -1 : 1;
            const startRow = color === WHITE ? 6 : 1;
            const promoRow = color === WHITE ? 0 : 7;

            // Forward pushes
            const r1 = r + dir;
            if (inBounds(r1, c) && !this.board[r1][c]) {
              if (r1 === promoRow) {
                for (const promo of PROMOTION_PIECES) {
                  moves.push({
                    from: { r, c },
                    to: { r: r1, c },
                    piece: 'p',
                    color,
                    promotion: promo,
                  });
                }
              } else if (!onlyCaptures) {
                moves.push({ from: { r, c }, to: { r: r1, c }, piece: 'p', color });
                const r2 = r + 2 * dir;
                if (r === startRow && inBounds(r2, c) && !this.board[r2][c]) {
                  moves.push({
                    from: { r, c },
                    to: { r: r2, c },
                    piece: 'p',
                    color,
                    doublePush: true,
                  });
                }
              }
            }

            // Captures & en passant
            for (const dc of [-1, 1]) {
              const nc = c + dc;
              if (!inBounds(r1, nc)) continue;
              const target = this.board[r1][nc];
              if (target && target.color === enemy) {
                if (r1 === promoRow) {
                  for (const promo of PROMOTION_PIECES) {
                    moves.push({
                      from: { r, c },
                      to: { r: r1, c: nc },
                      piece: 'p',
                      color,
                      capture: target.type,
                      promotion: promo,
                    });
                  }
                } else {
                  moves.push({
                    from: { r, c },
                    to: { r: r1, c: nc },
                    piece: 'p',
                    color,
                    capture: target.type,
                  });
                }
              } else if (this.ep && this.ep.r === r1 && this.ep.c === nc) {
                moves.push({
                  from: { r, c },
                  to: { r: r1, c: nc },
                  piece: 'p',
                  color,
                  capture: 'p',
                  enPassant: true,
                });
              }
            }
          } else if (piece.type === 'n') {
            const offsets = [
              [-2, -1], [-2, 1], [-1, -2], [-1, 2],
              [1, -2], [1, 2], [2, -1], [2, 1],
            ];
            for (const [dr, dc] of offsets) {
              const nr = r + dr;
              const nc = c + dc;
              if (!inBounds(nr, nc)) continue;
              const target = this.board[nr][nc];
              if (target && target.color === color) continue;
              if (onlyCaptures && !target) continue;
              moves.push({
                from: { r, c },
                to: { r: nr, c: nc },
                piece: 'n',
                color,
                capture: target ? target.type : undefined,
              });
            }
          } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
            const dirs = [];
            if (piece.type === 'b' || piece.type === 'q') {
              dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
            }
            if (piece.type === 'r' || piece.type === 'q') {
              dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
            }
            for (const [dr, dc] of dirs) {
              let nr = r + dr;
              let nc = c + dc;
              while (inBounds(nr, nc)) {
                const target = this.board[nr][nc];
                if (!target) {
                  if (!onlyCaptures) {
                    moves.push({ from: { r, c }, to: { r: nr, c: nc }, piece: piece.type, color });
                  }
                } else {
                  if (target.color === enemy) {
                    moves.push({
                      from: { r, c },
                      to: { r: nr, c: nc },
                      piece: piece.type,
                      color,
                      capture: target.type,
                    });
                  }
                  break;
                }
                nr += dr;
                nc += dc;
              }
            }
          } else if (piece.type === 'k') {
            for (let dr = -1; dr <= 1; dr++) {
              for (let dc = -1; dc <= 1; dc++) {
                if (dr === 0 && dc === 0) continue;
                const nr = r + dr;
                const nc = c + dc;
                if (!inBounds(nr, nc)) continue;
                const target = this.board[nr][nc];
                if (target && target.color === color) continue;
                if (onlyCaptures && !target) continue;
                moves.push({
                  from: { r, c },
                  to: { r: nr, c: nc },
                  piece: 'k',
                  color,
                  capture: target ? target.type : undefined,
                });
              }
            }

            // Castling
            if (!onlyCaptures) {
              const homeRow = color === WHITE ? 7 : 0;
              if (r === homeRow && c === 4 && !this.isSquareAttacked(homeRow, 4, enemy)) {
                const canK = color === WHITE ? this.castling.wK : this.castling.bK;
                const canQ = color === WHITE ? this.castling.wQ : this.castling.bQ;
                if (
                  canK &&
                  !this.board[homeRow][5] &&
                  !this.board[homeRow][6] &&
                  this.board[homeRow][7] &&
                  this.board[homeRow][7].color === color &&
                  this.board[homeRow][7].type === 'r' &&
                  !this.isSquareAttacked(homeRow, 5, enemy) &&
                  !this.isSquareAttacked(homeRow, 6, enemy)
                ) {
                  moves.push({
                    from: { r: homeRow, c: 4 },
                    to: { r: homeRow, c: 6 },
                    piece: 'k',
                    color,
                    castle: 'K',
                  });
                }
                if (
                  canQ &&
                  !this.board[homeRow][3] &&
                  !this.board[homeRow][2] &&
                  !this.board[homeRow][1] &&
                  this.board[homeRow][0] &&
                  this.board[homeRow][0].color === color &&
                  this.board[homeRow][0].type === 'r' &&
                  !this.isSquareAttacked(homeRow, 3, enemy) &&
                  !this.isSquareAttacked(homeRow, 2, enemy)
                ) {
                  moves.push({
                    from: { r: homeRow, c: 4 },
                    to: { r: homeRow, c: 2 },
                    piece: 'k',
                    color,
                    castle: 'Q',
                  });
                }
              }
            }
          }
        }
      }

      return moves;
    }

    _applyRaw(move) {
      const { from, to } = move;
      const movingPiece = this.board[from.r][from.c];
      const undo = {
        move,
        movingPiece,
        capturedPiece: this.board[to.r][to.c],
        capturedCoords: { r: to.r, c: to.c },
        prevCastling: { ...this.castling },
        prevEp: this.ep ? { ...this.ep } : null,
        prevHalfMove: this.halfMoveClock,
        prevFullMove: this.fullMoveNumber,
        prevTurn: this.turn,
      };

      // Move piece
      this.board[from.r][from.c] = null;
      this.board[to.r][to.c] = move.promotion
        ? { color: movingPiece.color, type: move.promotion }
        : movingPiece;

      // En passant capture
      if (move.enPassant) {
        const capR = from.r;
        const capC = to.c;
        undo.capturedPiece = this.board[capR][capC];
        undo.capturedCoords = { r: capR, c: capC };
        this.board[capR][capC] = null;
      }

      // Castling rook move
      if (move.castle === 'K') {
        this.board[from.r][5] = this.board[from.r][7];
        this.board[from.r][7] = null;
      } else if (move.castle === 'Q') {
        this.board[from.r][3] = this.board[from.r][0];
        this.board[from.r][0] = null;
      }

      // Update castling rights
      if (movingPiece.type === 'k') {
        if (movingPiece.color === WHITE) {
          this.castling.wK = false;
          this.castling.wQ = false;
        } else {
          this.castling.bK = false;
          this.castling.bQ = false;
        }
      }
      if (from.r === 7 && from.c === 0) this.castling.wQ = false;
      if (from.r === 7 && from.c === 7) this.castling.wK = false;
      if (from.r === 0 && from.c === 0) this.castling.bQ = false;
      if (from.r === 0 && from.c === 7) this.castling.bK = false;
      if (to.r === 7 && to.c === 0) this.castling.wQ = false;
      if (to.r === 7 && to.c === 7) this.castling.wK = false;
      if (to.r === 0 && to.c === 0) this.castling.bQ = false;
      if (to.r === 0 && to.c === 7) this.castling.bK = false;

      // Update en passant square
      if (move.doublePush) {
        this.ep = { r: (from.r + to.r) / 2, c: from.c };
      } else {
        this.ep = null;
      }

      // Update clocks
      if (movingPiece.type === 'p' || undo.capturedPiece) {
        this.halfMoveClock = 0;
      } else {
        this.halfMoveClock++;
      }
      if (this.turn === BLACK) {
        this.fullMoveNumber++;
      }
      this.turn = opponent(this.turn);

      return undo;
    }

    _revertRaw(undo) {
      const { move, movingPiece, capturedPiece, capturedCoords } = undo;
      this.turn = undo.prevTurn;
      this.castling = undo.prevCastling;
      this.ep = undo.prevEp;
      this.halfMoveClock = undo.prevHalfMove;
      this.fullMoveNumber = undo.prevFullMove;

      this.board[move.from.r][move.from.c] = movingPiece;
      this.board[move.to.r][move.to.c] = null;

      if (capturedPiece) {
        this.board[capturedCoords.r][capturedCoords.c] = capturedPiece;
      }

      if (move.castle === 'K') {
        this.board[move.from.r][7] = this.board[move.from.r][5];
        this.board[move.from.r][5] = null;
      } else if (move.castle === 'Q') {
        this.board[move.from.r][0] = this.board[move.from.r][3];
        this.board[move.from.r][3] = null;
      }
    }

    getLegalMoves(color = this.turn, opts = {}) {
      const pseudo = this.generatePseudoMoves(color, opts);
      const legal = [];
      for (const m of pseudo) {
        const undo = this._applyRaw(m);
        const kingInCheck = this.isInCheck(color);
        this._revertRaw(undo);
        if (!kingInCheck) {
          legal.push(m);
        }
      }
      return legal;
    }

    getLegalMovesFrom(r, c) {
      const piece = this.getPiece(r, c);
      if (!piece || piece.color !== this.turn) return [];
      return this.getLegalMoves(this.turn).filter(
        (m) => m.from.r === r && m.from.c === c
      );
    }

    _formatSan(move, legalMovesBefore) {
      if (move.castle === 'K') return 'O-O';
      if (move.castle === 'Q') return 'O-O-O';

      let san = '';
      if (move.piece === 'p') {
        if (move.capture) {
          san += FILES[move.from.c] + 'x';
        }
      } else {
        san += move.piece.toUpperCase();
        // Disambiguation
        const ambiguous = legalMovesBefore.filter(
          (m) =>
            m.piece === move.piece &&
            m.to.r === move.to.r &&
            m.to.c === move.to.c &&
            (m.from.r !== move.from.r || m.from.c !== move.from.c)
        );
        if (ambiguous.length > 0) {
          const sameFile = ambiguous.some((m) => m.from.c === move.from.c);
          const sameRank = ambiguous.some((m) => m.from.r === move.from.r);
          if (!sameFile) {
            san += FILES[move.from.c];
          } else if (!sameRank) {
            san += String(8 - move.from.r);
          } else {
            san += coordsToAlgebraic(move.from.r, move.from.c);
          }
        }
        if (move.capture) san += 'x';
      }

      san += coordsToAlgebraic(move.to.r, move.to.c);
      if (move.promotion) {
        san += '=' + move.promotion.toUpperCase();
      }
      return san;
    }

    makeMove(moveInput) {
      const legalBefore = this.getLegalMoves(this.turn);
      const match = legalBefore.find(
        (m) =>
          m.from.r === moveInput.from.r &&
          m.from.c === moveInput.from.c &&
          m.to.r === moveInput.to.r &&
          m.to.c === moveInput.to.c &&
          (m.promotion || undefined) === (moveInput.promotion || (m.promotion ? 'q' : undefined))
      );
      if (!match) return null;

      let san = this._formatSan(match, legalBefore);
      const undo = this._applyRaw(match);
      this._recordPosition();

      if (undo.capturedPiece) {
        this.captured[match.color].push(undo.capturedPiece.type);
      }

      const inCheck = this.isInCheck(this.turn);
      const status = this.getStatus();
      if (status.state === 'checkmate') {
        san += '#';
      } else if (inCheck) {
        san += '+';
      }

      const record = {
        ...match,
        san,
        inCheck,
        undo,
      };
      this.history.push(record);
      return record;
    }

    undoMove() {
      if (this.history.length === 0) return null;
      const last = this.history.pop();
      this._unrecordPosition();
      if (last.undo.capturedPiece) {
        this.captured[last.color].pop();
      }
      this._revertRaw(last.undo);
      return last;
    }

    isInsufficientMaterial() {
      const pieces = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.type !== 'k') {
            pieces.push({ ...p, r, c });
          }
        }
      }
      if (pieces.length === 0) return true;
      if (pieces.length === 1) {
        return pieces[0].type === 'n' || pieces[0].type === 'b';
      }
      if (pieces.length === 2) {
        if (
          pieces[0].type === 'b' &&
          pieces[1].type === 'b' &&
          pieces[0].color !== pieces[1].color
        ) {
          const sq0 = (pieces[0].r + pieces[0].c) % 2;
          const sq1 = (pieces[1].r + pieces[1].c) % 2;
          return sq0 === sq1;
        }
      }
      return false;
    }

    getStatus() {
      const legal = this.getLegalMoves(this.turn);
      const inCheck = this.isInCheck(this.turn);

      if (legal.length === 0) {
        if (inCheck) {
          return {
            state: 'checkmate',
            winner: opponent(this.turn),
            inCheck: true,
            reason: 'Checkmate',
          };
        }
        return {
          state: 'stalemate',
          winner: null,
          inCheck: false,
          reason: 'Stalemate',
        };
      }

      if (this.halfMoveClock >= 100) {
        return {
          state: 'draw',
          winner: null,
          inCheck,
          reason: '50-move rule',
        };
      }

      const key = this.getPositionKey();
      if ((this.positionCounts.get(key) || 0) >= 3) {
        return {
          state: 'draw',
          winner: null,
          inCheck,
          reason: 'Threefold repetition',
        };
      }

      if (this.isInsufficientMaterial()) {
        return {
          state: 'draw',
          winner: null,
          inCheck,
          reason: 'Insufficient material',
        };
      }

      return {
        state: 'playing',
        winner: null,
        inCheck,
        reason: null,
      };
    }
  }

  return {
    WHITE,
    BLACK,
    FILES,
    PROMOTION_PIECES,
    START_FEN,
    opponent,
    inBounds,
    coordsToAlgebraic,
    algebraicToCoords,
    ChessGame,
  };
});
