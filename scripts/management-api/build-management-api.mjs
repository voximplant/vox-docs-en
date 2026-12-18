#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

import {
  buildCurrentManagementApi,
  buildErrorsMdx,
  ERRORS_OUT,
  OPENAPI_OUT,
  writeYaml,
} from './lib/management-api-core.mjs';
import { syncAuthorizationPages } from './lib/authorization-pages.mjs';

function main() {
  const { input, openapi } = buildCurrentManagementApi();

  writeYaml(OPENAPI_OUT, openapi);
  fs.mkdirSync(path.dirname(ERRORS_OUT), { recursive: true });
  fs.writeFileSync(ERRORS_OUT, buildErrorsMdx(input.errors || []), 'utf-8');
  const authPages = syncAuthorizationPages();

  console.log(`Wrote ${OPENAPI_OUT}`);
  console.log(`  ${Object.keys(openapi.paths || {}).length} operations`);
  console.log(`  ${Object.keys(openapi.components?.schemas || {}).length} schemas`);
  console.log(`  ${(openapi.tags || []).length} tags`);
  console.log(`Wrote ${ERRORS_OUT}`);
  console.log(`  ${(input.errors || []).length} errors`);
  for (const page of authPages) console.log(`Wrote ${page}`);
}

main();
