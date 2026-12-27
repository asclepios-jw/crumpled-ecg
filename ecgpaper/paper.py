"""종이 심전도 양식: 치수(mm)와 그리기. A4 가로, 25 mm/s, 10 mm/mV, 3x4 + 리듬 유도 II.

격자 칸 안의 좌표(왼쪽 위가 0,0)를 '격자 좌표'라고 부른다. 되살리기도 이 양식의 치수는 안다고 놓고 쓴다."""
import cv2
import numpy as np

FS = 500
W, H = 297.0, 210.0                 # 종이
GX, GY, GW, GH = 13.5, 20.0, 270.0, 180.0   # 격자가 인쇄된 자리
ROWS = (25.0, 70.0, 115.0, 160.0)   # 줄마다 0 mV가 놓이는 높이
X0 = 15.0                           # 파형이 시작하는 곳
SPEED, GAIN = 25.0, 10.0            # mm/s, mm/mV
COL = 62.5                          # 유도 하나의 폭(2.5초)
PEN = 0.35                          # 선 굵기
LEADS = ('I', 'II', 'III', 'aVR', 'aVL', 'aVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6')
GRID = (('I', 'aVR', 'V1', 'V4'), ('II', 'aVL', 'V2', 'V5'), ('III', 'aVF', 'V3', 'V6'))
PAPER, FINE, THICK, INK = (250, 251, 252), (190, 190, 246), (138, 138, 232), (28, 24, 24)   # BGR


def segments():
    """(이름, 줄, 시작 초, 끝 초, 신호 번호). 이름 'R'은 리듬 유도(II, 10초)."""
    out = [(l, r, 2.5 * c, 2.5 * (c + 1), LEADS.index(l)) for r, row in enumerate(GRID) for c, l in enumerate(row)]
    return out + [('R', 3, 0.0, 10.0, 1)]


def trace(sig, seg):
    """원래 신호의 한 토막을 격자 좌표(mm)의 점들로."""
    _, r, a, b, k = seg
    i = np.arange(round(a * FS), min(round(b * FS), sig.shape[1]))
    return np.column_stack([X0 + i / FS * SPEED, ROWS[r] - sig[k, i] * GAIN])


def render(sig, label='', ppm=10, copy=0):
    """12 x 5000 (mV) 신호를 종이 그림(BGR)으로. copy=1이면 옅은 흑백 복사본, 2면 진한 것: 격자는 회색, 선은 거칠고 잡티가 있다."""
    img = np.full((round(H * ppm), round(W * ppm), 3), PAPER, np.uint8)
    S = 16

    def line(p, color, w):
        q = np.round((np.asarray(p, float) + (GX, GY)) * ppm * S - S / 2).astype(np.int32)
        cv2.polylines(img, [q.reshape(-1, 1, 2)], False, color, max(1, round(w * ppm)), cv2.LINE_AA, 4)
    for step, color, w in ((1, FINE, .1), (5, THICK, .22)):
        for x in range(0, int(GW) + 1, step): line([(x, 0), (x, GH)], color, w)
        for y in range(0, int(GH) + 1, step): line([(0, y), (GW, y)], color, w)

    def text(s, x, y, h):
        cv2.putText(img, s, (round((GX + x) * ppm), round((GY + y) * ppm)), cv2.FONT_HERSHEY_SIMPLEX, h * ppm / 22, INK, max(1, round(.3 * ppm)), cv2.LINE_AA)
    for y in ROWS:
        line([(4, y), (6.5, y), (6.5, y - 10), (11.5, y - 10), (11.5, y), (14, y)], INK, PEN)
    for s in segments():
        if np.isfinite(trace(sig, s)).all(): line(trace(sig, s), INK, PEN)      # 재지 않은 유도(NaN)는 이름만 있고 비어 있다
        text('II' if s[0] == 'R' else s[0], X0 + s[2] * SPEED + 1.5, ROWS[s[1]] - 15, 3)
    text(label, 0, -5, 3)
    text('25 mm/s   10 mm/mV', 205, -5, 3)
    if copy:
        g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32); r = np.random.default_rng(int(np.nansum(abs(sig)) * 1000) % 2 ** 32)
        n = cv2.GaussianBlur(r.normal(0, 1, g.shape).astype(np.float32), (0, 0), 1.2); g = g + 14 * n / n.std() * (g < 245)      # 선이 거칠어진다
        g = 255 / (1 + np.exp(-(g - (128, 168)[copy - 1]) / 26)); g = np.where(r.random(g.shape) < 2e-5, 40, g).astype(np.float32)                     # 대비가 세지고 잡티가 남는다
        img = cv2.cvtColor(np.clip(cv2.GaussianBlur(g, (0, 0), .8), 0, 250).astype(np.uint8), cv2.COLOR_GRAY2BGR)
    return img
