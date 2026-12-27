'use strict';
const $ = q => document.querySelector(q), KINDS = [['tilt', '기울기'], ['shadow', '그림자'], ['crumple', '구김'], ['blur', '흐림'], ['all', '모두']];
const HOW = {
  tilt: ['', '10도 기울임', '20도 기울임', '32도 기울임'], shadow: ['', '옅은 그림자', '손 그림자', '짙은 그림자'],
  crumple: ['', '살짝 구김', '구김', '심한 구김'], blur: ['', '조금 흐림', '흐리고 작게 압축', '많이 흐리고 작게 압축'], all: ['', '네 가지를 약하게', '네 가지를 중간으로', '네 가지를 세게'],
};
const LAB = { base0: '없음', copy1: '옅은 흑백 복사', copy2: '진한 흑백 복사', copydark1: '진한 복사 + 모두 1', copydark2: '진한 복사 + 모두 2', turn1: '옆으로 + 모두 1', turn2: '거꾸로 + 모두 1' };
const TRUST = .3;                                            // measure.py의 TRUST와 같다
let rec = ECG.rec[1], kind = 'blur', level = 3;
const key = (k = kind, l = level) => l ? k + l : 'base0', pct = v => Math.round(v * 100) + '%';
const josa = (w, a, b) => w + ((w.charCodeAt(w.length - 1) - 0xAC00) % 28 ? a : b);
const sign = (v, d) => { const s = Math.abs(v).toFixed(d); return +s === 0 ? '0' : (v > 0 ? '+' : '−') + s; };

function buttons(box, items, get, set) {
  box.innerHTML = '';
  for (const [v, t] of items) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.dataset.v = v;
    b.onclick = () => { set(v); draw(); }; box.append(b);
  }
  return () => { for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.v === String(get()))); };
}
const mark = [buttons($('#rec'), ECG.rec.map((r, i) => [r.id, ['중간쯤인 기록', '많이 틀린 기록'][i]]), () => rec.id, v => { rec = ECG.rec.find(r => r.id === v); }),
  buttons($('#kind'), KINDS, () => kind, v => { kind = v; if (!level) level = 2; }),
  buttons($('#level'), [[0, '없음'], [1, '1'], [2, '2'], [3, '3']], () => level, v => { level = v; })];

function beatSvg(c) {
  // 격자 1칸 = 1 mm = 0.04초 = 0.1 mV
  const o = rec.orig.beat, g = c.beat, all = o.y.concat(g ? g.y : []).filter(v => v !== null), hi = Math.min(2.5, Math.ceil(Math.max(...all) * 2 + .4) / 2), lo = Math.max(-2.5, Math.floor(Math.min(...all) * 2 - .2) / 2);
  const W = 340, n = o.y.length, mm = W / (n / 20), H = (hi - lo) * 10 * mm, X = i => i / 20 * mm, Y = v => (hi - v) * 10 * mm, bar = 38;
  let s = `<svg viewBox="0 0 ${W} ${(H + bar).toFixed(1)}" role="img" aria-label="원래 파형과 되살린 파형을 겹친 한 박동">`;
  for (const [st, col] of [[1, '--fine'], [5, '--thick']]) {
    let d = ''; for (let i = 0; i <= n / 20; i += st) d += `M${(i * mm).toFixed(1)} 0V${H.toFixed(1)}`; for (let i = 0; i <= (hi - lo) * 10 + .01; i += st) d += `M0 ${(i * mm).toFixed(1)}H${W}`;
    s += `<path d="${d}" style="stroke:var(${col})" stroke-width="1"/>`;
  }
  const line = y => { let d = '', up = true; y.forEach((v, i) => { if (v === null) up = true; else { d += (up ? 'M' : 'L') + X(i).toFixed(1) + ' ' + Y(Math.max(lo, Math.min(hi, v))).toFixed(1); up = false; } }); return d; };
  s += `<path d="${line(o.y)}" stroke="var(--true)" stroke-width="4.5" opacity=".55"/>`; if (g) s += `<path d="${line(g.y)}" stroke="var(--got)" stroke-width="1.8"/>`;
  const row = (q, y, col) => { if (q) s += `<rect x="${X(q[0]).toFixed(1)}" y="${y - 5}" width="${X(q[1] - q[0]).toFixed(1)}" height="10" fill="var(${col})"/>`; };
  row(o.q, H + 13, '--true'); row(g && g.q, H + 28, '--got');
  return s + `</svg><p><span class="t"><i></i>원래 QRS ${rec.orig.qrs} ms</span><span><i></i>${c.qrs ? `되살린 QRS ${c.qrs} ms` : '되살린 QRS는 못 잼'}</span></p>`;
}

