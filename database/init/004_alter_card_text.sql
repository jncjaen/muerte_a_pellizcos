-- Widen prompt and fill card text columns to avoid Data too long (ERROR 1406)
ALTER TABLE cards_prompt MODIFY COLUMN text TEXT NOT NULL;
ALTER TABLE cards_fill MODIFY COLUMN text TEXT NOT NULL;
-- Ensure rounds.state includes 'void' if not already migrated
ALTER TABLE rounds MODIFY COLUMN state ENUM('waiting','submitting','judging','revealed','ended','void') NOT NULL DEFAULT 'waiting';
