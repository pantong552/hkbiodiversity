import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { DEFAULT_OFFLINE_LEASE_TTL_MS, type OfflineLeasePayload } from '@/utils/offlineLease';

export const dynamic = 'force-dynamic';

function getSigningSecret(): string {
  const dedicated = process.env.OFFLINE_LEASE_SECRET?.trim();
  if (dedicated) return dedicated;
  // 備援：若部署環境尚未設定 OFFLINE_LEASE_SECRET，以固定用途前綴衍生金鑰
  // 建議於正式環境設定獨立的 OFFLINE_LEASE_SECRET 環境變數
  const base = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'hkbc-default-dev-secret';
  return crypto.createHash('sha256').update(`hkbc-offline-lease:${base}`).digest('hex');
}

function getLeaseTtlMs(): number {
  const rawHours = Number(process.env.OFFLINE_LEASE_TTL_HOURS);
  if (Number.isFinite(rawHours) && rawHours > 0) {
    return Math.round(rawHours * 60 * 60 * 1000);
  }
  return DEFAULT_OFFLINE_LEASE_TTL_MS;
}

function signLease(payload: OfflineLeasePayload, secret: string): string {
  const canonical = JSON.stringify({
    userId: payload.userId,
    email: payload.email,
    username: payload.username,
    avatarUrl: payload.avatarUrl,
    role: payload.role,
    status: payload.status,
    issuedAt: payload.issuedAt,
    expiresAt: payload.expiresAt,
    ttlMs: payload.ttlMs,
  });
  return crypto.createHmac('sha256', secret).update(canonical).digest('base64url');
}

/**
 * 核發 / 續期離線授權憑證（預設有效期 1 天）。
 * 僅限已登入且 profiles.status === 'active' 的使用者取得。
 * 同時支援 Cookie 與 Authorization: Bearer <access_token>（確保 APK WebView 穩定驗證）。
 */
export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const authHeader = request.headers.get('authorization');
    const bearerToken = authHeader?.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : null;

    const {
      data: { user },
      error: authError,
    } = bearerToken
      ? await supabase.auth.getUser(bearerToken)
      : await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: '尚未登入或登入狀態已失效' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, username, avatar_url, role, status, map_cloud_sync_enabled')
      .eq('id', user.id)
      .maybeSingle();

    if (profileError) {
      return NextResponse.json(
        { error: '無法驗證帳號狀態' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    if (!profile || profile.status !== 'active') {
      return NextResponse.json(
        { error: '帳號已被封鎖或尚未啟用', blocked: true },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const now = Date.now();
    const ttlMs = getLeaseTtlMs();
    const lease: OfflineLeasePayload = {
      userId: user.id,
      email: user.email ?? null,
      username: profile.username ?? user.user_metadata?.full_name ?? null,
      avatarUrl: profile.avatar_url ?? user.user_metadata?.avatar_url ?? null,
      role: profile.role ?? 'guest',
      status: 'active',
      mapCloudSyncEnabled: Boolean(profile.map_cloud_sync_enabled),
      issuedAt: now,
      expiresAt: now + ttlMs,
      ttlMs,
    };

    const signature = signLease(lease, getSigningSecret());

    // 非同步更新最後上線時間，不阻塞核發流程
    void supabase
      .from('profiles')
      .update({ last_online_at: new Date(now).toISOString() })
      .eq('id', user.id);

    return NextResponse.json(
      {
        lease,
        signature,
        serverTime: now,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  } catch (err) {
    console.error('Failed to issue offline lease:', err);
    return NextResponse.json(
      { error: '核發離線授權失敗' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
