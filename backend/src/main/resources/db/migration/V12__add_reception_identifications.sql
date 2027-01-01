CREATE TABLE reception_identifications (
    id BIGINT NOT NULL AUTO_INCREMENT,
    account_id BIGINT NOT NULL,
    patient_id BIGINT NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    INDEX idx_reception_identification_account_patient (account_id, patient_id)
) ENGINE=InnoDB;
