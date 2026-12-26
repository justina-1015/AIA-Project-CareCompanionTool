-- 統一服務代碼命名（PARENT_CHILD_FRIENDLY -> FAMILY_CHILD_FRIENDLY）以符合 lib/types.ts PharmacyServiceCode
-- 並修正 0005 中的異體字（軽量 -> 輕量）
UPDATE pharmacies
SET services_json = REPLACE(services_json, 'PARENT_CHILD_FRIENDLY', 'FAMILY_CHILD_FRIENDLY'),
    updated_at = datetime('now')
WHERE services_json LIKE '%PARENT_CHILD_FRIENDLY%';

UPDATE pharmacy_knowledge_docs
SET title = REPLACE(title, '軽量', '輕量'),
    content = REPLACE(content, '軽量', '輕量'),
    price_or_offer_note = REPLACE(price_or_offer_note, '軽量', '輕量'),
    updated_at = datetime('now')
WHERE title LIKE '%軽量%' OR content LIKE '%軽量%' OR price_or_offer_note LIKE '%軽量%';
