import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SubscriptionRecord } from '@printnex/shared';

export interface ShopSummary {
  id: string;
  name: string;
  city: string;
  state: string;
  phone: string;
  public_code: string;
  is_accepting_jobs: boolean;
  role: 'owner' | 'staff';
  subscription: SubscriptionRecord | null;
}

export interface DeviceRow {
  id: string;
  name: string;
  platform: string;
  app_version: string;
  status: 'active' | 'revoked';
  last_seen_at: string;
  created_at: string;
}

/** The signed-in user's shop (one per account in Stage 2), read under RLS. */
export async function getMyShop(supabase: SupabaseClient, userId: string): Promise<ShopSummary | null> {
  const { data: member, error } = await supabase
    .from('shop_members')
    .select('role, shops (id, name, city, state, phone, public_code, is_accepting_jobs)')
    .eq('user_id', userId)
    .order('created_at')
    .limit(1)
    .maybeSingle();
  if (error) throw new Error('Could not load your shop.');
  const shop = member?.shops as unknown as Omit<ShopSummary, 'role' | 'subscription'> | null;
  if (!member || !shop) return null;
  const { data: sub } = await supabase
    .from('subscriptions')
    .select('status, trial_started_at, trial_ends_at, current_period_end, price_paise')
    .eq('shop_id', shop.id)
    .maybeSingle();
  return { ...shop, role: member.role as ShopSummary['role'], subscription: (sub as SubscriptionRecord | null) ?? null };
}

export async function listDevices(supabase: SupabaseClient, shopId: string): Promise<DeviceRow[]> {
  const { data, error } = await supabase
    .from('devices')
    .select('id, name, platform, app_version, status, last_seen_at, created_at')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw new Error('Could not load devices.');
  return (data ?? []) as DeviceRow[];
}
