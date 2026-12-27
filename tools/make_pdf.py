"""실제 종이로 해 볼 인쇄용 PDF. 양식은 paper.py와 같은 치수(A4 가로): python tools/make_pdf.py 출력.pdf 기록번호 ..."""
import sys
from pathlib import Path
import numpy as np
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
R = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R))
from ecgpaper import data, paper as P


def make(dst, ids):
    c = canvas.Canvas(str(dst), pagesize=(P.W * mm, P.H * mm), invariant=1); c.setTitle('ECG paper test sheet'); c.setAuthor('')
    X, Y = lambda x: (P.GX + x) * mm, lambda y: (P.H - P.GY - y) * mm
    rgb = lambda b: [v / 255 for v in b[::-1]]
    for i in ids:
        sig = data.load(i); c.setLineJoin(1); c.setLineCap(1)
        for step, col, w in ((1, P.FINE, .1), (5, P.THICK, .22)):
            c.setStrokeColorRGB(*rgb(col)); c.setLineWidth(w * mm)
            for x in range(0, int(P.GW) + 1, step): c.line(X(x), Y(0), X(x), Y(P.GH))
            for y in range(0, int(P.GH) + 1, step): c.line(X(0), Y(y), X(P.GW), Y(y))
        c.setStrokeColorRGB(*rgb(P.INK)); c.setFillColorRGB(*rgb(P.INK)); c.setLineWidth(P.PEN * mm)

        def poly(p):
            q = c.beginPath(); q.moveTo(X(p[0][0]), Y(p[0][1]))
            for a, b in p[1:]: q.lineTo(X(a), Y(b))
            c.drawPath(q)
        for y in P.ROWS: poly([(4, y), (6.5, y), (6.5, y - 10), (11.5, y - 10), (11.5, y), (14, y)])
        c.setFont('Helvetica-Bold', 11)
        for s in P.segments():
            if np.isfinite(P.trace(sig, s)).all(): poly(P.trace(sig, s))
            c.drawString(X(P.X0 + s[2] * P.SPEED + 1.5), Y(P.ROWS[s[1]] - 15), 'II' if s[0] == 'R' else s[0])
        c.drawString(X(0), Y(-5), f'PTB-XL {int(i):05d}' if str(i).isdigit() else i); c.drawString(X(205), Y(-5), '25 mm/s   10 mm/mV')
        c.setFont('Helvetica', 7); c.setLineWidth(.2 * mm); c.line(X(0), Y(183.5), X(100), Y(183.5)); c.drawString(X(102), Y(184.2), 'This line is 100 mm at 100% scale.  ' + ('PTB-XL 1.0.3, CC BY 4.0.  ' if str(i).isdigit() else '') + 'Not for diagnosis.')
        c.showPage()
    c.save()


if __name__ == '__main__': make(R / sys.argv[1], sys.argv[2:])
