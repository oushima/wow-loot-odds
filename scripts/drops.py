"""Build the boss index from pinned game exports and AtlasLoot Revival. No Lua execution."""
import csv
import gzip
import json
import re
import subprocess
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'output/sources'
DATA = ROOT / 'src/data'
VERSIONS = json.loads((DATA / 'versions.json').read_text())
ATLAS = 'https://raw.githubusercontent.com/Sukecz/AtlasLoot-Revival/00c2033de9176ebb72e3978f9494cae027a75289/'
# Exclude keystone end chests. Timewalking requires an explicit item link.
MODES = {
    1: 'Normal', 2: 'Heroic', 23: 'Mythic', 9: '40-player', 148: '20-player',
    3: '10-player Normal', 4: '25-player Normal', 5: '10-player Heroic', 6: '25-player Heroic',
    14: 'Normal', 15: 'Heroic', 16: 'Mythic', 233: 'Mythic', 7: 'Raid Finder', 17: 'Raid Finder',
    172: 'World boss', 24: 'Timewalking', 33: 'Timewalking',
}
# Observed drops / kills in Wowhead's encounter rows. These snapshots pool raid sizes.
SAMPLES = {
    'retail': {
        '19395': {'Firemaw': (9907,112481), 'Flamegor': (9101,115024), 'Ebonroc': (8511,114117)},
        '43959': {'Archavon': (736,69365), 'Emalon': (687,67800), 'Koralon': (668,65836), 'Toravon': (439,54211)},
        '44083': {'Archavon': (577,69365), 'Emalon': (467,67800), 'Koralon': (504,65836), 'Toravon': (427,54211)},
    },
    'mop': {
        '19395': {'Firemaw': (2425,36654), 'Flamegor': (2641,38393), 'Ebonroc': (2394,35002)},
    },
}


def get(url, name):
    file = CACHE / name
    if not file.exists():
        file.parent.mkdir(parents=True, exist_ok=True)
        temp = file.with_suffix('.partial')
        subprocess.run(['curl', '--fail', '--location', '--silent', '--show-error',
                        '--max-time', '90', url, '-o', str(temp)], check=True)
        temp.replace(file)
    return file.read_text(encoding='utf-8-sig')


def journal(edition):
    build = VERSIONS[edition]['build']

    def rows(table):
        text = get(f'https://wago.tools/db2/{table}/csv?build={build}', f'{build}/{table}.csv')
        return csv.DictReader(text.splitlines(keepends=True))

    def modes(table, field):
        result = defaultdict(set)
        for row in rows(table):
            result[row[field]].add(int(row['DifficultyID']))
        return result

    instances = {row['ID']: row for row in rows('JournalInstance')}
    bosses = {row['ID']: row for row in rows('JournalEncounter')}
    creatures = defaultdict(set)
    for row in rows('JournalEncounterCreature'):
        if row['Name_lang']:
            creatures[row['JournalEncounterID']].add(row['Name_lang'])
    map_modes = modes('MapDifficulty', 'MapID')
    encounter_modes = modes('JournalEncounterXDifficulty', 'JournalEncounterID')
    item_modes = modes('JournalItemXDifficulty', 'JournalEncounterItemID')
    result = defaultdict(list)
    by_encounter = defaultdict(set)
    labels = dict(MODES)
    if edition == 'mop':
        labels[14] = 'Flexible'
        del labels[23]

    for entry in rows('JournalEncounterItem'):
        item, encounter = entry['ItemID'], entry['JournalEncounterID']
        boss = bosses.get(encounter)
        if not boss or boss['JournalInstanceID'] not in instances:
            continue
        instance = instances[boss['JournalInstanceID']]
        available = map_modes[instance['MapID']] & labels.keys()
        if encounter in encounter_modes:
            available &= encounter_modes[encounter]
        # KEEP: DifficultyMask may be zero even for Mythic-only drops. Use the linked IDs.
        # The encounter tests cover Blackhand, Anzu and the Lich King.
        if entry['ID'] in item_modes:
            available &= item_modes[entry['ID']]
        else:
            available -= {24, 33}
        if not available or not instance['Name_lang'] or not boss['Name_lang']:
            continue
        by_encounter[item, encounter].update(available)

    for (item, encounter), available in by_encounter.items():
        boss = bosses[encounter]
        instance = instances[boss['JournalInstanceID']]
        title = boss['Name_lang']
        if edition == 'retail' and encounter == '2740':
            title = "L'ura (Midnight Falls)"
        elif len(creatures[encounter]) == 1:
            actor = next(iter(creatures[encounter]))
            if re.sub(r'\W', '', actor.casefold()) != re.sub(r'\W', '', title.casefold()) and actor.casefold() not in title.casefold():
                title = f'{actor} ({title})'
        difficulties = list(dict.fromkeys(labels[k] for k in labels if k in available))
        result[item].append(dict(key='j' + encounter, boss=title,
                                 instance=instance['Name_lang'], modes=difficulties))
    if edition == 'mop':
        for item, boss, instance, difficulties in [
            ('50818', 'The Lich King', 'Icecrown Citadel', ['25-player Heroic']),
            ('45693', 'Yogg-Saron', 'Ulduar', ['25-player, no Keepers assisting']),
            ('32458', "Kael'thas Sunstrider", 'Tempest Keep, The Eye', ['25-player Normal']),
            ('49636', 'Onyxia', "Onyxia's Lair", ['10-player Normal', '25-player Normal']),
        ]:
            if not result[item]:
                result[item].append(dict(key='mop-' + item, boss=boss, instance=instance, modes=difficulties))
        # The Mists journal omits Blackwing Lair. The encounter rows are available separately.
        for key, name in [('firemaw','Firemaw'), ('ebonroc','Ebonroc'), ('flamegor','Flamegor'), ('nefarian','Nefarian')]:
            item = '19364' if name == 'Nefarian' else '19395'
            result[item].append(dict(key=key, boss=name, instance='Blackwing Lair', modes=['40-player']))
    for item, counts in SAMPLES[edition].items():
        if len(result[item]) != len(counts):
            raise ValueError(f'Check observed bosses for {item}')
        for record in result[item]:
            hit, total = counts[record['boss'].split()[0]]
            record.update(rate=round(100 * hit / total, 4), credit='Wowhead', sample=[hit, total])
    return result


