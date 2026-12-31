-- V9__add_treatment_catalogue.sql
-- Treatment catalogue: each treatment belongs to one specialty, allows some durations and is
-- performed by the dentists enabled for it. Treatments are deactivated, never deleted. The name is
-- unique within its specialty, without regard to case under the default MySQL collation.

CREATE TABLE treatments (
    id BIGINT NOT NULL AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    specialty_id BIGINT NOT NULL,
    direct_booking BOOLEAN NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    PRIMARY KEY (id),
    CONSTRAINT uk_treatment_specialty_name UNIQUE (specialty_id, name),
    CONSTRAINT fk_treatment_specialty FOREIGN KEY (specialty_id) REFERENCES specialties (id)
) ENGINE=InnoDB;

CREATE TABLE treatment_durations (
    treatment_id BIGINT NOT NULL,
    minutes INT NOT NULL,
    PRIMARY KEY (treatment_id, minutes),
    CONSTRAINT fk_treatment_duration_treatment
        FOREIGN KEY (treatment_id) REFERENCES treatments (id),
    CONSTRAINT chk_treatment_duration CHECK (minutes IN (30, 45, 60, 90))
) ENGINE=InnoDB;

CREATE TABLE dentist_treatment (
    dentist_id BIGINT NOT NULL,
    treatment_id BIGINT NOT NULL,
    PRIMARY KEY (dentist_id, treatment_id),
    CONSTRAINT fk_dentist_treatment_dentist
        FOREIGN KEY (dentist_id) REFERENCES dentists (id),
    CONSTRAINT fk_dentist_treatment_treatment
        FOREIGN KEY (treatment_id) REFERENCES treatments (id)
) ENGINE=InnoDB;
