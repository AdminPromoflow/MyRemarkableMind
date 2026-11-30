ALTER TABLE life_profiles
 ADD COLUMN profile_kind VARCHAR(12) NOT NULL DEFAULT 'individual',
 ADD CONSTRAINT chk_life_profile_kind CHECK (profile_kind IN ('individual','group'));

CREATE TABLE life_group_members (
 group_profile_id BIGINT UNSIGNED NOT NULL,
 member_profile_id BIGINT UNSIGNED NOT NULL,
 sort_order INT UNSIGNED NOT NULL DEFAULT 0,
 PRIMARY KEY (group_profile_id,member_profile_id),
 FOREIGN KEY (group_profile_id) REFERENCES life_profiles(item_id) ON DELETE CASCADE,
 FOREIGN KEY (member_profile_id) REFERENCES life_profiles(item_id) ON DELETE CASCADE,
 CHECK (group_profile_id <> member_profile_id)
) ENGINE=InnoDB;

ALTER TABLE life_events ADD COLUMN participants_json MEDIUMTEXT NULL;
