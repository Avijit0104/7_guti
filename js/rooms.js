// Friends Night's "Open rooms": while you host, your browser tells this site's worker that the room is still
// there (every 8 seconds, and at once when the player count or the open switch changes). The worker keeps the
// list and answers /live, which the hub reads. The game itself still runs between the browsers (net.js);
// this is only a notice board. Leaving, or closing the tab, takes the room off the list.
const EVERY = 8000;

export class RoomListing {
  constructor() { this.timer = 0; this.code = ''; this.key = ''; this.getInfo = null; this.last = ''; this.onGone = () => this.stop(); }
  start(code, getInfo) {
    this.stop();
    this.code = code; this.getInfo = getInfo;
    this.key = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    this.send();
    this.timer = setInterval(() => this.send(), EVERY);
    addEventListener('pagehide', this.onGone);
  }
  // call often (every frame is fine): sends straight away only when something the hub shows has changed
  touch() {
    if (!this.code || !this.getInfo) return;
    const i = this.getInfo();
    if (i && JSON.stringify(i) !== this.last) this.send(i);
  }
  send(info) {
    if (!this.code) return;
    const i = info || this.getInfo();
    if (!i) return;
    this.last = JSON.stringify(i);
    post({ room: this.code, key: this.key, ...i });
  }
  stop() {
    if (!this.code) return;
    clearInterval(this.timer); removeEventListener('pagehide', this.onGone);
    post({ room: this.code, key: this.key, gone: true }, true);
    this.code = ''; this.getInfo = null; this.last = '';
  }
}

function post(body, leaving) {
  const text = JSON.stringify(body);
  try {
    if (leaving && navigator.sendBeacon && navigator.sendBeacon('/api/room', new Blob([text], { type: 'text/plain' }))) return;
    fetch('/api/room', { method: 'POST', body: text, keepalive: true, headers: { 'content-type': 'text/plain' } }).catch(() => {});
  } catch (_) { /* offline: the list drops the room by itself */ }
}
