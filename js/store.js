// Снимки и отговори, добавени от photos.html. Стоят само в този браузър (IndexedDB), не се качват никъде.
const newId = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const Store = (() => {
  const img = {}, text = {}, ch = new BroadcastChannel('mishmash-store'); let db;
  const wait = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const open = () => db ??= new Promise((ok, no) => { const r = indexedDB.open('mishmash', 1); r.onupgradeneeded = () => { r.result.createObjectStore('img'); r.result.createObjectStore('text'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const all = async (name, into, map) => { const s = (await open()).transaction(name).objectStore(name), [k, v] = await Promise.all([wait(s.getAllKeys()), wait(s.getAll())]); for (const x in into) delete into[x]; k.forEach((x, i) => into[x] = map(v[i])); };
  const write = async (name, id, v) => { const s = (await open()).transaction(name, 'readwrite').objectStore(name); await wait(v === null || v === '' ? s.delete(id) : s.put(v, id)); await load(); ch.postMessage(1); };
  async function load() { await all('img', img, b => ({ blob: b, url: URL.createObjectURL(b) })); await all('text', text, t => t); }
  return { img, text, load, setImg: (id, b) => write('img', id, b), setText: (id, t) => write('text', id, t), onchange: fn => ch.onmessage = () => load().then(fn) };
})();

// --- места за ваши снимки: '@име' във въпросите; без @ е файл от папка media ---
const slotUrl = v => !v ? v : v[0] === '@' ? Store.img[v.slice(1)]?.url || null : 'media/' + encodeURIComponent(v);
// Връща готов за игра въпрос или null, ако още нещо му липсва
function resolve(q) { const extra = Store.text; q = { ...q };
  for (const k of ['image', 'revealImage']) if (q[k]) { q[k] = slotUrl(q[k]); if (!q[k] && k === 'image' && !q.emoji && !q.optional) return null; }
  if (q.mix) { q.mix = q.mix.map(slotUrl); if (q.mix.some(x => !x)) return null; }
  if (q.split) { q.split = q.split.map(slotUrl); if (q.split.some(x => !x)) return null; }
  if (q.clues) q.clues = q.clues.map(c => ({ ...c, img: slotUrl(c.img) }));
  if (q.clues && q.clues.some(c => !c.img && !c.emoji)) return null;
  if (q.audio) q.audio = slotUrl(q.audio);
  if (q.textSlot) { if (!extra[q.textSlot]) return null; q.q = extra[q.textSlot]; }
  if (q.answerSlot) { let a = extra[q.answerSlot]; if (!a) return null; if (q.type === 'number') { a = parseFloat(String(a).replace(/\s/g, '').replace(',', '.')); if (!Number.isFinite(a)) return null; } else { q.accept = String(a).split(/[,;+]| и /).map(x => x.trim()).filter(x => x.length > 1); } q.answer = a; }
  if (q.type === 'explain') q.names = [...q.names, ...String(extra[q.listSlot] || '').split('\n').map(x => x.trim()).filter(Boolean)];
  return q; }

function slots() { const out = [], extra = Store.text;
  for (const r of ROUNDS) { const items = []; for (const q of r.questions) { const im = [], add = (v, l) => { if (v && v[0] === '@') im.push({ id: v.slice(1), label: l, url: slotUrl(v) }); };
      add(q.image, 'Снимка'); (q.mix || []).forEach((v, i) => add(v, i ? 'Долната половина' : 'Горната половина')); (q.clues || []).forEach(c => add(c.img, c.label)); add(q.revealImage, 'Снимка след отговора');
      const f = []; if (q.textSlot) f.push({ id: q.textSlot, label: q.textLabel || 'Текст', big: true, v: extra[q.textSlot] || '' }); if (q.answerSlot) f.push({ id: q.answerSlot, label: q.answerLabel || 'Верен отговор', v: extra[q.answerSlot] || '' }); if (q.listSlot && !q.again) f.push({ id: q.listSlot, label: 'Хора от компанията, по един на ред', big: true, v: extra[q.listSlot] || '' });
      if (im.length || f.length) items.push({ title: q.slotTitle || q.q || q.answer, im, f, ready: !!resolve(q) }); }
    if (items.length) out.push({ title: r.title, bonus: !!r.bonus, items }); } return out; }

// --- проверка на questions.js: грешките излизат на телевизора ---
const QTYPES = ['choice', 'text', 'number', 'order', 'vote', 'link', 'buzzer', 'slot', 'jack', 'roul', 'count', 'explain', 'gallery', 'wordle'];
function checkQuestions() { const bad = [];
  for (const r of ROUNDS) for (const q of r.questions) { const say = t => bad.push(`${r.title} / ${q.q || q.slotTitle || q.type}: ${t}`);
    if (!QTYPES.includes(q.type)) say(`непознат type „${q.type}“`);
    if (q.type === 'choice' && !(q.options || []).includes(q.answer)) say('answer не съвпада с options');
    if (q.type === 'order' && !(q.items?.length > 1)) say('липсват items');
    if (q.type === 'number' && !q.answerSlot && !Number.isFinite(q.answer)) say('answer трябва да е число');
    if (['text', 'link'].includes(q.type) && !q.answerSlot && !q.answer) say('липсва answer');
    if (q.type === 'link' && ![3, 4].includes(q.clues?.length)) say('трябват 3 или 4 clues');
    if (q.type === 'gallery' && q.cells?.length !== 9) say('трябват точно 9 cells');
    if (q.type === 'wordle' && !(q.words?.length && q.words.every(w => Wordle.OK.test(w)))) say('words трябва да са думи от точно 5 малки букви на кирилица');
    if (q.type === 'wordle') for (const w of q.words || []) if (!DUMI.has(w)) say(`„${w}“ я няма в речника, добави я в js/dumi.js`);
    if (q.type === 'explain' && !q.names?.length) say('липсват names');
    if (q.zoom && (q.type !== 'buzzer' || !q.zoom.id || !(q.zoom.w?.length > 0) || !(q.zoom.sec > 0))) say('zoom иска type buzzer, id, w и sec');
    if (q.story && q.type !== 'choice') say('story работи само с type choice'); }
  return bad; }
