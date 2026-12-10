# STRATEGY.md — BTC Ledger bot

## Idea

Selective trend following, one asset at a time. The score is
final BTC × (1 − worst drawdown), so a trade that makes 2% and then
gives back 5% is worse than not trading at all. The bot therefore
trades rarely, only on a confirmed uptrend, with a tight trailing
stop, and never holds more than 60% of total holdings in assets.

## Rules (per asset: ETH, SOL, RAY, each quoted in BTC)

State kept per asset: fast EMA (8 candles = 2 h) and slow EMA
(72 candles = 18 h) of the close, the last closes, whether a
position is held, the entry price and the peak price since entry.

**Buy 20% of total holdings** only when all of these hold:
- not already holding that asset;
- fast EMA > slow EMA and close > slow EMA (uptrend);
- close is up more than 1% over the last 3 candles (real momentum,
  not 15-minute noise — this is the main whipsaw filter);
- close is less than 5% above the slow EMA (do not chase a spike).

**Sell 100% of the position** when any of these hold:
- fast EMA < slow EMA, or close < slow EMA (trend broke);
- close fell 3% below the peak since entry (trailing stop);
- close rose 8% above entry (take profit; re-entry is allowed later).

Otherwise hold. At most one position per asset, so at most three
positions of 20% each.

## Why these numbers

Backtested on the practice window (2026-12-01 to 2026-12-04,
288 steps) with an offline replay of the ledger rules, this
parameter set scores about 1.025 BTC (final ≈ 1.037 BTC, worst
drawdown ≈ 1.2%, 9 filled trades), versus 0.62 for the kit's
one-candle momentum baseline (440 trades, 21% drawdown, final
0.79 BTC). The result is not a knife-edge optimum: slow EMA
60–96, 3-candle return threshold 0.8%–1.5% and the same 3% stop /
8% take-profit all score 1.02–1.03 on the practice window.
The final window (2026-12-11 to 2026-12-14) is a different
3 days, so no practice score is a promise — the design choice
is the selectivity and the stop, not the exact parameters.

## Determinism and limits

No randomness, no time, no network. Two runs on the same
candles give the same answers. Prices are compared as integers
for direction and as floats only for EMA ratios. A fill is
inferred from the rules: an order fills at the next candle's
open, so a pending order is treated as filled only when the
next line for that asset is exactly 15 minutes later.
