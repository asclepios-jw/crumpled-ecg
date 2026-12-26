"""시험용 가짜 심전도(사람의 기록이 아님). 폭과 심박수를 정해 만든다."""
import numpy as np


def ecg(hr=75, qrs=90, seed=0):
    g = np.random.default_rng(seed); t = np.arange(5000) / 500; x = np.zeros((12, 5000)); s = qrs / 90 * .010
    k = np.array([.7, 1, .5, -.8, .4, .7, -.4, .5, .9, 1.2, 1.1, .9])
    for b in np.arange(.35, 10.5, 60 / hr):
        w = lambda c, sd: np.exp(-((t - b - c) / sd) ** 2 / 2)
        for i in range(12):
            x[i] += k[i] * (.12 * w(-.16, .022) - .12 * w(-2.4 * s, s) + 1.1 * w(0, s) - (.25 + .5 * (i in (6, 7, 8))) * w(2.4 * s, s) + .28 * w(.28, .045))
    return x + g.normal(0, .004, x.shape)