function charts() {
  $('#charts').innerHTML = KINDS.map(([k, t]) => {
    const S = [0, 1, 2, 3].map(l => ECG.summary.cond[key(k, l)]), X = l => 26 + l * 54, Y = v => 10 + (1 - v) * 130;
    let s = `<figure><h3>${t}</h3><svg viewBox="0 0 226 168" role="img" aria-label="${t}: 세기 3에서 QRS 폭 10 ms 이내 ${pct(S[3].qrs10[0])}, 심박수 5회 이내 ${pct(S[3].hr5[0])}, 측정 불가 ${pct(S[3].qrs_fail[0])}">`;
    if (k === kind || !level) s += `<rect x="${X(level) - 15}" y="4" width="30" height="160" fill="#c3d5cc"/>`;
    for (const v of [0, .5, 1]) s += `<path d="M20 ${Y(v)}H200" stroke="#a9beb4"/>${k === 'tilt' || k === 'all' ? `<text x="222" y="${Y(v) + 4}" text-anchor="end" style="fill:#41544c">${v * 100}</text>` : ''}`;
    S.forEach((c, l) => { const h = c.qrs_fail[0] * 130; if (h) s += `<rect x="${X(l) - 6}" y="${(140 - h).toFixed(1)}" width="12" height="${h.toFixed(1)}" fill="#8d9c95"/>`; });
    s += `<path d="M${S.map((c, l) => X(l) + ' ' + Y(c.qrs10[1]).toFixed(1)).join('L')}L${S.map((c, l) => X(l) + ' ' + Y(c.qrs10[2]).toFixed(1)).reverse().join('L')}Z" fill="#0b4fc4" opacity=".16"/>`;
    s += `<path d="M${S.map((c, l) => X(l) + ' ' + Y(c.hr5[0]).toFixed(1)).join('L')}" fill="none" stroke="#14211c" stroke-width="1.8" stroke-dasharray="4 3"/>`;
    s += `<path d="M${S.map((c, l) => X(l) + ' ' + Y(c.qrs10[0]).toFixed(1)).join('L')}" fill="none" stroke="#0b4fc4" stroke-width="2.4"/>`;
    S.forEach((c, l) => { s += `<circle cx="${X(l)}" cy="${Y(c.qrs10[0]).toFixed(1)}" r="3.6" fill="#0b4fc4"/><text x="${X(l)}" y="160" text-anchor="middle">${l || '없음'}</text>`; });
    const y3 = Y(S[3].qrs10[0]); s += `<text x="${X(3) - 9}" y="${(y3 > 118 ? y3 - 10 : y3 + 19).toFixed(1)}" text-anchor="end" style="fill:#0b4fc4;font-weight:500">${pct(S[3].qrs10[0])}</text>`;
    return s + '</svg></figure>';
  }).join('');
}

