import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBetweenVisitWindow,
  filterRecordsInPeriod,
  formatPeriodSummaryPlainText,
  normalizePeriodSummaryPayload,
} from './period-summary';
import { createSeedData } from './seed-data';
import { addDays, getTodayDateStr } from './nhi-calculator';

describe('Between-visit period summary helpers', () => {
  it('uses latest completed visit date to today when historical visit exists', () => {
    const seed = createSeedData();
    const today = getTodayDateStr();
    const expectedStart = addDays(today, -28);
    const windowInfo = computeBetweenVisitWindow(
      seed.visits,
      'caree-grandma',
      today
    );

    assert.equal(windowInfo.hasCompletedVisit, true);
    assert.equal(windowInfo.periodStart, expectedStart);
    assert.equal(windowInfo.periodEnd, today);
    assert.equal(
      windowInfo.headerRangeLabel,
      `${expectedStart.replaceAll('-', '/')} 至今`
    );
  });

  it('falls back to last 30 days when no completed visit exists', () => {
    const windowInfo = computeBetweenVisitWindow([], 'caree-grandma', '2026-12-12');
    assert.equal(windowInfo.hasCompletedVisit, false);
    assert.equal(windowInfo.periodStart, '2026-11-12');
    assert.equal(windowInfo.periodEnd, '2026-12-12');
    assert.equal(windowInfo.headerRangeLabel, '近 30 天未看診期間');
  });

  it('filters observations strictly within [periodStart, periodEnd] in chronological order', () => {
    const seed = createSeedData();
    const today = getTodayDateStr();
    const filtered = filterRecordsInPeriod(
      seed.observations,
      'caree-grandma',
      addDays(today, -28),
      today
    );
    assert.equal(filtered.length, 3);
    assert.equal(filtered[0].authorName, '林志豪');
    assert.equal(filtered[1].authorName, '陳美玲');
    assert.equal(filtered[2].authorName, '林阿嬤');
  });

  it('normalizes summary arrays into Traditional Chinese and formats clean shareable plain text', () => {
    const summary = normalizePeriodSummaryPayload({
      healthTrends: ['12/12 早起头晕，血压 146/85 mmHg'],
      medicationAndLifestyle: ['12/11 晚餐后按时服药并散步 20 分钟'],
      suggestedQuestions: [
        '近期早起头晕是否需要调整降血压药剂量？',
        '日常血压量测频率建议为何？',
        '是否需注意其他居家安全？',
        '多余第四题应截断',
      ],
    });

    assert.equal(summary.suggestedQuestions.length, 3);
    assert.match(summary.healthTrends[0], /頭暈/);
    assert.match(summary.healthTrends[0], /血壓/);

    const plainText = formatPeriodSummaryPlainText({
      careeName: '林阿嬤',
      periodStart: '2026-11-14',
      periodEnd: '2026-12-12',
      hasCompletedVisit: true,
      recordCount: 3,
      summary,
    });
    assert.match(plainText, /【林阿嬤 未看診期間狀態整理】/);
    assert.match(plainText, /2026\/11\/14 ～ 2026\/12\/12（共 3 筆日常紀錄）/);
    assert.match(plainText, /一、身體狀況與量測趨勢/);
    assert.match(plainText, /二、用藥與生活作息/);
    assert.match(plainText, /三、建議回診可詢問醫師的重點/);
    assert.match(plainText, /※ AI 輔助整理日常紀錄，不構成醫療診斷，請以醫師指示為準/);
  });
});
