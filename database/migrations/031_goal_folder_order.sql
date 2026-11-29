ALTER TABLE goal_folders
 ADD COLUMN sort_order BIGINT NOT NULL DEFAULT 0,
 ADD INDEX goal_folders_order(owner_user_id,sort_order);
