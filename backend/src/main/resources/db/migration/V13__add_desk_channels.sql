-- How the patient asked reception for the change. Existing events keep their value.
ALTER TABLE appointment_events
    MODIFY COLUMN channel ENUM('ONLINE', 'PHONE', 'COUNTER') NULL;
