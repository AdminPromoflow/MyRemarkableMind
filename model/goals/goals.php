<?php
declare(strict_types=1);

final class GoalsModel extends BaseModel
{
    public function available(): bool
    {
        return (bool) $this->db->one("SELECT version FROM schema_migrations WHERE version='025_personal_goals.sql'");
    }

    public function data(): array
    {
        if (!$this->available()) return ['items'=>[], 'links'=>[]];
        $links = [];
        foreach (['task','habit'] as $kind) {
            foreach ($this->db->all("SELECT l.goal_id,l.{$kind}_id AS id FROM goal_{$kind}s l JOIN goals g ON g.id=l.goal_id WHERE g.owner_user_id=?", [$this->uid()]) as $row) $links[] = $row + ['kind'=>$kind];
        }
        foreach ($this->db->all('SELECT l.* FROM goal_cards l JOIN goals g ON g.id=l.goal_id WHERE g.owner_user_id=?', [$this->uid()]) as $row) $links[] = $row + ['kind'=>'card'];
        return ['items'=>$this->db->all('SELECT * FROM goals WHERE owner_user_id=? ORDER BY sort_order,id DESC', [$this->uid()]), 'links'=>$links,
            'folders'=>$this->db->all('SELECT * FROM goal_folders WHERE owner_user_id=? ORDER BY sort_order,id', [$this->uid()])];
    }

    private function owned(int $id): array
    {
        return $this->db->one('SELECT * FROM goals WHERE id=? AND owner_user_id=? FOR UPDATE', [$id,$this->uid()]) ?? fail('error_not_found',404);
    }

    public function save(array $data): array
    {
        $this->lockOrganization();
        $id = (int) ($data['id'] ?? 0);
        $old = $id ? $this->owned($id) : [];
        $values = [Validate::text($data,'name'), Validate::text($data,'description',5000,false), Validate::choice($data['status'] ?? 'active',['active','completed']), empty($data['target_date']) ? null : Validate::date($data['target_date'])];
        $timeframe = Validate::choice($data['timeframe'] ?? $old['timeframe'] ?? 'unspecified',['unspecified','daily','weekly','monthly','yearly','decade','custom']);
        $amount = $unit = null;
        if ($timeframe === 'custom') {
            $amount = filter_var($data['duration_amount'] ?? $old['duration_amount'] ?? null,FILTER_VALIDATE_INT,['options'=>['min_range'=>1,'max_range'=>10000]]);
            if ($amount === false) fail('error_validation');
            $unit = Validate::choice($data['duration_unit'] ?? $old['duration_unit'] ?? '',['days','weeks','months','years']);
        }
        $folder = $this->folderId(array_key_exists('folder_id',$data) ? $data['folder_id'] : ($old['folder_id'] ?? null));
        $order = $id && $folder === ($old['folder_id'] === null ? null : (int) $old['folder_id']) ? (int) $old['sort_order'] : $this->lastOrder($folder)+1;
        $values = [...$values,$timeframe,$amount,$unit,$folder,$order];
        if ($id) $this->db->run('UPDATE goals SET name=?,description=?,status=?,target_date=?,timeframe=?,duration_amount=?,duration_unit=?,folder_id=?,sort_order=? WHERE id=? AND owner_user_id=?', [...$values,$id,$this->uid()]);
        else {
            $this->db->run('INSERT INTO goals(name,description,status,target_date,timeframe,duration_amount,duration_unit,folder_id,sort_order,owner_user_id) VALUES (?,?,?,?,?,?,?,?,?,?)', [...$values,$this->uid()]);
            $id = $this->db->id();
        }
        (new ActivityPriority($this->db, $this->user))->save('goals', $id, $data, $old);
        if ((new LifeModel($this->db,$this->user))->available()) {
            $name=mb_substr($values[0],0,120);
            $this->db->run("UPDATE mindspace_items i JOIN mindspaces m ON m.id=i.mindspace_id SET i.name=?,i.version=i.version+1 WHERE i.kind='goal' AND m.owner_user_id=? AND JSON_UNQUOTE(JSON_EXTRACT(i.content_json,'$.goal_id'))=? AND i.name<>?",[$name,$this->uid(),(string)$id,$name]);
        }
        return $this->owned($id);
    }

