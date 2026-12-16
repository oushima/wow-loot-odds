# WoW Loot Odds

[**Open the calculator**](https://oushima.github.io/wow-loot-odds/) · [Try a 1% drop over 100 runs](https://oushima.github.io/wow-loot-odds/?item=custom&rate=1&runs=5&weeks=20)

[![Invincible’s Reins at 0.77% per run, with a 78.69% chance across 200 runs](reference/calculator.webp)](https://oushima.github.io/wow-loot-odds/)

Pick a mount or enter a custom drop rate. Set your weekly runs and see when the chance of a drop reaches **50%, 75%, 90% and 99%**. Share a plan with a link.

### What the odds mean

A 1% drop has a **63.40%** chance across 100 independent runs. Even after 100 misses, the next roll is still **1%**. The calculator uses 1 − (1 − p)<sup>n</sup>, where *p* is your chance per eligible run and *n* is the number of runs.

The five [Wowhead estimates](reference/sources.md) assume solo play in Retail. Count only eligible kills. Changing odds such as first-attempt bonuses and bad luck protection fall outside this model.

### Run locally

With Node.js 24, run `npm ci`, then `npm run dev` or `npm run dev:lan`. Install the test browsers with `npx playwright install --only-shell chromium webkit` and run `npm run check`.

Vue Vapor, TypeScript and Tailwind CSS. Commit the checked `docs/` build on `main` for the GitHub Pages workflow to publish. [MIT license](LICENSE) for code. [Artwork credits](reference/sources.md#artwork).
