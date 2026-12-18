import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mapLegacyVoximplantDocUrl } from './legacy-doc-links.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('version-specific Web SDK sources belong to v4 and the generic fallback stays on v5', () => {
  assert.equal(
    mapLegacyVoximplantDocUrl('/docs/references/websdk/voximplant/client'),
    '/api-reference/websdk4/voximplant/client',
  );
  assert.equal(
    mapLegacyVoximplantDocUrl('/docs/references/websdk/voximplant/client#call'),
    '/api-reference/websdk4/voximplant/client#call',
  );
  assert.equal(
    mapLegacyVoximplantDocUrl('/docs/references/websdk/voximplant/call#answer'),
    '/api-reference/websdk4/voximplant/call#answer',
  );
  assert.equal(
    mapLegacyVoximplantDocUrl('/docs/references/websdk/voximplant/events#incomingCall'),
    '/api-reference/websdk4/voximplant/events#incomingcall',
  );
  assert.equal(
    mapLegacyVoximplantDocUrl('/docs/references/websdk/voximplant/callevents'),
    '/api-reference/websdk4/voximplant/callevents',
  );
  assert.equal(
    mapLegacyVoximplantDocUrl('/docs/references/websdk/enums/callevents.html'),
    '/api-reference/websdk4/voximplant/callevents',
  );
  assert.equal(
    mapLegacyVoximplantDocUrl('/docs/references/websdk/voximplant/operatoracdstatuses'),
    '/api-reference/websdk4/voximplant/operatoracdstatuses',
  );
  assert.equal(
    mapLegacyVoximplantDocUrl('/docs/references/websdk'),
    '/api-reference/websdk/overview',
  );
  assert.equal(
    mapLegacyVoximplantDocUrl('/docs/references/websdk/voximplant/version#version'),
    '/api-reference/websdk/overview',
  );
  assert.equal(
    mapLegacyVoximplantDocUrl('/docs/references/androidsdk3/android/sdk/calls/call'),
    '/api-reference/androidsdk3/overview',
  );
});

test('changed Web v4 fragments exist on the generated pages', () => {
  const page = relative => fs.readFileSync(path.join(repo, 'fern/docs/pages/api-reference/websdk4', relative), 'utf8');
  assert.match(page('voximplant/client.mdx'), /\[#call\]/);
  assert.match(page('voximplant/call.mdx'), /\[#answer\]/);
  assert.match(page('voximplant/events.mdx'), /\[#incomingcall\]/);
  assert.match(page('voximplant/operatoracdstatuses.mdx'), /^---\ntitle: /);
});
