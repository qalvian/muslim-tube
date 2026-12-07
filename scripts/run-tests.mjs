import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import esbuild from 'esbuild';

const mode = process.argv[2] || 'unit';
const rootDir = process.cwd();
const outDir = path.join(rootDir, '.cache', 'test-dist');

fs.mkdirSync(outDir, { recursive: true });

const sharedPlugin = {
  name: 'alias-shared',
  setup(build) {
    build.onResolve({ filter: /^@muslimtube\/shared$/ }, () => ({
      path: path.join(rootDir, 'packages', 'shared', 'src', 'index.ts'),
    }));
  },
};

const targets =
  mode === 'security'
    ? [
        { entry: path.join(rootDir, 'packages', 'shared', 'src', 'index.ts'), out: 'shared.mjs' },
        { entry: path.join(rootDir, 'api', '[...route].ts'), out: 'api-handler.mjs' },
        { entry: path.join(rootDir, 'api', 'share.ts'), out: 'share-handler.mjs' },
        { entry: path.join(rootDir, 'api', 'lib', 'totp.ts'), out: 'totp.mjs' },
        { entry: path.join(rootDir, 'api', 'lib', 'routePolicy.ts'), out: 'routePolicy.mjs' },
        { entry: path.join(rootDir, 'api', 'lib', 'env.ts'), out: 'env.mjs' },
        { entry: path.join(rootDir, 'api', 'lib', 'firebase.ts'), out: 'firebase.mjs' },
        { entry: path.join(rootDir, 'api', 'lib', 'rateLimit.ts'), out: 'rateLimit.mjs' },
      ]
    : [
        { entry: path.join(rootDir, 'packages', 'shared', 'src', 'index.ts'), out: 'shared.mjs' },
        { entry: path.join(rootDir, 'api', 'lib', 'totp.ts'), out: 'totp.mjs' },
        { entry: path.join(rootDir, 'api', 'lib', 'routePolicy.ts'), out: 'routePolicy.mjs' },
        { entry: path.join(rootDir, 'api', 'lib', 'env.ts'), out: 'env.mjs' },
        { entry: path.join(rootDir, 'api', 'lib', 'http.ts'), out: 'http.mjs' },
        { entry: path.join(rootDir, 'api', 'lib', 'roles.ts'), out: 'roles.mjs' },
      ];

for (const item of targets) {
  await esbuild.build({
    entryPoints: [item.entry],
    outfile: path.join(outDir, item.out),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    plugins: [sharedPlugin],
    external: ['firebase-admin', 'firebase-admin/*', 'zod', '@vercel/node'],
  });
}

const testFiles =
  mode === 'security'
    ? ['tests/security-matrix.test.mjs']
    : ['tests/rules-and-schemas.test.mjs'];

const res = spawnSync(process.execPath, ['--test', '--test-force-exit', ...testFiles], {
  cwd: rootDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'test',
  },
});

process.exit(res.status ?? 1);
