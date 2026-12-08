<?php
declare(strict_types=1);
require __DIR__ . '/../controller/security/bootstrap.php';
if (PHP_SAPI !== 'cli' || !str_starts_with((string) config('db_name'), 'mi_rutina_test_')) {
    throw new RuntimeException('An isolated test database is required.');
}
$db = database();
$checks = 0;
function verify(bool $condition, string $message): void {
    global $checks;
    if (!$condition) throw new RuntimeException($message);
    $checks++;
}
function settings(Auth $auth, array $values): void {
    $user = $auth->requireUser();
    database()->transaction(fn() => (new ProfileModel(database(), $user))->settings($values));
}
function forgetPhpSession(): void {
    $file = session_save_path() . '/sess_' . session_id();
    session_write_close();
    unlink($file);
    session_id('');
    $_SESSION = [];
    beginSession();
}

beginSession();
$email = 'session-' . bin2hex(random_bytes(8)) . '@example.test';
$password = 'Session-test-password-2026';
$db->run('INSERT INTO users(name,email,password_hash) VALUES (?,?,?)', ['Session tester', $email, password_hash($password, PASSWORD_DEFAULT)]);
$uid = $db->id();
$db->run('INSERT INTO user_settings(user_id) VALUES (?)', [$uid]);
$db->run("INSERT INTO user_roles(user_id,role) VALUES (?,'user')", [$uid]);
$auth = new Auth($db);
try {
    $auth->login(['email' => $email, 'password' => $password]);
    verify($auth->requireUser()['session_timeout_minutes'] === 1440, 'Existing 24-hour default is preserved.');
    foreach ([-1, 10081, 1.5, '1.5', '1e2', true, null, [], ''] as $invalid) {
        try { settings($auth, ['session_timeout_minutes' => $invalid]); throw new RuntimeException('Invalid timeout accepted.'); }
        catch (AppError $error) { verify($error->key === 'error_validation', 'Invalid timeout is rejected.'); }
    }
    foreach ([1, 7, '37', 1440, 10080, 0] as $minutes) {
        settings($auth, ['session_timeout_minutes' => $minutes]);
        verify($auth->requireUser()['session_timeout_minutes'] === (int) $minutes, 'Custom minutes persist.');
    }
    settings($auth, ['theme' => 'dark']);
    verify($auth->requireUser()['session_timeout_minutes'] === 0, 'Other preferences preserve unlimited login.');
    $_SESSION['seen_at'] = time() - 31536000;
    verify($auth->user() !== null && Auth::sessionState()['expires_at'] === null, 'Unlimited sessions have no idle expiry.');
    $token = $_COOKIE['mi_rutina_login'];
    verify($db->one('SELECT token_hash FROM persistent_logins WHERE user_id=?', [$uid])['token_hash'] === hash('sha256', $token), 'Only a hash of the login token is stored.');
    forgetPhpSession();
    verify($auth->requireUser()['id'] === $uid, 'Persistent login survives PHP session cleanup and browser restart.');
    $auth->logout();
    $_COOKIE['mi_rutina_login'] = $token;
    verify($auth->user() === null, 'Logging out revokes a copied persistent login token.');

    $auth->login(['email' => $email, 'password' => $password]);
    $oldToken = $_COOKIE['mi_rutina_login'];
    settings($auth, ['session_timeout_minutes' => 1]);
    verify(!isset($_COOKIE['mi_rutina_login']), 'Timed mode removes the unlimited cookie.');
    verify(!$db->one('SELECT token_hash FROM persistent_logins WHERE user_id=?', [$uid]), 'Timed mode revokes unlimited tokens on every device.');
    $_SESSION['seen_at'] = time() - 45;
    $_SERVER['HTTP_X_SESSION_IDLE_SECONDS'] = '45';
    $before = $_SESSION['seen_at'];
    verify($auth->user() !== null && $_SESSION['seen_at'] <= $before + 1, 'Background polling does not restart the timer.');
    $_SERVER['HTTP_X_SESSION_IDLE_SECONDS'] = '0';
    verify($auth->user() !== null && $_SESSION['seen_at'] >= time() - 1, 'Real activity restarts the timer.');
    $_SESSION['seen_at'] = time() - 61;
    verify($auth->user() === null, 'Expired sessions cannot be revived by a new interaction.');
    $_COOKIE['mi_rutina_login'] = $oldToken;
    verify($auth->user() === null, 'An old unlimited token cannot bypass timed expiry.');

    $auth->login(['email' => $email, 'password' => $password]);
    settings($auth, ['session_timeout_minutes' => 0]);
    $oldToken = $_COOKIE['mi_rutina_login'];
    $user = $auth->requireUser();
    $db->transaction(fn() => (new ProfileModel($db, $user))->password(['current_password' => $password, 'password' => $password . '-new']));
    verify($auth->user() !== null, 'Password changes preserve the current session.');
    forgetPhpSession();
    verify($auth->user() !== null, 'Password changes refresh the current persistent login.');
    forgetPhpSession();
    $_COOKIE['mi_rutina_login'] = $oldToken;
    verify($auth->user() === null, 'Password changes revoke previous persistent logins.');

    $auth->login(['email' => $email, 'password' => $password . '-new']);
    $db->run("UPDATE users SET status='suspended' WHERE id=?", [$uid]);
    forgetPhpSession();
    verify($auth->user() === null, 'Suspended accounts cannot restore persistent logins.');
} finally {
    $auth->logout();
    $db->run('DELETE FROM persistent_logins WHERE user_id=?', [$uid]);
    $db->run('DELETE FROM user_settings WHERE user_id=?', [$uid]);
    $db->run('DELETE FROM user_roles WHERE user_id=?', [$uid]);
    $db->run('DELETE FROM users WHERE id=?', [$uid]);
    session_write_close();
}
echo "$checks session assertions passed.\n";
