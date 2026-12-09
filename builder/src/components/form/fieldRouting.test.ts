import { describe, expect, it } from 'vitest';
import { shouldUseSpacingControl } from './fieldRouting';

describe('DynamicForm field routing', () => {
  it('uses explicitly configured spacing controls', () => {
    expect(shouldUseSpacingControl('padding_top', 'string', 'spacing')).toBe(true);
  });

  it('does not route numeric padding ranges to SpacingControl', () => {
    expect(shouldUseSpacingControl('padding', 'number', 'range')).toBe(false);
    expect(shouldUseSpacingControl('padding', 'number', 'number')).toBe(false);
  });

  it('keeps legacy string spacing-name inference', () => {
    expect(shouldUseSpacingControl('section_gap', 'string', 'string')).toBe(true);
    expect(shouldUseSpacingControl('margin_left', 'string', 'string')).toBe(true);
  });
});
