-- The first category stays on calendar_tasks for existing activities and clients.
CREATE TABLE calendar_task_extra_categories (
 task_id BIGINT UNSIGNED NOT NULL,
 category_id BIGINT UNSIGNED NOT NULL,
 sort_order INT UNSIGNED NOT NULL,
 PRIMARY KEY (task_id,category_id),
 FOREIGN KEY (task_id) REFERENCES calendar_tasks(id) ON DELETE CASCADE,
 FOREIGN KEY (category_id) REFERENCES habit_categories(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE calendar_task_relationships (
 task_id BIGINT UNSIGNED NOT NULL,
 profile_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY (task_id,profile_id),
 FOREIGN KEY (task_id) REFERENCES calendar_tasks(id) ON DELETE CASCADE,
 FOREIGN KEY (profile_id) REFERENCES life_profiles(item_id) ON DELETE CASCADE
) ENGINE=InnoDB;
