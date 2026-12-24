<?php
declare(strict_types=1);

final class ProjectsModel extends BaseModel
{
    private const RESOURCES_VERSION = '044_project_resources.sql';
    private const RESOURCES_CHECKSUM = 'a909ee3aea9d4b94b12837ffb43bd9800cb97e628afbd3777ab3428a73caa9cd';

    public function available(): bool
    {
        return (bool) $this->db->one("SELECT version FROM schema_migrations WHERE version='043_goal_projects.sql'");
    }

    private function resourcesAvailable(): bool
    {
        return (bool) $this->db->one(
            "SELECT version FROM schema_migrations WHERE version=? AND
             (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()
              AND TABLE_NAME IN ('project_items','project_habits') AND TABLE_TYPE='BASE TABLE')=2",
            [self::RESOURCES_VERSION],
        );
    }

    // One fixed, additive update. The request cannot supply SQL, a file or a version.
    public function enableResources(array $data): array
    {
        $this->admin();
        if ($data !== ['confirmed'=>true]) fail('error_validation');
        $file = PROJECT_ROOT . '/database/migrations/' . self::RESOURCES_VERSION;
        $sql = is_readable($file) ? file_get_contents($file) : false;
        if (!$sql || !hash_equals(self::RESOURCES_CHECKSUM,hash('sha256',$sql))) fail('projects_update_file',503);
        $lock = $this->db->one("SELECT GET_LOCK(CONCAT(DATABASE(),':migrations'),5) AS acquired");
        if (!$lock['acquired']) fail('projects_update_busy',409);
        try {
            $versions = array_column($this->db->all(
                "SELECT version,checksum FROM schema_migrations WHERE version IN ('043_goal_projects.sql',?)",
                [self::RESOURCES_VERSION]
            ),'checksum','version');
            $recorded = $versions[self::RESOURCES_VERSION] ?? null;
            if (($versions['043_goal_projects.sql'] ?? null) !== 'a6db47e688875623493246005078c85565c88d5301034eca51adb1bede816640'
                || ($recorded !== null && $recorded !== self::RESOURCES_CHECKSUM)) fail('projects_update_conflict',409);

            // A previous interruption may have left one or both tables without
            // a registry row. Validate anything present before making changes.
            $tables = ['project_items'=>['item_id','mindspace_items'], 'project_habits'=>['habit_id','habits']];
            $statements = explode(';',trim($sql));
            $pending = [];
            foreach (array_keys($tables) as $index=>$name) {
                if (!$this->checkResourceTable($name,...$tables[$name])) {
                    if ($recorded !== null) fail('projects_update_conflict',409);
                    $pending[$name] = trim($statements[$index]);
                }
            }
            foreach ($pending as $name=>$statement) {
                $this->db->run($statement);
                if (!$this->checkResourceTable($name,...$tables[$name])) fail('projects_update_conflict',409);
            }
            if ($recorded === null) {
                $this->db->run('INSERT INTO schema_migrations(version,checksum) VALUES (?,?)',
                    [self::RESOURCES_VERSION,self::RESOURCES_CHECKSUM]);
            }
            return ['enabled'=>true];
        } catch (PDOException $error) {
            error_log('MyRemarkable Mind: project update 044 failed: '.$error->getMessage());
            fail('projects_update_database',503);
        } finally {
            $this->db->run("SELECT RELEASE_LOCK(CONCAT(DATABASE(),':migrations'))");
        }
    }

