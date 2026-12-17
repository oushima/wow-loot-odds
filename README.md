# WoW Loot Odds

[**Open the calculator**](https://oushima.github.io/wow-loot-odds/) · [Farm all three Blackwing Lair bosses](https://oushima.github.io/wow-loot-odds/?item=classic%3A19395&characters=2&weeks=4&kill=a-blackwing_lair-firemaw-n%3A10.69%3A1&kill=a-blackwing_lair-ebonroc-n%3A12.78%3A1&kill=a-blackwing_lair-flamegor-n%3A12.39%3A1)

[![A reusable roster with two characters named Moonleaf on different realms, each with a class icon](reference/calculator-1df6e6e9bc02.jpg)](https://oushima.github.io/wow-loot-odds/)

Save names, realms and classes in **My plans → Roster**. Search **204,636 item IDs**, choose your bosses and **Save plan**. Use **Roster** beside a checklist slot to assign a character.

Use **Mark as obtained** to record a drop. Compare [character stats](reference/sources.md#character-stats) in **My plans → Stats → Characters**. **Export all** backs up the [roster](reference/sources.md#character-roster) and plans.

### What the odds mean

Stormvale won **2 items** in 122 attempts. The drop rates added up to 1.45 expected items, so Stormvale earned **1.38×** the expected drops.

Only eligible rolls count. Past misses leave the next kill’s rate unchanged. [Rates and lockouts](reference/sources.md).

### Run locally

Use Node.js 24. Run `npm ci`, then `npm run dev` or `npm run dev:lan`. For checks, run `npx playwright install --only-shell chromium webkit` and `npm run check`.

GitHub Pages serves `docs/` from `main`. [MIT license](LICENSE) · [Artwork credits](reference/sources.md#artwork)
