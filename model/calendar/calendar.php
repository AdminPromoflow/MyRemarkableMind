<?php
declare(strict_types=1);

final class CalendarModel extends BaseModel
{
    public function data(): array
    {
        // Keep an older installation readable until its migration is applied.
        if (!$this->db->one("SELECT version FROM schema_migrations WHERE version='018_daily_planner.sql'")) return ['tasks'=>[], 'completions'=>[]];
        $tasks = $this->db->all('SELECT * FROM calendar_tasks WHERE owner_user_id=? ORDER BY start_date,scheduled_time,id', [$this->uid()]);
        foreach ($tasks as &$task) { $task['schedule_days'] = json_decode($task['schedule_days'], true); $task['recurrence_rule'] = Schedule::rule($task); }
        $orders = $orderTimes = [];
        if ($this->db->one("SELECT version FROM schema_migrations WHERE version='023_planner_day_order.sql'")) {
            foreach ($this->db->all('SELECT planned_on,entry_order FROM calendar_day_orders WHERE user_id=?', [$this->uid()]) as $row) {
                // Older rows contain only the ordered list of activity keys.
                $saved = json_decode($row['entry_order'], true);
                $orders[$row['planned_on']] = $saved['order'] ?? $saved;
                if (isset($saved['times'])) $orderTimes[$row['planned_on']] = $saved['times'];
            }
        }
        return ['tasks'=>$tasks, 'orders'=>(object) $orders, 'order_times'=>(object) $orderTimes, 'completions'=>$this->db->all('SELECT c.task_id,c.completed_on FROM calendar_task_completions c JOIN calendar_tasks t ON t.id=c.task_id WHERE t.owner_user_id=?', [$this->uid()])];
    }

    public function saveOrder(array $d): array
    {
        $date = Validate::date($d['date'] ?? '');
        $order = $d['order'] ?? null;
        if (!is_array($order) || !array_is_list($order) || count($order) > 3000) fail('error_validation');
        $allowed = [];
        foreach ($this->db->all('SELECT * FROM calendar_tasks WHERE owner_user_id=?', [$this->uid()]) as $task) {
            if (Schedule::occurs($task, $date)) $allowed['task:'.$task['id']] = $task['scheduled_time'] ?? $task['end_time'] ?? '';
        }
        foreach ((new Habits($this->db, $this->user))->list() as $habit) {
            if ($habit['status'] === 'active' && $habit['permission'] !== 'viewer' && Schedule::occurs($habit, $date)) $allowed['habit:'.$habit['id']] = $habit['scheduled_time'] ?? $habit['end_time'] ?? '';
        }
        $seen = [];
        foreach ($order as $key) {
            if (!is_string($key) || !preg_match('/^(task|habit):[1-9][0-9]*$/D', $key) || isset($seen[$key])) fail('error_validation');
            if (!isset($allowed[$key])) fail('error_not_found', 404);
            $seen[$key] = true;
        }
        // A manual placement applies to the schedule at the time of the move.
        $times = array_map(static fn($key) => substr($allowed[$key], 0, 5), $order);
        $this->db->run('INSERT INTO calendar_day_orders(user_id,planned_on,entry_order) VALUES (?,?,?) ON DUPLICATE KEY UPDATE entry_order=VALUES(entry_order)', [$this->uid(), $date, json_encode(['order'=>$order, 'times'=>$times], JSON_THROW_ON_ERROR)]);
        return ['date'=>$date, 'order'=>$order];
    }

    private function task(int $id): array
    {
        return $this->db->one('SELECT * FROM calendar_tasks WHERE id=? AND owner_user_id=? FOR UPDATE', [$id, $this->uid()]) ?? fail('error_not_found', 404);
    }

