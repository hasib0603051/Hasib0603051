# DSE Scanner: user guide

Think of the app as a **sieve**. Every evening it pours roughly 400 DSE stocks through a set of holes (your rules). Most days nothing, or only a few stocks, stay in the sieve. Those are the ones worth a closer look. The app never buys anything. You do that in your broker's app.

---

## 1. First-time setup (5 minutes)

1. Open the app and tap **Rules** in the top bar.
2. Under **Money**:
   - **Capital (Tk)**: enter the money you will really trade with, for example 100000.
   - **Risk per trade (%)**: keep it at **1**. That means one losing trade costs you at most 1% of your capital.
   - **Cost per side %**: ask your broker for their commission plus fees. 0.4 is my guess.
3. Under **Settlement and backtest**, set **Settlement** to match your account:
   - **Netting**: you can sell the same day you buy.
   - **T+1 / T+2**: you can sell 1 or 2 trading days after buying. T+2 is usual for A category, but check with your broker.
4. Leave everything else as it is until you understand it. Settings are saved on your phone.

---

## 2. The screens, top to bottom

| Section | What it is for |
|---|---|
| **Header** | How many stocks passed today (“N hits today”) and the date of the latest data. |
| **Hits** | Today’s picks, with entry, stop, target and number of shares. Tap one to see its full plan. |
| **All stocks** | Every stock and which rule it passed (✓) or failed (×). Use it to learn, not to bend the rules. |
| **My rules** | Write your own scan rule (see section 5). |
| **Backtest** | Replays the rules on past data to show how they would have done. |
| **Rules** | All the numbers behind the scan. Every one can be changed. |
| **Data** | When prices were last updated, and the category A list. |
| **Limits** | What the app cannot do. Read it once. |

---

## 3. Reading a hit

Example row: `ACI · Close 210 · Entry 210 · Stop 199.5 · Target 231 · Shares 82 · Sell from 12-16`

- **Entry**: the price you plan to buy near tomorrow. If the stock opens far above it, don't chase it. And never buy at the upper circuit.
- **Stop**: your emergency exit. It sits below the lowest price of the last 10 days, or 1.5 × ATR below entry (ATR is the stock's normal daily move), whichever is lower. Think of a fence a little below where the price usually bounces. If the price breaks through, your idea was wrong, so you sell. No arguing, no waiting.
- **Target**: entry plus 2 × your risk. Risk = entry − stop = 10.5, so target = 210 + 21 = 231. One win then pays for two losses.
- **Shares**: how many to buy so that hitting the stop loses only your chosen % of capital. Buy this number, not more.
- **Sell from**: the first day settlement lets you sell. Until then your stop cannot protect you.

Tap the row and the **plan card** opens. It has a chart (black = price, red dashed = 20-day average, greys = 50- and 200-day averages) and warnings:
- **Circuit band**: tomorrow's lowest and highest allowed price.
- **Lower-circuit cost in R**: if this is above 1, one bad day can lose more than you planned, because at the lower circuit there may be no buyers at all.
- **Adjusted prices**: the price history was corrected for bonus shares, so check the chart looks sensible.

**R** means one unit of your planned risk. Losing 1R = losing the amount you planned to lose. Winning 2R = winning double that.

---

## 4. What the built-in rules check

A stock is a hit only if it passes all of these:

1. **Category A** (on the automatic list from DSE).
2. **Price** at least Tk 20.
3. **Liquid**: on average at least Tk 1 crore traded per day, so you can get out.
4. **Trend**: price above the 50-day average, and the 50-day above the 200-day. That is, it is walking uphill.
5. **Setup** (either one): price has pulled back to within 3% of the 20-day average, **or** RSI has cooled to 40–55 after being above 60. A runner taking a breath, not a runner who collapsed.
6. **Trigger**: today it closed up, on at least 1.5 × normal volume. Buyers are coming back.

---

## 5. My rules (writing your own scan)

Type a rule in plain words, choose how to use it, then tap **Apply**.

**How to use it**
- **Built-in rules AND my rule**: your rule is an extra filter on top.
- **My rule instead of trend, setup and trigger**: only price, liquidity and category stay; your rule decides the rest.

**Words you can use**
- `close open high low volume value`: today's numbers. Add `[1]` for yesterday and `[5]` for 5 days ago.
- `ema(20) sma(50) rsi(14) atr(14) avgvol(20) highest(20) lowest(20) change(5)`
- Compare with `> < >= <= == !=`, do maths with `+ - * /`, and join with `and or not` and brackets.

**Examples** (not recommendations)
- Breakout on double volume: `close > highest(20)[1] and volume > 2 * avgvol(20)`
- Pullback in an uptrend: `close > ema(200) and rsi(14) < 40 and close > close[1]`
- Big up day on huge volume: `change(1) > 4 and volume > 3 * avgvol(20)`

If you make a typo, the app says so under the Apply button and keeps the rule off until you fix it. **Always run the backtest after changing a rule.**

---

## 6. Backtest

1. Tap **Backtest**, then **Load full history first** (bigger download, about 2 years of DSE data). Then tap **Run backtest**.
2. Read the coloured verdict line first. It's written in plain words.
3. **Avg per trade (R)** matters more than **Win rate**. With a 2R target you break even at about 35% wins before costs.
4. Compare **Full rules** with **Trend + liquidity only**. If your rules don't beat it, your entry signal adds nothing.
5. Under 30 trades tells you almost nothing.

Results on real data (Dec 2024 to Dec 2026): the built-in rules were roughly breakeven (+0.04R per trade). A backtest is a rear-view mirror. It shows the road behind you, not the road ahead.

---

## 7. A simple daily routine

| When (Dhaka time) | What to do |
|---|---|
| After 4 pm, Sunday–Thursday | Open the app. New prices arrive at about 3:45 pm. |
| Evening | Look at **Hits**. Tap each one and read the plan card and warnings. Look at the chart: does it really look like an uptrend? Check DSE news for the company. |
| Evening | Write the plan down: stock, entry, stop, target, shares. |
| Next morning | In your broker's app, place the buy near the entry. Skip it if it opens far above. |
| Every evening after buying | Check: did the close go below the stop? Then sell the next day. Did it hit the target? Then take the profit. |
| Weekend | Note each trade's result in R. After 20 trades, compare with the backtest. |

**No hits is a normal day.** The sieve is doing its job.

---

## 8. Rules for your own safety

- Paper-trade for a month first: write trades down without real money.
- Never risk more than 1–2% of capital on one trade.
- Never move a stop lower to "give it room".
- Never buy on margin.
- This app is a tool, not advice. The DSE can stay irrational longer than you can stay solvent.
