'use client';

import { useActionState } from 'react';
import { PASSWORD_MIN_LENGTH } from '@printnex/shared';
import { Alert, Field } from '@/components/ui';
import { updatePasswordAction, type FormState } from '../actions';
import { PasswordInput, SubmitButton } from '../form-bits';

export function ResetForm() {
  const [state, action] = useActionState<FormState, FormData>(updatePasswordAction, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="New password" error={state.fieldErrors?.password} hint={`At least ${PASSWORD_MIN_LENGTH} characters, with letters and a number.`}>
        <PasswordInput name="password" autoComplete="new-password" required />
      </Field>
      <Field label="Confirm new password" error={state.fieldErrors?.confirm}>
        <PasswordInput name="confirm" autoComplete="new-password" required />
      </Field>
      <SubmitButton pendingText="Saving…">Save new password</SubmitButton>
    </form>
  );
}
