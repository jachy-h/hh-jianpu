export const COMMUNITY_SYNTHETIC_EMAIL_DOMAIN = 'community.hh-jianpu.invalid';
export const COMMUNITY_EMAIL_MAX_LENGTH = 254;
export const COMMUNITY_PASSWORD_MIN_LENGTH = 10;
export const COMMUNITY_PASSWORD_MAX_BYTES = 72;
export const COMMUNITY_USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;
export const COMMUNITY_NICKNAME_MAX_LENGTH = 32;

const EMAIL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const CONTROL_CHARACTER_PATTERN = /[\p{Cc}\u2028\u2029]/u;
const encoder = new TextEncoder();

export function normalizeCommunityEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidCommunityEmail(value: string): boolean {
  const email = normalizeCommunityEmail(value);
  if (!email || email.length > COMMUNITY_EMAIL_MAX_LENGTH || CONTROL_CHARACTER_PATTERN.test(email)) {
    return false;
  }
  if (email.endsWith(`@${COMMUNITY_SYNTHETIC_EMAIL_DOMAIN}`)) return false;
  const at = email.indexOf('@');
  if (at < 1 || at > 64) return false;
  return EMAIL_PATTERN.test(email);
}

export function isValidCommunityPassword(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (CONTROL_CHARACTER_PATTERN.test(value)) return false;
  return Array.from(value).length >= COMMUNITY_PASSWORD_MIN_LENGTH
    && encoder.encode(value).length <= COMMUNITY_PASSWORD_MAX_BYTES;
}

export function normalizeCommunityUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidCommunityUsername(value: string): boolean {
  return COMMUNITY_USERNAME_PATTERN.test(normalizeCommunityUsername(value));
}

export function isValidCommunityNickname(value: string): boolean {
  if (typeof value !== 'string' || CONTROL_CHARACTER_PATTERN.test(value)) return false;
  const nickname = value.trim();
  return nickname.length > 0 && Array.from(nickname).length <= COMMUNITY_NICKNAME_MAX_LENGTH;
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '0.0.0.0' || lower === '::') return true;
  if (lower.startsWith('10.') || lower.startsWith('127.')) return true;
  if (lower.startsWith('192.168.')) return true;
  if (lower.startsWith('169.254.')) return true;
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) return true;
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateOrLoopbackIp(mapped[1] ?? '');
  const octets = lower.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (octets) {
    const first = Number(octets[1]);
    const second = Number(octets[2]);
    if (octets.slice(1).some(part => Number(part) > 255)) return true;
    if (first === 172 && second >= 16 && second <= 31) return true;
    return false;
  }
  return false;
}

function isUsableIp(value: string): boolean {
  if (!value || value.length > 64) return false;
  if (!/^[0-9a-fA-F:.]+$/.test(value)) return false;
  if (!value.includes('.') && !value.includes(':')) return false;
  return !isPrivateOrLoopbackIp(value);
}

/** 从 Supabase 请求头读取客户端 IP；私网地址返回 null。 */
export function clientIpFromHeaders(headers: Headers): string | null {
  const candidates = [
    headers.get('cf-connecting-ip'),
    headers.get('x-real-ip'),
    (headers.get('x-forwarded-for') ?? '').split(',')[0],
  ];
  for (const raw of candidates) {
    const candidate = (raw ?? '').trim().replace(/^\[|\]$/g, '');
    if (isUsableIp(candidate)) return candidate;
  }
  return null;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** 计算限流键哈希；只保存哈希，不保存原始 IP 或用户标识。 */
export function hashRateLimitKey(scope: string, value: string): Promise<string> {
  return sha256Hex(`hh-jianpu:community-auth:${scope}:${value}`);
}

export function rateLimitWindow(now: number, unit: 'hour' | 'day'): string {
  const size = unit === 'hour' ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  return new Date(Math.floor(now / size) * size).toISOString();
}

/** 生成符合 `[a-z0-9_]{3,24}` 的内部随机用户名（u + 22 位十六进制）。 */
export function createInternalCommunityUsername(random: () => Uint8Array = defaultRandomBytes): string {
  const bytes = random(11);
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `u${hex}`;
}

function defaultRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}
