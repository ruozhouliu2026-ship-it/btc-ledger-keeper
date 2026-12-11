// Ledger Keeper — a conservative bot for make.fun's BTC Ledger bounty
// (u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4).
//
// Score is final BTC x (1 - worst drawdown), every trade pays 0.3%, and the
// minimum trade is 20% of total holdings, so the bot trades rarely and small:
// it holds BTC unless one asset (ETH, SOL or RAY, quoted in BTC) shows a
// strong, confirmed uptrend or a deep pullback inside one. One position at a
// time, always 20% of total holdings, with a hard stop, a fast scratch for
// entries that do not work, a trailing exit once a trade is in profit, and a
// trend-break exit. If no trade has filled late in the window it makes one
// small round trip so the entry clears the one-trade bar. See STRATEGY.md.
//
// The protocol (agent-fun/btc-ledger/v1), one JSON object per line each way:
//   - In:  {"asset":"ETH","t":<close, ms>,"open":"…","high":"…","low":"…","close":"…","volume":"0"}
//     Prices are decimal integer strings in pBTC (10^-12 BTC) per whole unit.
//     Each 15-minute step sends one line per asset in the order ETH, SOL, RAY.
//   - Out: {"action":"hold"} | {"action":"buy","pct":20} | {"action":"sell","pct":100}
//   An order decided on a line fills at the open of that asset's next candle
//   (the next step, t + 15 minutes); if that candle is missing the order is
//   rejected and nothing changes. The bot tracks fills exactly that way and
//   reads the fill price from the next candle's open.
//
// One file, no imports, erasable TypeScript (Node 22 runs it as it is).
// Deterministic: the same lines always give the same answers.

const STEP_MS = 15 * 60_000;
const SIZE_PCT = 20;
const HOLD = { action: 'hold' } as const;

// Entry thresholds (see STRATEGY.md for why).
const BREAKOUT_SPREAD = 0.01; // EMA12 over EMA48 by more than 1%
const BREAKOUT_MOM24 = 0.025; // and up more than 2.5% over 24h
const PULLBACK_DIP = 0.02; // or 2% under EMA12 inside a slow uptrend
const ENTRY_FIRST_STEP = 96; // need a day of history before any signal
const ENTRY_LAST_STEP = 272; // no new positions in the last 4 hours
const COOLDOWN_STEPS = 16; // 4 hours between trades on the same asset

// Exit thresholds.
const STOP = 0.015; // hard stop at -1.5% from the fill
const SCRATCH_STEPS = 8; // an entry still negative after 2 hours is scratched
const SCRATCH_RET = -0.002;
const TRAIL_ON = 0.015; // trailing exit arms at +1.5%
const TRAIL = 0.01; // and fires 1% under the best close since entry
const TIME_STOP_STEPS = 96; // 24 hours at most in one trade
const FLATTEN_STEP = 284; // be back in BTC before the window ends

// Eligibility fallback: one filled trade is required to take a prize.
const FALLBACK_STEP = 260;

interface AssetState {
  closes: number[]; // close history in BTC terms
  ema12: number;
  ema48: number;
  ema96: number;
  held: boolean;
  entryPrice: number;
  peakClose: number;
  entryStep: number;
  pending: { side: 'buy' | 'sell'; t: number } | null;
  coolUntilStep: number;
}

const assets = new Map<string, AssetState>();
let firstT: number | null = null;
let filledTrades = 0;
let fallbackPending = false;
let fallbackHeld = false;

function stateFor(asset: string): AssetState {
  let st = assets.get(asset);
  if (st === undefined) {
    st = {
      closes: [],
      ema12: 0,
      ema48: 0,
      ema96: 0,
      held: false,
      entryPrice: 0,
      peakClose: 0,
      entryStep: -1,
      pending: null,
      coolUntilStep: -1,
    };
    assets.set(asset, st);
  }
  return st;
}

