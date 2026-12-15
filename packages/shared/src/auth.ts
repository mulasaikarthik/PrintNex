import { z } from 'zod';

export const PASSWORD_MIN_LENGTH = 8;

export const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address.').max(254);

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`)
  .max(72, 'Use at most 72 characters.')
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Use letters and at least one number.');

export const signInSchema = z.object({
  email: emailSchema,
  // Do not apply strength rules at sign-in: older passwords must still work.
  password: z.string().min(1, 'Enter your password.').max(72)
});
export type SignInInput = z.infer<typeof signInSchema>;

export const signUpSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your name.').max(100),
  email: emailSchema,
  password: passwordSchema
});
export type SignUpInput = z.infer<typeof signUpSchema>;

export const resetRequestSchema = z.object({ email: emailSchema });

export const newPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: 'The passwords do not match.', path: ['confirm'] });

/** Turns Supabase Auth error messages into text a shop owner can act on. */
export function describeAuthError(message: string | undefined | null): string {
  const m = (message ?? '').toLowerCase();
  if (m.includes('invalid login credentials')) return 'Email or password is incorrect.';
  if (m.includes('email not confirmed')) return 'Confirm your email first: open the link we sent you, then sign in.';
  if (m.includes('already registered') || m.includes('already been registered')) return 'An account with this email already exists. Sign in instead.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many attempts. Wait a minute and try again.';
  if (m.includes('should be different')) return 'Choose a password different from your current one.';
  if (m.includes('weak') || m.includes('password should')) return 'Choose a stronger password.';
  if (m.includes('expired') || (m.includes('invalid') && m.includes('token'))) return 'This link has expired or was already used. Request a new one.';
  if (m.includes('fetch') || m.includes('network')) return 'Cannot reach PrintNex. Check your internet connection.';
  return 'Something went wrong. Please try again.';
}
