ALTER TABLE user_settings
 ADD COLUMN session_timeout_minutes INT UNSIGNED NOT NULL DEFAULT 1440,
 ADD CONSTRAINT session_timeout_range CHECK (session_timeout_minutes <= 10080);

CREATE TABLE persistent_logins (
 token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 auth_version INT NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
