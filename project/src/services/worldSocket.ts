import { notifyBalances } from './balanceSignals';
type Channel = 'world' | 'object' | 'personal' | 'chronicle' | 'inbox' | 'presence' | 'online' | 'ground' | 'figures';
type Subscription = {
  channel: Channel;
  params: () => { node?: number; after?: number };
  receive: (data: unknown) => void;
  down: (revoked: boolean) => void;
};
const subscriptions = new Map<number, Subscription>();
let publicChronicle = false, ground = false, figures = false;
export function groundSocketReady() { return !!token && ready && ground; }
let token = '', socket: WebSocket | null = null, ready = false, sequence = 0, failures = 0;
let retry: ReturnType<typeof setTimeout> | undefined, pulseTimer: ReturnType<typeof setInterval> | undefined;
let lastActivity = 0, lastPulse = 0, lastVisit = 0;
const noteActivity = () => { lastActivity = Date.now(); };
function pulse() {
  if (!token || !ready || document.visibilityState !== 'visible' || Date.now() - lastPulse < 15000) return;
  lastPulse = Date.now();
  const visit = lastActivity > lastVisit && lastPulse - lastVisit >= 60000;
  send({ op: 'pulse', active: lastPulse - lastActivity < 300000, visit });
  if (visit) lastVisit = lastPulse;
}
function visibility() { if (document.visibilityState === 'visible') { noteActivity(); pulse(); } }
function send(frame: object) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(frame));
}
function subscribe(key: number, entry: Subscription) {
  // A previous gateway can serve other channels but has no safe public
  // projection. The chronicle already has a bounded HTTP fallback.
  if (entry.channel === 'chronicle' && !publicChronicle) return;
  if (entry.channel === 'figures' && !figures) return;
  if (entry.channel === 'ground' && !groundSocketReady()) return;
  send({ op: 'sub', key, channel: entry.channel, ...entry.params() });
}
function connect() {
  retry = undefined;
  if (socket || !subscriptions.size || typeof WebSocket === 'undefined') return;
  const url = new URL('/world-socket', import.meta.env.VITE_WORLD_SOCKET_ORIGIN || window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(url);
  socket = ws;
  const deadline = setTimeout(() => { if (!ready && socket === ws) ws.close(); }, 12000);
  ws.onopen = () => {
    if (socket !== ws) return;
    if (!subscriptions.size) { ws.close(); return; }
    send(token ? { op: 'auth', token, balances: true } : { op: 'guest' });
  };
  ws.onmessage = event => {
    if (socket !== ws) return;
    try {
      const m = JSON.parse(event.data);
      if (m.ready === true && !ready) {
        clearTimeout(deadline); ready = true; failures = 0; lastPulse = 0;
        publicChronicle = m.public_chronicle === 2;
        figures = m.figures === 1;
        ground = m.ground === 1;
        for (const [key, entry] of subscriptions) subscribe(key, entry);
        pulse();
        // Reconcile the gap between the last authenticated read and this handshake.
        if (token) notifyBalances({ personal: true, objects: true });
      } else if (ready && token && m.balances_changed) {
        notifyBalances({ personal: m.balances_changed.personal === true, objects: m.balances_changed.objects === true });
      } else {
        const entry = subscriptions.get(m.key);
        if (!entry || (entry.channel === 'figures' && !figures) || (entry.channel === 'ground' && !groundSocketReady()) || (entry.channel === 'chronicle' && !publicChronicle)) return;
        if (m.revoked) { subscriptions.delete(m.key); entry.down(true); }
        else entry.receive(m.data);
      }
    } catch { ws.close(); }
  };
  ws.onclose = event => {
    clearTimeout(deadline);
    if (socket !== ws) return;
    socket = null; ready = false;
    for (const entry of subscriptions.values()) entry.down(event.code === 1008);
    if (subscriptions.size) retry = setTimeout(connect, Math.min(60000, 2000 * 2 ** Math.min(failures++, 5)));
  };
  ws.onerror = () => { if (ws.readyState === WebSocket.OPEN) ws.close(); };
}

export function setSocketSession(next: string) {
  clearTimeout(retry); retry = undefined; clearInterval(pulseTimer);
  // While the handshake is pending no credentials have been sent. onopen uses the current session.
  const old = socket;
  ready = false;
  if (old && old.readyState !== WebSocket.CONNECTING) { socket = null; old.close(); }
  for (const entry of subscriptions.values()) entry.down(true);
  subscriptions.clear(); token = next; failures = 0; lastVisit = 0;
  if (typeof window === 'undefined') return;
  for (const event of ['pointerdown', 'keydown', 'scroll']) window.removeEventListener(event, noteActivity);
  document.removeEventListener('visibilitychange', visibility);
  if (!token) return;
  noteActivity();
  for (const event of ['pointerdown', 'keydown', 'scroll']) window.addEventListener(event, noteActivity, { passive: true });
  document.addEventListener('visibilitychange', visibility);
  pulseTimer = setInterval(pulse, 30000);
}

export function subscribeSocket(channel: Channel, params: Subscription['params'], receive: Subscription['receive'], down: Subscription['down']) {
  if (!token && channel !== 'online' && channel !== 'chronicle' && channel !== 'figures') return () => {};
  const key = ++sequence, entry = { channel, params, receive, down };
  subscriptions.set(key, entry);
  if (ready) subscribe(key, entry); else if (!socket && !retry) connect();
  return () => {
    if (!subscriptions.delete(key)) return;
    if (ready && (channel !== 'figures' || figures) && (channel !== 'ground' || groundSocketReady()) && (channel !== 'chronicle' || publicChronicle)) send({ op: 'unsub', key });
  };
}
