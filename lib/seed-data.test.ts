import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSeedData, SEED_CAREGIVERS } from './seed-data';
import { TEST_PERSONAS } from './test-personas';
import { STORAGE_KEY, LEGACY_STORAGE_KEYS } from './storage';
import { getAllPartnerPharmacies } from './pharmacy-commerce-db';
import {
  estimateDistanceMeters,
  estimateHomeMapCoords,
  getRefillPeriodVisualState,
} from './calendar-utils';
import { calculateAgeFromBirthDate, getTodayDateStr } from './nhi-calculator';

describe('好家在！豪門陪病風雲 — 5 位劇本角色與林阿嬤預設資料', () => {
  it('contains exactly 5 built-in personas (4 Lin family members + 1 pharmacist)', () => {
    assert.equal(TEST_PERSONAS.length, 5);
    assert.deepEqual(
      TEST_PERSONAS.map((p) => p.name),
      ['林雅婷', '林志豪', '陳美玲', '林阿嬤', '秀秀藥師']
    );
    // Default logged-in persona is 林雅婷
    assert.equal(TEST_PERSONAS[0].name, '林雅婷');
    assert.equal(TEST_PERSONAS[0].portalRole, 'FAMILY');
    // 林阿嬤 defaults to Elder Mode ON
    assert.equal(TEST_PERSONAS[3].name, '林阿嬤');
    assert.equal(TEST_PERSONAS[3].defaultElderMode, true);
    // 秀秀藥師 enters B2B pharmacy portal
    assert.equal(TEST_PERSONAS[4].name, '秀秀藥師');
    assert.equal(TEST_PERSONAS[4].portalRole, 'PHARMACY_PARTNER');
    assert.equal(TEST_PERSONAS[4].linkedPharmacyId, 'ph-daan-01');
  });

  it('has 4 family caregivers plus 1 partner pharmacist in SEED_CAREGIVERS', () => {
    const familyMembers = SEED_CAREGIVERS.filter(
      (c) => c.role !== 'PHARMACY_PARTNER'
    );
    assert.deepEqual(
      familyMembers.map((c) => c.displayName),
      ['林雅婷', '林志豪', '陳美玲', '林阿嬤']
    );
    const grandma = familyMembers.find((c) => c.displayName === '林阿嬤');
    assert.equal(grandma?.role, 'SELF_CAREE');
    assert.equal(grandma?.linkedCareeId, 'caree-grandma');
  });

  it('seeds exactly 1 caree (林阿嬤, 71yo female) with Penicillin allergy, hypertension history, and pending draft by 林雅婷', () => {
    const seed = createSeedData();
    assert.equal(seed.carees.length, 1);
    const grandma = seed.carees[0];
    assert.equal(grandma.nickname, '林阿嬤');
    assert.equal(grandma.generalDemographics.gender, 'FEMALE');
    assert.equal(
      grandma.generalDemographics.address,
      '台北市大安區仁愛路四段 128 號 5 樓'
    );
    assert.equal(
      calculateAgeFromBirthDate(
        grandma.generalDemographics.birthDate,
        grandma.generalDemographics.birthYear,
        '2026-12-12'
      ),
      71
    );
    assert.match(
      grandma.selfReportedProfile.drugAllergies ?? '',
      /盤尼西林類抗生素/
    );
    assert.match(
      grandma.selfReportedProfile.medicalHistory ?? '',
      /高血壓.*台大醫院心臟內科/
    );
    assert.equal(
      grandma.selfReportedProfile.confirmationStatus,
      'PENDING_CONFIRMATION'
    );
    assert.equal(grandma.selfReportedProfile.lastModifiedByName, '林雅婷');
    assert.match(
      grandma.selfReportedProfile.pendingDraft?.medicalHistory ?? '',
      /姿勢性頭暈/
    );
  });

  it('seeds baseline visits plus 5 demo visits around 2027-01-06', () => {
    const seed = createSeedData();
    assert.equal(seed.visits.length, 8);

    const demoCardio = seed.visits.find(
      (v) => v.visitId === 'visit-demo-20270106-cardio'
    );
    assert.ok(demoCardio);
    assert.equal(demoCardio.scheduledDate, '2027-01-06');
    assert.equal(demoCardio.status, 'READY_FOR_VISIT');
    assert.equal(demoCardio.doctorQuestions.length, 3);

    const todayVisit = seed.visits.find((v) => v.visitId === 'visit-grandma-next');
    assert.ok(todayVisit);
    assert.equal(todayVisit.status, 'SCHEDULED');
    assert.equal(todayVisit.hospitalName, '台大醫院');
    assert.equal(todayVisit.department, '心臟內科');
    assert.equal(todayVisit.timeSlot, 'MORNING');
    assert.equal(todayVisit.assignedCompanionName, '林志豪');
    assert.equal(todayVisit.doctorQuestions.length, 2);

    const futureVisit = seed.visits.find((v) => v.visitId === 'visit-grandma-future');
    assert.ok(futureVisit);
    assert.equal(futureVisit.status, 'SCHEDULED');
    assert.equal(futureVisit.department, '骨科');
    assert.equal(futureVisit.assignedCompanionName, '林雅婷');

    const past = seed.visits.find((v) => v.visitId === 'visit-grandma-past');
    assert.ok(past);
    assert.equal(past.assignedCompanionName, '林雅婷');
    assert.equal(past.postVisitSummary?.publishStatus, 'PUBLISHED');
  });

  it('seeds 3 chronic prescriptions (BP 28d x 3 + Bone 28d x 2 + Demo lipid 28d x 3)', () => {
    const seed = createSeedData();
    const today = getTodayDateStr();
    assert.equal(seed.prescriptions.length, 3);

    const [bpRx, boneRx] = seed.prescriptions;
    assert.equal(bpRx.daysSupplyPerRefill, 28);
    assert.equal(bpRx.totalRefills, 3);
    assert.equal(bpRx.selectedPharmacyId, 'ph-daan-01');
    const [r1, r2, r3] = bpRx.refills;
    assert.equal(r1.status, 'COMPLETED');
    assert.equal(r1.fulfilledByDisplayName, '陳美玲');
    assert.equal(getRefillPeriodVisualState(r1, today), 'completed');
    assert.equal(r2.status, 'PENDING');
    assert.equal(getRefillPeriodVisualState(r2, today), 'available');
    assert.equal(r3.status, 'PENDING');
    assert.equal(getRefillPeriodVisualState(r3, today), 'scheduled');

    assert.equal(boneRx.totalRefills, 2);
    assert.equal(boneRx.hospitalOrClinic, '台大醫院 骨科');
    assert.equal(boneRx.selectedPharmacyId, 'ph-daan-01');
    assert.equal(boneRx.refills[0].status, 'COMPLETED');
    assert.equal(boneRx.refills[0].fulfilledByDisplayName, '林雅婷');
    assert.equal(getRefillPeriodVisualState(boneRx.refills[1], today), 'available');
  });

  it('seeds 7 daily observations, 7 family notifications (5 unread), and 1 active + 1 historical redeemed voucher', () => {
    const seed = createSeedData();
    assert.equal(seed.observations.length, 7);
    assert.equal(seed.observations[0].authorName, '林阿嬤');
    assert.equal(seed.observations[0].inputType, 'VOICE_STT');
    assert.match(seed.observations[0].content, /146\/85/);
    assert.equal(seed.observations[1].authorName, '陳美玲');
    assert.match(seed.observations[1].content, /散步 20 分鐘/);
    assert.equal(seed.observations[2].authorName, '林志豪');
    assert.match(seed.observations[2].content, /分藥盒/);

    assert.equal(seed.notifications.length, 7);
    assert.equal(seed.notifications.filter((n) => !n.read).length, 5);

    assert.equal(seed.claimedCoupons.length, 2);
    assert.equal(seed.claimedCoupons[0].ownerUserId, 'cg-yating');
    assert.equal(seed.claimedCoupons[0].couponCode, 'CARE-DAAN-8821');
    assert.equal(seed.claimedCoupons[0].offerHeadline, '大字體分藥盒折價 50 元');
    assert.equal(seed.claimedCoupons[0].status, 'ACTIVE');
    assert.equal(seed.claimedCoupons[1].couponCode, 'CARE-DAAN-6108');
    assert.equal(seed.claimedCoupons[1].offerHeadline, '長者防滑室內拖折價 60 元');
    assert.equal(seed.claimedCoupons[1].status, 'REDEEMED');
  });

  it('seeds 17 Taipei partner pharmacies starting with 安康鄰里社區藥局 (170m) and 仁愛康健社區藥局 (420m)', () => {
    const pharmacies = getAllPartnerPharmacies();
    assert.equal(pharmacies.length, 17);
    const [ankang, renai] = pharmacies;
    assert.equal(ankang.name, '安康鄰里社區藥局（大安仁愛店）');
    assert.equal(ankang.offerHeadline, '大字體分藥盒折價 50 元');
    assert.equal(renai.name, '仁愛康健社區藥局（大安信義店）');
    assert.equal(renai.offerHeadline, '浴室防滑墊折價 80 元');
    assert.ok(ankang.mapCoords && renai.mapCoords);

    const home = estimateHomeMapCoords(
      '台北市大安區仁愛路四段 128 號 5 樓',
      '台北市大安區'
    );
    const distAnkang = estimateDistanceMeters(home, ankang.mapCoords);
    assert.equal(distAnkang.meters, 170);
    assert.equal(distAnkang.walkMinutes, 2);

    const distRenai = estimateDistanceMeters(home, renai.mapCoords);
    assert.equal(distRenai.meters, 420);
  });

  it('upgrades localStorage cache key to v14 and retires v13', () => {
    assert.equal(STORAGE_KEY, 'carecompanion_app_state_v14');
    assert.ok(LEGACY_STORAGE_KEYS.includes('carecompanion_app_state_v13'));
  });
});
