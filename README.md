# WoW Loot Odds

[**Open the calculator**](https://oushima.github.io/wow-loot-odds/) · [Farm all three Blackwing Lair bosses](https://oushima.github.io/wow-loot-odds/?item=classic%3A19395&characters=2&weeks=4&kill=a-blackwing_lair-firemaw-n%3A10.69%3A1&kill=a-blackwing_lair-ebonroc-n%3A12.78%3A1&kill=a-blackwing_lair-flamegor-n%3A12.39%3A1)

[![Example character standings with Stormvale leading at 1.38 times the expected drops across 122 attempts](reference/calculator-0ee95c821916.jpg)](https://oushima.github.io/wow-loot-odds/)

Search **204,636 item IDs**, choose bosses and characters, then **Save plan**. Tick off kills in **Weekly checklist**. When the item drops, **Mark as obtained** records the character, boss and attempt count.

Open **My plans → Stats → Characters** for attempts, items and [luck by character](reference/sources.md#character-stats) across completed plans. Select a name to see the calculation. **Export all** backs up your plans.

### What the odds mean

Stormvale won **2 items** in 122 attempts. The drop rates added up to 1.45 expected items, so Stormvale earned **1.38×** the expected drops.

Only eligible rolls count. Past misses leave the next kill’s rate unchanged. [Rates and lockouts](reference/sources.md).

### Run locally

Use Node.js 24. Run `npm ci`, then `npm run dev` or `npm run dev:lan`. For checks, run `npx playwright install --only-shell chromium webkit` and `npm run check`.

GitHub Pages serves `docs/` from `main`. [MIT license](LICENSE) · [Artwork credits](reference/sources.md#artwork)
