<?php
declare(strict_types=1);

final class LifeModel extends BaseModel
{
    public function available(): bool
    {
        return (bool) $this->db->one("SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='life_profiles'");
    }
    public function groupsAvailable(): bool
    {
        return (bool) $this->db->one("SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='life_group_members'");
    }
    private function members(int $id): array
    {
        return $this->db->all('SELECT p.item_id,p.category_key,p.archived,i.name FROM life_group_members g JOIN life_profiles p ON p.item_id=g.member_profile_id JOIN mindspace_items i ON i.id=p.item_id WHERE g.group_profile_id=? ORDER BY g.sort_order,p.item_id',[$id]);
    }
    private function saveMembers(int $id, mixed $entries, array $group): void
    {
        if (!is_array($entries) || !array_is_list($entries) || count($entries)<1 || count($entries)>100) fail('life_group_members_required');
        $ids=[];
        foreach ($entries as $entry) {
            if (!is_array($entry)) fail('error_validation');
            if (isset($entry['profile_id'])) {
                $memberId=self::integer($entry['profile_id'],1,PHP_INT_MAX);
                $member=$this->row($memberId,true,true);
                if (($member['profile_kind'] ?? 'individual') !== 'individual' || $memberId === $id) fail('error_validation');
            } else {
                $item=(new MindSpacesModel($this->db,$this->user))->create([
                    'kind'=>'life','name'=>Validate::text($entry,'name',120),'category_key'=>self::key($entry['category_key'] ?? ''),
                    'client_key'=>self::uuid($entry['client_key'] ?? null),'mindspace_id'=>$group['mindspace_id'],
                    'parent_id'=>$group['parent_id'],'scale_min'=>(int)$group['scale_min'],'scale_max'=>(int)$group['scale_max'],
                ]);
                $memberId=(int)$item['id'];
                if ($memberId === $id || ($this->row($memberId,true)['profile_kind'] ?? 'individual') !== 'individual') fail('error_validation');
            }
            if (in_array($memberId,$ids,true)) fail('error_duplicate',409);
            $ids[]=$memberId;
        }
        $this->db->run('DELETE FROM life_group_members WHERE group_profile_id=?',[$id]);
        foreach ($ids as $position=>$memberId) $this->db->run('INSERT INTO life_group_members(group_profile_id,member_profile_id,sort_order) VALUES (?,?,?)',[$id,$memberId,$position]);
    }
    private function ready(): void { if (!$this->available()) fail('life_setup',503); }
    private static function key(mixed $value): string
    {
        if (!is_string($value) || !preg_match('/^[a-zA-Z0-9-]{1,64}$/D',$value)) fail('error_validation');
        return $value;
    }
    private static function uuid(mixed $value): string
    {
        if (!is_string($value) || !preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/D',$value)) fail('error_validation');
        return $value;
    }
    private static function integer(mixed $value, int $min, int $max): int
    {
        if (!is_int($value) || $value < $min || $value > $max) fail('error_validation');
        return $value;
    }
    private static function flag(mixed $value): int
    {
        if (!in_array($value,[true,false,0,1],true)) fail('error_validation');
        return (int) $value;
    }
    private static function scale(array $data): array
    {
        $min = self::integer($data['scale_min'] ?? 0,-1000000,1000000);
        $max = self::integer($data['scale_max'] ?? 10,-1000000,1000000);
        if ($min >= $max) fail('life_scale_invalid');
        return [$min,$max];
    }
    public function catalog(): array
    {
        $row = $this->db->one('SELECT * FROM life_settings WHERE user_id=?',[$this->uid()]);
        return ($row ? json_decode($row['catalog_json'],true,32,JSON_THROW_ON_ERROR) : LifeCatalog::defaults()) + ['version'=>$row ? (int)$row['version'] : 0];
    }
    public function saveCatalog(array $data): array
    {
        $this->ready();
        $this->db->one('SELECT id FROM users WHERE id=? FOR UPDATE',[$this->uid()]);
        $catalog = $this->catalog();
        if (($data['version'] ?? -1) !== $catalog['version']) fail('error_mindspace_conflict',409);
        $entity = Validate::choice($data['entity'] ?? '',['types','aspects']);
        $entry = $data['entry'] ?? null;
        if (!is_array($entry)) fail('error_validation');
        $id = self::key($entry['id'] ?? '');
        $nodes = array_column($catalog[$entity],null,'id');
        if (!isset($nodes[$id]) && count($nodes) >= 1000) fail('error_validation');
        $name = Validate::text($entry,'name',80);
        $clean = ['id'=>$id,'name'=>$name,'archived'=>(bool)self::flag($entry['archived'] ?? false)];
        if (isset($nodes[$id]['name_en']) && $name === $nodes[$id]['name']) $clean['name_en']=$nodes[$id]['name_en'];
        if ($entity === 'aspects') {
            $kind = Validate::choice($entry['event_kind'] ?? ($nodes[$id]['event_kind'] ?? 'experience'),['experience','reflection','achievement','plan']);
            if (isset($nodes[$id]) && ($nodes[$id]['event_kind'] ?? 'experience') !== $kind) fail('error_validation');
            $parent = empty($entry['parent_id']) ? null : self::key($entry['parent_id']);
            if ($parent && (!isset($nodes[$parent]) || $nodes[$parent]['archived'] || ($nodes[$parent]['event_kind'] ?? 'experience') !== $kind)) fail('error_validation');
            $color = $entry['color'] ?? '#8e78b8';
            if (!is_string($color) || !preg_match('/^#[a-fA-F0-9]{6}$/D',$color)) fail('error_validation');
            $clean += ['parent_id'=>$parent,'color'=>$color,'event_kind'=>$kind];
        }
        foreach ($nodes as $other) if ($other['id'] !== $id && !$other['archived'] && ($other['event_kind'] ?? 'experience') === ($clean['event_kind'] ?? 'experience') && ($other['parent_id'] ?? null) === ($clean['parent_id'] ?? null) && mb_strtolower($other['name']) === mb_strtolower($name)) fail('error_duplicate',409);
        $nodes[$id] = $clean;
        if ($entity === 'aspects') foreach ($nodes as $node) {
            $seen = []; $cursor = $node['id'];
            while ($cursor) {
                if (isset($seen[$cursor]) || count($seen) >= 8 || !isset($nodes[$cursor])) fail('error_validation');
                $seen[$cursor] = true; $cursor = $nodes[$cursor]['parent_id'];
            }
        }
        $catalog[$entity] = array_values($nodes);
        $version = $catalog['version']+1; unset($catalog['version']);
        $this->db->run('INSERT INTO life_settings(user_id,catalog_json,version) VALUES (?,?,?) ON DUPLICATE KEY UPDATE catalog_json=VALUES(catalog_json),version=VALUES(version)',[$this->uid(),json_encode($catalog,JSON_THROW_ON_ERROR),$version]);
        return $catalog + ['version'=>$version];
    }
    private function nativeItem(int $id, ?string $kind = null): array
    {
        $row = $this->db->one('SELECT i.*,m.owner_user_id FROM mindspace_items i JOIN mindspaces m ON m.id=i.mindspace_id WHERE i.id=? AND m.owner_user_id=?',[$id,$this->uid()]);
        if (!$row || ($kind && $row['kind'] !== $kind)) fail('error_not_found',404);
        return $row;
    }
    private function row(int $id, bool $owner = false, bool $lock = false): array
    {
        $this->ready();
        $row = $this->db->one('SELECT p.*,i.name,i.mindspace_id,i.parent_id,m.owner_user_id,u.name AS owner_name,u.email AS owner_email FROM life_profiles p JOIN mindspace_items i ON i.id=p.item_id JOIN mindspaces m ON m.id=i.mindspace_id JOIN users u ON u.id=m.owner_user_id AND u.status=\'active\' WHERE p.item_id=?'.($lock ? ' FOR UPDATE' : ''),[$id]);
        if (!$row) fail('error_not_found',404);
        $mine = (int)$row['owner_user_id'] === $this->uid();
        if (!$mine && ($owner || !$this->db->one("SELECT id FROM life_shares WHERE profile_id=? AND recipient_email=? AND status='accepted'",[$id,$this->user['email']]))) fail('error_not_found',404);
        $row['permission'] = $mine ? 'owner' : 'viewer';
        return $row;
    }
    public function initialize(int $itemId, array $data): void
    {
        $this->ready();
        $item = $this->nativeItem($itemId,'life');
        $profileKind=Validate::choice($data['profile_kind'] ?? 'individual',['individual','group']);
        if ($profileKind==='group' && !$this->groupsAvailable()) fail('life_groups_setup',503);
        $category = self::key($data['category_key'] ?? 'personal');
        $types = array_column($this->catalog()['types'],null,'id');
        if ($profileKind!=='group' && (!isset($types[$category]) || $types[$category]['archived'])) fail('error_validation');
        [$min,$max] = self::scale($data);
        if (!empty($data['content_folder_id'])) $folder = $this->nativeItem((int)$data['content_folder_id'],'folder');
        else {
            $folder = (new MindSpacesModel($this->db,$this->user))->create(['kind'=>'folder','name'=>mb_substr($item['name'].' · My Life',0,120),'mindspace_id'=>$item['mindspace_id'],'parent_id'=>$item['parent_id'],'client_key'=>self::randomKey()]);
        }
        $this->db->run('INSERT INTO life_profiles(item_id,category_key,description,scale_min,scale_max,content_folder_id) VALUES (?,?,?,?,?,?)',[$itemId,$category,Validate::text($data,'description',5000,false),$min,$max,$folder['id']]);
        if ($profileKind==='group') {
            $this->db->run("UPDATE life_profiles SET profile_kind='group' WHERE item_id=?",[$itemId]);
            $this->saveMembers($itemId,$data['members'] ?? [],$item+['scale_min'=>$min,'scale_max'=>$max]);
        }
    }
    private static function randomKey(): string
    {
        $key = bin2hex(random_bytes(16));
        return substr($key,0,8).'-'.substr($key,8,4).'-'.substr($key,12,4).'-'.substr($key,16,4).'-'.substr($key,20);
    }
    public function saveProfile(array $data): array
    {
        $row = $this->row((int)($data['id'] ?? 0),true,true);
        if (($data['version'] ?? 0) !== (int)$row['version']) fail('error_mindspace_conflict',409);
        $category = self::key($data['category_key'] ?? $row['category_key']);
        $types = array_column($this->catalog()['types'],null,'id');
        if (($row['profile_kind'] ?? 'individual')!=='group' && (!isset($types[$category]) || ($types[$category]['archived'] && $category !== $row['category_key']))) fail('error_validation');
        [$min,$max] = self::scale($data + $row);
        $folder = array_key_exists('content_folder_id',$data) ? $data['content_folder_id'] : $row['content_folder_id'];
        if ($folder) $this->nativeItem((int)$folder,'folder');
        $this->db->run('UPDATE life_profiles SET category_key=?,description=?,scale_min=?,scale_max=?,content_folder_id=?,archived=?,version=version+1 WHERE item_id=?',[$category,Validate::text($data + $row,'description',5000,false),$min,$max,$folder ?: null,self::flag($data['archived'] ?? (int)$row['archived']),$row['item_id']]);
        if (array_key_exists('members',$data)) {
            if (($row['profile_kind'] ?? 'individual') !== 'group') fail('error_validation');
            $this->saveMembers((int)$row['item_id'],$data['members'],array_replace($row,['scale_min'=>$min,'scale_max'=>$max]));
        }
        return $this->profile((int)$row['item_id']);
    }
    public function data(): array
    {
        if (!$this->available()) return ['available'=>false,'profiles'=>[],'resources'=>[],'incoming'=>[]];
        $profiles = $this->db->all('SELECT p.*,i.name,i.mindspace_id,i.parent_id,m.owner_user_id FROM life_profiles p JOIN mindspace_items i ON i.id=p.item_id JOIN mindspaces m ON m.id=i.mindspace_id WHERE m.owner_user_id=? ORDER BY i.name,i.id',[$this->uid()]);
        foreach ($profiles as &$profile) $profile['permission']='owner'; unset($profile);
        $profileKindColumn=$this->groupsAvailable()?"p.profile_kind":"'individual' AS profile_kind";
        $verified = $this->verifiedInvitation();
        $incoming = $this->db->all("SELECT s.id,s.profile_id,s.status,i.name,u.name AS owner_name,p.category_key,$profileKindColumn FROM life_shares s JOIN life_profiles p ON p.item_id=s.profile_id JOIN mindspace_items i ON i.id=p.item_id JOIN mindspaces m ON m.id=i.mindspace_id JOIN users u ON u.id=m.owner_user_id AND u.status='active' WHERE s.recipient_email=? AND s.status IN ('pending','accepted') $verified ORDER BY s.id DESC",[$this->user['email']]);
        foreach ($incoming as $share) if ($share['status']==='accepted') $profiles[]=['item_id'=>$share['profile_id'],'name'=>$share['name'],'category_key'=>$share['category_key'],'profile_kind'=>$share['profile_kind'],'permission'=>'viewer','archived'=>0,'owner_name'=>$share['owner_name']];
        $resources = $this->db->all('SELECT r.id,r.profile_id,r.event_id,r.item_id,r.goal_id,p.name AS profile_name,e.title AS event_title FROM life_resources r JOIN mindspace_items p ON p.id=r.profile_id JOIN mindspaces m ON m.id=p.mindspace_id LEFT JOIN life_events e ON e.id=r.event_id WHERE m.owner_user_id=?',[$this->uid()]);
        return ['available'=>true,'groups_available'=>$this->groupsAvailable(),'catalog'=>$this->catalog(),'profiles'=>$profiles,'resources'=>$resources,'incoming'=>$incoming];
    }
    public function profile(int $id): array
    {
        $profile = $this->row($id); $mine = $profile['permission']==='owner';
        $events = $this->db->all('SELECT * FROM life_events WHERE profile_id=?'.($mine ? '' : ' AND is_shared=1').' ORDER BY occurred_on DESC,id DESC',[$id]);
        foreach ($events as &$event) { $event['ratings']=json_decode($event['ratings_json'],true,32,JSON_THROW_ON_ERROR); $event['participants']=json_decode($event['participants_json'] ?? '[]',true,32,JSON_THROW_ON_ERROR); unset($event['ratings_json'],$event['participants_json'],$event['client_key']); } unset($event);
        $resources = $this->db->all('SELECT r.id,r.profile_id,r.event_id,r.item_id,r.goal_id,r.is_shared,COALESCE(g.name,i.name,r.saved_name) AS name,i.kind,g.status AS goal_status,g.target_date FROM life_resources r LEFT JOIN mindspace_items i ON i.id=r.item_id LEFT JOIN goals g ON g.id=r.goal_id LEFT JOIN life_events e ON e.id=r.event_id WHERE r.profile_id=?'.($mine ? '' : ' AND r.is_shared=1 AND (r.event_id IS NULL OR e.is_shared=1)').' ORDER BY r.id',[$id]);
        $comments = $this->db->all('SELECT c.*,u.name AS author_name FROM life_comments c JOIN life_events e ON e.id=c.event_id JOIN users u ON u.id=c.user_id WHERE e.profile_id=?'.($mine ? '' : ' AND e.is_shared=1').' ORDER BY c.id',[$id]);
        $owner = $this->db->one('SELECT u.id,u.email,s.language,s.timezone FROM users u JOIN user_settings s ON s.user_id=u.id WHERE u.id=?',[$profile['owner_user_id']]);
        $catalog = $mine ? $this->catalog() : (new self($this->db,$owner))->catalog();
        if (!$mine) {
            $used = [];
            foreach ($events as $event) foreach (array_merge($event['ratings'],...array_column($event['participants'],'ratings')) as $rating) foreach ($rating['path'] as $node) $used[$node['id']]=true;
            $catalog['aspects']=array_values(array_filter($catalog['aspects'],fn($node)=>isset($used[$node['id']])));
            $catalog['types']=array_values(array_filter($catalog['types'],fn($type)=>in_array($type['id'],array_merge([$profile['category_key']],...array_map(fn($event)=>array_column($event['participants'],'category_key'),$events)),true)));
            unset($profile['content_folder_id'],$profile['mindspace_id'],$profile['parent_id'],$profile['owner_email']);
        }
        $profile += ['members'=>$mine && ($profile['profile_kind'] ?? 'individual')==='group' ? $this->members($id) : [],'events'=>$events,'resources'=>$resources,'comments'=>$comments,'catalog'=>$catalog,
            'shares'=>$mine ? $this->db->all('SELECT id,recipient_email,status FROM life_shares WHERE profile_id=? ORDER BY id',[$id]) : []];
        return $profile;
    }
    private function event(int $id, bool $owner = false): array
    {
        $event = $this->db->one('SELECT * FROM life_events WHERE id=?'.($owner ? ' FOR UPDATE' : ''),[$id]);
        if (!$event) fail('error_not_found',404);
        $profile = $this->row((int)$event['profile_id'],$owner);
        if ($profile['permission'] !== 'owner' && !$event['is_shared']) fail('error_not_found',404);
        return [$event,$profile];
    }
    private function cleanRatings(mixed $ratings, array $previous, string $kind, int $min, int $max): array
    {
        if (!is_array($ratings) || !array_is_list($ratings) || count($ratings)>30) fail('error_validation');
        $aspects = array_column($this->catalog()['aspects'],null,'id');
        $previous=array_column($previous,null,'aspect_id');
        $clean = []; $seen=[];
        foreach ($ratings as $rating) {
            if (!is_array($rating)) fail('error_validation');
            $aspectId=self::key($rating['aspect_id'] ?? '');
            if (isset($seen[$aspectId])) fail('error_validation');
            $seen[$aspectId]=true;
            $value=self::integer($rating['value'] ?? null,$min,$max);
            // An existing observation keeps its original classification and labels.
            $path=$previous[$aspectId]['path'] ?? [];
            if (!$path) {
                $cursor=$aspectId; $visited=[];
                while ($cursor) {
                    if (!isset($aspects[$cursor]) || $aspects[$cursor]['archived'] || ($aspects[$cursor]['event_kind'] ?? 'experience') !== $kind || isset($visited[$cursor]) || count($visited)>=8) fail('error_validation');
                    $visited[$cursor]=true; $node=$aspects[$cursor];
                    array_unshift($path,array_intersect_key($node,array_flip(['id','name','name_en','color'])));
                    $cursor=$node['parent_id'];
                }
            }
            $clean[]=['aspect_id'=>$aspectId,'value'=>$value,'path'=>$path];
        }
        return $clean;
    }
    public function saveEvent(array $data): array
    {
        $profile = $this->row((int)($data['profile_id'] ?? 0),true,true);
        $id = (int)($data['id'] ?? 0); $old = null;
        if ($id) {
            [$old] = $this->event($id,true);
            if ($old['profile_id'] !== $profile['item_id']) fail('error_not_found',404);
            if (($data['version'] ?? 0) !== (int)$old['version']) fail('error_mindspace_conflict',409);
        } else {
            $key = self::uuid($data['client_key'] ?? null);
            if ($retry=$this->db->one('SELECT id FROM life_events WHERE profile_id=? AND client_key=?',[$profile['item_id'],$key])) return $this->profile((int)$profile['item_id']) + ['saved_event_id'=>(int)$retry['id']];
        }
        $precision = Validate::choice($data['date_precision'] ?? 'day',['day','month','year']);
        $kind = Validate::choice($data['kind'] ?? 'experience',['experience','reflection','achievement','plan']);
        $date = Validate::date($data['occurred_on'] ?? '');
        if ($precision==='month') $date=substr($date,0,7).'-01';
        if ($precision==='year') $date=substr($date,0,4).'-01-01';
        $min = (int)($old['scale_min'] ?? $profile['scale_min']); $max = (int)($old['scale_max'] ?? $profile['scale_max']);
        $previous=$old && $old['kind']===$kind ? json_decode($old['ratings_json'],true,32,JSON_THROW_ON_ERROR) : [];
        $clean=$this->cleanRatings($data['ratings'] ?? [],$previous,$kind,$min,$max);
        $participants=[];
        if (($profile['profile_kind'] ?? 'individual')==='group') {
            $entries=$data['participants'] ?? ($old ? json_decode($old['participants_json'] ?? '[]',true,32,JSON_THROW_ON_ERROR) : []);
            if (!is_array($entries) || !array_is_list($entries) || count($entries)>100) fail('error_validation');
            $members=array_column($this->members((int)$profile['item_id']),null,'item_id');
            $oldEntries=$old ? array_column(json_decode($old['participants_json'] ?? '[]',true,32,JSON_THROW_ON_ERROR),null,'member_id') : [];
            $seen=[];
            foreach ($entries as $entry) {
                if (!is_array($entry)) fail('error_validation');
                $memberId=self::integer($entry['member_id'] ?? null,1,PHP_INT_MAX);
                if (isset($seen[$memberId]) || (!isset($members[$memberId]) && !isset($oldEntries[$memberId]))) fail('error_validation');
                $seen[$memberId]=true;
                $snapshot=$oldEntries[$memberId] ?? $members[$memberId];
                $memberKind=Validate::choice($entry['kind'] ?? $kind,['experience','reflection','achievement','plan']);
                $previousKind=$oldEntries[$memberId]['kind'] ?? ($old['kind'] ?? null);
                $ratings=$this->cleanRatings($entry['ratings'] ?? [],$previousKind===$memberKind ? ($oldEntries[$memberId]['ratings'] ?? []) : [],$memberKind,$min,$max);
                $description=Validate::text($entry,'description',10000,false);
                if ($ratings || $description!=='') $participants[]=['member_id'=>$memberId,'name'=>$snapshot['name'],'category_key'=>$snapshot['category_key'],'kind'=>$memberKind,'description'=>$description,'ratings'=>$ratings];
            }
        } elseif (!empty($data['participants'])) fail('error_validation');
        $values=[Validate::text($data,'title',190),$date,$precision,$kind,Validate::text($data,'description',20000,false),$min,$max,json_encode($clean,JSON_THROW_ON_ERROR),self::flag($data['is_shared'] ?? false)];
        if ($old) $this->db->run('UPDATE life_events SET title=?,occurred_on=?,date_precision=?,kind=?,description=?,scale_min=?,scale_max=?,ratings_json=?,is_shared=?,version=version+1 WHERE id=?',[...$values,$id]);
        else $this->db->run('INSERT INTO life_events(title,occurred_on,date_precision,kind,description,scale_min,scale_max,ratings_json,is_shared,profile_id,client_key) VALUES (?,?,?,?,?,?,?,?,?,?,?)',[...$values,$profile['item_id'],$key]);
        if (!$old) $id=$this->db->id();
        if (($profile['profile_kind'] ?? 'individual')==='group') $this->db->run('UPDATE life_events SET participants_json=? WHERE id=?',[json_encode($participants,JSON_THROW_ON_ERROR),$id]);
        return $this->profile((int)$profile['item_id']) + ['saved_event_id'=>(int)$id];
    }
    public function deleteEvent(array $data): array
    {
        [$event] = $this->event((int)($data['id'] ?? 0),true);
        if (($data['version'] ?? 0)!==(int)$event['version']) fail('error_mindspace_conflict',409);
        // Files remain in their folder; their association moves to the profile.
        $this->db->run('UPDATE life_resources SET is_shared=0 WHERE event_id=?',[$event['id']]);
        $this->db->run('DELETE FROM life_events WHERE id=?',[$event['id']]);
        return $this->profile((int)$event['profile_id']);
    }
    public function createResource(array $data): array
    {
        $profile=$this->row((int)($data['profile_id'] ?? 0),true,true);
        $key=self::uuid($data['client_key'] ?? null);
        $existing=$this->db->one('SELECT * FROM life_resources WHERE profile_id=? AND client_key=?',[$profile['item_id'],$key]);
        if ($existing) return $this->resourceResult($existing);
        $eventId=empty($data['event_id']) ? null : (int)$data['event_id'];
        if ($eventId) { [$event]=$this->event($eventId,true); if ($event['profile_id']!==$profile['item_id']) fail('error_not_found',404); }
        $goal=null;
        if (!empty($data['item_id'])) {
            $item=$this->nativeItem((int)$data['item_id']);
            if (!in_array($item['kind'],['notes','diagram','spreadsheet','kanban','scrum','habits','files','goal'],true)) fail('error_validation');
            if ($item['kind']==='goal') $goal=$this->db->one('SELECT * FROM goals WHERE id=? AND owner_user_id=?',[(int)(json_decode($item['content_json'],true)['goal_id'] ?? 0),$this->uid()]);
        } else {
            if (!$profile['content_folder_id']) fail('life_choose_folder');
            $folder=$this->nativeItem((int)$profile['content_folder_id'],'folder');
            $kind=Validate::choice($data['kind'] ?? '',['notes','diagram','spreadsheet','kanban','habits','files','goal']);
            $name=Validate::text($data,'name',120);
            if ($kind==='goal') {
                $goal=!empty($data['goal_id']) ? $this->db->one('SELECT * FROM goals WHERE id=? AND owner_user_id=?',[(int)$data['goal_id'],$this->uid()]) : (new GoalsModel($this->db,$this->user))->save(['name'=>$name,'description'=>'','status'=>'active']);
                if (!$goal) fail('error_not_found',404);
                $name=$goal['name'];
            }
            $item=(new MindSpacesModel($this->db,$this->user))->create(['kind'=>$kind,'name'=>mb_substr($name,0,120),'parent_id'=>$folder['id'],'mindspace_id'=>$folder['mindspace_id'],'client_key'=>$key,'goal_id'=>$goal['id'] ?? null,'template'=>$data['template'] ?? 'blank','language'=>$this->user['language'] ?? 'en']);
            $this->db->run('INSERT IGNORE INTO life_managed_items(item_id) VALUES (?)',[$item['id']]);
        }
        $this->db->run('INSERT INTO life_resources(profile_id,event_id,item_id,goal_id,client_key,saved_name,is_shared) VALUES (?,?,?,?,?,?,?)',[$profile['item_id'],$eventId,$item['id'],$goal['id'] ?? null,$key,$item['name'],self::flag($data['is_shared'] ?? false)]);
        return $this->resourceResult($this->db->one('SELECT * FROM life_resources WHERE id=?',[$this->db->id()]));
    }
    private function resourceResult(array $link): array
    {
        $items=(new MindSpacesModel($this->db,$this->user))->get()['items'];
        return ['profile'=>$this->profile((int)$link['profile_id']),'item'=>array_values(array_filter($items,fn($item)=>$item['id']===$link['item_id']))[0] ?? null,'resource_id'=>$link['id']];
    }
    public function updateResource(array $data): array
    {
        $link=$this->db->one('SELECT * FROM life_resources WHERE id=? FOR UPDATE',[(int)($data['id'] ?? 0)]);
        if (!$link) fail('error_not_found',404);
        $this->row((int)$link['profile_id'],true);
        if (!empty($data['detach'])) $this->db->run('DELETE FROM life_resources WHERE id=?',[$link['id']]);
        else $this->db->run('UPDATE life_resources SET is_shared=? WHERE id=?',[self::flag($data['is_shared'] ?? false),$link['id']]);
        return $this->profile((int)$link['profile_id']);
    }
    private function authorizedResource(int $id): array
    {
        $link=$this->db->one('SELECT * FROM life_resources WHERE id=?',[$id]);
        if (!$link || !$link['item_id']) fail('error_not_found',404);
        $profile=$this->row((int)$link['profile_id']);
        if ($profile['permission']!=='owner') {
            if (!$link['is_shared']) fail('error_not_found',404);
            if ($link['event_id']) $this->event((int)$link['event_id']);
        }
        $owner=$this->db->one('SELECT u.id,u.email,s.language,s.timezone FROM users u JOIN user_settings s ON s.user_id=u.id WHERE u.id=?',[$profile['owner_user_id']]);
        return [$link,$profile,$owner];
    }
    public function resource(int $id): array
    {
        [$link,$profile,$owner]=$this->authorizedResource($id);
        $catalog=(new MindSpacesModel($this->db,$owner))->get();
        $item=array_values(array_filter($catalog['items'],fn($item)=>$item['id']===$link['item_id']))[0] ?? null;
        if (!$item) fail('error_not_found',404);
        $result=['item'=>$item,'editable'=>$profile['permission']==='owner','resource_id'=>$id];
        if ($item['kind']==='diagram') $result['diagram']=array_values(array_filter((new DiagramsModel($this->db,$owner))->list(),fn($d)=>$d['id']===$item['diagram_id']))[0] ?? null;
        if ($item['kind']==='goal') $result['goal']=$this->db->one('SELECT * FROM goals WHERE id=? AND owner_user_id=?',[$link['goal_id'],$owner['id']]);
        if ($item['kind']==='files') $result['library']=(new FileLibraryModel($this->db,$owner))->listing(['id'=>$item['id']]);
        if ($item['kind']==='habits') {
            $ids=$item['content']['habit_ids'] ?? [];
            $result['habits']=$ids ? $this->db->all('SELECT id,name,description,goal,unit,status FROM habits WHERE owner_user_id=? AND id IN ('.implode(',',array_fill(0,count($ids),'?')).')',[$owner['id'],...$ids]) : [];
        }
        return $result;
    }
    public function file(array $data): LibraryDownload
    {
        [$link,,$owner]=$this->authorizedResource((int)($data['resource_id'] ?? 0));
        return (new FileLibraryModel($this->db,$owner))->download(['id'=>$link['item_id'],'entry_id'=>(int)($data['id'] ?? 0)]);
    }
    private function verifiedInvitation(): string
    {
        return (new InvitationEmails($this->db, $this->user))->linksAvailable()
            ? 'AND NOT EXISTS (SELECT 1 FROM invitation_links WHERE life_share_id=s.id)' : '';
    }
    public function share(array $data): array
    {
        $profile=$this->row((int)($data['profile_id'] ?? 0),true,true);
        if (!empty($data['id'])) {
            $this->db->run("UPDATE life_shares SET status='revoked' WHERE id=? AND profile_id=?",[(int)$data['id'],$profile['item_id']]);
        } else {
            $email=Validate::email($data['email'] ?? '');
            if (mb_strtolower($email)===mb_strtolower($this->user['email'])) fail('error_validation');
            $existing = $this->db->one('SELECT id,status FROM life_shares WHERE profile_id=? AND recipient_email=? FOR UPDATE', [$profile['item_id'], $email]);
            if (!$existing || !in_array($existing['status'], ['accepted','pending'], true)) {
                if ($existing) $this->db->run("UPDATE life_shares SET status='pending',created_at=UTC_TIMESTAMP() WHERE id=?", [$existing['id']]);
                else $this->db->run("INSERT INTO life_shares(profile_id,recipient_email) VALUES (?,?)", [$profile['item_id'], $email]);
                $shareId = $existing['id'] ?? $this->db->id();
                $emails = new InvitationEmails($this->db, $this->user);
                $emails->schedule('life', [$shareId], $email, $emails->recipient($email));
            }
        }
        return $this->profile((int)$profile['item_id']);
    }
    public function respondShare(array $data): array
    {
        $status=Validate::choice($data['status'] ?? '',['accepted','declined']);
        $verified = $this->verifiedInvitation();
        $share=$this->db->one("SELECT s.* FROM life_shares s WHERE s.id=? AND s.recipient_email=? AND s.status IN ('pending','accepted') $verified FOR UPDATE",[(int)($data['id'] ?? 0),$this->user['email']]);
        if (!$share) fail('error_not_found',404);
        $this->db->run('UPDATE life_shares SET status=? WHERE id=?',[$status,$share['id']]);
        return $this->data();
    }
    public function saveComment(array $data): array
    {
        [$event]=$this->event((int)($data['event_id'] ?? 0));
        $body=Validate::text($data,'body',5000);
        $id=(int)($data['id'] ?? 0);
        if ($id) {
            $comment=$this->db->one('SELECT * FROM life_comments WHERE id=? AND event_id=? AND user_id=? FOR UPDATE',[$id,$event['id'],$this->uid()]);
            if (!$comment) fail('error_not_found',404);
            if (($data['version'] ?? 0)!==(int)$comment['version']) fail('error_mindspace_conflict',409);
            $this->db->run('UPDATE life_comments SET body=?,version=version+1 WHERE id=?',[$body,$id]);
        } else $this->db->run('INSERT INTO life_comments(event_id,user_id,body) VALUES (?,?,?)',[$event['id'],$this->uid(),$body]);
        return $this->profile((int)$event['profile_id']);
    }
    public function deleteComment(array $data): array
    {
        $comment=$this->db->one('SELECT * FROM life_comments WHERE id=? FOR UPDATE',[(int)($data['id'] ?? 0)]);
        if (!$comment) fail('error_not_found',404);
        [$event,$profile]=$this->event((int)$comment['event_id']);
        if ($profile['permission']!=='owner' && (int)$comment['user_id']!==$this->uid()) fail('error_forbidden',403);
        $this->db->run('DELETE FROM life_comments WHERE id=?',[$comment['id']]);
        return $this->profile((int)$event['profile_id']);
    }
    // Life sharing is selective. Folder shares never implicitly expose profiles
    // or the documents created for their private history.
    public function protectedItems(): array
    {
        if (!$this->available()) return [];
        return array_map('intval',array_column($this->db->all("SELECT id FROM mindspace_items WHERE kind='life' UNION SELECT item_id AS id FROM life_managed_items"),'id'));
    }
}
