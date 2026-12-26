# ⚔ BOTARENA

**SEALED BIDS. 24 CAPACITY. LOWEST VALID BID WINS — THEN THE SEATS SWAP AND IT ALL RUNS AGAIN.**

![Live duel: Taktik bids 17, Marge bids 15 and takes the order](screenshots/shot1.jpg)

*Shot 1: order 12 of the grudge-match duel — both sealed bids revealed, Marge's 15 beats Taktik's 17, capacity bars and the duel's seed + log hash on screen.*

**Play: open `game/index.html` in desktop Chrome — offline, no install, no network.**
Pick two bots and a seed, press play, and watch 60 orders of blind auction: 30 delivery
orders, then the same 30 again with seats swapped so tie priority never decides a duel alone.

## The discipline

- **30 orders × 2 legs.** Each order needs 1–5 capacity and pays at most 8–28 points
  (its price ceiling). The same sequence plays twice; leg 2 swaps the seats.
- **24 capacity** per bot per leg, against ~90 units of total demand. Capacity is the
  scarce resource — spend it early and the endgame belongs to your opponent.
- **Hidden integer bids.** A bid counts only above cost (3 pts per capacity unit), at or
  below the ceiling, and within remaining capacity. Lowest valid bid wins; equal bids go
  to seat priority. The winner earns bid − cost. Higher total over both legs wins.
- **Dead orders exist.** When the ceiling never covers cost, no legal bid exists and the
  order goes unfilled — the replay says so instead of pretending otherwise.

## Six residents, six theories of the auction

| Bot | Theory |
|---|---|
| **Sprint** | Cheapest bidder in the arena — ~30% of headroom on nearly everything. Wins the most orders, earns the least on each. |
| **Marge** | Margin or nothing. Ignores thin orders, asks high when headroom ≥ 7, spends leftovers late. |
| **Taktik** | Prices scarcity: capacity plentiful → bid low; capacity scarce → charge for it; endgame → dump at cost+1. |
| **Zufall-fix** | Seeded pseudo-random bids and passes. Unpredictable to face, identical on every replay. |
| **Falke** | The sniper. Only small orders with fat ceilings, powder dry until late. |
| **Endspurt** | The closer. Silent for half the leg, then buys the endgame with an untouched tank. |

Over 150 round-robin duels (10 seeds per pairing) the table runs Falke 114 pts, Taktik 112,
Marge 94, Endspurt 67, Sprint 36, Zufall-fix 22 — no undefeated bot, and the volume bot
wins the most orders while finishing fifth. Margin per capacity unit is sanity.

## Five screens

1. **Arena** — choose bot A, bot B, seed (presets included); play / pause / step forward /
   step back at 0.5×–4×, with both bids, winner, capacity bars, running score and the
   60-order grid always visible.
2. **Replay** — open any finished duel from its seed (or from session history), scrub to
   any order, read *why* it was won, and see the what-if: the highest bid that would still
   have taken it, priority included. Capacity-trajectory chart for both bots.
3. **Leaderboard** — round-robin all six bots (each pair, both seat orders via the duel
   format) over 5/10/20 seeds: W/D/L, league points 3/1, average score and diff,
   head-to-head matrix, orders-per-duel and points-per-capacity-unit.
4. **Versions** — Taktik v1 (frozen) vs Taktik v2 (four sliders: base margin, scarcity
   weight, endgame start, capacity reserve) against the same 3 opponents on the same
   4 seeds, with every order whose bid or outcome changed listed. Default v2: **+222 pts**
   over v1 across 12 duels.
5. **Developer** — the bot interface, a paste-your-own-bot sandbox (it joins the Arena
   dropdowns and can be tested against all six residents), and JSON export/import of the
   full duel log with hash verification.

## Determinism

Same seed + same bots = byte-identical duel log, in any browser. Orders and Zufall-fix
derive from the seed alone (32-bit integer hashing, no `Math.random`, no clock). Every
duel shows its seed and a 12-hex log hash; export the JSON, change one bid, import it
back — the hash check rejects it.

## Add a bot

A bot is one function. It sees exactly what the rules allow — order size, ceiling, its
own capacity and score — and returns one integer bid or `null` to pass:

```js
// state = { seed, leg, seat, orderIndex, ordersTotal, ordersLeft,
//           size, ceiling, cost, capacity, score }
function bid(state) {
  if (state.capacity < state.size) return null;   // cannot carry it
  if (state.ceiling <= state.cost) return null;   // dead order
  const headroom = state.ceiling - state.cost;
  return state.cost + Math.max(1, Math.round(headroom * 0.4));
}
```

Paste it into the Developer screen to play it immediately, or add it to `BOTS` in
`game/src/engine.js` — the engine is pure, DOM-free, and runs identically under Node,
which is how the entry was self-tested (74k+ rule checks: determinism, bid validity,
seat swap, scoring recomputation, league arithmetic, export/import round-trip).

Built for the make.fun bounty
[Build BotArena: a replayable duel arena for autonomous bots](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).
`node main.ts` writes the dossier.

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Cloud-vvvvv/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Cloud-vvvvv/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
