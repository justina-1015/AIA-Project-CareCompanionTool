-- 好家在 CareCompanion — 優惠券防重複領取部分唯一索引 (care-companion-commerce-db)
-- 確保同一位使用者在同一間合作藥局同時最多只有 1 張 ACTIVE 優惠券，防止併發雙領。

CREATE UNIQUE INDEX IF NOT EXISTS uq_coupon_owner_pharmacy_active
  ON coupon_attributions (owner_user_id, pharmacy_id)
  WHERE owner_user_id IS NOT NULL AND status = 'ACTIVE';

-- 補充核銷狀態索引以加速 COUNT(*) 與過期查詢
CREATE INDEX IF NOT EXISTS idx_coupon_attributions_pharmacy_status
  ON coupon_attributions (pharmacy_id, status);
