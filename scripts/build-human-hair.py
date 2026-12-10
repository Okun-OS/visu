#!/usr/bin/env python3
"""
Erzeugt die Frisur für die Referenzfrauen (public/assets/human/hair-long01.*) aus dem CC0-Systempaket der
MakeHuman-Community (makehuman_system_assets_cc0.zip, Ordner hair/long01).

Lizenz der Quelldateien: „This asset was explicitly released as CC0 in september 2020“ (Kopf jeder Textdatei;
wird geprüft). Statt des ganzen Pakets (≈ 280 MB) werden per HTTP-Range nur die benötigten Dateien geladen.

Ablauf: Dateien laden (Cache .cache/makehuman-hair) → Proxy (.mhclo) auf die Vertex-Nummern des weiblichen
Körper-Assets umrechnen (Körpergruppe + Haar-Hilfsform, siehe build-human-assets.mjs) → Render-Vertices aus
(Vertex, UV)-Paaren, Dreiecke → Binärdatei + Manifest; Textur verkleinert als WebP mit Alpha.

Aufruf (nach `node scripts/build-human-assets.mjs female`): python3 scripts/build-human-hair.py
"""
import hashlib
import io
import json
import os
import re
import ssl
import struct
import urllib.request
import zlib

from PIL import Image

URL = 'https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip'
NAME = 'long01'
FILES = [f'hair/{NAME}/{NAME}.mhclo', f'hair/{NAME}/{NAME}.obj', f'hair/{NAME}/{NAME}.mhmat', f'hair/{NAME}/{NAME}_diffuse.png']
CACHE = '.cache/makehuman-hair'
BASE_OBJ = '.cache/makehuman/3dobjs__base.obj'
OUT = 'public/assets/human'
TEX_SIZE = 1024


def ssl_ctx():
    ca = '/root/.ccr/ca-bundle.crt'
    return ssl.create_default_context(cafile=ca) if os.path.exists(ca) else ssl.create_default_context()


def fetch_range(a, b):
    req = urllib.request.Request(URL, headers={'Range': f'bytes={a}-{b}'})
    with urllib.request.urlopen(req, context=ssl_ctx(), timeout=180) as r:
        return r.read()


def zip_entries():
    head = urllib.request.urlopen(urllib.request.Request(URL, method='HEAD'), context=ssl_ctx(), timeout=60)
    size = int(head.headers['Content-Length'])
    tail = fetch_range(size - 70000, size - 1)
    i = tail.rfind(b'PK\x05\x06')
    cd_size, cd_off = struct.unpack('<II', tail[i + 12:i + 20])
    if cd_off == 0xFFFFFFFF:
        j = tail.rfind(b'PK\x06\x06')
        cd_size, cd_off = struct.unpack('<QQ', tail[j + 40:j + 56])
    cd = fetch_range(cd_off, cd_off + cd_size - 1)
    p = 0
    out = {}
    while p < len(cd) and cd[p:p + 4] == b'PK\x01\x02':
        method, _crc, csize, usize, nlen, xlen, clen, lho = struct.unpack('<10xH4xIIIHHH8xI', cd[p:p + 46])
        name = cd[p + 46:p + 46 + nlen].decode('utf-8', 'replace')
        out[name] = (method, csize, lho)
        p += 46 + nlen + xlen + clen
    return out


def load_files():
    os.makedirs(CACHE, exist_ok=True)
    missing = [f for f in FILES if not os.path.exists(os.path.join(CACHE, f.replace('/', '__')))]
    if missing:
        entries = zip_entries()
        for f in missing:
            method, csize, lho = entries[f]
            lh = fetch_range(lho, lho + 29)
            nlen, xlen = struct.unpack('<HH', lh[26:30])
            data = fetch_range(lho + 30 + nlen + xlen, lho + 30 + nlen + xlen + csize - 1)
            if method == 8:
                data = zlib.decompress(data, -15)
            with open(os.path.join(CACHE, f.replace('/', '__')), 'wb') as fh:
                fh.write(data)
    return {f: open(os.path.join(CACHE, f.replace('/', '__')), 'rb').read() for f in FILES}


def groups_of(obj_text):
    groups, cur = {}, None
    for line in obj_text.splitlines():
        if line.startswith('g '):
            cur = line[2:].strip()
        elif line.startswith('f '):
            for tok in line.split()[1:]:
                groups.setdefault(cur, set()).add(int(tok.split('/')[0]) - 1)
    return groups


