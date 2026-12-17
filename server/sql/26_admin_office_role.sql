-- Admin becomes the office administrator (logins, notices, people records read-only); money and sites are not theirs.
-- Final approval of money moves to the Super Admin (director). Built-in roles reset to the defaults in permissions.js.
DELETE FROM role_permissions WHERE role_code IN ('ADMIN','ACCOUNTANT');
UPDATE roles SET perms_initialized = 'N' WHERE code IN ('ADMIN','ACCOUNTANT');
