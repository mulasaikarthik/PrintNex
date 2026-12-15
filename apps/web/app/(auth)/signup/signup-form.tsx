'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { PASSWORD_MIN_LENGTH } from '@printnex/shared';
import { Alert, Field, inputClass } from '@/components/ui';
import { signUpAction, type FormState } from '../actions';
import { PasswordInput, SubmitButton } from '../form-bits';

export function SignupForm() {
  const [state, action] = useActionState<FormState, FormData>(signUpAction, {});
  if (state.success) return <Alert tone="success">{state.success}</Alert>;
  return (
    <form action={action} className="space-y-4" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="Your name" error={state.fieldErrors?.fullName}>
        <input name="fullName" defaultValue={state.values?.fullName} autoComplete="name" required className={inputClass} />
      </Field>
      <Field label="Email" error={state.fieldErrors?.email}>
        <input name="email" defaultValue={state.values?.email} type="email" autoComplete="email" required className={inputClass} placeholder="you@example.com" />
      </Field>
      <Field label="Password" error={state.fieldErrors?.password} hint={`At least ${PASSWORD_MIN_LENGTH} characters, with letters and a number.`}>
        <PasswordInput name="password" autoComplete="new-password" required minLength={PASSWORD_MIN_LENGTH} />
      </Field>
      <label className="flex items-start gap-2.5 text-sm text-muted">
        <input type="checkbox" name="terms" className="mt-0.5 size-4 rounded border-line accent-brand" />
        <span>
          I agree to the{' '}
          <Link href="/terms" className="text-brand underline" target="_blank">
            terms
          </Link>{' '}
          and{' '}
          <Link href="/privacy" className="text-brand underline" target="_blank">
            privacy policy
          </Link>
          .
        </span>
      </label>
      {state.fieldErrors?.terms && <p className="text-xs text-red-600">{state.fieldErrors.terms}</p>}
      <SubmitButton pendingText="Creating account…">Create account</SubmitButton>
    </form>
  );
}
