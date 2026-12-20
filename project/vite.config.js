import {fileURLToPath, URL} from 'node:url'
import { availableParallelism } from 'node:os';
import { spawn } from 'node:child_process';
import { createConnection } from 'node:net';
import { resolve, sep } from 'node:path';
import {defineConfig, loadEnv} from "vite";
import vue from "@vitejs/plugin-vue";
// import terser from '@rollup/plugin-terser'; // "@rollup/plugin-terser": "0.4.4"

// Optional for a checkout with a local backend. Standalone frontend checkouts only use the proxy.
function localWorldSocket(env, port) {
  let stop;
  return {
    name: 'ablakin-local-world-socket',
    apply: 'serve',
    configureServer(server) {
      if (!env.WORLD_SOCKET_BACKEND || !server.httpServer || server.config.mode === 'test') return;
      const backend = resolve(env.WORLD_SOCKET_BACKEND);
      const childEnv = { ...process.env, WORLD_SOCKET_PORT: String(port) };
      for (const key of ['WORLD_SOCKET_PHP', 'WORLD_SOCKET_PHP_INI', 'WORLD_SOCKET_YII', 'WORLD_SOCKET_PRESENCE_DIR']) {
        if (env[key]) childEnv[key] = resolve(env[key]);
      }
      for (const key of ['WORLD_SOCKET_ORIGINS', 'WORLD_SOCKET_METRICS']) {
        if (env[key]) childEnv[key] = env[key];
      }
      let child, timer, probe, stopped = false;
      function later(delay) {
        clearTimeout(timer);
        if (!stopped) timer = setTimeout(ensureGateway, delay);
      }
      function ensureGateway() {
        if (stopped || child || probe) return;
        // A separately managed gateway may already own the port. Take over only if it goes away.
        const socket = probe = createConnection({ host: '127.0.0.1', port });
        socket.once('connect', () => { probe = undefined; socket.destroy(); later(5000); });
        socket.setTimeout(1500, () => socket.destroy(new Error('Gateway probe timed out')));
        socket.once('error', error => {
          probe = undefined; socket.destroy();
          if (stopped) return;
          if (error.code !== 'ECONNREFUSED') { later(5000); return; }
          child = spawn(process.execPath, ['realtime/world-socket.mjs'], {
            cwd: backend, env: childEnv, windowsHide: true, stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
          });
          child.on('error', err => {
            server.config.logger.error('[world-socket] ' + err.message);
            // Node emits no exit event if the executable or the working directory is missing.
            if (child && !child.pid) { child = undefined; later(5000); }
          });
          child.once('exit', (code, signal) => {
            child = undefined;
            if (!stopped) server.config.logger.info('[world-socket] Gateway exited (' + (signal || code) + '), restarting');
            later(2000);
          });
        });
      }
      const watchPaths = ['realtime/world-socket.mjs', 'yii2/console/controllers/RealtimeController.php',
        'yii2/common/modules/world', 'yii2/common/services/user'].map(path => resolve(backend, path));
      function reloadGateway(file) {
        const path = resolve(file);
        if (/\.(mjs|php)$/.test(path) && watchPaths.some(p => path === p || path.startsWith(p + sep)) && child?.connected) {
          server.config.logger.info('[world-socket] Reloading changed gateway source');
          child.disconnect();
        }
      }
      server.watcher.add(watchPaths);
      server.watcher.on('change', reloadGateway);
      stop = () => {
        if (stopped) return;
        server.config.logger.info('[world-socket] Stopping with Vite');
        stopped = true; clearTimeout(timer); probe?.destroy();
        server.watcher.off('change', reloadGateway);
        if (child?.connected) child.disconnect();
      };
      server.httpServer.once('close', stop);
      server.httpServer.once('listening', ensureGateway);
    },
    buildEnd() { stop?.(); },
  };
}

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiProxyTarget = env.API_PROXY_TARGET || env.VITE_API_URL || 'http://localhost:3180/';
  const socketPort = Number(env.WORLD_SOCKET_PORT || 5275);

  return {
  define: {
    'import.meta.env.NODE_DEMOS': JSON.stringify(mode === 'development' || mode === 'test' || env.DEPLOY_TARGET === 'test'),
  },
  test: {
    // Keep per-file isolation: API mocks and Vue singletons must not leak.
    pool: 'threads',
    maxWorkers: Math.min(4, availableParallelism()),
    isolate: true,
    fsModuleCache: true,
    tags: [{ name: 'slow', description: 'Rendering and broad interaction checks; required in test:full.' }],
    projects: [
      { extends: true, test: { name: 'unit', include: ['tests/**/*.test.ts'], exclude: ['tests/**/*.slow.test.ts', 'tests/**/*.view.test.ts'], setupFiles: ['./tests/unit-isolation.ts'], sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: 'views', include: ['tests/**/*.view.test.ts'] } },
      { extends: true, test: { name: 'slow', include: ['tests/**/*.slow.test.ts'], sequence: { groupOrder: 1 } } },
    ],
  },
  plugins: [
    vue(),
    localWorldSocket(env, socketPort),
  ],
  build: {
    minify: 'terser',
    terserOptions: {
      compress: {
        drop_console: true,
        drop_debugger: true,
      },
    },
    rollupOptions: {
      // https://rollupjs.org/configuration-options/
      // plugins: [terser()],
      output: {
        manualChunks: {
          core: [
            'vue',
            'vue-router',
            'vuex',
            'pinia',
            'moment',
          ],
          network: [
            'axios',
            'vue-axios',
          ],
          utils: [],
          ui: [
            'naive-ui',
          ],
          icons: [
            '@fortawesome/fontawesome-svg-core',
            '@fortawesome/free-solid-svg-icons',
            '@fortawesome/vue-fontawesome',
          ],
        },
      },
    },
  },
  server: {
    watch: {
      usePolling: true
    },
    host: true,
    strictPort: true,
    port: 5273,
    proxy: {
      '/world-socket': {
        target: `ws://127.0.0.1:${socketPort}`,
        ws: true,
      },
      '/world-events': {
        target: 'http://127.0.0.1:5274',
      },
      '/api/': {
        target: apiProxyTarget,
        changeOrigin: true,
        rewrite: path => path.replace(/^\/api\//, '/'),
      },
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  css: {
    preprocessorOptions: {
      scss: {
        // additionalData: `@import "./src/assets/scss/main.scss";`
      }
    }
  }
  };
})
