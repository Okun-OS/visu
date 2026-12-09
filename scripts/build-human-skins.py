#!/usr/bin/env python3
"""
Hauttexturen für den realistischen Körper (MakeHuman-Community, Asset-Paket „skins02“, CC0).

Ablauf: Download (Cache .cache/makehuman-skins) → Lizenz je Asset aus packs/skins02.json prüfen (muss CC0 sein)
→ gewählte Texturen als JPEG nach public/assets/human/skins/ → skins.json mit Quellen, Autoren, Lizenz und mittlerer
Hautfarbe (Torso-Ausschnitt, sRGB) für die Anpassung an den gewählten Hautton.

Aufruf: python3 scripts/build-human-skins.py   (benötigt Pillow)
"""
import hashlib
import io
import json
import os
import sys
import urllib.request
import zipfile

from PIL import Image, ImageStat

URL = 'https://files.makehumancommunity.org/asset_packs/skins02/skins02_cc0.zip'
CACHE = '.cache/makehuman-skins/skins02_cc0.zip'
OUT = 'public/assets/human/skins'

# Hell: Farbe „Toigo light skin“ (neutralste helle Variante; „Bronze“ ist zu orange, „Aksel“ hat ein geschminktes Auge),
# Relief aus „Aksel“ (gleiches MakeHuman-UV-Layout). Dunkel: Mindfront, Farbe + Relief.
SKINS = [
    {
        'id': 'light',
        'albedo': ('toigo_light_skin_male_freckles', 'young_lightskinned_male_diffuse_Freckles.png'),
        'normal': ('mindfront_aksel_skin', 'Aksel_Skin_NRM.png'),
    },
    {
        'id': 'dark',
        'albedo': ('mindfront_skin_male_african_middleage', 'skin_male_african_middleage.png'),
        'normal': ('mindfront_skin_male_african_middleage', 'skin_male_african_middleage_NRM.png'),
    },
]


def fail(msg: str) -> None:
    sys.stderr.write(f'✗ {msg}\n')
    sys.exit(1)


def load_zip() -> zipfile.ZipFile:
    if not os.path.exists(CACHE):
        os.makedirs(os.path.dirname(CACHE), exist_ok=True)
        with urllib.request.urlopen(URL, timeout=300) as r, open(CACHE, 'wb') as f:
            f.write(r.read())
    return zipfile.ZipFile(CACHE)


def main() -> None:
    z = load_zip()
    meta = json.loads(z.read('packs/skins02.json'))
    os.makedirs(OUT, exist_ok=True)
    result = []
    for s in SKINS:
        entry = {'id': s['id'], 'sources': []}
        for kind in ('albedo', 'normal'):
            asset, fname = s[kind]
            info = meta.get(asset)
            if not info or info.get('license') != 'CC0':
                fail(f'Kein CC0-Vermerk für {asset}')
            data = z.read(f'skins/{asset}/{fname}')
            img = Image.open(io.BytesIO(data)).convert('RGB')
            out_name = f"{s['id']}-{kind}.jpg"
            buf = io.BytesIO()
            img.save(buf, 'JPEG', quality=90 if kind == 'albedo' else 93, optimize=True)
            with open(os.path.join(OUT, out_name), 'wb') as f:
                f.write(buf.getvalue())
            entry[kind] = out_name
            entry['sources'].append(
                {
                    'kind': kind,
                    'asset': asset,
                    'file': fname,
                    'author': info.get('author'),
                    'license': info.get('license'),
                    'source': info.get('source'),
                    'sha256': hashlib.sha256(data).hexdigest(),
                }
            )
            if kind == 'albedo':
                # Mittlere Hautfarbe auf Brust/Bauch der Vorderseite (UV-Atlas, Bildkoordinaten oben links)
                w, h = img.size
                patch = img.crop((int(w * 0.25), int(h * 0.2), int(w * 0.45), int(h * 0.4)))
                entry['meanSrgb'] = [round(m / 255, 4) for m in ImageStat.Stat(patch).mean]
            print(f"✓ {out_name} ({img.size[0]}×{img.size[1]}) aus {asset} von {info.get('author')}, {info.get('license')}")
        result.append(entry)
    with open(os.path.join(OUT, 'skins.json'), 'w', encoding='utf8') as f:
        json.dump({'pack': 'skins02 (MakeHuman Community)', 'url': URL, 'skins': result}, f, ensure_ascii=False, indent=2)
    lines = [
        '# Hauttexturen (CC0)',
        '',
        'Quelle: MakeHuman Community, Asset-Paket „skins02“ (natürliche männliche Häute), alle Assets CC0.',
        f'Download: {URL}',
        '',
    ]
    for e in result:
        for src in e['sources']:
            lines.append(f"- `{e['id']}-{src['kind']}.jpg`: {src['asset']} / {src['file']} – {src['author']}, {src['license']} ({src['source']})")
    with open(os.path.join(OUT, 'LICENSE.md'), 'w', encoding='utf8') as f:
        f.write('\n'.join(lines) + '\n')


if __name__ == '__main__':
    main()
