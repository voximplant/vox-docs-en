import path from 'node:path';
import { spawnSync } from 'node:child_process';

const cli = path.resolve('node_modules/fern-api/cli.cjs');
const args = ['check', '--warnings', ...(process.env.FERN_TOKEN ? [] : ['--local'])];
const result = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
