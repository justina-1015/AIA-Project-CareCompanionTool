-- 補齊 7 間合作藥局的專屬圖片（修正 ph-daan-03 檔名為實際存在的 pharmacy_elder_mobility_aids.jpg）
UPDATE pharmacies SET image_url = '/images/pharmacy_daan_storefront.jpg' WHERE pharmacy_id = 'ph-daan-01';
UPDATE pharmacies SET image_url = '/images/pharmacy_family_care_counter.jpg' WHERE pharmacy_id = 'ph-daan-02';
UPDATE pharmacies SET image_url = '/images/pharmacy_elder_mobility_aids.jpg' WHERE pharmacy_id = 'ph-daan-03';
UPDATE pharmacies SET image_url = '/images/pharmacy_zhongxiao_storefront.jpg' WHERE pharmacy_id = 'ph-daan-04';
UPDATE pharmacies SET image_url = '/images/pharmacy_xinyi_family.jpg' WHERE pharmacy_id = 'ph-xinyi-01';
UPDATE pharmacies SET image_url = '/images/pharmacy_zhongzheng_rehab.jpg' WHERE pharmacy_id = 'ph-zz-01';
UPDATE pharmacies SET image_url = '/images/pharmacy_zhongshan_corner.jpg' WHERE pharmacy_id = 'ph-zs-01';
