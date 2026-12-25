// Новогодишен куиз, отборна версия. Без външни пакети. Стартиране: node server.js
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const PORT = +process.env.PORT || 3000, FAST = +process.env.FAST || 1;      // FAST само за тестове
const rounds = require('./questions.js').filter(r => r.enabled !== false);
const CUSTOM = process.env.CUSTOM || path.join(__dirname, 'media', 'custom'); fs.mkdirSync(CUSTOM, { recursive: true });
const XF = path.join(CUSTOM, 'answers.json');
let extra = {}; try { extra = JSON.parse(fs.readFileSync(XF, 'utf8')); } catch {}
const TIME = { choice: 20, text: 40, number: 35, order: 35, vote: 25, link: 46, buzzer: 0 };
const rnd = a => a[crypto.randomInt(a.length)], shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// --- места за ваши снимки: '@име' във въпросите ---
const slotFile = n => path.join(CUSTOM, n + '.jpg'), has = n => fs.existsSync(slotFile(n));
const slotUrl = v => !v ? v : v[0] === '@' ? (has(v.slice(1)) ? `/custom/${v.slice(1)}.jpg?${fs.statSync(slotFile(v.slice(1))).mtimeMs | 0}` : null) : '/media/' + encodeURIComponent(v);
function resolve(q) { q = { ...q };
  for (const k of ['image', 'revealImage']) if (q[k]) { q[k] = slotUrl(q[k]); if (!q[k] && k === 'image' && !q.emoji && !q.optional) return null; }
  if (q.mix) { q.mix = q.mix.map(slotUrl); if (q.mix.some(x => !x)) return null; }
  if (q.clues) q.clues = q.clues.map(c => ({ ...c, img: slotUrl(c.img) }));
  if (q.clues && q.clues.some(c => !c.img && !c.emoji)) return null;
  if (q.audio) { if (!fs.existsSync(path.join(__dirname, 'media', q.audio))) return null; q.audio = slotUrl(q.audio); }
  if (q.textSlot) { if (!extra[q.textSlot]) return null; q.q = extra[q.textSlot]; }
  if (q.answerSlot) { let a = extra[q.answerSlot]; if (!a) return null; if (q.type === 'number') { a = parseFloat(String(a).replace(/\s/g, '').replace(',', '.')); if (!Number.isFinite(a)) return null; } else { q.accept = String(a).split(/[,;+]| и /).map(x => x.trim()).filter(x => x.length > 1); } q.answer = a; }
  if (q.type === 'explain') q.names = [...q.names, ...String(extra[q.listSlot] || '').split('\n').map(x => x.trim()).filter(Boolean)];
  return q; }
const playable = r => rounds[r].questions.map(resolve).filter(Boolean);
const bad = []; for (const r of rounds) for (const q of r.questions) if (q.type === 'choice' && !q.options.includes(q.answer)) bad.push(`${r.title} / ${q.q}: answer не съвпада с options`);
if (bad.length) { console.log('Поправи questions.js:\n - ' + bad.join('\n - ')); process.exit(1); }

// --- състояние ---
const LOOK = [['Жълтите', '#ffd54a'], ['Зелените', '#7fe3d0'], ['Оранжевите', '#ffab91'], ['Лилавите', '#c9b8ff']];
let teams = LOOK.slice(0, 2).map(([name, color]) => ({ name, color, score: 0, turn: 0 }));
const players = new Map(), tvs = new Set(), photos = new Map();
let S, timer, done = new Set(), ice = null, guessed = [], unseen = [];
const fresh = () => ({ phase: 'lobby', r: 0, q: 0, qs: [], answers: {}, gains: {}, ok: {}, wagers: {}, locked: [], buzz: null, perm: [], x: null, cap: {}, frozen: null, t0: 0, total: 0, since: Date.now() });
S = fresh();
const Q = () => S.qs[S.q], qid = () => S.r + '.' + S.q, at = () => [S.phase, qid(), S.x ? S.x.stage + (S.x.i ?? '') : ''].join('/');
const mem = t => [...players.values()].filter(p => p.team === t), on = t => mem(t).filter(p => p.streams.size), ids = () => teams.map((_, i) => i), active = () => ids().filter(t => on(t).length);
const captain = t => { const m = on(t).length ? on(t) : mem(t); return m.length ? m[teams[t].turn++ % m.length].id : null; };
const isCap = (p, id) => p.id === id || !players.get(id)?.streams.size;
const avg = q => (q.type === 'choice' && !q.one) || q.type === 'vote';
const later = (ms, fn) => { clearTimeout(timer); timer = setTimeout(fn, ms / FAST); };
function setTimer(sec, fn, grace = 800) { clearTimeout(timer); S.t0 = Date.now(); S.total = sec * 1000; if (sec) timer = setTimeout(fn, (sec * 1000 + grace)); }
const stopTimer = () => { clearTimeout(timer); S.total = 0; };
const go = p => { S.phase = p; S.since = Date.now(); };

