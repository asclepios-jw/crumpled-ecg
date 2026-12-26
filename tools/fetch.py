"""묶음 하나의 500 Hz 기록만 받아 SHA-256을 확인한다: python tools/fetch.py dev"""
import hashlib, json, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
R = Path(__file__).resolve().parent.parent; O = R / 'data/sig'; O.mkdir(exist_ok=True)
sums = dict(reversed(l.split()) for l in open(R / 'data/raw/ptb-xl__SHA256SUMS.txt') if len(l.split()) == 2)


def get(r):
    for e in ('.hea', '.dat'):
        n = r['file'] + e; p = O / f"{r['id']:05d}{e}"
        for t in range(5):
            if p.exists() and hashlib.sha256(p.read_bytes()).hexdigest() == sums[n]: break
            try: p.write_bytes(urllib.request.urlopen(f'https://physionet-open.s3.amazonaws.com/ptb-xl/1.0.3/{n}', timeout=60).read())
            except OSError as x: print(n, x)
        else: raise SystemExit(f'받지 못함 {n}')


for s in sys.argv[1:]:
    rows = json.load(open(R / 'data/split.json'))['splits'][s]
    with ThreadPoolExecutor(12) as ex: list(ex.map(get, rows))
    print(s, len(rows), '건 확인')
