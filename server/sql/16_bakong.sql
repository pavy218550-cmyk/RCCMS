-- 16: each employee's Bakong account ID (name@bank), used to make a KHQR for paying their salary (shared/khqr.js).
-- Stored encrypted like bank_account (src/lib/fieldcrypt.js), hence the length.
ALTER TABLE employees ADD (bakong_id VARCHAR2(300));
