import { describe, expect, it } from 'vitest';
import { parseSolidColor, withColorAlpha } from './solidColor';

describe('saved solid colors', () => {
  it('reads legacy rgba, modern RGB, and transparent colors without dropping opacity', () => {
    expect(parseSolidColor('rgba(18, 52, 86, 0.25)')).toEqual({
      hex: '#123456',
      alpha: 0.25,
    });
    expect(parseSolidColor('rgb(100% 0% 50% / 50%)')).toEqual({
      hex: '#FF0080',
      alpha: 0.5,
    });
    expect(parseSolidColor('transparent')).toEqual({
      hex: '#000000',
      alpha: 0,
    });
  });
  it('reads short and full hex alpha and rejects invalid colors', () => {
    expect(parseSolidColor('#1234')).toEqual({
      hex: '#112233',
      alpha: 68 / 255,
    });
    expect(parseSolidColor('#12345680')).toEqual({
      hex: '#123456',
      alpha: 128 / 255,
    });
    for (const invalid of [
      '#12',
      '#12345',
      'rgba(0,0,0,2)',
      'rgb(256 0 0)',
      'rgba(0,0,0,no)',
      'red;display:none',
    ]) {
      expect(parseSolidColor(invalid), invalid).toBeNull();
    }
  });
  it('writes CSS hex opacity while retaining the opaque six-digit contract', () => {
    expect(withColorAlpha('#123456', 0.5)).toBe('#12345680');
    expect(withColorAlpha('#123456', 0)).toBe('#12345600');
    expect(withColorAlpha('#12345680', 1)).toBe('#123456');
    expect(withColorAlpha('#123456', 10)).toBe('#123456');
    expect(withColorAlpha('#123456', -2)).toBe('#12345600');
  });
});
