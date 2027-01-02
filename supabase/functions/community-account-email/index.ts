import { createClient } from 'npm:@supabase/supabase-js@2.95.3';
import {
  clientIpFromHeaders,
  hashRateLimitKey,
  isValidCommunityEmail,
  normalizeCommunityEmail,
  rateLimitWindow,
} from '../_shared/communityAuth.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, x-supabase-api-version, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

const UPDATE_EMAIL_USER_HOURLY_LIMIT = 5;
const UPDATE_EMAIL_IP_HOURLY_LIMIT = 10;

function reply(status: number, code: string, extra: Record<string, unknown> = {}) {
  return Response.json({ code, ...extra }, { status, headers: cors });
}

function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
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

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return reply(405, 'method_not_allowed');

  const token = bearerToken(request.headers.get('authorization'));
  if (!token) return reply(401, 'unauthorized');

  let values: unknown;
  try {
    const body = await request.text();
    if (body.length > 1024) return reply(413, 'invalid_fields');
    values = JSON.parse(body);
  } catch {
    return reply(400, 'invalid_fields');
  }
  if (typeof values !== 'object' || values === null) return reply(400, 'invalid_fields');
  const { email, password } = values as Record<string, unknown>;
  if (typeof email !== 'string' || !isValidCommunityEmail(email)
      || typeof password !== 'string' || password.length === 0 || password.length > 200) {
    return reply(400, 'invalid_fields');
  }
  const nextEmail = normalizeCommunityEmail(email);

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const keySet = Deno.env.get('SUPABASE_SECRET_KEYS');
    const secret = (keySet ? JSON.parse(keySet).default : undefined) ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const anonKeySet = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
    const anon = (anonKeySet ? JSON.parse(anonKeySet).default : undefined) ?? Deno.env.get('SUPABASE_ANON_KEY');
    if (!url || typeof secret !== 'string' || typeof anon !== 'string') return reply(503, 'unavailable');

    const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: userResult, error: userError } = await admin.auth.getUser(token);
    const currentUser = userResult?.user;
    if (userError || !currentUser || typeof currentUser.email !== 'string') {
      return reply(401, 'unauthorized');
    }
    if (currentUser.email.toLowerCase() === nextEmail) return reply(409, 'same_email');

    const now = Date.now();
    const ip = clientIpFromHeaders(request.headers) ?? 'unknown';
    const ipAllowed = await consumeRateLimit(admin, 'update_email_ip', ip, now, UPDATE_EMAIL_IP_HOURLY_LIMIT);
    if (ipAllowed === null) return reply(503, 'unavailable');
    if (!ipAllowed) return reply(429, 'rate_limited');
    const userAllowed = await consumeRateLimit(admin, 'update_email_user', currentUser.id, now, UPDATE_EMAIL_USER_HOURLY_LIMIT);
    if (userAllowed === null) return reply(503, 'unavailable');
    if (!userAllowed) return reply(429, 'rate_limited');

    const verifier = createClient(url, anon, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { error: passwordError } = await verifier.auth.signInWithPassword({
      email: currentUser.email,
      password,
    });
    if (passwordError) return reply(401, 'invalid_password');

    const { error: updateError } = await admin.auth.admin.updateUserById(currentUser.id, {
      email: nextEmail,
      email_confirm: true,
    });
    if (updateError) {
      if (updateError.code === 'email_exists' || updateError.code === 'user_already_exists') {
        return reply(409, 'email_taken');
      }
      if (updateError.code === 'email_address_invalid' || updateError.code === 'weak_password') {
        return reply(400, 'invalid_fields');
      }
      return reply(503, 'unavailable');
    }
    return reply(200, 'updated', { email: nextEmail });
  } catch {
    return reply(503, 'unavailable');
  }
});