    // Serialize moves and folder changes per owner; stale clients send an anchor,
    // never a full list that could discard another tab's newly created goals.
    private function lockOrganization(): void
    {
        $this->db->one('SELECT id FROM users WHERE id=? FOR UPDATE',[$this->uid()]);
    }

    private function folderId(mixed $value): ?int
    {
        if ($value === null || $value === '') return null;
        $id = filter_var($value,FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);
        if (!$id) fail('error_validation');
        $this->db->one('SELECT id FROM goal_folders WHERE id=? AND owner_user_id=? FOR UPDATE',[$id,$this->uid()]) ?? fail('error_not_found',404);
        return $id;
    }

    private function lastOrder(?int $folder): int
    {
        return (int) $this->db->one('SELECT COALESCE(MAX(sort_order),0) AS last_order FROM goals WHERE owner_user_id=? AND folder_id <=> ?',[$this->uid(),$folder])['last_order'];
    }

    private function ownedFolder(int $id): array
    {
        return $this->db->one('SELECT * FROM goal_folders WHERE id=? AND owner_user_id=? FOR UPDATE',[$id,$this->uid()]) ?? fail('error_not_found',404);
    }

    private function lastFolderOrder(?int $parent): int
    {
        return (int) $this->db->one('SELECT COALESCE(MAX(sort_order),0) AS last_order FROM goal_folders WHERE owner_user_id=? AND parent_id <=> ?',[$this->uid(),$parent])['last_order'];
    }

    public function saveFolder(array $data): array
    {
        $this->lockOrganization();
        $id = empty($data['id']) ? null : $this->folderId($data['id']);
        $old = $id ? $this->ownedFolder($id) : [];
        $name = Validate::text($data,'name');
        $parent = $this->folderId(array_key_exists('parent_id',$data) ? $data['parent_id'] : ($old['parent_id'] ?? null));
        // A folder cannot contain itself, directly or through its descendants.
        $seen = [];
        for ($cursor=$parent; $cursor !== null;) {
            if ($cursor === $id || isset($seen[$cursor])) fail('error_validation');
            $seen[$cursor] = true;
            $ancestor = $this->ownedFolder($cursor);
            $cursor = $ancestor['parent_id'] === null ? null : (int) $ancestor['parent_id'];
        }
        $oldParent = isset($old['parent_id']) ? (int) $old['parent_id'] : null;
        $order = $id && $parent === $oldParent ? (int) $old['sort_order'] : $this->lastFolderOrder($parent)+1;
        if ($id) $this->db->run('UPDATE goal_folders SET name=?,parent_id=?,sort_order=? WHERE id=? AND owner_user_id=?',[$name,$parent,$order,$id,$this->uid()]);
        else {
            $this->db->run('INSERT INTO goal_folders(name,owner_user_id,parent_id,sort_order) VALUES (?,?,?,?)',[$name,$this->uid(),$parent,$order]);
            $id = $this->db->id();
        }
        return $this->ownedFolder($id);
    }

    public function deleteFolder(array $data): void
    {
        $this->lockOrganization();
        $id = $this->folderId($data['id'] ?? null);
        if (!$id) fail('error_validation');
        $folder = $this->ownedFolder($id);
        $parent = $folder['parent_id'] === null ? null : (int) $folder['parent_id'];
        $order = $this->lastOrder($parent);
        foreach ($this->db->all('SELECT id FROM goals WHERE owner_user_id=? AND folder_id=? ORDER BY sort_order,id DESC',[$this->uid(),$id]) as $goal) {
            $this->db->run('UPDATE goals SET folder_id=?,sort_order=? WHERE id=? AND owner_user_id=?',[$parent,++$order,$goal['id'],$this->uid()]);
        }
        $order = $this->lastFolderOrder($parent);
        foreach ($this->db->all('SELECT id FROM goal_folders WHERE owner_user_id=? AND parent_id=? ORDER BY sort_order,id',[$this->uid(),$id]) as $child) {
            $this->db->run('UPDATE goal_folders SET parent_id=?,sort_order=? WHERE id=? AND owner_user_id=?',[$parent,++$order,$child['id'],$this->uid()]);
        }
        $this->db->run('DELETE FROM goal_folders WHERE id=? AND owner_user_id=?',[$id,$this->uid()]);
    }

