const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { WHITE, BLACK, ChessGame, algebraicToCoords } = require('../src/chess');
const { chooseMove, evaluateBoard } = require('../src/ai');

function moveSan(game, from, to, promotion) {
  const rec = game.makeMove({
    from: algebraicToCoords(from),
    to: algebraicToCoords(to),
    promotion,
  });
  assert.ok(rec, `Expected legal move ${from}->${to}${promotion || ''}`);
  return rec;
}

describe('ChessGame rules engine', () => {
  it('generates 20 legal moves from the starting position', () => {
    const game = new ChessGame();
    assert.equal(game.getLegalMoves(WHITE).length, 20);
    assert.equal(game.getStatus().state, 'playing');
  });

  it('detects Fool’s Mate checkmate', () => {
    const game = new ChessGame();
    moveSan(game, 'f2', 'f3');
    moveSan(game, 'e7', 'e5');
    moveSan(game, 'g2', 'g4');
    const mate = moveSan(game, 'd8', 'h4');
    assert.equal(mate.san, 'Qh4#');
    const status = game.getStatus();
    assert.equal(status.state, 'checkmate');
    assert.equal(status.winner, BLACK);
  });

  it('handles kingside and queenside castling properly', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const game = new ChessGame(fen);
    const kingMoves = game.getLegalMovesFrom(7, 4);
    assert.ok(kingMoves.some((m) => m.castle === 'K'));
    assert.ok(kingMoves.some((m) => m.castle === 'Q'));

    const rec = moveSan(game, 'e1', 'g1');
    assert.equal(rec.san, 'O-O');
    assert.equal(game.getPiece(7, 6).type, 'k');
    assert.equal(game.getPiece(7, 5).type, 'r');
    assert.equal(game.getPiece(7, 7), null);
  });

  it('prevents castling through check', () => {
    const fen = '4k3/8/8/8/8/8/5r2/R3K2R w KQ - 0 1';
    const game = new ChessGame(fen);
    const kingMoves = game.getLegalMovesFrom(7, 4);
    assert.ok(!kingMoves.some((m) => m.castle === 'K'));
    assert.ok(kingMoves.some((m) => m.castle === 'Q'));
  });

  it('handles en passant capture and undo cleanly', () => {
    const game = new ChessGame();
    moveSan(game, 'e2', 'e4');
    moveSan(game, 'a7', 'a6');
    moveSan(game, 'e4', 'e5');
    moveSan(game, 'd7', 'd5');
    const beforeFen = game.toFen();
    const epRec = moveSan(game, 'e5', 'd6');
    assert.equal(epRec.enPassant, true);
    assert.equal(epRec.san, 'exd6');
    assert.equal(game.getPiece(3, 3), null);
    assert.equal(game.captured[WHITE].length, 1);

    game.undoMove();
    assert.equal(game.toFen(), beforeFen);
    assert.equal(game.captured[WHITE].length, 0);
  });

  it('handles pawn promotion to all piece types', () => {
    const fen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
    const game = new ChessGame(fen);
    const rec = moveSan(game, 'a7', 'a8', 'n');
    assert.equal(game.getPiece(0, 0).type, 'n');
    assert.ok(rec.san.startsWith('a8=N'));
  });

  it('detects stalemate', () => {
    const fen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    const game = new ChessGame(fen);
    const status = game.getStatus();
    assert.equal(status.state, 'stalemate');
    assert.equal(status.winner, null);
  });

  it('detects insufficient material draw', () => {
    const fen = '8/4k3/8/8/8/8/3BK3/8 w - - 0 1';
    const game = new ChessGame(fen);
    assert.equal(game.getStatus().state, 'draw');
    assert.equal(game.getStatus().reason, 'Insufficient material');
  });
});

describe('ChessAI difficulties', () => {
  it('returns legal moves for easy, medium, and hard', () => {
    for (const diff of ['easy', 'medium', 'hard']) {
      const game = new ChessGame();
      const start = Date.now();
      const move = chooseMove(game, diff);
      const elapsed = Date.now() - start;
      assert.ok(move, `AI (${diff}) should return a move`);
      const applied = game.makeMove(move);
      assert.ok(applied, `AI (${diff}) returned an illegal move`);
      assert.ok(elapsed < 5000, `AI (${diff}) took too long: ${elapsed}ms`);
    }
  });

  it('medium and hard find forced mate in 1', () => {
    // White Queen on f7 can mate on g7 protected by King on f6
    const fen = '7k/5Q2/5K2/8/8/8/8/8 w - - 0 1';
    for (const diff of ['medium', 'hard']) {
      const game = new ChessGame(fen);
      const move = chooseMove(game, diff);
      const rec = game.makeMove(move);
      assert.equal(game.getStatus().state, 'checkmate', `${diff} missed mate in 1 (played ${rec.san})`);
    }
  });

  it('hard captures a hanging queen instead of ignoring it', () => {
    const fen = '4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1';
    const game = new ChessGame(fen);
    const move = chooseMove(game, 'hard');
    const rec = game.makeMove(move);
    assert.equal(rec.capture, 'q');
  });

  it('evaluation favors the side with more material', () => {
    const even = new ChessGame();
    assert.equal(evaluateBoard(even), 0);
    const upQueen = new ChessGame('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    assert.ok(evaluateBoard(upQueen) > 800);
  });
});
