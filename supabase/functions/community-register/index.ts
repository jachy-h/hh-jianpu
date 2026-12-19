import { createClient } from 'npm:@supabase/supabase-js@2.95.3';
import { isValidCommunityInvite, normalizeCommunityInvite } from './invite.ts';
import { createDefaultCommunityNickname, isValidCommunityNickname } from './nickname.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, x-supabase-api-version, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const encoder = new TextEncoder();

function reply(status: number, code: string) {
  return Response.json({ code }, { status, headers: cors });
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
  const { username, password, nickname, invite } = values as Record<string, unknown>;
  if (typeof username !== 'string' || typeof password !== 'string' || typeof invite !== 'string'
      || (nickname !== undefined && typeof nickname !== 'string')) {
    return reply(400, 'invalid_fields');
  }
  const loginName = username.trim().toLowerCase();
  // 未提供昵称时在服务端生成唯一的默认昵称；有提供时沿用原校验。
  const providedNickname = typeof nickname === 'string' ? nickname : '';
  const hasProvidedNickname = providedNickname.trim().length > 0;
  const code = normalizeCommunityInvite(invite);
  const passwordBytes = encoder.encode(password).length;
  if (!/^[a-z0-9_]{3,24}$/.test(loginName)
      || !isValidCommunityInvite(code)
      || (hasProvidedNickname && !isValidCommunityNickname(providedNickname))
      || Array.from(password).length < 10 || passwordBytes > 72) {
    return reply(400, 'invalid_fields');
  }

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const keySet = Deno.env.get('SUPABASE_SECRET_KEYS');
    const secret = (keySet ? JSON.parse(keySet).default : undefined) ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || typeof secret !== 'string') return reply(503, 'unavailable');
    const digest = await crypto.subtle.digest('SHA-256', encoder.encode(code));
    const inviteHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: inviteRow, error: lookupError } = await admin.from('community_invites')
      .select('code_hash').eq('code_hash', inviteHash).is('used_at', null).is('revoked_at', null).maybeSingle();
    if (lookupError) return reply(503, 'unavailable');
    if (!inviteRow) return reply(409, 'invite_unavailable');

    let displayName = hasProvidedNickname ? providedNickname.trim() : '';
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
