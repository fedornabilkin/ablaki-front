import { afterAll, vi } from 'vitest';
import { createRequire, registerHooks, syncBuiltinESMExports } from 'node:module';

const require = createRequire(import.meta.url);
const blocked = new Set<string>();
const restore: Array<() => void> = [];
function deny(resource: string): never {
  blocked.add(resource);
  throw new Error(`External resource in a unit test: ${resource}. Supply an in-memory fake.`);
}
function block(target: object, key: string, label: string) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  if (!descriptor || !descriptor.configurable) return;
  Object.defineProperty(target, key, {
    configurable: true, writable: true, value: function () { return deny(label); },
  });
  restore.push(() => Object.defineProperty(target, key, descriptor));
}

// These mocks apply only to modules loaded by the test. Vitest can still load source files.
vi.mock('node:fs', () => deny('filesystem'));
vi.mock('node:fs/promises', () => deny('filesystem'));
vi.mock('node:sqlite', () => deny('SQLite'));
vi.mock('node:worker_threads', () => deny('nested worker'));

// Keep the runner's file loader and worker messaging available. Application
// transports, including Redis over a local socket, must always be substituted.
const net = require('node:net');
block(net.Socket.prototype, 'connect', 'socket.connect');
block(net.Server.prototype, 'listen', 'server.listen');
for (const protocol of ['http', 'https']) {
  for (const method of ['request', 'get']) block(require('node:' + protocol), method, protocol + '.' + method);
}
block(require('node:tls'), 'connect', 'TLS');
block(require('node:http2'), 'connect', 'HTTP/2');
block(require('node:dgram'), 'createSocket', 'UDP');
const dns = require('node:dns');
for (const resolver of [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype]) {
  for (const key of Object.getOwnPropertyNames(resolver)) {
    if (/^(lookup|resolve|reverse)/.test(key)) block(resolver, key, 'DNS.' + key);
  }
}
for (const key of ['fetch', 'WebSocket', 'EventSource', 'XMLHttpRequest', 'Worker']) block(globalThis, key, key);
for (const key of ['localStorage', 'sessionStorage', 'indexedDB']) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
  if (descriptor?.configurable) {
    Object.defineProperty(globalThis, key, { configurable: true, value: undefined, writable: true });
    restore.push(() => Object.defineProperty(globalThis, key, descriptor));
  }
}
for (const key of ['spawn', 'exec', 'execFile', 'fork', 'spawnSync', 'execSync', 'execFileSync']) {
  block(require('node:child_process'), key, 'process.' + key);
}
const database = /^(?:node:sqlite|better-sqlite3|sqlite3|sql\.js|mysql2?|pg|postgres|mongodb|redis|ioredis|@redis\/client)(?:\/|$)/;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (database.test(specifier)) return deny(specifier);
    return next(specifier, context);
  },
});
syncBuiltinESMExports();
afterAll(() => {
  hooks.deregister();
  for (const reset of restore.reverse()) reset();
  syncBuiltinESMExports();
  if (blocked.size) throw new Error('Unit tests attempted external I/O: ' + [...blocked].join(', '));
});
