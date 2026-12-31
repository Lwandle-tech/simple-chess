# Simple Chess

A clean, zero-dependency browser chess game built with plain HTML, CSS, and JavaScript — featuring three AI difficulty levels (**Easy**, **Medium**, and **Hard**).

## Features

- **Three AI difficulties**
  - **Easy** (`Depth 1`) — Casual play with occasional mistakes and higher randomness, ideal for learning.
  - **Medium** (`Depth 2`) — Balanced alpha-beta search using material and piece-square tables.
  - **Hard** (`Depth 3 + Q`) — Stronger alpha-beta search with capture quiescence extensions, MVV-LVA move ordering, and endgame king tables.
- **Complete chess rules**
  - Castling (kingside & queenside) with check/path validation
  - En passant captures
  - Pawn promotion (Queen, Rook, Bishop, or Knight picker)
  - Check, checkmate, stalemate, 50-move rule, threefold repetition, and insufficient material detection
- **Smooth gameplay**
  - Click-to-move and drag-and-drop
  - Play as **White** or **Black**
  - Flip board, undo turn, sound toggle (Web Audio API)
  - Move history in Standard Algebraic Notation (SAN), captured pieces, and material advantage
- **Zero dependencies & offline-ready** — Works directly from `index.html` or GitHub Pages with no build step.

## Run Locally

Open `index.html` directly in your browser, or serve the folder with any static server:

```bash
python3 -m http.server 8080
```

Then visit `http://localhost:8080`.

## Run Tests

Requires Node.js 18+:

```bash
node --test
```

## Deploy to GitHub Pages

1. Go to your repository **Settings → Pages**.
2. Under **Build and deployment**, select **Deploy from a branch**.
3. Choose the `main` branch and `/ (root)` folder, then click **Save**.

## Project Structure

```text
.
├── index.html              # Semantic page structure & controls
├── style.css               # Responsive styling and walnut/maple board theme
├── src/
│   ├── chess.js            # Complete chess rules engine (UMD: browser + Node.js)
│   ├── ai.js               # Easy / Medium / Hard minimax alpha-beta AI
│   ├── pieces.js           # Inline SVG Staunton-inspired chess pieces
│   └── app.js              # UI controller, drag-and-drop, Web Audio, history
├── tests/
│   └── engine.test.js      # Automated unit tests for rules and AI
└── .github/workflows/
    └── ci.yml              # GitHub Actions workflow running node --test
```

## License

MIT — see [LICENSE](LICENSE).