function draw() {
  mark.forEach(f => f());
  const c = rec.cond[key()], o = rec.orig, name = KINDS.find(k => k[0] === kind)[1], how = level ? HOW[kind][level] : '펴고 바로 찍음';
  const img = $('#pic'), src = `photos/${rec.id}_${key()}.jpg`;
  if (img.getAttribute('src') !== src) { $('#over').style.visibility = 'hidden'; img.src = src; }       // 새 사진이 뜰 때까지 옛 사진 위에 새 파형을 그리지 않는다
  if (img.complete && img.naturalWidth) $('#over').style.visibility = ''; img.width = ECG.w; img.height = c.h; img.alt = `종이 심전도 합성 사진, ${level ? name + ' 세기 ' + level : '망가뜨리지 않음'}`;
  $('#over').setAttribute('viewBox', `0 0 ${ECG.w} ${c.h}`); $('#pg').setAttribute('d', $('#sg').checked ? c.got : ''); $('#pt').setAttribute('d', $('#st').checked ? c.true : '');
  const dh = c.hr === null ? null : c.hr - o.hr, dq = c.qrs === null ? null : c.qrs - o.qrs;
  $('#read tbody').innerHTML = `<tr><th scope="row">심박수(회/분)</th><td>${o.hr.toFixed(1)}</td><td>${c.hr === null ? '못 잼' : c.hr.toFixed(1)}</td><td class="e">${dh === null ? '–' : sign(dh, 1)}</td></tr><tr><th scope="row">QRS 폭(ms)</th><td>${o.qrs}</td><td>${c.qrs === null ? '못 잼' : c.qrs}</td><td class="e">${dq === null ? '–' : sign(dq, 0)}</td></tr><tr><th scope="row">파형 상관계수</th><td></td><td>${c.r === null ? '–' : c.r.toFixed(3)}</td><td></td></tr>`;
  const s = ECG.summary.cond[key()];
  $('#say').innerHTML = `${how}. ${c.why ? '못 잰 까닭: ' + c.why + '. ' : ''}${ECG.summary.n}명 전체에서는 QRS 폭이 10 ms 안으로 맞은 비율이 ${pct(s.qrs10[0])}입니다.${c.bad ? ' <strong>유도끼리 서로 맞지 않습니다. 이 사진의 값은 믿지 마세요.</strong>' : ''}`;
  $('#bsvg').innerHTML = beatSvg(c); charts();
}

