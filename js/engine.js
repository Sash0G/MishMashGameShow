// Двигателят на играта. Работи изцяло в таба на телевизора; телефоните са само дистанционни.
// Създава глобалния Game. Нужни са questions.js и js/store.js.
const Game = (() => {
const rounds = ROUNDS;
const randomInt = n => Math.floor(Math.random() * n);
// --- точките: 5, когато отговарят всички; 10, когато само един отбор може да ги вземе ---
const PTS = { full: 10, all: 5, vote: 5, second: 5, name: 2, photo: 1, line: 5, card: 15, first: 5, funny: 5, steal: 5, free: 5, number: 1 };
// full копче, наддаване и най-близко число, all верен отговор, когато отговарят всички (time няма значение), second второ място при числата, name позната личност, photo/line/card/first/funny бингото,
// steal кражба от ротативката, free толкова може да заложи и отбор без точки, number най-много на едно число в рулетката
const TIME = { choice: 20, text: 40, number: 35, order: 35, vote: 25, link: 60, buzzer: 0 };
const rnd = a => a[randomInt(a.length)], shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Въпросите за един рунд в реда order (разбъркан) или както са във файла
const ordered = (r, order) => { const all = rounds[r].questions; return (order?.length === all.length ? order.map(i => all[i]) : all).map(resolve).filter(Boolean); };
const playable = r => rounds[r].questions.map(resolve).filter(Boolean);

// --- състояние ---
const LOOK = [['Отбор 1', '#f8cf6a'], ['Отбор 2', '#9adbb0'], ['Отбор 3', '#ff9f8f'], ['Отбор 4', '#bfe0ff']];
let teams = LOOK.slice(0, 2).map(([name, color]) => ({ name, color, score: 0, turn: 0 }));
const players = new Map(), photos = new Map();
const pics = [];                                                                    // снимката на всеки отбор: { v, buf, url }, стои само в браузъра на телевизора
const sounds = [];                                                                  // звукът на всеки отбор за копчето (WAV)
let S, timer, done = new Set(), guessed = [];
const fresh = () => ({ phase: 'lobby', r: 0, q: 0, qs: [], answers: {}, gains: {}, ok: {}, wagers: {}, buzz: null, perm: [], x: null, cap: {}, order: null, back: null, only: null, deck: null, resume: null, opener: 0, bdone: [], zoom: null, t0: 0, total: 0, since: Date.now() });
S = fresh();
const isTeam = v => Number.isInteger(v) && v >= 0 && v < teams.length, clearPhotos = () => { for (const p of photos.values()) URL.revokeObjectURL(p.url); photos.clear(); };
const Q = () => S.qs[S.q], qid = () => S.r + '.' + (S.back ? 'b' + S.only : S.q), at = () => [S.phase, qid(), S.x ? S.x.stage + (S.x.i ?? '') + (S.x.dealer ? ':' + S.x.dealer.length + !!S.x.open : '') : ''].join('/');
const mem = t => [...players.values()].filter(p => p.team === t), on = t => mem(t).filter(p => p.streams.size), ids = () => teams.map((_, i) => i), active = () => ids().filter(t => on(t).length);
const captain = t => { const m = on(t).length ? on(t) : mem(t); return m.length ? m[teams[t].turn++ % m.length].id : null; };
const isCap = (p, id) => p.id === id || !players.get(id)?.streams.size;
const avg = q => q.type === 'vote';                                                  // всеки гласува сам; навсякъде другаде отговорът е един за отбора
const later = (ms, fn) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
let onTime = null;                                                                  // какво става, като изтече времето: { fn, grace }
function setTimer(sec, fn, grace = 800) { clearTimeout(timer); S.t0 = Date.now(); S.total = sec * 1000; onTime = { fn, grace }; if (sec) timer = setTimeout(fn, (sec * 1000 + grace)); }
// водещият добавя секунди към часовника, който върви в момента
function addTime(sec) { if (!S.total || S.phase !== 'open') return; S.total += sec * 1000; clearTimeout(timer); timer = setTimeout(onTime.fn, S.t0 + S.total - Date.now() + onTime.grace); }
const stopTimer = () => { clearTimeout(timer); S.total = 0; };
const go = p => { S.phase = p; S.since = Date.now(); };

// --- писани отговори: кирилица, латиница и дребни грешки ---
const MAP = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ж:'zh',з:'z',и:'i',й:'i',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sht',ъ:'a',ь:'',ю:'yu',я:'ya' };
const norm = s => { s = String(s).toLowerCase(); if (/[a-zа-я]/.test(s)) s = s.replace(/4/g, 'ch').replace(/6/g, 'sh');
  return s.replace(/[а-я]/g, c => MAP[c] ?? c).replace(/q/g, 'ya').replace(/[yj]/g, 'i').replace(/w/g, 'v').replace(/c(?!h)/g, 'k').replace(/[^a-z0-9]/g, ''); };
function lev(a, b) { let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(p[j] + 1, n[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = n; } return p[b.length]; }
const textOk = (q, v) => { const n = norm(v); if (!n) return false; if ((q.any || []).some(k => n.includes(norm(k)))) return true; if (q.keywords && q.keywords.every(k => n.includes(norm(k)))) return true;
  return [q.answer, ...(q.accept || [])].some(a => { const m = norm(a); return m && lev(n, m) <= Math.floor(m.length / 5); }); };

// --- ход ---
const nextMain = () => rounds.findIndex((r, i) => !r.bonus && !done.has(i) && playable(i).length);
// --- бонус въпроси: по един, на случайни места между въпросите, може и няколко поред ---
// S.back = къде е прекъснат основният ход и какво следва (then); S.only = кой въпрос от бонус рунда върви
const bonusLeft = r => rounds[r].questions.map((_, i) => i).filter(i => !S.bdone.includes(r + ':' + i) && resolve(rounds[r].questions[i]));
function makeDeck() { const must = [], pool = []; rounds.forEach((rd, r) => { if (rd.bonus) { const c = shuffle(bonusLeft(r).map(i => [r, i])); if (rd.always) must.push(...c); else if (c.length) pool.push(c); } });
  while (must.length < BONUS_QUESTIONS && pool.length) { const k = randomInt(pool.length); must.push(pool[k].pop()); if (!pool[k].length) pool.splice(k, 1); }      // първо вид, после въпрос: за разнообразие
  shuffle(must); const late = x => rounds[x[0]].late, n = must.length;      // late: не е сред първите LATE_AFTER бонуса; тестето се тегли отзад
  for (let k = Math.max(0, n - LATE_AFTER); k < n; k++) if (late(must[k])) { const free = must.flatMap((x, j) => j < n - LATE_AFTER && !late(x) ? [j] : []); if (free.length) { const j = rnd(free); [must[k], must[j]] = [must[j], must[k]]; } }
  rounds.forEach((rd, r) => { if (!rd.inOrder) return; const at = must.flatMap((x, k) => x[0] === r ? [k] : []), its = at.map(k => must[k]).sort((a, b) => b[1] - a[1]); at.forEach((k, n) => must[k] = its[n]); });      // тегли се отзад напред
  return BONUS_QUESTIONS ? must : []; }
function drawBonus(then) { S.deck ??= makeDeck(); S.deck = S.deck.filter(([r, i]) => bonusLeft(r).includes(i));
  const m = S.back || S, len = i => playable(i).length, ahead = rounds.reduce((n, r, i) => n + (r.bonus || done.has(i) || i === m.r && then === 'next' ? 0 : len(i)), 0) + (then === 'next' ? len(m.r) - m.q - 1 : 0), b = S.deck.length;
  return b && ahead && Math.random() < b / (b + ahead - 1) ? S.deck.pop() : null; }      // равномерно по цялата игра, последният въпрос е винаги основен
function openBonus([r, i], then) { stopTimer(); S.back ??= { r: S.r, q: S.q, order: S.order, then }; S.bdone.push(r + ':' + i);
  Object.assign(S, { r, q: 0, only: i, order: null, qs: [resolve(rounds[r].questions[i])], x: null, resume: null }); go('round'); }
function resume(then) { stopTimer(); S.x = null; if (S.back) { const { then: _, ...m } = S.back; Object.assign(S, m, { back: null, only: null, qs: ordered(m.r, m.order) }); }
  if (then === 'open') return openRound(nextMain()); if (then === 'final') return go('final'); if (then === 'round') return go('round');
  if (then === 'next') S.q++; if (then === 'end' || !S.qs[S.q]) return endRound(); startQ(); }
function step(then) { then = S.back?.then ?? then; const b = drawBonus(then); if (b) openBonus(b, then); else resume(then); }
// от менюто: един въпрос от избрания бонус, после играта продължава оттам, където беше
function callBonus(r) { const all = rounds[r].questions.map((_, i) => i).filter(i => resolve(rounds[r].questions[i])), left = bonusLeft(r); if (['open', 'wager'].includes(S.phase) && S.x) S.before.forEach((v, i) => { teams[i].score = v; });
  openBonus([r, rounds[r].inOrder ? (left.length ? left : all)[0] : rnd(left.length ? left : all)], { lobby: 'open', round: 'round', read: 'same', open: 'same', wager: 'same', reveal: S.q + 1 < S.qs.length ? 'next' : 'end', scores: 'open', final: 'final' }[S.phase]); }
// --- водещият: един телефон с тайна покана от телевизора ---
const MKEY = 'mishmash-master', masters = new Set(); let invite = null, inviteT = 0, led = false, masterKey = null; try { masterKey = localStorage[MKEY] || null; } catch {}
const allNamed = () => active().every(t => teams[t].named && pics[t]);                  // име и снимка; водещият може да пусне играта и без тях
function openRound(r) { stopTimer(); const A = rounds[r].questions, order = rounds[r].shuffle ? shuffle(A.map((_, i) => i)).sort((a, b) => !!A[b].first - !!A[a].first) : null; Object.assign(S, { r, q: 0, order, back: null, only: null, qs: ordered(r, order), x: null }); if (S.qs.length) go('round'); }
const endRound = () => { stopTimer(); done.add(S.r); S.x = null; go(nextMain() < 0 ? 'final' : 'scores'); };
const advance = () => S.back || S.q + 1 < S.qs.length ? step('next') : endRound();
function startQ() { S.before = teams.map(t => t.score); const q = Q(), n = (q.options || q.items || []).length; stopTimer();
  Object.assign(S, { answers: {}, gains: {}, ok: {}, wagers: {}, buzz: null, x: null, cap: {}, size: ids().map(t => Math.max(1, on(t).length)) });
  S.perm = [...Array(n).keys()]; if (n > 2) do shuffle(S.perm); while (q.type === 'order' && S.perm.every((x, i) => x === i));
  // всеки отбор вижда отговорите в свой ред: завъртени така, че един и същ отговор да е на различно място при всеки
  const mix = shuffle([...Array(n).keys()]), turn = shuffle([...Array(n).keys()]); S.tperm = q.type === 'choice' && n > 2 ? ids().map(t => mix.map((_, i) => mix[(i + turn[t % n]) % n])) : null;
  if (q.story) go('read'); else begin(q); }
function begin(q) { if (q.wager) { go('wager'); for (const t of ids()) S.cap[t] = captain(t); } else openQ(); }
// часовникът на картината, който спира при натискане: el = изминали ms, run = кога е тръгнало за последно (null = спряно)
const zoomEl = () => S.zoom ? S.zoom.el + (S.zoom.run ? Date.now() - S.zoom.run : 0) : 0, zoomStop = () => { if (S.zoom) S.zoom = { el: zoomEl(), run: null }; }, zoomGo = () => { if (S.zoom && !S.zoom.run) S.zoom.run = Date.now(); };
function openQ() { const q = Q(); S.zoom = q.zoom ? { el: 0, run: Date.now() } : null; go('open'); if (MOD[q.type]) MOD[q.type].start(q); else setTimer(q.time ?? TIME[q.type], reveal); push(); }
function grade() { const q = Q(), A = Object.entries(S.answers), g = S.gains = {}, m = q.mult || 1;
  if (q.type === 'vote') { const c = {}; for (const [, a] of A) c[a.v] = (c[a.v] || 0) + 1; const top = Math.max(0, ...Object.values(c)); for (const [k, a] of A) S.ok[k] = c[a.v] === top; }
  else if (q.type === 'choice') for (const [k, a] of A) S.ok[k] = q.options[S.perm[a.v]] === q.answer;
  else if (q.type === 'text' || q.type === 'link') for (const [k, a] of A) S.ok[k] ??= textOk(q, a.v);
  if (avg(q)) for (const t of ids()) g[t] = Math.round(A.filter(([k]) => S.ok[k] && players.get(k)?.team === t).reduce(s => s + (q.type === 'vote' ? PTS.vote : PTS.all), 0) / Math.max(S.size[t], A.filter(([k]) => players.get(k)?.team === t).length));
  else if (q.wager) for (const t of ids()) { const w = S.wagers[t] || 0; g[t] = S.ok[t] ? w : -Math.min(w, teams[t].score); }
  else if (['choice', 'text', 'link'].includes(q.type)) for (const [k, a] of A) g[k] = S.ok[k] ? PTS.all : 0;
  if (q.type === 'number') { const live = A.filter(([, a]) => !q.under || a.v <= q.answer), d = a => Math.abs(a.v - q.answer), u = [...new Set(live.map(([, a]) => d(a)))].sort((x, y) => x - y);
    for (const [k, a] of A) { const i = live.some(l => l[0] === k) ? u.indexOf(d(a)) : 9; g[k] = i === 0 ? PTS.full : i === 1 && teams.length > 2 ? PTS.second : 0; S.ok[k] = i === 0; } }
  if (q.type === 'order') for (const [k, a] of A) { const h = a.v.filter((x, i) => S.perm[x] === i).length; g[k] = Math.round(PTS.full * h / q.items.length); S.ok[k] = h === q.items.length; }
  for (const k in g) g[k] *= m; }
const apply = k => { for (const [t, v] of Object.entries(S.gains)) teams[t].score += k * v; };
function reveal() { if (S.phase !== 'open') return; stopTimer(); zoomStop(); if (!MOD[Q().type] && Q().type !== 'buzzer') { grade(); apply(1); } go('reveal'); push(); }
function next() { const ph = S.phase;
  if (ph === 'lobby') { if (active().length < 2) return; openRound(nextMain()); }
  else if (ph === 'round') startQ();
  else if (ph === 'read') { begin(Q()); }
  else if (ph === 'wager') return openQ();
  else if (ph === 'open') { const M = MOD[Q().type]; if (M) M.next(); else if (S.buzz) return; else return reveal(); }
  else if (ph === 'reveal') advance();
  else if (ph === 'scores') step('open');
  push(); }
function checkAll() { const T = active(); if (!T.length) return push();
  if (S.phase === 'wager' && T.every(t => t in S.wagers)) return openQ();
  if (S.phase === 'open' && !MOD[Q().type] && Q().type !== 'buzzer' && (avg(Q()) ? T.every(t => on(t).every(p => p.id in S.answers)) : T.every(t => t in S.answers))) return reveal();
  push(); }

// --- особените рундове ---
const SYM = ['🍒', '🍋', '🔔', '💎'], ODDS = [['jackpot', 5], ['triple', 14], ['pair', 39], ['steal', 11], ['lose', 31]];   // шансовете на ротативката в %
// Общото за казиното (stake важи и за ротативката): залагат всички наведнъж; който не заложи, гледа; не заложи ли никой, играта свършва
const stake = t => Math.max(PTS.free, Math.floor(teams[t].score / 2));                        // до половината точки, но поне PTS.free
const allBet = () => Object.entries(S.x.hands).every(([t, h]) => h.bet !== null || !on(+t).length);
// общ екран: всички телефони на отбора управляват заедно; d = още непотвърденият залог (написано число или чипове), by = кой го е пипал последен. Вижда го само отборът
const teamOnly = t => { for (const p of on(t)) { const v = phoneView(p); for (const c of p.streams) c.send(v); } };
function typed(p, h, b) { if (typeof b.v === 'string' && /^\d{0,6}$/.test(b.v)) { h.d = b.v; h.by = p.id; teamOnly(p.team); } }
const first = () => S.resume?.id === qid() ? S.resume.i : -1;                                 // след презареждане: от следващата ръка, с вече спечеленото
function closed() { S.gains = {}; Object.assign(S.x, { quit: true, stage: 'done' }); reveal(); }
function paid() { const x = S.x; apply(1); x.stage = 'done'; if (x.i + 1 >= x.of) return reveal(); S.before = teams.map(t => t.score); S.resume = { id: qid(), i: x.i }; push(); }
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]), SPOT = /^(red|black|odd|even|low|high|d[123]|n(\d|[12]\d|3[0-6]))$/;
const lands = (k, n) => k[0] === 'n' ? +k.slice(1) === n : n > 0 && { red: RED.has(n), black: !RED.has(n), odd: n % 2 === 1, even: n % 2 === 0, low: n < 19, high: n > 18, d1: n < 13, d2: n > 12 && n < 25, d3: n > 24 }[k];
const MOD = {
slot: {
  start(q) { const o = active().sort((a, b) => teams[a].score - teams[b].score); S.x = { turns: Array(q.spins || 3).fill(o).flat(), i: -1, n: o.length, took: 0 }; this.turn(); },
  turn() { const x = S.x; stopTimer(); if (++x.i >= x.turns.length) return advance();
    if (x.i % x.n === 0) { if (x.i && !x.took) return advance(); x.took = 0; } const t = x.turns[x.i];      // цял кръг без залог: ротативката свършва
    Object.assign(x, { stage: 'bet', team: t, d: '', by: null, max: stake(t), bet: 0, reels: null, out: null, msg: '', gain: 0 }); },
  act(p, b) { const x = S.x; if (p.team !== x.team) return;
    if (b.do === 'type' && x.stage === 'bet' && b.was === x.i) return typed(p, x, b);
    if (b.do === 'pass' && x.stage === 'bet' && b.was === x.i) { this.turn(); return push(); }
    if (b.do === 'pull' && x.stage === 'bet' && b.was === x.i && Number.isInteger(b.v) && b.v >= 1 && b.v <= x.max) {
      let n = randomInt(100), out; for (const [k, w] of ODDS) { if (n < w) { out = k; break; } n -= w; }
      const s = rnd(SYM), o = rnd(SYM.filter(y => y !== s)), one = { jackpot: '🍾', triple: s, steal: '😈' }[out];
      x.reels = one ? [one, one, one] : out === 'pair' ? shuffle([s, s, o]) : shuffle([...SYM, '🍾', '😈']).slice(0, 3);
      Object.assign(x, { out, bet: b.v, stage: 'spin' }); x.took++; later(4700, () => this.settle()); push(); }
    if (b.do === 'target' && x.stage === 'target' && isTeam(b.v) && b.v !== x.team) { this.hit(b.v); push(); } },
  settle() { const x = S.x, others = active().filter(t => t !== x.team), w = { jackpot: 9, triple: 4, pair: 1, lose: -1 }[x.out];
    if (w) { x.gain = w < 0 ? -Math.min(x.bet, teams[x.team].score) : w * x.bet; teams[x.team].score += x.gain; x.msg = { jackpot: 'ДЖАКПОТ! x10', triple: 'Три еднакви! x5', pair: 'Чифт! x2', lose: 'Нищо. Залогът изгоря.' }[x.out]; this.fin(); }
    else if (others.length === 1) this.hit(others[0]);
    else { x.stage = 'target'; x.msg = 'От кого крадете?'; }
    push(); },
  hit(v) { const x = S.x, me = teams[x.team], o = teams[v], n = Math.min(PTS.steal * (Q().mult || 1), o.score);
    o.score -= n; me.score += n; x.gain = n; x.msg = `Откраднати ${n} т. от ${o.name}!`;
    this.fin(); },
  fin() { S.x.stage = 'done'; },
  next() { if (S.x.stage === 'done') this.turn(); else if (S.x.stage === 'bet' && !on(S.x.team).length) this.turn(); },
  tv: () => ({ ...S.x, turns: S.x.turns.length, d: undefined, by: undefined }),
  phone(p) { const x = S.x, mine = p.team === x.team; return { stage: x.stage, i: x.i, mine, team: x.team, d: mine ? x.d : '', own: x.by === p.id, max: x.max, out: x.out, msg: x.stage === 'done' || x.stage === 'target' ? x.msg : '', targets: mine && x.stage === 'target' ? active().filter(t => t !== p.team).map(t => ({ t, name: teams[t].name, score: teams[t].score })) : null }; } },

jack: {         // блекджек: всички отбори едновременно срещу дилъра. Картите ги раздава водещият с „Напред“: залози, раздаване, после дилърът карта по карта; x.hands[отбор] = { d, by, max, bet, cards, st: play|stand|bust|bj, res, gain }
  val(c) { let n = 0, a = 0; for (const y of c) { const r = y.slice(0, -1); n += r === 'A' ? 11 : +r || 10; a += r === 'A'; } while (n > 21 && a) { n -= 10; a--; } return n; },
  nat(c) { return c.length === 2 && this.val(c) === 21; },
  start() { S.x = { i: first() }; this.turn(); },
  turn() { const hands = {}; for (const t of active()) hands[t] = { d: '', by: null, max: stake(t), bet: null, cards: [], st: 'bet' };
    S.gains = {}; S.x = { stage: 'bet', i: S.x.i + 1, of: Q().hands || 1, hands, dealer: [], open: false, shoe: [] }; stopTimer(); },
  deal() { const x = S.x, H = Object.values(x.hands); if (x.stage !== 'bet') return; x.shoe = shuffle(['♠', '♥', '♦', '♣'].flatMap(s => ['A', 2, 3, 4, 5, 6, 7, 8, 9, 10, 'J', 'Q', 'K'].map(r => r + s)));
    for (const h of H) if (!h.bet) Object.assign(h, { bet: 0, st: 'out' }); if (H.every(h => h.st === 'out')) return closed();
    for (const h of H) { if (h.st === 'out') continue; h.cards = [x.shoe.pop(), x.shoe.pop()]; h.st = this.nat(h.cards) ? 'bj' : 'play'; } x.dealer = [x.shoe.pop(), x.shoe.pop()]; x.stage = 'play'; this.check(); },
  check() { if (Object.values(S.x.hands).some(h => h.st === 'play')) return push(); this.dealer(); },
  close() { if (S.x.stage !== 'play') return; for (const h of Object.values(S.x.hands)) if (h.st === 'play') h.st = 'stand'; this.dealer(); },
  dealer() { S.x.stage = 'dealer'; S.x.open = false; stopTimer(); push(); },
  more() { return Object.values(S.x.hands).some(h => h.st === 'stand') && this.val(S.x.dealer) < 17; },      // дилърът тегли до 17, но само ако има срещу кого
  draw() { const x = S.x; if (!x.open) x.open = true; else if (this.more()) x.dealer.push(x.shoe.pop()); else return this.settle(); if (!this.more()) later(1800, () => this.settle()); push(); },
  settle() { const x = S.x, d = this.val(x.dealer), dn = this.nat(x.dealer); if (x.stage !== 'dealer') return; stopTimer(); S.gains = {};
    for (const [t, h] of Object.entries(x.hands)) { if (h.st === 'out') continue; const n = this.val(h.cards); h.res = h.st === 'bust' ? 'bust' : h.st === 'bj' ? (dn ? 'push' : 'bj') : dn ? 'lose' : d > 21 || n > d ? 'win' : n === d ? 'push' : 'lose';
      h.gain = S.gains[t] = { bj: Math.round(h.bet * 1.5), win: h.bet, push: 0 }[h.res] ?? -Math.min(h.bet, teams[t].score); }
    paid(); },
  canDouble: (t, h) => h.st === 'play' && h.cards.length === 2 && teams[t].score >= 2 * h.bet,
  act(p, b) { const x = S.x, h = x.hands[p.team]; if (!h) return;
    if (x.stage === 'bet' && b.do === 'type' && h.bet === null && b.was === x.i) return typed(p, h, b);
    if (x.stage === 'bet' && b.do === 'bet' && h.bet === null && b.was === x.i && Number.isInteger(b.v) && b.v >= 0 && b.v <= h.max) { h.bet = b.v; return allBet() && Object.values(x.hands).every(y => !y.bet) ? this.deal() : push(); }
    if (x.stage !== 'play' || h.st !== 'play' || b.was !== h.cards.length || !['hit', 'stand', 'double'].includes(b.do) || b.do === 'double' && !this.canDouble(p.team, h)) return;
    if (b.do === 'double') { h.bet *= 2; h.dbl = true; } if (b.do !== 'stand') h.cards.push(x.shoe.pop()); const n = this.val(h.cards); h.st = n > 21 ? 'bust' : n === 21 || b.do !== 'hit' ? 'stand' : 'play'; this.check(); },
  next() { const x = S.x; if (x.stage === 'bet') this.deal(); else if (x.stage === 'play') this.close(); else if (x.stage === 'dealer') this.draw(); else this.turn(); },
  table() { const x = S.x, hid = x.stage === 'play' || x.stage === 'dealer' && !x.open, up = hid ? x.dealer.slice(0, 1) : x.dealer; return { stage: x.stage, i: x.i, of: x.of, quit: x.quit, hid, more: x.stage === 'dealer' && x.open && this.more(), dealer: hid ? [up[0], null] : up, dn: up.length ? this.val(up) : 0 }; },      // закритата карта не излиза от двигателя
  tv() { return { ...this.table(), hands: Object.fromEntries(Object.entries(S.x.hands).map(([t, { max, d, by, ...h }]) => [t, { ...h, n: this.val(h.cards) }])) }; },
  phone(p) { const h = S.x.hands[p.team]; return { ...this.table(), h: h ? { ...h, d: undefined, by: undefined, n: this.val(h.cards) } : null, d: h?.d, own: h?.by === p.id, dbl: !!h && this.canDouble(p.team, h) }; } },

roul: {         // рулетка: x.hands[отбор] = { d: чиповете преди „Заложи“, max, spots: { място: точки }, bet: общо, gain }; числата са до PTS.number точки, защото плащат 35 към 1
  start() { S.x = { i: first(), log: [] }; this.turn(); },
  turn() { const { i, log } = S.x; S.gains = {}; S.x = { stage: 'bet', i: i + 1, of: Q().hands || 1, num: null, log, hands: Object.fromEntries(active().map(t => [t, { d: {}, max: stake(t), spots: {}, bet: null }])) }; stopTimer(); },
  spin() { const x = S.x, H = Object.values(x.hands); if (x.stage !== 'bet') return; for (const h of H) h.bet ??= 0; stopTimer(); if (H.every(h => !h.bet)) return closed(); x.num = randomInt(37); x.stage = 'spin'; later(7600, () => this.settle()); push(); },
  settle() { const x = S.x; if (x.stage !== 'spin') return; S.gains = {}; x.log = [...x.log, x.num];
    for (const [t, h] of Object.entries(x.hands)) if (h.bet) { const g = Object.entries(h.spots).reduce((s, [k, v]) => s + (lands(k, x.num) ? v * (k[0] === 'n' ? 35 : k[0] === 'd' ? 2 : 1) : -v), 0); h.gain = S.gains[t] = Math.max(g, -teams[t].score); }
    paid(); },
  act(p, b) { const x = S.x, h = x.hands[p.team]; if (x.stage !== 'bet' || !h || h.bet !== null || b.was !== x.i) return; const sum = Object.values(h.d).reduce((s, v) => s + v, 0);
    if (b.do === 'chip' && SPOT.test(b.k) && Number.isInteger(b.v) && b.v > 0) { const v = h.d[b.k] || 0, add = Math.min(b.v, h.max - sum, b.k[0] === 'n' ? PTS.number - v : Infinity); if (add > 0) { h.d[b.k] = v + add; teamOnly(p.team); } return; }
    if (b.do === 'clear') { h.d = {}; return teamOnly(p.team); }
    if (b.do !== 'bet' || b.v !== 0 && b.v !== sum) return;      // залага се точно сборът, който е видял натисналият
    h.spots = b.v ? h.d : {}; h.bet = b.v; allBet() ? this.spin() : push(); },
  next() { const x = S.x; if (x.stage === 'bet') this.spin(); else if (x.stage === 'done') this.turn(); },
  tv() { return { ...S.x, hands: Object.fromEntries(Object.entries(S.x.hands).map(([t, { d, max, ...h }]) => [t, h])) }; },
  phone(p) { const x = S.x, h = x.hands[p.team]; return { stage: x.stage, i: x.i, of: x.of, quit: x.quit, num: x.stage === 'done' ? x.num : null, h: h ? { ...h, d: undefined } : null, d: h?.d }; } },

count: {
  // първата категория я започва случаен отбор, следващите се редуват; след първото число наддава който иска
  start() { if (!S.q) S.opener = randomInt(12); const A = active(); S.x = { stage: 'bid', bid: 0, team: null, first: A.length ? A[(S.opener + S.q) % A.length] : null, ch: null, tally: 0 }; stopTimer(); },
  opens(t) { const x = S.x; return x.team !== null || x.first === null || x.first === t || !on(x.first).length; },
  dare(ch) { const x = S.x; if (x.team === null) { x.msg = 'Никой не посмя.'; return reveal(); } x.ch = ch; x.stage = 'count'; const o = ch ?? active().find(t => t !== x.team); x.judge = o === undefined || masters.size ? null : captain(o);
    setTimer(Q().time ?? 120, () => {}); push(); },      // часовникът е само за изброяването; изтече ли, пак водещият решава успели ли са
  end(win) { const x = S.x; if (x.stage !== 'count') return; x.win = win; if (win) S.gains = { [x.team]: PTS.full }; else S.gains = Object.fromEntries((x.ch !== null ? [x.ch] : active().filter(t => t !== x.team)).map(t => [t, PTS.full])); apply(1); reveal(); },
  tick(v) { const x = S.x; x.tally = Math.max(0, x.tally + (v > 0 ? 1 : -1)); if (x.tally >= x.bid) this.end(true); else push(); },
  act(p, b) { const x = S.x;
    if (x.stage === 'bid' && b.do === 'bid' && Number.isInteger(b.v) && b.v > x.bid && b.v <= 999 && x.team !== p.team && this.opens(p.team)) { x.bid = b.v; x.team = p.team; push(); }
    if (x.stage === 'bid' && b.do === 'dare' && x.team !== null && x.team !== p.team && b.was === x.bid) this.dare(p.team);
    if (x.stage === 'count' && b.do === 'tick' && p.team !== x.team && x.judge && isCap(p, x.judge)) this.tick(b.v); },
  next() { const x = S.x; if (x.stage === 'bid') this.dare(null); else this.end(false); },
  tv: () => ({ ...S.x, judgeName: players.get(S.x.judge)?.name }),
  phone(p) { const x = S.x; return { stage: x.stage, bid: x.bid, may: this.opens(p.team), first: x.first, lead: x.team === p.team, team: x.team === null ? null : teams[x.team].name, tally: x.stage === 'count' ? x.tally : 0, judge: x.team !== p.team && x.stage !== 'bid' && !!x.judge && isCap(p, x.judge), who: players.get(x.judge)?.name }; } },

explain: {      // x.piles = купчинка имена за всеки отбор; x.list = минаналите през този ход: { n: име, ok: познато ли е }
  start(q) { const names = shuffle([...new Set(q.again && guessed.length >= 4 ? guessed : q.names)]), order = active().sort((a, b) => teams[a].score - teams[b].score), hands = shuffle([...order]); if (!q.again) guessed = [];
    S.x = { order, i: -1, again: !!q.again, piles: Object.fromEntries(hands.map((t, k) => [t, names.filter((_, n) => n % hands.length === k)])), list: [] }; this.turn(); },
  turn() { const x = S.x; stopTimer(); if (!x.again) guessed.push(...x.list.filter(y => y.ok).map(y => y.n)); if (++x.i >= x.order.length) return advance(); const t = x.order[x.i]; Object.assign(x, { stage: 'ready', team: t, g: null, list: [], cur: null, gain: 0 }); },
  hits: () => S.x.list.filter(y => y.ok).length,
  draw() { const x = S.x; if (!x.piles[x.team].length) x.piles[x.team] = shuffle(x.list.filter(y => !y.ok).map(y => y.n)); if (!x.piles[x.team].length) return this.stop(); x.cur = x.piles[x.team].pop(); },      // свършат ли, пасуваните се връщат
  mark(n, ok) { const y = S.x.list.find(z => z.n === n); if (y) y.ok = ok; else S.x.list.push({ n, ok }); },
  run() { S.x.stage = 'go'; this.draw(); if (S.x.stage === 'go') setTimer(Q().time || 60, () => { this.stop(); push(); }); },
  stop() { const x = S.x; if (x.stage !== 'go') return; stopTimer(); x.stage = 'done'; if (x.cur) this.mark(x.cur, false); x.cur = null; this.score(); },
  score() { const x = S.x, g = PTS.name * this.hits(); teams[x.team].score = Math.max(0, teams[x.team].score + g - x.gain); x.gain = g; },
  fix(i) { const y = S.x.stage === 'done' && S.x.list[i]; if (y) { y.ok = !y.ok; this.score(); } },      // поправка от телевизора след края на времето
  lead() { return on(S.x.team).find(p => p.id === S.x.g); },      // който от отбора е натиснал „Аз обяснявам“; изключи ли телефонът му, може да поеме друг
  teller(p) { return p.id === this.lead()?.id; },      // той вижда името, обяснява и цъка
  act(p, b) { const x = S.x; if (b.do === 'tell' && p.team === x.team && b.was === x.i && (x.stage === 'ready' || x.stage === 'go' && !this.lead())) { x.g = p.id; return push(); }
    if (b.do === 'go' && x.stage === 'ready' && this.teller(p)) { this.run(); push(); }
    if (x.stage === 'go' && this.teller(p) && b.was === x.cur && ['hit', 'pass'].includes(b.do)) { this.mark(x.cur, b.do === 'hit'); x.cur = null; this.draw(); push(); } },
  next() { const x = S.x; if (x.stage === 'ready') { if (this.lead()) this.run(); else if (!on(x.team).length) this.turn(); } else if (x.stage === 'go') this.stop(); else this.turn(); },
  tv() { const { cur, order, piles, list, ...x } = S.x; return { ...x, n: this.hits(), list: x.stage === 'done' ? list : null, who: this.lead()?.name }; },
  phone(p) { const x = S.x; return { stage: x.stage, i: x.i, role: this.teller(p) ? 'tell' : p.team === x.team ? 'guess' : 'watch', ours: p.team === x.team, team: x.team, who: this.lead()?.name, cur: x.stage === 'go' && (this.teller(p) || p.team !== x.team) ? x.cur : null, n: this.hits() }; } },

wordle: {       // дуел: два отбора се редуват на една дъска, докато някой познае думата; започва този с повече точки. Правилата (само труден режим) са в Wordle от js/festive.js
  start(q) { const o = shuffle(active()).sort((a, b) => teams[b].score - teams[a].score); S.x = { stage: 'pick', word: rnd(q.words), duo: o.slice(0, 2), rows: [], turn: null, win: null }; stopTimer(); if (o.length < 3) this.begin(); },
  pick(t) { const x = S.x; if (x.stage === 'pick' && active().includes(t) && !x.duo.includes(t)) x.duo = [x.duo[1], t]; },      // при повече от два отбора водещият избира кои са
  begin() { const x = S.x; if (teams[x.duo[1]].score > teams[x.duo[0]].score) x.duo.reverse(); x.turn = x.duo[0]; x.stage = 'play'; },
  act(p, b) { const x = S.x, w = String(b.v ?? '').toLowerCase(); if (x.stage !== 'play' || b.do !== 'guess' || p.team !== x.turn || b.was !== x.rows.length || Wordle.bad(w, x.rows)) return;
    x.rows.push({ t: p.team, w, m: Wordle.mark(w, x.word) }); if (w === x.word) return this.end(p.team); x.turn = x.duo.find(t => t !== p.team); push(); },
  end(win) { const x = S.x; x.win = win; x.stage = 'done'; S.gains = win === null ? {} : { [win]: PTS.full }; apply(1); reveal(); },
  next() { if (S.x.stage === 'pick') this.begin(); else if (S.x.stage === 'play') this.end(null); },
  tv() { const { word, ...x } = S.x; return { ...x, word: x.stage === 'done' ? word : null }; },
  phone(p) { return { ...this.tv(), mine: S.x.duo.includes(p.team) }; } },

gallery: {
  LINES: [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]],
  line(c) { return this.LINES.some(l => l.every(i => c[i])); },
  start(q) { clearPhotos(); q.cells = shuffle([...q.cells]); S.x = { stage: 'hunt', cards: Object.fromEntries(active().map(t => [t, {}])), first: null, seq: 0, when: {}, nah: {}, love: {}, i: -1 }; setTimer(q.time || 240, () => this.next(), 5000); },
  upload(p, cell, buf) { const x = S.x; if (S.phase !== 'open' || Q().type !== 'gallery' || x.stage !== 'hunt' || !x.cards[p.team] || !(cell >= 0 && cell < 9)) return false;
    const old = x.cards[p.team][cell]; if (old) { URL.revokeObjectURL(photos.get(old)?.url); photos.delete(old); } const id = newId(9); photos.set(id, { buf, url: URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' })) }); x.cards[p.team][cell] = id; x.when[id] = ++x.seq;
    if (x.first === null && this.line(x.cards[p.team])) x.first = p.team; if (Object.values(x.cards).every(c => Object.keys(c).length === 9)) this.next(); push(); return true; },
  ok(t, c) { const n = (S.x.nah[t + ':' + c] || []).length, voters = active().filter(o => o !== +t).reduce((s, o) => s + on(o).length, 0); return !!S.x.cards[t][c] && !(n > voters / 2); },
  act(p, b) { const x = S.x;
    if (x.stage === 'review' && b.do === 'nah' && x.cards[b.v]?.[x.i] && b.v !== p.team) { const k = b.v + ':' + x.i, a = x.nah[k] ||= []; const j = a.indexOf(p.id); j < 0 ? a.push(p.id) : a.splice(j, 1); push(); }
    if (x.stage === 'best' && b.do === 'love' && typeof b.v === 'string' && this.all().some(f => f.id === b.v && f.t !== p.team)) { x.love[p.id] = b.v; if ([...players.values()].filter(y => y.streams.size).every(y => y.id in x.love || !this.all().some(f => f.t !== y.team))) this.end(); push(); } },
  all() { const o = []; for (const t in S.x.cards) for (const c in S.x.cards[t]) if (this.ok(t, c)) o.push({ t: +t, c: +c, id: S.x.cards[t][c] }); return o; },
  next() { const x = S.x; if (x.stage === 'hunt') { stopTimer(); x.stage = 'review'; }
    if (x.stage === 'review') { do x.i++; while (x.i < 9 && !Object.values(x.cards).some(c => c[x.i])); if (x.i >= 9) { if (new Set(this.all().map(f => f.t)).size > 1) { x.stage = 'best'; setTimer(45, () => { this.end(); push(); }); } else this.end(); } }
    else if (x.stage === 'best') this.end(); push(); },
  // първото бинго се решава след гласуването: най-рано събраният ред само от признати снимки
  winner() { let who = null, t0 = Infinity; for (const t in S.x.cards) for (const l of this.LINES) if (l.every(c => this.ok(t, c))) { const n = Math.max(...l.map(c => S.x.when[S.x.cards[t][c]])); if (n < t0) { t0 = n; who = +t; } } return who; },
  end() { const x = S.x; if (x.stage === 'sum') return; x.stage = 'sum'; S.gains = {}; x.sum = {};
    let best = null, bv = 0; for (const f of this.all()) { const v = Object.values(x.love).filter(l => l === f.id).length / Math.max(1, active().filter(t => t !== f.t).reduce((s, t) => s + on(t).length, 0)); if (v > bv) { bv = v; best = f; } }
    x.best = best; const first = this.winner();
    for (const t in x.cards) { const v = {}; for (const c in x.cards[t]) if (this.ok(t, c)) v[c] = 1; const n = Object.keys(v).length, line = this.line(v), parts = [[`${n} снимки`, n * PTS.photo]];
      if (n === 9) parts.push(['Пълна карта', PTS.card]); else if (line) parts.push(['Ред от три', PTS.line]); if (first === +t) parts.push(['Първо бинго', PTS.first]); if (best?.t === +t) parts.push(['Най-смешна снимка', PTS.funny]);
      x.sum[t] = parts; S.gains[t] = parts.reduce((s, y) => s + y[1], 0); }
    apply(1); reveal(); },
  tv() { const x = S.x; return { stage: x.stage, i: x.i, first: x.first, cards: Object.fromEntries(Object.entries(x.cards).map(([t, c]) => [t, x.stage === 'hunt' ? Object.fromEntries(Object.keys(c).map(k => [k, 1])) : c])), hid: x.stage === 'review' ? Object.keys(x.cards).filter(t => (x.hid || []).includes(t + ':' + x.i)).map(Number) : [], rej: x.stage === 'review' ? Object.keys(x.cards).filter(t => x.cards[t][x.i] && !this.ok(t, x.i)).map(Number) : [], sum: x.sum, best: x.best }; },
  phone(p) { const x = S.x; return { stage: x.stage, i: x.i, mine: x.stage === 'hunt' ? x.cards[p.team] || {} : null,
    judge: x.stage === 'review' ? Object.keys(x.cards).filter(t => +t !== p.team && x.cards[t][x.i]).map(t => ({ t: +t, name: teams[t].name, nah: (x.nah[t + ':' + x.i] || []).includes(p.id) })) : null,
    pick: x.stage === 'best' ? this.all().filter(f => f.t !== p.team).map(f => f.id) : null, love: x.love[p.id] }; } } };

// --- действия от телевизора и от телефоните ---
function host(b) {
  if (b.do === 'next') return b.at === at() ? next() : 0;
  if (b.do === 'kick') { const p = players.get(b.id); if (p) { players.delete(b.id); for (const s of p.streams) { s.send({ gone: true }); } } }
  if (b.do === 'teams' && S.phase === 'lobby' && [2, 3, 4].includes(b.n)) { teams = LOOK.slice(0, b.n).map(([name, color], i) => teams[i] || { name, color, score: 0, turn: 0 }); let i = 0; for (const p of players.values()) if (p.team >= b.n) p.team = i++ % b.n; }
  if (b.do === 'skip' && ['round', 'read', 'open', 'wager', 'reveal'].includes(S.phase)) S.back ? step() : endRound();
  if (b.do === 'goto' && rounds[b.r] && playable(b.r).length && active().length > 1) { if (rounds[b.r].bonus) callBonus(b.r); else { if (S.back ? ['next', 'same', 'end'].includes(S.back.then) : ['read', 'open', 'wager', 'reveal'].includes(S.phase)) done.add(S.back?.r ?? S.r); openRound(b.r); } }
  if (b.do === 'score' && teams[b.t] && [1, -1, 5, -5].includes(b.v)) teams[b.t].score = Math.max(0, teams[b.t].score + b.v);
  if (b.do === 'reset') { stopTimer(); S = fresh(); done = new Set(); guessed = []; clearPhotos(); for (const t of teams) t.score = 0; }
  if (b.do === 'time' && [30, 60].includes(b.v)) addTime(b.v);
  if (b.do === 'toggle') toggle(b.t);
  if (b.do === 'award') award(b.t);
  if (b.do === 'replay') cue++;
  if (b.do === 'hide' && S.x?.stage === 'review') { const k = b.t + ':' + S.x.i, h = S.x.hid ||= []; h.includes(k) ? h.splice(h.indexOf(k), 1) : h.push(k); }
  if (b.do === 'duel' && S.phase === 'open' && Q().type === 'wordle') MOD.wordle.pick(b.t);
  if (b.do === 'fix' && S.phase === 'open' && Q().type === 'explain') MOD.explain.fix(b.i);
  if (b.do === 'tick' && S.phase === 'open' && S.x?.stage === 'count' && Q().type === 'count') return MOD.count.tick(b.v);
  push(); }
function toggle(t) { if (S.phase === 'reveal' && ['text', 'link'].includes(Q().type) && t in S.answers) { apply(-1); S.ok[t] = !S.ok[t]; grade(); apply(1); } }
// Копчето: водещият решава от телевизора кой отбор взима точките; -1 = никой, въпросът продължава и всички, включително този отбор, могат да натиснат пак
function award(t) { if (S.phase !== 'open' || Q().type !== 'buzzer' || !S.buzz) return;
  if (isTeam(t)) { S.gains = { [t]: rounds[S.r].pts ?? PTS.full }; apply(1); return reveal(); }
  S.buzz = null; zoomGo(); }

function play(p, b) {
  if (b.do === 'next') { if (led || S.phase === 'read' || S.phase === 'lobby' && !allNamed()) return; const quick = S.phase === 'open' && !['slot', 'explain', 'gallery'].includes(Q().type); if (b.at === at() && !quick && !(S.x && (['hunt', 'go', 'best', 'spin'].includes(S.x.stage) || Q().type === 'explain' && S.x.stage === 'done')) && S.phase !== 'wager' && S.phase !== 'final' && Date.now() - S.since > 1200) next(); return; }
  if (b.do === 'team' && S.phase === 'lobby' && isTeam(b.v)) { p.team = b.v; return push(); }
  if (b.do === 'rename' && S.phase === 'lobby') { const n = String(b.v || '').trim().slice(0, 18); if (n && !teams.some((t, i) => i !== p.team && t.name === n)) Object.assign(teams[p.team], { name: n, named: true }); return push(); }
  if (b.do === 'admit' && S.phase === 'reveal' && b.v !== p.team && S.ok[b.v] === false) { toggle(b.v); return push(); }
  if (b.qid !== qid()) return;
  if (S.phase === 'wager') { if (b.do === 'wager' && [0, .25, .5, 1].includes(b.v) && !(p.team in S.wagers) && isCap(p, S.cap[p.team])) { S.wagers[p.team] = Math.round(Math.max(teams[p.team].score, PTS.free) * b.v); checkAll(); } return; }
  if (S.phase !== 'open') return; const q = Q();
  if (MOD[q.type]) return MOD[q.type].act(p, b);
  if (q.type === 'buzzer') { if (b.do === 'buzz' && !S.buzz) { S.buzz = p.id; zoomStop(); push(); } return; }
  const key = avg(q) ? p.id : p.team; if (b.do !== 'answer' || key in S.answers) return;
  let v = b.v; const n = S.perm.length, int = x => Number.isInteger(x) && x >= 0 && x < n;
  if (q.type === 'choice') { if (!int(v)) return; if (S.tperm) v = S.perm.indexOf(S.tperm[p.team][v]); }      // пази се мястото от телевизора
  if (q.type === 'text' || q.type === 'link') { v = String(v ?? '').trim().slice(0, 80); if (!v) return; }
  if (q.type === 'number') { v = parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); if (!Number.isFinite(v)) return; }
  if (q.type === 'order' && !(Array.isArray(v) && v.length === n && new Set(v).size === n && v.every(int))) return;
  if (q.type === 'vote' && !players.has(v)) return;
  S.answers[key] = { v, t: Date.now() - S.t0, by: p.name }; checkAll(); }

// --- какво вижда всеки екран ---
function base() { const rd = rounds[S.r], s = { phase: S.phase, at: at(), qid: qid(), round: { title: rd.title, color: rd.color, bonus: rd.bonus }, total: S.total, left: S.total ? Math.max(0, S.t0 + S.total - Date.now()) : 0 };
  s.teams = teams.map(({ name, color, score, named }, i) => ({ name, color, score, named: !!named, sound: sounds[i]?.v || 0, pic: pics[i]?.v || 0, gain: S.phase === 'reveal' ? S.gains[i] || 0 : 0 }));
  if (['read', 'open', 'reveal', 'wager'].includes(S.phase)) { const q = Q(); s.q = { type: q.type, n: S.q + 1, of: S.qs.length, wager: !!q.wager, category: q.category, mult: q.mult, one: !avg(q) };
    if (S.phase !== 'wager') { Object.assign(s.q, { text: q.q, unit: q.unit, under: q.under, cells: q.cells }); if (q.options || q.items) s.q.options = S.perm.map(i => (q.options || q.items)[i]); if (q.type === 'vote') s.q.people = [...players.values()].map(p => ({ id: p.id, name: p.name, face: p.face })); } }
  return s; }
let cue = 0;
function tvView() { const s = base(); s.host = masters.size > 0; s.cue = cue;
  s.players = [...players.values()].map(p => ({ id: p.id, name: p.name, face: p.face, team: p.team, on: !!p.streams.size, done: p.id in S.answers }));
  s.teams.forEach((t, i) => { t.done = S.phase === 'wager' ? i in S.wagers : i in S.answers; t.cap = S.phase === 'wager' ? players.get(S.cap[i])?.name : null; });
  s.menu = rounds.map((r, i) => ({ i, title: r.title, bonus: !!r.bonus, done: r.bonus ? !!playable(i).length && !bonusLeft(i).length : done.has(i), n: playable(i).length }));
  s.buzz = S.buzz;
  if (s.q && S.phase !== 'wager') { const q = Q(); for (const k of ['lyrics', 'image', 'audio', 'mix', 'emoji', 'melody', 'fx', 'speed', 'start', 'length', 'clues']) if (q[k] !== undefined) s.q[k] = q[k];
    if (q.zoom) s.zoom = { ...q.zoom, el: zoomEl(), run: !!S.zoom?.run };
    if (S.x && MOD[q.type]) s.x = MOD[q.type].tv();
    if (S.phase === 'reveal') { Object.assign(s.q, { answer: q.type === 'order' ? q.items : q.answer, note: q.note, revealImage: q.revealImage, split: q.split }); s.answers = Object.fromEntries(Object.entries(S.answers).map(([k, a]) => [k, { v: a.v, by: a.by, ok: S.ok[k] }])); } }
  return s; }
// телефонът на водещия: всичко от телевизора плюс верния отговор и тайните бележки
function masterView(tv) { const { zoom, ...s } = tv, q = S.phase === 'lobby' ? null : Q(); if (!s.q) return s; const opts = q.options || q.items;
  s.m = { text: q.q, set: q.clues ? q.slotTitle : undefined, story: q.story, secret: q.secret, note: q.note, options: q.options ? S.perm.map(i => opts[i]) : null, answer: q.type === 'order' ? q.items.map((y, i) => i + 1 + '. ' + y).join('  ') : q.type === 'wordle' ? S.x?.word : q.answer, unit: q.unit, accept: q.accept, cur: q.type === 'explain' && S.x?.stage === 'go' ? S.x.cur : null }; return s; }
function phoneView(p) { const s = base(), q = S.qs[S.q], t = p.team; s.me = { name: p.name, face: p.face, team: t, score: teams[t].score, rank: 1 + teams.filter(x => x.score > teams[t].score).length };
  s.mates = mem(t).map(x => x.name); s.led = led; s.go = led ? false : S.phase === 'lobby' ? active().length > 1 && allNamed() : ['round', 'reveal', 'scores'].includes(S.phase) && !(S.phase === 'scores' && false);
  if (s.q?.options && q.type === 'choice' && S.tperm) s.q.options = S.tperm[t].map(i => q.options[i]);
  if (S.phase === 'wager') { const i = isCap(p, S.cap[t]); s.mine = i; s.who = players.get(S.cap[t])?.name; s.stake = Math.max(teams[t].score, PTS.free); s.done = t in S.wagers; }
  if (S.phase === 'open') { if (MOD[q.type]) s.x = MOD[q.type].phone(p); else { const a = S.answers[avg(q) ? p.id : t]; s.done = !!a; s.by = a && !avg(q) ? { name: a.by, v: q.type === 'choice' ? q.options[S.perm[a.v]] : q.type === 'order' ? '' : a.v } : null; }
    if (q.type === 'buzzer') { s.buzz = S.buzz ? (S.buzz === p.id ? 'me' : players.get(S.buzz)?.team === t ? 'mate' : 'other') : null; s.who = players.get(S.buzz)?.name; } }
  if (S.phase === 'reveal' && ['jack', 'roul', 'wordle'].includes(q.type) && S.x) s.x = MOD[q.type].phone(p);
  if (S.phase === 'reveal') { s.gain = S.gains[t] || 0; s.ok = !!S.ok[avg(q) ? p.id : t]; if (['text', 'link'].includes(q.type)) s.admit = ids().filter(o => o !== t && S.ok[o] === false).map(o => ({ t: o, name: teams[o].name, v: S.answers[o].v })); }
  return s; }

// --- запис: ако табът се презареди, играта продължава от същия въпрос ---
const SAVE = 'mishmash-game', MAXAGE = 12 * 3600e3, sign = () => 'т11' + JSON.stringify(rounds.map(r => [r.title, r.questions.length]));
function save() { try { const { qs, ...s } = S; localStorage[SAVE] = JSON.stringify({ when: Date.now(), sign: sign(), s, teams, players: [...players.values()].map(({ streams, ...p }) => p), done: [...done], guessed }); } catch (e) { console.error(e); } }
const soundKey = t => 'mishmash-sound-' + t;
function setSound(t, b) { sounds[t] = { v: Date.now(), buf: b.slice().buffer }; try { let s = ''; for (const x of b) s += String.fromCharCode(x); localStorage[soundKey(t)] = btoa(s); } catch (e) { console.error(e); } }
const picKey = t => 'mishmash-pic-' + t;
function putPic(t, v, buf) { if (pics[t]) URL.revokeObjectURL(pics[t].url); pics[t] = { v, buf, url: URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' })) }; }
function setPic(t, b) { putPic(t, Date.now(), b.slice().buffer); try { let s = ''; for (const x of b) s += String.fromCharCode(x); localStorage[picKey(t)] = btoa(s); } catch (e) { console.error(e); } }
function loadPics(keep) { for (let t = 0; t < LOOK.length; t++) try { const s = localStorage[picKey(t)]; if (!s) continue; if (keep) putPic(t, 1, Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer); else localStorage.removeItem(picKey(t)); } catch (e) { console.error(e); } }
function loadSounds(keep) { loadPics(keep); for (let t = 0; t < LOOK.length; t++) try { const s = localStorage[soundKey(t)]; if (!s) continue; if (keep) sounds[t] = { v: 1, buf: Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer }; else localStorage.removeItem(soundKey(t)); } catch (e) { console.error(e); } }
function restore() { let d; try { d = JSON.parse(localStorage[SAVE] || 'null'); } catch {} if (!d || Date.now() - d.when > MAXAGE) { loadSounds(false); return false; } loadSounds(true);
  teams = d.teams.map((t, i) => t.named ? t : { ...t, name: LOOK[i][0] }); for (const p of d.players) players.set(p.id, { ...p, streams: new Set() });
  if (d.sign !== sign()) { for (const t of teams) t.score = 0; return true; }        // въпросите са сменени: пазим само хората
  S = { ...fresh(), ...d.s }; done = new Set(d.done); ({ guessed } = d); S.total = 0; S.qs = S.phase === 'lobby' ? [] : S.back ? [resolve(rounds[S.r].questions[S.only])].filter(Boolean) : ordered(S.r, S.order);
  if (['read', 'open', 'wager', 'reveal', 'round'].includes(S.phase) && !S.qs[S.q]) { S.q = 0; S.x = null; S.phase = S.qs.length ? 'round' : 'scores'; }
  if (['read', 'open', 'wager'].includes(S.phase)) { S.phase = 'round'; S.x = null; S.before?.forEach((v, i) => { if (teams[i]) teams[i].score = v; }); }
  if (S.phase === 'reveal' && S.x?.best) S.x.best = null;                             // снимките от бингото не се пазят
  return true; }

// --- телефоните ---
let onView = () => {};
function push() { save(); const tv = tvView(); onView(tv); if (masters.size) { const v = masterView(tv); for (const c of masters) c.send(v); } for (const p of players.values()) if (p.streams.size) { const v = phoneView(p); for (const c of p.streams) c.send(v); } }
function gone(c) { if (masters.delete(c)) return push(); const p = c.player; if (!p) return; c.player = null; p.streams.delete(c); if (players.has(p.id)) checkAll(); }
function join(b) { const nm = String(b.name || '').trim().slice(0, 14); if (!nm) return { error: 'Напиши име' };
  if ([...players.values()].some(p => p.name.toLowerCase() === nm.toLowerCase())) return { error: 'Това име вече е заето' };
  if (players.size >= 40) return { error: 'Няма повече места' };
  if (S.phase !== 'lobby' && !isTeam(b.team)) return { choose: teams.map(({ name, color }) => ({ name, color })) };       // закъснелият сам избира при кого е
  const c = ids().map(t => mem(t).length), p = { id: newId(4), key: newId(12), name: nm, face: String(b.face || '🎉').slice(0, 8), team: isTeam(b.team) ? b.team : c.indexOf(Math.min(...c)), streams: new Set() };
  players.set(p.id, p); push(); return { id: p.id, key: p.key }; }
function message(c, m) {
  if (m.t === 'claim') { if (!invite || m.token !== invite || Date.now() - inviteT > 6e5) return c.send({ re: m.n, ok: false }); masterKey = newId(16); try { localStorage[MKEY] = masterKey; } catch {} for (const o of masters) o.send({ gone: true }); masters.clear(); return c.send({ re: m.n, ok: true, key: masterKey }); }
  if (m.t === 'master') { if (!masterKey || m.key !== masterKey) return c.send({ gone: true }); masters.add(c); led = true; return push(); }
  if (masters.has(c)) return m.t === 'host' && m.b ? host(m.b) : undefined;
  if (m.t === 'join') return c.send({ re: m.n, ...join(m) });
  if (m.t === 'hello') { const p = players.get(m.id); if (!p || p.key !== m.key) return c.send({ gone: true }); gone(c); c.player = p; p.streams.add(c); return push(); }
  const p = c.player; if (!p || !players.has(p.id)) return c.send({ gone: true });
  if (m.t === 'play') return play(p, m);
  if (m.t === 'sound') { const b = m.buf && new Uint8Array(m.buf), ok = !!b && S.phase === 'lobby' && b.length > 44 && b.length < 4e5 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF'; if (ok) setSound(p.team, b); c.send({ re: m.n, ok }); return push(); }
  if (m.t === 'teampic') { const b = m.buf && new Uint8Array(m.buf), ok = !!b && S.phase === 'lobby' && b.length < 6e5 && b[0] === 0xff && b[1] === 0xd8; if (ok) setPic(p.team, b); c.send({ re: m.n, ok }); return push(); }
  if (m.t === 'photo') { const f = /^team\d/.test(m.id) ? pics[+m.id[4]] : photos.get(m.id); return f && c.send({ photo: m.id, buf: f.buf }); }
  if (m.t === 'upload') { const b = m.buf && new Uint8Array(m.buf); return c.send({ re: m.n, ok: !!b && b.length < 6e6 && b[0] === 0xff && b[1] === 0xd8 && MOD.gallery.upload(p, m.cell, b) }); } }

return { invite: () => { inviteT = Date.now(); return invite = newId(8); }, host, message, gone, push, restore, photo: id => photos.get(id)?.url || '', sound: t => sounds[t]?.buf, pic: t => pics[t]?.url || '', start(fn) { onView = fn; push(); } };
})();
