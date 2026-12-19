import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGameServer } from '../.season-online/server/server.js';

function peer(url) {
  const ws = new WebSocket(url);
  const frames = [];
  ws.addEventListener('message', e => frames.push(JSON.parse(e.data)));
  const send = message => ws.send(JSON.stringify(message));
  async function until(predicate, timeout = 7500) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const index = frames.findIndex(predicate);
      if (index >= 0) return frames.splice(index, 1)[0];
      await new Promise(resolve => setTimeout(resolve, 15));
    }
    throw new Error('No llegó el mensaje esperado. Últimos tipos: ' + frames.slice(-8).map(x => x.t).join(', '));
  }
  return {ws, send, until, open: new Promise((ok, fail) => {
    ws.addEventListener('open', ok, {once: true});
    ws.addEventListener('error', fail, {once: true});
  })};
}
test('Season Zero: HTML, dos pilotos, invitación y movimiento en Caos y KOTH', { timeout: 22000 }, async t => {
  const server = createGameServer();
  const {port} = await server.listen();
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + port;
  const home = await fetch(base);
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.match(html, /Season Zero · En línea/);
  assert.match(html, /Jugar con amigos/);
  assert.match(html, /inputmode="numeric"/);
  assert.match(html, /Mostrar QR/);
  assert.doesNotMatch(html, /globalThis\.WebSocket = LocalSocket/);
  assert.equal((await (await fetch(base + '/health')).json()).edition, 'season-zero-online');
  assert.equal((await fetch(base + '/online/server.js')).status, 404);
  const codes = new Set();
  for (const mode of ['chaos', 'koth']) {
    const a = peer(base.replace('http:', 'ws:'));
    const b = peer(base.replace('http:', 'ws:'));
    t.after(() => { a.ws.close(); b.ws.close(); });
    await Promise.all([a.open, b.open]);
    a.send({t:'create', mode, arena:'classic', battlefield:'orbit', name:'Roberto', snapshotReuse:true});
    const host = await a.until(f => f.t === 'welcome');
    assert.match(host.code, /^[0-9]{4}$/);
    assert.ok(!codes.has(host.code));
    codes.add(host.code);
    assert.equal(host.mode, mode);
    assert.equal(host.battlefield, 'orbit');
    assert.deepEqual(host.modes.map(x => x.mode), ['chaos','koth']);
    b.send({t:'join', code:'ABCD', name:'Invitado'});
    await b.until(f => f.t === 'error' && f.code === 'codigo_invalido');
    b.send({t:'join', code:host.code, name:'Invitado', snapshotReuse:true});
    const guest = await b.until(f => f.t === 'welcome');
    assert.equal(guest.code, host.code);
    assert.notEqual(guest.id, host.id);
    assert.equal(guest.host, host.id);
    const room = server.manager.getRoom(host.code);
    assert.equal(room.humanCount(), 2);
    b.send({t:'start'});
    await b.until(f => f.t === 'error' && f.code === 'no_eres_host');
    a.send({t:'mode', mode:'ffa'});
    await a.until(f => f.t === 'error' && f.code === 'modo_invalido');
    a.send({t:'start'});
    await Promise.all([a.until(f => f.t === 'snap' && f.ph === 'playing'), b.until(f => f.t === 'snap' && f.ph === 'playing')]);
    const p = room.match.getPlayer(guest.id);
    const initial = [p.x,p.y];
    b.send({t:'input', seq:1, thrust:true, moveX:1, moveY:0, gestureShots:1});
    await b.until(f => f.t === 'snap' && (p.x !== initial[0] || p.y !== initial[1]));
    a.ws.close();
    b.ws.close();
  }
});
