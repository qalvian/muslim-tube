import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { context } from 'esbuild';

const mode = process.argv[2] ?? 'mobile'; // 'mobile' | 'admin' | 'all' | 'api'
const ROOT = path.resolve(import.meta.dirname, '..');
const cacheDir = path.join(ROOT, 'node_modules', '.cache');
fs.mkdirSync(cacheDir, { recursive: true });
const apiOut = path.join(cacheDir, 'api-dev-server.mjs');

const children = [];
let apiProc = null;

function startApiProcess() {
  if (apiProc) {
    try {
      apiProc.kill();
    } catch {
      // ignore
    }
    apiProc = null;
  }
  const proc = spawn('node', [apiOut], { cwd: ROOT, stdio: 'inherit' });
  proc.on('exit', (code) => {
    if (apiProc === proc && code && code !== 0) {
      console.error(`[api] exited with code ${code}`);
    }
  });
  apiProc = proc;
}

const ctx = await context({
  entryPoints: [path.join(ROOT, 'api', 'dev-server.ts')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  packages: 'external',
  sourcemap: 'inline',
  outfile: apiOut,
  plugins: [
    {
      name: 'restart-api-on-rebuild',
      setup(build) {
        build.onEnd((result) => {
          if (result.errors.length === 0) {
            if (apiProc) {
              console.log('[api-dev] Reloading API server after file change...');
            }
            startApiProcess();
          }
        });
      },
    },
  ],
});

await ctx.watch();

function launch(name, command, args, cwd) {
  const proc = spawn(
    process.platform === 'win32' ? 'cmd.exe' : command,
    process.platform === 'win32' ? ['/c', `${command} ${args.join(' ')}`] : args,
    { cwd, stdio: 'inherit' },
  );
  proc.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });
  children.push(proc);
}

if (mode === 'mobile' || mode === 'all') {
  launch('mobile', 'npm', ['run', 'dev', '--workspace=@muslimtube/mobile'], ROOT);
}
if (mode === 'admin' || mode === 'all') {
  launch('admin', 'npm', ['run', 'dev', '--workspace=@muslimtube/admin'], ROOT);
}

async function shutdown() {
  await ctx.dispose().catch(() => {});
  if (apiProc) {
    try {
      apiProc.kill();
    } catch {
      // ignore
    }
  }
  for (const child of children) {
    try {
      child.kill();
    } catch {
      // ignore
    }
  }
  process.exit(0);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
