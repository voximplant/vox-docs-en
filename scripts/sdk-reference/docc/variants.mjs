/** Apply DocC's RFC 6902 variant patches without changing the original JSON. */
export function applyVariant(original, language) {
  const result = structuredClone(original);
  for (const variant of original.variantOverrides || []) {
    if (!(variant.traits || []).some(trait => trait.interfaceLanguage === language)) continue;
    for (const patch of variant.patch || []) {
      const parts = patch.path.split('/').slice(1).map(part => part.replaceAll('~1', '/').replaceAll('~0', '~'));
      let parent = result;
      for (const part of parts.slice(0, -1)) {
        if (parent === null || !Object.hasOwn(parent, part)) throw new Error(`Missing DocC patch parent: ${patch.path}`);
        parent = parent[part];
      }
      const key = parts.at(-1);
      if (patch.op === 'replace' && !Object.hasOwn(parent, key)) throw new Error(`Missing DocC replace target: ${patch.path}`);
      if (patch.op === 'remove') {
        if (Array.isArray(parent)) parent.splice(Number(key), 1);
        else delete parent[key];
      } else if (patch.op === 'add') {
        if (Array.isArray(parent)) parent.splice(key === '-' ? parent.length : Number(key), 0, structuredClone(patch.value));
        else parent[key] = structuredClone(patch.value);
      } else if (patch.op === 'replace') parent[key] = structuredClone(patch.value);
      else throw new Error(`Unsupported DocC patch operation: ${patch.op}`);
    }
  }
  return result;
}
