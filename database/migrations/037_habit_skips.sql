ALTER TABLE habit_completions ADD COLUMN skipped TINYINT(1) NOT NULL DEFAULT 0 CHECK (skipped IN (0,1));
