// How hard a new password is to guess, shown as a bar while it is typed.

const COMMON = ['password', '123456', '12345678', '123456789', 'qwerty', 'abc123', '111111', 'letmein', 'iloveyou', 'admin', 'welcome', 'monkey', 'dragon', 'onedesk', 'daybook'];

/** 0 (very weak) to 4 (strong). */
export function passwordScore(password, email = '') {
  const p = String(password || '');
  if (!p) return 0;
  const lower = p.toLowerCase();
  const name = String(email).split('@')[0].toLowerCase();
  if (COMMON.some((w) => lower.includes(w)) || (name.length >= 3 && lower.includes(name))) return p.length >= 12 ? 1 : 0;
  if (/^(.)\1+$/.test(p) || /^(0123456789|abcdefghij)/.test(lower)) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  let score = 0;
  if (p.length >= 8) score++;
  if (p.length >= 12) score++;
  if (p.length >= 16) score++;
  if (kinds >= 2) score++;
  if (kinds >= 3) score++;
  if (p.length < 8) score = Math.min(score, 1);
  return Math.min(4, score);
}

export const MIN_PASSWORD = 8;
/** What a new password must at least reach. */
export const isStrongEnough = (password, email) => passwordScore(password, email) >= 2;

/** Why a new password can't be used yet, or '' when it can. */
export function passwordProblem(password, repeat, email) {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters for your password.`;
  if (!isStrongEnough(password, email)) return 'That password is too easy to guess. Make it longer, or mix in numbers and symbols.';
  if (password !== repeat) return "The two passwords aren't the same.";
  return '';
}

const LABELS = ['Very weak', 'Weak', 'Fair', 'Good', 'Strong'];
const HINTS = ['Use at least 8 characters.', 'Make it longer, or mix in numbers and symbols.', 'Fine. Longer is even better.', 'Good password.', 'Strong password.'];

export function PasswordStrength({ password, email }) {
  if (!password) return <small>At least 8 characters. A short sentence is easy to remember.</small>;
  const score = passwordScore(password, email);
  const hint = score <= 1 && password.length >= 8 ? 'Leave out common words and your email name.' : HINTS[score];
  return (
    <span className={`pw-strength pw-strength--${score}`} role="status" aria-live="polite">
      <span className="pw-strength__bar" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <i key={i} className={i < Math.max(1, score) ? 'is-on' : ''} />
        ))}
      </span>
      <small>
        <strong>{LABELS[score]}</strong> · {hint}
      </small>
    </span>
  );
}