    public function moveFolder(array $data): void
    {
        $this->lockOrganization();
        $id = $this->folderId($data['id'] ?? null);
        $before = $this->folderId($data['before_id'] ?? null);
        if (!$id || $id === $before) fail('error_validation');
        $folder = $this->ownedFolder($id);
        $parent = $folder['parent_id'] === null ? null : (int) $folder['parent_id'];
        if ($before) {
            $anchor = $this->ownedFolder($before);
            if (($anchor['parent_id'] === null ? null : (int) $anchor['parent_id']) !== $parent) fail('error_validation');
        }
        $ids = array_map('intval',array_column($this->db->all('SELECT id FROM goal_folders WHERE owner_user_id=? AND parent_id <=> ? AND id<>? ORDER BY sort_order,id',[$this->uid(),$parent,$id]),'id'));
        array_splice($ids,$before ? array_search($before,$ids,true) : count($ids),0,[$id]);
        foreach ($ids as $order=>$folder) $this->db->run('UPDATE goal_folders SET sort_order=? WHERE id=? AND owner_user_id=?',[$order,$folder,$this->uid()]);
    }

    public function move(array $data): void
    {
        $this->lockOrganization();
        $goal = $this->owned((int) ($data['id'] ?? 0));
        $folder = $this->folderId($data['folder_id'] ?? null);
        $before = empty($data['before_id']) ? null : $this->owned((int) $data['before_id']);
        if ($before && ((int) $before['id'] === (int) $goal['id'] || ($before['folder_id'] === null ? null : (int) $before['folder_id']) !== $folder)) fail('error_validation');
        $ids = array_map('intval',array_column($this->db->all('SELECT id FROM goals WHERE owner_user_id=? AND folder_id <=> ? AND id<>? ORDER BY sort_order,id DESC',[$this->uid(),$folder,$goal['id']]),'id'));
        $at = $before ? array_search((int) $before['id'],$ids,true) : count($ids);
        array_splice($ids,$at,0,[(int) $goal['id']]);
        foreach ($ids as $order=>$id) $this->db->run('UPDATE goals SET folder_id=?,sort_order=? WHERE id=? AND owner_user_id=?',[$folder,$order,$id,$this->uid()]);
    }

    public function delete(array $data): void
    {
        $this->lockOrganization();
        $goal = $this->owned((int) ($data['id'] ?? 0));
        // Cascades remove associations only; the activities and their history remain.
        if ((new LifeModel($this->db,$this->user))->available()) $this->db->run("DELETE i FROM mindspace_items i JOIN mindspaces m ON m.id=i.mindspace_id WHERE i.kind='goal' AND m.owner_user_id=? AND JSON_UNQUOTE(JSON_EXTRACT(i.content_json,'$.goal_id'))=?",[$this->uid(),(string)$goal['id']]);
        $this->db->run('DELETE FROM goals WHERE id=? AND owner_user_id=?', [$goal['id'],$this->uid()]);
    }

    private function ids(mixed $ids): array
    {
        if (!is_array($ids) || !array_is_list($ids) || count($ids)>200) fail('error_validation');
        foreach ($ids as $id) {
            if (!is_int($id) || $id<1) fail('error_validation');
            $this->owned($id);
        }
        return array_values(array_unique($ids));
    }

    private function replaceActivity(string $kind, int $id, array $ids): void
    {
        $this->db->run("DELETE l FROM goal_{$kind}s l JOIN goals g ON g.id=l.goal_id WHERE l.{$kind}_id=? AND g.owner_user_id=?", [$id,$this->uid()]);
        foreach ($ids as $goal) $this->db->run("INSERT INTO goal_{$kind}s(goal_id,{$kind}_id) VALUES (?,?)", [$goal,$id]);
    }

