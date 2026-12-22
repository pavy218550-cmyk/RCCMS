-- 50: a clear pay-out date set at approval, so the foreman and crew know when to come for the cash.
ALTER TABLE crew_payouts ADD (pay_date DATE);
