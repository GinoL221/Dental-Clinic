ALTER TABLE appointments ADD COLUMN treatment_id BIGINT NULL;
ALTER TABLE appointments ADD COLUMN treatment_name VARCHAR(100) NULL;
ALTER TABLE appointments ADD CONSTRAINT fk_appointment_treatment FOREIGN KEY (treatment_id) REFERENCES treatments (id);
