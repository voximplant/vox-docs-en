import fs from 'node:fs';
import YAML from 'yaml';

const file = 'fern/docs.yml';
const config = YAML.parseDocument(fs.readFileSync(file, 'utf8'));
if (config.errors.length) throw config.errors[0];

const posthogPath = ['analytics', 'posthog'];
if (config.hasIn(posthogPath)) {
  const previewKey = process.env.POSTHOG_API_KEY;
  if (previewKey) {
    // Fern normally blanks environment placeholders in PR previews.
    config.setIn([...posthogPath, 'api-key'], previewKey);
  } else {
    config.deleteIn(posthogPath);
    if (config.get('analytics').items.length === 0) config.delete('analytics');
  }
  fs.writeFileSync(file, String(config), 'utf8');
}
