/** Resolve original SDK identifiers and URLs through an explicit symbol map. */
export function createResolver(symbols, options = {}) {
  const exact = new Map();
  const folded = new Map();
  const edges = [];
  const normal = value => {
    let text = String(value || '').trim().replaceAll('&amp;', '&');
    try { text = decodeURI(text); } catch { /* Retain malformed input for audit. */ }
    text = text.replace(/^https?:\/\/(?:www\.)?voximplant\.com(?=\/docs\/)/i, '');
    return text.replace(/\/(?=#|$)/, '');
  };
  function add(map, key, url) {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(url);
  }
  for (const symbol of symbols) {
    for (const alias of [symbol.id, symbol.url, ...(symbol.aliases || [])]) {
      if (!alias) continue;
      const key = normal(alias);
      add(exact, key, symbol.url);
      if (options.caseInsensitiveAliases && key.startsWith('/')) add(folded, key.toLowerCase(), symbol.url);
    }
  }
  function resolve(target, from = '', context = '') {
    const key = normal(target);
    const candidates = exact.get(key) || (options.caseInsensitiveAliases ? folded.get(key.toLowerCase()) : undefined);
    let status;
    let url;
    let reason;
    if (candidates?.size === 1) { status = 'resolved'; url = [...candidates][0]; }
    else if (candidates?.size > 1) { status = 'unresolved'; url = target; reason = 'ambiguous'; }
    else if (options.resolvedReferences && Object.hasOwn(options.resolvedReferences, target)) {
      status = 'resolved';
      const resolved = options.resolvedReferences[target];
      url = typeof resolved === 'object' && resolved !== null ? resolved.url : resolved;
      reason = typeof resolved === 'object' && resolved !== null ? resolved.reason : undefined;
    }
    else if (options.externalReferences && Object.hasOwn(options.externalReferences, target)) {
      status = 'external';
      const external = options.externalReferences[target];
      url = typeof external === 'object' && external !== null ? external.url : external;
      reason = typeof external === 'object' && external !== null ? external.reason : undefined;
    }
    else if (/^(https?:|mailto:|tel:)/i.test(key)) { status = 'external'; url = target; }
    else if (key.startsWith('/docs/') && !(options.legacyReferencePrefixes || []).some(prefix => key.toLowerCase().startsWith(prefix.toLowerCase()))) {
      status = 'external'; url = `https://voximplant.com${key}`;
    } else { status = 'unresolved'; url = target; reason = 'missing-target'; }
    edges.push({ from, target, url, status, context, ...(reason ? { reason } : {}) });
    return url;
  }
  return { resolve, edges };
}
