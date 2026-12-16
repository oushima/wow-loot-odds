# WoW Loot Odds

[**Open the calculator**](https://oushima.github.io/wow-loot-odds/) · [Farm all three Blackwing Lair bosses](https://oushima.github.io/wow-loot-odds/?item=classic%3A19395&characters=2&weeks=4&kill=a-blackwing_lair-firemaw-n%3A10.69%3A1&kill=a-blackwing_lair-ebonroc-n%3A12.78%3A1&kill=a-blackwing_lair-flamegor-n%3A12.39%3A1)

[![Two characters farming three Blackwing Lair bosses for Rejuvenating Gem, with a 53.43% chance per week](reference/calculator-302c71b696c9.jpg)](https://oushima.github.io/wow-loot-odds/)

Search **204,636 item IDs** by name, number or Wowhead link. Choose your bosses and set **Characters per week** once.

Use **Save plan** to name a farm and **My plans** to switch between farms. This browser reopens the last plan you saved or opened. Clearing site data removes saved plans.

### What the odds mean

Kill Firemaw, Ebonroc and Flamegor once each on two characters in Classic Era. Six eligible kills give you a **53.43%** chance of seeing Rejuvenating Gem each week and **95.30%** over four weeks.

The calculator multiplies the chances of missing every independent roll, then subtracts that result from 100%. Count only eligible kills. [Rates and lockouts](reference/sources.md).

### Run locally

Use Node.js 24. Run `npm ci`, then `npm run dev` or `npm run dev:lan`. For checks, run `npx playwright install --only-shell chromium webkit` and `npm run check`.

Checks refresh the screenshot. GitHub Pages serves `docs/` from `main`. [MIT license](LICENSE) for code. [Artwork credits](reference/sources.md#artwork).
