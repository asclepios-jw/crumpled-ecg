"""직접 찍은 사진을 되살린다: python tools/my_photo.py 내사진/IMG_0001.jpg 310
사진 옆에 _되살림.jpg(겹쳐 그린 그림), .csv(유도별 신호), .json(측정값)을 만든다. 번호를 주면 원래 신호와 견준다."""
import json, sys
from pathlib import Path
import cv2, numpy as np
R = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R)); sys.path.insert(0, str(R / 'tools'))
from ecgpaper import data, digitize as D, measure as M, paper as P
from run_eval import compare


def main(path, rec=None):
    path = Path(path); img = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR) if path.exists() else None
    if img is None: raise SystemExit(f'{path}: 열지 못했습니다. HEIC이면 JPG로 바꿔 주세요.')
    if img.shape[1] > 3000: img = cv2.resize(img, None, fx=3000 / img.shape[1], fy=3000 / img.shape[1], interpolation=cv2.INTER_AREA)
    try: out, d = D.digitize(img, True)
    except D.Fail as e: raise SystemExit(f'되살리지 못했습니다: {e}. 격자 전체가 나오게, 바로 위에서 다시 찍어 보세요.')
    o = {k: v for k, v in M.cut(data.load(rec)).items() if np.isfinite(v).all()} if rec else None; T = len(o) if rec else 13 - len(d['blank'])      # 재지 않은 유도는 뺀다
    res = dict(photo=path.name, recovered=M.measure({k: out[k] for k in o or out}, total=T))
    if rec: res |= dict(record=rec, original=M.measure(o, total=T), compare=compare(out, o))
    if rec:
        c = [v for v in res['compare']['r'].values() if v is not None]; res['median_r'] = float(np.median(c)) if c else None
    w = max(2, img.shape[1] // 900)
    for p in d['px'].values():
        for a, b in zip(p[:-1], p[1:]):
            if np.isfinite(a).all() and np.isfinite(b).all(): cv2.line(img, tuple(int(v) for v in a), tuple(int(v) for v in b), (208, 87, 11), w, cv2.LINE_AA)
    stem = path.with_suffix(''); cv2.imencode('.jpg', img)[1].tofile(f'{stem}_되살림.jpg')
    n = max(len(v) for v in out.values()); np.savetxt(f'{stem}.csv', np.column_stack([np.arange(n) / P.FS] + [np.pad(out[s[0]], (round(s[2] * P.FS), n - round(s[3] * P.FS)), constant_values=np.nan) for s in P.segments()]), delimiter=',', fmt='%.4f', header='sec,' + ','.join('II_rhythm' if s[0] == 'R' else s[0] for s in P.segments()), comments='')
    json.dump(res, open(f'{stem}.json', 'w'), ensure_ascii=False, indent=1)
    f = lambda m: f"심박수 {m['hr']:.1f}회/분, QRS 폭 {m['qrs']:.0f} ms" if m['qrs'] else f"심박수 {m['hr']:.1f}회/분, QRS 폭은 못 쟀습니다({m['why']})" if m['hr'] else f"못 쟀습니다({m['why']})"
    print('되살린 신호:', f(res['recovered']))
    if rec: print('원래 신호:  ', f(res['original'])); print('상관계수 중앙값:', res['median_r'] and round(res['median_r'], 3))
    return res


if __name__ == '__main__':
    if len(sys.argv) < 2: raise SystemExit(__doc__)
    main(*sys.argv[1:3])
