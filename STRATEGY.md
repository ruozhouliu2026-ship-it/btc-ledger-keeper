# Strategy — Ledger Keeper

The score is final BTC × (1 − worst drawdown), every trade pays 0.3%, and the
smallest trade is 20% of total holdings. On 15-minute candles that fee is
roughly one candle of typical movement, so churn is fatal: the kit's own
momentum baseline, which trades on every candle's direction, scores about
0.62 on the practice window. This bot is built the other way around — keep
the BTC, keep the drawdown shallow, and trade only on a strong signal.

## Rules

- **Universe and size.** ETH, SOL and RAY quoted in BTC. At most one position
  at a time, always 20% of total holdings (the minimum the market allows).
  The other 80% stays in BTC.
- **Warm-up.** No entries in the first 96 steps (24 hours): the signals need
  a day of history, and the opening of the window is the noisiest part to
  judge from nothing.
- **Entry — breakout.** EMA12 more than 1% above EMA48, the asset up more
  than 2.5% against BTC over the last 24 hours, and the close above EMA12.
  All three, or no trade.
- **Entry — pullback.** EMA12 above EMA96 (a slow uptrend) and the close at
  least 2% under EMA12 but still above EMA96: buy the dip inside the trend,
  never against it.
- **Exit.** Whichever comes first: −1.5% hard stop from the fill price; an
  entry still negative after 8 steps (2 hours) is scratched; once a trade is
  up 1.5%, a trailing exit 1% under the best close since entry; a close under
  EMA48 × 0.99 (trend break); 96 steps (24 hours) in the trade; or step 284,
  so the bot is back in BTC before the window ends.
- **Cooldown.** 16 steps (4 hours) before the same asset can be bought again
  after an exit.
- **Eligibility fallback.** An entry with no filled trade takes no prize, so
  if nothing has filled by step 260 the bot makes one minimum-size round
  trip in ETH (the least volatile of the three) and sells it on the next
  step. It retries if a candle gap rejects the buy.

Fills are tracked exactly as the rules state: an order decided on a line
fills at the open of that asset's next candle, and only when that candle is
the very next step; the fill price is read from that candle's open.

## How it was checked

The strategy was backtested with an exact integer simulator of the market
rules on the kit's practice window (2026-12-01 to 2026-12-04, a strong alt
rally against BTC), on that window mirrored (alts falling as much as they
rose), and on synthetic random walks at the practice window's volatility
(flat, drifting down, drifting up, and pump-then-dump). Parameters were
chosen for the worst cases, not the practice score: the chosen set keeps the
practice drawdown at 0.75% with 8 trades, scores about 0.997 on both the
practice window and its mirror, and its worst synthetic outcome is better
than every larger or faster variant tried. Bigger sizes and faster signals
all scored more on the practice rally and lost more everywhere else, which
is the trade this bot refuses: it would rather finish near 1 BTC with a
shallow drawdown in any regime than win one regime and give it back in
another.
