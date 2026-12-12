<?php
declare(strict_types=1);

final class SpreadsheetFinance
{
    public static function banksForOwner(string $email): array
    {
        if (mb_strtolower(trim($email)) !== 'aleinarossui@gmail.com') return [];
        return [
            ['id'=>'bancolombia','name'=>'Bancolombia','url'=>'https://www.bancolombia.com'],
            ['id'=>'nequi','name'=>'Nequi','url'=>'https://www.nequi.com.co'],
        ];
    }

    private const LEGACY_TYPES = ['Gastos fijos','Gastos variables necesarios','Gastos discrecionales','Deudas','Ahorros','Inversiones','Donaciones',
        'Fixed expenses','Necessary variable expenses','Discretionary expenses','Debts','Savings','Investments','Donations'];

    private static function mergeTypes(array $defaults, array $previous): array
    {
        $seen = array_fill_keys(array_map('mb_strtolower', $defaults), true);
        $legacy = array_map('mb_strtolower', self::LEGACY_TYPES);
        foreach ($previous as $name) {
            $key = mb_strtolower(trim($name));
            if (!isset($seen[$key]) && !in_array($key, $legacy, true)) { $defaults[] = $name; $seen[$key] = true; }
        }
        return $defaults;
    }

    private static function column(int $index): string
    {
        return $index < 26 ? chr(65+$index) : 'A'.chr(65+$index-26);
    }

    public static function normalize(array $sheet, array $defaultBanks = []): array
    {
        if (($sheet['template'] ?? '') !== 'ledger') return $sheet;
        $es = ($sheet['template_language'] ?? 'en') === 'es';
        if (isset($sheet['finance'])) {
            if (!array_key_exists('banks', $sheet['finance'])) $sheet['finance']['banks'] = $defaultBanks;
            // Upgrade the lists without reclassifying any recorded transaction.
            if (!array_key_exists('income_types', $sheet['finance'])) {
                $sheet['finance']['income_types'] = $es ? ['Fijo','Variable'] : ['Fixed','Variable'];
                $sheet['finance']['expense_types'] = self::mergeTypes($es ? ['Indispensable','Necesario','Innecesario'] : ['Essential','Necessary','Unnecessary'], $sheet['finance']['expense_types']);
            }
            $cells = (array) $sheet['cells'];
            $cells[$sheet['finance']['type_column'].'1'] = $es ? 'Tipo de movimiento' : 'Transaction type';
            $sheet['cells'] = $cells;
            return $sheet;
        }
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
        $sheet['finance'] = ['type_column'=>self::column($free[0]), 'project_column'=>self::column($free[1]),
            'categories'=>[], 'income_types'=>$es ? ['Fijo','Variable'] : ['Fixed','Variable'],
            'expense_types'=>$es ? ['Indispensable','Necesario','Innecesario'] : ['Essential','Necessary','Unnecessary'],
            'projects'=>[], 'banks'=>$defaultBanks];
        $sheet['columns'] = max($sheet['columns'], $free[1]+1);
        $cells[$sheet['finance']['type_column'].'1'] = $es ? 'Tipo de movimiento' : 'Transaction type';
        $cells[$sheet['finance']['project_column'].'1'] = $es ? 'Proyecto' : 'Project';
        $sheet['cells'] = $cells;
        return $sheet;
    }

    private static function names(mixed $values, int $limit = 200): array
    {
        if (!is_array($values) || !array_is_list($values) || count($values) > $limit) fail('error_validation');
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
        $clean['categories'] = self::names($data['categories'] ?? null);
        $legacyClient = !array_key_exists('income_types', $data);
        $clean['income_types'] = self::names($legacyClient ? $existing['income_types'] : $data['income_types']);
        $clean['expense_types'] = self::names($data['expense_types'] ?? null, max(200, count($existing['expense_types'])));
        if ($legacyClient) $clean['expense_types'] = self::names(self::mergeTypes($existing['expense_types'], $clean['expense_types']), max(200, count($existing['expense_types'])));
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
        $banks = array_key_exists('banks', $data) ? $data['banks'] : ($existing['banks'] ?? []);
        if (!is_array($banks) || !array_is_list($banks) || count($banks) > 20) fail('error_validation');
        $clean['banks'] = []; $bankIds = []; $bankNames = [];
        foreach ($banks as $bank) {
            if (!is_array($bank)) fail('error_validation');
            $id = $bank['id'] ?? null;
            if (!is_string($id) || !preg_match('/^[a-z0-9][a-z0-9_-]{0,63}$/D', $id) || isset($bankIds[$id])) fail('error_validation');
            $name = self::names([$bank['name'] ?? null])[0];
            $url = $bank['url'] ?? '';
            if (!is_string($url) || strlen($url) > 2000) fail('error_validation');
            $url = trim($url);
            if ($url !== '' && (!filter_var($url, FILTER_VALIDATE_URL) || strtolower(parse_url($url, PHP_URL_SCHEME) ?? '') !== 'https' || parse_url($url, PHP_URL_USER) !== null || parse_url($url, PHP_URL_PASS) !== null)) fail('ms_finance_bank_url_error');
            $bankIds[$id] = true; $bankNames[] = $name;
            $clean['banks'][] = ['id'=>$id,'name'=>$name,'url'=>$url];
        }
        self::names($bankNames);
        return $clean;
    }
}