    public function save(array $d): array
    {
        $source = $this->source($d);
        $kind = Validate::choice($d['kind'] ?? 'task', ['task','habit']);
        $id = (int) ($d['id'] ?? 0);
        $old = $id ? ($kind === 'habit' ? $this->habit($id, isset($d['category_choice']) ? 'owner' : 'editor', true) : $this->task($id)) : null;
        if (array_key_exists('category_choice', $d)) {
            $d['category_id'] = $this->plannerCategory($d, $kind);
            if ($kind === 'habit' && $old && (int) $old['category_id'] !== $d['category_id']) $d['routine_id'] = null;
        } elseif (!array_key_exists('category_id', $d) && $old) $d['category_id'] = $old['category_id'];
        if ($kind === 'habit') {
            // Quick creation also works before the user has selected any categories.
            if (empty($d['category_id'])) {
                $name = $this->user['language'] === 'es' ? 'Mi día a día' : 'My day to day';
                $category = $this->db->one('SELECT id FROM habit_categories WHERE owner_user_id=? AND name=?', [$this->uid(), $name]);
                $d['category_id'] = $category['id'] ?? (new CategoriesModel($this->db, $this->user))->saveCategory(['name'=>$name]);
            }
            $id = (new Habits($this->db, $this->user))->saveHabit($d);
            if ($source) $this->attachSource('habits', $id, $source);
            if ($source) (new ActivityPriority($this->db, $this->user))->syncActivity('habits', $id, $d, !$old);
            if ($source) (new GoalsModel($this->db, $this->user))->saveActivity('habit', $id, $d);
            return ['id'=>$id, 'kind'=>'habit'];
        }
        $category = !empty($d['category_id']) ? (int) $d['category_id'] : null;
        if ($category) $this->selectedCategory($category);
        $name = Validate::text($d, 'name');
        $description = Validate::text($d, 'description', 5000, false);
        [$repeat,$days,$start,$end,$time,$rule,$endTime] = Schedule::fields($d + ['recurrence'=>$old['recurrence'] ?? 'once','end_time'=>$old['end_time'] ?? null], $this->today());
        $values = [$name,$description,$repeat,$days,$time,$start,$end,$rule,$category,$endTime];
        if ($id) {
            $this->db->run('UPDATE calendar_tasks SET name=?,description=?,recurrence=?,schedule_days=?,scheduled_time=?,start_date=?,end_date=?,recurrence_rule=?,category_id=?,end_time=? WHERE id=? AND owner_user_id=?', [...$values,$id,$this->uid()]);
        } else {
            $this->db->run('INSERT INTO calendar_tasks(name,description,recurrence,schedule_days,scheduled_time,start_date,end_date,recurrence_rule,category_id,end_time,owner_user_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [...$values,$this->uid()]);
            $id = $this->db->id();
        }
        if ($source) $this->attachSource('calendar_tasks', $id, $source);
        $priority = new ActivityPriority($this->db, $this->user);
        $priority->save('calendar_tasks', $id, $d, $old ?? []);
        $priority->syncActivity('calendar_tasks', $id, $d, !$old);
        (new GoalsModel($this->db, $this->user))->saveActivity('task', $id, $d);
        return ['id'=>$id, 'kind'=>'task'];
    }

    private function plannerCategory(array $d, string $kind): ?int
    {
        $choice = Validate::text($d, 'category_choice', 80);
        if ($choice === 'none' && $kind === 'task') return null;
        if ($choice === 'new' || $choice === 'default') {
            $name = $choice === 'new' ? trim(Validate::text($d, 'new_category_name', 100)) : ($this->user['language'] === 'es' ? 'Mi día a día' : 'My day to day');
            $color = $choice === 'new' ? Validate::color($d['new_category_color'] ?? '#B8A4D4') : '#B8A4D4';
            $existing = $this->db->one('SELECT id FROM habit_categories WHERE owner_user_id=? AND name=? ORDER BY id LIMIT 1 FOR UPDATE', [$this->uid(), $name]);
            return $existing ? (int) $existing['id'] : (new CategoriesModel($this->db, $this->user))->saveCategory(['name'=>$name,'color'=>$color]);
        }
        if (!preg_match('/^(category|folder|space):([1-9][0-9]*)$/D', $choice, $match)) fail('error_validation');
        $id = (int) $match[2];
        if ($match[1] === 'category') {
            $category = $this->category($id);
            // Choosing a catalog category explicitly enrolls only the current account.
            if ($category['owner_user_id'] === null) $this->db->run('INSERT IGNORE INTO user_categories(user_id,category_id) VALUES (?,?)', [$this->uid(), $id]);
            return $id;
        }
        $folder = $match[1] === 'folder';
        $source = $folder
            ? $this->db->one("SELECT i.id,i.name FROM mindspace_items i JOIN mindspaces m ON m.id=i.mindspace_id WHERE i.id=? AND i.kind='folder' AND m.owner_user_id=? FOR UPDATE", [$id,$this->uid()])
            : $this->db->one('SELECT id,name FROM mindspaces WHERE id=? AND owner_user_id=? FOR UPDATE', [$id,$this->uid()]);
        if (!$source) fail('error_not_found',404);
        $column = $folder ? 'source_folder_id' : 'source_mindspace_id';
        $existing = $this->db->one("SELECT id FROM habit_categories WHERE $column=? AND owner_user_id=?", [$id,$this->uid()]);
        if ($existing) return (int) $existing['id'];
        $category = (new CategoriesModel($this->db, $this->user))->saveCategory(['name'=>mb_substr($source['name'],0,100)]);
        $this->db->run("UPDATE habit_categories SET $column=? WHERE id=?", [$id,$category]);
        return $category;
    }

    private function source(array $d): ?array
    {
        if (!empty($d['source_item_id'])) {
            if (!empty($d['source_diagram_id'])) fail('error_validation');
            $id = (int) $d['source_item_id'];
            $key = Validate::text($d, 'source_card_key', 36);
            $item = $this->db->one("SELECT i.content_json FROM mindspace_items i JOIN mindspaces m ON m.id=i.mindspace_id WHERE i.id=? AND i.kind IN ('kanban','scrum') AND m.owner_user_id=? FOR UPDATE", [$id,$this->uid()]);
            if (!$item || !in_array($key, array_column(json_decode($item['content_json'], true)['cards'] ?? [], 'id'), true)) fail('error_not_found',404);
            return ['item'=>$id, 'key'=>$key];
        }
        if (empty($d['source_diagram_id'])) return null;
        $id = (int) $d['source_diagram_id'];
        $key = Validate::text($d, 'source_node_key', 64);
        if (!$this->db->one('SELECT d.id FROM diagrams d JOIN diagram_nodes n ON n.diagram_id=d.id WHERE d.id=? AND d.owner_user_id=? AND n.node_key=? FOR UPDATE', [$id,$this->uid(),$key])) fail('error_not_found',404);
        return [$id,$key];
    }

    private function attachSource(string $table, int $id, array $source): void
    {
        if (isset($source['item'])) {
            $this->db->run("UPDATE $table SET source_item_id=?,source_card_key=?,source_diagram_id=NULL,source_node_key=NULL WHERE id=? AND owner_user_id=?", [$source['item'],$source['key'],$id,$this->uid()]);
            return;
        }
        $old = $this->db->one("SELECT source_diagram_id,source_node_key FROM $table WHERE id=? AND owner_user_id=?", [$id,$this->uid()]);
        $this->db->run("UPDATE $table SET source_diagram_id=?,source_node_key=?,source_item_id=NULL,source_card_key=NULL WHERE id=? AND owner_user_id=?", [...$source,$id,$this->uid()]);
        if ($old) (new PlannerDiagramSync($this->db, $this->user))->setCheckbox(
            ['source_diagram_id'=>$source[0], 'source_node_key'=>$source[1], 'owner_user_id'=>$this->uid()],
            false,
            (int) $old['source_diagram_id'] === $source[0] && $old['source_node_key'] === $source[1],
        );
    }

    public function complete(array $d): void
    {
        (new PlannerDiagramSync($this->db, $this->user))->lockActivity('calendar_tasks', (int) ($d['id'] ?? 0));
        $task = $this->task((int) ($d['id'] ?? 0));
        $date = Validate::date($d['date'] ?? $this->today());
        if ($date > $this->today() || !Schedule::occurs($task, $date)) fail('error_date');
        if (!is_bool($d['completed'] ?? null)) fail('error_validation');
        if ($d['completed']) $this->db->run('INSERT IGNORE INTO calendar_task_completions(task_id,completed_on) VALUES (?,?)', [$task['id'],$date]);
        else $this->db->run('DELETE FROM calendar_task_completions WHERE task_id=? AND completed_on=?', [$task['id'],$date]);
        if ($d['completed']) (new PlannerCardSync($this->db, $this->user))->complete($task);
        (new PlannerDiagramSync($this->db, $this->user))->setCheckbox($task, $d['completed']);
    }

    public function delete(array $d): void
    {
        $task = $this->task((int) ($d['id'] ?? 0));
        $this->db->run('DELETE FROM calendar_tasks WHERE id=? AND owner_user_id=?', [$task['id'],$this->uid()]);
    }
}
