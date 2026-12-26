import {
  SESSION_TTL_SECONDS,
  generateInviteCode,
  generateSessionToken,
  getHealthDb,
  hashPassword,
  sha256Hex,
  verifyPassword,
  type AccountRole,
  type FamilyMemberRole,
} from './health-auth';
import type {
  Caree,
  ClaimedAttribution,
  DailyObservation,
  FamilyNotification,
  Prescription,
  VisitSchedule,
} from './types';

/**
 * 家庭健康與帳號雲端資料庫操作層（Cloudflare D1: env.HEALTH_DB）
 * 與 care-companion-commerce-db 實體隔離，所有查詢嚴格綁定 session.familyId。
 */

export interface CloudFamilyStatePayload {
  carees: Caree[];
  observations: DailyObservation[];
  visits: VisitSchedule[];
  prescriptions: Prescription[];
  notifications: FamilyNotification[];
  claimedCoupons: ClaimedAttribution[];
  activeCareeId?: string;
  elderMode?: boolean;
}

export interface CloudFamilyMember {
  userId: string;
  displayName: string;
  role: FamilyMemberRole;
  createdAt: string;
}

export interface CloudUserInfo {
  userId: string;
  email: string;
  displayName: string;
  role: AccountRole;
  linkedPharmacyId?: string | null;
}

export interface CloudFamilyInfo {
  familyId: string;
  name: string;
  inviteCode: string;
}

export interface CloudFamilyBundle {
  user: CloudUserInfo;
  family: CloudFamilyInfo | null;
  members: CloudFamilyMember[];
  state: CloudFamilyStatePayload | null;
  version: number;
  updatedAt: string;
  updatedByName: string;
}

interface UserAuthRow {
  user_id: string;
  email: string;
  display_name: string;
  password_hash: string;
  password_salt: string;
  password_iterations: number;
  family_id: string | null;
  family_name: string | null;
  invite_code: string | null;
  role: AccountRole;
  linked_pharmacy_id: string | null;
}

interface FamilyRow {
  family_id: string;
  name: string;
  invite_code: string;
}

interface MemberRow {
  user_id: string;
  display_name: string;
  role: FamilyMemberRole;
  created_at: string;
}

interface FamilyStateRow {
  family_id: string;
  state_json: string;
  version: number;
  updated_by_user_id: string;
  updated_by_name: string;
  updated_at: string;
}

export function createEmptyFamilyState(): CloudFamilyStatePayload {
  return {
    carees: [],
    observations: [],
    visits: [],
    prescriptions: [],
    notifications: [],
    claimedCoupons: [],
    activeCareeId: undefined,
    elderMode: false,
  };
}

import { utf8ByteLength } from './api-utils';

export class PayloadTooLargeError extends Error {
  constructor(message = '家庭同步資料超過單筆上限（900 KB），請移除過大附件後再試。') {
    super(message);
    this.name = 'PayloadTooLargeError';
  }
}

export class InvalidFamilyStateError extends Error {
  constructor(message = '家庭同步資料格式不正確。') {
    super(message);
    this.name = 'InvalidFamilyStateError';
  }
}

export function isValidFamilyStateShape(raw: unknown): raw is Partial<CloudFamilyStatePayload> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  return (
    Array.isArray(obj.carees) &&
    Array.isArray(obj.observations) &&
    Array.isArray(obj.visits) &&
    Array.isArray(obj.prescriptions) &&
    Array.isArray(obj.notifications) &&
    Array.isArray(obj.claimedCoupons)
  );
}

