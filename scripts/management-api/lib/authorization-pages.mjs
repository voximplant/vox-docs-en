import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');

const SNIPPET = '<Markdown src="/snippets/management-api-authorization.mdx" />';
const SUBTITLE = 'Authenticate Management API requests with a service account JWT.';
const CANONICAL = 'https://docs.voximplant.ai/api-reference/management-api/authorization';

const TARGETS = [
  {
    path: path.join(REPO_ROOT, 'fern/docs/pages/api-reference/management-api/authorization.mdx'),
    canonical: false,
  },
  {
    path: path.join(REPO_ROOT, 'fern/docs/pages/api-reference/management-api-v2/authorization.mdx'),
    canonical: true,
  },
  {
    path: path.join(REPO_ROOT, 'fern/pages/platform/management-api/authorization.mdx'),
    canonical: true,
  },
];

function pageContents(canonical) {
  const canonicalLine = canonical ? `canonical-url: ${CANONICAL}\n` : '';
  return `---
title: "Authorization"
subtitle: "${SUBTITLE}"
${canonicalLine}---

${SNIPPET}
`;
}

export function syncAuthorizationPages() {
  const written = [];

  for (const target of TARGETS) {
    fs.mkdirSync(path.dirname(target.path), { recursive: true });
    fs.writeFileSync(target.path, pageContents(target.canonical), 'utf-8');
    written.push(target.path);
  }

  return written;
}
