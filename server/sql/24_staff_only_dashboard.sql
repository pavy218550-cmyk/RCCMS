-- 24: the company dashboard (head-count, project budgets and spending, everyone's attendance) is for managers only.
-- Employees and drivers land on "My page" instead. The Super Admin can still give it back under Users & Permissions.
DELETE FROM role_permissions WHERE role_code IN ('EMPLOYEE','DRIVER') AND perm_key = 'dashboard.view';
