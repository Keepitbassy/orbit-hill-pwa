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
  const value = Buffer.from(content.split(',')[1], 'base64').toString('utf8');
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
  imports[key] = 'data:text/javascript;base64,' + Buffer.from(main).toString('base64');
}
let page = swap(index, match[0], '<script type="importmap">' + JSON.stringify({imports}) + '</script>');
page = swap(page, 'Season Zero · Sin conexión', 'Season Zero · En línea');
page = swap(page, '#training-menu, #show-join, #direct-join, #tv-btn, #share-row, #lobby-room-code, #room-code-mini { display: none !important; }', '');
page = swap(page, 'aria-hidden="true"></i><b>Jugar</b>', 'aria-hidden="true"></i><b>Jugar con amigos</b>');
page = swap(page, 'aria-hidden="true"></i><b>Entrenamiento</b>', 'aria-hidden="true"></i><b>Jugar solo</b>');
page = swap(page, 'import { LocalSocket } from "orbit:client/local-socket.js"; globalThis.WebSocket = LocalSocket; await import("orbit:public/js/main.js"); await import("./peer.js");', 'await import("orbit:public/js/main.js");');
page = swap(page, '<script>if("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(console.warn);</script>', '');
mkdirSync(join(out, 'public'), { recursive: true });
writeFileSync(join(out, 'public', 'index.html'), page);
for (const file of ['server.js', 'profiler.js', 'static.js', 'validate.js']) copyFileSync(join('online', file), join(out, 'server', file));