    private function checkResourceTable(string $name, string $column, string $source): bool
    {
        $columns = $this->db->all(
            'SELECT COLUMN_NAME,DATA_TYPE,COLUMN_TYPE,IS_NULLABLE,COLUMN_KEY FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION',[$name]);
        if (!$columns) return false;
        $keys = ['project_id',$column];
        if (array_column($columns,'COLUMN_NAME') !== [...$keys,'sort_order']) fail('projects_update_conflict',409);
        foreach ($columns as $i=>$field) {
            if ($field['DATA_TYPE'] !== ($i === 2 ? 'int' : 'bigint')
                || !str_contains($field['COLUMN_TYPE'],'unsigned') || $field['IS_NULLABLE'] !== 'NO'
                || ($field['COLUMN_KEY'] === 'PRI') !== ($i < 2)) fail('projects_update_conflict',409);
        }
        $links = $this->db->all(
            "SELECT k.COLUMN_NAME,k.REFERENCED_TABLE_NAME FROM information_schema.KEY_COLUMN_USAGE k
             JOIN information_schema.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA
               AND r.TABLE_NAME=k.TABLE_NAME AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME
             WHERE k.TABLE_SCHEMA=DATABASE() AND k.TABLE_NAME=? AND k.REFERENCED_TABLE_SCHEMA=DATABASE()
               AND k.REFERENCED_COLUMN_NAME='id' AND r.DELETE_RULE='CASCADE'",[$name]);
        $references = array_column($links,'REFERENCED_TABLE_NAME','COLUMN_NAME');
        if (count($links) !== 2 || ($references['project_id'] ?? null) !== 'projects'
            || ($references[$column] ?? null) !== $source) fail('projects_update_conflict',409);
        return true;
    }

    public function data(): ?array
    {
        if (!$this->available()) return null;
        $projects = [];
        $resources = $this->resourcesAvailable();
        foreach ($this->db->all('SELECT id,name FROM projects WHERE owner_user_id=? ORDER BY id DESC',[$this->uid()]) as $row) {
            $projects[$row['id']] = ['id'=>(int)$row['id'], 'name'=>$row['name'], 'goal_ids'=>[]];
            if ($resources) $projects[$row['id']]['entries'] = [];
        }
        if (!$projects) return [];
        // Only return references. The dashboard already includes the owner's current content.
        $sql = "SELECT l.project_id,'goal' AS kind,l.goal_id AS ref,l.sort_order
                FROM project_goals l JOIN projects p ON p.id=l.project_id
                JOIN goals g ON g.id=l.goal_id AND g.owner_user_id=p.owner_user_id WHERE p.owner_user_id=?";
        $params = [$this->uid()];
        if ($resources) {
            $sql .= " UNION ALL SELECT l.project_id,'item',l.item_id,l.sort_order
                      FROM project_items l JOIN projects p ON p.id=l.project_id
                      JOIN mindspace_items i ON i.id=l.item_id JOIN mindspaces m ON m.id=i.mindspace_id
                      WHERE p.owner_user_id=? AND m.owner_user_id=p.owner_user_id
                      UNION ALL SELECT l.project_id,'habit',l.habit_id,l.sort_order
                      FROM project_habits l JOIN projects p ON p.id=l.project_id
                      JOIN habits h ON h.id=l.habit_id AND h.owner_user_id=p.owner_user_id WHERE p.owner_user_id=?";
            array_push($params,$this->uid(),$this->uid());
        }
        foreach ($this->db->all($sql.' ORDER BY project_id,sort_order,kind,ref',$params) as $row) {
            $id = $row['project_id'];
            if (!isset($projects[$id])) continue;
            if ($row['kind'] === 'goal') $projects[$id]['goal_ids'][] = (int)$row['ref'];
            if ($resources) $projects[$id]['entries'][] = ['type'=>$row['kind'], 'id'=>(int)$row['ref']];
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
        foreach (array_unique($remove) as $id) {
            $this->db->run('DELETE FROM project_goals WHERE project_id=? AND goal_id=?', [$project,$id]);
        }
        $order = $links ? max($links) : 0;
        foreach (array_unique($add) as $id) {
            if (isset($links["goal:$id"])) continue;
            $this->db->run('INSERT INTO project_goals(project_id,goal_id,sort_order) VALUES (?,?,?)', [$project,$id,++$order]);
        }
    }

    // One order spans all three link tables. SQL identifiers only come from this map.
    private const LINKS = [
        'goal' => ['project_goals','goal_id'],
        'item' => ['project_items','item_id'],
        'habit' => ['project_habits','habit_id'],
    ];

    private function positions(int $project): array
    {
        $links = [];
        $resources = $this->resourcesAvailable();
        foreach (self::LINKS as $type => [$table,$column]) {
            if (!$resources && $type !== 'goal') continue;
            foreach ($this->db->all("SELECT $column,sort_order FROM $table WHERE project_id=? FOR UPDATE",[$project]) as $row) {
                $links[$type.':'.$row[$column]] = (int)$row['sort_order'];
            }
        }
        asort($links,SORT_NUMERIC);
        return $links;
    }

    private function reference(mixed $id): int
    {
        if (!is_int($id) || $id < 1) fail('error_validation');
        return $id;
    }

    public function addResource(array $data): array
    {
        if (!$this->resourcesAvailable()) fail('projects_resources_setup',503);
        $project = $this->owned($data);
        $type = Validate::choice($data['type'] ?? null,['item','habit']);
        if (array_key_exists('create',$data)) {
            $create = $data['create'];
            if (!is_array($create) || array_key_exists('id',$create) || isset($data['ref'])) fail('error_validation');
            if ($type === 'habit') {
                $id = (new Habits($this->db,$this->user))->saveHabit($create);
            } else {
                if (($create['kind'] ?? '') === 'goal') fail('error_validation');
                $id = (int)(new MindSpacesModel($this->db,$this->user))->create($create)['id'];
            }
        } else {
            $id = $this->reference($data['ref'] ?? null);
            $sql = $type === 'habit'
                ? 'SELECT id FROM habits WHERE id=? AND owner_user_id=? FOR UPDATE'
                : "SELECT i.id FROM mindspace_items i JOIN mindspaces m ON m.id=i.mindspace_id
                   WHERE i.id=? AND m.owner_user_id=? AND i.kind<>'goal' FOR UPDATE";
            $this->db->one($sql,[$id,$this->uid()]) ?? fail('error_not_found',404);
        }
        $links = $this->positions($project);
        if (!isset($links["$type:$id"])) {
            [$table,$column] = self::LINKS[$type];
            $this->db->run("INSERT INTO $table(project_id,$column,sort_order) VALUES (?,?,?)",[$project,$id,$links ? max($links)+1 : 1]);
        }
        return ['type'=>$type,'id'=>$id];
    }

    public function removeResource(array $data): void
    {
        if (!$this->resourcesAvailable()) fail('projects_resources_setup',503);
        $project = $this->owned($data);
        $type = Validate::choice($data['type'] ?? null,['item','habit']);
        $id = $this->reference($data['ref'] ?? null);
        [$table,$column] = self::LINKS[$type];
        $this->db->run("DELETE FROM $table WHERE project_id=? AND $column=?",[$project,$id]);
    }

    public function move(array $data): void
    {
        $project = $this->owned($data);
        $type = Validate::choice($data['type'] ?? null,array_keys(self::LINKS));
        $id = $this->reference($data['ref'] ?? null);
        $direction = Validate::choice($data['direction'] ?? null,['up','down']);
        $positions = $this->positions($project);
        $ids = array_keys($positions);
        $key = "$type:$id";
        $index = array_search($key,$ids,true);
        if ($index === false) fail('error_not_found',404);
        $neighbor = $ids[$index + ($direction === 'up' ? -1 : 1)] ?? null;
        if ($neighbor === null) return;
        foreach ([$key=>$neighbor,$neighbor=>$key] as $from=>$to) {
            [$kind,$ref] = explode(':',$from);
            [$table,$column] = self::LINKS[$kind];
            $this->db->run("UPDATE $table SET sort_order=? WHERE project_id=? AND $column=?",[$positions[$to],$project,$ref]);
        }
    }
}
