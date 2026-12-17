# WoW Loot Odds

[**Open the calculator**](https://oushima.github.io/wow-loot-odds/) · [Farm all three Blackwing Lair bosses](https://oushima.github.io/wow-loot-odds/?item=classic%3A19395&characters=2&weeks=4&kill=a-blackwing_lair-firemaw-n%3A10.69%3A1&kill=a-blackwing_lair-ebonroc-n%3A12.78%3A1&kill=a-blackwing_lair-flamegor-n%3A12.39%3A1)

[![Sulfuras in Classic Era with the Eye of Sulfuras rate filled in for Ragnaros and a 48.90% chance over eight kills](reference/calculator-504f62af8a38.jpg)](https://oushima.github.io/wow-loot-odds/?item=classic%3A17182&rate=8.05&runs=1&weeks=4&characters=2&source=a-molten_core-ragnaros-n)

Search **204,636 item IDs** and choose your bosses. Available rates fill in automatically. In **Save plan → Choose characters**, tick your alts or **Select all** to update the count and weekly odds.

Track kills in the weekly checklist and **Mark as obtained** when the item drops. In **My plans**, manage your [roster](reference/sources.md#character-roster), compare [character stats](reference/sources.md#character-stats) or **Export all** for a backup.

### What the odds mean

Ragnaros drops the [Eye of Sulfuras](reference/sources.md#required-drops). At an estimated **8.05%** per kill, eight eligible kills give the raid a **48.90%** chance to see at least one Eye. Combine it with a Sulfuron Hammer to craft the weapon. [Rates and lockouts](reference/sources.md).

### Run locally

Use Node.js 24. Run `npm ci`, then `npm run dev` or `npm run dev:lan`. For checks, run `npx playwright install --only-shell chromium webkit` and `npm run check`.

GitHub Pages serves `docs/` from `main`. [MIT license](LICENSE) · [Artwork credits](reference/sources.md#artwork)
