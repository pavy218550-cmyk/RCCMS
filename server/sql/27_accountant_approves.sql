-- Accountant approves loans and expenses again (accounting work); payroll and income final approval stay with the Super Admin.
DELETE FROM role_permissions WHERE role_code = 'ACCOUNTANT';
UPDATE roles SET perms_initialized = 'N' WHERE code = 'ACCOUNTANT';
