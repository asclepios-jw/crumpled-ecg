"""종이 그림을 '찍은 사진'으로 바꾼다. 효과 네 가지, 세기 0~3. 같은 기록이면 세기가 달라도 구김과 그림자의 모양은 같다.

구김은 종이를 삼각형 면으로 접힌 높이 지도로 본다. 높이 때문에 생기는 시차, 기울어 짧아 보이는 만큼의 줄어듦, 면마다 다른 밝기를 넣는다.
진짜 종이의 물리 모형은 아니다(간단한 근사)."""
import cv2
import numpy as np
from scipy.interpolate import LinearNDInterpolator
from . import paper as P

KINDS = ('tilt', 'shadow', 'crumple', 'blur')
PW, PH = 2800, 2100
CAM = 420.0                                  # 카메라까지 거리(mm)
TILT = (0, 10, 20, 32)
SPIN = (0, 3, 7, 12)
CRUMPLE = ((0, 60), (2.0, 60), (4.5, 45), (8.0, 36))    # 높이의 표준편차에 해당하는 크기(mm), 점 간격(mm)
SHADOW = (0, .25, .5, .72)
BLUR = ((0.0, 1.0, 93), (1.0, .8, 70), (1.8, .6, 45), (2.6, .45, 25))   # 흐림(px), 축소, JPEG 품질
GS = 1.0                                     # 높이 지도 한 칸(mm)


def _height(rng, amp, gap):
    m = 40
    xs, ys = np.arange(-m, P.W + m, GS), np.arange(-m, P.H + m, GS)
    n = int((P.W + 2 * m) * (P.H + 2 * m) / gap ** 2)
    pts = rng.uniform((-m, -m), (P.W + m, P.H + m), (n, 2))
    pts = np.vstack([pts, [(-m - 1, -m - 1), (P.W + m + 1, -m - 1), (-m - 1, P.H + m + 1), (P.W + m + 1, P.H + m + 1)]])
    z = rng.uniform(-1, 1, len(pts))
    X, Y = np.meshgrid(xs, ys)
    h = LinearNDInterpolator(pts, z)(X, Y) * amp
    return xs, ys, cv2.GaussianBlur(h, (0, 0), 1.0 / GS)


