import { env } from 'cloudflare:workers';

export const SESSION_COOKIE_NAME = 'cc_session';
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const PBKDF2_ITERATIONS = 100_000;

export type FamilyMemberRole =
  | 'PRIMARY_CAREGIVER'
  | 'CO_CAREGIVER'
  | 'GRANDPARENT_CO_CAREGIVER'
  | 'SELF_CAREE';

export type AccountRole = FamilyMemberRole | 'PHARMACY_PARTNER';

export interface AuthenticatedSession {
  userId: string;
  email: string;
  displayName: string;
  familyId: string | null;
  familyName: string | null;
  familyInviteCode: string | null;
  role: AccountRole;
  linkedPharmacyId: string | null;
  expiresAt: string;
  tokenHash: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) return new Uint8Array();
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function timingSafeEqualHex(aHex: string, bHex: string): boolean {
  const a = hexToBytes(aHex);
  const b = hexToBytes(bHex);
  if (a.length === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function hashPassword(
  password: string,
  saltHex?: string,
  iterations: number = PBKDF2_ITERATIONS
): Promise<{ hashHex: string; saltHex: string; iterations: number }> {
  const saltBytes = saltHex
    ? hexToBytes(saltHex)
    : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return {
    hashHex: bytesToHex(new Uint8Array(derivedBits)),
    saltHex: bytesToHex(saltBytes),
    iterations,
  };
}

export async function verifyPassword(
  password: string,
  storedHashHex: string,
  storedSaltHex: string,
  iterations: number
): Promise<boolean> {
  const { hashHex } = await hashPassword(password, storedSaltHex, iterations);
  return timingSafeEqualHex(hashHex, storedHashHex);
}

export function generateSessionToken(): string {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  return bytesToHex(raw);
}

export function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const random = crypto.getRandomValues(new Uint8Array(8));
  let chars = '';
  for (let i = 0; i < random.length; i++) {
    chars += alphabet[random[i] % alphabet.length];
  }
  return `FAM-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export function parseSessionCookie(request: Request): string | null {
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(`${SESSION_COOKIE_NAME}=`)) continue;
    const rawVal = trimmed.slice(SESSION_COOKIE_NAME.length + 1).trim();
    if (/^[a-f0-9]{64}$/i.test(rawVal)) {
      return rawVal;
    }
  }
  return null;
}

function isLocalHttp(request: Request): boolean {
  try {
    const url = new URL(request.url);
    return (
      url.protocol === 'http:' &&
      (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}

export function buildSessionSetCookie(request: Request, token: string): string {
  const secureFlag = isLocalHttp(request) ? '' : '; Secure';
  return `${SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secureFlag}`;
}

export function buildClearSessionCookie(request: Request): string {
  const secureFlag = isLocalHttp(request) ? '' : '; Secure';
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`;
}

/**
 * CSRF 防護：對狀態變更請求驗證 Origin（若有提供）與 Sec-Fetch-Site
 */
export function isSameOriginRequest(request: Request): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }
  const origin = request.headers.get('origin');
  if (!origin) {
    return true;
  }
  try {
    const originUrl = new URL(origin);
    const reqUrl = new URL(request.url);
    return originUrl.origin === reqUrl.origin;
  } catch {
    return false;
  }
}

export function getHealthDb(): D1Database {
  if (!env.HEALTH_DB) {
    throw new Error('D1 binding HEALTH_DB is not configured.');
  }
  return env.HEALTH_DB;
}

interface SessionLookupRow {
  token_hash: string;
  user_id: string;
  email: string;
  display_name: string;
  family_id: string | null;
  family_name: string | null;
  invite_code: string | null;
  role: AccountRole;
  linked_pharmacy_id: string | null;
  expires_at: string;
}

export async function getAuthenticatedSession(
  request: Request
): Promise<AuthenticatedSession | null> {
  const token = parseSessionCookie(request);
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const db = getHealthDb();
  const row = await db
    .prepare(
      `SELECT
         s.token_hash,
         u.user_id,
         u.email,
         u.display_name,
         u.family_id,
         f.name AS family_name,
         f.invite_code,
         u.role,
         u.linked_pharmacy_id,
         s.expires_at
       FROM sessions s
       INNER JOIN users u ON u.user_id = s.user_id
       LEFT JOIN families f ON f.family_id = s.family_id
       WHERE s.token_hash = ?`
    )
    .bind(tokenHash)
    .first<SessionLookupRow>();

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db
      .prepare('DELETE FROM sessions WHERE token_hash = ?')
      .bind(tokenHash)
      .run();
    return null;
  }

  return {
    userId: row.user_id,
    email: row.email,
    displayName: row.display_name,
    familyId: row.family_id,
    familyName: row.family_name,
    familyInviteCode: row.invite_code,
    role: row.role,
    linkedPharmacyId: row.linked_pharmacy_id,
    expiresAt: row.expires_at,
    tokenHash: row.token_hash,
  };
}
