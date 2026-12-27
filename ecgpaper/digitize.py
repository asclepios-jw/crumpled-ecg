"""종이 심전도 사진 -> 유도별 mV 신호. 고전 영상 처리만 쓴다.

아는 것으로 놓는 정보: 양식의 치수(paper.py: 격자 칸의 크기, 줄의 높이, 파형이 시작하는 곳, 유도 차례, 25 mm/s, 10 mm/mV),
파형은 격자보다 진함, 사진에 격자 전체가 들어 있음. 격자는 붉은색이나 회색, 사진은 옆이나 거꾸로여도 된다.
쓰지 않는 정보: 사진을 만든 변환, 모서리 좌표, 배율, 원래 신호."""
import cv2
import numpy as np
from scipy.ndimage import label, maximum_filter1d, median_filter, minimum_filter1d
from skimage.restoration import unwrap_phase
from . import paper as P

Q = 10          # 펼친 그림의 해상도(px/mm)
PAD = 27        # 격자 칸 바깥 여유(mm)
NX, NY = int((P.GW + 2 * PAD) * Q), int((P.GH + 2 * PAD) * Q)
SHARP = 2.5     # 번진 선을 조이는 세기(개발용 기록에서 고름)



class Fail(Exception): pass


def lines(bgr, s, skip_ink=False):
    """격자선일수록 큰 값. 붉은 선이 가장 어둡게 보이는 초록 채널을 둘레의 밝기와 견준다(그림자가 져도 비율은 남는다).
    skip_ink: 검은 파형은 격자 위상을 속이므로, 붉은 채널에서도 어두운 곳과 그 둘레를 0으로 비우고 둘레 밝기에서도 뺀다."""
    n = max(1, int(s / 4))                    # 넓은 흐림은 줄인 그림에서 해도 같다
    B = lambda a: cv2.resize(cv2.GaussianBlur(cv2.resize(a, None, fx=1 / n, fy=1 / n, interpolation=cv2.INTER_AREA), (0, 0), s / n), (a.shape[1], a.shape[0]), interpolation=cv2.INTER_LINEAR)
    g = np.log(cv2.GaussianBlur(bgr[..., 1], (0, 0), .6).astype(np.float32) + 6)
    if not skip_ink: return np.clip(B(g) - g, -.25, .25)
    r = np.log(cv2.GaussianBlur(bgr[..., 2], (0, 0), .6).astype(np.float32) + 6); m = max(3, int(s / 5)) | 1
    dg, dr = _paper(g, s) - g, _paper(r, s) - r
    on = dg > .06; gray = on.any() and np.mean(dr[on] < .5 * dg[on]) < .15                   # 흑백 복사본: 붉은 선이 거의 없다. 색으로 못 가르니 진하기로 가른다
    T = max(.25, 1.35 * float(np.percentile(dr[on], 85))) if gray else .25
    w = 1 - cv2.dilate(((dr > T) & (dr > .55 * dg)).astype(np.float32), np.ones((m, m)))      # 격자선은 초록에서 훨씬 더 어둡다
    dg = np.clip(dg, 0, .3); return (dg - B(dg * w) / (B(w) + 1e-3)) * w


def _paper(a, s):
    """선을 지운 종이의 밝기. 닫힘 연산은 가는 선만 메우고 그림자의 경계는 제자리에 남긴다."""
    n = int(s * .8) | 1; k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))
    return cv2.GaussianBlur(cv2.morphologyEx(cv2.GaussianBlur(a, (0, 0), 1), cv2.MORPH_CLOSE, k), (0, 0), s / 6)


