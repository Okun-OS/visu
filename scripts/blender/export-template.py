"""
Export der Vorlage „Realistic Penis Rigged“ (ThineCrawler) für Visu – ausführen mit Blender als Python-Modul:

    python3 -m venv .venv-bpy && .venv-bpy/bin/pip install bpy==5.3.1
    .venv-bpy/bin/python scripts/blender/export-template.py <Realistic_Penis_Rigged.blend> assets-private/genital-template

Ergebnis (nie einchecken, siehe docs/vorlagenmodell.md): penis.obj, scrotum.obj, penis.glans.bin (Eichelmaske),
hints.json (Basis, Spitze, Dorsalrichtung). Die Blender-Datei wird OHNE Ausführung eingebetteter Skripte geöffnet.
Ausgewertet wird das Netz mit allen Modifikatoren (Unterteilung, Anschmiegen an die hochaufgelöste Skulptur);
der Hodensack wird über die Gewichtsgruppen „scrotum.*“ abgetrennt, die Eichel über die Gruppe „Glans“ markiert.
"""
import sys, json
import bpy
from mathutils import Vector
bpy.context.preferences.filepaths.use_scripts_auto_execute = False
src, outdir = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=src, load_ui=False, use_scripts=False)
obj = bpy.data.objects['Penis']
arm = bpy.data.objects['Cock Rig']
dg = bpy.context.evaluated_depsgraph_get()
ev = obj.evaluated_get(dg)
me = ev.to_mesh()
mw = obj.matrix_world
gidx = {g.index: g.name for g in obj.vertex_groups}
def w(v, prefix):
    return sum(g.weight for g in v.groups if gidx.get(g.group, '').startswith(prefix))
def wx(v, name):
    return sum(g.weight for g in v.groups if gidx.get(g.group, '') == name)
scro = [w(v, 'scrotum') for v in me.vertices]
glans = [wx(v, 'Glans') for v in me.vertices]
uv = me.uv_layers.active.data
parts = {'penis': [], 'scrotum': []}
for p in me.polygons:
    s = sum(scro[i] for i in p.vertices) / len(p.vertices)
    parts['scrotum' if s > 0.5 else 'penis'].append(p)
for name, polys in parts.items():
    vmap = {}
    vs, vts, fs, gl = [], [], [], []
    for p in polys:
        ids = []
        for li in p.loop_indices:
            vi = me.loops[li].vertex_index
            u = tuple(round(c, 6) for c in uv[li].uv)
            key = (vi, u)
            if key not in vmap:
                co = mw @ me.vertices[vi].co
                vs.append(co); vts.append(u); gl.append(1 if glans[vi] > 0.5 else 0); vmap[key] = len(vs)
            ids.append(vmap[key])
        for k in range(1, len(ids) - 1):
            fs.append((ids[0], ids[k], ids[k + 1]))
    with open(f'{outdir}/{name}.obj', 'w') as f:
        for v in vs: f.write(f'v {v.x:.6f} {v.y:.6f} {v.z:.6f}\n')
        for t in vts: f.write(f'vt {t[0]:.6f} {t[1]:.6f}\n')
        for a, b, c in fs: f.write(f'f {a}/{a} {b}/{b} {c}/{c}\n')
    with open(f'{outdir}/{name}.glans.bin', 'wb') as f:
        f.write(bytes(gl))
    print(name, len(vs), 'verts', len(fs), 'tris', sum(gl), 'glans')
# Hinweise: Basis = Kopf des ersten Schaftknochens, Spitze = am weitesten vorn liegender Eichel-Vertex
pb = arm.pose.bones
base = arm.matrix_world @ pb['DEF.Shaft'].head
end = arm.matrix_world @ pb['DEF.Shaft.004'].tail
axis = (end - base).normalized()
best, tip = -1e9, None
for i, v in enumerate(me.vertices):
    if glans[i] < 0.5 or scro[i] > 0.5: continue
    co = mw @ v.co
    d = (co - base).dot(axis)
    if d > best: best, tip = d, co
up = Vector((0, 0, 1))
dorsal = (up - axis * up.dot(axis)).normalized()
hints = {'base': list(base), 'tip': list(tip), 'dorsal': list(dorsal), 'axis': list(axis)}
json.dump(hints, open(f'{outdir}/hints.json', 'w'), indent=2)
print('hints', json.dumps({k: [round(x, 4) for x in v] for k, v in hints.items()}))
