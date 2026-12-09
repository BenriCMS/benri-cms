import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadRevisionedPluginCss, resetPluginCssCacheForTest } from './pagePluginCssCache';

describe('editor plugin CSS cache', () => {
  beforeEach(resetPluginCssCacheForTest);

  it('deduplicates a revision and reloads CSS immediately after theme revision changes', async () => {
    const loader = vi.fn()
      .mockResolvedValueOnce('.slider{color:red}')
      .mockResolvedValueOnce('.slider{color:blue}');
    expect(await loadRevisionedPluginCss(1, loader)).toContain('red');
    expect(await loadRevisionedPluginCss(1, loader)).toContain('red');
    expect(loader).toHaveBeenCalledTimes(1);
    expect(await loadRevisionedPluginCss(2, loader)).toContain('blue');
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('does not retain a failed request', async () => {
    const loader = vi.fn()
      .mockRejectedValueOnce(new Error('temporary failure'))
      .mockResolvedValueOnce('.slider{display:block}');
    await expect(loadRevisionedPluginCss(1, loader)).rejects.toThrow('temporary failure');
    await expect(loadRevisionedPluginCss(1, loader)).resolves.toContain('display:block');
  });
});
