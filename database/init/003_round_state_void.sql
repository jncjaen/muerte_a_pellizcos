ALTER TABLE rounds MODIFY state ENUM('waiting','submitting','judging','revealed','ended','void') NOT NULL DEFAULT 'waiting';
