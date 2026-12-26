'use strict';
const $ = q => document.querySelector(q), KINDS = [['tilt', '기울기'], ['shadow', '그림자'], ['crumple', '구김'], ['blur', '흐림'], ['all', '모두']];
const HOW = {
  tilt: ['', '10도 기울임', '20도 기울임', '32도 기울임'], shadow: ['', '옅은 그림자', '손 그림자', '짙은 그림자'],
  crumple: ['', '살짝 구김', '구김', '심한 구김'], blur: ['', '조금 흐림', '흐리고 작게 압축', '많이 흐리고 작게 압축'], all: ['', '네 가지를 약하게', '네 가지를 중간으로', '네 가지를 세게'],
};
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
  const img = $('#pic'); img.src = `photos/${rec.id}_${key()}.jpg`; img.width = ECG.w; img.height = c.h; img.alt = `종이 심전도 합성 사진, ${level ? name + ' 세기 ' + level : '망가뜨리지 않음'}`;
  $('#over').setAttribute('viewBox', `0 0 ${ECG.w} ${c.h}`); $('#pg').setAttribute('d', $('#sg').checked ? c.got : ''); $('#pt').setAttribute('d', $('#st').checked ? c.true : '');
  const dh = c.hr === null ? null : c.hr - o.hr, dq = c.qrs === null ? null : c.qrs - o.qrs;
  $('#read tbody').innerHTML = `<tr><th scope="row">심박수(회/분)</th><td>${o.hr.toFixed(1)}</td><td>${c.hr === null ? '못 잼' : c.hr.toFixed(1)}</td><td class="e">${dh === null ? '–' : sign(dh, 1)}</td></tr><tr><th scope="row">QRS 폭(ms)</th><td>${o.qrs}</td><td>${c.qrs === null ? '못 잼' : c.qrs}</td><td class="e">${dq === null ? '–' : sign(dq, 0)}</td></tr><tr><th scope="row">파형 상관계수</th><td></td><td>${c.r === null ? '–' : c.r.toFixed(2)}</td><td></td></tr>`;
  const s = ECG.summary.cond[key()];
  $('#say').textContent = `${how}. ${c.why ? '못 잰 까닭: ' + c.why + '. ' : ''}${ECG.summary.n}명 전체에서는 QRS 폭이 10 ms 안으로 맞은 비율이 ${pct(s.qrs10[0])}입니다.`;
  $('#bsvg').innerHTML = beatSvg(c); charts();
}

