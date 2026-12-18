<?php
declare(strict_types=1);

final class ActivityPickerUsage extends BaseModel
{
    private function available(): bool
    {
        return (bool) $this->db->one("SELECT 1 FROM schema_migrations WHERE version='040_activity_picker_usage.sql'");
    }

    // Record only newly linked choices, inside the activity's save transaction.
    public function record(string $picker, array $selected, array $previous = []): void
    {
        $added = array_diff(array_unique($selected),$previous);
        if (!$added || !$this->available()) return;
        $params = [];
        foreach ($added as $id) array_push($params,$this->uid(),$picker,$id);
        $values = implode(',',array_fill(0,count($added),'(?,?,?,1,UTC_TIMESTAMP(6))'));
        $this->db->run("INSERT INTO activity_picker_usage(user_id,picker,option_id,uses_count,last_used_at)
            VALUES $values ON DUPLICATE KEY UPDATE uses_count=uses_count+1,last_used_at=VALUES(last_used_at)",$params);
    }

    public function data(): array
    {
        $groups = ['category'=>[],'goal'=>[],'relationship'=>[]];
        if (!$this->available()) return $groups;
        foreach ($this->db->all('SELECT picker,option_id,uses_count FROM activity_picker_usage
            WHERE user_id=? ORDER BY last_used_at DESC,option_id DESC',[$this->uid()]) as $row) {
            $groups[$row['picker']][] = ['id'=>(int)$row['option_id'],'count'=>(int)$row['uses_count']];
        }
        return $groups;
    }
}
