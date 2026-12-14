import { NextResponse, type NextRequest } from 'next/server';
import { AccessError, assertSameOrigin, requireApiUser, requireShopAccess } from '@/lib/auth/guards';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Removes a printing PC from the shop. The shop id in the URL is checked
 * against the signed-in user's membership before anything else, and the
 * database function checks again (owner role, device belongs to the shop).
 */
export async function POST(request: NextRequest, ctx: { params: Promise<{ shopId: string; deviceId: string }> }) {
  try {
    assertSameOrigin(request);
    const { shopId, deviceId } = await ctx.params;
    const { supabase, user } = await requireApiUser();
    await requireShopAccess(supabase, user, shopId, ['owner']);
    if (!UUID.test(deviceId)) throw new AccessError(404, 'Device not found.');

    const { data: device } = await supabase.from('devices').select('id').eq('id', deviceId).eq('shop_id', shopId).maybeSingle();
    if (!device) throw new AccessError(404, 'Device not found.');

    const { error } = await supabase.rpc('revoke_device', { p_device_id: deviceId });
    if (error) return NextResponse.json({ error: 'Could not remove the PC. Try again.' }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('[revoke-device]', error);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 });
  }
}
