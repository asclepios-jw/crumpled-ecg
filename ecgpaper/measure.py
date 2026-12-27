"""심박수와 QRS 폭. 원래 신호와 되살린 신호에 똑같이 쓴다. 입력은 종이에 남는 만큼(유도마다 2.5초, 리듬 II 10초)이다."""
import numpy as np
from scipy.ndimage import gaussian_filter1d, uniform_filter1d
from scipy.signal import butter, find_peaks, sosfiltfilt
from . import paper as P
FS = P.FS
TRUST = .30      # mismatch()가 이보다 크면 믿기 어렵다고 알린다(개발용 45명에서 고름)
PAR = dict(lp=40.0, on=.055, off=.05, hold=6, sm=.006)      # 개발용 45건의 원래 신호로 고른 값


def cut(sig):
    """12 x 5000 원래 신호에서 종이에 그려지는 토막만."""
    return {s[0]: sig[s[4], round(s[2] * FS):round(s[3] * FS)].copy() for s in P.segments()}


def fill(x):
    """빈 곳을 직선으로 잇는다. 5% 넘게 비면 못 쓰는 토막."""
    x = np.asarray(x, float); ok = np.isfinite(x)
    if ok.mean() < .95: return None
    return np.interp(np.arange(len(x)), np.flatnonzero(ok), x[ok])


def rpeaks(L, partial=False):
    """같은 시각의 네 유도(리듬 II와 그 칸의 셋)에서 가파른 정도를 모아 박동을 찾는다."""
    e, w = np.zeros(5000), np.zeros(5000); bp = butter(2, (8, 25), 'band', fs=FS, output='sos')
    for s in P.segments():
        x = L.get(s[0])
        if x is None: continue
        d = np.abs(np.gradient(sosfiltfilt(bp, x))); a = round(s[2] * FS)
        q = np.percentile(d, 98)
        if q > 0: k = 2 if s[0] == 'R' else 1; e[a:a + len(d)] += np.minimum(d / q, 1.5) * k; w[a:a + len(d)] += k
    if partial: e = e * 5 / np.maximum(w, 1)            # 재지 않은 유도가 있으면 칸마다 더한 수가 달라 박동을 놓친다. 수를 맞춘다
    e = uniform_filter1d(e, round(.09 * FS))
    top = np.median([e[i:i + 750].max() for i in range(0, 5000, 750) if i + 750 <= 5000])
    if not top > 0: return np.array([], int)
    p, _ = find_peaks(e, height=.45 * top, distance=round(.24 * FS), prominence=.25 * top)
    return p


def measure(L, par=PAR, detail=False, total=13):
    """L: 유도 이름 -> mV 배열(NaN 가능). total: 종이에 찍힌 토막의 수(재지 않은 유도가 있으면 13보다 적다). 돌려주는 것: hr, qrs(못 재면 None), why(못 잰 까닭)."""
    L = {k: fill(v) for k, v in L.items()}
    if L.get('R') is None: return dict(hr=None, qrs=None, why='리듬 유도를 읽지 못함')
    L = {k: v for k, v in L.items() if v is not None}
    pk = rpeaks(L, total < 13)
    if len(pk) < 4: return dict(hr=None, qrs=None, why='박동을 4개 넘게 찾지 못함')
    hr = 60 * FS * (len(pk) - 1) / (pk[-1] - pk[0])
    if not 25 <= hr <= 250: return dict(hr=None, qrs=None, why='심박수가 25~250 밖')
    out = dict(hr=float(hr), qrs=None, why='')
    if len(L) < round(11 / 13 * total): return out | dict(why='읽은 유도가 모자람')
    # 리듬 II로 박동을 서로 맞추고 가장 흔한 모양만 남긴다
    sos = butter(2, par['lp'], 'low', fs=FS, output='sos'); F = {k: sosfiltfilt(sos, v) for k, v in L.items()}
    h = round(.2 * FS); r = F['R']; pk = [p for p in pk if h + 25 <= p < 5000 - h - 25]
    if len(pk) < 3: return out | dict(why='평균 낼 박동이 모자람')
    T = np.gradient(r); ref = np.median([T[p - h:p + h] for p in pk], 0)
    for _ in range(3):
        al = []
        for p in pk:
            S = np.array([T[p + k - h:p + k + h] for k in range(-25, 26)]); S = S - S.mean(1, keepdims=True); z = ref - ref.mean()
            c = S @ z / (np.linalg.norm(S, axis=1) * np.linalg.norm(z) + 1e-12); al.append((p + int(np.argmax(c)) - 25, float(c.max())))
        good = [p for p, c in al if c >= max(.5, np.median([c for _, c in al]) - .2)]
        if len(good) < 3: return out | dict(why='같은 모양 박동이 모자람')
        ref = np.median([T[p - h:p + h] for p in good], 0)
    V, used = [], 0
    for s in P.segments():
        if s[0] not in F: continue
        a = round(s[2] * FS); x = F[s[0]]; d = np.gradient(gaussian_filter1d(x, par['sm'] * FS)) * FS
        b = [d[p - a - h:p - a + h] for p in good if p - a - h >= 0 and p - a + h <= len(x)]
        if b: V.append(np.median(b, 0) if len(b) > 2 else np.mean(b, 0)); used += 1
    if used < round(8 / 13 * total): return out | dict(why='박동이 들어 있는 유도가 모자람')
    v = np.sqrt((np.array(V) ** 2).mean(0))
    c = int(np.argmax(np.where(np.abs(np.arange(2 * h) - h) < round(.09 * FS), v, 0)))
    n0 = np.percentile(v, 20); pkv = np.percentile(v[max(0, c - 40):c + 40], 90) if c >= 40 else v[c]
    def edge(step, frac):
        th = n0 + frac * (v[c] - n0); i = c; k = 0; last = c
        while 0 < i < 2 * h - 1:
            i += step
            if v[i] < th:
                k += 1
                if k >= par['hold']: return last
            else: k = 0; last = i
        return None
    a, b = edge(-1, par['on']), edge(1, par['off'])
    if a is None or b is None: return out | dict(why='QRS의 끝을 찾지 못함')
    q = (b - a) / FS * 1000
    if not 40 <= q <= 240: return out | dict(why='QRS 폭이 40~240 ms 밖')
    out['qrs'] = float(q)
    if detail: out |= dict(v=v, a=a, b=b, n=len(good), beats=good, h=h)
    return out


def mismatch(L):
    """원래 신호 없이 알 수 있는 어긋남. 종이에는 서로 맞아야 하는 것이 세 가지 있다:
    II는 두 번 인쇄된다 / I + III = II / aVR + aVL + aVF = 0 (마지막 둘은 같은 시각에 잰 유도라서).
    세 어긋남(RMS)의 합을 파형 높이의 중앙값으로 나눈다. 클수록 되살린 파형을 믿기 어렵다. 못 구하면 None."""
    L = {k: fill(v) for k, v in L.items()}; n = round(2.5 * FS)
    if any(L.get(k) is None for k in ('I', 'II', 'III', 'aVR', 'aVL', 'aVF', 'R')): return None
    L = {k: v - np.median(v) for k, v in L.items() if v is not None}; rms = lambda x: float(np.sqrt(np.mean((x - np.median(x)) ** 2)))
    size = float(np.median([np.percentile(np.abs(v), 98) for v in L.values()]))
    return (rms(L['II'] - L['R'][:n]) + rms(L['I'] + L['III'] - L['II']) + rms(L['aVR'] + L['aVL'] + L['aVF'])) / max(size, .05)
