CREATE TABLE activity_picker_usage (
 user_id BIGINT UNSIGNED NOT NULL,
 picker ENUM('category','goal','relationship') NOT NULL,
 option_id BIGINT UNSIGNED NOT NULL,
 uses_count INT UNSIGNED NOT NULL,
 last_used_at DATETIME(6) NOT NULL,
 PRIMARY KEY (user_id,picker,option_id),
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Existing assignments predate usage tracking. Use their creation dates as a starting point.
INSERT INTO activity_picker_usage(user_id,picker,option_id,uses_count,last_used_at)
SELECT user_id,picker,option_id,COUNT(*),MAX(used_at) FROM (
 SELECT owner_user_id AS user_id,'category' AS picker,category_id AS option_id,created_at AS used_at
 FROM calendar_tasks WHERE category_id IS NOT NULL
 UNION ALL
 SELECT t.owner_user_id,'category',x.category_id,t.created_at FROM calendar_task_extra_categories x JOIN calendar_tasks t ON t.id=x.task_id
 UNION ALL
 SELECT owner_user_id,'category',category_id,created_at FROM habits
 UNION ALL
 SELECT t.owner_user_id,'relationship',r.profile_id,t.created_at FROM calendar_task_relationships r JOIN calendar_tasks t ON t.id=r.task_id
 UNION ALL
 SELECT g.owner_user_id,'goal',l.goal_id,t.created_at FROM goal_tasks l JOIN goals g ON g.id=l.goal_id JOIN calendar_tasks t ON t.id=l.task_id
 WHERE t.source_item_id IS NULL
 UNION ALL
 SELECT g.owner_user_id,'goal',l.goal_id,h.created_at FROM goal_habits l JOIN goals g ON g.id=l.goal_id JOIN habits h ON h.id=l.habit_id
 WHERE h.source_item_id IS NULL
 UNION ALL
 SELECT g.owner_user_id,'goal',l.goal_id,i.updated_at FROM goal_cards l JOIN goals g ON g.id=l.goal_id JOIN mindspace_items i ON i.id=l.item_id
) AS assignments GROUP BY user_id,picker,option_id;