function texts() {
  const S = ECG.summary, C = S.cond, V = S.vs_base, single = ['tilt', 'shadow', 'crumple', 'blur'], nm = Object.fromEntries(KINDS), n = S.n;
  const qmin = Math.min(...single.map(k => C[k + 3].qrs10[0])), hrmin = Math.min(...single.map(k => C[k + 3].hr5[0])), lowr = single.reduce((a, b) => C[b + 3].r < C[a + 3].r ? b : a), fl = v => Math.floor(v * 100) + '%';
  $('#ah').textContent = `${n}명에서, 하나씩 망가뜨리면 대체로 버티고 넷이 겹치면 무너졌습니다`;
  const bad = single.filter(k => V[k].worse).map(k => nm[k]), ci = k => `${pct(C[k].qrs10[0])}(95% 구간 ${pct(C[k].qrs10[1])}~${pct(C[k].qrs10[2])})`;
  $('#atext').innerHTML = `<p>효과 하나만 가장 세게 넣었을 때 QRS 폭이 10 ms 안으로 맞은 비율은 ${fl(qmin)} 이상, 심박수가 5회/분 안으로 맞은 비율은 ${fl(hrmin)} 이상이었습니다. 평평한 종이에서는 QRS 폭이 ${ci('base0')} 맞았습니다. ${bad.length ? `평평한 종이보다 나빠졌다고 판정한 효과는 ${bad.join(', ')}입니다(98.75% 구간).` : '평평한 종이보다 나빠졌다고 판정할 만한 효과는 없었습니다(98.75% 구간).'}</p>
<p>네 가지를 모두 세게 넣으면 QRS 폭이 맞은 비율은 ${ci('all3')}로 떨어지고, ${pct(C.all3.qrs_fail[0])}에서는 아예 재지 못했습니다. 이런 사진은 다시 찍는 편이 낫습니다. 파형이 가장 덜 닮은 단일 효과는 ${josa(nm[lowr], '이었', '였')}습니다(상관계수 중앙값 ${C[lowr + 3].r.toFixed(2)}).</p>
<p>진한 흑백 복사본은 ${pct(C.copy2.qrs10[0])}, 옆으로 찍은 사진은 ${pct(C.turn1.qrs10[0])}, 거꾸로 찍은 사진은 ${pct(C.turn2.qrs10[0])}가 10 ms 안으로 맞았습니다(뒤의 둘은 네 가지를 약하게 겹친 것).</p>`;
  const Q = ECG.trust.all;
  $('#trust').innerHTML = `<p>원래 신호가 없어도 종이 안에 서로 맞아야 하는 것이 있습니다. 유도 II는 두 번 인쇄되고, I과 III을 더하면 II가 되고, aVR, aVL, aVF를 더하면 0이 됩니다. 이 셋이 크게 어긋나면 "믿지 마세요"라고 표시합니다.</p><p>표시가 붙은 사진은 QRS 폭이 ${pct(Q.wrong_if_flag[0])}에서 틀렸고, 붙지 않은 사진은 ${(Q.wrong_if_pass[0] * 100).toFixed(1)}%에서 틀렸습니다. ${ECG.trust.no_all3.caught[0] < .1 ? `다만 잡아낸 것은 ${ECG.trust.no_all3.caught[0] ? '거의 ' : ''}모두 네 가지를 세게 겹친 사진이었습니다. 나머지 사진에서 틀린 ${ECG.trust.no_all3.wrong}장은 ${ECG.trust.no_all3.caught[0] ? `${Math.round(ECG.trust.no_all3.caught[0] * ECG.trust.no_all3.wrong)}장만 잡았으니` : '하나도 잡지 못했으니'}, 표시가 없다고 값이 맞다는 뜻은 아닙니다.` : `네 가지를 세게 겹친 사진을 빼면 틀린 ${ECG.trust.no_all3.wrong}장 가운데 ${pct(ECG.trust.no_all3.caught[0])}를 잡았습니다. 표시가 없다고 값이 맞다는 뜻은 아닙니다.`}</p>`;
  const X = ECG.compare, F = ECG.final, lab = k => LAB[k] || nm[k.slice(0, -1)] + ' ' + k.slice(-1), pp = v => sign(v * 100, 1), J = Object.keys(F.repeat).filter(k => F.repeat[k].judged), won = J.filter(k => F.repeat[k].better);
  $('#ctext').textContent = `처음 방법으로 126명을 재 보고, 개발용 45명에서 세 가지를 고쳤습니다. 격자의 네 변을 두 번 찾고, 잘린 R파 꼭대기를 되살리고, 번진 선을 조였습니다. 그 뒤에 처음 연 환자들로 두 번 확인했고, 아래는 마지막 ${n}명에서 QRS 폭이 10 ms 안으로 맞은 비율입니다. 미리 정한 비교(${J.map(lab).join(', ')}) 가운데 나아졌다고 판정한 것은 ${won.length ? won.map(lab).join(', ') + '입니다' : '없습니다'}(97.5% 구간).`;
  $('#cmp').innerHTML = `<thead><tr><th scope="col">사진</th><th scope="col">고치기 전</th><th scope="col">고친 뒤</th><th scope="col">차이(%p, 95% 구간)</th></tr></thead><tbody>${Object.keys(X).map(k => `<tr><th scope="row">${lab(k)}</th><td>${pct(X[k].old.qrs10)}</td><td>${pct(X[k].new.qrs10)}</td><td>${pp(X[k].diff[0])} <span>(${pp(X[k].diff[1])}~${pp(X[k].diff[2])})</span></td></tr>`).join('')}</tbody>`;
  const M = S.method, q = M.qrs_vs_12sl, g = M.glasgow_vs_12sl;
  $('#mtext').innerHTML = `<p>원래 신호에서도 QRS 폭은 프로그램마다 다릅니다. 이 실험의 방법은 심전도 회사의 프로그램(12SL)과 10 ms 안으로 맞은 비율이 ${pct(M.qrs10_vs_12sl[0])}였고, 차이의 표준편차는 ${q.sd.toFixed(1)} ms였습니다. 널리 쓰이는 두 프로그램(12SL과 Glasgow)끼리도 표준편차가 ${g.sd.toFixed(1)} ms입니다.</p><p>그래서 위의 오차는 정답이 아니라 <strong>같은 방법으로 잰 원래 신호</strong>와 견준 값입니다. 재지 못한 것은 맞지 않은 것으로 세었습니다.${S.qrs_ref_missing ? ` 원래 신호에서도 재지 못한 ${S.qrs_ref_missing}명은 QRS 비교에서 뺐습니다.` : ''}</p>`;
  const row = k => { const c = C[k], e = c.qrs_err; return `<tr><th scope="row">${lab(k)}</th><td>${pct(c.qrs10[0])} (${pct(c.qrs10[1])}~${pct(c.qrs10[2])})</td><td>${pct(c.qrs_fail[0])}</td><td>${e.n > 1 ? sign(e.bias, 1) + ' ± ' + e.sd.toFixed(1) : '–'}</td><td>${e.n}</td><td>${pct(c.hr5[0])}</td><td>${pct(c.hr_fail[0])}</td><td>${c.r === null ? '–' : c.r.toFixed(3)}</td><td>${c.rmse === null ? '–' : c.rmse.toFixed(3)}</td></tr>`; };
  $('#table').innerHTML = `<thead><tr><th scope="col">효과와 세기</th><th scope="col">QRS 10 ms 이내(95% 구간)</th><th scope="col">QRS 못 잼</th><th scope="col">잰 것의 QRS 오차(평균 ± 표준편차, ms)</th><th scope="col">잰 수</th><th scope="col">심박수 5회 이내</th><th scope="col">심박수 못 잼</th><th scope="col">상관계수</th><th scope="col">RMSE(mV)</th></tr></thead><tbody>${Object.keys(C).map(row).join('')}</tbody>`;
  $('#tnote').textContent = `구간은 환자 ${n}명을 10,000번 다시 뽑아 구했습니다. 위에 보이는 두 기록은 손으로 고르지 않았습니다. 네 가지를 세게 겹친 사진을 뺀 모든 사진에서 QRS 폭을 잰 ${ECG.n_pick}명을 효과 하나짜리 사진 12장의 오차로 줄 세워, 가운데(평균 ${ECG.rec[0].mean} ms)와 많이 틀린 쪽에서 10%(평균 ${ECG.rec[1].mean} ms)인 기록을 썼습니다.`;
}

