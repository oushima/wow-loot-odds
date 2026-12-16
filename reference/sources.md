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

Search runs locally in a worker. Icons load from Blizzard or Wowhead. Selecting an item queries that edition’s Wowhead tooltip for an explicit drop chance, except for the five saved Retail rates below and Titan Reforged, which has no matching tooltip service here. A missing estimate stays blank. Shared plans retain the rate entered by the sender.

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

## Artwork

World of Warcraft and its artwork belong to Blizzard Entertainment. The [Wrath 3.3.5 interface](https://github.com/s0h2x/WoTLK-3.3.5-UI-Source/tree/9b46c3a60af7d81d31ab39d6810cea2a33c49650/Interface) supplies the game logo, quest-log book and parchment, dragon and gryphon ornaments, dialog borders and controls. The stone tile comes from the [Classic UI](https://github.com/Gethe/wow-ui-textures/tree/classic/FrameGeneral). The background is a still of the [Dark Portal login scene](https://steamcommunity.com/sharedfiles/filedetails/?id=1723782545). This fan calculator is unaffiliated with Blizzard.

[Caudex](https://fontsource.org/fonts/caudex) and [Source Sans 3](https://fontsource.org/fonts/source-sans-3) are distributed under the SIL Open Font License. Third-party artwork and trademarks remain subject to their own terms.