// --- писани отговори: кирилица, латиница и дребни грешки ---
const MAP = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ж:'zh',з:'z',и:'i',й:'i',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sht',ъ:'a',ь:'',ю:'yu',я:'ya' };
const norm = s => { s = String(s).toLowerCase(); if (/[a-zа-я]/.test(s)) s = s.replace(/4/g, 'ch').replace(/6/g, 'sh');
  return s.replace(/[а-я]/g, c => MAP[c] ?? c).replace(/[yj]/g, 'i').replace(/w/g, 'v').replace(/c(?!h)/g, 'k').replace(/[^a-z0-9]/g, ''); };
function lev(a, b) { let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(p[j] + 1, n[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = n; } return p[b.length]; }
const textOk = (q, v) => { const n = norm(v); if (!n) return false; if ((q.any || []).some(k => n.includes(norm(k)))) return true; if (q.keywords && q.keywords.every(k => n.includes(norm(k)))) return true;
  return [q.answer, ...(q.accept || [])].some(a => { const m = norm(a); return m && lev(n, m) <= Math.floor(m.length / 5); }); };

// --- ход ---
const nextMain = () => rounds.findIndex((r, i) => !r.bonus && !done.has(i) && playable(i).length);
function openRound(r) { stopTimer(); Object.assign(S, { r, q: 0, qs: playable(r), x: null, frozen: null }); if (!S.qs.length) return;
  if (ice !== null && !['slot', 'explain'].includes(S.qs[0].type)) { S.frozen = ice; ice = null; } go('round'); }
const endRound = () => { stopTimer(); done.add(S.r); S.x = null; go(nextMain() < 0 ? 'final' : 'scores'); };
const advance = () => { stopTimer(); S.x = null; if (S.q + 1 < S.qs.length) { S.q++; startQ(); } else endRound(); };
function startQ() { const q = Q(), n = (q.options || q.items || []).length; stopTimer();
  Object.assign(S, { answers: {}, gains: {}, ok: {}, wagers: {}, locked: [], buzz: null, x: null, cap: {}, size: ids().map(t => Math.max(1, on(t).length)) });
  S.perm = [...Array(n).keys()]; if (n > 2) do shuffle(S.perm); while (q.type === 'order' && S.perm.every((x, i) => x === i));
  if (q.wager) { go('wager'); for (const t of ids()) S.cap[t] = captain(t); setTimer(40, openQ); } else openQ(); }
function openQ() { const q = Q(); go('open'); if (MOD[q.type]) MOD[q.type].start(q); else setTimer(q.time ?? TIME[q.type], reveal); push(); }
const speed = t => 500 + Math.round(500 * Math.max(0, 1 - t / (S.total || 1))), LP = [1000, 750, 500, 250], CLUE = 9000;
const linkPts = t => LP[Math.min(3, Math.floor(t / CLUE))];
function grade() { const q = Q(), A = Object.entries(S.answers), g = S.gains = {}, m = q.mult || 1;
  if (q.type === 'vote') { const c = {}; for (const [, a] of A) c[a.v] = (c[a.v] || 0) + 1; const top = Math.max(0, ...Object.values(c)); for (const [k, a] of A) S.ok[k] = c[a.v] === top; }
  else if (q.type === 'choice') for (const [k, a] of A) S.ok[k] = q.options[S.perm[a.v]] === q.answer;
  else if (q.type === 'text' || q.type === 'link') for (const [k, a] of A) S.ok[k] ??= textOk(q, a.v);
  if (avg(q)) for (const t of ids()) g[t] = Math.round(A.filter(([k]) => S.ok[k] && players.get(k)?.team === t).reduce((s, [, a]) => s + (q.type === 'vote' ? 500 : speed(a.t)), 0) / S.size[t]);
  else if (q.wager) for (const t of ids()) { const w = S.wagers[t] || 0; g[t] = S.ok[t] ? w : -Math.min(w, teams[t].score); }
  else if (['choice', 'text', 'link'].includes(q.type)) for (const [k, a] of A) g[k] = S.ok[k] ? (q.type === 'link' ? linkPts(a.t) : speed(a.t)) : 0;
  if (q.type === 'number') { const live = A.filter(([, a]) => !q.under || a.v <= q.answer), d = a => Math.abs(a.v - q.answer), u = [...new Set(live.map(([, a]) => d(a)))].sort((x, y) => x - y);
    for (const [k, a] of A) { const i = live.some(l => l[0] === k) ? u.indexOf(d(a)) : 9; g[k] = i === 0 ? 1000 : i === 1 && teams.length > 2 ? 500 : 0; S.ok[k] = i === 0; } }
  if (q.type === 'order') for (const [k, a] of A) { const h = a.v.filter((x, i) => S.perm[x] === i).length; g[k] = Math.round(1000 * h / q.items.length); S.ok[k] = h === q.items.length; }
  for (const k in g) g[k] *= m; }
const apply = k => { for (const [t, v] of Object.entries(S.gains)) teams[t].score += k * v; };
function reveal() { if (S.phase !== 'open') return; stopTimer(); if (!MOD[Q().type] && Q().type !== 'buzzer') { S.total = (Q().time ?? TIME[Q().type]) * 1000; grade(); apply(1); S.total = 0; } go('reveal'); push(); }
function next() { const ph = S.phase;
  if (ph === 'lobby') { if (active().length < 2) return; openRound(nextMain()); }
  else if (ph === 'round') startQ();
  else if (ph === 'wager') return openQ();
  else if (ph === 'open') { const M = MOD[Q().type]; if (M) M.next(); else return reveal(); }
  else if (ph === 'reveal') advance();
  else if (ph === 'scores') openRound(nextMain());
  push(); }
function checkAll() { const T = active(); if (!T.length) return push();
  if (S.phase === 'wager' && T.every(t => t in S.wagers)) return openQ();
  if (S.phase === 'open' && !MOD[Q().type] && Q().type !== 'buzzer' && (avg(Q()) ? T.every(t => on(t).every(p => p.id in S.answers)) : T.every(t => t in S.answers))) return reveal();
  push(); }

// --- особените рундове ---
const SYM = ['🍒', '🍋', '🔔', '💎'], ODDS = [['jackpot', 4], ['triple', 12], ['pair', 34], ['steal', 9], ['swap', 5], ['ice', 9], ['lose', 27]];   // шансовете на ротативката в %
const MOD = {
slot: {
  start(q) { const o = active().sort((a, b) => teams[a].score - teams[b].score); S.x = { turns: Array(q.spins || 2).fill(o).flat(), i: -1 }; this.turn(); },
  turn() { const x = S.x; stopTimer(); if (++x.i >= x.turns.length) return advance(); const t = x.turns[x.i], m = Q().mult || 1, cap = Math.max(250 * m, Math.floor(teams[t].score / 2));
    Object.assign(x, { stage: 'bet', team: t, cap: captain(t), bets: [100, 250, 500].map(b => Math.min(b * m, cap)), bet: 0, reels: null, out: null, msg: '', gain: 0 }); },
  act(p, b) { const x = S.x;
    if (b.do === 'pull' && x.stage === 'bet' && p.team === x.team && isCap(p, x.cap) && [0, 1, 2].includes(b.v)) {
      let n = crypto.randomInt(100), out; for (const [k, w] of ODDS) { if (n < w) { out = k; break; } n -= w; }
      if (process.env.SLOT) out = process.env.SLOT.split(',')[x.i] || out;
      const s = rnd(SYM), o = rnd(SYM.filter(y => y !== s)), one = { jackpot: '🍾', triple: s, steal: '😈', swap: '🔄', ice: '🧊' }[out];
      x.reels = one ? [one, one, one] : out === 'pair' ? shuffle([s, s, o]) : shuffle([...SYM, '🍾', '😈']).slice(0, 3);
      Object.assign(x, { out, bet: x.bets[b.v], stage: 'spin' }); later(4700, () => this.settle()); push(); }
    if (b.do === 'target' && x.stage === 'target' && p.team === x.team && isCap(p, x.cap) && (b.v === -1 ? x.out === 'swap' : teams[b.v] && b.v !== x.team)) { this.hit(b.v); push(); } },
  settle() { const x = S.x, others = active().filter(t => t !== x.team), w = { jackpot: 9, triple: 4, pair: 1, lose: -1 }[x.out];
    if (w) { x.gain = w < 0 ? -Math.min(x.bet, teams[x.team].score) : w * x.bet; teams[x.team].score += x.gain; x.msg = { jackpot: 'ДЖАКПОТ! x10', triple: 'Три еднакви! x5', pair: 'Чифт! x2', lose: 'Нищо. Залогът изгоря.' }[x.out]; this.fin(); }
    else if (x.out !== 'swap' && others.length === 1) this.hit(others[0]);
    else { x.stage = 'target'; x.msg = { steal: 'От кого крадете?', swap: 'Сменяте ли си точките?', ice: 'Кого замразявате?' }[x.out]; }
    push(); },
  hit(v) { const x = S.x, me = teams[x.team], o = teams[v], m = Q().mult || 1;
    if (x.out === 'steal') { const n = Math.min(500 * m, o.score); o.score -= n; me.score += n; x.gain = n; x.msg = `Откраднати ${n} точки от ${o.name}!`; }
    if (x.out === 'swap') { if (v === -1) x.msg = 'Отказаха размяната.'; else { [me.score, o.score] = [o.score, me.score]; x.msg = `Размяна! ${me.name} и ${o.name} си смениха точките.`; } }
    if (x.out === 'ice') { ice = v; x.msg = `${o.name} са замразени: 5 секунди закъснение на всеки въпрос в следващия рунд.`; }
    this.fin(); },
  fin() { S.x.stage = 'done'; },
  next() { if (S.x.stage === 'done') this.turn(); else if (S.x.stage === 'bet' && !players.get(S.x.cap)?.streams.size) this.turn(); },
  tv: () => ({ ...S.x, turns: S.x.turns.length }),
  phone(p) { const x = S.x, mine = p.team === x.team && isCap(p, x.cap); return { stage: x.stage, i: x.i, mine, who: players.get(x.cap)?.name, bets: x.bets, out: x.out, msg: x.stage === 'done' || x.stage === 'target' ? x.msg : '', targets: mine && x.stage === 'target' ? active().filter(t => t !== p.team).map(t => ({ t, name: teams[t].name, score: teams[t].score })) : null }; } },

count: {
  start() { S.x = { stage: 'bid', bid: 0, team: null, ch: null, tally: 0 }; setTimer(45, () => this.dare(null)); },
  dare(ch) { const x = S.x; if (x.team === null) { x.msg = 'Никой не посмя.'; return reveal(); } x.ch = ch; x.stage = 'ready'; const o = ch ?? active().find(t => t !== x.team); x.judge = o === undefined ? null : captain(o); stopTimer(); later(5000, () => this.run()); push(); },
  run() { S.x.stage = 'count'; setTimer(Q().time || 30, () => this.end(false), 2500); push(); },
  end(win) { const x = S.x; if (x.stage !== 'count') return; x.win = win; if (win) S.gains = { [x.team]: 1000 }; else S.gains = Object.fromEntries((x.ch !== null ? [x.ch] : active().filter(t => t !== x.team)).map(t => [t, 1000])); apply(1); reveal(); },
  tick(v) { const x = S.x; x.tally = Math.max(0, x.tally + (v > 0 ? 1 : -1)); if (x.tally >= x.bid) this.end(true); else push(); },
  act(p, b) { const x = S.x;
    if (x.stage === 'bid' && b.do === 'bid' && [1, 2, 5].includes(b.v) && x.team !== p.team && b.was === x.bid) { x.bid += b.v; x.team = p.team; setTimer(25, () => this.dare(null)); push(); }
    if (x.stage === 'bid' && b.do === 'dare' && x.team !== null && x.team !== p.team && b.was === x.bid) this.dare(p.team);
    if (x.stage === 'count' && b.do === 'tick' && p.team !== x.team && isCap(p, x.judge)) this.tick(b.v); },
  next() { const x = S.x; if (x.stage === 'bid') this.dare(null); else if (x.stage === 'ready') this.run(); else this.end(false); },
  tv: () => ({ ...S.x, judgeName: players.get(S.x.judge)?.name }),
  phone(p) { const x = S.x; return { stage: x.stage, bid: x.bid, lead: x.team === p.team, team: x.team === null ? null : teams[x.team].name, tally: x.stage === 'count' ? x.tally : 0, judge: x.team !== p.team && x.stage !== 'bid' && isCap(p, x.judge), who: players.get(x.judge)?.name }; } },

explain: {
  start(q) { const pool = q.again && guessed.length >= 4 ? guessed : q.names; unseen = shuffle([...new Set(pool)]); if (!q.again) guessed = []; S.x = { order: active().sort((a, b) => teams[a].score - teams[b].score), i: -1, again: !!q.again }; this.turn(); },
  turn() { const x = S.x; stopTimer(); if (++x.i >= x.order.length) return advance(); const t = x.order[x.i]; Object.assign(x, { stage: 'ready', team: t, g: captain(t), got: [], passed: [], cur: null }); },
  draw() { const x = S.x; if (!unseen.length) { if (x.passed.length) { unseen = shuffle(x.passed); x.passed = []; } else return this.stop(); } x.cur = unseen.pop(); },
  run() { S.x.stage = 'go'; this.draw(); if (S.x.stage === 'go') setTimer(Q().time || 60, () => { this.stop(); push(); }); },
  stop() { const x = S.x; if (x.stage !== 'go') return; stopTimer(); x.stage = 'done'; if (x.cur && !x.got.includes(x.cur)) unseen.unshift(x.cur); unseen.unshift(...x.passed); x.gain = 200 * x.got.length; teams[x.team].score += x.gain; },
  helper(p) { const x = S.x; return p.id !== x.g && (p.team === x.team || on(x.team).length < 2); },
  act(p, b) { const x = S.x; if (b.do === 'go' && x.stage === 'ready' && p.team === x.team) { this.run(); push(); }
    if (x.stage === 'go' && this.helper(p) && b.was === x.cur && ['hit', 'pass'].includes(b.do)) { if (b.do === 'hit') { x.got.push(x.cur); if (!x.again) guessed.push(x.cur); } else x.passed.push(x.cur); x.cur = null; this.draw(); push(); } },
  next() { const x = S.x; if (x.stage === 'ready') this.run(); else if (x.stage === 'go') this.stop(); else this.turn(); },
  tv: () => { const { cur, order, passed, ...x } = S.x; return { ...x, got: x.stage === 'done' ? x.got : x.got.length, who: players.get(x.g)?.name }; },
  phone(p) { const x = S.x; return { stage: x.stage, i: x.i, role: p.id === x.g ? 'guess' : this.helper(p) ? 'help' : 'watch', ours: p.team === x.team, who: players.get(x.g)?.name, cur: x.stage === 'go' ? x.cur : null, n: x.got.length }; } },

gallery: {
  LINES: [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]],
  line(c) { return this.LINES.some(l => l.every(i => c[i])); },
  start(q) { photos.clear(); S.x = { stage: 'hunt', cards: Object.fromEntries(active().map(t => [t, {}])), first: null, nah: {}, love: {}, i: -1 }; setTimer(q.time || 240, () => this.next(), 5000); },
  upload(p, cell, buf) { const x = S.x; if (S.phase !== 'open' || Q().type !== 'gallery' || x.stage !== 'hunt' || !x.cards[p.team] || !(cell >= 0 && cell < 9)) return false;
    const old = x.cards[p.team][cell]; if (old) photos.delete(old); const id = crypto.randomBytes(9).toString('hex'); photos.set(id, buf); x.cards[p.team][cell] = id;
    if (x.first === null && this.line(x.cards[p.team])) x.first = p.team; if (Object.values(x.cards).every(c => Object.keys(c).length === 9)) this.next(); push(); return true; },
  ok(t, c) { const n = (S.x.nah[t + ':' + c] || []).length, voters = active().filter(o => o !== +t).reduce((s, o) => s + on(o).length, 0); return !!S.x.cards[t][c] && !(n > voters / 2); },
  act(p, b) { const x = S.x;
    if (x.stage === 'review' && b.do === 'nah' && x.cards[b.v]?.[x.i] && b.v !== p.team) { const k = b.v + ':' + x.i, a = x.nah[k] ||= []; const j = a.indexOf(p.id); j < 0 ? a.push(p.id) : a.splice(j, 1); push(); }
    if (x.stage === 'best' && b.do === 'love' && typeof b.v === 'string' && this.all().some(f => f.id === b.v && f.t !== p.team)) { x.love[p.id] = b.v; if ([...players.values()].filter(y => y.streams.size).every(y => y.id in x.love || !this.all().some(f => f.t !== y.team))) this.end(); push(); } },
  all() { const o = []; for (const t in S.x.cards) for (const c in S.x.cards[t]) if (this.ok(t, c)) o.push({ t: +t, c: +c, id: S.x.cards[t][c] }); return o; },
  next() { const x = S.x; if (x.stage === 'hunt') { stopTimer(); x.stage = 'review'; }
    if (x.stage === 'review') { do x.i++; while (x.i < 9 && !Object.values(x.cards).some(c => c[x.i])); if (x.i >= 9) { if (new Set(this.all().map(f => f.t)).size > 1) { x.stage = 'best'; setTimer(45, () => { this.end(); push(); }); } else this.end(); } }
    else if (x.stage === 'best') this.end(); push(); },
  end() { const x = S.x; if (x.stage === 'sum') return; x.stage = 'sum'; S.gains = {}; x.sum = {};
    let best = null, bv = 0; for (const f of this.all()) { const v = Object.values(x.love).filter(l => l === f.id).length / Math.max(1, active().filter(t => t !== f.t).reduce((s, t) => s + on(t).length, 0)); if (v > bv) { bv = v; best = f; } }
    x.best = best;
    for (const t in x.cards) { const v = {}; for (const c in x.cards[t]) if (this.ok(t, c)) v[c] = 1; const n = Object.keys(v).length, line = this.line(v), parts = [[`${n} снимки`, n * 100]];
      if (n === 9) parts.push(['Пълна карта', 1500]); else if (line) parts.push(['Ред от три', 500]); if (x.first === +t && line) parts.push(['Първо бинго', 500]); if (best?.t === +t) parts.push(['Най-смешна снимка', 500]);
      x.sum[t] = parts; S.gains[t] = parts.reduce((s, y) => s + y[1], 0); }
    apply(1); reveal(); },
  tv() { const x = S.x; return { stage: x.stage, i: x.i, first: x.first, cards: Object.fromEntries(Object.entries(x.cards).map(([t, c]) => [t, x.stage === 'hunt' ? Object.fromEntries(Object.keys(c).map(k => [k, 1])) : c])), rej: x.stage === 'review' ? Object.keys(x.cards).filter(t => x.cards[t][x.i] && !this.ok(t, x.i)).map(Number) : [], sum: x.sum, best: x.best }; },
  phone(p) { const x = S.x; return { stage: x.stage, i: x.i, mine: x.stage === 'hunt' ? x.cards[p.team] || {} : null,
    judge: x.stage === 'review' ? Object.keys(x.cards).filter(t => +t !== p.team && x.cards[t][x.i]).map(t => ({ t: +t, name: teams[t].name, nah: (x.nah[t + ':' + x.i] || []).includes(p.id) })) : null,
    pick: x.stage === 'best' ? this.all().filter(f => f.t !== p.team).map(f => f.id) : null, love: x.love[p.id] }; } } };

