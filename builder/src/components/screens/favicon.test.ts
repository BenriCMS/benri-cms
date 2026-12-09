import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFavicon, encodeIco } from './favicon';

afterEach(() => vi.unstubAllGlobals());

describe('ICO generation', () => {
  it('writes separate 32-bit images with correct lengths and offsets', () => {
    const frames = [16, 32, 48].map(size => ({ size, png: new Uint8Array(size).fill(size) }));
    const ico = encodeIco(frames);
    const header = new DataView(ico.buffer);
    expect([...ico.slice(0, 6)]).toEqual([0, 0, 1, 0, 3, 0]);
    let offset = 54;
    frames.forEach(({ size, png }, index) => {
      const entry = 6 + index * 16;
      expect([...ico.slice(entry, entry + 4)]).toEqual([size, size, 0, 0]);
      expect(header.getUint16(entry + 4, true)).toBe(1);
      expect(header.getUint16(entry + 6, true)).toBe(32);
      expect(header.getUint32(entry + 8, true)).toBe(png.length);
      expect(header.getUint32(entry + 12, true)).toBe(offset);
      expect(ico.slice(offset, offset + png.length)).toEqual(png);
      offset += png.length;
    });
    expect(offset).toBe(ico.length);
  });

  it('rejects unreadable images instead of generating an empty favicon', async () => {
    vi.stubGlobal('Image', class {
      onerror: (() => void) | null = null;
      set src(_source: string) { queueMicrotask(() => this.onerror?.()); }
    });
    await expect(createFavicon('/broken.png')).rejects.toThrow('Could not load favicon image');
  });
});
