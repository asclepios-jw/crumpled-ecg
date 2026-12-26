"""한 묶음을 모든 조건으로 찍고, 되살리고, 잰다: python tools/run_eval.py eval1 results/v1_eval1.jsonl
되살린 신호는 .tmp/sig_<묶음>/에 남겨 다시 잴 수 있게 한다. 이미 끝난 기록은 건너뛴다."""
import json, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import cv2, numpy as np
R = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R))
from ecgpaper import data, digitize as D, measure as M, paper as P, photo
CONDS = [('base', 0, {})] + [(k, l, {k: l}) for k in photo.KINDS for l in (1, 2, 3)] + [('all', l, dict.fromkeys(photo.KINDS, l)) for l in (1, 2, 3)]


def compare(out, o):
    r, e, n = {}, {}, {}
    for k in o:
        ok = np.isfinite(out[k]); n[k] = round(1 - float(ok.mean()), 4)
        if ok.mean() < .5: r[k] = e[k] = None; continue
        a, b = out[k][ok], o[k][ok]; a, b = a - np.median(a), b - np.median(b)
        r[k] = round(float(np.corrcoef(a, b)[0, 1]), 4) if a.std() > 0 and b.std() > 0 else None; e[k] = round(float(np.sqrt(np.mean((a - b) ** 2))), 4)
    return dict(r=r, rmse=e, lost=n)


def one(a):
    r, save = a; cv2.setNumThreads(1)
    sig = data.load(r['id']); o = M.cut(sig); img = P.render(sig, f"PTB-XL {r['id']:05d}"); rows = [dict(id=r['id'], kind='original', level=0, **M.measure(o))]
    for kind, lv, c in CONDS:
        ph = photo.make(img, c, r['id']); row = dict(id=r['id'], kind=kind, level=lv)
        try:
            out = D.digitize(ph.img); np.savez_compressed(save / f"{r['id']}_{kind}{lv}.npz", **{k: v.astype('f4') for k, v in out.items()})
            row |= M.measure(out) | compare(out, o)
        except D.Fail as e: row |= dict(hr=None, qrs=None, why=str(e))
        rows.append(row)
    return rows


if __name__ == '__main__':
    name, dst = sys.argv[1], R / sys.argv[2]; save = R / f'.tmp/sig_{dst.stem}'; save.mkdir(parents=True, exist_ok=True)
    done = {json.loads(l)['id'] for l in open(dst)} if dst.exists() else set()
    todo = [(r, save) for r in data.split(name) if r['id'] not in done]
    with ProcessPoolExecutor(4) as ex, open(dst, 'a') as f:
        for n, rows in enumerate(ex.map(one, todo), 1):
            f.write(''.join(json.dumps(r, ensure_ascii=False) + '\n' for r in rows)); f.flush(); print(n, '/', len(todo), flush=True)
