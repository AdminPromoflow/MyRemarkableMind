<?php
declare(strict_types=1);

final class Schedule
{
    public static function fields(array $d, string $today): array
    {
        $recurrence = Validate::choice($d['recurrence'] ?? 'weekly', ['once','daily','weekly','monthly','yearly','pending']);
        // Pending is an unscheduled activity, with no placeholder date or repeat rule.
        if ($recurrence === 'pending') return ['pending', '[]', null, null, null, null, null];
        $days = Validate::days($recurrence === 'weekly' ? ($d['schedule_days'] ?? [1,2,3,4,5,6,7]) : [1,2,3,4,5,6,7]);
        $start = Validate::date($d['start_date'] ?? $today);
        $end = !empty($d['end_date']) ? Validate::date($d['end_date']) : null;
        if ($end && $end < $start) fail('error_end_before_start');
        $time = self::time($d['scheduled_time'] ?? null);
        $endTime = self::time($d['end_time'] ?? null);
        if ($end === $start && $time !== null && $endTime !== null && $endTime < $time) fail('error_end_before_start');
        return [$recurrence, $days, $start, $end, $time, self::validateRule($d['recurrence_rule'] ?? null, $recurrence, $start), $endTime];
    }

    public static function moved(array $entry, string $date, string $time, bool $habit): array
    {
        $repeat = $entry['recurrence'];
        $days = $entry['schedule_days'];
        $start = $entry['start_date'];
        $end = $entry['end_date'];
        $endTime = $entry['end_time'];
        if ($repeat === 'pending') {
            $repeat = $habit ? 'weekly' : 'once';
            $days = Validate::days($habit ? [(int) (new DateTimeImmutable($date))->format('N')] : range(1,7));
            return [$repeat,$days,$date,null,$time,null];
        }
        $once = $repeat === 'once';
        if (!$once && !self::occurs($entry,$date)) fail('planner_week_repeat_day');

        // Use wall-clock minutes. For a series, end_date is the last repeat, not its duration.
        $origin = new DateTimeImmutable($start.' '.($entry['scheduled_time'] ?? '00:00'), new DateTimeZone('UTC'));
        $target = new DateTimeImmutable($date.' '.$time, new DateTimeZone('UTC'));
        if ($endTime && !$entry['scheduled_time']) {
            // The daily planner places end-only activities by their finish time.
            $endTime = $time;
            $time = null;
        } elseif ($endTime) {
            $finish = new DateTimeImmutable(($once && $end ? $end : $start).' '.$endTime, new DateTimeZone('UTC'));
            if ($finish < $origin) $finish = $finish->modify('+1 day');
            $moved = $target->add($origin->diff($finish));
            $endTime = $moved->format('H:i');
            if ($once && ($end || $moved->format('Y-m-d') !== $date)) $end = $moved->format('Y-m-d');
        }
        if ($once && $end && (!$endTime || !$entry['scheduled_time'])) {
            $span = (new DateTimeImmutable($start))->diff(new DateTimeImmutable($end));
            $end = $target->add($span)->format('Y-m-d');
        }
        if ($end) HabitExceptions::date($end);
        if (!$once && $end === $start && $time && $endTime && $time > $endTime) fail('error_end_before_start');
        return [$repeat,$days,$once ? $date : $start,$end,$time,$endTime];
    }

    public static function resized(array $entry, string $date, string $time, mixed $until): array
    {
        if (!self::occurs($entry,$date)) fail('planner_week_changed',409);
        $finish = $until === '24:00' ? '24:00' : self::time($until);
        if (!$finish || $finish <= $time) fail('error_end_before_start');
        $end = $entry['end_date'];
        if ($entry['recurrence'] === 'once') {
            // An explicit midnight belongs to the next date. A series keeps its last repeat date.
            $end = $finish === '24:00'
                ? HabitExceptions::date((new DateTimeImmutable($date))->modify('+1 day')->format('Y-m-d'))
                : ($end ? $date : null);
        } elseif ($finish === '24:00' && $end === $entry['start_date']) {
            fail('error_end_before_start');
        }
        return [$entry['recurrence'],$entry['schedule_days'],$entry['start_date'],$end,$time,$finish === '24:00' ? '00:00' : $finish];
    }

