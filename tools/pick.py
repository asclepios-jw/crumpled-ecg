"""표본을 고른다. 환자를 먼저 섞어 나누므로 한 환자는 한 묶음에만, 기록 하나로만 들어간다.
  dev: 방법 맞추기 / eval1: 1차 평가 / hold2, hold3: 뒤 버전에서 처음 여는 묶음(그때까지 신호를 받지도 않는다)"""
import csv, json
from pathlib import Path
import numpy as np
R = Path(__file__).resolve().parent.parent; D = R / 'data/raw'
PER = dict(dev=5, eval1=14, hold2=14, hold3=14)
gl = {float(r['ecg_id']): r for r in csv.DictReader(open(D / 'ptb-xl-plus__features__unig_features.csv'))}
ge = {float(r['ecg_id']): r for r in csv.DictReader(open(D / 'ptb-xl-plus__features__12sl_features.csv'))}
ed = {float(r['ecg_id']): r for r in csv.DictReader(open(D / 'ptb-xl-plus__features__ecgdeli_features.csv'))}


def num(r, k):
    try: v = float(r[k]); return v if np.isfinite(v) else None
    except (KeyError, ValueError, TypeError): return None


rows, drop = [], dict(pacemaker=0, no_value=0)
for r in csv.DictReader(open(D / 'ptb-xl__ptbxl_database.csv')):
    i = int(r['ecg_id'])
    if r['pacemaker'].strip(): drop['pacemaker'] += 1; continue
    hr, qrs = num(ge.get(i, {}), 'HR_Ventr_Global'), num(ge.get(i, {}), 'QRS_Dur_Global')
    if hr is None or qrs is None: drop['no_value'] += 1; continue
    rows.append(dict(id=i, patient=r['patient_id'], file=r['filename_hr'], hr=hr, qrs=qrs,
                     hr_glasgow=num(gl.get(i, {}), 'HR_Ventr_Global'), qrs_glasgow=num(gl.get(i, {}), 'QRS_Dur_Global'),
                     qrs_ecgdeli=num(ed.get(i, {}), 'QRS_Dur_Global'),
                     cell=f"{'<60' if hr < 60 else '60-100' if hr <= 100 else '>100'}|{'<100' if qrs < 100 else '100-119' if qrs < 120 else '>=120'}"))
rng = np.random.default_rng(20261226)
rng.shuffle(rows)
used, out = set(), {k: [] for k in PER}
cells = sorted({r['cell'] for r in rows}); size = {c: len({r['patient'] for r in rows if r['cell'] == c}) for c in cells}
for c in sorted(cells, key=size.get):          # 드문 칸부터
    q = [r for r in rows if r['cell'] == c]
    for split, n in PER.items():
        k = 0
        for r in q:
            if k == n: break
            if r['patient'] in used: continue
            used.add(r['patient']); out[split].append(r); k += 1
        assert k == n, (c, split, k)
# 환자 번호는 남기지 않는다. 서로 다른 환자라는 것만 확인해 둔다
assert len(used) == sum(len(v) for v in out.values())
for v in out.values():
    for r in v: del r['patient']
    v.sort(key=lambda r: r['id'])
(R / 'data/split.json').write_text(json.dumps(dict(seed=20261226, dropped=drop, patients_per_cell=size, splits=out), ensure_ascii=False, indent=1))
print(drop, size, {k: len(v) for k, v in out.items()})
