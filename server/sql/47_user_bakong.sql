-- Every user (any role) can store a personal Bakong account ID and show a receive QR.
ALTER TABLE users ADD (bakong_id VARCHAR2(300));
