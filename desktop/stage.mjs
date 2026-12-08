import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

const appDir = 'out/desktop-app';
rmSync(appDir, { recursive: true, force: true });
mkdirSync(`${appDir}/desktop`, { recursive: true });
cpSync('desktop/main.mjs', `${appDir}/desktop/main.mjs`);
cpSync('dist', `${appDir}/dist`, { recursive: true });
cpSync('package.json', `${appDir}/package.json`);
cpSync('package-lock.json', `${appDir}/package-lock.json`);

await build({
  entryPoints: ['server/index.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  outfile: `${appDir}/out/backend.mjs`,
});
