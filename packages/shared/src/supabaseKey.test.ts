import { describe, expect, it } from 'vitest';
import { isSecretSupabaseKey } from './supabaseKey';

const jwt = (payload: object) =>
  ['{"alg":"HS256","typ":"JWT"}', JSON.stringify(payload)]
    .map((s) => Buffer.from(s).toString('base64url'))
    .concat('sig')
    .join('.');

describe('isSecretSupabaseKey', () => {
  it('refuses legacy service_role JWTs and new secret keys', () => {
    expect(isSecretSupabaseKey(jwt({ iss: 'supabase', role: 'service_role' }))).toBe(true);
    expect(isSecretSupabaseKey('sb_secret_abc123')).toBe(true);
  });
  it('accepts anon JWTs and publishable keys', () => {
    expect(isSecretSupabaseKey(jwt({ iss: 'supabase', role: 'anon' }))).toBe(false);
    expect(isSecretSupabaseKey('sb_publishable_abc123')).toBe(false);
  });
});
