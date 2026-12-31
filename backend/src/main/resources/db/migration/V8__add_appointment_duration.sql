-- V8__add_appointment_duration.sql
-- Stored appointment duration. Existing rows become 30 minutes. The default lets an older binary
-- keep inserting, but it ignores longer durations: rollback is unsafe once one is above 30.
-- Two statements because H2 MODE=MySQL, used by the migration tests, rejects a combined ALTER.

ALTER TABLE appointments
    ADD COLUMN duration_minutes INT NOT NULL DEFAULT 30;

ALTER TABLE appointments
    ADD CONSTRAINT chk_appointment_duration CHECK (duration_minutes IN (30, 45, 60, 90));
