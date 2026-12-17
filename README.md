# WoW Loot Odds

[**Open the calculator**](https://oushima.github.io/wow-loot-odds/) · [Farm all three Blackwing Lair bosses](https://oushima.github.io/wow-loot-odds/?item=classic%3A19395&characters=2&weeks=4&kill=a-blackwing_lair-firemaw-n%3A10.69%3A1&kill=a-blackwing_lair-ebonroc-n%3A12.78%3A1&kill=a-blackwing_lair-flamegor-n%3A12.39%3A1)

[![Two Moonleaf characters selected for six weekly boss kills with a 53.43% drop chance](reference/calculator-c72df515f66d.jpg)](https://oushima.github.io/wow-loot-odds/)

Search **204,636 item IDs** and choose your bosses. In **Save plan → Choose characters**, tick your alts or **Select all**. The count and weekly odds update as you go. Pick **Use selected**, then **Save** or **Update plan**.

Track kills in the weekly checklist and **Mark as obtained** when the item drops. In **My plans**, manage your [roster](reference/sources.md#character-roster), compare [character stats](reference/sources.md#character-stats) or **Export all** for a backup.

### What the odds mean

Kill three Blackwing Lair bosses on two characters for **six rolls** in total. The example rates give a **53.43%** chance of at least one Rejuvenating Gem that week. Only eligible rolls count. Past misses leave the next kill’s rate unchanged. [Rates and lockouts](reference/sources.md).

### Run locally

Use Node.js 24. Run `npm ci`, then `npm run dev` or `npm run dev:lan`. For checks, run `npx playwright install --only-shell chromium webkit` and `npm run check`.

GitHub Pages serves `docs/` from `main`. [MIT license](LICENSE) · [Artwork credits](reference/sources.md#artwork)
