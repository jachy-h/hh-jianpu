import { createClient } from 'npm:@supabase/supabase-js@2.95.3';
import {
  clientIpFromHeaders,
  hashRateLimitKey,
  isValidCommunityUsername,
  normalizeCommunityUsername,
  rateLimitWindow,
} from '../_shared/communityAuth.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, x-api-version, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

const LOGIN_IP_HOURLY_LIMIT = 30;
const LOGIN_USER_HOURLY_LIMIT = 30;

function reply(status: number, code: string) {
  return Response.json({ code }, { status, headers: cors });
}

async function consumeRateLimit(
  admin: ReturnType<typeof createClient>,
  scope: string,
  rawKey: string,
  now: number,
  limit: number,
): Promise<boolean | null> {
  const { data, error } = await admin.rpc('consume_community_auth_rate_limit', {
    p_scope: scope,
    p_key_hash: await hashRateLimitKey(scope, rawKey),
    p_window_start: rateLimitWindow(now, 'hour'),
    p_limit: limit,
  });
  if (error) return null;
  return data === true;
}

/** 用户名登录解析：按 community_profiles.username 找到当前登录邮箱后再校验密码，返回会话令牌。 */
Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return reply(405, 'method_not_allowed');

  let values: unknown;
  try {
    const body = await request.text();
    if (body.length > 2048) return reply(413, 'invalid_fields');
    values = JSON.parse(body);
  } catch {
    return reply(400, 'invalid_fields');
  }
  if (typeof values !== 'object' || values === null) return reply(400, 'invalid_fields');
  const { username, password } = values as Record<string, unknown>;
  if (typeof username !== 'string' || typeof password !== 'string' || password.length === 0 || password.length > 200) {
    return reply(400, 'invalid_fields');
  }
  const normalized = normalizeCommunityUsername(username);
  if (!isValidCommunityUsername(normalized)) return reply(401, 'invalid_credentials');

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const keySet = Deno.env.get('SUPABASE_SECRET_KEYS');
    const secret = (keySet ? JSON.parse(keySet).default : undefined) ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const anonKeySet = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
    const anon = (anonKeySet ? JSON.parse(anonKeySet).default : undefined) ?? Deno.env.get('SUPABASE_ANON_KEY');
    if (!url || typeof secret !== 'string' || typeof anon !== 'string') return reply(503, 'unavailable');

    const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
    const now = Date.now();
    const ip = clientIpFromHeaders(request.headers) ?? 'unknown';
    const ipAllowed = await consumeRateLimit(admin, 'login_ip', ip, now, LOGIN_IP_HOURLY_LIMIT);
    if (ipAllowed === null) return reply(503, 'unavailable');
    if (!ipAllowed) return reply(429, 'rate_limited');
    const userAllowed = await consumeRateLimit(admin, 'login_user', normalized, now, LOGIN_USER_HOURLY_LIMIT);
    if (userAllowed === null) return reply(503, 'unavailable');
    if (!userAllowed) return reply(429, 'rate_limited');

    const { data: profile, error: profileError } = await admin
      .from('community_profiles')
      .select('user_id')
      .eq('username', normalized)
      .maybeSingle();
    if (profileError) return reply(503, 'unavailable');
    if (!profile || typeof profile.user_id !== 'string') return reply(401, 'invalid_credentials');

    const { data: userData, error: userError } = await admin.auth.admin.getUserById(profile.user_id);
    if (userError) return reply(401, 'invalid_credentials');
    const email = userData?.user?.email;
    if (typeof email !== 'string' || !email) return reply(401, 'invalid_credentials');

    const verifier = createClient(url, anon, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data: signInData, error: signInError } = await verifier.auth.signInWithPassword({ email, password });
    if (signInError || !signInData.session) return reply(401, 'invalid_credentials');
    return Response.json({
      access_token: signInData.session.access_token,
      refresh_token: signInData.session.refresh_token,
    }, { status: 200, headers: cors });
  } catch {
    return reply(503, 'unavailable');
  }
});
