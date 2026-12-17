# Drop rates and artwork

## Item catalogs

The [Wago build list](https://wago.tools/api/builds) and its DB2 exports provide these English client records, retrieved 16 December 2026. Totals include items that cannot drop, removed items, test data and different items with the same name. The five lists contain 204,636 distinct numeric IDs. An ID can appear in more than one version.

| Edition | Pinned build | Item records |
| --- | --- | ---: |
| [Retail](https://wago.tools/db2/ItemSparse?build=12.1.7.71423) | 12.1.7.71423 | 176,750 |
| [Classic Era](https://wago.tools/db2/ItemSparse?build=1.15.9.71313) | 1.15.9.71313 | 24,442 |
| [Burning Crusade Classic](https://wago.tools/db2/ItemSparse?build=2.5.6.71321) | 2.5.6.71321 | 30,144 |
| [Mists of Pandaria Classic](https://wago.tools/db2/ItemSparse?build=5.5.4.71317) | 5.5.4.71317 | 88,766 |
| [Titan Reforged](https://wago.tools/db2/ItemSparse?build=3.80.2.71312) | 3.80.2.71312 | 46,001 |

The [builder](../scripts/catalog.py) joins ItemSparse to Item. It uses ItemModifiedAppearance and ItemAppearance as secondary icon sources. Classic Era mounts are identified by their ItemEffect spell category, 330. Thirty-five Mists records with empty names appear by ID. The [WoW community listfile](https://github.com/wowdev/wow-listfile/releases/tag/202612160030) maps file IDs to icon filenames. A missing icon uses the game’s question mark.

Run `npm run catalog` with Python 3 and curl to regenerate the compressed files in `src/data/`. To refresh, update the build numbers and listfile release in the script. Check changes to the counts, run `npm run check` and commit the updated source and generated `docs/` files.

Search, source selection and probability calculations run locally in the browser. Icons load from Blizzard or Wowhead. Results with a usable estimate are selectable immediately. For other items on the current page, the picker may check public Wowhead tooltips using the drop’s item ID and game edition. Search text, character names and plans stay local. The picker reuses recent checks in the current tab.

An item needs at least one source with a usable rate. **No drop rate available** keeps the item visible but disables selection. [Thunderfury](https://www.wowhead.com/classic/item=19019/thunderfury-blessed-blade-of-the-windseeker) requires two different bindings, so the finished weapon has no single drop rate. Its bindings can be tracked individually. A failed lookup offers **Retry rate check**. **Custom item** remains available for manual estimates, and existing plans and links keep their saved rates.

## Required drops

Select [Sulfuras, Hand of Ragnaros](https://www.wowhead.com/classic/guide/sulfuras-hand-of-ragnaros) to track the Eye of Sulfuras from Ragnaros in 40-player Molten Core. Combine the Eye with a Sulfuron Hammer to craft the weapon. The calculator uses the same estimate whether you select the weapon or the Eye. The original target stays in the saved plan and share link.

The Classic Era estimate of **8.05%** comes from the [AtlasLoot Revival entry for item 17204](https://github.com/Sukecz/AtlasLoot-Revival/blob/00c2033de9176ebb72e3978f9494cae027a75289/AtlasLootRevival/Data/Loot.lua#L2838). The other supported editions use separate Wowhead tooltip snapshots checked on 17 December 2026 for [Burning Crusade Classic](https://www.wowhead.com/tbc/item=17204/eye-of-sulfuras) (6.67%), [Mists Classic](https://www.wowhead.com/mop-classic/item=17204/eye-of-sulfuras) (3.15%) and [Retail](https://www.wowhead.com/item=17204/eye-of-sulfuras) (3.70%). These community estimates can differ across samples. They describe the raid seeing the Eye. You can enter a personal rate to account for loot allocation.

The [Classic Era Tier 3 armor quests](https://www.wowhead.com/classic/guide/naxxramas-tier-3-armor-set-wow-classic) require a [Desecrated token](https://warcraft.wiki.gg/wiki/Tier_3_armor_tokens), scraps and crafting materials. For all 72 armor pieces, the calculator uses the token’s Naxxramas bosses and their individual rates. The nine rings use their own direct drops. These odds cover the required drop only. Items requiring multiple different random drops are never assigned the chance of just one of them.

## Encounter data

The compressed files in `src/data/drops/` cover 30,650 item and edition combinations with 37,339 encounter records. Of these combinations, 379 have two or more saved source estimates. Counts include the same item in different editions. These files are static. Run `npm run drops` to rebuild them using [the import script](../scripts/drops.py). The site never runs Python.

| Edition | Items with a listed encounter | Encounter records | Saved source rates in the index |
| --- | ---: | ---: | ---: |
| Retail | 18,858 | 23,192 | 11 |
| Classic Era | 1,583 | 1,892 | 1,836 |
| Burning Crusade Classic | 2,944 | 3,684 | 1,506 |
| Mists of Pandaria Classic | 7,265 | 8,571 | 3 |

Retail and Mists use the client [Encounter Journal items](https://wago.tools/db2/JournalEncounterItem), [bosses](https://wago.tools/db2/JournalEncounter), [instances](https://wago.tools/db2/JournalInstance) and [item difficulties](https://wago.tools/db2/JournalItemXDifficulty). The builder intersects item, encounter and map difficulty IDs. It includes Timewalking only where listed for the item and excludes separate Mythic Keystone end chests. Some seasonal or special eligibility conditions are absent from game data. Titan Reforged has no verified encounter table here.

Classic Era and Burning Crusade use [AtlasLoot Revival](https://github.com/Sukecz/AtlasLoot-Revival/tree/00c2033de9176ebb72e3978f9494cae027a75289/AtlasLootRevival/Data) under its [MIT license](../public/licenses/atlasloot-revival.txt). Only boss, rare and event loot with the applicable edition and difficulty enters the index. The import skips quest requirements, trash lists, unverified percentages and apparent guarantees. An Era rate never fills a Burning Crusade entry.

Retail boss samples are the observed drops divided by recorded kills from [Rejuvenating Gem](https://www.wowhead.com/item=19395/rejuvenating-gem), [Alliance Grand Black War Mammoth](https://www.wowhead.com/item=43959/reins-of-the-grand-black-war-mammoth) and [Horde Grand Black War Mammoth](https://www.wowhead.com/item=44083/reins-of-the-grand-black-war-mammoth). Mists has separate [Gem observations](https://www.wowhead.com/mop-classic/item=19395/rejuvenating-gem). The source picker shows the sample counts. Rates may reflect different patches or group sizes.

The Mists journal omits some older raids. Additional entries cover [Nefarian](https://www.wowhead.com/mop-classic/item=19364/ashkandi-greatsword-of-the-brotherhood), [Kael’thas](https://www.wowhead.com/mop-classic/item=32458/ashes-of-alar), [Onyxia](https://www.wowhead.com/mop-classic/item=49636/reins-of-the-onyxian-drake) and the two mounts whose [rates Blizzard reduced after Wrath](https://worldofwarcraft.blizzard.com/en-us/news/24064846/). Invincible and Mimiron’s Head require manual rates in Mists because historical observations can include the earlier guaranteed drops.

A tooltip rate can fill a single matching boss. For multiple difficulties without a breakdown, the calculator labels the estimate as combined and leaves the individual rates blank. Shared plans keep the source and the sender’s rate, including manual edits. Players competing for loot should use their own chance of getting the item.

## Multiple bosses per week

For each selected source, let *p* be its personal drop chance as a fraction and *n* its number of eligible kills per character per week. Multiply the miss probabilities (1 − *p*)<sup>n</sup> across all sources. Raise the result to the number of characters times the number of weeks and subtract it from 1. This assumes independent rolls with fixed rates. Raid-wide estimates describe seeing the item. Change the rates if you need to account for other players winning the loot.

The character count applies to every selected source. For different routes on different characters, set the count to one and enter the actual weekly totals. Only include eligible rolls. Links created before this setting was added use one character to preserve their original totals.

One [Classic Era Blackwing Lair reset](https://www.wowhead.com/classic/news/classic-wow-raid-reset-days-and-schedule-294595) gives one eligible kill of each boss per character. For [Rejuvenating Gem](https://www.wowhead.com/classic/item=19395/rejuvenating-gem), the AtlasLoot Revival estimates are 10.69% for Firemaw, 12.78% for Ebonroc and 12.39% for Flamegor. Killing all three in one clear gives three attempts. Milestones in multi-source plans show the first complete week reaching the target and the cumulative number of kills by then.

Select all bosses chooses one source per boss. A pooled rate and its individual difficulties are alternatives. The picker also treats Retail 10- and 25-player versions of the same boss as alternatives because of [legacy raid lockouts](https://www.wowhead.com/guide/legacy-raid-guide-loot-lockouts-raid-skips-lfr-access-legacy-loot-and-transmog-23879). Check eligibility in game for individual characters and special events. Shared links preserve each rate and count.

## Retail mount estimates

These editable starting values come from the drop lines in Wowhead’s item tooltips, read on 16 December 2026. They reflect community observations. A different game version, difficulty or event can change the odds.

| Item | Eligible encounter | Estimate |
| --- | --- | ---: |
| [Invincible’s Reins](https://nether.wowhead.com/tooltip/item/50818) | The Lich King, Icecrown Citadel, 25-player Heroic | 0.77% |
| [Ashes of Al’ar](https://nether.wowhead.com/tooltip/item/32458) | Kael’thas Sunstrider, The Eye, Tempest Keep | 1.70% |
| [Mimiron’s Head](https://nether.wowhead.com/tooltip/item/45693) | Yogg-Saron, Ulduar without Keeper assistance | 0.98% |
| [Reins of the Onyxian Drake](https://nether.wowhead.com/tooltip/item/49636) | Onyxia, Onyxia’s Lair | 1.45% |
| [Reins of the Raven Lord](https://nether.wowhead.com/tooltip/item/32768) | Anzu, Heroic Sethekk Halls | 1.61% |

Use a personal chance of receiving the item. A shared drop that other players can win requires accounting for that competition. These estimates apply to the listed encounters, excluding special caches and events.

Blizzard explains [weekly loot eligibility](https://us.forums.blizzard.com/en/wow/t/raid-bonus-roll-update/2341990), [first-attempt and increasing holiday chances](https://us.forums.blizzard.com/en/wow/t/the-x-45-heartbreaker-chance-to-drop/2055599/78), and [bonus rolls that change the remaining pool](https://us.forums.blizzard.com/en/wow/t/bonus-roll-bug-fix/2296109/). A single constant rate cannot represent those changing odds. [Warcraft Mounts](https://www.warcraftmounts.com/mounts/invincible) describes the 25-player Heroic restriction for Invincible.

## Weekly checklist

Select your WoW region in a saved plan. This browser remembers the choice for new checklists. Each plan can use a different region. The next reset appears in the device’s time zone, so the displayed hour can change with daylight saving time. The schedule uses [Blizzard’s regional raid reset table](https://news.blizzard.com/en-us/article/24320506/world-of-warcraft-forever-raids-now-live), [Blizzard’s EU reset announcement](https://eu.forums.blizzard.com/en/wow/t/weekly-reset-time-changing-to-0500-cet-on-16-november/398498), the [US and Oceanic weekly clock](https://thewowdb.com/today/) and [Blizzard’s China reset notice](https://wow.blizzard.cn/news/24303009/).

| WoW region | Start of the checklist week in UTC |
| --- | --- |
| Americas and Oceania | Tuesday 15:00 |
| Europe | Wednesday 04:00 |
| Korea, Taiwan and China | Wednesday 23:00, which is Thursday morning locally |

This is a manual weekly checklist. It uses the device clock and never reads character data from the game. Individual encounters can follow different rules, including daily dungeons and [three- or five-day Classic lockouts](https://www.wowhead.com/classic/news/classic-wow-raid-reset-days-and-schedule-294595). Count only eligible kills. The probability chart always covers the entire saved schedule.

The weekly reset clears counts and keeps character names. Changing region moves the next reset and keeps current checks. Plan updates retain matching character slots and boss difficulties. Backups include names and current progress. Older weeks open with zero kills, duplicate imports keep the local checklist, and shared links omit the checklist.

**Remaining chance this week** is the probability of at least one drop from the planned kills still available before reset. For each boss and difficulty, subtract completed kills from the planned total across all characters. Raise the miss probability to that remaining count, multiply the results for all sources, then subtract from 1. The checklist uses your saved rates and calculates each character’s chance separately. The combined result includes every page and uses unrounded probabilities.

For example, after killing Firemaw on one character and Ebonroc on another, one Firemaw, one Ebonroc and two Flamegor kills remain. The chance is 1 − (1 − 0.1069) × (1 − 0.1278) × (1 − 0.1239)² = **40.21%**. With no planned kills left, the remaining chance is **0%**.

## Kill history

Each saved plan keeps its own history in this browser. Check off kills to record attempts at the personal rates in effect then. Undo a kill to remove the most recent matching attempt. Editing a rate changes future attempts. Reducing targets or removing a source leaves past kills in the history. Only weeks with recorded kills appear.

Expand a week to see each character, boss, difficulty, rate and count. The weekly chance covers the attempts in that week. The cumulative chance covers every logged attempt through that week, including those from previous resets. For independent rolls the calculation subtracts the product of the unrounded miss probabilities from one. Two attempts at 10% and one at 20% give 1 − 0.9² × 0.8 = **35.20%**. The next roll still has its own rate.

Backups include the full history. Duplicate imports keep local records. Shared links omit the history. Deleting a plan deletes its history, so export a backup first if you want to keep it. Older plans contribute the checklist counts still stored in the browser or backup. Previously discarded weeks cannot be reconstructed.

## Completed plans

Choose **Mark as obtained** on a saved plan or its weekly checklist. Review the character and the boss, including the difficulty. Use the pencil to enter a character name. For a custom item, enter the boss or source yourself.

The attempt total includes the winning kill. Leave **Winning kill already logged** checked if you ticked it off in the checklist. Otherwise the drop record contributes one roll at the selected source’s saved rate. You can enter a total that includes runs from before tracking began. The cumulative chance covers only attempts with known rates.

Open **My plans → Completed** to see the drop date, recipient, source, attempt total and original kill history. **Edit drop** corrects the result. **Reopen** removes the drop record and returns the original checklist and history to Active. **Export all** includes both sections. Shared links contain only the farming schedule.

## Luck

The comparison uses your reported total, including the winning kill, and the personal rates in the saved plan. **Lucky** means fewer attempts than average. **Unlucky** means more. **As expected** means the two counts match at the displayed precision. The percentage is the difference divided by the unrounded average. It shows how far your count fell above or below the average.

At a fixed drop probability *p*, the [mean number of attempts through the first success](https://stats.libretexts.org/Bookshelves/Introductory_Statistics/Introduction_to_Statistics_4e_%28Diez_et_al.%29/04%3A_Distributions_of_Random_Variables/4.02%3A_Geometric_Distribution) is 1 / *p*. At 1%, that is 100 attempts. Getting the item on attempt 40 took 60% fewer attempts than average.

For several rates, repeat one character’s saved route in order until the item drops. Each boss’s runs are consecutive. Add the probabilities of reaching each attempt in one pass, starting with 1. Divide by the probability of at least one drop per pass to include retries. This follows the [tail-sum formula for expectation](https://www.cs.yale.edu/homes/aspnes/classes/469/notes.pdf#page=64). Repeating an identical route on more characters changes the time required, while the mean number of attempts stays the same.

The Blackwing Lair example assumes Firemaw, Ebonroc and Flamegor in that order. The mean is (1 + 0.8931 + 0.8931 × 0.8722) / (1 − 0.8931 × 0.8722 × 0.8761) ≈ **8.41 attempts**. Tap the comparison in Kill history to see the order. The saved plan is a benchmark. Earlier rates or a different kill order could give a different average. The separate cumulative chance uses the recorded rolls and their historical rates.

## Farming stats

Open **My plans → Stats**. Each completed plan counts as one item, even if another plan earned the same item. Total attempts use the final counts you entered, including the winning kill. Divide the total by the number of items obtained for the average. Active and reopened plans are excluded.

The [luck comparison](#luck) ranks drops by actual attempts divided by expected attempts, before rounding the displayed percentages. The lowest ratio among lucky drops wins the luckiest spot. The highest ratio among unlucky drops wins the unluckiest spot. The arrows cycle through tied drops. Select a drop to open its history.

Drops rated **As expected** or **Check rates** still contribute to totals and averages. Neither can take a luck ranking. The overview reads completed plans in this browser, including imported plans on every page.

## Character roster

Open **My plans → Roster → Add character**. Enter a name and realm, then choose a class. A name and realm identify one character, ignoring capitalization.

In **Save plan → Choose characters**, tick names on any page. **Select all** includes the entire roster. After a search, **Select matches** adds everyone whose name starts with the search text. **Selected** shows the group for review, including anyone previously removed from the roster. The preview shows the full weekly schedule before any kills are checked off.

Choose **Use selected** and then **Save** or **Update plan**. The selection replaces the character count and assigns every slot. Returning characters keep this week’s checks by name, realm and source. Removed characters’ attempts stay in history. A new plan name copies roster assignments with a fresh checklist. Manually typed slots start blank. Skip the picker to use the manual count. **Roster** beside a checklist slot still lets you change one character. **Choose from roster** also works when recording a drop.

The weekly reset preserves assignments. Switching a slot to a different character keeps the previous kills in history. Saved plans retain their own copy of the character details when the roster changes. Select an edited character again to update a plan. Backups include the entire roster even when there are no plans. Imports keep existing entries for the same name and realm. Shared links omit the roster.

## Character stats

Open **My plans → Stats → Characters**. Each completed plan contributes its recorded kills across all weeks. The recipient gets one item and the winning attempt counts once. Characters with attempts and no items appear too. Roster names include the realm automatically. For manual entries, type `Name-Realm` to match a roster character. Unnamed slots stay separate by plan.

The luck multiplier divides items won by expected drops on eligible attempts. [Linearity of expectation](https://www.cs.cornell.edu/jeh/book%20July%202018.pdf#page=418) lets the calculator add the drop rates of individual rolls. For example, 20 attempts at 2% and 10 at 1% yield 0.5 expected items. One win gives **2×** expected. The highest multiplier among characters with rated wins leads the table. Tied leaders share the top spot. Small samples can produce large swings.

For missing attempts on a single-character farm with one known character, the count goes to that character. With one source, the saved rate provides an estimate for those rolls. If the character is unclear, the gap appears as unassigned. Plans with missing rates, inconsistent totals or rate warnings count toward items and recorded attempts but are excluded from luck. Expand a name to see which totals the multiplier uses.

## Artwork

The [playable classes](https://worldofwarcraft.blizzard.com/en-us/game/classes) use Blizzard’s [class icons](https://render.worldofwarcraft.com/us/icons/56/classicon_mage.jpg), stored locally in `public/classes/`.

World of Warcraft and its artwork belong to Blizzard Entertainment. The [Wrath 3.3.5 interface](https://github.com/s0h2x/WoTLK-3.3.5-UI-Source/tree/9b46c3a60af7d81d31ab39d6810cea2a33c49650/Interface) supplies the game logo, quest-log book and parchment, dragon and gryphon ornaments, dialog borders and controls. The stone tile comes from the [Classic UI](https://github.com/Gethe/wow-ui-textures/tree/classic/FrameGeneral). The background is a still of the [Dark Portal login scene](https://steamcommunity.com/sharedfiles/filedetails/?id=1723782545). This fan calculator is unaffiliated with Blizzard.

[Caudex](https://fontsource.org/fonts/caudex) and [Source Sans 3](https://fontsource.org/fonts/source-sans-3) are distributed under the SIL Open Font License. Third-party artwork and trademarks remain subject to their own terms.