def main():
    files = load_files()
    for f in FILES:
        if not f.endswith('.png') and b'released as CC0' not in files[f][:600]:
            raise SystemExit(f'Kein CC0-Vermerk: {f}')
    manifest = json.load(open(os.path.join(OUT, 'hm08-female.json')))
    hair_extra = manifest['extras']['helper-hair']
    groups = groups_of(open(BASE_OBJ).read())
    body = sorted(groups['body'])
    helper = sorted(groups['helper-hair'])
    if len(helper) != hair_extra['count'] or len(body) != manifest['renderVertexCount']:
        raise SystemExit('Körper-Asset passt nicht (zuerst build-human-assets.mjs female ausführen)')
    remap = {orig: i for i, orig in enumerate(body)}
    for k, orig in enumerate(helper):
        remap[orig] = hair_extra['start'] + k

    # Proxy: je Haar-Vertex drei Anker (Gewichte) und ein Versatz in Maßstabseinheiten – genau so viele Zeilen wie
    # die OBJ-Datei Vertices hat (danach können z. B. „delete_verts“-Listen folgen)
    obj = files[f'hair/{NAME}/{NAME}.obj'].decode('utf-8')
    n_obj = sum(1 for line in obj.splitlines() if line.startswith('v '))
    mh = files[f'hair/{NAME}/{NAME}.mhclo'].decode('utf-8')
    scale = {}
    refs, weights, offsets = [], [], []
    started = False
    for line in mh.splitlines():
        p = line.split()
        if not p or p[0].startswith('#'):
            continue
        if p[0] in ('x_scale', 'y_scale', 'z_scale'):
            scale[p[0][0]] = [remap[int(p[1])], remap[int(p[2])], float(p[3])]
        elif p[0] == 'verts':
            started = True
        elif not re.fullmatch(r'\d+', p[0]):
            continue  # weitere Kopfzeilen (material, z_depth, …) oder Abschnitte nach den Vertices
        elif started and len(refs) // 3 < n_obj:
            if len(p) == 9:
                refs += [remap[int(x)] for x in p[:3]]
                weights += [float(x) for x in p[3:6]]
                offsets += [float(x) for x in p[6:9]]
            elif len(p) == 1:
                refs += [remap[int(p[0])]] * 3
                weights += [1.0, 0.0, 0.0]
                offsets += [0.0, 0.0, 0.0]
            else:
                raise SystemExit(f'Unerwartete Proxy-Zeile: {line}')
    nv = len(refs) // 3

    if nv != n_obj or len(scale) != 3:
        raise SystemExit('Proxy unvollständig')

    # Geometrie: Render-Vertices aus (Vertex, UV)
    vt = []
    pairs, render_v, render_uv, tris = {}, [], [], []
    for line in obj.splitlines():
        if line.startswith('vt '):
            _, u, w = line.split()[:3]
            vt.append((float(u), float(w)))
        elif line.startswith('f '):
            corners = []
            for tok in line.split()[1:]:
                a = tok.split('/')
                vi, ti = int(a[0]) - 1, int(a[1]) - 1
                key = (vi, ti)
                if key not in pairs:
                    pairs[key] = len(render_v)
                    render_v.append(vi)
                    render_uv += list(vt[ti])
                corners.append(pairs[key])
            for k in range(1, len(corners) - 1):
                tris += [corners[0], corners[k], corners[k + 1]]
    if max(render_v) >= nv:
        raise SystemExit('Proxy und OBJ passen nicht zusammen')

    # Textur: 1024², WebP mit Alpha
    img = Image.open(io.BytesIO(files[f'hair/{NAME}/{NAME}_diffuse.png'])).convert('RGBA').resize((TEX_SIZE, TEX_SIZE), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, 'WEBP', quality=88, method=6)
    with open(os.path.join(OUT, f'hair-{NAME}.webp'), 'wb') as fh:
        fh.write(buf.getvalue())

    chunks, offset = [], 0

    def push(arr_bytes, align=4):
        nonlocal offset
        pad = (-offset) % align
        if pad:
            chunks.append(b'\0' * pad)
            offset += pad
        at = offset
        chunks.append(arr_bytes)
        offset += len(arr_bytes)
        return at

    meta = {
        'format': 'visu-hair',
        'version': 1,
        'name': NAME,
        'basemesh': 'hm08-female',
        'proxyVertexCount': nv,
        'renderVertexCount': len(render_v),
        'triangleCount': len(tris) // 3,
        'scale': scale,
        'refsOffset': push(struct.pack(f'<{len(refs)}H', *refs)),
        'weightsOffset': push(struct.pack(f'<{len(weights)}f', *weights)),
        'offsetsOffset': push(struct.pack(f'<{len(offsets)}f', *offsets)),
        'renderBaseOffset': push(struct.pack(f'<{len(render_v)}H', *render_v)),
        'uvOffset': push(struct.pack(f'<{len(render_uv)}f', *render_uv)),
        'indicesOffset': push(struct.pack(f'<{len(tris)}H', *tris)),
        'texture': f'hair-{NAME}.webp',
    }
    binary = b''.join(chunks)
    meta['binSha256'] = hashlib.sha256(binary).hexdigest()
    meta['sources'] = [{'file': f, 'sha256': hashlib.sha256(files[f]).hexdigest()} for f in FILES]
    meta['license'] = 'CC0 1.0 (MakeHuman-Systempaket, „released as CC0 in september 2020“)'
    with open(os.path.join(OUT, f'hair-{NAME}.bin'), 'wb') as fh:
        fh.write(binary)
    with open(os.path.join(OUT, f'hair-{NAME}.json'), 'w') as fh:
        json.dump(meta, fh, indent=1)
    print(f'Frisur {NAME}: {nv} Proxy-Vertices, {len(render_v)} Render-Vertices, {len(tris) // 3} Dreiecke, '
          f'{len(binary) // 1024} KB + Textur {len(buf.getvalue()) // 1024} KB')


if __name__ == '__main__':
    main()
