-- 43: paying out an approved loan ("បើកលុយ"). The accountant scans the worker's ID card to confirm who is
-- standing there, sees how much was borrowed and how much is still owed, then sends the money by Bakong KHQR
-- (or hands cash) and records when, by whom, how, and the bank's transaction reference.
ALTER TABLE employee_loans ADD (
  disbursed_at    TIMESTAMP WITH TIME ZONE,
  disbursed_by    VARCHAR2(32),
  disburse_method VARCHAR2(10) CHECK (disburse_method IN ('CASH','KHQR')),
  disburse_ref    VARCHAR2(64)
);
