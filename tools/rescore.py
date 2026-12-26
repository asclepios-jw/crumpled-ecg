"""저장해 둔 되살린 신호를 다시 잰다(사진 만들기와 되살리기를 되풀이하지 않는다).
python tools/rescore.py dev results/v2_dev.jsonl results/새파일.jsonl  # .tmp/sig_v2_dev의 신호를 씀"""
import json, sys
from pathlib import Path
import numpy as np
R = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R)); sys.path.insert(0, str(R / 'tools'))
from ecgpaper import data, measure as M
from run_eval import compare


def main(name, src, dst):
    S = R / f'.tmp/sig_{Path(src).stem}'; O = {r['id']: M.cut(data.load(r['id'])) for r in data.split(name)}
    with open(R / dst, 'w') as f:
        for l in open(R / src):
            r = json.loads(l); i = r['id']; row = {k: r[k] for k in ('id', 'kind', 'level')}
            if r['kind'] == 'original': row |= M.measure(O[i])
            else:
                p = S / f"{i}_{r['kind']}{r['level']}.npz"
                row |= (lambda L: M.measure(L) | dict(mismatch=M.mismatch(L)) | compare(L, O[i]))({k: v.astype(float) for k, v in np.load(p).items()}) if p.exists() else dict(hr=None, qrs=None, why=r['why'])
            f.write(json.dumps(row, ensure_ascii=False) + '\n')


if __name__ == '__main__': main(*sys.argv[1:4])
