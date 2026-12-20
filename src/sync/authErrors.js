/** Supabase's sign-in errors, said plainly. */
const MESSAGES = [
  [/invalid login credentials/i, "That email and password don't match. Accounts made with a code have no password yet: sign in with a code, or use Forgot password to choose one."],
  [/email not confirmed/i, 'This email isn\'t confirmed yet. Sign in with a code instead.'],
  [/rate limit|too many|only request this after/i, 'Too many attempts. Wait a minute, then try again.'],
  [/token has expired|otp.*(expired|invalid)|invalid.*(token|otp)/i, 'That code is wrong or has expired. Check it, or ask for a new one.'],
  [/signups not allowed/i, "There's no account with this email yet. Create one instead."],
  [/should be different/i, "That's already your password. Choose a different one."],
  [/weak|pwned|leaked/i, 'That password is too easy to guess, or has leaked elsewhere. Choose another.'],
  [/password/i, "That password isn't strong enough. Use at least 8 characters with letters and numbers."],
  [/fetch|network|load failed/i, "Can't reach the server. Check your internet connection and try again."],
];

export const friendlyAuthError = (error) => {
  const text = String(error?.message || error || '');
  return MESSAGES.find(([pattern]) => pattern.test(text))?.[1] || text || 'Something went wrong. Try again.';
};

/** The server asking to slow down: the form counts down before the next try. */
export const isRateLimit = (error) => /rate limit|too many|only request this after/i.test(String(error?.message || error || ''));

const LAST_EMAIL = 'onedesk-last-email';
export const lastEmail = () => {
  try {
    return localStorage.getItem(LAST_EMAIL) || '';
  } catch {
    return '';
  }
};
export const rememberEmail = (email) => {
  try {
    if (email) localStorage.setItem(LAST_EMAIL, email.trim());
  } catch {
    // private mode
  }
};
