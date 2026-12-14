'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Alert, Field, inputClass } from '@/components/ui';
import { signInAction, type FormState } from '../actions';
import { PasswordInput, SubmitButton } from '../form-bits';

export function LoginForm({ next, notice }: { next: string; notice?: string }) {
  const [state, action] = useActionState<FormState, FormData>(signInAction, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      {notice && <Alert tone="success">{notice}</Alert>}
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <input type="hidden" name="next" value={next} />
      <Field label="Email" error={state.fieldErrors?.email}>
        <input name="email" defaultValue={state.values?.email} type="email" autoComplete="email" required className={inputClass} placeholder="you@example.com" />
      </Field>
      <Field label="Password" error={state.fieldErrors?.password}>
        <PasswordInput name="password" autoComplete="current-password" required />
      </Field>
      <div className="flex justify-end">
        <Link href="/forgot-password" className="text-sm font-medium text-brand hover:underline">
          Forgot password?
        </Link>
      </div>
      <SubmitButton pendingText="Signing in…">Log in</SubmitButton>
    </form>
  );
}