function sanitizeIncomingState(
  raw: unknown,
  fallbackUserId: string,
  targetFamilyId?: string
): CloudFamilyStatePayload {
  if (!isValidFamilyStateShape(raw)) {
    throw new InvalidFamilyStateError();
  }
  const obj = raw;
  const carees = (obj.carees as unknown[])
    .filter((c): c is Caree => Boolean(c) && typeof c === 'object' && !Array.isArray(c))
    .map((c) => {
      const authIds = Array.isArray(c.authorizedUserIds)
        ? [
            ...new Set([
              ...c.authorizedUserIds.filter((id): id is string => typeof id === 'string'),
              fallbackUserId,
            ]),
          ]
        : [fallbackUserId];
      return {
        ...c,
        ...(targetFamilyId ? { familyId: targetFamilyId } : {}),
        authorizedUserIds: authIds,
      };
    });

  return {
    carees,
    observations: (obj.observations as unknown[]).filter(
      (x): x is DailyObservation => Boolean(x) && typeof x === 'object' && !Array.isArray(x)
    ),
    visits: (obj.visits as unknown[]).filter(
      (x): x is VisitSchedule => Boolean(x) && typeof x === 'object' && !Array.isArray(x)
    ),
    prescriptions: (obj.prescriptions as unknown[]).filter(
      (x): x is Prescription => Boolean(x) && typeof x === 'object' && !Array.isArray(x)
    ),
    notifications: (obj.notifications as unknown[]).filter(
      (x): x is FamilyNotification => Boolean(x) && typeof x === 'object' && !Array.isArray(x)
    ),
    claimedCoupons: (obj.claimedCoupons as unknown[]).filter(
      (x): x is ClaimedAttribution => Boolean(x) && typeof x === 'object' && !Array.isArray(x)
    ),
    activeCareeId:
      typeof obj.activeCareeId === 'string' && obj.activeCareeId
        ? obj.activeCareeId
        : carees[0]?.careeId,
    elderMode: typeof obj.elderMode === 'boolean' ? obj.elderMode : false,
  };
}

function parseFamilyStateJson(raw: string): CloudFamilyStatePayload {
  try {
    const parsed = JSON.parse(raw) as Partial<CloudFamilyStatePayload>;
    return {
      carees: Array.isArray(parsed.carees) ? parsed.carees : [],
      observations: Array.isArray(parsed.observations) ? parsed.observations : [],
      visits: Array.isArray(parsed.visits) ? parsed.visits : [],
      prescriptions: Array.isArray(parsed.prescriptions) ? parsed.prescriptions : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      claimedCoupons: Array.isArray(parsed.claimedCoupons) ? parsed.claimedCoupons : [],
      activeCareeId: parsed.activeCareeId,
      elderMode: parsed.elderMode ?? false,
    };
  } catch {
    return createEmptyFamilyState();
  }
}

async function writeAuditLog(params: {
  familyId?: string | null;
  userId?: string | null;
  action:
    | 'REGISTER'
    | 'JOIN_FAMILY'
    | 'LOGIN_SUCCESS'
    | 'LOGIN_FAILED'
    | 'LOGOUT'
    | 'STATE_SAVED'
    | 'STATE_CONFLICT';
}): Promise<void> {
  const db = getHealthDb();
  await db
    .prepare(
      `INSERT INTO auth_audit_logs (log_id, family_id, user_id, action, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(
      `log-${crypto.randomUUID().slice(0, 12)}`,
      params.familyId ?? null,
      params.userId ?? null,
      params.action,
      new Date().toISOString()
    )
    .run();
}

export async function getFamilyMembers(
  familyId: string
): Promise<CloudFamilyMember[]> {
  const db = getHealthDb();
  const { results } = await db
    .prepare(
      `SELECT user_id, display_name, role, created_at
       FROM users
       WHERE family_id = ?
       ORDER BY created_at ASC`
    )
    .bind(familyId)
    .all<MemberRow>();

  return results.map((r) => ({
    userId: r.user_id,
    displayName: r.display_name,
    role: r.role,
    createdAt: r.created_at,
  }));
}

export async function getFamilyBundle(params: {
  user: CloudUserInfo;
  family: CloudFamilyInfo;
}): Promise<CloudFamilyBundle> {
  const db = getHealthDb();
  const [members, stateRow] = await Promise.all([
    getFamilyMembers(params.family.familyId),
    db
      .prepare('SELECT * FROM family_states WHERE family_id = ?')
      .bind(params.family.familyId)
      .first<FamilyStateRow>(),
  ]);

  if (!stateRow) {
    const empty = createEmptyFamilyState();
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT OR IGNORE INTO family_states (
          family_id, state_json, version, updated_by_user_id, updated_by_name, updated_at
        ) VALUES (?, ?, 1, ?, ?, ?)`
      )
      .bind(
        params.family.familyId,
        JSON.stringify(empty),
        params.user.userId,
        params.user.displayName,
        now
      )
      .run();

    return {
      user: params.user,
      family: params.family,
      members,
      state: empty,
      version: 1,
      updatedAt: now,
      updatedByName: params.user.displayName,
    };
  }

  return {
    user: params.user,
    family: params.family,
    members,
    state: parseFamilyStateJson(stateRow.state_json),
    version: stateRow.version,
    updatedAt: stateRow.updated_at,
    updatedByName: stateRow.updated_by_name,
  };
}

