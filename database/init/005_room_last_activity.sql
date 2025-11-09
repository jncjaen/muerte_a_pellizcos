ALTER TABLE rooms ADD COLUMN last_activity TIMESTAMP NULL DEFAULT NULL;
UPDATE rooms SET last_activity = created_at WHERE last_activity IS NULL;
