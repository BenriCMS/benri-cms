import { siteElementsApi, type SiteElements } from '../api/client';
import type { AuthUser } from '../api/auth';

// A template can suggest shared site elements, but it never replaces authored
// settings. The server's only_if_missing compare-and-set is the final authority,
// including when an author saves settings between this read and the write.
export async function initializeTemplateSiteElements(
  defaults: Partial<SiteElements> | null | undefined,
  role: AuthUser['role'] | undefined,
  api: Pick<typeof siteElementsApi, 'get' | 'update'> = siteElementsApi
): Promise<void> {
  if (role !== 'admin' || !defaults) return;

  const hasData = (value: unknown): value is Record<string, unknown> =>
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length > 0;
  const keys = (['navigation', 'footer'] as const).filter((key) =>
    hasData(defaults[key])
  );
  if (keys.length === 0) return;

  const existing = await api.get();
  const missing: Partial<SiteElements> = {};
  for (const key of keys) {
    if (!hasData(existing[key])) missing[key] = defaults[key];
  }
  if (Object.keys(missing).length > 0) {
    await api.update(missing, { onlyIfMissing: true });
  }
}