export async function registerUserAndFamily(input: {
  email: string;
  password: string;
  displayName: string;
  familyName?: string;
  inviteCode?: string;
  role?: FamilyMemberRole;
  initialState?: unknown;
}): Promise<
  | { ok: true; sessionToken: string; bundle: CloudFamilyBundle }
  | { ok: false; status: number; error: string }
> {
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const displayName =
    typeof input.displayName === 'string' ? input.displayName.trim() : '';
  const password = typeof input.password === 'string' ? input.password : '';
  const inviteCode =
    typeof input.inviteCode === 'string' && input.inviteCode.trim()
      ? input.inviteCode.trim().toUpperCase()
      : undefined;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return { ok: false, status: 400, error: '請輸入有效的 Email 格式。' };
  }
  if (displayName.length < 1 || displayName.length > 32) {
    return { ok: false, status: 400, error: '請輸入 1–32 字的顯示姓名。' };
  }
  if (password.length < 8 || password.length > 128) {
    return { ok: false, status: 400, error: '密碼長度請介於 8 至 128 個字元。' };
  }

  const db = getHealthDb();
  const existingEmail = await db
    .prepare('SELECT user_id FROM users WHERE email = ?')
    .bind(email)
    .first<{ user_id: string }>();
  if (existingEmail) {
    return { ok: false, status: 409, error: '此 Email 已經註冊過，請直接登入。' };
  }

  const { hashHex, saltHex, iterations } = await hashPassword(password);
  const now = new Date().toISOString();
  const userId = `usr-${crypto.randomUUID().slice(0, 12)}`;
  const sessionToken = generateSessionToken();
  const tokenHash = await sha256Hex(sessionToken);
  const expiresAt = new Date(
    Date.now() + SESSION_TTL_SECONDS * 1000
  ).toISOString();

  let familyId: string;
  let familyName: string;
  let familyInviteCode: string;
  let role: FamilyMemberRole;

  if (inviteCode) {
    const targetFamily = await db
      .prepare('SELECT family_id, name, invite_code FROM families WHERE invite_code = ?')
      .bind(inviteCode)
      .first<FamilyRow>();
    if (!targetFamily) {
      return { ok: false, status: 404, error: '找不到此家庭邀請碼，請確認後再試。' };
    }

    familyId = targetFamily.family_id;
    familyName = targetFamily.name;
    familyInviteCode = targetFamily.invite_code;
    role = input.role && input.role !== 'PRIMARY_CAREGIVER' ? input.role : 'CO_CAREGIVER';

    // 讓新加入的家人立即擁有家庭既有被照護者的授權檢視權
    const stateRow = await db
      .prepare('SELECT * FROM family_states WHERE family_id = ?')
      .bind(familyId)
      .first<FamilyStateRow>();

    const statements: D1PreparedStatement[] = [
      db
        .prepare(
          `INSERT INTO users (
            user_id, email, display_name, password_hash, password_salt,
            password_iterations, family_id, role, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          userId,
          email,
          displayName,
          hashHex,
          saltHex,
          iterations,
          familyId,
          role,
          now,
          now
        ),
      db
        .prepare(
          `INSERT INTO sessions (token_hash, user_id, family_id, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(tokenHash, userId, familyId, expiresAt, now),
    ];

    await db.batch(statements);

    // 樂觀鎖更新既有被照護者授權名單：避免覆寫同時進行的家庭編輯
    if (stateRow) {
      let currentRow: FamilyStateRow | null = stateRow;
      for (let attempt = 0; attempt < 3 && currentRow; attempt++) {
        const currentState = parseFamilyStateJson(currentRow.state_json);
        const updatedCarees = currentState.carees.map((c) => ({
          ...c,
          authorizedUserIds: [...new Set([...(c.authorizedUserIds ?? []), userId])],
        }));
        const nextState: CloudFamilyStatePayload = {
          ...currentState,
          carees: updatedCarees,
        };
        const updated = await db
          .prepare(
            `UPDATE family_states
             SET state_json = ?, version = version + 1, updated_by_user_id = ?, updated_by_name = ?, updated_at = ?
             WHERE family_id = ? AND version = ?
             RETURNING version`
          )
          .bind(
            JSON.stringify(nextState),
            userId,
            displayName,
            now,
            familyId,
            currentRow.version
          )
          .first<{ version: number }>();
        if (updated) break;
        currentRow = await db
          .prepare('SELECT * FROM family_states WHERE family_id = ?')
          .bind(familyId)
          .first<FamilyStateRow>();
      }
    }

    await writeAuditLog({ familyId, userId, action: 'JOIN_FAMILY' });
  } else {
    familyId = `fam-${crypto.randomUUID().slice(0, 12)}`;
    const rawFamilyName =
      typeof input.familyName === 'string' ? input.familyName.trim() : '';
    if (rawFamilyName.length > 64) {
      return { ok: false, status: 400, error: '家庭名稱請勿超過 64 個字元。' };
    }
    familyName = rawFamilyName || `${displayName}的家庭`;
    familyInviteCode = generateInviteCode();
    role = 'PRIMARY_CAREGIVER';

    let initialState: CloudFamilyStatePayload;
    if (input.initialState !== undefined && input.initialState !== null) {
      if (!isValidFamilyStateShape(input.initialState)) {
        return { ok: false, status: 400, error: '匯入的家庭資料格式不正確。' };
      }
      initialState = sanitizeIncomingState(input.initialState, userId, familyId);
      if (utf8ByteLength(JSON.stringify(initialState)) > 900_000) {
        return { ok: false, status: 413, error: '匯入的家庭資料超過上限（900 KB）。' };
      }
    } else {
      initialState = createEmptyFamilyState();
    }

    // 若匯入本機示範資料，將原有示範照護對象與優惠券歸戶給新建立的主帳號
    if (input.initialState && initialState.carees.length > 0) {
      initialState.claimedCoupons = initialState.claimedCoupons.map((coupon) => ({
        ...coupon,
        ownerUserId: userId,
      }));
    }

    await db.batch([
      db
        .prepare(
          `INSERT INTO families (family_id, name, invite_code, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(familyId, familyName, familyInviteCode, now, now),
      db
        .prepare(
          `INSERT INTO users (
            user_id, email, display_name, password_hash, password_salt,
            password_iterations, family_id, role, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          userId,
          email,
          displayName,
          hashHex,
          saltHex,
          iterations,
          familyId,
          role,
          now,
          now
        ),
      db
        .prepare(
          `INSERT INTO family_states (
            family_id, state_json, version, updated_by_user_id, updated_by_name, updated_at
          ) VALUES (?, ?, 1, ?, ?, ?)`
        )
        .bind(familyId, JSON.stringify(initialState), userId, displayName, now),
      db
        .prepare(
          `INSERT INTO sessions (token_hash, user_id, family_id, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(tokenHash, userId, familyId, expiresAt, now),
    ]);

    await writeAuditLog({ familyId, userId, action: 'REGISTER' });
  }

  const bundle = await getFamilyBundle({
    user: { userId, email, displayName, role },
    family: { familyId, name: familyName, inviteCode: familyInviteCode },
  });

  return { ok: true, sessionToken, bundle };
}

export async function authenticateUser(input: {
  email: string;
  password: string;
}): Promise<
  | { ok: true; sessionToken: string; bundle: CloudFamilyBundle }
  | { ok: false; status: number; error: string }
> {
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' ? input.password : '';

  if (!email || !password || email.length > 254 || password.length > 128) {
    return { ok: false, status: 400, error: '請輸入有效的 Email 與密碼。' };
  }

  const db = getHealthDb();
  const userRow = await db
    .prepare(
      `SELECT
         u.user_id, u.email, u.display_name, u.password_hash, u.password_salt,
         u.password_iterations, u.family_id, f.name AS family_name, f.invite_code,
         u.role, u.linked_pharmacy_id
       FROM users u
       LEFT JOIN families f ON f.family_id = u.family_id
       WHERE u.email = ?`
    )
    .bind(email)
    .first<UserAuthRow>();

  if (!userRow) {
    // 執行虛擬 PBKDF2 雜湊比對以降低帳號列舉的時序側通道風險
    await verifyPassword(password, '0'.repeat(64), '0'.repeat(32), 100_000);
    await writeAuditLog({ action: 'LOGIN_FAILED' });
    return { ok: false, status: 401, error: '帳號或密碼錯誤。' };
  }

  const valid = await verifyPassword(
    password,
    userRow.password_hash,
    userRow.password_salt,
    userRow.password_iterations
  );
  if (!valid) {
    await writeAuditLog({
      familyId: userRow.family_id,
      userId: userRow.user_id,
      action: 'LOGIN_FAILED',
    });
    return { ok: false, status: 401, error: '帳號或密碼錯誤。' };
  }

  const now = new Date().toISOString();
  const sessionToken = generateSessionToken();
  const tokenHash = await sha256Hex(sessionToken);
  const expiresAt = new Date(
    Date.now() + SESSION_TTL_SECONDS * 1000
  ).toISOString();

  await db
    .prepare(
      `INSERT INTO sessions (token_hash, user_id, family_id, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(tokenHash, userRow.user_id, userRow.family_id, expiresAt, now)
    .run();

  await writeAuditLog({
    familyId: userRow.family_id,
    userId: userRow.user_id,
    action: 'LOGIN_SUCCESS',
  });

  if (userRow.role === 'PHARMACY_PARTNER' || !userRow.family_id) {
    return {
      ok: true,
      sessionToken,
      bundle: {
        user: {
          userId: userRow.user_id,
          email: userRow.email,
          displayName: userRow.display_name,
          role: userRow.role,
          linkedPharmacyId: userRow.linked_pharmacy_id ?? 'ph-daan-01',
        },
        family: null,
        members: [],
        state: null,
        version: 0,
        updatedAt: now,
        updatedByName: userRow.display_name,
      },
    };
  }

  const bundle = await getFamilyBundle({
    user: {
      userId: userRow.user_id,
      email: userRow.email,
      displayName: userRow.display_name,
      role: userRow.role,
      linkedPharmacyId: userRow.linked_pharmacy_id,
    },
    family: {
      familyId: userRow.family_id,
      name: userRow.family_name ?? '我的家庭',
      inviteCode: userRow.invite_code ?? '',
    },
  });

  return { ok: true, sessionToken, bundle };
}

export async function revokeSession(params: {
  tokenHash: string;
  userId: string;
  familyId: string | null;
}): Promise<void> {
  const db = getHealthDb();
  await db
    .prepare('DELETE FROM sessions WHERE token_hash = ?')
    .bind(params.tokenHash)
    .run();
  await writeAuditLog({
    familyId: params.familyId,
    userId: params.userId,
    action: 'LOGOUT',
  });
}

export async function saveFamilyStateWithVersion(params: {
  familyId: string;
  userId: string;
  displayName: string;
  state: unknown;
  expectedVersion: number;
}): Promise<
  | { ok: true; version: number; updatedAt: string; updatedByName: string }
  | {
      ok: false;
      status: 409;
      version: number;
      updatedAt: string;
      updatedByName: string;
      state: CloudFamilyStatePayload;
    }
> {
  const db = getHealthDb();
  const sanitized = sanitizeIncomingState(params.state, params.userId, params.familyId);
  const jsonPayload = JSON.stringify(sanitized);
  if (utf8ByteLength(jsonPayload) > 900_000) {
    throw new PayloadTooLargeError();
  }

  const now = new Date().toISOString();
  const updated = await db
    .prepare(
      `UPDATE family_states
       SET state_json = ?,
           version = version + 1,
           updated_by_user_id = ?,
           updated_by_name = ?,
           updated_at = ?
       WHERE family_id = ?
         AND version = ?
       RETURNING version, updated_at, updated_by_name`
    )
    .bind(
      jsonPayload,
      params.userId,
      params.displayName,
      now,
      params.familyId,
      params.expectedVersion
    )
    .first<{ version: number; updated_at: string; updated_by_name: string }>();

  if (updated) {
    return {
      ok: true,
      version: updated.version,
      updatedAt: updated.updated_at,
      updatedByName: updated.updated_by_name,
    };
  }

  const latest = await db
    .prepare('SELECT * FROM family_states WHERE family_id = ?')
    .bind(params.familyId)
    .first<FamilyStateRow>();

  await writeAuditLog({
    familyId: params.familyId,
    userId: params.userId,
    action: 'STATE_CONFLICT',
  });

  if (!latest) {
    const empty = createEmptyFamilyState();
    return {
      ok: false,
      status: 409,
      version: 1,
      updatedAt: now,
      updatedByName: params.displayName,
      state: empty,
    };
  }

  return {
    ok: false,
    status: 409,
    version: latest.version,
    updatedAt: latest.updated_at,
    updatedByName: latest.updated_by_name,
    state: parseFamilyStateJson(latest.state_json),
  };
}
