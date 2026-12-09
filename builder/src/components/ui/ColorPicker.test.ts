import { describe, expect, it } from 'vitest';
import { normalizeHexInput } from './ColorPicker';

describe('normalizeHexInput', () => {
  it('accepts pasted or typed six-digit hex values', () => {
    expect(normalizeHexInput('a1b2c3')).toBe('#A1B2C3');
    expect(normalizeHexInput('#00ff7f')).toBe('#00FF7F');
  });

  it('does not commit incomplete values', () => {
    expect(normalizeHexInput('abc')).toBeNull();
  });
});
