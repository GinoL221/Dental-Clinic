-- V6__add_receptionist_role.sql
-- Add the RECEPTIONIST role. A receptionist is a base 'User' row, like ADMIN.
-- MySQL-only by design (Flyway runs in the `prod` profile); the statements also run on H2
-- MODE=MySQL, which the migration tests use.
-- MySQL DDL is not transactional, so the order keeps a role/user_type CHECK in force at every step:
-- the new rule is added under a temporary name before the old one is dropped. If a statement fails,
-- inspect the constraints, finish or undo the remaining steps by hand and run `flyway repair`.

-- The V4 CHECK is still in force here, so no row can use the new value yet.
ALTER TABLE users
    MODIFY COLUMN role ENUM('ADMIN', 'DENTIST', 'PATIENT', 'RECEPTIONIST') NOT NULL;

ALTER TABLE users
    ADD CONSTRAINT chk_user_role_matches_user_type_v6 CHECK (
        (user_type = 'User' AND role IN ('ADMIN', 'RECEPTIONIST'))
        OR (user_type = 'Patient' AND role = 'PATIENT')
        OR (user_type = 'Dentist' AND role = 'DENTIST'));

ALTER TABLE users
    DROP CONSTRAINT chk_user_role_matches_user_type;

ALTER TABLE users
    ADD CONSTRAINT chk_user_role_matches_user_type CHECK (
        (user_type = 'User' AND role IN ('ADMIN', 'RECEPTIONIST'))
        OR (user_type = 'Patient' AND role = 'PATIENT')
        OR (user_type = 'Dentist' AND role = 'DENTIST'));

ALTER TABLE users
    DROP CONSTRAINT chk_user_role_matches_user_type_v6;
