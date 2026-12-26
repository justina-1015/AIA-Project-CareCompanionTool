import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { classifyGeminiErrorStatus } from './gemini';
import { sanitizeTrimmedText, checkRateLimit } from './api-utils';
import { generateSixDigitLinkCode, addDays, daysBetween } from './nhi-calculator';

describe('Stress-test hardening helpers (main)', () => {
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

  it('generates 6-digit numeric link codes and guards invalid dates against NaN', () => {
    const code = generateSixDigitLinkCode();
    assert.match(code, /^\d{6}$/);
    assert.equal(daysBetween('', '2026-12-26'), 0);
    assert.match(addDays('', 14), /^\d{4}-\d{2}-\d{2}$/);
  });
});