// --- действия от телевизора и от телефоните ---
function host(b) {
  if (b.do === 'next') return b.at === at() ? next() : 0;
  if (b.do === 'kick') { const p = players.get(b.id); if (p) { players.delete(b.id); for (const s of p.streams) { send(s, { gone: true }); s.end(); } } }
  if (b.do === 'teams' && S.phase === 'lobby' && [2, 3, 4].includes(b.n)) { teams = LOOK.slice(0, b.n).map(([name, color], i) => teams[i] || { name, color, score: 0, turn: 0 }); let i = 0; for (const p of players.values()) if (p.team >= b.n) p.team = i++ % b.n; }
  if (b.do === 'skip' && ['round', 'open', 'wager', 'reveal'].includes(S.phase)) endRound();
  if (b.do === 'goto' && rounds[b.r] && playable(b.r).length && active().length > 1) { if (['open', 'wager', 'reveal'].includes(S.phase)) done.add(S.r); openRound(b.r); }
  if (b.do === 'score' && teams[b.t] && [100, -100].includes(b.v)) teams[b.t].score = Math.max(0, teams[b.t].score + b.v);
  if (b.do === 'reset') { stopTimer(); S = fresh(); done = new Set(); ice = null; guessed = []; photos.clear(); for (const t of teams) t.score = 0; }
  if (b.do === 'toggle') toggle(b.t);
  if (b.do === 'judge' && S.phase === 'open') judge(!!b.ok);
  if (b.do === 'tick' && S.phase === 'open' && S.x?.stage === 'count' && Q().type === 'count') return MOD.count.tick(b.v);
  push(); }
