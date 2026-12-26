"""한 묶음을 모든 조건으로 찍고, 되살리고, 잰다: python tools/run_eval.py eval1 results/v1_eval1.jsonl [조건,조건] [되살리기 모듈]
예: python tools/run_eval.py dev results/v2_dev_old.jsonl base0,all3 digitize_v1
되살린 신호는 .tmp/sig_<묶음>/에 남겨 다시 잴 수 있게 한다. 이미 끝난 기록은 건너뛴다."""
import importlib, json, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import cv2, numpy as np
R = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R))
from ecgpaper import data; from ecgpaper import measure as M, paper as P, photo
CONDS = [('base', 0, {})] + [(k, l, {k: l}) for k in photo.KINDS for l in (1, 2, 3)] + [('all', l, dict.fromkeys(photo.KINDS, l)) for l in (1, 2, 3)]
# 종이와 찍는 방향을 바꾼 것(v7). (종류, 단계, 효과, 복사 진하기, 90도 돌린 횟수)
MORE = [('copy', 1, {}, 1, 0), ('copy', 2, {}, 2, 0), ('copydark', 1, dict.fromkeys(photo.KINDS, 1), 2, 0), ('copydark', 2, dict.fromkeys(photo.KINDS, 2), 2, 0), ('turn', 1, dict.fromkeys(photo.KINDS, 1), 0, 1), ('turn', 2, dict.fromkeys(photo.KINDS, 1), 0, 2)]


def compare(out, o):
    r, e, n, h = {}, {}, {}, {}
    for k in o:
        ok = np.isfinite(out[k]); n[k] = round(1 - float(ok.mean()), 4)
        if ok.mean() < .5: r[k] = e[k] = None; continue
        a, b = out[k][ok], o[k][ok]; a, b = a - np.median(a), b - np.median(b)
        r[k] = round(float(np.corrcoef(a, b)[0, 1]), 4) if a.std() > 0 and b.std() > 0 else None; e[k] = round(float(np.sqrt(np.mean((a - b) ** 2))), 4)
        if np.ptp(b) >= .3: h[k] = round(float(np.ptp(a) / np.ptp(b)), 3)      # 파형 높이의 비율. 0.3 mV보다 낮은 토막은 뺀다
    return dict(r=r, rmse=e, lost=n, height=h)


def one(a):
    r, save, conds, mod = a; D = importlib.import_module('ecgpaper.' + mod); cv2.setNumThreads(1)
    sig = data.load(r['id']); o = M.cut(sig); img = P.render(sig, f"PTB-XL {r['id']:05d}"); rows = [dict(id=r['id'], kind='original', level=0, **M.measure(o))]
    for kind, lv, c, cp, rot in [(*c, 0, 0) for c in CONDS] + (MORE if conds else []):
        if conds and f'{kind}{lv}' not in conds: continue
        ph = photo.make(P.render(sig, f"PTB-XL {r['id']:05d}", copy=cp) if cp else img, c, r['id']); row = dict(id=r['id'], kind=kind, level=lv)
        try:
            out = D.digitize(np.rot90(ph.img, rot).copy()); np.savez_compressed(save / f"{r['id']}_{kind}{lv}.npz", **{k: v.astype('f4') for k, v in out.items()})
            row |= M.measure(out) | dict(mismatch=M.mismatch(out)) | compare(out, o)
        except D.Fail as e: row |= dict(hr=None, qrs=None, why=str(e))
        rows.append(row)
    return rows


if __name__ == '__main__':
    name, dst = sys.argv[1], R / sys.argv[2]; conds = set(sys.argv[3].split(',')) - {'all'} if len(sys.argv) > 3 else None; mod = sys.argv[4] if len(sys.argv) > 4 else 'digitize'; save = R / f'.tmp/sig_{dst.stem}'; save.mkdir(parents=True, exist_ok=True)
    done = {json.loads(l)['id'] for l in open(dst)} if dst.exists() else set()
    todo = [(r, save, conds, mod) for r in data.split(name) if r['id'] not in done]
    with ProcessPoolExecutor(4) as ex, open(dst, 'a') as f:
        for n, rows in enumerate(ex.map(one, todo), 1):
            f.write(''.join(json.dumps(r, ensure_ascii=False) + '\n' for r in rows)); f.flush(); print(n, '/', len(todo), flush=True)
