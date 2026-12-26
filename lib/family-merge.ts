import type { CloudFamilyStatePayload } from './health-db';
import type { Prescription, RefillPeriod } from './types';

function mergeById<T>(
  baseList: T[],
  localList: T[],
  remoteList: T[],
  getId: (item: T) => string,
  preferRemote?: (local: T, remote: T) => T
): { merged: T[]; conflicts: number } {
  const baseMap = new Map(baseList.map((i) => [getId(i), JSON.stringify(i)]));
  const localMap = new Map(localList.map((i) => [getId(i), i]));
  const remoteMap = new Map(remoteList.map((i) => [getId(i), i]));

  const allIds = new Set<string>([
    ...remoteMap.keys(),
    ...localMap.keys(),
  ]);

  const result: T[] = [];
  let conflicts = 0;

  for (const id of allIds) {
    const baseStr = baseMap.get(id);
    const localItem = localMap.get(id);
    const remoteItem = remoteMap.get(id);

    if (localItem && !remoteItem) {
      // 新增於本機（base 無此筆）→ 保留；若是 remote 刪除則尊重刪除
      if (!baseStr) {
        result.push(localItem);
      }
      continue;
    }

    if (!localItem && remoteItem) {
      const remoteStr = JSON.stringify(remoteItem);
      // 若本機明確刪除且 remote 未改，維持刪除；否則保留 remote 新增或修改
      if (baseStr && baseStr === remoteStr) {
        continue;
      }
      result.push(remoteItem);
      continue;
    }

    if (localItem && remoteItem) {
      const localStr = JSON.stringify(localItem);
      const remoteStr = JSON.stringify(remoteItem);
      if (localStr === remoteStr) {
        result.push(remoteItem);
      } else if (baseStr === localStr) {
        result.push(remoteItem);
      } else if (baseStr === remoteStr) {
        result.push(localItem);
      } else {
        conflicts += 1;
        result.push(preferRemote ? preferRemote(localItem, remoteItem) : remoteItem);
      }
    }
  }

  return { merged: result, conflicts };
}

function mergeRefillPeriod(local: RefillPeriod, remote: RefillPeriod): RefillPeriod {
  if (local.version > remote.version) return local;
  if (remote.version > local.version) return remote;
  if (remote.status === 'COMPLETED' && local.status !== 'COMPLETED') return remote;
  if (local.status === 'COMPLETED' && remote.status !== 'COMPLETED') return local;
  return remote;
}

function mergePrescription(local: Prescription, remote: Prescription): Prescription {
  const bySeq = new Map<number, RefillPeriod>();
  for (const r of remote.refills) bySeq.set(r.refillSequence, r);
  const mergedRefills = local.refills.map((lr) => {
    const rr = bySeq.get(lr.refillSequence);
    return rr ? mergeRefillPeriod(lr, rr) : lr;
  });
  for (const rr of remote.refills) {
    if (!mergedRefills.some((m) => m.refillSequence === rr.refillSequence)) {
      mergedRefills.push(rr);
    }
  }
  return {
    ...remote,
    selectedPharmacyId: local.selectedPharmacyId ?? remote.selectedPharmacyId,
    refills: mergedRefills,
  };
}

/**
 * 遇 409 Conflict 時依紀錄 ID 進行三方合併（base / local / remote），
 * 避免覆蓋其他家人未衝突的新增紀錄或慢箋領藥狀態。
 */
export function mergeFamilyStateThreeWay(
  base: CloudFamilyStatePayload | null,
  local: CloudFamilyStatePayload,
  remote: CloudFamilyStatePayload
): { merged: CloudFamilyStatePayload; conflicts: number; hasLocalUnsynced: boolean } {
  const b = base ?? {
    carees: [],
    observations: [],
    visits: [],
    prescriptions: [],
    notifications: [],
    claimedCoupons: [],
  };

  const carees = mergeById(b.carees, local.carees, remote.carees, (c) => c.careeId);
  const obs = mergeById(
    b.observations,
    local.observations,
    remote.observations,
    (o) => o.observationId
  );
  const visits = mergeById(b.visits, local.visits, remote.visits, (v) => v.visitId);
  const rx = mergeById(
    b.prescriptions,
    local.prescriptions,
    remote.prescriptions,
    (p) => p.prescriptionId,
    mergePrescription
  );
  const notifs = mergeById(
    b.notifications,
    local.notifications,
    remote.notifications,
    (n) => n.id
  );
  const coupons = mergeById(
    b.claimedCoupons,
    local.claimedCoupons,
    remote.claimedCoupons,
    (c) => c.couponCode
  );

  // 依時間新到舊維持觀察與通知順序
  obs.merged.sort((a, z) => (z.recordedAt || '').localeCompare(a.recordedAt || ''));
  notifs.merged.sort((a, z) => (z.createdAt || '').localeCompare(a.createdAt || ''));

  const merged: CloudFamilyStatePayload = {
    carees: carees.merged,
    observations: obs.merged,
    visits: visits.merged,
    prescriptions: rx.merged,
    notifications: notifs.merged.slice(0, 120),
    claimedCoupons: coupons.merged,
    activeCareeId:
      local.activeCareeId &&
      carees.merged.some((c) => c.careeId === local.activeCareeId)
        ? local.activeCareeId
        : remote.activeCareeId ?? carees.merged[0]?.careeId,
    elderMode: typeof local.elderMode === 'boolean' ? local.elderMode : remote.elderMode,
  };

  const conflicts =
    carees.conflicts +
    obs.conflicts +
    visits.conflicts +
    rx.conflicts +
    notifs.conflicts +
    coupons.conflicts;

  const hasLocalUnsynced = JSON.stringify(merged) !== JSON.stringify(remote);
  return { merged, conflicts, hasLocalUnsynced };
}
