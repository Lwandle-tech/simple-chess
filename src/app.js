(function () {
  'use strict';

  const { WHITE, BLACK, FILES, PROMOTION_PIECES, opponent, ChessGame } = window.ChessEngine;
  const { DIFFICULTY_CONFIGS, PIECE_VALUES, chooseMove } = window.ChessAI;
  const { getPieceSvg } = window.ChessPieces;

  // Game state
  const game = new ChessGame();
  let difficulty = 'medium';
  let playerColor = WHITE;
  let boardFlipped = false;
  let selectedSquare = null;
  let legalTargets = [];
  let pendingPromotion = null;
  let aiThinking = false;
  let aiTimer = null;
  let soundEnabled = true;
  let audioCtx = null;
  let overlayDismissed = false;

  // Drag state
  let dragState = null;

  // DOM references
  const boardEl = document.getElementById('chessboard');
  const statusBannerEl = document.getElementById('status-banner');
  const statusTextEl = document.getElementById('status-text');
  const thinkingBadgeEl = document.getElementById('thinking-badge');
  const difficultyMetaEl = document.getElementById('difficulty-meta');
  const difficultyDescEl = document.getElementById('difficulty-desc');
  const moveListEl = document.getElementById('move-list');
  const moveCountEl = document.getElementById('move-count');
  const historyScrollEl = document.getElementById('history-scroll');
  const btnUndo = document.getElementById('btn-undo');
  const btnNewGame = document.getElementById('btn-new-game');
  const btnFlip = document.getElementById('btn-flip');
  const btnSound = document.getElementById('btn-sound');
  const gameoverOverlay = document.getElementById('gameover-overlay');
  const gameoverTitle = document.getElementById('gameover-title');
  const gameoverSubtitle = document.getElementById('gameover-subtitle');
  const btnPlayAgain = document.getElementById('btn-play-again');
  const btnReviewBoard = document.getElementById('btn-review-board');
  const promotionOverlay = document.getElementById('promotion-overlay');
  const promoChoicesEl = document.getElementById('promo-choices');

  const topColorChip = document.getElementById('top-color-chip');
  const topPlayerName = document.getElementById('top-player-name');
  const topCapturedEl = document.getElementById('top-captured');
  const topAdvantageEl = document.getElementById('top-advantage');
  const bottomColorChip = document.getElementById('bottom-color-chip');
  const bottomPlayerName = document.getElementById('bottom-player-name');
  const bottomCapturedEl = document.getElementById('bottom-captured');
  const bottomAdvantageEl = document.getElementById('bottom-advantage');

  // Sound effects using Web Audio API (no external audio files needed)
  function playSound(kind) {
    if (!soundEnabled) return;
    try {
      if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        audioCtx = new AudioContextClass();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (kind === 'capture') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(85, now + 0.09);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.11);
      } else if (kind === 'check') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.setValueAtTime(660, now + 0.06);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.21);
      } else if (kind === 'gameover') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(392, now);
        osc.frequency.setValueAtTime(523.25, now + 0.12);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        osc.start(now);
        osc.stop(now + 0.38);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(310, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.06);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.start(now);
        osc.stop(now + 0.08);
      }
    } catch (_) {
      // Ignore audio errors on restricted devices
    }
  }

  function isPlayerTurn() {
    return game.turn === playerColor && !aiThinking && !pendingPromotion;
  }

  function cancelAiTimer() {
    if (aiTimer !== null) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
    aiThinking = false;
  }

  function clearSelection() {
    selectedSquare = null;
    legalTargets = [];
  }

  function selectSquare(r, c) {
    const moves = game.getLegalMovesFrom(r, c);
    if (moves.length === 0) {
      clearSelection();
      return false;
    }
    selectedSquare = { r, c };
    legalTargets = moves;
    return true;
  }

  function executeMove(move) {
    const record = game.makeMove(move);
    if (!record) return false;

    clearSelection();
    overlayDismissed = false;

    const status = game.getStatus();
    if (status.state !== 'playing') {
      playSound('gameover');
    } else if (status.inCheck) {
      playSound('check');
    } else if (record.capture) {
      playSound('capture');
    } else {
      playSound('move');
    }

    render();

    if (status.state === 'playing' && game.turn !== playerColor) {
      scheduleAiMove();
    }
    return true;
  }

  function tryPlayerMove(from, to) {
    const matching = game
      .getLegalMovesFrom(from.r, from.c)
      .filter((m) => m.to.r === to.r && m.to.c === to.c);

    if (matching.length === 0) return false;

    if (matching.some((m) => m.promotion)) {
      openPromotionModal(from, to);
      return true;
    }

    return executeMove(matching[0]);
  }

  function openPromotionModal(from, to) {
    pendingPromotion = { from, to };
    promoChoicesEl.innerHTML = '';
    for (const promo of PROMOTION_PIECES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'promo-btn';
      btn.setAttribute('aria-label', `Promote to ${promoName(promo)}`);
      btn.innerHTML = getPieceSvg(playerColor, promo);
      btn.addEventListener('click', () => {
        const chosen = pendingPromotion;
        pendingPromotion = null;
        promotionOverlay.hidden = true;
        if (chosen) {
          executeMove({ from: chosen.from, to: chosen.to, promotion: promo });
        }
      });
      promoChoicesEl.appendChild(btn);
    }
    promotionOverlay.hidden = false;
  }

  function promoName(type) {
    return { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[type] || 'Piece';
  }

  function scheduleAiMove() {
    cancelAiTimer();
    aiThinking = true;
    renderPlayerStrips();
    renderStatus();

    const delay = difficulty === 'hard' ? 180 : 260;
    aiTimer = setTimeout(() => {
      aiTimer = null;
      if (game.getStatus().state !== 'playing' || game.turn === playerColor) {
        aiThinking = false;
        render();
        return;
      }
      const move = chooseMove(game, difficulty);
      aiThinking = false;
      if (move) {
        executeMove(move);
      } else {
        render();
      }
    }, delay);
  }

  function startNewGame() {
    cancelAiTimer();
    pendingPromotion = null;
    promotionOverlay.hidden = true;
    overlayDismissed = false;
    clearSelection();
    game.reset();
    boardFlipped = playerColor === BLACK;
    render();
    if (game.turn !== playerColor) {
      scheduleAiMove();
    }
  }

  function undoLastTurn() {
    if (game.history.length === 0) return;
    cancelAiTimer();
    pendingPromotion = null;
    promotionOverlay.hidden = true;
    overlayDismissed = false;
    clearSelection();

    // If it's the player's turn and the AI moved last, undo both moves so player can replay
    if (game.turn === playerColor && game.history.length >= 2) {
      game.undoMove();
      game.undoMove();
    } else if (game.turn !== playerColor) {
      game.undoMove();
    } else {
      game.undoMove();
    }
    render();
  }

  function sortCaptured(list) {
    const order = { q: 0, r: 1, b: 2, n: 3, p: 4 };
    return list.slice().sort((a, b) => order[a] - order[b]);
  }

  function calcMaterial(color) {
    let total = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = game.board[r][c];
        if (p && p.color === color && p.type !== 'k') {
          total += PIECE_VALUES[p.type];
        }
      }
    }
    return total;
  }

  function renderPlayerStrips() {
    const topColor = boardFlipped ? WHITE : BLACK;
    const bottomColor = boardFlipped ? BLACK : WHITE;
    const diffLabel = DIFFICULTY_CONFIGS[difficulty].label;

    const wMat = calcMaterial(WHITE);
    const bMat = calcMaterial(BLACK);
    const diffPawns = Math.round((wMat - bMat) / 100);

    function fillStrip(color, chipEl, nameEl, capturedEl, advEl) {
      chipEl.className = `color-chip ${color === WHITE ? 'white' : 'black'}`;
      nameEl.textContent = color === playerColor ? 'You' : `AI (${diffLabel})`;

      const capturedList = sortCaptured(game.captured[color]);
      const enemyColor = opponent(color);
      capturedEl.innerHTML = capturedList.map((t) => getPieceSvg(enemyColor, t)).join('');

      const myAdv = color === WHITE ? diffPawns : -diffPawns;
      advEl.textContent = myAdv > 0 ? `+${myAdv}` : '';
    }

    fillStrip(topColor, topColorChip, topPlayerName, topCapturedEl, topAdvantageEl);
    fillStrip(bottomColor, bottomColorChip, bottomPlayerName, bottomCapturedEl, bottomAdvantageEl);

    const aiIsTop = topColor !== playerColor;
    thinkingBadgeEl.hidden = !aiThinking;
    const aiIdentityEl = aiIsTop ? topPlayerName.parentNode : bottomPlayerName.parentNode;
    if (thinkingBadgeEl.parentNode !== aiIdentityEl) {
      aiIdentityEl.appendChild(thinkingBadgeEl);
    }
  }

  function renderStatus() {
    const status = game.getStatus();
    statusBannerEl.classList.remove('check', 'gameover');

    if (status.state === 'checkmate') {
      statusBannerEl.classList.add('gameover');
      const winnerLabel = status.winner === playerColor ? 'You win!' : 'AI wins';
      statusTextEl.textContent = `Checkmate — ${winnerLabel}`;
      gameoverTitle.textContent = status.winner === playerColor ? 'Victory!' : 'Checkmate';
      gameoverSubtitle.textContent =
        status.winner === playerColor
          ? `You defeated the ${DIFFICULTY_CONFIGS[difficulty].label} AI.`
          : `The ${DIFFICULTY_CONFIGS[difficulty].label} AI won this game.`;
      gameoverOverlay.hidden = overlayDismissed;
    } else if (status.state === 'stalemate' || status.state === 'draw') {
      statusBannerEl.classList.add('gameover');
      statusTextEl.textContent = `Draw — ${status.reason}`;
      gameoverTitle.textContent = 'Draw';
      gameoverSubtitle.textContent = status.reason;
      gameoverOverlay.hidden = overlayDismissed;
    } else {
      gameoverOverlay.hidden = true;
      const sideLabel = game.turn === WHITE ? 'White' : 'Black';
      if (aiThinking) {
        statusTextEl.textContent = `AI (${DIFFICULTY_CONFIGS[difficulty].label}) is thinking…`;
      } else if (status.inCheck) {
        statusBannerEl.classList.add('check');
        statusTextEl.textContent = `${game.turn === playerColor ? 'You are' : 'AI is'} in check (${sideLabel})`;
      } else {
        statusTextEl.textContent =
          game.turn === playerColor ? `Your turn (${sideLabel})` : `AI's turn (${sideLabel})`;
      }
    }
  }

  function renderDifficultyUI() {
    const cfg = DIFFICULTY_CONFIGS[difficulty];
    difficultyMetaEl.textContent =
      difficulty === 'hard'
        ? `Depth ${cfg.depth} + Q`
        : `Depth ${cfg.depth}`;
    difficultyDescEl.textContent = cfg.description;

    document.querySelectorAll('[data-difficulty]').forEach((btn) => {
      const active = btn.dataset.difficulty === difficulty;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });

    document.querySelectorAll('[data-side]').forEach((btn) => {
      const active = btn.dataset.side === playerColor;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });
  }

  function renderHistory() {
    const total = game.history.length;
    moveCountEl.textContent = total === 1 ? '1 move' : `${total} moves`;
    btnUndo.disabled = total === 0 || (total === 1 && game.turn !== playerColor && aiThinking);

    if (total === 0) {
      moveListEl.innerHTML = '<tr class="empty-row"><td colspan="3">Make a move to start the game.</td></tr>';
      return;
    }

    const rows = [];
    for (let i = 0; i < total; i += 2) {
      const moveNo = i / 2 + 1;
      const whiteMove = game.history[i];
      const blackMove = game.history[i + 1];
      const wLatest = i === total - 1 ? ' latest' : '';
      const bLatest = i + 1 === total - 1 ? ' latest' : '';
      rows.push(
        `<tr>
          <td class="move-num">${moveNo}.</td>
          <td class="move-san${wLatest}">${whiteMove.san}</td>
          <td class="move-san${bLatest}">${blackMove ? blackMove.san : ''}</td>
        </tr>`
      );
    }
    moveListEl.innerHTML = rows.join('');
    historyScrollEl.scrollTop = historyScrollEl.scrollHeight;
  }

  function renderBoard() {
    const lastMove = game.history.length > 0 ? game.history[game.history.length - 1] : null;
    const status = game.getStatus();
    const checkedKing = status.inCheck ? game.findKing(game.turn) : null;

    boardEl.innerHTML = '';

    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = boardFlipped ? 7 - vr : vr;
        const c = boardFlipped ? 7 - vc : vc;

        const sq = document.createElement('div');
        const isLight = (r + c) % 2 === 0;
        sq.className = `square ${isLight ? 'light' : 'dark'}`;
        sq.dataset.r = String(r);
        sq.dataset.c = String(c);
        sq.setAttribute('role', 'gridcell');
        sq.setAttribute('aria-label', `${FILES[c]}${8 - r}`);

        if (lastMove && ((lastMove.from.r === r && lastMove.from.c === c) || (lastMove.to.r === r && lastMove.to.c === c))) {
          sq.classList.add('last-move');
        }
        if (selectedSquare && selectedSquare.r === r && selectedSquare.c === c) {
          sq.classList.add('selected');
        }
        if (checkedKing && checkedKing.r === r && checkedKing.c === c) {
          sq.classList.add('in-check');
        }

        const targetMove = legalTargets.find((m) => m.to.r === r && m.to.c === c);
        if (targetMove) {
          sq.classList.add(targetMove.capture ? 'legal-capture' : 'legal-empty');
          const dot = document.createElement('span');
          dot.className = 'move-indicator';
          sq.appendChild(dot);
        }

        // Coordinates along left rank and bottom file
        if (vc === 0) {
          const rankLabel = document.createElement('span');
          rankLabel.className = 'coord-rank';
          rankLabel.textContent = String(8 - r);
          sq.appendChild(rankLabel);
        }
        if (vr === 7) {
          const fileLabel = document.createElement('span');
          fileLabel.className = 'coord-file';
          fileLabel.textContent = FILES[c];
          sq.appendChild(fileLabel);
        }

        const piece = game.getPiece(r, c);
        if (piece) {
          const wrapper = document.createElement('div');
          wrapper.className = 'piece-wrapper';
          wrapper.innerHTML = getPieceSvg(piece.color, piece.type);
          wrapper.dataset.r = String(r);
          wrapper.dataset.c = String(c);
          sq.appendChild(wrapper);
        }

        boardEl.appendChild(sq);
      }
    }
  }

  function render() {
    renderBoard();
    renderPlayerStrips();
    renderStatus();
    renderDifficultyUI();
    renderHistory();
  }

  // Click and Pointer Drag-and-Drop handling
  function getSquareFromPoint(clientX, clientY) {
    const el = document.elementFromPoint(clientX, clientY);
    if (!el) return null;
    const sq = el.closest('.square');
    if (!sq) return null;
    return {
      r: parseInt(sq.dataset.r, 10),
      c: parseInt(sq.dataset.c, 10),
      el: sq,
    };
  }

  boardEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !isPlayerTurn() || game.getStatus().state !== 'playing') return;
    const sqEl = e.target.closest('.square');
    if (!sqEl) return;
    const r = parseInt(sqEl.dataset.r, 10);
    const c = parseInt(sqEl.dataset.c, 10);

    // If clicking a legal target square while a piece is already selected, move there
    if (selectedSquare && legalTargets.some((m) => m.to.r === r && m.to.c === c)) {
      tryPlayerMove(selectedSquare, { r, c });
      return;
    }

    const piece = game.getPiece(r, c);
    if (!piece || piece.color !== playerColor) {
      clearSelection();
      renderBoard();
      return;
    }

    // Begin selection & potential drag
    const alreadySelected = selectedSquare && selectedSquare.r === r && selectedSquare.c === c;
    selectSquare(r, c);
    renderBoard();

    const squareRect = sqEl.getBoundingClientRect();
    const wrapperEl = boardEl.querySelector(`.piece-wrapper[data-r="${r}"][data-c="${c}"]`);
    dragState = {
      from: { r, c },
      startX: e.clientX,
      startY: e.clientY,
      size: squareRect.width * 0.9,
      piece,
      wrapperEl,
      ghost: null,
      dragging: false,
      hoverEl: null,
      alreadySelected,
    };
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragState) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    if (!dragState.dragging && Math.hypot(dx, dy) > 5) {
      dragState.dragging = true;
      const ghost = document.createElement('div');
      ghost.className = 'drag-ghost';
      ghost.style.width = `${dragState.size}px`;
      ghost.style.height = `${dragState.size}px`;
      ghost.innerHTML = getPieceSvg(dragState.piece.color, dragState.piece.type);
      document.body.appendChild(ghost);
      dragState.ghost = ghost;
      if (dragState.wrapperEl) {
        dragState.wrapperEl.classList.add('dragging');
      }
    }

    if (dragState.dragging && dragState.ghost) {
      dragState.ghost.style.left = `${e.clientX}px`;
      dragState.ghost.style.top = `${e.clientY}px`;

      const hit = getSquareFromPoint(e.clientX, e.clientY);
      if (dragState.hoverEl && dragState.hoverEl !== (hit && hit.el)) {
        dragState.hoverEl.classList.remove('drag-over');
        dragState.hoverEl = null;
      }
      if (hit && !hit.el.classList.contains('drag-over')) {
        hit.el.classList.add('drag-over');
        dragState.hoverEl = hit.el;
      }
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (!dragState) return;
    const ds = dragState;
    dragState = null;

    if (ds.hoverEl) ds.hoverEl.classList.remove('drag-over');
    if (ds.ghost) ds.ghost.remove();
    if (ds.wrapperEl) ds.wrapperEl.classList.remove('dragging');

    if (ds.dragging) {
      const hit = getSquareFromPoint(e.clientX, e.clientY);
      if (hit && (hit.r !== ds.from.r || hit.c !== ds.from.c)) {
        const moved = tryPlayerMove(ds.from, { r: hit.r, c: hit.c });
        if (!moved) renderBoard();
      } else {
        renderBoard();
      }
    } else if (ds.alreadySelected) {
      clearSelection();
      renderBoard();
    }
  });

  // Control listeners
  document.querySelectorAll('[data-difficulty]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.difficulty;
      if (next === difficulty) return;
      difficulty = next;
      renderDifficultyUI();
      renderPlayerStrips();
      if (game.getStatus().state === 'playing' && aiThinking) {
        scheduleAiMove();
      } else {
        renderStatus();
      }
    });
  });

  document.querySelectorAll('[data-side]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const chosen = btn.dataset.side;
      if (chosen === playerColor) return;
      playerColor = chosen;
      startNewGame();
    });
  });

  btnNewGame.addEventListener('click', startNewGame);
  btnPlayAgain.addEventListener('click', startNewGame);
  btnReviewBoard.addEventListener('click', () => {
    overlayDismissed = true;
    gameoverOverlay.hidden = true;
  });
  btnUndo.addEventListener('click', undoLastTurn);
  btnFlip.addEventListener('click', () => {
    boardFlipped = !boardFlipped;
    renderBoard();
    renderPlayerStrips();
  });
  btnSound.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    btnSound.classList.toggle('muted', !soundEnabled);
    btnSound.setAttribute('aria-pressed', String(!soundEnabled));
  });

  // Initial render
  render();
})();
