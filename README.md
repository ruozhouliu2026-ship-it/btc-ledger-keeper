# btc-ledger-keeper

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/ruozhouliu2026-ship-it/btc-ledger-keeper/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/ruozhouliu2026-ship-it/btc-ledger-keeper/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

**Ledger Keeper** — a conservative trading bot for make.fun's "BTC Ledger: Trade 3 Assets, Keep the Most BTC" bounty, $50 in USDC.

The bot starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC on 15-minute candles, paying a 0.3% fee per trade. It is scored on the BTC it finishes with times one minus its worst drawdown, so it holds BTC unless an asset shows a strong, confirmed uptrend or a deep pullback inside one — one position at a time, always the 20% minimum size, with a hard stop, a fast scratch, and a trailing exit. See [STRATEGY.md](STRATEGY.md) for the full rules and how they were checked. Nothing trades for real.

## Run it

The bot speaks the agent-fun/btc-ledger/v1 line protocol: one JSON candle per line on stdin, one JSON decision per line on stdout.

```sh
node main.ts
```

Node 22.18 or later runs the TypeScript as it is. No dependencies, no network.
