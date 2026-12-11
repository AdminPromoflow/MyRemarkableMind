<?php
declare(strict_types=1);

final class SpreadsheetFinance
{
    private static function column(int $index): string
    {
        return $index < 26 ? chr(65+$index) : 'A'.chr(65+$index-26);
    }

    public static function normalize(array $sheet): array
    {
        if (($sheet['template'] ?? '') !== 'ledger' || isset($sheet['finance'])) return $sheet;
        $cells = (array) $sheet['cells']; $free = [];
        // Reuse only completely empty columns; never move references or receipts.
        for ($col = 7; $col < 52 && count($free) < 2; $col++) {
            $letter = self::column($col); $used = false;
            foreach (['cells','cell_styles'] as $field) foreach ($sheet[$field] ?? [] as $key => $value) {
                if (preg_match('/^'.$letter.'[1-9][0-9]*$/D', $key)) { $used = true; break; }
            }
            if (!$used) $free[] = $col;
        }
        if (count($free) < 2) return $sheet;
        $es = ($sheet['template_language'] ?? 'en') === 'es';
        $sheet['finance'] = ['type_column'=>self::column($free[0]), 'project_column'=>self::column($free[1]),
            'categories'=>[], 'expense_types'=>$es
                ? ['Gastos fijos','Gastos variables necesarios','Gastos discrecionales','Deudas','Ahorros','Inversiones','Donaciones']
                : ['Fixed expenses','Necessary variable expenses','Discretionary expenses','Debts','Savings','Investments','Donations'],
            'projects'=>[]];
        $sheet['columns'] = max($sheet['columns'], $free[1]+1);
        $cells[$sheet['finance']['type_column'].'1'] = $es ? 'Tipo de gasto' : 'Expense type';
        $cells[$sheet['finance']['project_column'].'1'] = $es ? 'Proyecto' : 'Project';
        $sheet['cells'] = $cells;
        return $sheet;
    }

    private static function names(mixed $values): array
    {
        if (!is_array($values) || !array_is_list($values) || count($values) > 200) fail('error_validation');
        $names = []; $seen = [];
        foreach ($values as $value) {
            if (!is_string($value) || !trim($value) || mb_strlen($value) > 120) fail('error_validation');
            $value = trim($value); $key = mb_strtolower($value);
            if (isset($seen[$key])) fail('error_validation');
            $seen[$key] = true; $names[] = $value;
        }
        return $names;
    }

    public static function validate(mixed $data, array $existing): array
    {
        if (!is_array($data)) fail('error_validation');
        foreach (['type_column','project_column'] as $column) if (($data[$column] ?? null) !== $existing[$column]) fail('error_validation');
        $clean = ['type_column'=>$existing['type_column'], 'project_column'=>$existing['project_column']];
        foreach (['categories','expense_types'] as $key) $clean[$key] = self::names($data[$key] ?? null);
        $projects = $data['projects'] ?? null;
        if (!is_array($projects) || !array_is_list($projects) || count($projects) > 200) fail('error_validation');
        $clean['projects'] = []; $names = [];
        foreach ($projects as $project) {
            if (!is_array($project)) fail('error_validation');
            $name = self::names([$project['name'] ?? null])[0]; $names[] = $name;
            $description = $project['description'] ?? '';
            if (!is_string($description) || mb_strlen($description) > 2000) fail('error_validation');
            $start = $project['start'] ?? null; $end = $project['end'] ?? null;
            $start = $start === null || $start === '' ? null : Validate::date($start);
            $end = $end === null || $end === '' ? null : Validate::date($end);
            if ($start && $end && $end < $start) fail('error_date');
            $clean['projects'][] = ['name'=>$name,'description'=>$description,'start'=>$start,'end'=>$end];
        }
        self::names($names);
        return $clean;
    }
}
