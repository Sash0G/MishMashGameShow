// Връзка телевизор <-> телефони през WebRTC (PeerJS). Публичният PeerJS сървър само ги запознава.
const peerId = room => 'mishmash-quiz-' + room.toLowerCase();

// Телевизор: приема телефони. onMsg(conn, m), onGone(conn), onState('ok' | 'busy' | 'off')
function hostNet(room, onMsg, onGone, onState) {
  let peer; const live = new Map();
  const drop = c => { if (live.delete(c)) { onGone(c.api); c.close(); } };
  const start = () => { const me = peer = new Peer(peerId(room));
    me.on('open', () => onState('ok'));
    me.on('error', e => { if (e.type === 'unavailable-id') { onState('busy'); me.destroy(); } else if (me.disconnected || me.destroyed) onState('off'); });
    me.on('disconnected', () => { if (!me.destroyed) onState('off'); });
    me.on('connection', c => { c.api = { send: o => { if (c.open) c.send(o instanceof Object && o.buf ? o : JSON.stringify(o)); } };
      c.on('open', () => live.set(c, Date.now()));
      c.on('data', d => { live.set(c, Date.now()); try { const m = typeof d === 'string' ? JSON.parse(d) : d; if (m && typeof m === 'object') m.t === 'ping' ? c.api.send({ pong: 1 }) : onMsg(c.api, m); } catch (e) { console.error(e); } });
      c.on('close', () => drop(c)); c.on('error', () => drop(c)); }); };
  start();
  setInterval(() => { if (peer.destroyed) start(); else if (peer.disconnected) peer.reconnect(); for (const [c, t] of live) if (Date.now() - t > 15000) drop(c); }, 3000);
  addEventListener('pagehide', () => peer.destroy());
}

// Телефон: държи връзката жива и сам се връща. onState('ok' | 'off' | 'none' | 'slow'); slow = телевизорът не отговаря, най-често заради мрежата
function phoneNet(room, onOpen, onMsg, onState) {
  let peer, conn, seen = 0, tried = 0, n = 0, err = false; const wait = new Map();
  const start = () => { tried = Date.now(); err = false; peer?.destroy(); conn = null; const me = peer = new Peer();
    me.on('open', () => { if (me !== peer || conn) return; const c = conn = me.connect(peerId(room), { reliable: true });
      c.on('open', () => { if (c !== conn) return; seen = Date.now(); onState('ok'); onOpen(); });
      c.on('data', d => { if (c !== conn) return; seen = Date.now(); const m = typeof d === 'string' ? JSON.parse(d) : d; if (m.pong) return; if (m.re) { wait.get(m.re)?.(m); wait.delete(m.re); } else onMsg(m); });
      c.on('close', () => { if (c === conn) lost(); }); });
    me.on('error', e => { if (me === peer && !conn?.open) { err = true; onState(e.type === 'peer-unavailable' ? 'none' : 'off'); tried = Math.min(tried, Date.now() - 9000); } }); };
  const lost = () => { conn = null; seen = 0; onState('off'); };
  const check = () => { const now = Date.now(); if (conn?.open && now - seen < 10000) return conn.send('{"t":"ping"}'); if (seen) lost(); if (now - tried > 12000) { if (!err) onState('slow'); start(); } };
  start(); setInterval(check, 3000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (!conn?.open || Date.now() - seen > 5000) { if (Date.now() - tried > 3000) start(); } });
  addEventListener('pagehide', () => peer.destroy()); addEventListener('pageshow', e => { if (e.persisted) start(); });
  const send = o => { if (!conn?.open) { onState('off'); return false; } conn.send(o.buf ? o : JSON.stringify(o)); return true; };
  return { send, ask: o => new Promise((ok, no) => { const id = ++n; if (!send({ ...o, n: id })) return no(Error('off')); wait.set(id, ok); setTimeout(() => { if (wait.delete(id)) no(Error('timeout')); }, 20000); }) };
}