def _quad(m):
    """흰 덩어리 가운데 가장 큰 것의 네 모서리. 왼쪽 위부터 시계 방향. 못 찾으면 None."""
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    if n < 2: return None
    i = 1 + int(np.argmax(st[1:, 4]))
    if st[i, 4] < .15 * m.size: return None
    c = max(cv2.findContours((lab == i).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=len)
    hull = cv2.convexHull(c)
    for eps in np.linspace(.01, .12, 45):
        q = cv2.approxPolyDP(hull, eps * cv2.arcLength(hull, True), True)
        if len(q) <= 4: break
    if len(q) != 4: return None
    q = q[:, 0].astype(float); c = c[:, 0].astype(float)
    side = []                                  # 변마다 가까운 윤곽 점에 직선을 다시 맞춘다
    for a, b in zip(q, np.roll(q, -1, 0)):
        L = np.linalg.norm(b - a); d = (b - a) / max(L, 1); r = c - a; u = r @ d; v = np.abs(r @ [-d[1], d[0]])
        t = c[(u > .08 * L) & (u < .92 * L) & (v < 25)]
        if len(t) < 20: return None
        vx, vy, x, y = cv2.fitLine(t.astype(np.float32), cv2.DIST_HUBER, 0, .01, .01).ravel(); side.append((-vy, vx, vy * x - vx * y))
    pt = [np.cross(side[i - 1], side[i]) for i in range(4)]
    if min(abs(x[2]) for x in pt) < 1e-6: return None
    q = np.array([x[:2] / x[2] for x in pt])
    if cv2.contourArea(q.astype(np.float32), True) < 0: q = q[::-1]
    q = np.roll(q, -int(np.argmin(q.sum(1))), 0)
    d = np.linalg.norm(np.roll(q, -1, 0) - q, axis=1)
    return np.roll(q, -1, 0) if d[0] + d[2] < d[1] + d[3] else q          # 긴 변이 위아래다. 거꾸로인지는 upright()가 본다


def _homo(q): return cv2.getPerspectiveTransform(np.array([(0, 0), (P.GW, 0), (P.GW, P.GH), (0, P.GH)], np.float32), q.astype(np.float32))


def _otsu(e, m=None):
    v = np.clip(e / max(np.percentile(e, 95), 1e-6) * 200, 0, 255).astype(np.uint8)
    t = cv2.threshold((v if m is None else v[m]).reshape(-1, 1), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[0]
    return ((v > t) & (True if m is None else m)).astype(np.uint8)


def find_grid(img):
    """격자 칸의 네 모서리. 세 가지로 후보를 내고, 펼쳤을 때 5 mm 격자무늬가 가장 또렷한 것을 고른다.
    ① 붉은 무늬가 촘촘한 곳 ② 종이 가장자리 안쪽에서 옅은 선이 촘촘한 곳 ③ 종이 가장자리에서 양식의 여백만큼 들어간 곳."""
    k = 1400 / img.shape[1]; s = cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    box = lambda n: np.ones((n, n), np.uint8); solid = lambda m: cv2.morphologyEx(cv2.morphologyEx(m, cv2.MORPH_CLOSE, box(25)), cv2.MORPH_OPEN, box(61))
    f = s.astype(np.float32) + 4; r = (f[..., 2] - f[..., 1]) / (f[..., 2] + f[..., 1]); r = r - cv2.GaussianBlur(r, (0, 0), 6)
    cand = [_quad(solid(_otsu(np.sqrt(cv2.GaussianBlur(np.clip(r, -.08, .08) ** 2, (0, 0), 9)))))]
    l = lines(s, 6); e = cv2.GaussianBlur(np.clip(l, 0, .06), (0, 0), 9)
    cand.append(_quad(solid(_otsu(e))))
    edge = cv2.GaussianBlur(l ** 2, (0, 0), 7) ** .5
    for t in (.35, .5):                        # 종이와 책상의 경계는 진한 띠로 보인다. 띠 안쪽 덩어리가 종이
        inner = cv2.morphologyEx((edge < t * np.percentile(edge, 99)).astype(np.uint8), cv2.MORPH_CLOSE, box(9))
        n, lab, st, _ = cv2.connectedComponentsWithStats(inner, connectivity=4)
        for i in range(1, n):
            x, y, w, h, a = st[i]
            if a < .2 * inner.size or (x == 0) + (y == 0) + (x + w == inner.shape[1]) + (y + h == inner.shape[0]) > 1: continue
            m = cv2.morphologyEx((lab == i).astype(np.uint8), cv2.MORPH_CLOSE, box(61))
            cand.append(_quad(solid(_otsu(e, cv2.erode(m, box(9)) > 0))))
            q = _quad(m)
            if q is not None:
                H = cv2.getPerspectiveTransform(np.array([(0, 0), (P.W, 0), (P.W, P.H), (0, P.H)], np.float32), q.astype(np.float32))
                cand.append(cv2.perspectiveTransform(np.array([[(P.GX, P.GY), (P.GX + P.GW, P.GY), (P.GX + P.GW, P.GY + P.GH), (P.GX, P.GY + P.GH)]], np.float32), H)[0].astype(float))
    best = (0, None)
    for q in cand:
        if q is None: continue
        X, Y = np.meshgrid((np.arange(int(P.GW * 4)) + .5) / 4, (np.arange(int(P.GH * 4)) + .5) / 4)
        M = cv2.perspectiveTransform(np.dstack([X, Y]).astype(np.float32), _homo(q)); w = _sample(l, M); w = w - cv2.GaussianBlur(w, (0, 0), 12)
        den = np.sqrt((w * w).mean()) + 1e-9; sc = 1
        for t in (X, Y):
            z = w * np.exp(-2j * np.pi * t / 5); g = lambda a: cv2.GaussianBlur(cv2.resize(a.astype(np.float32), None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA), (0, 0), 6)
            sc *= float(np.mean(np.hypot(g(z.real), g(z.imag)))) / den
        if sc > best[0]: best = (sc, q)
    if best[1] is None or best[0] < .003: raise Fail('격자를 찾지 못함')
    return best[1] / k


def refine(img, q, times=3):
    """펴 놓고 보면 격자가 어디서 끝나는지 더 잘 보인다. 5 mm 물결이 가로세로 모두 있는 칸을 찾아 네 변을 다시 맞추고 되풀이한다."""
    pad, k = 40, 4; k0 = np.sqrt(cv2.contourArea(q.astype(np.float32)) / P.GW / P.GH); l = lines(img, 3 * k0, True)
    X, Y = np.meshgrid((np.arange(int((P.GW + 2 * pad) * k), dtype=np.float32) + .5) / k - pad, (np.arange(int((P.GH + 2 * pad) * k), dtype=np.float32) + .5) / k - pad)
    f = lambda a: cv2.GaussianBlur(cv2.resize(a, None, fx=1 / k, fy=1 / k, interpolation=cv2.INTER_AREA), (0, 0), 3.5)
    for _ in range(times):
        H = _homo(q); p = _sample(l, cv2.perspectiveTransform(cv2.merge([X, Y]), H)); w = [np.hypot(f(p * np.cos(t * (2 * np.pi / 5))), f(p * np.sin(t * (2 * np.pi / 5)))) for t in (X, Y)]
        e = np.minimum(*w); mid = np.median(e[pad + 20:-pad - 20, pad + 20:-pad - 20]); e = cv2.GaussianBlur(np.minimum(e, mid), (0, 0), 2.5); m = (e > .45 * mid).astype(np.uint8)
        n, lab, st, _ = cv2.connectedComponentsWithStats(cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((15, 15), np.uint8)))
        if n < 2: return q
        m = lab == 1 + int(np.argmax(st[1:, 4])); side = []
        for ax, last in ((0, 0), (1, 1), (0, 1), (1, 0)):       # 위, 오른쪽, 아래, 왼쪽
            a = m if ax == 0 else m.T; i = np.flatnonzero(a.sum(0) > 40); i = i[(i > i.min() + 15) & (i < i.max() - 15)] if len(i) else i
            if len(i) < 60: return q
            y = (a.shape[0] - np.argmax(a[::-1][:, i], 0)) if last else np.argmax(a[:, i], 0)
            pt = np.column_stack([i + .5, y] if ax == 0 else [y, i + .5]).astype(np.float32); vx, vy, x0, y0 = cv2.fitLine(pt, cv2.DIST_L1, 0, .01, .01).ravel(); side.append((-vy, vx, vy * x0 - vx * y0))
        c = np.array([np.cross(side[i - 1], side[i]) for i in range(4)]); c = c[:, :2] / c[:, 2:] - pad
        if np.abs(c - [(0, 0), (P.GW, 0), (P.GW, P.GH), (0, P.GH)]).max() > 40: return q
        q = cv2.perspectiveTransform(c[None].astype(np.float32), H)[0].astype(float)
    return q


def _demod(p, period, sigma, axis):
    """격자 간격의 물결과 곱해 어긋난 양(mm)을 1 mm 눈금으로 뽑는다. 돌려주는 것: (어긋남, 믿을 만한 정도)."""
    n = p.shape[axis]; t = ((np.arange(n, dtype=np.float32) + .5) * (NX / Q / p.shape[1]) - PAD) * (2 * np.pi / period)
    t = t[None, :] if axis == 1 else t[:, None]
    f = lambda a: cv2.GaussianBlur(cv2.resize(a.astype(np.float32), (NX // Q, NY // Q), interpolation=cv2.INTER_AREA), (0, 0), sigma)
    z = f(p * np.cos(t)) - 1j * f(p * np.sin(t))
    return z, np.abs(z) / np.sqrt(f(p * p) + 1e-9)


def _sample(img, M):
    M = M.astype(np.float32, copy=False); return cv2.remap(img, M, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def _smooth(d, w, s):
    g = lambda a: cv2.GaussianBlur(a.astype(np.float32), (0, 0), s)
    return g(d * w) / (g(w) + 1e-4)


def flatten(img, q):
    """펼친 그림의 점마다 사진의 어디를 볼지(M)를 구한다. 네 모서리에서 시작해 5 mm, 1 mm 격자선에 차례로 맞춘다."""
    H = _homo(q)
    gx, gy = np.meshgrid(np.arange(NX // Q) + .5 - PAD, np.arange(NY // Q) + .5 - PAD)       # 1 mm 눈금
    shift = np.zeros(gx.shape + (2,), np.float32)                                         # 격자 좌표의 보정(mm)

    def full(k=Q):
        """해상도 k px/mm의 좌표 지도."""
        nx, ny = NX // Q * k, NY // Q * k; S = cv2.resize(shift, (nx, ny), interpolation=cv2.INTER_CUBIC)
        U = S[..., 0] + ((np.arange(nx, dtype=np.float32) + .5) / k - PAD); V = S[..., 1] + ((np.arange(ny, dtype=np.float32)[:, None] + .5) / k - PAD)
        h = H.astype(np.float32); w = 1 / (h[2, 0] * U + h[2, 1] * V + h[2, 2])
        return cv2.merge([(h[0, 0] * U + h[0, 1] * V + h[0, 2]) * w, (h[1, 0] * U + h[1, 1] * V + h[1, 2]) * w])
    inside = (gx > 0) & (gx < P.GW) & (gy > 0) & (gy < P.GH)
    k = np.sqrt(cv2.contourArea(q.astype(np.float32)) / P.GW / P.GH)        # 사진의 px/mm
    pk = lines(img, 3 * k, True)

    def compose(d):
        nonlocal shift
        mx, my = (gx + PAD - .5 + d[..., 0]).astype(np.float32), (gy + PAD - .5 + d[..., 1]).astype(np.float32)
        shift = cv2.remap(shift, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) + d.astype(np.float32)
    for n, (period, sig) in enumerate(((5, 5.), (5, 3.5), (5, 3.), (1, 2.), (1, 1.5))):
        p = _sample(pk, full(4 if period == 5 else 8))
        d = np.zeros(gx.shape + (2,))
        for ax in (0, 1):
            z, c = _demod(p, period, sig, 1 - ax); a = np.angle(z)
            if n < 3:
                a = np.ma.filled(unwrap_phase(np.ma.array(a, mask=~inside)), 0); a -= 2 * np.pi * np.round(np.median(a[inside]) / 2 / np.pi)
            w = np.where(inside, np.clip(c - (.08 if period == 5 else .12), 0, 1) ** 2, 0) + 0
            if n == 0 and np.median(c[inside]) < .06: raise Fail('격자선을 따라가지 못함')
            d[..., ax] = _smooth(-a * period / 2 / np.pi, w, 2.0 if n < 3 else 1.2) * (1 if period == 5 else np.clip(_smooth(np.ones_like(w), w, 4) if (w > 0).mean() > .3 else 0, 0, 1))
        compose(d)
        if n == 2: compose(np.broadcast_to(_border(_sample(pk, full(4)), 4), gx.shape + (2,)))
    return full()


def _border(p, Q):
    """5 mm 단위로 밀려 맞았는지 본다. 진한 줄 0번과 마지막 번을 가운데 둔 띠에는 무늬가 있고 바로 바깥 띠는 빈 종이여야 한다(그보다 바깥은 종이 가장자리라 보지 않는다)."""
    c = 5 * Q; o = PAD * Q - (PAD - 3) // 5 * c - c // 2; e = p[o:, o:]; e = e[:e.shape[0] // c * c, :e.shape[1] // c * c]
    m = (PAD - 3) // 5; out = []; b = e.reshape(e.shape[0] // c, c, -1, c)
    t = np.abs((np.arange(c) + .5) / Q - 2.5); near, far = t < .5, (t > 1) & (t < 2)
    for ax, L in ((0, P.GW), (1, P.GH)):
        n = int(L / 5); r = b.mean(1 if ax == 0 else 3); e = r[..., near].mean(-1) - r[..., far].mean(-1) if ax == 0 else r[:, near].mean(1) - r[:, far].mean(1)     # 칸 가운데에 선이 있는 만큼
        pr = np.median(e[m + 4:-m - 4] if ax == 0 else e[:, m + 4:-m - 4], ax); ref = np.median(pr[m:m + n + 1])
        on = lambda k: float(np.clip(pr[m + k] / ref, 0, 1)) if 0 <= m + k < len(pr) else .5
        # 밀림 s: 진짜 k번째 줄이 k+s 자리에 보인다
        out.append(5. * max(range(-3, 4), key=lambda s: on(s) + on(n + s) - on(s - 1) - on(n + 1 + s) - .2 * abs(s)))
    return np.array(out)


def ink_map(img, M):
    """붉은 채널에서는 붉은 격자가 거의 사라진다. 둘레의 종이 밝기로 나눠 그림자를 없앤다."""
    r = img[..., 2].astype(np.float32); r = np.clip(r + SHARP * (r - cv2.GaussianBlur(r, (0, 0), 1.5)), 0, 255)       # 번진 선을 조이고 나서 편다
    r = _sample(r, M)
    s = cv2.resize(r, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA)
    bg = cv2.morphologyEx(cv2.GaussianBlur(s, (0, 0), 1), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    bg = cv2.resize(cv2.GaussianBlur(bg, (0, 0), 2), (r.shape[1], r.shape[0]), interpolation=cv2.INTER_LINEAR)
    return np.clip(1 - r / np.maximum(bg, 8), 0, 1)


def upright(M, ink):
    """거꾸로 찍었으면 돌린다. 줄마다 왼쪽에 있어야 할 1 mV 네모 표시가 어느 쪽에 있는지 본다. 격자는 반 바퀴 돌려도 겹친다."""
    def score(a):
        v = []
        for y in P.ROWS:
            at = lambda x, y: a[int((y + PAD) * Q) - 8:int((y + PAD) * Q) + 9, int((x + PAD) * Q)].max()
            v.append(np.mean([at(x, y - 10) for x in (7.5, 8.5, 9.5, 10.5)] + [at(x, y) for x in (4.7, 5.5, 12.5, 13.3)]) - np.mean([at(x, y - 5) for x in (8.5, 9.5)] + [at(x, y - 10) for x in (2.5, 14.5)]))
        return np.median(v)
    return (M[::-1, ::-1].copy(), ink[::-1, ::-1].copy()) if score(ink[::-1, ::-1]) > score(ink) + .05 else (M, ink)


def _runs(col, th):
    b = np.flatnonzero(np.diff(np.concatenate([[0], (col > th).view(np.int8), [0]])))
    out = []
    for a, z in zip(b[::2], b[1::2]):
        t = a - (col[a] - th) / max(col[a] - col[a - 1], 1e-6) if a > 0 else a
        u = z - 1 + (col[z - 1] - th) / max(col[z - 1] - col[z], 1e-6) if z < len(col) else z - 1
        if u - t >= .8: out.append((t, u))
    return out


def track(ink, row, x0, x1, th):
    """한 토막을 왼쪽에서 오른쪽으로 따라간다. 칸마다 검은 구간들 가운데 앞 구간과 가장 잘 이어지는 것을 동적 계획으로 고른다."""
    a, b = int((x0 + PAD) * Q), int((x1 + PAD) * Q)
    y0, y1 = max(0, int((row - 36 + PAD) * Q)), min(ink.shape[0], int((row + 30 + PAD) * Q))
    base = (row + PAD) * Q - y0; box = ink[y0:y1, a:b].T
    S, hist = [(0., base, base, None)], None
    for col in box:
        R = _runs(col, th); new = []
        for t, u in R:
            off = abs(min(max(base, t), u) - base)
            j = min(range(len(S)), key=lambda i: S[i][0] + max(t - S[i][2], S[i][1] - u, 0))
            new.append((S[j][0] + max(t - S[j][2], S[j][1] - u, 0) + .004 * off, t, u, (S[j][3], t, u)))
        for s in S: new.append((s[0] + 4 + .004 * abs((s[1] + s[2]) / 2 - base), s[1], s[2], (s[3], np.nan, np.nan)))
        S = sorted(new, key=lambda s: s[0])[:10]
    top, bot, n = [], [], S[0][3]
    while n: top.append(n[1]); bot.append(n[2]); n = n[0]
    return np.array(top[::-1]) + y0, np.array(bot[::-1]) + y0


def to_curve(top, bot):
    """검은 구간의 위아래 끝에서 펜이 지나간 높이를 되찾는다.
    위 끝은 신호를 펜 굵기만큼 부풀린 것, 아래 끝은 깎은 것이므로 거꾸로 되돌린다. 펜보다 가는 봉우리는 되돌릴 때 납작해지므로 꼭대기를 따로 살린다."""
    ok = np.isfinite(top)
    if ok.mean() < .5: return np.full(len(top), np.nan)
    i = np.arange(len(top)); t, b = np.interp(i, i[ok], top[ok]), np.interp(i, i[ok], bot[ok])
    pen = np.percentile((b - t)[ok], 20); up, lo = -(t + pen / 2), -(b - pen / 2); lo = np.minimum(lo, up)
    K = 4; j = np.arange((len(i) - 1) * K + 1) / K; U, L = np.interp(j, i, up), np.interp(j, i, lo)       # 4배 촘촘하게
    w = max(1, int(round(pen * .85 * K)) | 1)                                                           # .85: 개발용 기록에서 고름
    C, O = np.maximum(_ero(U, w), L), np.minimum(_dil(L, w), U); C, O = _tips(C, U, w)[::K], -_tips(-O, -L, w)[::K]
    med = median_filter((up + lo) / 2, 41, mode='nearest')
    y = np.where(C - med > med - O, C, O)
    y = np.where(np.abs(C - O) < 1.5, (C + O) / 2, y)
    bad = ~ok
    if bad.any():                       # 4칸(0.4 mm)보다 길게 끊긴 곳은 빈 곳으로 남긴다
        e = np.flatnonzero(np.diff(np.concatenate([[0], bad.view(np.int8), [0]])))
        for p, q in zip(e[::2], e[1::2]):
            if q - p > 4: y[p:q] = np.nan
    return -y


def _tips(C, U, w):
    """펜보다 가는 봉우리의 꼭대기에 좁은 세모를 얹는다(폭은 펜의 0.6배)."""
    C = C.copy(); lab, n = label(U - C > 2); h = int(w * .3) + 1
    for k in range(1, n + 1):
        j = np.flatnonzero(lab == k); m = U[j].max(); flat = j[U[j] >= m - .5]; a = int(round(flat.mean())); l, r = max(a - h, 0), min(a + h, len(C) - 1)
        if m - C[a] < 2 or len(flat) > 1.3 * w: continue
        x = np.arange(l, r + 1); C[x] = np.maximum(C[x], np.minimum(U[x], np.interp(x, [l, a, r], [C[l], m, C[r]])))
    return C


def _ero(x, w): return minimum_filter1d(x, w, mode='nearest')
def _dil(x, w): return maximum_filter1d(x, w, mode='nearest')


def digitize(img, detail=False):
    """돌려주는 것: {유도: mV 배열(500 Hz, 못 읽은 곳 NaN)}. 격자를 못 찾으면 Fail."""
    M = flatten(img, refine(img, find_grid(img))); M, ink = upright(M, ink_map(img, M))
    # 파형의 진하기는 사진마다 다르다: 줄 둘레에서 칸마다 가장 진한 값의 중앙값을 기준으로 삼는다
    peak = np.median([np.median(ink[int((r - 12 + PAD) * Q):int((r + 12 + PAD) * Q), int((P.X0 + PAD) * Q):int((P.X0 + 250 + PAD) * Q)].max(0)) for r in P.ROWS])
    # 재지 않은 유도가 빈칸으로 있으면 격자의 진하기가 위의 중앙값에 섞인다. 늘 찍히는 리듬 유도의 .6배보다 옅은 토막은 빈칸으로 보고 뺀다
    dark = {n: float(np.median(ink[int((P.ROWS[r] - 12 + PAD) * Q):int((P.ROWS[r] + 12 + PAD) * Q), int((P.X0 + a * P.SPEED + PAD) * Q):int((P.X0 + b * P.SPEED + PAD) * Q)].max(0))) for n, r, a, b, _ in P.segments()}
    blank = {n for n in dark if dark[n] < .6 * dark['R']}
    if blank: peak = np.median([v for n, v in dark.items() if n not in blank])
    if peak < .15: raise Fail('파형을 찾지 못함')
    # 격자선도 검은 만큼 문턱을 올린다. 붉은 격자에서는 .45가 그대로 쓰이고 진한 흑백 복사본에서만 올라간다
    ys, xs = np.meshgrid([(y + PAD) * Q for y in range(5, 180, 5) if min(abs(y - r) for r in P.ROWS) > 12], [int((x + PAD) * Q) for x in np.arange(22.5, 264, 5)], indexing='ij')
    grid = float(np.median(np.max([ink[ys + d, xs] for d in (-1, 0, 1)], 0))); th = max(.45 * peak, grid + .2 * (peak - grid))
    out, px = {}, {}
    for name, r, a, b, _ in P.segments():
        x0, x1 = P.X0 + a * P.SPEED, P.X0 + b * P.SPEED
        c = to_curve(*track(ink, P.ROWS[r], x0, x1, th))
        if name in blank: c = np.full(len(c), np.nan)
        gx, gy = x0 + (np.arange(len(c)) + .5) / Q, (c + .5) / Q - PAD
        t = x0 + np.arange(round((b - a) * P.FS)) / P.FS * P.SPEED
        ok = np.isfinite(gy); v = np.interp(t, gx, np.where(ok, gy, 0)); bad = np.interp(t, gx, ~ok) > 0
        out[name] = np.where(bad, np.nan, (P.ROWS[r] - v) / P.GAIN)
        if detail:
            yi, xi = np.nan_to_num((gy + PAD) * Q - .5), (gx + PAD) * Q - .5
            p = cv2.remap(M.astype(np.float32), xi.astype(np.float32)[None], yi.astype(np.float32)[None], cv2.INTER_LINEAR)[0].reshape(-1, 2).astype(float); p[~ok] = np.nan; px[name] = p
    # 검게 나온 복사본은 격자도 진해 위에서 걸리지 않는다. 선이 하나도 잡히지 않고 리듬 유도보다 옅은 토막도 빈칸으로 본다(파형 값은 바뀌지 않는다)
    blank |= {n for n in out if not np.isfinite(out[n]).any() and dark[n] < .85 * dark['R']}
    return (out, dict(M=M, ink=ink, px=px, blank=[s[0] for s in P.segments() if s[0] in blank])) if detail else out
