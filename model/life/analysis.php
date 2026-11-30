<?php
declare(strict_types=1);

/** Private comparison preferences and permission-filtered observations. */
final class LifeAnalysisModel extends BaseModel
{
    private const MAX_PROFILES = 500;
    private const MAX_SAFE_ID = 9007199254740991;
    private const CONFIG_KEYS = ['profile_ids','aspect_id','scale_mode','scale_key','date_from','date_to','granularity'];

    private function ready(): void
    {
        if (!$this->db->one("SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='life_analysis_views'")) {
            fail('life_analysis_setup',503);
        }
    }

    private static function id(mixed $value, bool $allowZero = false): int
    {
        if (!is_int($value) || $value < ($allowZero ? 0 : 1) || $value > self::MAX_SAFE_ID) fail('error_validation');
        return $value;
    }

    private static function profileIds(mixed $value, bool $allowEmpty = false): array
    {
        if (!is_array($value) || !array_is_list($value) || count($value) > self::MAX_PROFILES || (!$allowEmpty && !$value)) fail('error_validation');
        $ids = array_map(fn($id) => self::id($id),$value);
        if (count(array_unique($ids)) !== count($ids)) fail('error_validation');
        return $ids;
    }

    private static function queryIds(mixed $value): array
    {
        if (!is_string($value) || strlen($value) > self::MAX_PROFILES * 17) fail('error_validation');
        if ($value === '') return [];
        $parts = explode(',',$value);
        if (count($parts) > self::MAX_PROFILES) fail('error_validation');
        $ids = [];
        foreach ($parts as $part) {
            if (!preg_match('/^[1-9][0-9]{0,15}$/D',$part)) fail('error_validation');
            $ids[] = self::id((int)$part);
        }
        return self::profileIds($ids,true);
    }

    private static function config(mixed $config): array
    {
        if (!is_array($config) || array_diff(array_keys($config),self::CONFIG_KEYS) || array_diff(self::CONFIG_KEYS,array_keys($config))) fail('error_validation');
        $ids = self::profileIds($config['profile_ids']);
        $aspect = $config['aspect_id'];
        if (!is_string($aspect) || !preg_match('/^[a-zA-Z0-9-]{1,64}$/D',$aspect)) fail('error_validation');
        $mode = Validate::choice($config['scale_mode'],['relative','original']);
        $scale = $config['scale_key'];
        if (!is_string($scale)) fail('error_validation');
        if ($scale !== '') {
            if (!preg_match('/^(-?(?:0|[1-9][0-9]{0,6})):(-?(?:0|[1-9][0-9]{0,6}))$/D',$scale,$match)) fail('error_validation');
            $min = (int)$match[1]; $max = (int)$match[2];
            if ($min < -1000000 || $max > 1000000 || $min >= $max) fail('error_validation');
            $scale = $min.':'.$max;
        }
        $from = $config['date_from'] === '' ? '' : Validate::date($config['date_from']);
        $to = $config['date_to'] === '' ? '' : Validate::date($config['date_to']);
        if (($from !== '' && $from < '1000-01-01') || ($to !== '' && $to < '1000-01-01') || ($from !== '' && $to !== '' && $from > $to)) fail('error_validation');
        return [
            'profile_ids'=>$ids,'aspect_id'=>$aspect,'scale_mode'=>$mode,'scale_key'=>$scale,
            'date_from'=>$from,'date_to'=>$to,
            'granularity'=>Validate::choice($config['granularity'],['event','day','week','month']),
        ];
    }

    private static function view(array $row): array
    {
        return ['id'=>(int)$row['id'],'name'=>$row['name'],'version'=>(int)$row['version'],
            'config'=>json_decode($row['config_json'],true,32,JSON_THROW_ON_ERROR)];
    }

    public function views(): array
    {
        $this->ready();
        $rows = $this->db->all('SELECT id,name,config_json,version FROM life_analysis_views WHERE owner_user_id=? ORDER BY updated_at DESC,id DESC',[$this->uid()]);
        return ['views'=>array_map(fn($row) => self::view($row),$rows)];
    }

    public function save(array $data): array
    {
        $this->ready();
        $id = self::id($data['id'] ?? 0,true);
        $version = self::id($data['version'] ?? 0,true);
        // Serialize this user's writes and enforce ownership before reading a stored view.
        $this->db->one('SELECT id FROM users WHERE id=? FOR UPDATE',[$this->uid()]);
        if ($id) {
            $old = $this->db->one('SELECT id,version FROM life_analysis_views WHERE id=? AND owner_user_id=? FOR UPDATE',[$id,$this->uid()]);
            if (!$old) fail('error_not_found',404);
            if ($version !== (int)$old['version']) fail('error_mindspace_conflict',409);
        } elseif ($version !== 0) {
            fail('error_validation');
        }
        $name = Validate::text($data,'name',120);
        $config = self::config($data['config'] ?? null);
        $available = array_column($this->accessibleProfiles($config['profile_ids']),'item_id');
        if (array_diff($config['profile_ids'],$available)) fail('error_not_found',404);
        $json = json_encode($config,JSON_THROW_ON_ERROR);
        if ($id) {
            $this->db->run('UPDATE life_analysis_views SET name=?,config_json=?,version=version+1 WHERE id=? AND owner_user_id=?',[$name,$json,$id,$this->uid()]);
        } else {
            $this->db->run('INSERT INTO life_analysis_views(owner_user_id,name,config_json) VALUES (?,?,?)',[$this->uid(),$name,$json]);
            $id = $this->db->id();
        }
        return ['view'=>self::view($this->db->one('SELECT id,name,config_json,version FROM life_analysis_views WHERE id=? AND owner_user_id=?',[$id,$this->uid()]))];
    }

