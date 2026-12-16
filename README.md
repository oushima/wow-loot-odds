# WoW Loot Odds

[**Open the calculator**](https://oushima.github.io/wow-loot-odds/) · [Try a 1% drop over 100 runs](https://oushima.github.io/wow-loot-odds/?item=custom&rate=1&runs=5&weeks=20)

[![Invincible’s Reins at 0.77% per run, with a 78.69% chance across 200 runs](reference/calculator.webp)](https://oushima.github.io/wow-loot-odds/)

Choose **Target item** and search **204,636 IDs** across Retail and four Classic editions by name, ID or Wowhead link. Set your weekly runs and share the chart.

### What the odds mean

A 1% drop has a **63.40%** chance across 100 independent runs. After 100 misses, the next roll is still **1%**. The formula is 1 − (1 − p)<sup>n</sup> for *n* eligible rolls at a fixed chance *p*.

Edit the [Wowhead estimate](reference/sources.md) or enter a rate if none is listed. Changing odds such as first-attempt boosts fall outside this model.

### Run locally

Use Node.js 24. Run `npm ci`, then `npm run dev` or `npm run dev:lan`. For checks, run `npx playwright install --only-shell chromium webkit` and `npm run check`.

Vue Vapor, TypeScript and Tailwind CSS. GitHub Pages serves the checked `docs/` build on `main`. [MIT license](LICENSE) for code. [Artwork credits](reference/sources.md#artwork).
