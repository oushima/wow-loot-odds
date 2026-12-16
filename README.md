# WoW Loot Odds

[**Open the calculator**](https://oushima.github.io/wow-loot-odds/) · [Farm all three Blackwing Lair bosses](https://oushima.github.io/wow-loot-odds/?item=classic%3A19395&characters=2&weeks=4&kill=a-blackwing_lair-firemaw-n%3A10.69%3A1&kill=a-blackwing_lair-ebonroc-n%3A12.78%3A1&kill=a-blackwing_lair-flamegor-n%3A12.39%3A1)

[![Two characters farming three Blackwing Lair bosses for Rejuvenating Gem, with a 53.43% chance per week](reference/calculator-8a18d749550a.jpg)](https://oushima.github.io/wow-loot-odds/)

Search **204,636 item IDs** by name, number or Wowhead link. Choose your bosses and set **Characters per week** once.

Name a farm with **Save plan**. In **My plans**, use **Export all** to download a JSON backup and **Import plans** to restore it on any device.

### What the odds mean

Kill Firemaw, Ebonroc and Flamegor on two Classic Era characters. Six eligible kills give Rejuvenating Gem a **53.43%** chance to drop each week and **95.30%** over four weeks.

The calculator multiplies the chances of missing every independent roll, then subtracts that result from 100%. Count only eligible kills. [Rates and lockouts](reference/sources.md).

### Run locally

Use Node.js 24. Run `npm ci`, then `npm run dev` or `npm run dev:lan`. For checks, run `npx playwright install --only-shell chromium webkit` and `npm run check`.

GitHub Pages serves `docs/` from `main`. [MIT license](LICENSE) · [Artwork credits](reference/sources.md#artwork)
