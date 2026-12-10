# BTC Ledger bot

Entry for make.fun competition
`u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4`
(BTC Ledger: Trade 3 Assets, Keep the Most BTC).

- `main.ts` — the bot. Node 22, no dependencies. Reads one
  JSON candle per line on stdin, writes one JSON decision per line
  on stdout. See `STRATEGY.md` for the rules.
- `STRATEGY.md` — how the bot decides.
- `.makefun/owner.json` — claim file naming the payout wallet.

Run locally against the practice data with the kit's
`grade-local` command; no network is needed by the bot itself.
