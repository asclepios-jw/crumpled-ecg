"""믿기 어렵다는 표시가 맞는지 잰다(실험계획_v6.md): python tools/trust.py 결과.jsonl 저장.json"""
import json, sys
from pathlib import Path
import numpy as np
R = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R)); sys.path.insert(0, str(R / 'tools'))
from ecgpaper import measure as M
from summarize import load


def rates(ids, rows, rng=None):
    """rows: 환자 -> [(걸림, 틀림)]. 환자를 다시 뽑아 구간을 구한다."""
    tab = np.array([[sum(f and b for f, b in rows[i]), sum(f and not b for f, b in rows[i]), sum(not f and b for f, b in rows[i]), sum(not f and not b for f, b in rows[i])] for i in ids], float)
    def st(t):
        a, b, c, d = t; return np.array([c / max(c + d, 1), a / max(a + b, 1), a / max(a + b, 1) - c / max(c + d, 1), a / max(a + c, 1), b / max(b + d, 1), (a + b) / max(t.sum(), 1)])
    v = st(tab.sum(0)); rng = np.random.default_rng(3); n = len(ids); B = np.array([st(tab[rng.integers(0, n, n)].sum(0)) for _ in range(5000)]); lo, hi = np.percentile(B, (2.5, 97.5), 0)
    return {k: [round(float(x), 4) for x in t] for k, *t in zip(('wrong_if_pass', 'wrong_if_flag', 'diff', 'caught', 'false_alarm', 'flagged'), v, lo, hi)} | dict(n=int(tab.sum()), wrong=int(tab[:, [0, 2]].sum()))


def main(src, dst, skip=()):
    T = load(R / src); O = T.pop(('original', 0)); out = {}
    base = [k for k in T if k[0] not in ('copy', 'copydark', 'turn')]
    for name, keys in (('all', base), ('no_all3', [k for k in base if k != ('all', 3)])) + ((('copy_turn', [k for k in T if k not in base]),) if len(base) < len(T) else ()):
        rows = {i: [] for i in O}
        for k in keys:
            for i, r in T[k].items():
                if O[i]['qrs'] and r['qrs']: rows[i].append((r.get('mismatch') is None or r['mismatch'] > M.TRUST, abs(r['qrs'] - O[i]['qrs']) > 10))
        out[name] = rates([i for i in O if rows[i]], rows)
    out['by_cond'] = {f'{k}{l}': round(float(np.mean([r.get('mismatch') is None or r['mismatch'] > M.TRUST for r in D.values()])), 4) for (k, l), D in T.items()}
    json.dump(out, open(R / dst, 'w'), indent=1); return out


if __name__ == '__main__': print(json.dumps(main(*sys.argv[1:3]), indent=0))
