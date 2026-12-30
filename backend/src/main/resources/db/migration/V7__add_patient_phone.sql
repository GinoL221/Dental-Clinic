-- V7__add_patient_phone.sql
-- Patient phone. Nullable and without backfill: existing patients stay without one until they or
-- administration load it. Requiring it on new registrations is an application rule.

ALTER TABLE patients
    ADD COLUMN phone VARCHAR(30) NULL;
