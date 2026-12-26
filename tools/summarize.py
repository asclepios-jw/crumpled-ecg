"""평가 결과를 실험계획.md의 지표로 모은다: python tools/summarize.py eval1 results/v1_eval1.jsonl results/v1_summary.json"""
import json, sys
from collections import Counter
from pathlib import Path
import numpy as np
R = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R))
from ecgpaper import data
NB = 10000


def boot(x, rng, lo=2.5):
    """환자(행) 단위로 다시 뽑은 평균의 구간."""
    x = np.asarray(x, float); n = len(x); m = np.array([x[rng.integers(0, n, (500, n))].mean(1) for _ in range(NB // 500)]).ravel()
    return [round(float(v), 4) for v in (x.mean(), *np.percentile(m, (lo, 100 - lo)))]


def spread(e):
    e = np.asarray(e, float); return dict(n=len(e), bias=round(float(e.mean()), 2), sd=round(float(e.std(ddof=1)), 2), medabs=round(float(np.median(abs(e))), 2), p95abs=round(float(np.percentile(abs(e), 95)), 2)) if len(e) > 1 else dict(n=len(e))


def load(p):
    T = {}
    for l in open(p):
        r = json.loads(l); T.setdefault((r['kind'], r['level']), {})[r['id']] = r
    return T


def summarize(name, src):
    rng = np.random.default_rng(1); T = load(src); ref = {r['id']: r for r in data.split(name)}; O = T.pop(('original', 0)); ids = sorted(O); assert set(ids) == set(ref)
    okq = [i for i in ids if O[i]['qrs']]; okh = [i for i in ids if O[i]['hr']]
    out = dict(split=name, n=len(ids), qrs_ref_missing=len(ids) - len(okq), hr_ref_missing=len(ids) - len(okh), cond={}, vs_base={}); hit = {}
    for (k, l), D in T.items():
        assert set(D) == set(ids)
        dq = {i: D[i]['qrs'] - O[i]['qrs'] for i in okq if D[i]['qrs']}; dh = {i: D[i]['hr'] - O[i]['hr'] for i in okh if D[i]['hr']}
        hq, hh = [abs(dq.get(i, 99)) <= 10 for i in okq], [abs(dh.get(i, 99)) <= 5 for i in okh]; hit[k, l] = np.array(hq, float)
        med = lambda key: [float(np.median(v)) for v in ([x for x in D[i].get(key, {}).values() if x is not None] for i in ids) if v]
        out['cond'][f'{k}{l}'] = dict(kind=k, level=l, qrs10=boot(hq, rng), hr5=boot(hh, rng), qrs_fail=boot([i not in dq for i in okq], rng), hr_fail=boot([i not in dh for i in okh], rng),
            qrs_err=spread(list(dq.values())), hr_err=spread(list(dh.values())), r=round(float(np.median(med('r'))), 4) if med('r') else None, rmse=round(float(np.median(med('rmse'))), 4) if med('r') else None,
            n_wave=len(med('r')), why=dict(Counter(D[i]['why'] for i in ids if D[i]['why']).most_common()))
    for k in ('tilt', 'shadow', 'crumple', 'blur'):
        d = hit[k, 3] - hit['base', 0]; b = boot(d, rng, .625); out['vs_base'][k] = dict(diff=b, level='98.75%', worse=b[2] < 0)
    d = hit['all', 3] - hit['base', 0]; out['vs_base']['all'] = dict(diff=boot(d, rng), level='95%')
    q = np.array([[O[i]['qrs'], ref[i]['qrs'], ref[i]['qrs_glasgow']] for i in okq]); h = np.array([[O[i]['hr'], ref[i]['hr'], ref[i]['hr_glasgow']] for i in okh])
    out['method'] = dict(qrs_vs_12sl=spread(q[:, 0] - q[:, 1]), qrs_vs_glasgow=spread(q[:, 0] - q[:, 2]), glasgow_vs_12sl=spread(q[:, 2] - q[:, 1]), hr_vs_12sl=spread(h[:, 0] - h[:, 1]), hr_glasgow_vs_12sl=spread(h[:, 2] - h[:, 1]),
        qrs10_vs_12sl=boot(abs(q[:, 0] - q[:, 1]) <= 10, rng), qrs10_glasgow_vs_12sl=boot(abs(q[:, 2] - q[:, 1]) <= 10, rng), hr5_vs_12sl=boot(abs(h[:, 0] - h[:, 1]) <= 5, rng))
    return out


if __name__ == '__main__':
    s = summarize(sys.argv[1], R / sys.argv[2]); json.dump(s, open(R / sys.argv[3], 'w'), ensure_ascii=False, indent=1)
    print('n', s['n'], '원래 신호에서 QRS 못 잼', s['qrs_ref_missing'])
    for k, c in s['cond'].items():
        e = c['qrs_err']; print(f"{k:9s} QRS10 {c['qrs10'][0]:.3f} [{c['qrs10'][1]:.3f},{c['qrs10'][2]:.3f}] 못잼 {c['qrs_fail'][0]:.3f} 치우침 {e.get('bias')} sd {e.get('sd')} |e| {e.get('medabs')}  HR5 {c['hr5'][0]:.3f} 못잼 {c['hr_fail'][0]:.3f}  r {c['r']} rmse {c['rmse']} (n={c['n_wave']})", c['why'])
    print(json.dumps(s['vs_base'])); print(json.dumps(s['method'], indent=0))
