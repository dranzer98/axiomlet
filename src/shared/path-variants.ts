/**
 * Produce path variants so TypeScript ESM import paths (often written with a
 * `.js` specifier) still match policy globs that use `.ts` / `.tsx` extensions.
 */
export function pathVariantsForMatch(filePath: string): string[] {
  const normalized = filePath.replaceAll("\\", "/");
  const variants = new Set<string>([normalized]);
  const match = /\.(tsx|ts|jsx|js)$/i.exec(normalized);
  if (match === null) {
    return [...variants];
  }

  const ext = match[1]!.toLowerCase();
  const stem = normalized.slice(0, -match[0].length);
  variants.add(stem);

  if (ext === "js") {
    variants.add(`${stem}.ts`);
    variants.add(`${stem}.tsx`);
    variants.add(`${stem}.jsx`);
  } else if (ext === "jsx") {
    variants.add(`${stem}.tsx`);
    variants.add(`${stem}.js`);
  } else if (ext === "ts") {
    variants.add(`${stem}.js`);
  } else if (ext === "tsx") {
    variants.add(`${stem}.jsx`);
    variants.add(`${stem}.js`);
  }

  return [...variants];
}
