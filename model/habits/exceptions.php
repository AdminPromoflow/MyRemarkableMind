<?php
declare(strict_types=1);

// Exceptions belong to a person's tracking, including for shared habits.
final class HabitExceptions extends BaseModel
{
    public static function empty(): array { return ['rules'=>[], 'included_dates'=>[]]; }

    public function get(int $habit, ?int $user = null): array
    {
        $row = $this->db->one('SELECT settings FROM habit_exceptions WHERE habit_id=? AND user_id=?', [$habit, $user ?? $this->uid()]);
        return $row ? json_decode($row['settings'], true) : self::empty();
    }

    public function attach(array $habits): array
    {
        $settings = [];
        foreach ($this->db->all('SELECT habit_id,settings FROM habit_exceptions WHERE user_id=?', [$this->uid()]) as $row) $settings[$row['habit_id']] = json_decode($row['settings'], true);
        foreach ($habits as &$habit) $habit['exceptions'] = $settings[$habit['id']] ?? self::empty();
        return $habits;
    }

    public static function normalize(mixed $value): array
    {
        if (!is_array($value)) fail('error_validation');
        $rules = $value['rules'] ?? []; $included = $value['included_dates'] ?? [];
        if (!is_array($rules) || !array_is_list($rules) || count($rules) > 500 || !is_array($included) || !array_is_list($included) || count($included) > 1000) fail('error_validation');
        $normalized = self::empty();
        foreach ($rules as $rule) {
            if (!is_array($rule)) fail('error_validation');
            $start = self::date($rule['start_date'] ?? null);
            $end = ($rule['end_date'] ?? null) === null || $rule['end_date'] === '' ? null : self::date($rule['end_date']);
            if ($end && $end < $start) fail('error_end_before_start');
            $days = $rule['weekdays'] ?? [];
            if (!is_array($days) || !array_is_list($days) || count($days) > 7) fail('error_validation');
            foreach ($days as $day) if (!is_int($day) || $day < 1 || $day > 7) fail('error_validation');
            if (!$days && !$end) fail('error_date');
            $days = array_values(array_unique($days)); sort($days);
            $normalized['rules'][] = ['start_date'=>$start, 'end_date'=>$end, 'weekdays'=>$days];
        }
        foreach ($included as $date) $normalized['included_dates'][] = self::date($date);
        $normalized['included_dates'] = array_values(array_unique($normalized['included_dates']));
        sort($normalized['included_dates']);
        return $normalized;
    }

    public static function date(mixed $value): string
    {
        $date = Validate::date($value);
        if ($date < '1000-01-01' || $date > '9998-12-31') fail('error_date');
        return $date;
    }

    public static function excluded(array $entry, string $date): bool
    {
        $settings = $entry['exceptions'] ?? self::empty();
        if (in_array($date, $settings['included_dates'] ?? [], true)) return false;
        foreach ($settings['rules'] ?? [] as $rule) {
            if ($date < $rule['start_date'] || ($rule['end_date'] && $date > $rule['end_date'])) continue;
            if (!$rule['weekdays'] || in_array((int) (new DateTimeImmutable($date))->format('N'), $rule['weekdays'], true)) return true;
        }
        return false;
    }

    // The caller holds the habit lock and has checked the current user's access.
    public function save(int $habit, mixed $settings): void
    {
        $settings = self::normalize($settings);
        $this->db->run('INSERT INTO habit_exceptions(habit_id,user_id,settings) VALUES (?,?,?) ON DUPLICATE KEY UPDATE settings=VALUES(settings)', [$habit, $this->uid(), json_encode($settings, JSON_THROW_ON_ERROR)]);
    }
}
