/**
 * JSDoc prose -> MDX fragments.
 *
 * The JSDoc text inside voxengine.d.ts is HTML-flavoured Markdown with a few
 * platform-specific conventions:
 *   - `<br>` / `<br/>` used as hard line breaks
 *   - `<b>...</b>` for bold
 *   - backtick-fenced code blocks (some 3-fence, some 4-fence)
 *   - `[Module.Symbol]` style cross-refs (both internal and external)
 *   - `@example` tags with fenced blocks inside
 *
 * This module is pure: same input -> same output. No filesystem.
 */

import { rewriteLegacyVoximplantDocLinks } from '../../../shared/legacy-doc-links.mjs';
import { sanitizeVendorText } from '../../../shared/int-vendor-filter.mjs';

const SLUGS = new Map();

/**
 * Register the slug map produced by the parser so cross-refs can be resolved
 * to internal URLs. Call this once before rendering.
 *
 * @param {Map<string, string>} slugMap - qualified symbol name -> /slug
 */
export function setSlugMap(slugMap) {
  SLUGS.clear();
  for (const [k, v] of slugMap) SLUGS.set(k, v);
}

/**
 * Convert a JSDoc description string to MDX-safe markdown.
 *
 * We're intentionally conservative: we keep the original structure and only
 * fix the hacks we know about, so regressions are easy to spot.
 */
export function renderJsDocText(raw) {
  if (!raw) return '';

  let text = normalizeLineEndings(sanitizeVendorText(raw));

  // <a href="X" [attrs]>text</a>  ->  [text](X)
  // Be liberal: attributes may appear in any order, quotes may be ' or ".
  text = text.replace(
    /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi,
    (_m, dq, sq, inner) => {
      const href = dq || sq || '';
      const label = inner.replace(/\s+/g, ' ').trim();
      return `[${label}](${href})`;
    },
  );

  text = renderHtmlTablesAsMarkdownLists(text);

  // <br>, <br/>, </br>, <br />  ->  hard line break.
  // The typings sometimes ship the closing variant (</br>) which breaks MDX
  // because it looks like a JSX close tag without a matching open.
  text = text.replace(/\s*<\s*\/?\s*br\s*\/?\s*>\s*/gi, '\n');

  // <hr>, <hr/>, </hr>  ->  horizontal rule.
  text = text.replace(/\s*<\s*\/?\s*hr\s*\/?\s*>\s*/gi, '\n\n---\n\n');

  // <b>...</b> -> **...**
  text = text.replace(/<b>([\s\S]*?)<\/b>/gi, '**$1**');
  text = text.replace(/<\/?b>/gi, '**');

  // Remove stray <i>/<em> wrappers by passing them through as italics.
  text = text.replace(/<i>([\s\S]*?)<\/i>/gi, '*$1*');
  text = text.replace(/<em>([\s\S]*?)<\/em>/gi, '*$1*');

  // <code>x</code>  ->  `x`  (only when no backticks inside, else leave as-is)
  text = text.replace(/<code>([^`<>]*?)<\/code>/gi, '`$1`');

  // Paragraph/list wrappers: we render into Markdown, so strip the tags and
  // let the surrounding blank lines do the work.
  text = text.replace(/<\/?\s*(p|ul|ol|li|div|span)\s*>/gi, '');

  // Anything that still looks like a bare HTML/JSX tag is a hazard. Strip
  // the angle brackets so MDX treats the content as literal text. We only
  // do this for lowercase ASCII tags to avoid clobbering legit JSX like
  // <Warning> or <Tabs> that we insert on purpose.
  text = text.replace(/<\/?\s*[a-z][a-z0-9-]*\b[^>]*>/g, '');

  // The TS declarations escape @ with @@ in a couple of places.
  text = text.replace(/@@/g, '@');

  text = rewriteLegacyVoximplantDocLinks(text);

  // Cross-refs: `[Module.Symbol]` -> link into the reference. Preserve
  // existing markdown links (`[Module.Symbol](url)`) and image labels.
  text = text.replace(/(^|[^!])\[([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)\](?!\()/g, (_match, prefix, ref) => {
    const slug = SLUGS.get(ref);
    if (!slug) return `${prefix}\`${ref}\``;
    return `${prefix}[${ref}](${slug})`;
  });

  // Fence normalisation: the declarations sometimes use 4-backtick fences.
  // MDX renders both fine; we just normalise stray whitespace.
  text = text.replace(/\n{3,}/g, '\n\n');

  // MDX parses bare `{...}` as a JS expression and `<tag` as JSX. Both blow
  // up on prose the typings ship such as `{ key: "market" value: "US,CA" }`
  // or `length must be <= 256 characters`. Escape the hazard characters
  // outside fenced and inline code so they render as literal text.
  text = escapeMdxHazardsOutsideCode(text);

  return text.trim();
}

/**
 * Escape MDX-JSX hazards in non-code regions:
 *   - `{` / `}`  ->  `\{` / `\}`  (MDX treats `{...}` as a JS expression)
 *   - `<`        ->  `&lt;`       (only when not followed by a letter, `/`,
 *                                  `>`, or `!`, i.e. not a real JSX tag)
 * We preserve:
 *   - fenced code blocks (``` ... ``` or ```` ... ````)
 *   - inline code spans (`...`)
 * so valid JS/TS samples and component tags render unchanged.
 */
function escapeMdxHazardsOutsideCode(text) {
  if (!text) return text;
  const out = [];
  let i = 0;
  while (i < text.length) {
    // Fenced code block: match the longest run of backticks at col start.
    const fenceMatch = /^[ \t]*(`{3,})([^\n]*)\n([\s\S]*?)\n[ \t]*\1[ \t]*(?=\n|$)/m.exec(
      text.slice(i),
    );
    if (fenceMatch && fenceMatch.index === 0) {
      out.push(fenceMatch[0]);
      i += fenceMatch[0].length;
      continue;
    }
    // Inline code span.
    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1);
      if (end !== -1) {
        out.push(text.slice(i, end + 1));
        i = end + 1;
        continue;
      }
    }
    const ch = text[i];
    if (ch === '{') {
      out.push('\\{');
    } else if (ch === '}') {
      out.push('\\}');
    } else if (ch === '<') {
      // Prose from `voxengine.d.ts` never contains our own MDX components
      // (those are emitted by the renderer itself, not by this function), so
      // every stray `<` in JSDoc text is a hazard: either a comparison (`<=`,
      // `< 256`), a TS generic (`Array<T>`), or a plain word in angle
      // brackets (`<Conversation>`). Escape everything; only tolerate the
      // fragment close `</` and plain close `/>` sequences so our own
      // scaffolding - when fed through here - still survives.
      const next = text[i + 1];
      if (next === '/' || next === '>') {
        out.push('<');
      } else {
        out.push('&lt;');
      }
    } else {
      out.push(ch);
    }
    i++;
  }
  return out.join('');
}

function renderHtmlTablesAsMarkdownLists(text) {
  return String(text || '').replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_table, body) => {
    const rows = [...String(body).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map((row) => [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) => cell[1].trim()))
      .filter((cells) => cells.length > 0);

    if (rows.length === 0) return '';

    const items = rows.map((cells) => {
      const [value, description = '', ...rest] = cells;
      const text = [description, ...rest].filter(Boolean).join(' ');
      return `- \`${value}\`: ${text}`;
    });

    return `\n\n${items.join('\n')}\n\n`;
  });
}

