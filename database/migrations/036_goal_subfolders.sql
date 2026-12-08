ALTER TABLE goal_folders
 ADD COLUMN parent_id BIGINT UNSIGNED NULL,
 ADD INDEX goal_folders_parent_order(owner_user_id,parent_id,sort_order),
 ADD CONSTRAINT goal_folders_parent_fk FOREIGN KEY(parent_id) REFERENCES goal_folders(id) ON DELETE SET NULL;
