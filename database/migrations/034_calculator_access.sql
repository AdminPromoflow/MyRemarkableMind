CREATE TABLE IF NOT EXISTS calculator_access (
 user_id BIGINT UNSIGNED PRIMARY KEY,
 code_hash VARCHAR(255) NOT NULL,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS calculator_devices (
 token_hash CHAR(64) PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 expires_at DATETIME NOT NULL,
 INDEX calculator_device_user(user_id),
 FOREIGN KEY(user_id) REFERENCES calculator_access(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
