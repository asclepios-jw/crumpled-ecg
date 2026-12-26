"""실험계획_v10.md의 판정을 한 파일로 모은다: python tools/final.py 새것.jsonl v1방법.jsonl 표시.json 저장.json"""
import json, sys
from pathlib import Path
import numpy as np
R = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R / 'tools'))
from summarize import boot, load

N, V = load(R / sys.argv[1]), load(R / sys.argv[2]); O = N[('original', 0)]; ids = [i for i in O if O[i]['qrs']]; rng = np.random.default_rng(10)
hit = lambda T, k: np.array([T[k][i]['qrs'] is not None and abs(T[k][i]['qrs'] - O[i]['qrs']) <= 10 for i in ids], float)
out = dict(n=len(ids), repeat={}, similar={})
for k in (('blur', 3), ('all', 2), ('base', 0), ('all', 3)):
    a, b = hit(V, k), hit(N, k); d = boot(b - a, rng, 1.25); out['repeat'][f'{k[0]}{k[1]}'] = dict(old=round(a.mean(), 4), new=round(b.mean(), 4), diff975=d, better=d[1] > 0, judged=k in (('blur', 3), ('all', 2)))
for k, ref in ((('copy', 1), ('base', 0)), (('copy', 2), ('base', 0)), (('copydark', 1), ('all', 1)), (('copydark', 2), ('all', 2)), (('turn', 1), ('all', 1)), (('turn', 2), ('all', 1))):
    a, b = hit(N, ref), hit(N, k); d = boot(b - a, rng); out['similar'][f'{k[0]}{k[1]}'] = dict(ref=f'{ref[0]}{ref[1]}', ref_rate=round(a.mean(), 4), rate=round(b.mean(), 4), diff95=d, similar=d[1] > -.10, judged=k in (('copy', 2), ('copydark', 1), ('turn', 1), ('turn', 2)))
t = json.load(open(R / sys.argv[3])); a = t['all']; out['trust'] = dict(wrong_if_pass=a['wrong_if_pass'], wrong_if_flag=a['wrong_if_flag'], caught_without_all3=t['no_all3']['caught'][0], ok=a['wrong_if_pass'][0] <= .05 and a['wrong_if_flag'][0] >= 5 * a['wrong_if_pass'][0])
json.dump(out, open(R / sys.argv[4], 'w'), indent=1, default=lambda x: x.item()); print(json.dumps(out, indent=0, default=lambda x: x.item()))
