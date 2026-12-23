CREATE TABLE project_items (
 project_id BIGINT UNSIGNED NOT NULL,
 item_id BIGINT UNSIGNED NOT NULL,
 sort_order INT UNSIGNED NOT NULL,
 PRIMARY KEY(project_id, item_id),
 INDEX project_item_order(project_id, sort_order),
 FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
 FOREIGN KEY(item_id) REFERENCES mindspace_items(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE project_habits (
 project_id BIGINT UNSIGNED NOT NULL,
 habit_id BIGINT UNSIGNED NOT NULL,
 sort_order INT UNSIGNED NOT NULL,
 PRIMARY KEY(project_id, habit_id),
 INDEX project_habit_order(project_id, sort_order),
 FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
 FOREIGN KEY(habit_id) REFERENCES habits(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
