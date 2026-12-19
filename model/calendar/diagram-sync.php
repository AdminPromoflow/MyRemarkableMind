<?php
declare(strict_types=1);

final class PlannerDiagramSync extends BaseModel
{
    // A one-off activity represents its scheduled date; recurring activities represent today.
    private function date(array $entry): ?string
    {
        return ($entry['recurrence'] ?? '') === 'once' ? $entry['start_date'] : $this->today();
    }

    public function states(?int $diagramId = null): array
    {
        $states = [];
        foreach (['calendar_tasks'=>'task', 'habits'=>'habit'] as $table => $kind) {
            $completion = $kind === 'task' ? 'calendar_task_completions' : 'habit_completions';
            $join = $kind === 'task' ? 'c.task_id=e.id' : 'c.habit_id=e.id AND c.user_id=e.owner_user_id';
            $checked = $kind === 'task' ? 'c.task_id IS NOT NULL' : 'c.amount>=c.goal_at_time';
            $entries = $this->db->all("SELECT e.*,($checked) AS planner_checked FROM $table e LEFT JOIN $completion c ON $join AND c.completed_on=IF(e.recurrence='once',e.start_date,?) WHERE e.owner_user_id=? AND e.source_diagram_id IS NOT NULL" . ($diagramId === null ? '' : ' AND e.source_diagram_id=?'),
                $diagramId === null ? [$this->today(),$this->uid()] : [$this->today(),$this->uid(),$diagramId]);
            if ($kind === 'habit') $entries = (new HabitExceptions($this->db, $this->user))->attach($entries);
            foreach ($entries as $entry) {
                $date = $this->date($entry);
                $complete = $date !== null && $date <= $this->today() && Schedule::occurs($entry, $date)
                    && ($kind !== 'habit' || $entry['status'] === 'active') && (bool) $entry['planner_checked'];
                if ($kind === 'task' && $entry['recurrence'] === 'pending') $complete = !empty($entry['pending_completed_on']);
                $diagram = $entry['source_diagram_id']; $key = $entry['source_node_key'];
                $states[$diagram][$key] = ($states[$diagram][$key] ?? true) && $complete;
            }
        }
        return $states;
    }

    public function lockActivity(string $table, int $id): void
    {
        // Match diagram saves' lock order so simultaneous clicks do not deadlock.
        $entry = $this->db->one("SELECT source_diagram_id FROM $table WHERE id=? AND owner_user_id=?", [$id,$this->uid()]);
        if (!empty($entry['source_diagram_id'])) $this->db->one('SELECT id FROM diagrams WHERE id=? AND owner_user_id=? FOR UPDATE', [$entry['source_diagram_id'],$this->uid()]);
    }

    public function fromDiagram(int $diagramId, array $changes): array
    {
        if (!$changes) return [];
        $updates = [];
        foreach (['calendar_tasks'=>'task', 'habits'=>'habit'] as $table => $kind) {
            $entries = $this->db->all("SELECT * FROM $table WHERE source_diagram_id=? AND owner_user_id=? FOR UPDATE", [$diagramId,$this->uid()]);
            foreach ($entries as $entry) {
                if (!array_key_exists($entry['source_node_key'], $changes)) continue;
                $checked = $changes[$entry['source_node_key']];
                if ($kind === 'task' && $entry['recurrence'] === 'pending') {
                    $completedOn = (new CalendarModel($this->db, $this->user))->complete(['id'=>$entry['id'], 'pending'=>true, 'completed'=>$checked]);
                    $updates[] = ['kind'=>'task','id'=>(int) $entry['id'],'pending_completed_on'=>$completedOn];
                    continue;
                }
                $date = $this->date($entry);
                if ($date === null || $date > $this->today() || !Schedule::occurs($entry, $date)) fail('error_date');
                if ($kind === 'task') {
                    (new CalendarModel($this->db, $this->user))->complete(['id'=>$entry['id'], 'date'=>$date, 'completed'=>$checked]);
                    $updates[] = ['kind'=>'task','id'=>(int) $entry['id'],'date'=>$date,'completed'=>$checked];
                } else {
                    $record = $this->db->one('SELECT amount,goal_at_time,note FROM habit_completions WHERE habit_id=? AND user_id=? AND completed_on=?', [$entry['id'],$this->uid(),$date]);
                    $amount = $checked ? max((float) ($record['amount'] ?? 0), (float) ($record['goal_at_time'] ?? $entry['goal'])) : 0;
                    (new Habits($this->db, $this->user))->complete(['habit_id'=>$entry['id'],'date'=>$date,'amount'=>$amount,'note'=>$record['note'] ?? '']);
                    $saved = $this->db->one('SELECT habit_id,completed_on,amount,goal_at_time,note FROM habit_completions WHERE habit_id=? AND user_id=? AND completed_on=?', [$entry['id'],$this->uid(),$date]);
                    $updates[] = ['kind'=>'habit','id'=>(int) $entry['id'],'date'=>$date,'record'=>$saved];
                }
            }
        }
        return $updates;
    }

    // Runs in the activity transaction, using the same lock/version as diagram edits.
    public function setCheckbox(array $entry, bool $checked, bool $onlyMissing = false): void
    {
        if (empty($entry['source_diagram_id']) || empty($entry['source_node_key']) || (int) $entry['owner_user_id'] !== $this->uid()) return;
        $diagram = $this->db->one('SELECT id FROM diagrams WHERE id=? AND owner_user_id=? FOR UPDATE', [$entry['source_diagram_id'], $this->uid()]);
        if (!$diagram) return;
        $node = $this->db->one('SELECT checkbox_state FROM diagram_nodes WHERE diagram_id=? AND node_key=? FOR UPDATE', [$diagram['id'], $entry['source_node_key']]);
        // Deleted sources must never prevent recording progress or be recreated.
        if (!$node || ($node['checkbox_state'] !== null && ($onlyMissing || (bool) $node['checkbox_state'] === $checked))) return;
        $this->db->run('UPDATE diagram_nodes SET checkbox_state=? WHERE diagram_id=? AND node_key=?', [(int) $checked, $diagram['id'], $entry['source_node_key']]);
        $this->db->run('UPDATE diagrams SET version=version+1,updated_at=UTC_TIMESTAMP() WHERE id=?', [$diagram['id']]);
    }
}
