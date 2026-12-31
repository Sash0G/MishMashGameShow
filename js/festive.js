// Украсата: небе, сняг, лампички (<div class="lights">) и заря (Festive.party(true)).
const Festive = (() => {
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches, COL = ['#ff5a5f', '#f8cf6a', '#5fd38d', '#6db7ff', '#ff9ff3'];
  const sky = document.createElement('div'), cv = document.createElement('canvas'), g = cv.getContext('2d'); sky.id = 'sky'; cv.id = 'snow'; document.body.prepend(sky, cv);
  let W, H, flakes = [], sparks = [], party = false, boom = 0, last = 0;
  function lights() { for (const el of document.querySelectorAll('.lights')) { const w = el.clientWidth, n = Math.max(2, Math.round(w / 190)), p = w / n; let path = `M0 3`, b = '';
    for (let i = 0; i < n; i++) { path += `Q${(i + .5) * p} 33 ${(i + 1) * p} 3`; for (let k = 0; k < 5; k++) { const t = (k + .5) / 5, c = COL[(i * 5 + k) % 5]; b += `<ellipse cx="${(i + t) * p}" cy="${3 + 60 * t * (1 - t) + 7}" rx="4.5" ry="6.5" fill="${c}" style="filter:drop-shadow(0 0 5px ${c})"/>`; } }
    el.innerHTML = `<svg width="${w}" height="34" aria-hidden="true"><path d="${path}"/>${b}</svg>`; } }
  function size() { W = innerWidth; H = innerHeight; const d = Math.min(2, devicePixelRatio || 1); cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
    flakes = [...Array(Math.min(110, Math.round(W * H / 9000)))].map(() => { const z = Math.random(); return { x: Math.random() * W, y: Math.random() * H, r: 1 + z * 2.6, v: 14 + z * 34, a: .25 + z * .5, s: Math.random() * 6.3 }; }); lights(); if (still) paint(0, 0); }
  function burst() { const x = W * (.1 + Math.random() * .8), y = H * (.08 + Math.random() * .4), c = COL[Math.random() * 5 | 0]; for (let i = 0; i < 60; i++) { const a = Math.random() * 6.3, v = (60 + Math.random() * 190) * Math.min(1, H / 700); sparks.push({ x, y, dx: Math.cos(a) * v, dy: Math.sin(a) * v, l: 1, c }); } }
  function paint(dt, now) { g.clearRect(0, 0, W, H); g.fillStyle = '#fff';
    for (const f of flakes) { f.y += f.v * dt; f.x += Math.sin(now / 1400 + f.s) * 12 * dt; if (f.y > H + 5) { f.y = -5; f.x = Math.random() * W; } g.globalAlpha = f.a; g.beginPath(); g.arc(f.x, f.y, f.r, 0, 6.3); g.fill(); }
    if (party && (boom -= dt) < 0) { burst(); boom = .5 + Math.random() * .7; }
    sparks = sparks.filter(s => (s.l -= dt * .65) > 0); for (const s of sparks) { s.x += s.dx * dt; s.y += s.dy * dt; s.dx *= 1 - dt; s.dy = s.dy * (1 - dt) + 60 * dt; g.globalAlpha = s.l; g.fillStyle = s.c; g.fillRect(s.x, s.y, 3.5, 3.5); } g.globalAlpha = 1; }
  function loop(now) { paint(Math.min(.05, (now - last) / 1000), now); last = now; requestAnimationFrame(loop); }
  addEventListener('resize', size); size(); if (!still) requestAnimationFrame(loop);
  // колко остава до полунощ на 31 декември
  const left = () => { const n = new Date(), s = Math.max(0, Math.floor((new Date(n.getFullYear() + 1, 0, 1) - n) / 1000)), d = Math.floor(s / 86400), z = x => String(x).padStart(2, '0'); return (d ? d + (d == 1 ? ' ден ' : ' дни ') : '') + [s / 3600 % 24, s / 60 % 60, s % 60].map(x => z(Math.floor(x))).join(':'); };
  return { party: on => { party = on && !still; }, left };
})();
// карти за блекджека: 'A♠'; null е закритата карта. key помни кои вече са раздадени, за да се движат само новите
const Cards = (() => { let seen = new Set(); return {
  // какво прави „Напред“ в блекджека: водещият раздава
  step: x => ({ bet: Object.values(x.hands).some(h => h.bet) ? 'Раздай картите' : 'Никой не залага, приключи', play: 'Стига карти, ред е на дилъра', dealer: x.hid ? 'Обърни картата на дилъра' : x.more ? 'Дай карта на дилъра' : 'Покажи резултата', done: x.i + 1 < x.of ? 'Следваща ръка' : 'Напред' })[x.stage],
  clear() { seen = new Set(); },
  html(list, key) { return `<div class="hand21">${list.map((c, i) => { const k = key + i + c, n = !seen.has(k); seen.add(k); return c ? `<span class="card21 ${/[♥♦]/.test(c) ? 'red' : ''} ${n ? 'new' : ''}"><span>${c.slice(0, -1)}</span><span>${c.slice(-1)}\ufe0e</span></span>` : `<span class="card21 back ${n ? 'new' : ''}"></span>`; }).join('')}</div>`; } }; })();
