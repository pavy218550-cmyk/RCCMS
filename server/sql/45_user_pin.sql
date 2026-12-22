-- A short NUMERIC passcode (4–6 digits, like a phone) that gates turning on Face Login.
-- Stored as a bcrypt hash, separate from the account login password.
ALTER TABLE users ADD pin_hash VARCHAR2(200);
