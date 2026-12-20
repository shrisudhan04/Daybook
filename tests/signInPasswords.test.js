// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

// A stand-in for the Supabase client: records what the sign-in calls ask for.
const calls = [];
const answers = {};
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: async (a) => (calls.push(['password', a]), answers.password || { data: { session: { user: { id: 'u1' } } }, error: null }),
      signInWithOtp: async (a) => (calls.push(['otp', a]), { error: null }),
      verifyOtp: async (a) => (calls.push(['verify', a]), answers.verify || { data: { session: { user: { id: 'u1' } } }, error: null }),
      updateUser: async (a) => (calls.push(['update', a]), { error: null }),
    },
  }),
}));
vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:9');
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-key');

const { sendCode, signInWithPassword, verifyCodeAndSetPassword } = await import('../src/sync/supabase');
const { friendlyAuthError, isRateLimit } = await import('../src/sync/authErrors');
const { passwordProblem, passwordScore } = await import('../src/components/sync/PasswordStrength');

beforeEach(() => {
  calls.length = 0;
  delete answers.password;
  delete answers.verify;
});

describe('sign-in with a password', () => {
  it('signs in with the trimmed email and the password as typed', async () => {
    await signInWithPassword('  me@example.com ', ' pass word ');
    expect(calls).toEqual([['password', { email: 'me@example.com', password: ' pass word ' }]]);
  });

  it('says plainly when the password is wrong, and how a code-only account gets one', async () => {
    answers.password = { data: {}, error: { message: 'Invalid login credentials' } };
    const err = await signInWithPassword('me@example.com', 'nope').catch((e) => e);
    expect(friendlyAuthError(err)).toMatch(/don't match.*Forgot password/);
  });
});

describe('a new account and a forgotten password go through a code', () => {
  it('a new account may be made; a forgotten password only for one that exists', async () => {
    await sendCode('new@example.com', true);
    await sendCode('old@example.com', false);
    expect(calls).toEqual([
      ['otp', { email: 'new@example.com', options: { shouldCreateUser: true } }],
      ['otp', { email: 'old@example.com', options: { shouldCreateUser: false } }],
    ]);
  });

  it('the right code signs in, then the chosen password is saved', async () => {
    await verifyCodeAndSetPassword('me@example.com', ' 123456 ', 'Tulip-Rain-48');
    expect(calls).toEqual([
      ['verify', { email: 'me@example.com', token: '123456', type: 'email' }],
      ['update', { password: 'Tulip-Rain-48' }],
    ]);
  });

  it('a plain code sign-in saves no password', async () => {
    await verifyCodeAndSetPassword('me@example.com', '123456', '');
    expect(calls.map((c) => c[0])).toEqual(['verify']);
  });

  it('a wrong code saves nothing', async () => {
    answers.verify = { data: {}, error: { message: 'Token has expired or is invalid' } };
    const err = await verifyCodeAndSetPassword('me@example.com', '000000', 'Tulip-Rain-48').catch((e) => e);
    expect(calls.map((c) => c[0])).toEqual(['verify']);
    expect(friendlyAuthError(err)).toMatch(/wrong or has expired/);
  });
});

describe('new passwords', () => {
  it('must be long enough, hard enough to guess and typed the same twice', () => {
    expect(passwordProblem('short', 'short', 'me@example.com')).toMatch(/at least 8/);
    expect(passwordProblem('password123', 'password123', 'me@example.com')).toMatch(/too easy/);
    expect(passwordProblem('myname2026!', 'myname2026!', 'myname@example.com')).toMatch(/too easy/);
    expect(passwordProblem('Tulip-Rain-48', 'Tulip-Rain-4', 'me@example.com')).toMatch(/aren't the same/);
    expect(passwordProblem('Tulip-Rain-48', 'Tulip-Rain-48', 'me@example.com')).toBe('');
    expect(passwordScore('Tulip-Rain-48')).toBeGreaterThanOrEqual(3);
  });

  it('too many tries asks to wait', () => {
    expect(isRateLimit({ message: 'For security purposes, you can only request this after 40 seconds.' })).toBe(true);
    expect(friendlyAuthError('too many requests')).toMatch(/Wait a minute/);
  });
});

describe('waiting before a new code', () => {
  it('a code sent moments ago: says so, waits as long as the server asks, and offers to type that code', async () => {
    const { codeAlreadySent, waitSeconds } = await import('../src/sync/authErrors');
    const perEmail = { message: 'For security purposes, you can only request this after 42 seconds.' };
    expect(friendlyAuthError(perEmail)).toMatch(/less than a minute ago/);
    expect(waitSeconds(perEmail)).toBe(42);
    expect(codeAlreadySent(perEmail)).toBe(true);
  });

  it('the hourly limit for all sign-in emails points to the password', async () => {
    const { codeAlreadySent, waitSeconds } = await import('../src/sync/authErrors');
    const hourly = { message: 'email rate limit exceeded' };
    expect(friendlyAuthError(hourly)).toMatch(/this hour.*password/);
    expect(waitSeconds(hourly)).toBe(60);
    expect(codeAlreadySent(hourly)).toBe(false);
  });
});
