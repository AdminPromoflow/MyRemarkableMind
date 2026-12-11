CREATE TABLE habit_exceptions (
 habit_id BIGINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 settings JSON NOT NULL,
 PRIMARY KEY(habit_id,user_id),
 INDEX user_exceptions(user_id),
 FOREIGN KEY(habit_id) REFERENCES habits(id) ON DELETE CASCADE,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
