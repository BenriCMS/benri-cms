import { existsSync } from 'node:fs';

// Source archives, production installs, and CI do not need local Git hooks.
if (
  process.env.HUSKY !== '0' &&
  !process.env.CI &&
  process.env.NODE_ENV !== 'production' &&
  existsSync('.git')
) {
  const { default: husky } = await import('husky');
  const error = husky();
  if (error) throw new Error(error);
}