    public function delete(array $data): array
    {
        $this->ready();
        $id = self::id($data['id'] ?? null);
        $version = self::id($data['version'] ?? null);
        $row = $this->db->one('SELECT id,version FROM life_analysis_views WHERE id=? AND owner_user_id=? FOR UPDATE',[$id,$this->uid()]);
        if (!$row) fail('error_not_found',404);
        if ($version !== (int)$row['version']) fail('error_mindspace_conflict',409);
        $this->db->run('DELETE FROM life_analysis_views WHERE id=? AND owner_user_id=?',[$id,$this->uid()]);
        return $this->views();
    }

    private function accessibleProfiles(array $ids): array
    {
        if (!$ids) return [];
        $placeholders = implode(',',array_fill(0,count($ids),'?'));
        return $this->db->all(
            "SELECT p.item_id,i.name,p.category_key,m.owner_user_id,p.scale_min,p.scale_max
             FROM life_profiles p
             JOIN mindspace_items i ON i.id=p.item_id
             JOIN mindspaces m ON m.id=i.mindspace_id
             JOIN users u ON u.id=m.owner_user_id AND u.status='active'
             WHERE p.item_id IN ($placeholders)
             AND (m.owner_user_id=? OR EXISTS (
                 SELECT 1 FROM life_shares s WHERE s.profile_id=p.item_id
                 AND s.recipient_email=? AND s.status='accepted'
             ))",
            [...$ids,$this->uid(),$this->user['email']],
        );
    }

    public function analysis(array $data): array
    {
        $this->ready();
        $ids = self::queryIds($data['ids'] ?? '');
        if (!$ids) return ['profiles'=>[],'unavailable_ids'=>[]];
        // One read snapshot keeps access decisions and returned observations consistent.
        return $this->db->transaction(function () use ($ids): array {
            $rows = $this->accessibleProfiles($ids);
            $profiles = [];
            foreach ($rows as $row) {
                $row['permission'] = (int)$row['owner_user_id'] === $this->uid() ? 'owner' : 'viewer';
                $row['events'] = [];
                $profiles[(int)$row['item_id']] = $row;
            }
            if (!$profiles) return ['profiles'=>[],'unavailable_ids'=>$ids];
            $available = array_keys($profiles);
            $placeholders = implode(',',array_fill(0,count($available),'?'));
            $owned = array_keys(array_filter($profiles,fn($profile) => $profile['permission'] === 'owner'));
            $eventVisibility = $owned ? 'is_shared=1 OR profile_id IN ('.implode(',',array_fill(0,count($owned),'?')).')' : 'is_shared=1';
            $events = $this->db->all(
                "SELECT id,profile_id,title,occurred_on,date_precision,kind,scale_min,scale_max,ratings_json,is_shared
                 FROM life_events WHERE profile_id IN ($placeholders) AND ($eventVisibility) ORDER BY occurred_on,id",
                [...$available,...$owned],
            );
            foreach ($events as $event) {
                $profileId = (int)$event['profile_id'];
                if ($profiles[$profileId]['permission'] !== 'owner' && !(int)$event['is_shared']) continue;
                $event['ratings'] = json_decode($event['ratings_json'],true,32,JSON_THROW_ON_ERROR);
                unset($event['ratings_json'],$event['is_shared']);
                $profiles[$profileId]['events'][] = $event;
            }
            $ownerIds = array_values(array_unique(array_column($rows,'owner_user_id')));
            $owners = implode(',',array_fill(0,count($ownerIds),'?'));
            $settings = $this->db->all("SELECT user_id,catalog_json FROM life_settings WHERE user_id IN ($owners)",$ownerIds);
            $catalogs = [];
            foreach ($settings as $setting) $catalogs[(int)$setting['user_id']] = json_decode($setting['catalog_json'],true,32,JSON_THROW_ON_ERROR);
            foreach ($profiles as &$profile) {
                $catalog = $catalogs[(int)$profile['owner_user_id']] ?? LifeCatalog::defaults();
                // Never transport unrelated private preferences or future catalog fields.
                $catalog = ['types'=>$catalog['types'],'aspects'=>$catalog['aspects']];
                if ($profile['permission'] !== 'owner') {
                    $used = [];
                    foreach ($profile['events'] as $event) foreach ($event['ratings'] as $rating) foreach ($rating['path'] as $node) $used[$node['id']] = true;
                    $catalog['aspects'] = array_values(array_filter($catalog['aspects'],fn($node) => isset($used[$node['id']])));
                    $catalog['types'] = array_values(array_filter($catalog['types'],fn($type) => $type['id'] === $profile['category_key']));
                }
                $profile['catalog'] = $catalog;
            }
            unset($profile);
            return [
                'profiles'=>array_values(array_filter(array_map(fn($id) => $profiles[$id] ?? null,$ids))),
                'unavailable_ids'=>array_values(array_diff($ids,$available)),
            ];
        });
    }
}
