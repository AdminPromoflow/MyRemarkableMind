<?php
declare(strict_types=1);

final class ProjectsModel extends BaseModel
{
    public function available(): bool
    {
        return (bool) $this->db->one("SELECT version FROM schema_migrations WHERE version='043_goal_projects.sql'");
    }

    public function data(): ?array
    {
        if (!$this->available()) return null;
        $projects = [];
        $rows = $this->db->all(
            'SELECT p.id,p.name,g.id AS goal_id FROM projects p
             LEFT JOIN project_goals pg ON pg.project_id=p.id
             LEFT JOIN goals g ON g.id=pg.goal_id AND g.owner_user_id=p.owner_user_id
             WHERE p.owner_user_id=? ORDER BY p.id DESC,pg.sort_order,pg.goal_id',
            [$this->uid()],
        );
        foreach ($rows as $row) {
            $id = (int) $row['id'];
            $projects[$id] ??= ['id'=>$id, 'name'=>$row['name'], 'goal_ids'=>[]];
            if ($row['goal_id'] !== null) $projects[$id]['goal_ids'][] = (int) $row['goal_id'];
        }
        return array_values($projects);
    }

    // The request transaction holds the project lock through every change to its order.
    private function owned(array $data): int
    {
        $id = $data['id'] ?? null;
        if ((!is_int($id) && !is_string($id)) || !filter_var($id,FILTER_VALIDATE_INT,['options'=>['min_range'=>1]])) fail('error_validation');
        $this->db->one('SELECT id FROM projects WHERE id=? AND owner_user_id=? FOR UPDATE', [$id,$this->uid()])
            ?? fail('error_not_found',404);
        return (int) $id;
    }

    public function save(array $data): array
    {
        $name = Validate::text($data,'name');
        if (array_key_exists('id',$data)) {
            $id = $this->owned($data);
            $this->db->run('UPDATE projects SET name=? WHERE id=? AND owner_user_id=?', [$name,$id,$this->uid()]);
        } else {
            $this->db->run('INSERT INTO projects(owner_user_id,name) VALUES (?,?)', [$this->uid(),$name]);
            $id = $this->db->id();
            $this->changeLinks($id,$data['goal_ids'] ?? [],[]);
        }
        return ['id'=>$id, 'name'=>$name];
    }

    public function delete(array $data): void
    {
        $id = $this->owned($data);
        $this->db->run('DELETE FROM projects WHERE id=? AND owner_user_id=?', [$id,$this->uid()]);
    }

    public function changeGoals(array $data): void
    {
        $this->changeLinks($this->owned($data),$data['add_ids'] ?? [],$data['remove_ids'] ?? []);
    }

    // Apply only the checked/unchecked changes so another tab's additions and moves survive.
    private function changeLinks(int $project, mixed $add, mixed $remove): void
    {
        foreach ([$add,$remove] as $ids) {
            if (!is_array($ids) || !array_is_list($ids)) fail('error_validation');
            foreach ($ids as $id) if (!is_int($id) || $id < 1) fail('error_validation');
        }
        if (array_intersect($add,$remove)) fail('error_validation');
        $ids = array_unique([...$add,...$remove]);
        if (!$ids) return;
        $marks = implode(',',array_fill(0,count($ids),'?'));
        $owned = $this->db->all("SELECT id FROM goals WHERE owner_user_id=? AND id IN ($marks) FOR UPDATE", [$this->uid(),...$ids]);
        if (count($owned) !== count($ids)) fail('error_not_found',404);
        $links = $this->positions($project);
        foreach (array_intersect($remove,array_keys($links)) as $id) {
            $this->db->run('DELETE FROM project_goals WHERE project_id=? AND goal_id=?', [$project,$id]);
        }
        $order = $links ? max($links) : 0;
        foreach (array_diff(array_unique($add),array_keys($links)) as $id) {
            $this->db->run('INSERT INTO project_goals(project_id,goal_id,sort_order) VALUES (?,?,?)', [$project,$id,++$order]);
        }
    }

    private function positions(int $project): array
    {
        return array_column($this->db->all(
            'SELECT goal_id,sort_order FROM project_goals WHERE project_id=? ORDER BY sort_order,goal_id FOR UPDATE',
            [$project],
        ),'sort_order','goal_id');
    }

    public function moveGoal(array $data): void
    {
        $project = $this->owned($data);
        $goal = $data['goal_id'] ?? null;
        if (!is_int($goal) || $goal < 1) fail('error_validation');
        $direction = Validate::choice($data['direction'] ?? null,['up','down']);
        $positions = $this->positions($project);
        $ids = array_keys($positions);
        $index = array_search($goal,$ids,true);
        if ($index === false) fail('error_not_found',404);
        $neighbor = $ids[$index + ($direction === 'up' ? -1 : 1)] ?? null;
        if ($neighbor === null) return;
        $this->db->run(
            'UPDATE project_goals SET sort_order=CASE WHEN goal_id=? THEN ? ELSE ? END WHERE project_id=? AND goal_id IN (?,?)',
            [$goal,$positions[$neighbor],$positions[$goal],$project,$goal,$neighbor],
        );
    }
}