/**
 * Escape a cell value for Markdown tables. Newlines become `<br/>`, pipes are
 * backslash-escaped.
 */
export function mdEscapeCell(text) {
  if (text === undefined || text === null) return '';
  return normalizeLineEndings(text)
    .replace(/\|/g, '\\|')
    .replace(/\n+/g, '<br/>')
    .trim();
}

function normalizeLineEndings(text) {
  return String(text || '').replace(/\r\n?/g, '\n');
}

/**
 * Take the JSDoc tags of a node and pull out the pieces we care about.
 *
 * @param {import('ts-morph').JSDoc[]} jsDocs
 * @returns {{ description: string, examples: string[], params: Array<{name, text}>, returns?: string, deprecated?: string, event?: boolean, tags: Array<{name, text}> }}
 */
export function extractJsDoc(jsDocs) {
  if (!jsDocs || jsDocs.length === 0) {
    return { description: '', examples: [], params: [], tags: [] };
  }
  const doc = jsDocs[0];
  const description = normalizeLineEndings(doc.getDescription()).trim();
  const tags = doc.getTags().map((t) => ({
    name: t.getTagName(),
    text: normalizeLineEndings(t.getCommentText() || '').trim(),
  }));

  const examples = tags.filter((t) => t.name === 'example').map((t) => t.text);
  const params = doc.getTags().filter((t) => t.getTagName() === 'param').map((t) => {
    // ts-morph JSDocParameterTag.getCommentText() is the description only.
    // The parameter name lives on getName(); older comment text may still
    // include "name - description" or "{Type} name description".
    const structuredName = typeof t.getName === 'function' ? String(t.getName() || '').trim() : '';
    const text = normalizeLineEndings(t.getCommentText() || '').trim();
    if (structuredName) return { name: structuredName, text };
    const match = /^(?:\{[^}]+\}\s+)?([A-Za-z_$][\w$.]*)\s*[-:]?\s*([\s\S]*)$/.exec(text);
    if (match) return { name: match[1], text: match[2].trim() };
    return { name: '', text };
  });
  const returnsTag = tags.find((t) => t.name === 'returns' || t.name === 'return');
  const deprecatedTag = tags.find((t) => t.name === 'deprecated');
  const privateTag = tags.find((t) => t.name === 'private');
  const eventTag = tags.find((t) => t.name === 'event');

  return {
    description,
    examples,
    params,
    returns: returnsTag?.text,
    deprecated: deprecatedTag ? deprecatedTag.text || true : undefined,
    private: !!privateTag,
    event: !!eventTag,
    tags,
  };
}

/**
 * Render an `@example` block as a fenced code block. Each declaration's
 * @example content often already ships with its own triple backticks; in that
 * case we just pass it through (MDX handles nested fences fine when we bump
 * our own fence to four backticks).
 */
export function renderExample(example) {
  if (!example) return '';
  const trimmed = example.trim();
  if (trimmed.startsWith('```')) {
    // Already a fenced block - wrap in 4-tick fence to avoid interference.
    return '````\n' + trimmed + '\n````';
  }
  return '```js\n' + trimmed + '\n```';
}
