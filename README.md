# PokerChess — Interpersonal Trainer

A local web application uniting **Physical-Deck-First No-Limit Texas Hold'em** (Heads-Up or 3–6 players) and **Digital Chess** around **interpersonal dynamics, opponent archetypes, and adaptive play**, featuring fast local algorithmic bots and optional live **DeepSeek** hybrid opponents.

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   npm --prefix client install
   ```

2. **(Optional) Configure DeepSeek API**
   Copy `.env.example` to `.env` in the project root and add your key:
   ```env
   DEEPSEEK_API_KEY=sk-...
   DEEPSEEK_BASE_URL=https://api.deepseek.com
   DEEPSEEK_MODEL=deepseek-chat
   PORT=3001
   ```
   Your API key stays strictly on the local Node backend and is never sent to the browser. Without a key, the app runs completely offline on the algorithmic archetype engines.

3. **Run dev servers (backend + frontend)**
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:3001`

## How Physical Deck Mode Works

1. Start a Poker Companion session (defaults to **Physical Deck Mode**).
2. Shuffle your real deck of cards, post blinds, and deal 2 hole cards to yourself.
3. Enter your hole cards using fast keyboard input (`As Kh`, `10d Jc`) or the 4×13 visual card picker.
4. AI opponents receive hidden virtual hole cards from the remaining 50 cards.
5. After each betting street, deal the physical Flop (3 cards), Turn (1 card), and River (1 card) and enter them.
6. **Zero-Info-Leak Collision Remapping:** If a real board card you deal happens to match a card in an AI opponent's hidden virtual hand, the server silently swaps that AI card for an unused card of the same rank (or closest available rank) so prior betting lines remain coherent without interrupting you or leaking hidden information.

## Interpersonal Archetypes

### Poker
- **The Bully (LAG Maniac)** — relentless sizing pressure and multi-street barrels.
- **The Nit (Tight-Passive Rock)** — protects stack, folds marginal holdings, raises only premiums.
- **The Station (Loose-Passive Caller)** — hates being bluffed; calls down wide.
- **The Trapper (Deceptive Slow-Player)** — disguises strong hands and springs polarized river raises.
- **The Tilter (Emotional Escalator)** — starts disciplined, unravels fast after bruised pride or big losses.

### Chess
- **The Attacker** — prioritizes king-side initiative, checks, and psychological pressure.
- **The Fortress** — prophylactic grinder waiting for your impatience.
- **The Swindler** — sets tempting tactical traps and hidden double-threats.
- **The Bully** — pushes pawns forward to cramp your position and shrink your choices.
- **The Tilter** — sharpens dangerously when down material or knocked off balance.

Use **Mystery Mode** in either game to hide opponent archetypes and test your live reads!

## Scripts

- `npm run dev` — start both backend (port 3001) and Vite frontend (port 5173)
- `npm test` — run Vitest unit tests
- `npm run typecheck` — strict TypeScript check on server and client
- `npm run build` — verify server types and build production frontend bundle