    private static function time(mixed $value): ?string
    {
        if ($value === null || $value === '') return null;
        if (!is_string($value) || !preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d(?::00)?$/D', $value)) fail('error_validation');
        return substr($value, 0, 5);
    }

    public static function rule(array $entry): array
    {
        $rule = $entry['recurrence_rule'] ?? null;
        return is_array($rule) ? $rule : (json_decode($rule ?? 'null', true) ?: []);
    }

    private static function integers(mixed $values, array $allowed): array
    {
        if (!is_array($values) || !$values || count($values) > count($allowed)) fail('error_planner_selection');
        foreach ($values as $v) if (!is_int($v) || !in_array($v, $allowed, true)) fail('error_validation');
        $values = array_values(array_unique($values)); sort($values);
        return $values;
    }

    public static function validateRule(mixed $rule, string $recurrence, string $start): ?string
    {
        if ($rule === null || $rule === []) return null;
        if (!is_array($rule)) fail('error_validation');
        if (!in_array($recurrence, ['monthly','yearly'], true)) return null;
        $normalized = ['month_mode'=>Validate::choice($rule['month_mode'] ?? 'dates', ['dates','weekdays'])];
        if ($normalized['month_mode'] === 'dates') {
            $normalized['month_days'] = self::integers($rule['month_days'] ?? [(int) substr($start,8,2)], range(1,31));
        } else {
            $normalized['positions'] = self::integers($rule['positions'] ?? [], [-1,1,2,3,4,5]);
            $normalized['weekdays'] = self::integers($rule['weekdays'] ?? [], range(1,7));
        }
        if ($recurrence === 'yearly') $normalized['months'] = self::integers($rule['months'] ?? [(int) substr($start,5,2)], range(1,12));
        else {
            $interval = $rule['interval'] ?? 1;
            if (!is_int($interval) || $interval < 1 || $interval > 12) fail('error_validation');
            $normalized['interval'] = $interval;
        }
        return json_encode($normalized, JSON_THROW_ON_ERROR);
    }

    public static function occurs(array $entry, string $date, bool $ignoreExceptions = false): bool
    {
        if (!$ignoreExceptions && HabitExceptions::excluded($entry, $date)) return false;
        if (($entry['recurrence'] ?? '') === 'pending') return false;
        $start = $entry['start_date'];
        if ($date < max($start, $entry['tracking_start'] ?? $start) || (!empty($entry['end_date']) && $date > $entry['end_date'])) return false;
        $day = new DateTimeImmutable($date);
        $days = $entry['schedule_days'];
        if (!is_array($days)) $days = json_decode($days, true);
        $recurrence = $entry['recurrence'] ?? 'weekly';
        if ($recurrence === 'once') return $date === $start;
        if ($recurrence === 'daily') return true;
        if ($recurrence === 'weekly') return in_array((int) $day->format('N'), $days, true);
        if (!in_array($recurrence, ['monthly','yearly'], true)) return false;
        $rule = self::rule($entry);
        if ($recurrence === 'yearly' && !in_array((int) $day->format('n'), $rule['months'] ?? [(int) substr($start,5,2)], true)) return false;
        $monthOffset = ((int) substr($date,0,4) - (int) substr($start,0,4))*12 + (int) substr($date,5,2) - (int) substr($start,5,2);
        if ($recurrence === 'monthly' && $monthOffset % ($rule['interval'] ?? 1) !== 0) return false;
        $number = (int) $day->format('j'); $last = (int) $day->format('t');
        if (($rule['month_mode'] ?? 'dates') === 'weekdays') {
            $position = (int) floor(($number-1)/7)+1;
            return in_array((int) $day->format('N'), $rule['weekdays'], true)
                && (in_array($position, $rule['positions'], true) || ($number+7 > $last && in_array(-1, $rule['positions'], true)));
        }
        // Preserve the anchor day, clamping to the last day in short months.
        foreach ($rule['month_days'] ?? [(int) substr($start,8,2)] as $anchor) if ($number === min($anchor,$last)) return true;
        return false;
    }
}
