'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Alert, Field, inputClass } from '@/components/ui';
import { requestResetAction, type FormState } from '../actions';
import { SubmitButton } from '../form-bits';

export default function ForgotPasswordPage() {
  const [state, action] = useActionState<FormState, FormData>(requestResetAction, {});
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Reset your password</h1>
      <p className="mt-1.5 text-sm text-muted">We will email you a link to choose a new password.</p>
      <div className="mt-6">
        {state.success ? (
          <Alert tone="success">{state.success}</Alert>
        ) : (
          <form action={action} className="space-y-4" noValidate>
            {state.error && <Alert tone="error">{state.error}</Alert>}
            <Field label="Email" error={state.fieldErrors?.email}>
              <input name="email" defaultValue={state.values?.email} type="email" autoComplete="email" required className={inputClass} />
            </Field>
            <SubmitButton pendingText="Sending…">Send reset link</SubmitButton>
          </form>
        )}
      </div>
      <p className="mt-6 text-center text-sm">
        <Link href="/login" className="font-semibold text-brand hover:underline">
          Back to log in
        </Link>
      </p>
    </>
  );
}