const script = (src, has) => has() ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
async function save(filename, data) {                         // 되면 true
  if (window.claude) { const d = await window.claude.use('downloads').catch(() => null); if (!d) return false; await d.save({ filename, data }); return true; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return true;
}
async function pdf() {
  const say = t => { $('#pmsg').textContent = t; };
  try {
    await script('print.js', () => typeof PRINT_PDF !== 'undefined');
    if (!await save('ecg_print.pdf', new Blob([Uint8Array.from(atob(PRINT_PDF), c => c.charCodeAt(0))], { type: 'application/pdf' }))) return say('이 화면에서는 파일을 내려받을 수 없습니다.');
    say('용지를 저장했습니다. 인쇄할 때 "실제 크기"를 고르세요.');
  } catch { say('용지를 저장하지 못했습니다. 다시 눌러 주세요.'); }
}

// ---- 내 사진 ----
const MAXW = 2000; let mine = null;
function compute(im, step) {                                   // 되도록 화면을 멈추지 않게 따로 돌리고, 안 되면 여기서 돌린다
  const here = async () => { const r = await ECGPAPER.digitize(im, async t => { step(t); await new Promise(f => setTimeout(f, 30)); }); return { leads: r.leads, px: r.px, blank: r.blank }; };
  let w; try { w = new Worker(URL.createObjectURL(new Blob([`const E=(${ecgpaper})();onmessage=async e=>{try{const r=await E.digitize(e.data,async t=>postMessage({t}));postMessage({r:{leads:r.leads,px:r.px,blank:r.blank}})}catch(x){postMessage({x:x.message,f:x instanceof E.Fail})}}`], { type: 'text/javascript' }))); } catch { return here(); }
  return new Promise((ok, no) => {
    w.onmessage = ({ data: d }) => { if (d.t) return step(d.t); w.terminate(); d.r ? ok(d.r) : no(d.f ? new ECGPAPER.Fail(d.x) : new Error(d.x)); };
    w.onerror = e => { e.preventDefault(); w.terminate(); here().then(ok, no); }; w.postMessage(im);
  });
}
async function run(src, sheet) {
  const msg = t => { $('#mmsg').textContent = t; }, busy = v => { $('#demo').disabled = $('#file').disabled = $('#sheet').disabled = v; $('#mine').classList.toggle('busy', v); }; busy(true); $('#mres').hidden = true; msg('사진을 여는 중입니다.');
  try {
    const img = new Image(); img.src = src; try { await img.decode(); } catch { return msg('사진을 열지 못했습니다. JPG나 PNG로 바꿔서 다시 골라 주세요.'); }
    if (Math.min(img.naturalWidth, img.naturalHeight) < 500) return msg('사진이 너무 작습니다. 긴 쪽이 1,200픽셀보다 큰 사진을 골라 주세요.');
    const k = Math.min(1, MAXW / Math.max(img.naturalWidth, img.naturalHeight)), cv = $('#mpic'), g = cv.getContext('2d', { willReadFrequently: true }); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
    const d = g.getImageData(0, 0, cv.width, cv.height), r = await compute({ width: d.width, height: d.height, data: d.data }, t => msg(t + '입니다. 몇 초 걸립니다.')), m = ECGPAPER.measure(r.leads, sheet ? 13 : 13 - r.blank.length), mis = ECGPAPER.mismatch(r.leads); let o = null, cor = null;
    if (sheet) {
      const raw = Uint8Array.from(atob(SHEETS[sheet]), c => c.charCodeAt(0)), v = new Int16Array(raw.buffer), L = {}; let p = 0; for (const [n, , a, b] of ECGPAPER.SEG) { const c = Math.round((b - a) * 500); L[n] = Float64Array.from(v.subarray(p, p + c), x => x / 1000); p += c; } o = ECGPAPER.measure(L);
      const cs = Object.keys(L).map(n => { const x = [], y = []; r.leads[n].forEach((q, i) => { if (isFinite(q)) { x.push(q); y.push(L[n][i]); } }); const e = z => z.reduce((s, q) => s + q, 0) / z.length, mx = e(x), my = e(y); let a = 0, b = 0, c = 0; x.forEach((q, i) => { a += (q - mx) * (y[i] - my); b += (q - mx) ** 2; c += (y[i] - my) ** 2; }); return a / Math.sqrt(b * c); }).filter(isFinite).sort((a, b) => a - b); cor = cs[cs.length >> 1];
    }
    mine = r.leads; $('#mover').setAttribute('viewBox', `0 0 ${cv.width} ${cv.height}`); $('#mover path').setAttribute('d', Object.values(r.px).map(P => { let s = '', up = true; for (const q of P) { if (!q) up = true; else { s += (up ? 'M' : 'L') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); up = false; } } return s; }).join(''));
    const f = (v, n) => v === null ? '못 잼' : v.toFixed(n), e = (a, b, n) => a === null || b === null ? '–' : sign(a - b, n);
    $('#mread').innerHTML = `<thead><tr><th></th>${o ? '<th scope="col">원래</th>' : ''}<th scope="col">되살림</th>${o ? '<th scope="col">오차</th>' : ''}</tr></thead><tbody><tr><th scope="row">심박수(회/분)</th>${o ? `<td>${f(o.hr, 1)}</td>` : ''}<td>${f(m.hr, 1)}</td>${o ? `<td class="e">${e(m.hr, o.hr, 1)}</td>` : ''}</tr><tr><th scope="row">QRS 폭(ms)</th>${o ? `<td>${f(o.qrs, 0)}</td>` : ''}<td>${f(m.qrs, 0)}</td>${o ? `<td class="e">${e(m.qrs, o.qrs, 0)}</td>` : ''}</tr></tbody>`;
    const bad = mis === null || mis > TRUST; $('#msay').textContent = `${r.blank.length ? `파형이 없는 빈칸으로 본 유도: ${r.blank.sort().join(', ')}. ` : ''}${m.why ? '못 잰 까닭: ' + m.why + '. ' : ''}${mis === null ? '유도끼리 맞는지 확인할 수 없습니다. 이 값은 믿지 마세요.' : bad ? '유도끼리 서로 맞지 않습니다. 이 값은 믿지 마세요.' : '유도끼리는 서로 맞습니다. 그래도 값이 맞다는 보장은 아닙니다.'}${cor === null || cor === undefined ? '' : ` 원래 파형과의 상관계수는 ${cor.toFixed(2)}입니다.${cor < .3 && !bad ? ' 용지 번호가 맞는지 확인하세요.' : ''}`} 진단에 쓰지 마세요.`; msg('다 되살렸습니다.'); $('#mres').hidden = false; $('#mres').scrollIntoView({ block: 'nearest' });
  } catch (x) { msg(x instanceof ECGPAPER.Fail ? `되살리지 못했습니다. ${x.message}. 격자 전체가 나오게 밝은 곳에서 다시 찍어 보세요.` : '되살리다가 오류가 났습니다. 다른 사진으로 해 보세요.'); if (!(x instanceof ECGPAPER.Fail)) console.warn(x); } finally { busy(false); }
}
$('#file').onchange = async e => { const f = e.target.files[0]; if (!f) return; const u = URL.createObjectURL(f); await run(u, $('#sheet').value); URL.revokeObjectURL(u); e.target.value = ''; };
$('#demo').onclick = async () => { try { await script('sample.js', () => typeof SAMPLE !== 'undefined'); } catch { $('#mmsg').textContent = '예시 사진을 열지 못했습니다.'; return; } $('#sheet').value = String(SAMPLE.sheet); await run(SAMPLE.src, String(SAMPLE.sheet)); };
$('#csv').onclick = async () => {
  const S = ECGPAPER.SEG, rows = ['sec,' + S.map(([n]) => n === 'R' ? 'II_rhythm' : n).join()]; for (let i = 0; i < 5000; i++) rows.push((i / 500).toFixed(3) + ',' + S.map(([n, , a, b]) => { const j = i - Math.round(a * 500), v = j >= 0 && i < Math.round(b * 500) ? mine[n][j] : NaN; return isFinite(v) ? v.toFixed(3) : ''; }).join());
  try { if (!await save('ecg.csv', new Blob([rows.join('\n')], { type: 'text/csv' }))) $('#mmsg').textContent = '이 화면에서는 파일을 내려받을 수 없습니다.'; } catch { $('#mmsg').textContent = '저장하지 못했습니다. 다시 눌러 주세요.'; }
};
for (const k in SHEETS) $('#sheet').append(new Option(String(k).padStart(5, '0'), k));
$('#pdf').onclick = pdf; $('#sg').onchange = $('#st').onchange = draw;
texts(); draw();
$('#pic').onload = () => { $('#over').style.visibility = ''; for (const l of [0, 1, 2, 3]) new Image().src = `photos/${rec.id}_${key(kind, l)}.jpg`; };       // 이어서 볼 만한 것만 미리 받는다
if ($('#pic').complete) $('#pic').onload();
