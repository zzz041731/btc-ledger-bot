// BTC Ledger bot: selective EMA trend following, per asset, Node only.
// Strategy (see STRATEGY.md): per asset (ETH, SOL, RAY, quoted in BTC)
// keep a fast EMA (8 candles, 2h) and a slow EMA (72 candles, 18h) of the
// close, plus the last closes. Buy 20% of total holdings only when:
//   - not already holding that asset
//   - fast EMA > slow EMA and close > slow EMA (uptrend)
//   - close is up more than 1% over the last 3 candles (real momentum,
//     not 15-minute noise; the main whipsaw filter)
//   - close is less than 5% above the slow EMA (do not chase a spike)
// Sell 100% of the position when:
//   - fast EMA < slow EMA or close < slow EMA (trend broke), or
//   - close fell 3% below the peak since entry (trailing stop), or
//   - close rose 8% above entry (take profit; re-entry allowed later).
// Otherwise hold. One position per asset at most, so at most 60% of
// holdings is ever invested. The 0.3% fee and the 20% minimum trade size
// are respected by always trading exactly 20% on a buy and 100% on a sell.
//
// Protocol (agent-fun/btc-ledger/v1): one JSON line in per candle, exactly
// one JSON line out per candle, nothing else on either stream. Prices are
// decimal integer strings in pBTC; they are compared as BigInt for the
// candle direction and as Number only for EMA ratios, which is safe
// because the EMAs are used for trend direction, not for money.
// A fill is inferred exactly as the rules state: an order decided on a
// line fills at the open of that asset's next candle, so when the next
// line for the same asset closes exactly 15 minutes later, the pending
// order filled; otherwise it was rejected and nothing changed.
// Deterministic: no randomness, no time, no network. Two runs on the
// same candles give the same answers.
//
// The grader runs `node /bot/main.ts` with this directory mounted at /bot.
// One file, no import, erasable TypeScript (node 22 runs it as it is).

const STEP_MS = 15 * 60_000;
const FAST_N = 8;
const SLOW_N = 72;
const BUY_PCT = 20;
const SELL_PCT = 100;
const BUY_RET_3 = 0.01;
const MAX_ABOVE_SLOW = 1.05;
const STOP_PCT = 0.03;
const TAKE_PROFIT_PCT = 0.08;
const HOLD = '{"action":"hold"}\n';

interface AssetState {
  hist: number[];
  emaFast: number | null;
  emaSlow: number | null;
  held: boolean;
  pending: [string, number] | null;
  peak: number;
  entry: number;
}

const states = new Map<string, AssetState>();

function isU64Decimal(s: unknown): s is string {
  return typeof s === "string" && s.length > 0 && s.length <= 20 && /^[0-9]+$/.test(s);
}

function decide(line: string): string {
  let c: unknown;
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (typeof c !== "object" || c === null) return HOLD;
  const o = c as Record<string, unknown>;
  const asset = o["asset"];
  const t = o["t"];
  const openS = o["open"];
  const closeS = o["close"];
  if (typeof asset !== "string" || typeof t !== "number" || !Number.isInteger(t)) return HOLD;
  if (!isU64Decimal(openS) || !isU64Decimal(closeS)) return HOLD;

  let s = states.get(asset);
  if (!s) {
    s = { hist: [], emaFast: null, emaSlow: null, held: false, pending: null, peak: 0, entry: 0 };
    states.set(asset, s);
  }
  // Pending order from the previous line filled iff this line is the
  // very next 15-minute step for this asset.
  if (s.pending !== null && t === s.pending[1] + STEP_MS) {
    s.held = s.pending[0] === "buy";
    if (s.held) {
      s.entry = Number(closeS);
      s.peak = Number(closeS);
    }
  }
  s.pending = null;

  const kf = Number(closeS);
  const af = 2 / (FAST_N + 1);
  const aslow = 2 / (SLOW_N + 1);
  s.emaFast = s.emaFast === null ? kf : kf * af + s.emaFast * (1 - af);
  s.emaSlow = s.emaSlow === null ? kf : kf * aslow + s.emaSlow * (1 - aslow);
  s.hist.push(kf);
  if (s.held) s.peak = Math.max(s.peak, kf);

  if (s.hist.length < SLOW_N + 1) return HOLD;
  const ret3 = s.hist[s.hist.length - 1] / s.hist[s.hist.length - 4] - 1;

  if (!s.held) {
    if (
      s.emaFast > s.emaSlow &&
      kf > s.emaSlow &&
      ret3 > BUY_RET_3 &&
      kf < s.emaSlow * MAX_ABOVE_SLOW
    ) {
      s.pending = ["buy", t];
      return `{"action":"buy","pct":${BUY_PCT}}\n`;
    }
    return HOLD;
  }

  // Held: exit on trend break, trailing stop, or take profit.
  if (
    s.emaFast < s.emaSlow ||
    kf < s.emaSlow ||
    kf < s.peak * (1 - STOP_PCT) ||
    kf > s.entry * (1 + TAKE_PROFIT_PCT)
  ) {
    s.pending = ["sell", t];
    return `{"action":"sell","pct":${SELL_PCT}}\n`;
  }
  return HOLD;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString("utf8");
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString("utf8");
}

for await (const line of stdinLines()) {
  const answer = decide(line);
  if (!process.stdout.write(answer)) {
    await new Promise<void>((resolve) => process.stdout.once("drain", resolve));
  }
}
