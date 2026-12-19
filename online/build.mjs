import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const out = '.season-online';
const index = readFileSync('index.html', 'utf8');
function swap(source, before, after) {
  if (source.split(before).length !== 2) throw new Error('Ancla de Season Zero inesperada: ' + before.slice(0, 90));
  return source.replace(before, after);
}
const match = index.match(/<script type="importmap">([^<]+)<\/script>/);
if (!match) throw new Error('Falta el paquete original de Season Zero');
const source = JSON.parse(match[1]).imports;
const imports = {};
for (const [key, content] of Object.entries(source)) {
  let value = Buffer.from(content.split(',')[1], 'base64').toString('utf8');
  if (key === 'orbit:shared/rules.js') {
    value = value.replace(/export function sanitizeRoomCode\(raw\) \{[\s\S]*?\n\}/, () =>
      "export function sanitizeRoomCode(raw) {\n  return typeof raw === 'string' && /^[0-9]{4}$/.test(raw.trim()) ? raw.trim() : null;\n}");
  }
  if (key === 'orbit:public/js/couch.js') value = swap(value, 'const quiet = 2;', 'const quiet = 4;');
  if (key.startsWith('orbit:server/') || key.startsWith('orbit:shared/')) {
    const file = key.slice('orbit:'.length);
    const emitted = join(out, file);
    mkdirSync(dirname(emitted), { recursive: true });
    writeFileSync(emitted, value.replace(/(['"])orbit:((?:server|shared)\/[^'"]+\.js)\1/g, (_, quote, target) => {
      const path = relative(dirname(file), target).replaceAll('\\', '/');
      return quote + (path.startsWith('.') ? path : './' + path) + quote;
    }));
  }
  if (key.startsWith('orbit:client/') || key.startsWith('orbit:server/')) continue;
  if (key !== 'orbit:public/js/main.js') { imports[key] = content; continue; }
  let main = swap(value, "else openModes('training'); });", "else openModes('online'); });");
  main = swap(main, "$('training-menu').addEventListener('click', () => openModes('training'));", "$('training-menu').addEventListener('click', () => { location.href = 'https://orbit-hill-pwa.vercel.app/'; });");
  main = swap(main, "settings: { arena: $('setup-arena').value, battlefield: $('setup-map').value },", "arena: $('setup-arena').value, battlefield: $('setup-map').value,");
  main = swap(main, 'el.lobbyCode.textContent = msg.code;', "el.lobbyCode.textContent = msg.code;\n  show($('invite-qr'), false);\n  $('qr-btn').setAttribute('aria-expanded', 'false');\n  $('qr-btn').textContent = 'Mostrar QR';\n  show($('share-url'), false);\n  $('share-note').textContent = '';");
  main = swap(main, "Escribe el código de cuatro caracteres.", "Escribe los cuatro números de la sala.");
  main = swap(main, "for (const character of 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789')", "for (const character of '1234567890')");
  main = swap(main, "$('direct-join').addEventListener('click', () => openJoin('mode'));", "$('direct-join').addEventListener('click', () => openJoin('mode'));\n$('home-join').addEventListener('click', () => openJoin('home'));\nshow($('home-join'), !couch.tv);");
  main = swap(main, "$('share-btn').addEventListener", "$('qr-btn').addEventListener('click', () => {\n  const code = state.code;\n  if (!code) return;\n  const panel = $('invite-qr');\n  const expanded = panel.classList.contains('hidden');\n  if (expanded) {\n    const url = joinUrl(location.origin, code, { invite: true });\n    drawQr($('invite-qr-canvas'), url);\n    $('invite-qr-link').href = url;\n  }\n  show(panel, expanded);\n  $('qr-btn').setAttribute('aria-expanded', String(expanded));\n  $('qr-btn').textContent = expanded ? 'Ocultar QR' : 'Mostrar QR';\n});\n$('share-btn').addEventListener");
  imports[key] = 'data:text/javascript;base64,' + Buffer.from(main).toString('base64');
}
let page = swap(index, match[0], '<script type="importmap">' + JSON.stringify({imports}) + '</script>');
page = swap(page, 'Season Zero · Sin conexión', 'Season Zero · En línea');
page = swap(page, '#training-menu, #show-join, #direct-join, #tv-btn, #share-row, #lobby-room-code, #room-code-mini { display: none !important; }', '');
page = swap(page, 'aria-hidden="true"></i><b>Jugar</b>', 'aria-hidden="true"></i><b>Jugar con amigos</b>');
page = swap(page, 'aria-hidden="true"></i><b>Entrenamiento</b>', 'aria-hidden="true"></i><b>Jugar solo</b>');
page = swap(page, 'import { LocalSocket } from "orbit:client/local-socket.js"; globalThis.WebSocket = LocalSocket; await import("orbit:public/js/main.js"); await import("./peer.js");', 'await import("orbit:public/js/main.js");');
page = swap(page, '<script>if("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(console.warn);</script>', '');
page = swap(page, 'placeholder="ABCD" autocomplete="off" autocapitalize="characters"', 'placeholder="0000" autocomplete="off" inputmode="numeric" pattern="[0-9]{4}" aria-label="Código de cuatro números"');
page = swap(page, 'id="offline-tv" class="season-action"', 'id="home-join" class="season-action"><b>Entrar con código</b></button>\n            <button type="button" id="offline-tv" class="season-action"');
page = swap(page, '<small id="share-note" class="dim" aria-live="polite"></small>', '<button type="button" id="qr-btn" class="ghost" aria-expanded="false" aria-controls="invite-qr">Mostrar QR</button><small id="share-note" class="dim" aria-live="polite"></small>\n            <div id="invite-qr" class="hidden" style="width:100%;align-items:center;gap:12px;flex-wrap:wrap"><canvas id="invite-qr-canvas" style="width:168px;max-width:100%;height:auto;image-rendering:pixelated" aria-label="QR de invitación"></canvas><a id="invite-qr-link" href="#">Abrir invitación</a></div>');
mkdirSync(join(out, 'public'), { recursive: true });
writeFileSync(join(out, 'public', 'index.html'), page);
for (const file of ['server.js', 'profiler.js', 'static.js', 'validate.js']) copyFileSync(join('online', file), join(out, 'server', file));
