import { describe, expect, it } from 'vitest';
import { formatEnumLabel, resolveEnumValue } from './enumUtils';

describe('DynamicForm enum values', () => {
  it('formats numeric enum values without assuming they are strings', () => {
    expect(formatEnumLabel(3)).toBe('3');
  });

  it('preserves the schema value type after a visual selection', () => {
    expect(resolveEnumValue([1, 2, 3, 4], '3')).toBe(3);
    expect(resolveEnumValue(['1', '2', '3', '4'], '3')).toBe('3');
  });
});
