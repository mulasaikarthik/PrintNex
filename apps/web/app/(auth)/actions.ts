'use server';

import { redirect } from 'next/navigation';
import { describeAuthError, newPasswordSchema, resetRequestSchema, signInSchema, signUpSchema } from '@printnex/shared';
import { safeNextPath, siteUrl } from '@/lib/env';
import { createSupabaseServerClient, NotConfiguredError } from '@/lib/supabase/server';

export interface FormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  success?: string;
  /** Echoed back so React's automatic form reset keeps what the person typed. */
  values?: { email?: string; fullName?: string };
}

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const key = String(i.path[0] ?? 'form');
    out[key] ??= i.message;
  }
  return out;
}

async function client() {
  try {
    return await createSupabaseServerClient();
  } catch (error) {
    if (error instanceof NotConfiguredError) return null;
    throw error;
  }
}

const NOT_CONFIGURED: FormState = { error: 'Sign-in is not available yet: this website is not connected to its database.' };

export async function signInAction(_prev: FormState, form: FormData): Promise<FormState> {
  const values = { email: String(form.get('email') ?? '') };
  const parsed = signInSchema.safeParse({ email: form.get('email'), password: form.get('password') });
  if (!parsed.success) return { values, fieldErrors: fieldErrors(parsed.error.issues) };
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { values, error: describeAuthError(error.message) };
  redirect(safeNextPath(form.get('next') as string | null));
}

export async function signUpAction(_prev: FormState, form: FormData): Promise<FormState> {
  const values = { email: String(form.get('email') ?? ''), fullName: String(form.get('fullName') ?? '') };
  const parsed = signUpSchema.safeParse({ fullName: form.get('fullName'), email: form.get('email'), password: form.get('password') });
  if (!parsed.success) return { values, fieldErrors: fieldErrors(parsed.error.issues) };
  if (form.get('terms') !== 'on') return { values, fieldErrors: { terms: 'Accept the terms to continue.' } };
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.fullName }, emailRedirectTo: `${siteUrl()}/auth/confirm?next=/account` }
  });
  if (error) return { values, error: describeAuthError(error.message) };
  // With email confirmation off, Supabase signs the user in straight away.
  if (data.session) redirect('/account');
  // With confirmation on, Supabase answers the same way for new and existing
  // emails, so we do not reveal which emails have accounts.
  return { success: `We sent a confirmation link to ${parsed.data.email}. Open it to activate your account, then sign in.` };
}

export async function requestResetAction(_prev: FormState, form: FormData): Promise<FormState> {
  const values = { email: String(form.get('email') ?? '') };
  const parsed = resetRequestSchema.safeParse({ email: form.get('email') });
  if (!parsed.success) return { values, fieldErrors: fieldErrors(parsed.error.issues) };
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${siteUrl()}/auth/confirm?next=/reset-password`
  });
  if (error && /rate limit|too many/i.test(error.message)) return { error: describeAuthError(error.message) };
  // Same answer whether or not the account exists.
  return { success: `If ${parsed.data.email} has a PrintNex account, we sent it a link to choose a new password. The link works once.` };
}

export async function updatePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse({ password: form.get('password'), confirm: form.get('confirm') });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues) };
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: 'This reset link has expired. Request a new one.' };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: describeAuthError(error.message) };
  redirect('/account?password=updated');
}
