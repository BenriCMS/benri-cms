import { describe, expect, it } from 'vitest';
import { passwordStrength } from './passwordStrength';

describe('passwordStrength', () => {
  it('rejects short and common passwords', () => {
    expect(passwordStrength('Short1!').acceptable).toBe(false);
    expect(passwordStrength('password123!').acceptable).toBe(false);
  });

  it('accepts long passphrases and diverse passwords', () => {
    expect(passwordStrength('a sufficiently long passphrase').acceptable).toBe(
      true
    );
    expect(passwordStrength('Secure-Value-123').acceptable).toBe(true);
  });
});