function toggle(t) { if (S.phase === 'reveal' && ['text', 'link'].includes(Q().type) && t in S.answers) { apply(-1); S.ok[t] = !S.ok[t]; S.total = (Q().time ?? TIME[Q().type]) * 1000; grade(); S.total = 0; apply(1); } }
function judge(ok) { if (!S.buzz) return; const t = players.get(S.buzz)?.team; if (t === undefined) { S.buzz = null; return; } if (ok) { S.gains = { [t]: 1000 }; apply(1); go('reveal'); } else { S.locked.push(t); S.buzz = null; } }

function play(p, b) {
  if (b.do === 'next') { const quick = S.phase === 'open' && !['slot', 'explain', 'gallery'].includes(Q().type); if (b.at === at() && !quick && !(S.x && ['hunt', 'go', 'best', 'spin'].includes(S.x.stage)) && S.phase !== 'wager' && S.phase !== 'final' && Date.now() - S.since > 1200 / FAST) next(); return; }
  if (b.do === 'team' && S.phase === 'lobby' && teams[b.v]) { p.team = b.v; return push(); }
  if (b.do === 'rename' && S.phase === 'lobby') { const n = String(b.v || '').trim().slice(0, 18); if (n && !teams.some((t, i) => i !== p.team && t.name === n)) teams[p.team].name = n; return push(); }
  if (b.do === 'admit' && S.phase === 'reveal' && b.v !== p.team && S.ok[b.v] === false) { toggle(b.v); return push(); }
  if (b.qid !== qid()) return;
  if (S.phase === 'wager') { if (b.do === 'wager' && [0, .25, .5, 1].includes(b.v) && !(p.team in S.wagers) && isCap(p, S.cap[p.team])) { S.wagers[p.team] = Math.round(Math.max(teams[p.team].score, 500) * b.v); checkAll(); } return; }
  if (S.phase !== 'open') return; const q = Q();
  if (S.frozen === p.team && Date.now() - S.since < 5000 && b.do !== 'tick') return;
  if (MOD[q.type]) return MOD[q.type].act(p, b);
  if (q.type === 'buzzer') { if (b.do === 'buzz' && !S.buzz && !S.locked.includes(p.team)) { S.buzz = p.id; push(); } if (b.do === 'judge' && S.buzz && players.get(S.buzz)?.team !== p.team) { judge(!!b.v); push(); } return; }
  const key = avg(q) ? p.id : p.team; if (b.do !== 'answer' || key in S.answers) return;
  let v = b.v; const n = S.perm.length, int = x => Number.isInteger(x) && x >= 0 && x < n;
  if (q.type === 'choice' && !int(v)) return;
  if (q.type === 'text' || q.type === 'link') { v = String(v ?? '').trim().slice(0, 80); if (!v) return; }
  if (q.type === 'number') { v = parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); if (!Number.isFinite(v)) return; }
  if (q.type === 'order' && !(Array.isArray(v) && v.length === n && new Set(v).size === n && v.every(int))) return;
  if (q.type === 'vote' && !players.has(v)) return;
  S.answers[key] = { v, t: Date.now() - S.t0, by: p.name }; checkAll(); }

