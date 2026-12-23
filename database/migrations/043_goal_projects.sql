CREATE TABLE projects (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 owner_user_id BIGINT UNSIGNED NOT NULL,
 name VARCHAR(190) NOT NULL,
 INDEX projects_owner(owner_user_id, id),
 FOREIGN KEY(owner_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE project_goals (
 project_id BIGINT UNSIGNED NOT NULL,
 goal_id BIGINT UNSIGNED NOT NULL,
 sort_order INT UNSIGNED NOT NULL,
 PRIMARY KEY(project_id, goal_id),
 INDEX project_goal_order(project_id, sort_order),
 FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
 FOREIGN KEY(goal_id) REFERENCES goals(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
