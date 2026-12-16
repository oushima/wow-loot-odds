# WoW Loot Odds

[**Open the calculator**](https://oushima.github.io/wow-loot-odds/) · [Farm all three Blackwing Lair bosses](https://oushima.github.io/wow-loot-odds/?item=classic%3A19395&weeks=10&kill=a-blackwing_lair-firemaw-n%3A10.69%3A1&kill=a-blackwing_lair-ebonroc-n%3A12.78%3A1&kill=a-blackwing_lair-flamegor-n%3A12.39%3A1)

[![Rejuvenating Gem from three Blackwing Lair bosses, with a 31.76% chance per week](reference/calculator-b9a350e9f126.jpg)](https://oushima.github.io/wow-loot-odds/)

Search **204,636 item IDs** by name, number or Wowhead link. Choose one or more **drop sources**, set each rate and weekly kill count, then share your plan.

### What the odds mean

Kill Firemaw, Ebonroc and Flamegor once each week in Classic Era. The estimated chance of seeing Rejuvenating Gem is **31.76% in one week** and **97.81% in ten**.

The calculator multiplies the chances of missing every independent roll, then subtracts that result from 100%. Count only eligible kills. [Rates and lockouts](reference/sources.md).

### Run locally

Use Node.js 24. Run `npm ci`, then `npm run dev` or `npm run dev:lan`. For checks, run `npx playwright install --only-shell chromium webkit` and `npm run check`.

Checks refresh the screenshot. GitHub Pages serves `docs/` from `main`. [MIT license](LICENSE) for code. [Artwork credits](reference/sources.md#artwork).
