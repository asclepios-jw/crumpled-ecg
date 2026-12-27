import json
from pathlib import Path
import numpy as np
R = Path(__file__).resolve().parent.parent


def split(name): return json.load(open(R / 'data/split.json'))['splits'][name]


def load(i):
    """12 x 5000, mV. 유도 순서는 paper.LEADS와 같다(머리글에서 확인)."""
    i = int(i)
    h = (R / f'data/sig/{i:05d}.hea').read_text().split('\n')
    n, k, fs, m = h[0].split()[:4]; L = [l.split() for l in h[1:13]]
    assert (k, fs, m) == ('12', '500', '5000') and all(l[1] == '16' and l[2].startswith('1000.0(0)/mV') for l in L)
    assert [l[-1].upper() for l in L] == 'I II III AVR AVL AVF V1 V2 V3 V4 V5 V6'.split()
    return np.fromfile(R / f'data/sig/{i:05d}.dat', '<i2').reshape(-1, 12).T / 1000