// --- какво вижда всеки екран ---
function base() { const rd = rounds[S.r], s = { phase: S.phase, at: at(), qid: qid(), round: { title: rd.title, how: rd.how, color: rd.color, bonus: rd.bonus, n: rounds.slice(0, S.r + 1).filter(r => !r.bonus).length, of: rounds.filter(r => !r.bonus).length }, total: S.total, left: S.total ? Math.max(0, S.t0 + S.total - Date.now()) : 0 };
  s.teams = teams.map(({ name, color, score }, i) => ({ name, color, score, gain: S.phase === 'reveal' ? S.gains[i] || 0 : 0 }));
  if (['open', 'reveal', 'wager'].includes(S.phase)) { const q = Q(); s.q = { type: q.type, n: S.q + 1, of: S.qs.length, wager: !!q.wager, category: q.category, mult: q.mult, one: !avg(q) };
    if (S.phase !== 'wager') { Object.assign(s.q, { text: q.q, unit: q.unit, under: q.under, cells: q.cells }); if (q.options || q.items) s.q.options = S.perm.map(i => (q.options || q.items)[i]); if (q.type === 'vote') s.q.people = [...players.values()].map(p => ({ id: p.id, name: p.name, face: p.face })); } }
  return s; }
function tvView() { const s = base(); s.urls = urls(); s.frozen = S.frozen;
  s.players = [...players.values()].map(p => ({ id: p.id, name: p.name, face: p.face, team: p.team, on: !!p.streams.size, done: p.id in S.answers }));
  s.teams.forEach((t, i) => { t.done = S.phase === 'wager' ? i in S.wagers : i in S.answers; t.locked = S.locked.includes(i); t.cap = S.phase === 'wager' ? players.get(S.cap[i])?.name : null; });
  s.menu = rounds.map((r, i) => ({ i, title: r.title, bonus: !!r.bonus, done: done.has(i), n: playable(i).length }));
  s.buzz = S.buzz;
  if (s.q && S.phase !== 'wager') { const q = Q(); for (const k of ['image', 'audio', 'mix', 'emoji', 'melody', 'fx', 'speed', 'start', 'length', 'clues']) if (q[k] !== undefined) s.q[k] = q[k];
    if (S.x && MOD[q.type]) s.x = MOD[q.type].tv();
    if (S.phase === 'reveal') { Object.assign(s.q, { answer: q.type === 'order' ? q.items : q.answer, note: q.note, revealImage: q.revealImage }); s.answers = Object.fromEntries(Object.entries(S.answers).map(([k, a]) => [k, { v: a.v, by: a.by, ok: S.ok[k] }])); } }
  return s; }
