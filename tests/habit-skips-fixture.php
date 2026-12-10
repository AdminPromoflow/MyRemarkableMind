<?php
$config = json_decode(file_get_contents(__DIR__.'/.runtime/environment.json'), true);
if (!str_starts_with($config['database'], 'mi_rutina_test_')) throw new RuntimeException('Test database required');
foreach ($config['env'] as $key => $value) putenv("$key=$value");
require __DIR__.'/../controller/security/bootstrap.php';
$db = database();
if ($db->one('SELECT id FROM users WHERE email=?', ['habit-skip-browser@example.test'])) exit(0);
$db->transaction(function () use ($db) {
    $db->run('INSERT INTO users(name,email,password_hash) VALUES (?,?,?)', ['Habit skip QA','habit-skip-browser@example.test',password_hash('Test-only-password-2026', PASSWORD_DEFAULT)]);
    $id = $db->id();
    $db->run("INSERT INTO user_roles(user_id,role) VALUES (?,'user')",[$id]);
    $db->run('INSERT INTO user_settings(user_id,language) VALUES (?,?)',[$id,'es']);
});
echo "Browser test account ready.\n";