class Photo:
    """make()가 돌려주는 것. img는 사진(BGR), to_photo는 정답 좌표 변환(평가와 그림에만 쓴다. 되살리기에는 넘기지 않는다)."""
    def __init__(s, img, H, off, xs, ys): s.img, s.H, s.off, s.xs, s.ys = img, H, off, xs, ys

    def _E(s, u):
        if s.off is None: return np.zeros_like(u)
        mx, my = ((u[:, 0] - s.xs[0]) / GS).astype(np.float32), ((u[:, 1] - s.ys[0]) / GS).astype(np.float32)
        return cv2.remap(s.off, mx[None], my[None], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[0].reshape(-1, 2)

    def to_photo(s, g):
        """격자 좌표(mm) -> 사진 픽셀."""
        p = np.asarray(g, float) + (P.GX, P.GY); u = p.copy()
        for _ in range(30): u = p - s._E(u)
        q = np.column_stack([u, np.ones(len(u))]) @ s.H.T
        return q[:, :2] / q[:, 2:]


def make(img, levels, seed, ppm=10):
    lv = dict.fromkeys(KINDS, 0) | levels
    r = {k: np.random.default_rng([seed, i]) for i, k in enumerate(('pose', 'crumple', 'shadow', 'noise', 'desk'))}
    # 자세
    a, b = r['pose'].uniform(0, 2 * np.pi), r['pose'].choice([-1, 1])
    t, spin = np.radians(TILT[lv['tilt']]), np.radians(b * SPIN[lv['tilt']] + r['pose'].uniform(-1, 1))
    ax = np.array([np.cos(a), np.sin(a), 0]) * t
    R = cv2.Rodrigues(ax)[0] @ cv2.Rodrigues(np.array([0, 0, spin]))[0]
    C = np.array([[1, 0, -P.W / 2], [0, 1, -P.H / 2], [0, 0, 1.]])
    A = np.column_stack([R[:, 0], R[:, 1], [0, 0, CAM]]) @ C
    q = np.array([[0, 0, 1], [P.W, 0, 1], [P.W, P.H, 1], [0, P.H, 1.]]) @ A.T; q = q[:, :2] / q[:, 2:]
    lo, hi = q.min(0), q.max(0); f = min(PW / (hi - lo)[0], PH / (hi - lo)[1]) * .94
    c = (lo + hi) / 2
    Hm = np.array([[f, 0, PW / 2 - f * c[0]], [0, f, PH / 2 - f * c[1]], [0, 0, 1]]) @ A
    # 사진 픽셀 -> 펼친 평면
    X, Y = np.meshgrid(np.arange(PW, dtype=np.float32), np.arange(PH, dtype=np.float32))
    Hi = np.linalg.inv(Hm).astype(np.float32)
    w = Hi[2, 0] * X + Hi[2, 1] * Y + Hi[2, 2]
    U, V = (Hi[0, 0] * X + Hi[0, 1] * Y + Hi[0, 2]) / w, (Hi[1, 0] * X + Hi[1, 1] * Y + Hi[1, 2]) / w
    light = np.ones((PH, PW), np.float32); off = xs = ys = None
    amp, gap = CRUMPLE[lv['crumple']]
    if amp:
        xs, ys, h = _height(r['crumple'], amp, gap)
        hy, hx = np.gradient(h, GS)
        # 기울어진 면은 짧아 보인다: 펼친 길이가 보이는 길이보다 길다
        ex = cv2.GaussianBlur(np.cumsum(np.sqrt(1 + hx ** 2) - 1, 1) * GS, (0, 0), sigmaX=.1, sigmaY=12)
        ey = cv2.GaussianBlur(np.cumsum(np.sqrt(1 + hy ** 2) - 1, 0) * GS, (0, 0), sigmaX=12, sigmaY=.1)
        ex -= ex[:, [ex.shape[1] // 2]]; ey -= ey[[ey.shape[0] // 2]]
        XX, YY = np.meshgrid(xs, ys)
        off = np.dstack([ex - h * (XX - P.W / 2) / CAM, ey - h * (YY - P.H / 2) / CAM]).astype(np.float32)
        th = r['crumple'].uniform(0, 2 * np.pi); L = np.array([np.cos(th) * .6, np.sin(th) * .6, .8])
        nz = 1 / np.sqrt(1 + hx ** 2 + hy ** 2)
        shade = np.clip((-hx * L[0] - hy * L[1] + L[2]) * nz / L[2], .15, 1.35)
        mx, my = ((U - xs[0]) / GS).astype(np.float32), ((V - ys[0]) / GS).astype(np.float32)
        D = cv2.remap(off, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        light = .35 + .65 * cv2.remap(shade.astype(np.float32), mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        U, V = U + D[..., 0], V + D[..., 1]
    # 책상
    g = r['desk']; base = np.array([(96, 116, 142), (120, 122, 120), (62, 66, 74), (150, 158, 160)][g.integers(4)], np.float32)
    n = cv2.resize(g.normal(0, 1, (PH // 4, 24)).astype(np.float32), (PW, PH), interpolation=cv2.INTER_CUBIC)
    desk = base * (1 + .05 * n[..., None])
    pic = cv2.remap(img, U * ppm - .5, V * ppm - .5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0)).astype(np.float32)
    ed = np.minimum(np.minimum(U, P.W - U), np.minimum(V, P.H - V))
    m = np.clip(ed * f / CAM + .5, 0, 1)[..., None]
    pic = pic * light[..., None] * m + desk * (1 - m)
    # 그림자
    d = SHADOW[lv['shadow']]
    if d:
        g = r['shadow']; s = np.zeros((PH // 8, PW // 8), np.float32); hh, ww = s.shape
        th = g.uniform(0, 2 * np.pi); cx, cy = ww * g.uniform(.3, .7), hh * g.uniform(.3, .7)
        dx, dy = np.cos(th), np.sin(th)
        for k in range(4):                      # 팔과 손가락처럼 한쪽 가장자리에서 들어오는 띠
            o = (k - 1.5) * hh * .13; e = g.uniform(.0, .28) * ww
            p1 = (int(cx - dy * o + dx * e), int(cy + dx * o + dy * e)); p2 = (int(cx - dy * o - dx * ww * 1.5), int(cy + dx * o - dy * ww * 1.5))
            cv2.line(s, p1, p2, 1., int(hh * .15))
        s = cv2.resize(cv2.GaussianBlur(s, (0, 0), (9, 6, 4)[lv['shadow'] - 1]), (PW, PH), interpolation=cv2.INTER_CUBIC)
        fall = 1 - d * .4 * np.clip((X * dx + Y * dy) / PW + .5, 0, 1)
        pic *= (fall * (1 - d * np.clip(s, 0, 1)))[..., None] * (1 + np.array([.10, .02, -.06], np.float32) * (np.clip(s, 0, 1) * d)[..., None])
    # 흐림, 잡음, 압축
    sg, sc, ql = BLUR[lv['blur']]
    if sg: pic = cv2.GaussianBlur(pic, (0, 0), sg)
    if sc < 1: pic = cv2.resize(pic, None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA)
    pic = pic + r['noise'].normal(0, 2, pic.shape[:2]).astype(np.float32)[..., None]
    out = cv2.imdecode(cv2.imencode('.jpg', np.clip(pic, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, ql])[1], 1)
    if sc < 1: Hm = np.array([[sc, 0, (sc - 1) / 2], [0, sc, (sc - 1) / 2], [0, 0, 1]]) @ Hm
    return Photo(out, Hm, off, xs, ys)
