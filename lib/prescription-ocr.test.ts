import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PRESCRIPTION_OCR_IMAGES,
  mergeSelectedPhotos,
  normalizeExtractedPrescription,
  normalizeImageMimeType,
  normalizePrescriptionIssueDate,
  parseOcrRequestImagesFromJson,
} from './prescription-ocr';

describe('Multi-photo prescription OCR helpers', () => {
  it('parses both legacy single-image JSON and multi-image JSON payloads up to max limit', () => {
    const single = parseOcrRequestImagesFromJson({
      imageBase64: 'data:image/jpeg;base64,AAA111',
      mimeType: 'image/jpg; charset=utf-8',
    });
    assert.equal(single.length, 1);
    assert.equal(single[0].imageBase64, 'AAA111');
    assert.equal(single[0].mimeType, 'image/jpeg');

    const multi = parseOcrRequestImagesFromJson({
      images: [
        { imageBase64: 'IMG1', mimeType: 'image/jpeg' },
        { imageBase64: 'IMG2', mimeType: 'image/png' },
        { imageBase64: 'IMG3', mimeType: 'image/webp' },
        { imageBase64: 'BAD', mimeType: 'application/pdf' },
        { imageBase64: 'IMG4', mimeType: 'image/jpeg' },
        { imageBase64: 'IMG5', mimeType: 'image/jpeg' },
        { imageBase64: 'IMG6_OVER_CAP', mimeType: 'image/jpeg' },
      ],
    });
    assert.equal(multi.length, MAX_PRESCRIPTION_OCR_IMAGES);
    assert.deepEqual(
      multi.map((m) => m.imageBase64),
      ['IMG1', 'IMG2', 'IMG3', 'IMG4', 'IMG5']
    );
  });

  it('normalizes image MIME types and converts ROC dates to Gregorian YYYY-MM-DD', () => {
    assert.equal(normalizeImageMimeType('image/jpg'), 'image/jpeg');
    assert.equal(normalizeImageMimeType('image/png; charset=binary'), 'image/png');
    assert.equal(normalizePrescriptionIssueDate('2026-12-12'), '2026-12-12');
    assert.equal(normalizePrescriptionIssueDate('115/12/05'), '2026-12-05');
    assert.equal(normalizePrescriptionIssueDate('115年3月9日'), '2026-03-09');
    assert.equal(normalizePrescriptionIssueDate('invalid'), '');
  });

  it('normalizes extracted prescription fields into zh-TW with safe defaults', () => {
    const extracted = normalizeExtractedPrescription({
      title: '高血压慢性病连续处方笺',
      hospitalOrClinic: '台大医院 心脏内科',
      issueDate: '115/11/22',
      daysSupplyPerRefill: 30,
      totalRefills: 3,
      isChronicContinuous: true,
    });
    assert.equal(extracted.title, '高血壓慢性病連續處方箋');
    assert.equal(extracted.hospitalOrClinic, '臺大醫院 心臟內科');
    assert.equal(extracted.issueDate, '2026-11-22');
    assert.equal(extracted.daysSupplyPerRefill, 30);
    assert.equal(extracted.totalRefills, 3);
    assert.equal(extracted.isChronicContinuous, true);
  });

  it('accumulates uploaded photos cleanly and caps at 5 photos', () => {
    const step1 = mergeSelectedPhotos(['p1', 'p2'], ['p3', 'p4'], 5);
    assert.deepEqual(step1.next, ['p1', 'p2', 'p3', 'p4']);
    assert.equal(step1.addedCount, 2);
    assert.equal(step1.truncatedCount, 0);

    const step2 = mergeSelectedPhotos(step1.next, ['p5', 'p6', 'p7'], 5);
    assert.deepEqual(step2.next, ['p1', 'p2', 'p3', 'p4', 'p5']);
    assert.equal(step2.addedCount, 1);
    assert.equal(step2.truncatedCount, 2);
  });
});
