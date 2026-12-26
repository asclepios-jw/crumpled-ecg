"""인쇄용 용지 세 장의 원래 신호(sheets.js)와 예시 사진(sample.js)을 만든다: python tools/sheets.py [놓을 폴더]"""
import base64, json, sys
from pathlib import Path
import cv2, numpy as np
R = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R))
from ecgpaper import data, measure as M, paper as P, photo
IDS = (7357, 172, 2656)


def main(dst):
    b = lambda x: base64.b64encode(x).decode()
    S = {i: b(np.concatenate([(M.cut(data.load(i))[s[0]] * 1000).round() for s in P.segments()]).astype('<i2').tobytes()) for i in IDS}
    (dst / 'sheets.js').write_text('// tools/sheets.py가 만든 파일. PTB-XL 1.0.3 (CC BY 4.0)의 기록 세 건, 종이에 그려지는 토막만\nvar SHEETS=' + json.dumps(S, separators=(',', ':')) + ';\n')
    i = IDS[1]; im = photo.make(P.render(data.load(i), f'PTB-XL {i:05d}'), dict(crumple=2, shadow=2, tilt=2), i).img; im = cv2.resize(im, (2000, round(im.shape[0] * 2000 / im.shape[1])), interpolation=cv2.INTER_AREA)
    (dst / 'sample.js').write_text(f'// tools/sheets.py가 만든 파일. 합성 사진(구김 2, 그림자 2, 기울기 2)\nvar SAMPLE={{sheet:{i},src:"data:image/jpeg;base64,' + b(cv2.imencode('.jpg', im, [cv2.IMWRITE_JPEG_QUALITY, 80])[1].tobytes()) + '"};\n')


if __name__ == '__main__': main(R / (sys.argv[1] if len(sys.argv) > 1 else '.'))