function texts() {
  const S = ECG.summary, C = S.cond, V = S.vs_base, single = ['tilt', 'shadow', 'crumple', 'blur'], nm = Object.fromEntries(KINDS), n = S.n;
  const worst = single.reduce((a, b) => C[b + 3].qrs10[0] < C[a + 3].qrs10[0] ? b : a), lowr = single.reduce((a, b) => C[b + 3].r < C[a + 3].r ? b : a), hrmin = Math.min(...single.map(k => C[k + 3].hr5[0]));
  $('#ah').textContent = `${n}명에서, 심박수는 ${hrmin >= .95 ? '버티고' : '덜 흔들리고'} QRS 폭은 ${nm[worst]}에 가장 약했습니다`;
  const bad = single.filter(k => V[k].worse).map(k => nm[k]), ci = k => `${pct(C[k].qrs10[0])}(95% 구간 ${pct(C[k].qrs10[1])}~${pct(C[k].qrs10[2])})`;
  $('#atext').innerHTML = `<p>효과 하나만 넣었을 때는 가장 센 세기에서도 심박수가 5회/분 안으로 맞은 비율이 ${Math.floor(hrmin * 100)}% 이상이었습니다. QRS 폭이 10 ms 안으로 맞은 비율은 평평한 종이에서 ${ci('base0')}, ${nm[worst]} 세기 3에서 ${ci(worst + 3)}였습니다.</p>
<p>${bad.length ? `평평한 종이보다 나빠졌다고 판정한 효과는 ${bad.join(', ')}입니다(네 번 견준 것을 감안한 98.75% 구간).` : '평평한 종이보다 나빠졌다고 판정할 만한 단일 효과는 없었습니다(98.75% 구간).'} ${lowr !== worst ? `파형이 가장 덜 닮은 것은 ${josa(nm[lowr], '이었', '였')}습니다(상관계수 중앙값 ${C[lowr + 3].r.toFixed(2)}). 덜 닮은 사진과 측정값이 더 틀린 사진이 달랐습니다.` : `파형이 가장 덜 닮은 것도 ${josa(nm[lowr], '이었', '였')}습니다(상관계수 중앙값 ${C[lowr + 3].r.toFixed(2)}).`} 네 가지를 모두 세게 넣으면 ${pct(C.all3.qrs_fail[0])}에서 QRS 폭을 재지 못했습니다.</p>
<p>결과를 보기 전에 적어 둔 예상 넷 가운데 둘은 틀렸습니다. 구김이 QRS 폭을 가장 망가뜨릴 것이라 보았지만 흐림이었고, 네 가지를 세게 겹치면 30% 넘게 재지 못할 것이라 보았지만 그보다 적었습니다.</p>`;
  const M = S.method, q = M.qrs_vs_12sl, g = M.glasgow_vs_12sl;
  $('#mtext').innerHTML = `<p>원래 신호에서도 QRS 폭은 프로그램마다 다릅니다. 이 실험의 방법은 심전도 회사의 프로그램(12SL)과 10 ms 안으로 맞은 비율이 ${pct(M.qrs10_vs_12sl[0])}였고, 차이의 표준편차는 ${q.sd.toFixed(1)} ms였습니다. 널리 쓰이는 두 프로그램(12SL과 Glasgow)끼리도 표준편차가 ${g.sd.toFixed(1)} ms입니다.</p><p>그래서 위의 오차는 정답이 아니라 <strong>같은 방법으로 잰 원래 신호</strong>와 견준 값입니다. 재지 못한 것은 맞지 않은 것으로 세었습니다.${S.qrs_ref_missing ? ` 원래 신호에서도 재지 못한 ${S.qrs_ref_missing}명은 QRS 비교에서 뺐습니다.` : ''}</p>`;
  const row = k => { const c = C[k], [kk, l] = [k.slice(0, -1), +k.slice(-1)], e = c.qrs_err; return `<tr><th scope="row">${l ? nm[kk] + ' ' + l : '없음'}</th><td>${pct(c.qrs10[0])} (${pct(c.qrs10[1])}~${pct(c.qrs10[2])})</td><td>${pct(c.qrs_fail[0])}</td><td>${e.n > 1 ? sign(e.bias, 1) + ' ± ' + e.sd.toFixed(1) : '–'}</td><td>${e.n}</td><td>${pct(c.hr5[0])}</td><td>${pct(c.hr_fail[0])}</td><td>${c.r === null ? '–' : c.r.toFixed(3)}</td><td>${c.rmse === null ? '–' : c.rmse.toFixed(3)}</td></tr>`; };
  $('#table').innerHTML = `<thead><tr><th scope="col">효과와 세기</th><th scope="col">QRS 10 ms 이내(95% 구간)</th><th scope="col">QRS 못 잼</th><th scope="col">잰 것의 QRS 오차(평균 ± 표준편차, ms)</th><th scope="col">잰 수</th><th scope="col">심박수 5회 이내</th><th scope="col">심박수 못 잼</th><th scope="col">상관계수</th><th scope="col">RMSE(mV)</th></tr></thead><tbody>${Object.keys(C).map(row).join('')}</tbody>`;
  $('#tnote').textContent = `구간은 환자 ${n}명을 10,000번 다시 뽑아 구했습니다. 위에 보이는 두 기록은 손으로 고르지 않았습니다. 네 가지를 세게 겹친 사진을 뺀 모든 사진에서 QRS 폭을 잰 ${ECG.n_pick}명을 효과 하나짜리 사진 12장의 오차로 줄 세워, 가운데(평균 ${ECG.rec[0].mean} ms)와 많이 틀린 쪽에서 10%(평균 ${ECG.rec[1].mean} ms)인 기록을 썼습니다.`;
}

async function pdf() {
  const say = t => { $('#pmsg').textContent = t; };
  try {
    if (typeof PRINT_PDF === 'undefined') await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'print.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
    const b = new Blob([Uint8Array.from(atob(PRINT_PDF), c => c.charCodeAt(0))], { type: 'application/pdf' });
    if (window.claude) {
      const d = await window.claude.use('downloads').catch(() => null); if (!d) return say('이 화면에서는 파일을 내려받을 수 없습니다.');
      await d.save({ filename: 'ecg_print.pdf', data: b });
    } else { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'ecg_print.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    say('용지를 저장했습니다. 인쇄할 때 "실제 크기"를 고르세요.');
  } catch { say('용지를 저장하지 못했습니다. 다시 눌러 주세요.'); }
}
$('#pdf').onclick = pdf; $('#sg').onchange = $('#st').onchange = draw;
texts(); draw();
addEventListener('load', () => { for (const k in rec.cond) new Image().src = `photos/${rec.id}_${k}.jpg`; });
