import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { buildCurrentManagementApi, buildErrorsMdx } from './lib/management-api-core.mjs';
import { auditMigration } from './lib/management-api-migration.mjs';

const fixture = buildCurrentManagementApi();

test('error descriptions drop the trailing quote-semicolon and escape dollar signs', () => {
  const raw = fixture.input.errors.find((error) => Number(error.code) === 495);
  assert.equal(raw.description, 'The skill number limit per application is exceeded.";');
  const mdx = buildErrorsMdx(fixture.input.errors);
  const row = mdx.split('\n').find((line) => line.includes('`495`'));
  assert.equal(
    row,
    '| `495` | `SC_SKILL_COUNT_LIMIT` | The skill number limit per application is exceeded. |',
  );
  assert.doesNotMatch(mdx, /exceeded\.";/);
  assert.doesNotMatch(mdx, /(?<!\\)\$/);
  assert.match(mdx, /greater than 10\\\$ \|/);
  assert.match(mdx, /greater than 1 \\\$ \|/);
  assert.match(mdx, /%1\\\$s/);
});

test('the installed snapshot and layout satisfy the migration gates', () => {
  assert.deepEqual(auditMigration(fixture.input, fixture.openapi, fixture.overrides), []);
});

test('broken refs, stale overrides and unlisted layout entries are rejected', () => {
  const { input, openapi, overrides } = structuredClone(fixture);
  openapi.components.schemas.Test = { $ref: '#/components/schemas/DoesNotExist' };
  overrides.schemaOverrides['param.MissingMethod.missing'] = { type: 'string' };
  openapi.tags.push({ name: 'unlisted' });
  openapi.paths['/NewSmsMethod'] = { post: { tags: ['sms'] } };
  const errors = auditMigration(input, openapi, overrides);
  assert.match(errors.join('\n'), /Unresolved local OpenAPI reference/);
  assert.match(errors.join('\n'), /Stale schemaOverrides override/);
  assert.ok(errors.includes('Missing layout tag: unlisted'));
  assert.ok(errors.includes('Missing explicit layout endpoint: POST /NewSmsMethod'));
});

test('removed public endpoint requires a redirect', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'management-route-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const baseline = path.join(dir, 'input.json');
  const old = structuredClone(fixture.input);
  old.methods.push({ name: 'RemovedTestMethod', group: 'Managing Accounts' });
  fs.writeFileSync(baseline, JSON.stringify(old));
  assert.ok(auditMigration(fixture.input, fixture.openapi, fixture.overrides, baseline)
    .includes('Removed route needs a redirect: /api-reference/management-api/reference/accounts/removed-test-method'));
});

test('malformed snapshots and suspected secrets fail without printing input values', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'management-input-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const candidate = path.join(dir, 'input.json');
  const run = () => spawnSync(process.execPath, [
    'scripts/management-api/validate-sync-input.mjs', candidate,
  ], { encoding: 'utf8' });
  fs.writeFileSync(candidate, '{broken');
  assert.match(run().stderr, /not valid JSON/);

  fs.writeFileSync(candidate, JSON.stringify({ ...fixture.input, testFixture: 'AKIAIOSFODNN7EXAMPLE' }));
  assert.equal(run().status, 0);
  fs.writeFileSync(candidate, JSON.stringify({ ...fixture.input, testFixture: 'AKIA' + '0'.repeat(16) }));
  assert.match(run().stderr, /Possible AWS access key/);

  const secret = 'ghp_' + '0'.repeat(36);
  fs.writeFileSync(candidate, JSON.stringify({ ...fixture.input, testFixture: secret }));
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Possible GitHub token/);
  assert.ok(!result.stderr.includes(secret));
});