    // Called only after the activity model has authorized and saved the activity.
    public function saveActivity(string $kind, int $id, array $data): void
    {
        if (!$this->available()) return;
        $table = $kind === 'task' ? 'calendar_tasks' : 'habits';
        $entry = $this->db->one("SELECT * FROM $table WHERE id=?", [$id]);
        $card = null;
        if ((int) $entry['owner_user_id'] === $this->uid() && !empty($entry['source_item_id'])) {
            $item = $this->db->one('SELECT i.content_json FROM mindspace_items i JOIN mindspaces m ON m.id=i.mindspace_id WHERE i.id=? AND m.owner_user_id=?', [$entry['source_item_id'],$this->uid()]);
            foreach (json_decode($item['content_json'] ?? '{}',true)['cards'] ?? [] as $candidate) if ($candidate['id'] === $entry['source_card_key']) $card = $candidate;
        }
        if (!array_key_exists('goal_ids',$data)) {
            // Scheduling a card inherits its goals, including older clients.
            if (!$card) return;
            $ids = array_map('intval',array_column($this->db->all('SELECT l.goal_id FROM goal_cards l JOIN goals g ON g.id=l.goal_id WHERE l.item_id=? AND l.card_key=? AND g.owner_user_id=?', [$entry['source_item_id'],$card['id'],$this->uid()]),'goal_id'));
        } else $ids = $this->ids($data['goal_ids']);
        if ($ids && !$card) {
            $previous = $this->db->all("SELECT l.goal_id FROM goal_{$kind}s l JOIN goals g ON g.id=l.goal_id WHERE l.{$kind}_id=? AND g.owner_user_id=?",[$id,$this->uid()]);
            (new ActivityPickerUsage($this->db,$this->user))->record('goal',$ids,array_column($previous,'goal_id'));
        }
        $this->replaceActivity($kind,$id,$ids);
        if ($card) $this->saveCard((int) $entry['source_item_id'],$card,$ids,json_decode($item['content_json'],true));
    }

    private function cardDone(array $card, array $content): bool
    {
        $done = 'done';
        foreach ($content['sprints'] ?? [] as $sprint) if (in_array($card['status'],array_column($sprint['columns'],'id'),true)) $done = $sprint['columns'][2]['id'];
        return $card['status'] === $done;
    }

    private function saveCard(int $item, array $card, array $ids, array $content): void
    {
        $old = $this->db->all('SELECT l.goal_id,l.completed_on FROM goal_cards l JOIN goals g ON g.id=l.goal_id WHERE l.item_id=? AND l.card_key=? AND g.owner_user_id=? ORDER BY l.completed_on DESC', [$item,$card['id'],$this->uid()]);
        (new ActivityPickerUsage($this->db,$this->user))->record('goal',$ids,array_column($old,'goal_id'));
        $date = $this->cardDone($card,$content) ? ($old[0]['completed_on'] ?? $this->today()) : null;
        $this->db->run('DELETE l FROM goal_cards l JOIN goals g ON g.id=l.goal_id WHERE l.item_id=? AND l.card_key=? AND g.owner_user_id=?', [$item,$card['id'],$this->uid()]);
        foreach ($ids as $goal) $this->db->run('INSERT INTO goal_cards(goal_id,item_id,card_key,completed_on) VALUES (?,?,?,?)', [$goal,$item,$card['id'],$date]);
        // A card and its scheduled version are one contribution, with the same goals.
        foreach (['task'=>'calendar_tasks','habit'=>'habits'] as $kind=>$table) {
            foreach ($this->db->all("SELECT id FROM $table WHERE source_item_id=? AND source_card_key=? AND owner_user_id=?", [$item,$card['id'],$this->uid()]) as $entry) $this->replaceActivity($kind,(int) $entry['id'],$ids);
        }
    }

    public function syncBoard(int $item, array $rawCards, array $content): void
    {
        if (!$this->available()) return;
        $raw = array_column($rawCards,null,'id');
        $keys = [];
        foreach ($content['cards'] as $card) {
            $keys[] = $card['id'];
            if (array_key_exists('goal_ids',$raw[$card['id']] ?? [])) $this->saveCard($item,$card,$this->ids($raw[$card['id']]['goal_ids']),$content);
            $this->db->run('UPDATE goal_cards l JOIN goals g ON g.id=l.goal_id SET l.completed_on='.($this->cardDone($card,$content) ? 'COALESCE(l.completed_on,?)' : 'NULL').' WHERE l.item_id=? AND l.card_key=? AND g.owner_user_id=?', [...($this->cardDone($card,$content) ? [$this->today()] : []),$item,$card['id'],$this->uid()]);
        }
        $this->db->run('DELETE l FROM goal_cards l JOIN goals g ON g.id=l.goal_id WHERE l.item_id=? AND g.owner_user_id=?'.($keys ? ' AND l.card_key NOT IN ('.implode(',',array_fill(0,count($keys),'?')).')' : ''), [$item,$this->uid(),...$keys]);
    }
}
