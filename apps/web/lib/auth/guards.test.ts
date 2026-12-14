import { describe, expect, it } from 'vitest';
import { safeNextPath } from '../env';
import { AccessError, assertSameOrigin, requireShopAccess } from './guards';

const SHOP = '0b7a2c55-3a35-4d1b-9b1e-7d8c1f0a9e11';
const USER = { id: 'aaaaaaaa-0000-0000-0000-000000000001' };

/** Minimal stand-in for the query builder used by requireShopAccess. */
function fakeClient(rows: { shop_id: string; user_id: string; role: string }[], fail = false) {
  return {
    from(table: string) {
      expect(table).toBe('shop_members');
      const filters: Record<string, string> = {};
      const builder = {
        select: () => builder,
        eq: (col: string, val: string) => {
          filters[col] = val;
          return builder;
        },
        maybeSingle: async () => {
          if (fail) return { data: null, error: { message: 'boom' } };
          const row = rows.find((r) => r.shop_id === filters.shop_id && r.user_id === filters.user_id);
          return { data: row ? { role: row.role } : null, error: null };
        }
      };
      return builder;
    }
  } as never;
}

describe('requireShopAccess', () => {
  it('allows members with an accepted role', async () => {
    const client = fakeClient([{ shop_id: SHOP, user_id: USER.id, role: 'owner' }]);
    await expect(requireShopAccess(client, USER, SHOP, ['owner'])).resolves.toEqual({ shopId: SHOP, role: 'owner' });
  });
  it('hides shops the user is not a member of (404)', async () => {
    const client = fakeClient([{ shop_id: SHOP, user_id: 'someone-else', role: 'owner' }]);
    await expect(requireShopAccess(client, USER, SHOP)).rejects.toMatchObject({ status: 404 });
  });
  it('refuses members without the role (403)', async () => {
    const client = fakeClient([{ shop_id: SHOP, user_id: USER.id, role: 'staff' }]);
    await expect(requireShopAccess(client, USER, SHOP, ['owner'])).rejects.toMatchObject({ status: 403 });
  });
  it('rejects malformed shop ids before querying', async () => {
    const client = { from: () => { throw new Error('must not query'); } } as never;
    await expect(requireShopAccess(client, USER, "x' or 1=1")).rejects.toBeInstanceOf(AccessError);
  });
  it('fails closed when the lookup errors', async () => {
    await expect(requireShopAccess(fakeClient([], true), USER, SHOP)).rejects.toMatchObject({ status: 403 });
  });
});

describe('assertSameOrigin', () => {
  const req = (headers: Record<string, string>) => new Request('https://printnex.in/api/x', { method: 'POST', headers });
  it('accepts same-origin posts', () => {
    expect(() => assertSameOrigin(req({ origin: 'https://printnex.in', host: 'printnex.in' }))).not.toThrow();
  });
  it('blocks cross-site and origin-less posts', () => {
    expect(() => assertSameOrigin(req({ origin: 'https://evil.example', host: 'printnex.in' }))).toThrow(AccessError);
    expect(() => assertSameOrigin(req({ host: 'printnex.in' }))).toThrow(AccessError);
  });
});

describe('safeNextPath', () => {
  it('keeps same-site paths and rejects others', () => {
    expect(safeNextPath('/account')).toBe('/account');
    expect(safeNextPath('//evil.example')).toBe('/account');
    expect(safeNextPath('https://evil.example')).toBe('/account');
    expect(safeNextPath('/\\evil.example')).toBe('/account');
    expect(safeNextPath(null, '/x')).toBe('/x');
  });
});