// рулетката: редът на числата по колелото, цветовете и имената на залозите
const Roul = { WHEEL: [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26],
  color: n => n === 0 ? '#14804a' : [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36].includes(n) ? '#c4122f' : '#17131f',
  OUT: { red: 'Червено', black: 'Черно', odd: 'Нечетно', even: 'Четно', low: '1 до 18', high: '19 до 36', d1: '1 до 12', d2: '13 до 24', d3: '25 до 36' },
  name: k => Roul.OUT[k] || '№ ' + k.slice(1),
  svg() { const st = 2 * Math.PI / 37, pt = (r, a) => `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
    return `<svg viewBox="-104 -104 208 208" aria-hidden="true"><circle r="103" fill="#5a3312"/><circle r="100" fill="#f8cf6a"/><g class="whl">${Roul.WHEEL.map((n, i) => { const a = i * st, b = a - st / 2, c = a + st / 2; return `<path d="M${pt(98, b)}A98 98 0 0 1 ${pt(98, c)}L${pt(58, c)}A58 58 0 0 0 ${pt(58, b)}Z" fill="${Roul.color(n)}" stroke="#f8cf6a" stroke-width=".7"/><text transform="rotate(${i * 360 / 37}) translate(0 -84)" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">${n}</text>`; }).join('')}<circle r="58" fill="#7a4a1c" stroke="#f8cf6a" stroke-width="2"/>${[0, 90, 180, 270].map(r => `<rect x="-2.5" y="-46" width="5" height="46" rx="2.5" fill="#f8cf6a" transform="rotate(${r})"/>`).join('')}<circle r="13" fill="#f8cf6a"/></g><g class="ball"><circle cy="-67" r="5.5" fill="#fff" stroke="#0006"/></g></svg>`; } };
// „Познай думата“: mark връща за всяка буква 2 на място, 1 има я другаде, 0 няма я; bad казва защо дума не става (труден режим: всичко открито трябва да се ползва)
const Wordle={OK:/^[а-ъьюя]{5}$/,mark(w,a){const m=[...w].map((c,i)=>c==a[i]?2:0),left=[...a].filter((_,i)=>!m[i]);[...w].forEach((c,i)=>{const k=left.indexOf(c);if(!m[i]&&k>=0){m[i]=1;left.splice(k,1)}});return m},
 bad(w,rows){if(!this.OK.test(w))return'Трябват 5 букви';if(rows.some(r=>r.w==w))return'Тази дума вече я има';
  for(const r of rows)for(let i=0;i<5;i++)if(r.m[i]==2&&w[i]!=r.w[i])return`Буква ${i+1} трябва да е ${r.w[i].toUpperCase()}`;
  for(const r of rows)for(const c of r.w){const n=[...r.w].filter((y,i)=>y==c&&r.m[i]).length;if([...w].filter(y=>y==c).length<n)return`Трябва да има ${n>1?n+' пъти ':''}${c.toUpperCase()}`}return window.DUMI&&!DUMI.has(w)?'Няма такава дума':''},
 step:x=>x.stage=='pick'?'Започват':'Покажи думата'};
