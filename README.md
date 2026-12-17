# WoW Loot Odds

[**Open the calculator**](https://oushima.github.io/wow-loot-odds/) · [Farm all three Blackwing Lair bosses](https://oushima.github.io/wow-loot-odds/?item=classic%3A19395&characters=2&weeks=4&kill=a-blackwing_lair-firemaw-n%3A10.69%3A1&kill=a-blackwing_lair-ebonroc-n%3A12.78%3A1&kill=a-blackwing_lair-flamegor-n%3A12.39%3A1)

[![Blackwing Lair kill history with 2 actual attempts against 8.41 expected, 76.2% fewer than average](reference/calculator-e5867d0098de.jpg)](https://oushima.github.io/wow-loot-odds/)

Search **204,636 item IDs**, choose bosses and characters, then **Save plan**. Tick off kills in **Weekly checklist**. When the item drops, **Mark as obtained** records the character, boss and attempt count.

Compare actual attempts with the [expected average](reference/sources.md#luck) in **My plans → Completed**. **Export all** backs up both sections.

### What the odds mean

This Blackwing Lair route averages **8.41 attempts**. Getting the gem on kill 2 took **76.2% fewer attempts**. Those two kills gave a **22.10%** chance of a drop.

Only eligible rolls count. Past misses leave the next kill’s rate unchanged. [Rates and lockouts](reference/sources.md).

### Run locally

Use Node.js 24. Run `npm ci`, then `npm run dev` or `npm run dev:lan`. For checks, run `npx playwright install --only-shell chromium webkit` and `npm run check`.

GitHub Pages serves `docs/` from `main`. [MIT license](LICENSE) · [Artwork credits](reference/sources.md#artwork)