function phoneView(p) { const s = base(), q = S.qs[S.q], t = p.team; s.me = { name: p.name, face: p.face, team: t, score: teams[t].score, rank: 1 + teams.filter(x => x.score > teams[t].score).length };
  s.mates = mem(t).map(x => x.name); s.go = S.phase === 'lobby' ? active().length > 1 : ['round', 'reveal', 'scores'].includes(S.phase) && !(S.phase === 'scores' && false);
  if (S.phase === 'wager') { const i = isCap(p, S.cap[t]); s.mine = i; s.who = players.get(S.cap[t])?.name; s.stake = Math.max(teams[t].score, 500); s.done = t in S.wagers; }
  if (S.phase === 'open') { if (S.frozen === t && !['slot', 'explain'].includes(q.type)) s.ice = Math.max(0, 5000 - (Date.now() - S.since));
    if (MOD[q.type]) s.x = MOD[q.type].phone(p); else { const a = S.answers[avg(q) ? p.id : t]; s.done = !!a; s.by = a && !avg(q) ? { name: a.by, v: q.type === 'choice' ? s.q.options[a.v] : q.type === 'order' ? '' : a.v } : null; }
    if (q.type === 'buzzer') { s.buzz = S.buzz ? (S.buzz === p.id ? 'me' : players.get(S.buzz)?.team === t ? 'mate' : 'other') : null; s.locked = S.locked.includes(t); s.who = players.get(S.buzz)?.name; } }
  if (S.phase === 'reveal') { s.gain = S.gains[t] || 0; s.ok = !!S.ok[avg(q) ? p.id : t]; if (['text', 'link'].includes(q.type)) s.admit = ids().filter(o => o !== t && S.ok[o] === false).map(o => ({ t: o, name: teams[o].name, v: S.answers[o].v })); }
  return s; }
