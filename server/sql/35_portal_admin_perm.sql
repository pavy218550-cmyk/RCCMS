-- 35: Fix-up — grant the customer-portal permissions to the ADMIN role.
-- On a database upgraded in steps, the portal.* permission keys were catalogued (perm_catalog) before they
-- were added to the ADMIN factory defaults, so the one-time seeder skipped them. Fresh installs seed them
-- correctly; this repairs an existing database. SUPER_ADMIN always has every permission in code, so it needs
-- no row here.
INSERT INTO role_permissions (role_code, perm_key)
SELECT 'ADMIN', 'portal.view' FROM dual
 WHERE EXISTS (SELECT 1 FROM roles WHERE code = 'ADMIN')
   AND NOT EXISTS (SELECT 1 FROM role_permissions WHERE role_code = 'ADMIN' AND perm_key = 'portal.view');
INSERT INTO role_permissions (role_code, perm_key)
SELECT 'ADMIN', 'portal.edit' FROM dual
 WHERE EXISTS (SELECT 1 FROM roles WHERE code = 'ADMIN')
   AND NOT EXISTS (SELECT 1 FROM role_permissions WHERE role_code = 'ADMIN' AND perm_key = 'portal.edit');
