import { createClient } from 'npm:@supabase/supabase-js@2.95.3';
import { isValidCommunityInvite, normalizeCommunityInvite } from './invite.ts';
import { createDefaultCommunityNickname, isValidCommunityNickname } from './nickname.ts';
import {
  clientIpFromHeaders,
  createInternalCommunityUsername,
  hashRateLimitKey,
  isValidCommunityEmail,
  isValidCommunityPassword,
  isValidCommunityUsername,
  normalizeCommunityEmail,
  normalizeCommunityUsername,
  rateLimitWindow,
} from '../_shared/communityAuth.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, x-supabase-api-version, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const encoder = new TextEncoder();

const REGISTER_IP_HOURLY_LIMIT = 5;
const REGISTER_GLOBAL_DAILY_LIMIT = 200;

function reply(status: number, code: string) {
  return Response.json({ code }, { status, headers: cors });
}

async function consumeRateLimit(
  admin: ReturnType<typeof createClient>,
  scope: string,
  rawKey: string,
  now: number,
  unit: 'hour' | 'day',
  limit: number,
): Promise<boolean | null> {
  const { data, error } = await admin.rpc('consume_community_auth_rate_limit', {
    p_scope: scope,
    p_key_hash: await hashRateLimitKey(scope, rawKey),
    p_window_start: rateLimitWindow(now, unit),
    p_limit: limit,
  });
  if (error) return null;
  return data === true;
}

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
  const fields = values as Record<string, unknown>;
  const isEmailRegistration = 'email' in fields;
  const { password } = fields;
  if (typeof password !== 'string' || !isValidCommunityPassword(password)) {
    return reply(400, 'invalid_fields');
  }

  let legacy: { username: string; invite: string; nickname: string } | null = null;
  let email = '';
  if (isEmailRegistration) {
    if (typeof fields.email !== 'string' || !isValidCommunityEmail(fields.email)) {
      return reply(400, 'invalid_fields');
    }
    email = normalizeCommunityEmail(fields.email);
  } else {
    const { username, invite, nickname } = fields;
    if (typeof username !== 'string' || typeof invite !== 'string'
        || (nickname !== undefined && typeof nickname !== 'string')) {
      return reply(400, 'invalid_fields');
    }
    const loginName = normalizeCommunityUsername(username);
    const code = normalizeCommunityInvite(invite);
    const providedNickname = typeof nickname === 'string' ? nickname : '';
    const hasProvidedNickname = providedNickname.trim().length > 0;
    if (!isValidCommunityUsername(loginName)
        || !isValidCommunityInvite(code)
        || (hasProvidedNickname && !isValidCommunityNickname(providedNickname))) {
      return reply(400, 'invalid_fields');
    }
    legacy = {
      username: loginName,
      invite: code,
      nickname: hasProvidedNickname ? providedNickname.trim() : '',
    };
  }

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const keySet = Deno.env.get('SUPABASE_SECRET_KEYS');
    const secret = (keySet ? JSON.parse(keySet).default : undefined) ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || typeof secret !== 'string') return reply(503, 'unavailable');
    const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
    const now = Date.now();
    const ip = clientIpFromHeaders(request.headers) ?? 'unknown';
    const ipAllowed = await consumeRateLimit(admin, 'register_ip', ip, now, 'hour', REGISTER_IP_HOURLY_LIMIT);
    if (ipAllowed === null) return reply(503, 'unavailable');
    if (!ipAllowed) return reply(429, 'rate_limited');

    if (isEmailRegistration) {
      const globalAllowed = await consumeRateLimit(
        admin, 'register_global', 'global', now, 'day', REGISTER_GLOBAL_DAILY_LIMIT,
      );
      if (globalAllowed === null) return reply(503, 'unavailable');
      if (!globalAllowed) return reply(429, 'rate_limited');

      let displayName = '';
      for (let attempt = 0; attempt < 5 && !displayName; attempt += 1) {
        const candidate = createDefaultCommunityNickname();
        const { data: existing, error: nicknameLookupError } = await admin
          .from('community_profiles')
          .select('user_id')
          .ilike('nickname', candidate)
          .limit(1);
        if (nicknameLookupError) return reply(503, 'unavailable');
        if (!existing || existing.length === 0) displayName = candidate;
      }
      if (!displayName) return reply(503, 'unavailable');

      const internalUsername = createInternalCommunityUsername();
      const { error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: {
          community_registration: {
            username: internalUsername,
            nickname: displayName,
            method: 'email',
          },
        },
      });
      if (!error) return reply(201, 'created');
      if (error.code === 'email_exists' || error.code === 'user_already_exists') {
        return reply(409, 'email_taken');
      }
      if (error.code === 'weak_password' || error.code === 'email_address_invalid') {
        return reply(400, 'invalid_fields');
      }
      return reply(503, 'unavailable');
    }

    if (!legacy) return reply(400, 'invalid_fields');
    const loginName = legacy.username;
    const code = legacy.invite;
    const passwordBytes = encoder.encode(password).length;
    if (passwordBytes > 72) return reply(400, 'invalid_fields');

    const digest = await crypto.subtle.digest('SHA-256', encoder.encode(code));
    const inviteHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    const { data: inviteRow, error: lookupError } = await admin.from('community_invites')
      .select('code_hash').eq('code_hash', inviteHash).is('used_at', null).is('revoked_at', null).maybeSingle();
    if (lookupError) return reply(503, 'unavailable');
    if (!inviteRow) return reply(409, 'invite_unavailable');

    let displayName = legacy.nickname;
    if (!displayName) {
      for (let attempt = 0; attempt < 5 && !displayName; attempt += 1) {
        const candidate = createDefaultCommunityNickname();
        const { data: existing, error: nicknameLookupError } = await admin
          .from('community_profiles')
          .select('user_id')
          .ilike('nickname', candidate)
          .limit(1);
        if (nicknameLookupError) return reply(503, 'unavailable');
        if (!existing || existing.length === 0) displayName = candidate;
      }
      if (!displayName) return reply(503, 'unavailable');
    }

    const { error } = await admin.auth.admin.createUser({
      email: `${loginName}@community.hh-jianpu.invalid`,
      password,
      email_confirm: true,
      app_metadata: { community_registration: { username: loginName, nickname: displayName, invite_hash: inviteHash } },
    });
    if (!error) return reply(201, 'created');
    if (error.code === 'email_exists' || error.code === 'user_already_exists') {
      return reply(409, 'username_taken');
    }
    if (error.code === 'weak_password') return reply(400, 'invalid_fields');
    const { data: remaining, error: retryError } = await admin.from('community_invites')
      .select('code_hash').eq('code_hash', inviteHash).is('used_at', null).is('revoked_at', null).maybeSingle();
    if (!retryError && !remaining) return reply(409, 'invite_unavailable');
    return reply(503, 'unavailable');
  } catch {
    return reply(503, 'unavailable');
  }
});
