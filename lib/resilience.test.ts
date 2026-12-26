import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { classifyGeminiErrorStatus } from './gemini';
import { sanitizeTrimmedText, checkRateLimit } from './api-utils';
import { mergeFamilyStateThreeWay } from './family-merge';
import { generateSixDigitLinkCode, addDays, daysBetween } from './nhi-calculator';
import type { CloudFamilyStatePayload } from './health-db';
import type { DailyObservation, Prescription } from './types';

function makeObs(id: string, content: string, recordedAt: string): DailyObservation {
  return {
    observationId: id,
    careeId: 'caree-1',
    recordedDate: '2026-12-26',
    recordedAt,
    inputType: 'TEXT',
    authorUserId: 'u1',
    authorName: '林雅婷',
    content,
    synced: true,
    aiAssisted: false,
  };
}

function makeRx(version: number, status: 'PENDING' | 'COMPLETED', who: string | null): Prescription {
  return {
    prescriptionId: 'rx-1',
    careeId: 'caree-1',
    title: '降血壓慢箋',
    hospitalOrClinic: '台大醫院',
    issueDate: '2026-11-28',
    daysSupplyPerRefill: 28,
    totalRefills: 3,
    isChronicContinuous: true,
    refills: [
      {
        refillSequence: 1,
        windowStartDate: '2026-11-28',
        windowEndDate: '2026-12-01',
        status,
        fulfilledByUserId: who ? 'u-x' : null,
        fulfilledByDisplayName: who,
        fulfilledAt: who ? '2026-12-26T10:00:00.000Z' : null,
        remindersCancelled: status === 'COMPLETED',
        version,
      },
    ],
  };
}

describe('Stress-test hardening helpers', () => {
  it('classifies Gemini 429, 503, 400(INVALID_ARGUMENT), and 402 cleanly', () => {
    const r429 = classifyGeminiErrorStatus(
      new Error('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","details":[{"retryDelay":"12s"}]}}'),
      'fallback'
    );
    assert.equal(r429.status, 429);
    assert.equal(r429.retryAfterSeconds, 12);

    const r503 = classifyGeminiErrorStatus(
      new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}'),
      'fallback'
    );
    assert.equal(r503.status, 503);

    const r400 = classifyGeminiErrorStatus(
      new Error('{"error":{"code":400,"status":"INVALID_ARGUMENT"}}'),
      'fallback'
    );
    assert.equal(r400.status, 400);

    const r402 = classifyGeminiErrorStatus(
      new Error('{"error":{"code":402,"status":"PAYMENT_REQUIRED"}}'),
      'fallback'
    );
    assert.equal(r402.status, 429);
  });

  it('strips zero-width characters before trimming', () => {
    assert.equal(sanitizeTrimmedText('\u200B \uFEFF \u2060 '), '');
    assert.equal(sanitizeTrimmedText('\u200B林雅婷\u200D'), '林雅婷');
  });

  it('enforces per-key sliding-window rate limits with Retry-After header', () => {
    const key = `test-rl-${Date.now()}`;
    assert.equal(checkRateLimit(key, { maxRequests: 2, windowMs: 10_000 }).ok, true);
    assert.equal(checkRateLimit(key, { maxRequests: 2, windowMs: 10_000 }).ok, true);
    const blocked = checkRateLimit(key, { maxRequests: 2, windowMs: 10_000 });
    assert.equal(blocked.ok, false);
    if (!blocked.ok) {
      assert.equal(blocked.response.status, 429);
      assert.ok(Number(blocked.response.headers.get('Retry-After')) >= 1);
    }
  });

  it('merges concurrent 409 states by ID without losing either caregiver additions or completed refills', () => {
    const base: CloudFamilyStatePayload = {
      carees: [],
      observations: [makeObs('obs-0', '原本紀錄', '2026-12-26T08:00:00Z')],
      visits: [],
      prescriptions: [makeRx(1, 'PENDING', null)],
      notifications: [],
      claimedCoupons: [],
      activeCareeId: 'caree-1',
    };
    const local: CloudFamilyStatePayload = {
      ...base,
      observations: [
        makeObs('obs-local', '林雅婷新增血壓紀錄', '2026-12-26T09:00:00Z'),
        makeObs('obs-0', '原本紀錄', '2026-12-26T08:00:00Z'),
      ],
    };
    const remote: CloudFamilyStatePayload = {
      ...base,
      observations: [
        makeObs('obs-remote', '陳美玲新增散步紀錄', '2026-12-26T09:05:00Z'),
        makeObs('obs-0', '原本紀錄', '2026-12-26T08:00:00Z'),
      ],
      prescriptions: [makeRx(2, 'COMPLETED', '林志豪')],
    };

    const res = mergeFamilyStateThreeWay(base, local, remote);
    assert.equal(res.conflicts, 0);
    assert.equal(res.hasLocalUnsynced, true);
    assert.equal(res.merged.observations.length, 3);
    assert.ok(res.merged.observations.some((o) => o.observationId === 'obs-local'));
    assert.ok(res.merged.observations.some((o) => o.observationId === 'obs-remote'));
    assert.equal(res.merged.prescriptions[0].refills[0].status, 'COMPLETED');
    assert.equal(res.merged.prescriptions[0].refills[0].fulfilledByDisplayName, '林志豪');
  });

  it('generates 6-digit numeric link codes and guards invalid dates against NaN', () => {
    const code = generateSixDigitLinkCode();
    assert.match(code, /^\d{6}$/);
    assert.equal(daysBetween('', '2026-12-26'), 0);
    assert.match(addDays('', 14), /^\d{4}-\d{2}-\d{2}$/);
  });
});
