<?php
declare(strict_types=1);

final class CalendarModel extends BaseModel
{
    public function selectionsAvailable(): bool
    {
        return (bool) $this->db->one("SELECT 1 FROM schema_migrations WHERE version='039_task_selections.sql'");
    }

    public function data(): array
    {
        // Keep an older installation readable until its migration is applied.
        if (!$this->db->one("SELECT version FROM schema_migrations WHERE version='018_daily_planner.sql'")) return ['tasks'=>[], 'completions'=>[]];
        $tasks = $this->db->all('SELECT * FROM calendar_tasks WHERE owner_user_id=? ORDER BY start_date,scheduled_time,id', [$this->uid()]);
        $extra = $relationships = [];
        $selections = $this->selectionsAvailable();
        if ($tasks && $selections) {
            foreach ($this->db->all('SELECT x.task_id,x.category_id FROM calendar_task_extra_categories x
                JOIN calendar_tasks t ON t.id=x.task_id WHERE t.owner_user_id=? ORDER BY x.task_id,x.sort_order', [$this->uid()]) as $row) {
                $extra[$row['task_id']][] = (int) $row['category_id'];
            }
            foreach ($this->db->all("SELECT r.task_id,r.profile_id FROM calendar_task_relationships r
                JOIN calendar_tasks t ON t.id=r.task_id JOIN life_profiles p ON p.item_id=r.profile_id
                JOIN mindspace_items i ON i.id=p.item_id JOIN mindspaces m ON m.id=i.mindspace_id
                WHERE t.owner_user_id=? AND m.owner_user_id=t.owner_user_id AND p.category_key='relationship' AND p.profile_kind='individual'
                ORDER BY r.task_id,r.profile_id", [$this->uid()]) as $row) {
                $relationships[$row['task_id']][] = (int) $row['profile_id'];
            }
        }
        foreach ($tasks as &$task) {
            $task['schedule_days'] = json_decode($task['schedule_days'], true);
            $task['recurrence_rule'] = Schedule::rule($task);
            $task['category_ids'] = $extra[$task['id']] ?? [];
            if (!empty($task['category_id'])) array_unshift($task['category_ids'], (int) $task['category_id']);
            $task['relationship_ids'] = $relationships[$task['id']] ?? [];
        }
        unset($task);
        $orders = $orderTimes = [];
        if ($this->db->one("SELECT version FROM schema_migrations WHERE version='023_planner_day_order.sql'")) {
            foreach ($this->db->all('SELECT planned_on,entry_order FROM calendar_day_orders WHERE user_id=?', [$this->uid()]) as $row) {
                // Older rows contain only the ordered list of activity keys.
                $saved = json_decode($row['entry_order'], true);
                $orders[$row['planned_on']] = $saved['order'] ?? $saved;
                if (isset($saved['times'])) $orderTimes[$row['planned_on']] = $saved['times'];
            }
        }
        return ['tasks'=>$tasks, 'selections_available'=>$selections,
            'picker_usage'=>(new ActivityPickerUsage($this->db,$this->user))->data(),
            'orders'=>(object) $orders, 'order_times'=>(object) $orderTimes, 'completions'=>$this->db->all('SELECT c.task_id,c.completed_on FROM calendar_task_completions c JOIN calendar_tasks t ON t.id=c.task_id WHERE t.owner_user_id=?', [$this->uid()])];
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

    // A drop edits only the locked schedule. Never replay the rest of a possibly stale form.
    public function move(array $d): void
    {
        $kind = Validate::choice($d['kind'] ?? null, ['task','habit']);
        $id = (int) ($d['id'] ?? 0);
        $date = HabitExceptions::date($d['date'] ?? null);
        $time = $d['time'] ?? null;
        $resize = array_key_exists('until', $d);
        if (!is_string($time) || !preg_match('/^(?:0[5-9]|1\d|2[0-3]):[0-5]\d$/D', $time)) fail('error_validation');
        if (!$resize && !in_array(substr($time,3), ['00','30'], true)) fail('error_validation');
        $habit = $kind === 'habit';
        $entry = $habit ? $this->habit($id, 'owner', true) : $this->task($id);
        if ($habit) {
            if ($entry['status'] !== 'active') fail('error_not_found', 404);
            $entry['exceptions'] = (new HabitExceptions($this->db, $this->user))->get($id);
            if (HabitExceptions::excluded($entry, $date)) fail('error_date');
        }
        $from = $d['from'] ?? null;
        foreach (['recurrence','start_date','scheduled_time','end_date','end_time'] as $key) {
            if (!is_array($from) || !array_key_exists($key, $from) || $from[$key] !== $entry[$key]) fail('planner_week_changed', 409);
        }
        if (!empty($entry['pending_completed_on'])) fail('planner_week_changed', 409);
        if ($entry['recurrence'] === 'once' && $entry['start_date'] !== $date) {
            $completed = $habit
                ? $this->db->one('SELECT 1 FROM habit_completions WHERE habit_id=? AND completed_on=?', [$id,$entry['start_date']])
                : $this->db->one('SELECT 1 FROM calendar_task_completions WHERE task_id=? AND completed_on=?', [$id,$entry['start_date']]);
            if ($completed) fail('planner_week_completed', 409);
        }
        [$repeat,$days,$start,$end,$hour,$endTime] = $resize
            ? Schedule::resized($entry,$date,$time,$d['until'])
            : Schedule::moved($entry,$date,$time,$habit);
        $table = $habit ? 'habits' : 'calendar_tasks';
        $this->db->run("UPDATE $table SET recurrence=?,schedule_days=?,start_date=?,end_date=?,scheduled_time=?,end_time=? WHERE id=? AND owner_user_id=?",
            [$repeat,$days,$start,$end,$hour,$endTime,$id,$this->uid()]);
        if ($habit) $this->activity($id, 'habit_updated');
    }

    public function save(array $d): array
    {
        $source = $this->source($d);
        $kind = Validate::choice($d['kind'] ?? 'task', ['task','habit']);
        $id = (int) ($d['id'] ?? 0);
        $old = $id ? ($kind === 'habit' ? $this->habit($id, isset($d['category_choice']) ? 'owner' : 'editor', true) : $this->task($id)) : null;
        $categories = null;
        if (array_key_exists('category_choices', $d) || array_key_exists('relationship_ids', $d)) {
            if ($kind !== 'task') fail('error_validation');
            if (!$this->selectionsAvailable()) fail('planner_selections_setup',503);
        }
        if (array_key_exists('category_choices', $d)) {
            $categories = [];
            foreach (self::selectionList($d['category_choices']) as $choice) {
                $category = $this->plannerCategory(['category_choice'=>$choice] + $d, 'task');
                if ($category === null) fail('error_validation');
                $categories[$category] = $category;
            }
            $categories = array_values($categories);
            $d['category_id'] = $categories[0] ?? null;
        } elseif (array_key_exists('category_choice', $d)) {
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
            // A scheduled card and its habit share one set of goals. Attach the source first.
            $id = (new Habits($this->db, $this->user))->saveHabit($d,saveGoals:!$source);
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
            if ($repeat !== 'pending' && !empty($old['pending_completed_on'])) {
                // Keep the actual completion in the history, never move it to the new start date.
                $this->db->run('INSERT IGNORE INTO calendar_task_completions(task_id,completed_on) VALUES (?,?)', [$id,$old['pending_completed_on']]);
                $this->db->run('UPDATE calendar_tasks SET pending_completed_on=NULL WHERE id=? AND owner_user_id=?', [$id,$this->uid()]);
            }
        } else {
            $this->db->run('INSERT INTO calendar_tasks(name,description,recurrence,schedule_days,scheduled_time,start_date,end_date,recurrence_rule,category_id,end_time,owner_user_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [...$values,$this->uid()]);
            $id = $this->db->id();
        }
        if ($source) $this->attachSource('calendar_tasks', $id, $source);
        $this->saveTaskCategories($id,$category,$categories,$old);
        if (array_key_exists('relationship_ids',$d)) $this->saveRelationships($id,self::selectionList($d['relationship_ids']));
        $priority = new ActivityPriority($this->db, $this->user);
        $priority->save('calendar_tasks', $id, $d, $old ?? []);
        $priority->syncActivity('calendar_tasks', $id, $d, !$old);
        (new GoalsModel($this->db, $this->user))->saveActivity('task', $id, $d);
        return ['id'=>$id, 'kind'=>'task'];
    }

    private function saveTaskCategories(int $id, ?int $category, ?array $categories, ?array $old): void
    {
        $primary = isset($old['category_id']) ? (int)$old['category_id'] : null;
        if ($categories === null && ($primary === $category || !$this->selectionsAvailable())) return;
        if ($category) {
            $previous = $old ? array_column($this->db->all('SELECT category_id FROM calendar_task_extra_categories WHERE task_id=?',[$id]),'category_id') : [];
            if ($primary) $previous[] = $primary;
            (new ActivityPickerUsage($this->db,$this->user))->record('category',$categories ?? [$category],$previous);
        }
        if ($categories !== null) {
            $this->db->run('DELETE FROM calendar_task_extra_categories WHERE task_id=?', [$id]);
            foreach (array_slice($categories,1) as $order=>$extra) {
                $this->db->run('INSERT INTO calendar_task_extra_categories(task_id,category_id,sort_order) VALUES (?,?,?)', [$id,$extra,$order]);
            }
        } elseif ($old) {
            // A legacy edit can promote an extra category to the primary slot.
            $this->db->run('DELETE FROM calendar_task_extra_categories WHERE task_id=? AND (? IS NULL OR category_id=?)', [$id,$category,$category]);
        }
    }

    private static function selectionList(mixed $values): array
    {
        if (!is_array($values) || !array_is_list($values) || count($values)>200) fail('error_validation');
        return $values;
    }

    private function saveRelationships(int $task, array $ids): void
    {
        foreach ($ids as $id) if (!is_int($id) || $id < 1) fail('error_validation');
        $ids = array_values(array_unique($ids));
        if ($ids) {
            // An archived person can remain linked, but cannot be added to another task.
            $marks = implode(',',array_fill(0,count($ids),'?'));
            $allowed = $this->db->all("SELECT p.item_id,r.profile_id AS linked FROM life_profiles p JOIN mindspace_items i ON i.id=p.item_id
                JOIN mindspaces m ON m.id=i.mindspace_id
                LEFT JOIN calendar_task_relationships r ON r.profile_id=p.item_id AND r.task_id=?
                WHERE m.owner_user_id=? AND p.profile_kind='individual' AND p.category_key='relationship'
                AND (p.archived=0 OR r.task_id IS NOT NULL) AND p.item_id IN ($marks) FOR UPDATE", [$task,$this->uid(),...$ids]);
            if (count($allowed) !== count($ids)) fail('error_not_found',404);
            (new ActivityPickerUsage($this->db,$this->user))->record('relationship',$ids,array_column($allowed,'linked'));
        }
        $this->db->run('DELETE FROM calendar_task_relationships WHERE task_id=?', [$task]);
        foreach ($ids as $id) $this->db->run('INSERT INTO calendar_task_relationships(task_id,profile_id) VALUES (?,?)', [$task,$id]);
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
        return (new CategoriesModel($this->db,$this->user))->sourceCategory($folder,$id,$source['name'],create:true);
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

    public function complete(array $d): ?string
    {
        $diagrams = new PlannerDiagramSync($this->db, $this->user);
        $diagrams->lockActivity('calendar_tasks', (int) ($d['id'] ?? 0));
        $task = $this->task((int) ($d['id'] ?? 0));
        if (!is_bool($d['completed'] ?? null)) fail('error_validation');
        // Reject stale clicks after another tab schedules or unschedules the task.
        $pending = $task['recurrence'] === 'pending';
        if (($d['pending'] ?? false) !== $pending) fail('error_date');
        $completedOn = null;
        if ($pending) {
            if (isset($d['date'])) fail('error_date');
            if (!array_key_exists('pending_completed_on',$task)) fail('planner_pending_setup',503);
            $completedOn = $d['completed'] ? ($task['pending_completed_on'] ?? $this->today()) : null;
            $this->db->run('UPDATE calendar_tasks SET pending_completed_on=? WHERE id=? AND owner_user_id=?', [$completedOn,$task['id'],$this->uid()]);
        } else {
            $date = Validate::date($d['date'] ?? $this->today());
            if ($date > $this->today() || !Schedule::occurs($task, $date)) fail('error_date');
            if ($d['completed']) $this->db->run('INSERT IGNORE INTO calendar_task_completions(task_id,completed_on) VALUES (?,?)', [$task['id'],$date]);
            else $this->db->run('DELETE FROM calendar_task_completions WHERE task_id=? AND completed_on=?', [$task['id'],$date]);
        }
        if ($d['completed']) (new PlannerCardSync($this->db, $this->user))->complete($task);
        $diagrams->setCheckbox($task, $d['completed']);
        return $completedOn;
    }

    public function delete(array $d): void
    {
        $task = $this->task((int) ($d['id'] ?? 0));
        $this->db->run('DELETE FROM calendar_tasks WHERE id=? AND owner_user_id=?', [$task['id'],$this->uid()]);
    }
}
