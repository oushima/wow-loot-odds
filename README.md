# WoW Loot Odds

[**Open the calculator**](https://oushima.github.io/wow-loot-odds/) · [Farm all three Blackwing Lair bosses](https://oushima.github.io/wow-loot-odds/?item=classic%3A19395&characters=2&weeks=4&kill=a-blackwing_lair-firemaw-n%3A10.69%3A1&kill=a-blackwing_lair-ebonroc-n%3A12.78%3A1&kill=a-blackwing_lair-flamegor-n%3A12.39%3A1)

[![Example farming stats for eight completed plans showing totals, Invincible’s Reins as the luckiest drop and Mimiron’s Head as the unluckiest](reference/calculator-13776db4cb26.jpg)](https://oushima.github.io/wow-loot-odds/)

Search **204,636 item IDs**, choose bosses and characters, then **Save plan**. Tick off kills in **Weekly checklist**. When the item drops, **Mark as obtained** records the character, boss and attempt count.

Open **My plans → Stats** for totals, average attempts per item and your [luckiest and unluckiest drops](reference/sources.md#farming-stats). Select a drop to see its kill history. **Export all** backs up your plans.

### What the odds mean

In the example, Invincible’s Reins dropped on attempt 12. At 0.77% per run the average is 129.87 attempts, so the drop took **90.8% fewer attempts** than expected.

Only eligible rolls count. Past misses leave the next kill’s rate unchanged. [Rates and lockouts](reference/sources.md).

### Run locally

Use Node.js 24. Run `npm ci`, then `npm run dev` or `npm run dev:lan`. For checks, run `npx playwright install --only-shell chromium webkit` and `npm run check`.

GitHub Pages serves `docs/` from `main`. [MIT license](LICENSE) · [Artwork credits](reference/sources.md#artwork)
