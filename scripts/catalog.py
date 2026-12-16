"""Build the edition indexes from pinned public DB2 exports. No API credentials."""
import csv
import gzip
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'output/catalog'
OUT = ROOT / 'src/data'
BUILDS = {
    'retail': '12.1.7.71423',
    'classic': '1.15.9.71313',
    'tbc': '2.5.6.71321',
    'mop': '5.5.4.71317',
    'titan': '3.80.2.71312',
}
LIST = 'https://github.com/wowdev/wow-listfile/releases/download/202612160030/community-listfile.csv'
FEATURED = [50818, 32458, 45693, 49636, 32768, 19364, 19019, 17182, 17204, 18563, 18564, 11784]


def get(url, name):
    file = CACHE / name
    if not file.exists():
        temp = file.with_suffix('.partial')
        subprocess.run(['curl', '--fail', '--location', '--silent', '--show-error',
                        '--max-time', '150', url, '-o', str(temp)], check=True)
        temp.replace(file)
    return file


def rows(table, build, *fields):
    url = f'https://wago.tools/db2/{table}/csv?build={build}'
    with get(url, f'{table}-{build}.csv').open(encoding='utf-8-sig', newline='') as f:
        reader = csv.reader(f)
        header = next(reader)
        indexes = [header.index(key) for key in fields]
        for row in reader:
            yield tuple(row[i] for i in indexes)


def icon_names():
    result = {}
    with get(LIST, 'community-listfile.csv').open(encoding='utf-8-sig') as file:
        for line in file:
            match = re.fullmatch(r'(\d+);interface/icons/([\w -]+)\.blp', line.strip(), re.I)
            if match:
                result[match[1]] = match[2].lower().replace(' ', '')
    if len(result) < 30000:
        raise ValueError('Incomplete icon list')
    return result


def pack(build, icons):
    catalog = {key: (kind, sub, icon) for key, kind, sub, icon in
               rows('Item', build, 'ID', 'ClassID', 'SubclassID', 'IconFileDataID')}
    appearances = dict(rows('ItemAppearance', build, 'ID', 'DefaultIconFileDataID'))
    fallback = {}
    for key, mod, ref in rows('ItemModifiedAppearance', build, 'ItemID', 'ItemAppearanceModifierID', 'ItemAppearanceID'):
        icon = appearances.get(ref)
        if icon in icons and (key not in fallback or mod == '0'):
            fallback[key] = icon

    # KEEP: Classic Era marks Deathcharger's Reins and other mounts as Miscellaneous.
    # ItemEffect category 330 identifies their use, covered by the Classic mount test.
    riding = set()
    if build == BUILDS['classic']:
        riding = {key for key, category in rows('ItemEffect', build, 'ParentItemID', 'SpellCategoryID')
                  if category == '330'}
    by_id = {}
    types = set()
    for key, raw, quality in rows('ItemSparse', build, 'ID', 'Display_lang', 'OverallQualityID'):
        name = ' '.join(raw.split()) or f'Item #{key}'
        kind, sub, file = catalog.get(key, ('-1', '-1', '0'))
        icon = icons.get(file) or icons.get(fallback.get(key), '')
        if key in by_id or not key.isdigit() or not quality.isdigit():
            raise ValueError(f'Bad item {key}')
        group = 'mount' if key in riding or (kind == '15' and sub == '5') else kind
        types.add(group)
        by_id[key] = (name, f'{key}\t{quality}\t{group}\t{icon}\t{name}')

    if len(by_id) < 20000 or 'Thunderfury' not in by_id['19019'][0]:
        raise ValueError(f'Unexpected DB2 data for {build}')
    featured = {str(v): i for i, v in enumerate(FEATURED)}
    order = sorted(by_id, key=lambda k: (featured.get(k, len(featured)), by_id[k][0].casefold(), int(k)))
    body = '\n'.join(by_id[key][1] for key in order).encode()
    return len(order), sorted(types), gzip.compress(body, compresslevel=9, mtime=0)


if __name__ == '__main__':
    CACHE.mkdir(parents=True, exist_ok=True)
    names = icon_names()
    indexes = {}
    versions = {}
    for edition, build in BUILDS.items():
        total, groups, content = pack(build, names)
        print(edition, build, total, len(content), flush=True)
        indexes[edition] = content
        versions[edition] = {'build': build, 'total': total, 'groups': groups}
    OUT.mkdir(parents=True, exist_ok=True)
    for edition, blob in indexes.items():
        (OUT / f'{edition}.bin').write_bytes(blob)
    (OUT / 'versions.json').write_text(json.dumps(versions, indent=2) + '\n')
