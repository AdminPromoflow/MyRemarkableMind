CREATE TABLE goal_folders (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 owner_user_id BIGINT UNSIGNED NOT NULL,
 name VARCHAR(190) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX goal_folders_owner(owner_user_id),
 FOREIGN KEY(owner_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE goals
 ADD COLUMN timeframe ENUM('unspecified','daily','weekly','monthly','yearly','decade','custom') NOT NULL DEFAULT 'unspecified',
 ADD COLUMN duration_amount INT UNSIGNED NULL,
 ADD COLUMN duration_unit ENUM('days','weeks','months','years') NULL,
 ADD COLUMN folder_id BIGINT UNSIGNED NULL,
 ADD COLUMN sort_order BIGINT NOT NULL DEFAULT 0,
 ADD INDEX goals_folder_order(owner_user_id,folder_id,sort_order),
 ADD CONSTRAINT goals_folder_fk FOREIGN KEY(folder_id) REFERENCES goal_folders(id) ON DELETE SET NULL;

UPDATE goals SET sort_order=-CAST(id AS SIGNED);
