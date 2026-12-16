# WoW Loot Odds

[**Open the calculator**](https://oushima.github.io/wow-loot-odds/) · [Compare three bosses in Blackwing Lair](https://oushima.github.io/wow-loot-odds/?item=classic%3A19395&source=a-blackwing_lair-firemaw-n&rate=10.69&runs=1&weeks=10)

[![Invincible’s Reins at 0.77% per run, with a 78.69% chance across 200 runs](reference/calculator-4a12d22449fe.jpg)](https://oushima.github.io/wow-loot-odds/)

Search **204,636 item IDs** by name, number or Wowhead link. Choose a **drop source** to see its boss, instance, difficulty and estimated rate. Share your plan with a link.

### What the odds mean

A 1% drop has a **63.40%** chance across 100 independent runs. After 100 misses, the next roll is still **1%**. The formula is 1 − (1 − p)<sup>n</sup> for *n* eligible rolls at a fixed chance *p*.

[Source estimates](reference/sources.md) are editable. A combined rate pools difficulties. If a separate rate is unknown, enter your own. Count only eligible runs.

### Run locally

Use Node.js 24. Run `npm ci`, then `npm run dev` or `npm run dev:lan`. For checks, run `npx playwright install --only-shell chromium webkit` and `npm run check`.

Checks refresh the screenshot. GitHub Pages serves `docs/` from `main`. [MIT license](LICENSE) for code. [Artwork credits](reference/sources.md#artwork).
