import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');

const BODY_PATH = path.join(REPO_ROOT, 'fern/docs/pages/_partials/management-api-authorization-body.mdx');
const TARGETS = [
  path.join(REPO_ROOT, 'fern/docs/pages/api-reference/management-api/authorization.mdx'),
];

const FRONTMATTER = `---
title: "Authorization"
subtitle: "Learn how to authenticate with Service accounts and API keys to use Voximplant Management API."
---`;

export function syncAuthorizationPages() {
  const body = fs.readFileSync(BODY_PATH, 'utf-8').trim();
  const contents = `${FRONTMATTER}\n\n${body}\n`;

  for (const target of TARGETS) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, contents, 'utf-8');
  }

  return TARGETS;
}
