import { describe, expect, it } from 'vitest';
import { contrastingTextColor } from './contrastingTextColor';

describe('contrastingTextColor', () => {
  it('keeps highlighted cream paragraphs readable', () => {
    expect(contrastingTextColor('#fef3c7')).toBe('#000000');
  });

  it('chooses light text for dark custom backgrounds', () => {
    expect(contrastingTextColor('#182235')).toBe('#ffffff');
    expect(contrastingTextColor('#000')).toBe('#ffffff');
  });

  it('handles short and uppercase hex from color settings', () => {
    expect(contrastingTextColor('#FFF')).toBe('#000000');
    expect(contrastingTextColor('#FEF3C7')).toBe('#000000');
  });

  it('leaves non-hex backgrounds to the existing inherited color', () => {
    expect(contrastingTextColor('transparent')).toBeUndefined();
  });
});
