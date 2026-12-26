// `npm run test:slow`: the unit tests with every part of the app that loads when first needed coming late
// (OI_SLOW, see vitest.config.ts). A script, so it runs alike in every shell.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url)).replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const run = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', ...process.argv.slice(2)], { cwd: root, stdio: 'inherit', env: { ...process.env, OI_SLOW: '1' } });
process.exit(run.status ?? 1);
