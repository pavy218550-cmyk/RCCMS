-- Roles: each role gets only its own job (separation of duties) — see server/src/lib/permissions.js.
-- The built-in roles are reset to the new defaults; the server fills them in at start-up
-- (perms_initialized = 'N'). Custom roles made in the app are not touched.
DELETE FROM role_permissions WHERE role_code IN ('ADMIN','HR','ACCOUNTANT','PM','EMPLOYEE','DRIVER');
UPDATE roles SET perms_initialized = 'N' WHERE code IN ('ADMIN','HR','ACCOUNTANT','PM','EMPLOYEE','DRIVER');
