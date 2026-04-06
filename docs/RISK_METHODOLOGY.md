# Logiq Concentration & Illiquidity Index (LCII)

## Purpose

The **LCII** is a **proprietary internal heuristic** shown in Logiq OS on the portfolio screen. It is **not** a market beta / VaR model, **not** investment advice, and **not** validated for regulatory or client reporting.

It summarizes **structural** risks that matter for a concentrated family-office book:

1. **Concentration** — weight of the largest name and the Herfindahl–Hirschman Index (HHI) of position weights.
2. **Illiquidity** — share of the book marked as **private stakes** (manual carrying values).
3. **Count** — very small number of positions increases the score slightly.

## Inputs

- **Public positions**: market value = last price × shares (from Polygon snapshot when available).
- **Private positions**: market value = user-entered **carrying value**.

If no public marks are available, the UI shows an **unpriced** placeholder risk band.

## Formula (summary)

Let \(w_i\) be portfolio weights by marked value, \(n\) the number of positions with positive value, \(w_{\max} = \max_i w_i\), \(\text{HHI} = \sum_i w_i^2\), and \(p\) the fraction of value in private stakes.

Rough component scales (then blended):

- **Concentration** ≈ clamp\(\big(85 \cdot w_{\max} + 120 \cdot (\text{HHI} - 1/n),\, 0,\, 100\big)\)
- **Illiquidity** ≈ \(75 \cdot p\)
- **Count penalty** = 25 if \(n \le 2\), 12 if \(n \le 4\), else 0

**LCII** = round( clamp( \(0.55 \cdot \text{concentration} + 0.35 \cdot \text{illiquidity} + \text{count penalty}\), 5, 100 ) )

Bands (configurable in code):

| Score   | Band              |
|--------|-------------------|
| ≤ 35   | Lower (diversified) |
| 36–54  | Moderate          |
| 55–74  | Medium-high       |
| ≥ 75   | Elevated          |

## Future extensions (not implemented)

- Rolling volatility or beta from Polygon aggregates.
- Sector / factor concentration.
- Liquidity tiers within public names.
- Stress marks on private stakes.

Update this document if you change `src/utils/portfolioRisk.js`.
