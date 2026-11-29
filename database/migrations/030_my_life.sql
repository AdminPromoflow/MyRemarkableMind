ALTER TABLE mindspace_items
 DROP CONSTRAINT chk_mindspace_item_kind,
 ADD CONSTRAINT chk_mindspace_item_kind CHECK (kind IN ('folder','diagram','spreadsheet','kanban','scrum','habits','notes','files','life','goal'));

CREATE TABLE life_settings (
 user_id BIGINT UNSIGNED PRIMARY KEY,
 catalog_json MEDIUMTEXT NOT NULL,
 version INT UNSIGNED NOT NULL DEFAULT 1,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE life_profiles (
 item_id BIGINT UNSIGNED PRIMARY KEY,
 category_key VARCHAR(64) NOT NULL,
 description TEXT NOT NULL,
 scale_min INT NOT NULL DEFAULT 0,
 scale_max INT NOT NULL DEFAULT 10,
 content_folder_id BIGINT UNSIGNED NULL,
 archived TINYINT NOT NULL DEFAULT 0,
 version INT UNSIGNED NOT NULL DEFAULT 1,
 FOREIGN KEY (item_id) REFERENCES mindspace_items(id) ON DELETE CASCADE,
 FOREIGN KEY (content_folder_id) REFERENCES mindspace_items(id) ON DELETE SET NULL,
 CHECK (scale_min < scale_max),
 CHECK (scale_min >= -1000000 AND scale_max <= 1000000)
) ENGINE=InnoDB;

CREATE TABLE life_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 profile_id BIGINT UNSIGNED NOT NULL,
 client_key CHAR(36) NOT NULL,
 title VARCHAR(190) NOT NULL,
 occurred_on DATE NOT NULL,
 date_precision VARCHAR(8) NOT NULL DEFAULT 'day',
 kind VARCHAR(16) NOT NULL DEFAULT 'experience',
 description TEXT NOT NULL,
 scale_min INT NOT NULL,
 scale_max INT NOT NULL,
 ratings_json MEDIUMTEXT NOT NULL,
 is_shared TINYINT NOT NULL DEFAULT 0,
 version INT UNSIGNED NOT NULL DEFAULT 1,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY life_event_retry (profile_id,client_key),
 INDEX life_event_date (profile_id,occurred_on,id),
 FOREIGN KEY (profile_id) REFERENCES life_profiles(item_id) ON DELETE CASCADE,
 CHECK (date_precision IN ('day','month','year')),
 CHECK (kind IN ('experience','reflection','achievement','plan')),
 CHECK (scale_min < scale_max)
) ENGINE=InnoDB;

CREATE TABLE life_resources (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 profile_id BIGINT UNSIGNED NOT NULL,
 event_id BIGINT UNSIGNED NULL,
 item_id BIGINT UNSIGNED NULL,
 goal_id BIGINT UNSIGNED NULL,
 client_key CHAR(36) NOT NULL,
 saved_name VARCHAR(190) NOT NULL,
 is_shared TINYINT NOT NULL DEFAULT 0,
 UNIQUE KEY life_resource_retry (profile_id,client_key),
 INDEX life_resource_item (item_id),
 FOREIGN KEY (profile_id) REFERENCES life_profiles(item_id) ON DELETE CASCADE,
 FOREIGN KEY (event_id) REFERENCES life_events(id) ON DELETE SET NULL,
 FOREIGN KEY (item_id) REFERENCES mindspace_items(id) ON DELETE SET NULL,
 FOREIGN KEY (goal_id) REFERENCES goals(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE life_managed_items (
 item_id BIGINT UNSIGNED PRIMARY KEY,
 FOREIGN KEY (item_id) REFERENCES mindspace_items(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE life_shares (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 profile_id BIGINT UNSIGNED NOT NULL,
 recipient_email VARCHAR(190) NOT NULL,
 status VARCHAR(12) NOT NULL DEFAULT 'pending',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY life_share_recipient (profile_id,recipient_email),
 FOREIGN KEY (profile_id) REFERENCES life_profiles(item_id) ON DELETE CASCADE,
 CHECK (status IN ('pending','accepted','declined','revoked'))
) ENGINE=InnoDB;

CREATE TABLE life_comments (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 event_id BIGINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 body TEXT NOT NULL,
 version INT UNSIGNED NOT NULL DEFAULT 1,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (event_id) REFERENCES life_events(id) ON DELETE CASCADE,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
