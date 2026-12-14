import { createLogger, defineConfig, loadEnv, type UserConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { readFileSync, existsSync } from 'fs'
import net from 'net'

const envDir = __dirname;

const manifestPath = path.resolve(__dirname, '.release-please-manifest.json');
let appVersion = '0.0.0';
if (existsSync(manifestPath)) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8'));
  appVersion = manifest['.'] ?? '0.0.0';
}

/**
 * Whether something already answers on `port` at `host` — what a browser
 * would reach. Connecting, not binding: macOS lets a server bind ::1 beside
 * another one on [::], so a bind test would say "free" and both would run.
 */
function portAnswers(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const done = (answered: boolean) => { socket.destroy(); resolve(answered); };
    socket.setTimeout(300, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

/**
 * The first port from `start` that nothing answers on, at 127.0.0.1 or ::1.
 *
 * The dev server listens on 127.0.0.1 only, so the OS lets it share a port
 * with another server on ::1 or [::] (another Vite, say). Browsers send
 * `localhost` to ::1 first, and the user would land on the other app with no
 * error anywhere. Checking both addresses first makes that impossible.
 */
async function firstFreeLocalPort(start: number): Promise<number> {
  for (let port = start; port < start + 50; port++) {
    if (!(await portAnswers(port, '127.0.0.1')) && !(await portAnswers(port, '::1'))) return port;
  }
  return start;
}

export default defineConfig(async ({ mode, command }): Promise<UserConfig> => {
  const env = loadEnv(mode, envDir, '');

  // Hosts allowed to reach the dev server through a reverse proxy / tunnel.
  // A leading dot allows the domain and all of its subdomains. Extra entries
  // can be added with VITE_ALLOWED_HOSTS (comma-separated).
  const allowedHosts = [
    '.robyn.es',
    '.trycloudflare.com',
    '.cfargotunnel.com',
    ...(env.VITE_ALLOWED_HOSTS ?? '')
      .split(',')
      .map((host) => host.trim())
      .filter(Boolean),
  ];

  // When served over an HTTPS tunnel the HMR client must use wss:// on port 443;
  // otherwise it tries ws://<tunnel-host>:5173 and never connects.
  const tunnelHost = env.VITE_TUNNEL_HOST?.trim();

  // Whether the owner opted in to opening NOVA to the local network.
  const lanAllowed = ['true', '1', 'yes', 'on'].includes(
    (env.NOVA_ALLOW_LAN ?? '').trim().toLowerCase(),
  );

  // Where the dev server forwards /api.
  //
  // 127.0.0.1 rather than localhost, deliberately: on Windows `localhost`
  // resolves to ::1 before 127.0.0.1, and uvicorn binds IPv4 only (127.0.0.1,
  // or 0.0.0.0 with NOVA_ALLOW_LAN). The proxy then reports ECONNREFUSED for
  // every request while the API is running perfectly well. Naming the address
  // removes the ambiguity.
  const apiTarget = env.VITE_API_PROXY_TARGET?.trim() || 'http://127.0.0.1:8000';

  // Vite logs its own stack trace for every proxied request that cannot reach
  // the API, which on a cold start is one per call the app makes on load. The
  // proxy's own handler below says the same thing once, in a sentence, so this
  // drops the duplicates. Any other proxy error still gets through.
  const logger = createLogger();
  const baseError = logger.error;
  logger.error = (msg, options) => {
    if (msg.includes('http proxy error') && msg.includes('ECONNREFUSED')) return;
    baseError(msg, options);
  };

  const wantedPort = Number(env.NOVA_UI_PORT) || 5173;
  const localPort = command === 'serve' && !lanAllowed && !process.env.VITEST
    ? await firstFreeLocalPort(wantedPort)
    : null;
  if (localPort && localPort !== wantedPort) {
    logger.warn(`  Port ${wantedPort} is taken (on 127.0.0.1 or ::1); using ${localPort}.`);
  }

  return {
    customLogger: logger,
    plugins: [react(), tailwindcss()],
    base: '/',
    envDir,
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      // This machine only by default: the API it proxies has no login, and
      // a dev server on every interface would hand it to the whole Wi-Fi.
      // NOVA_ALLOW_LAN=true (the same switch the API reads) opens both.
      host: lanAllowed ? true : '127.0.0.1',
      // On 127.0.0.1 only, a port can look free while another server holds
      // it on ::1; so pick one free on both, and never drift silently.
      ...(localPort ? { port: localPort, strictPort: true } : {}),
      allowedHosts,
      ...(tunnelHost
        ? { hmr: { host: tunnelHost, protocol: 'wss', clientPort: 443 } }
        : {}),
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          configure(proxy) {
            // Starting the UI before the API is the normal way round, so a
            // backend that is not up yet should read as one line of guidance
            // rather than a socket stack trace per request the app makes on
            // load. The notice repeats only after a request has succeeded.
            let warned = false;

            proxy.on('error', (err, _req, res) => {
              const refused = 'code' in err && err.code === 'ECONNREFUSED';

              if (!refused) {
                console.log('  [api proxy] ' + err.message);
              } else if (!warned) {
                warned = true;
                console.log('');
                console.log('  NOVA API is not reachable at ' + apiTarget);
                console.log('  Start it with `make api` in the nova-api repo.');
                console.log('');
              }

              // Answer the browser instead of hanging up on it: the UI already
              // knows how to retry a failed fetch, but a dropped socket shows
              // up as an opaque network error.
              if (res && 'writeHead' in res && !res.headersSent) {
                res.writeHead(503, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ detail: 'NOVA API unreachable' }));
              }
            });

            proxy.on('proxyRes', () => {
              warned = false;
            });
          },
        },
      },
    },
    preview: {
      host: lanAllowed ? true : '127.0.0.1',
      allowedHosts,
    },
  };
})