def atlas(expansion, flavor):
    def source(name):
        sub = 'TBC/' if expansion else ''
        prefix = 'tbc-' if expansion else ''
        return get(f'{ATLAS}AtlasLootRevival/Data/{sub}{name}.lua', f'atlas/{prefix}{name}.lua')

    def sections(text, indent):
        pattern = '^' + (' ' * indent) + r'(?!items )([a-zA-Z0-9_]+) = \{\s*$'
        parts = re.split(pattern, text, flags=re.M)
        return zip(parts[1::2], parts[2::2])

    def field(text, key):
        value = re.search(r'^\s+' + key + r' = ("(?:[^"\\]|\\.)*"),', text, re.M)
        if not value:
            raise ValueError(f'Missing {key}: {text[:100]}')
        return json.loads(value[1])

    instances = dict(sections(source('Instances'), 4))
    result = defaultdict(list)
    for zone, block in sections(source('Loot'), 4):
        if zone not in instances:
            continue
        name = field(instances[zone], 'name')
        raid = field(instances[zone], 'contentType') == 'raid'
        size = (10 if zone in {'karazhan', 'zulaman'} else 25) if expansion else (
            20 if zone in {'zulgurub', 'ruins_of_ahnqiraj'} else 40)
        for key, encounter in sections(block, 8):
            if 'npcID' not in encounter and 'kind = ' not in encounter:
                continue
            boss = field(encounter, 'name')
            if field(encounter, 'kind') == 'trashDrops':
                continue
            for line in encounter.splitlines():
                match = re.match(r'\s*\{ itemID = (\d+), category = "loot"', line)
                if not match or 'condition =' in line or 'questID' in line:
                    continue
                if 'clientFlavors =' in line and f'{flavor} = true' not in line:
                    continue
                choices = [f'{size}-player'] if raid else ['Normal']
                if expansion and not raid:
                    choices = [mode for mode in ['Normal', 'Heroic'] if f'{mode.lower()} = true' in line]
                if not choices:
                    continue
                mode = 'h' if choices == ['Heroic'] else 'n'
                record = dict(key=f'a-{zone}-{key}-{mode}', boss=boss, instance=name, modes=choices)
                chance = re.search(r'dropChances = \{ ' + flavor + r' = ([\d.]+) \}', line)
                if chance and 0 < float(chance[1]) < 100 and len(choices) == 1:
                    record.update(rate=float(chance[1]), credit='AtlasLoot')
                result[match[1]].append(record)
    return result


def build():
    era = atlas(False, 'era')
    tbc = atlas(True, 'tbc')
    # Older raids also appear in the TBC client. Keep Era percentages out of TBC.
    for item, entries in atlas(False, 'tbc').items():
        tbc[item].extend(entries)

    files = {}
    for edition, rows in [('classic', era), ('tbc', tbc), ('retail', journal('retail')), ('mop', journal('mop'))]:
        with gzip.open(DATA / f'{edition}.bin', 'rt') as file:
            ids = {line.partition('\t')[0] for line in file}
        final = {}
        for item, entries in rows.items():
            if item not in ids:
                continue
            unique = {}
            for entry in entries:
                key = entry['key']
                if key in unique and unique[key] != entry:
                    raise ValueError((item, unique[key], entry))
                unique[key] = entry
            if unique:
                final[item] = list(unique.values())
        if len(final) < 1000:
            raise ValueError(f'Incomplete {edition} data')
        content = json.dumps(final, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()
        files[edition] = gzip.compress(content, compresslevel=9, mtime=0)
        print(edition, 'items', len(final), 'encounters', sum(map(len, final.values())),
              'multiple bosses', sum(len(v) > 1 for v in final.values()),
              'with rates', sum('rate' in r for entries in final.values() for r in entries))

    target = DATA / 'drops'
    target.mkdir(exist_ok=True)
    for key, blob in files.items():
        (target / f'{key}.bin').write_bytes(blob)


if __name__ == '__main__':
    build()
