# WoW Loot Odds

[**Open the calculator**](https://oushima.github.io/wow-loot-odds/) · [Farm all three Blackwing Lair bosses](https://oushima.github.io/wow-loot-odds/?item=classic%3A19395&characters=2&weeks=4&kill=a-blackwing_lair-firemaw-n%3A10.69%3A1&kill=a-blackwing_lair-ebonroc-n%3A12.78%3A1&kill=a-blackwing_lair-flamegor-n%3A12.39%3A1)

[![Blackwing Lair with two kills logged, a 22.10% cumulative chance and a 40.21% remaining chance](reference/calculator-9884c9e5661a.jpg)](https://oushima.github.io/wow-loot-odds/)

Search **204,636 item IDs** by name, number or Wowhead link. Choose bosses and characters, then **Save plan**. Tick off kills in **Weekly checklist**. **Kill history** keeps your attempts and cumulative chance across [weekly resets](reference/sources.md#kill-history).

In **My plans**, use **Export all** and **Import plans** to move your farms to another device.

### What the odds mean

One Firemaw kill and one Ebonroc kill in Classic Era gave a **22.10%** chance of seeing Rejuvenating Gem. The four remaining kills give **40.21%**.

Only eligible rolls count. Past misses leave the next kill’s rate unchanged. [Rates and lockouts](reference/sources.md).

### Run locally

Use Node.js 24. Run `npm ci`, then `npm run dev` or `npm run dev:lan`. For checks, run `npx playwright install --only-shell chromium webkit` and `npm run check`.

GitHub Pages serves `docs/` from `main`. [MIT license](LICENSE) · [Artwork credits](reference/sources.md#artwork)