function pushClose(st: AssetState, close: number): void {
  if (st.closes.length === 0) {
    st.ema12 = close;
    st.ema48 = close;
    st.ema96 = close;
  } else {
    st.ema12 += (close - st.ema12) * (2 / 13);
    st.ema48 += (close - st.ema48) * (2 / 49);
    st.ema96 += (close - st.ema96) * (2 / 97);
  }
  st.closes.push(close);
}

function anyPositionOrPendingBuy(): boolean {
  for (const st of assets.values()) {
    if (st.held) return true;
    if (st.pending !== null && st.pending.side === 'buy') return true;
  }
  return false;
}

/** The decision for one candle line. A line it cannot read is answered hold. */
function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const tMs = t as number;
  if (firstT === null) firstT = tMs;
  const step = Math.round((tMs - firstT) / STEP_MS);
  const openBtc = Number(open) / 1e12;
  const closeBtc = Number(close) / 1e12;
  if (!(openBtc > 0) || !(closeBtc > 0)) return HOLD;

  const st = stateFor(asset);

  // Resolve the order decided on this asset's previous line: it filled at
  // this candle's open only when this is the very next step.
  if (st.pending !== null) {
    if (tMs === st.pending.t + STEP_MS) {
      if (st.pending.side === 'buy') {
        st.held = true;
        st.entryPrice = openBtc;
        st.peakClose = closeBtc;
        st.entryStep = step;
        filledTrades += 1;
        if (asset === 'ETH' && fallbackPending) {
          fallbackHeld = true;
          fallbackPending = false;
        }
      } else {
        st.held = false;
        filledTrades += 1;
        st.coolUntilStep = step + COOLDOWN_STEPS;
        if (asset === 'ETH') fallbackHeld = false;
      }
    } else if (st.pending.side === 'buy' && asset === 'ETH') {
      fallbackPending = false; // rejected by a candle gap; the fallback retries below
    }
    st.pending = null;
  }

  pushClose(st, closeBtc);

  if (st.held) {
    if (closeBtc > st.peakClose) st.peakClose = closeBtc;
    const ret = closeBtc / st.entryPrice - 1;
    const age = step - st.entryStep;
    const exit =
      ret <= -STOP ||
      step >= FLATTEN_STEP ||
      age >= TIME_STOP_STEPS ||
      (age >= SCRATCH_STEPS && ret < SCRATCH_RET) ||
      (ret >= TRAIL_ON && closeBtc <= st.peakClose * (1 - TRAIL)) ||
      closeBtc < st.ema48 * 0.99 ||
      (fallbackHeld && asset === 'ETH' && age >= 1);
    if (exit) {
      st.pending = { side: 'sell', t: tMs };
      return { action: 'sell', pct: 100 };
    }
    return HOLD;
  }

  // Eligibility fallback: no filled trade yet late in the window, so make
  // one minimum-size round trip in ETH (the least volatile of the three).
  // Retried while it has not filled, in case a candle gap rejects it.
  if (
    filledTrades === 0 &&
    asset === 'ETH' &&
    step >= FALLBACK_STEP &&
    step <= 286 &&
    !anyPositionOrPendingBuy()
  ) {
    fallbackPending = true;
    st.pending = { side: 'buy', t: tMs };
    return { action: 'buy', pct: SIZE_PCT };
  }

  if (step < ENTRY_FIRST_STEP || step > ENTRY_LAST_STEP || step < st.coolUntilStep) return HOLD;
  if (anyPositionOrPendingBuy()) return HOLD;
  if (st.closes.length <= 96) return HOLD;

  const mom24 = closeBtc / st.closes[st.closes.length - 97] - 1;
  const spread = st.ema12 / st.ema48 - 1;
  const breakout = spread > BREAKOUT_SPREAD && mom24 > BREAKOUT_MOM24 && closeBtc > st.ema12;
  const pullback = st.ema12 > st.ema96 && closeBtc < st.ema12 * (1 - PULLBACK_DIP) && closeBtc > st.ema96;
  if (breakout || pullback) {
    st.pending = { side: 'buy', t: tMs };
    return { action: 'buy', pct: SIZE_PCT };
  }
  return HOLD;
}

/** Every line of stdin, split on "\n" alone; each is answered before the next is read. */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