const send = (r, o) => r.write('data: ' + JSON.stringify(o) + '\n\n');
function push() { const t = tvView(); for (const r of tvs) send(r, t); for (const p of players.values()) if (p.streams.size) { const v = phoneView(p); for (const r of p.streams) send(r, v); } }
function urls() { const o = []; for (const [n, l] of Object.entries(os.networkInterfaces())) for (const i of l) if (i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254')) o.push({ u: `http://${i.address}:${PORT}`, w: (/virtual|vethernet|vmware|vbox|docker|wsl|tun|tap|vpn|bridge/i.test(n) ? 10 : 0) + (i.address.startsWith('192.168.') ? 0 : 1) }); return o.sort((a, b) => a.w - b.w).map(x => x.u); }

// --- страница "Добави снимки" ---
function slots() { const out = [];
  for (const r of rounds) { const items = []; for (const q of r.questions) { const im = [], add = (v, l) => { if (v && v[0] === '@') im.push({ id: v.slice(1), label: l, url: slotUrl(v) }); };
      add(q.image, 'Снимка'); (q.mix || []).forEach((v, i) => add(v, i ? 'Долната половина' : 'Горната половина')); (q.clues || []).forEach(c => add(c.img, c.label)); add(q.revealImage, 'Снимка след отговора');
      const f = []; if (q.textSlot) f.push({ id: q.textSlot, label: q.textLabel || 'Текст', big: true, v: extra[q.textSlot] || '' }); if (q.answerSlot) f.push({ id: q.answerSlot, label: q.answerLabel || 'Верен отговор', v: extra[q.answerSlot] || '' }); if (q.listSlot && !q.again) f.push({ id: q.listSlot, label: 'Хора от компанията, по един на ред', big: true, v: extra[q.listSlot] || '' });
      if (im.length || f.length) items.push({ title: q.slotTitle || q.q || q.answer, im, f, ready: !!resolve(q) }); }
    if (items.length) out.push({ title: r.title, bonus: !!r.bonus, items }); } return out; }
const known = () => { const i = new Set(), f = new Set(); for (const r of slots()) for (const q of r.items) { q.im.forEach(x => i.add(x.id)); q.f.forEach(x => f.add(x.id)); } return { i, f }; };

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.ogg': 'audio/ogg' };
const file = (res, root, name) => { const f = path.join(root, name); if (!f.startsWith(root + path.sep)) return res.writeHead(403).end(); fs.readFile(f, (e, d) => e ? res.writeHead(404).end('Няма такъв файл') : res.writeHead(200, { 'content-type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(d)); };
const PUB = path.join(__dirname, 'public'), MED = path.join(__dirname, 'media');
http.createServer((req, res) => {
  let u, name; try { u = new URL(req.url, 'http://x'); name = decodeURIComponent(u.pathname); } catch { return res.writeHead(400).end(); }
  const g = k => u.searchParams.get(k), local = /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress || ''), deny = () => res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('Само от лаптопа :)');
  const ok = o => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(o || {}));
  if (req.method === 'POST') { const pic = name === '/upload' || name === '/slot', max = pic ? 6e6 : 2e4, parts = []; let n = 0; req.on('data', d => { n += d.length; if (n > max) req.destroy(); else parts.push(d); });
    req.on('end', () => { const buf = Buffer.concat(parts);
      if (pic) { if (buf[0] !== 0xff || buf[1] !== 0xd8) return res.writeHead(400).end();
        if (name === '/slot') { if (!local) return deny(); if (!known().i.has(g('id'))) return res.writeHead(404).end(); fs.writeFileSync(slotFile(g('id')), buf); push(); return ok(slots()); }
        const p = players.get(g('id')); if (!p || p.key !== g('key')) return res.writeHead(403).end(); return ok({ ok: MOD.gallery.upload(p, +g('cell'), buf) }); }
      let b; try { b = JSON.parse(buf); } catch { return res.writeHead(400).end(); } if (!b || typeof b !== 'object') return res.writeHead(400).end();
      if (name === '/host') { if (!local) return deny(); host(b); return ok(); }
      if (name === '/extra') { if (!local) return deny(); if (!known().f.has(b.id)) return res.writeHead(404).end(); extra[b.id] = String(b.v || '').slice(0, 1500); fs.writeFileSync(XF, JSON.stringify(extra, null, 1)); push(); return ok(slots()); }
      if (name === '/unslot') { if (!local) return deny(); if (known().i.has(b.id)) fs.rmSync(slotFile(b.id), { force: true }); push(); return ok(slots()); }
      if (name === '/join') { const nm = String(b.name || '').trim().slice(0, 14); if (!nm) return ok({ error: 'Напиши име' }); if ([...players.values()].some(p => p.name.toLowerCase() === nm.toLowerCase())) return ok({ error: 'Това име вече е заето' });
        const c = ids().map(t => mem(t).length), p = { id: crypto.randomBytes(4).toString('hex'), key: crypto.randomBytes(12).toString('hex'), name: nm, face: String(b.face || '🎉').slice(0, 8), team: c.indexOf(Math.min(...c)), streams: new Set() }; players.set(p.id, p); push(); return ok({ id: p.id, key: p.key }); }
      const p = players.get(b.id); if (name !== '/play' || !p || p.key !== b.key) return res.writeHead(403).end(); play(p, b); ok(); }); return; }
  if (name === '/events') { const tv = g('tv'), p = players.get(g('id')); if (tv && !local) return deny();
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }); res.write('retry: 1000\n\n');
    if (tv) { tvs.add(res); req.on('close', () => tvs.delete(res)); return send(res, tvView()); }
    if (!p || p.key !== g('key')) { send(res, { gone: true }); return res.end(); }
    p.streams.add(res); req.on('close', () => { p.streams.delete(res); if (players.has(p.id)) checkAll(); }); return push(); }
  if (name.startsWith('/photo/')) { const f = photos.get(name.slice(7)); return f ? res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' }).end(f) : res.writeHead(404).end(); }
  if (name === '/') return file(res, PUB, 'play.html'); if (name === '/qr.js') return file(res, PUB, 'qr.js');
  if (!local) return deny();
  if (name === '/tv') return file(res, PUB, 'tv.html'); if (name === '/photos') return file(res, PUB, 'photos.html'); if (name === '/slots') return ok(slots());
  if (name.startsWith('/custom/')) return file(res, CUSTOM, name.slice(8)); if (name.startsWith('/media/')) return file(res, MED, name.slice(7));
  res.writeHead(404).end();
}).on('error', e => { console.log(e.code === 'EADDRINUSE' ? `Порт ${PORT} е зает: куизът сигурно вече работи в друг прозорец.` : e.message); process.exit(1); })
.listen(PORT, '0.0.0.0', () => { console.log(`\n  Екран за телевизора:   http://localhost:${PORT}/tv\n  Добавяне на снимки:    http://localhost:${PORT}/photos\n  Телефоните влизат на:  ${urls()[0] || '(няма мрежа! свържи лаптопа към Wi-Fi)'}\n\n  Не затваряй този прозорец, докато играете.\n`);
  if (!process.env.NO_OPEN) { const t = `http://localhost:${PORT}/tv`, c = { win32: ['cmd', ['/c', 'start', t]], darwin: ['open', [t]] }[process.platform] || ['xdg-open', [t]]; require('child_process').spawn(...c, { stdio: 'ignore' }).on('error', () => {}); } });
setInterval(() => { for (const r of tvs) r.write(':\n\n'); for (const p of players.values()) for (const r of p.streams) r.write(':\n\n'); }, 15000);
