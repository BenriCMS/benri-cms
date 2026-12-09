let cachedPromise: Promise<string> | null = null;
let cachedRevision = -1;

export function loadRevisionedPluginCss(
  themeRevision: number,
  loader: () => Promise<string>
): Promise<string> {
  if (!cachedPromise || cachedRevision !== themeRevision) {
    cachedRevision = themeRevision;
    cachedPromise = loader().catch((error) => {
      cachedPromise = null;
      throw error;
    });
  }
  return cachedPromise;
}

export function resetPluginCssCacheForTest() {
  cachedPromise = null;
  cachedRevision = -1;
}
