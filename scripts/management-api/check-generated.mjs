#!/usr/bin/env node

import { spawnSync } from 'node:child_process';

import './build-management-api.mjs';
import './audit-management-api.mjs';

const diff = spawnSync(
  'git',
  [
    'diff',
    '--exit-code',
    '--',
    'fern/apis/management-api/openapi.yml',
    'fern/docs/pages/api-reference/management-api/errors.mdx',
    'fern/docs/pages/api-reference/management-api/authorization.mdx',
    'fern/docs/pages/api-reference/management-api-v2/authorization.mdx',
    'fern/pages/platform/management-api/authorization.mdx',
  ],
  { stdio: 'inherit', shell: false },
);

if (diff.status !== 0) {
  console.error('Management API generated files are out of date. Run npm run api-ref:management:build.');
  process.exit(diff.status || 1);
}
