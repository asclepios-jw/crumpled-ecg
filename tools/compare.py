"""두 결과를 같은 환자끼리 견준다: python tools/compare.py 옛것.jsonl 새것.jsonl [저장할 json]"""
import json, sys
from pathlib import Path
import numpy as np
R = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R / 'tools'))
from summarize import boot, load, spread


def table(a, b):
    A, B = load(a), load(b); O = A[('original', 0)]; rng = np.random.default_rng(2); out = {}
    for k in [k for k in A if k in B and k[0] != 'original']:
        ids = [i for i in O if O[i]['qrs'] and i in B[k] and i in A[k]]; e = {}; row = dict(n=len(ids))
        for n, T in (('old', A), ('new', B)):
            q = np.array([(T[k][i]['qrs'] or np.nan) - O[i]['qrs'] for i in ids]); h = np.array([(T[k][i]['hr'] or np.nan) - O[i]['hr'] for i in ids])
            r = [np.median([v for v in T[k][i]['r'].values() if v is not None] or [0]) if 'r' in T[k][i] else 0 for i in ids]
            med = lambda key: (lambda v: round(float(np.median(v)), 4) if v else None)([float(np.median(list(x))) for x in ([y for y in T[k][i].get(key, {}).values() if y is not None] for i in ids) if x])
            e[n] = (np.abs(np.nan_to_num(q, nan=99)) <= 10).astype(float); row[n] = dict(qrs10=round(float(e[n].mean()), 4), hr5=round(float((np.abs(np.nan_to_num(h, nan=99)) <= 5).mean()), 4), qrs_fail=round(float(np.isnan(q).mean()), 4), r=round(float(np.median(r)), 4), height=med('height'), rmse=med('rmse'), qrs_err=spread(q[np.isfinite(q)]))
        row['diff'] = boot(e['new'] - e['old'], rng); row['diff9875'] = boot(e['new'] - e['old'], rng, .625); out[f'{k[0]}{k[1]}'] = row
    return out


if __name__ == '__main__':
    t = table(R / sys.argv[1], R / sys.argv[2])
    for k, r in t.items(): print(f"{k:9s} n={r['n']} QRS10 {r['old']['qrs10']:.3f} -> {r['new']['qrs10']:.3f} 차이 {r['diff']}  HR5 {r['old']['hr5']:.3f} -> {r['new']['hr5']:.3f}  못잼 {r['old']['qrs_fail']:.3f} -> {r['new']['qrs_fail']:.3f}  r {r['old']['r']:.3f} -> {r['new']['r']:.3f}  높이비 {r['old']['height']} -> {r['new']['height']}  rmse {r['old']['rmse']} -> {r['new']['rmse']}  치우침/sd {r['old']['qrs_err'].get('bias')}/{r['old']['qrs_err'].get('sd')} -> {r['new']['qrs_err'].get('bias')}/{r['new']['qrs_err'].get('sd')}")
    if len(sys.argv) > 3: json.dump(t, open(R / sys.argv[3], 'w'), indent=1)
