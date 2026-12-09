export interface PasswordStrength {
  score: number;
  label: string;
  acceptable: boolean;
}

export function passwordStrength(password: string): PasswordStrength {
  if (!password) return { score: 0, label: '', acceptable: false };

  const classes = [
    /[a-z]/.test(password),
    /[A-Z]/.test(password),
    /\d/.test(password),
    /[^a-zA-Z0-9]/.test(password),
  ].filter(Boolean).length;
  const common = [
    'password123!',
    'administrator',
    'letmein123456',
    'qwerty123456',
  ].includes(password.toLowerCase());
  let score = 0;
  if (password.length >= 12) score += 1;
  if (password.length >= 16) score += 1;
  if (password.length >= 20) score += 1;
  if (classes >= 3) score += 1;
  if (classes === 4) score += 1;
  if (common) score = 0;
  score = Math.min(score, 4);

  const labels = ['', 'Weak', 'Fair', 'Good', 'Strong'];
  return {
    score,
    label: labels[score],
    acceptable:
      !common && password.length >= 12 && (password.length >= 16 || classes >= 3),
  };
}
