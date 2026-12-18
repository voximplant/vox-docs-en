/**
 * Version anchor for a published Flutter changelog heading.
 * Prose, lists, and the heading marker stay in the shared renderer.
 */

const VERSION = /^(\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?)(?::)?$/;

export function dartChangelogHeading(text) {
  const heading = String(text ?? '').trim();
  const version = VERSION.exec(heading);
  if (!version) throw new Error(`Invalid Flutter release heading: ${text}`);
  return { text: heading, anchor: `release-${version[1].replaceAll('.', '-')}` };
}
