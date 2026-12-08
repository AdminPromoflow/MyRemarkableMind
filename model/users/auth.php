<?php
declare(strict_types=1);
final class Auth
{
    private const LOGIN_COOKIE = 'mi_rutina_login';

    public function __construct(private DB $db) {}
    public function user(): ?array
    {
        if (empty($_SESSION['user_id'])) {
            $this->restoreLogin();
        }
        if (empty($_SESSION['user_id'])) {
            return null;
        }
        $u = $this->db->one(
            'SELECT u.id,u.name,u.email,u.status,u.auth_version,s.language,s.timezone,s.theme,s.notifications_enabled,s.priority_scale,s.session_timeout_minutes FROM users u JOIN user_settings s ON s.user_id=u.id WHERE u.id=?',
            [$_SESSION['user_id']],
        );
        if (
            !$u ||
            $u['status'] !== 'active' ||
            $u['auth_version'] !== ($_SESSION['auth_version'] ?? null)
        ) {
            $this->logout();
            return null;
        }
        $minutes = (int) $u['session_timeout_minutes'];
        if ($minutes > 0 && (int) ($_SESSION['seen_at'] ?? 0) + $minutes * 60 <= time()) {
            $this->logout();
            return null;
        }
        // Browser refreshes report the age of the last interaction. Polling
        // alone must never extend the idle deadline. Other clients count the
        // request itself as activity.
        $age = $_SERVER['HTTP_X_SESSION_IDLE_SECONDS'] ?? '0';
        if (!is_string($age) || !ctype_digit($age)) $age = '604800';
        $activeAt = time() - min(604800, (int) $age);
        $_SESSION['seen_at'] = max((int) ($_SESSION['seen_at'] ?? 0), $activeAt);
        $_SESSION['session_timeout_minutes'] = $minutes;
        if ($minutes === 0 && (!$this->loginHash() || !$this->db->one(
            'SELECT token_hash FROM persistent_logins WHERE token_hash=? AND user_id=? AND auth_version=?',
            [$this->loginHash(), $u['id'], $u['auth_version']],
        ))) $this->configureSession(0);
        $this->refreshSessionCookie();
        $u['roles'] = array_column(
            $this->db->all('SELECT role FROM user_roles WHERE user_id=?', [$u['id']]),
            'role',
        );
        unset($u['auth_version']);
        $calculator = new CalculatorAccess($this->db);
        $u['calculator_available'] = $calculator->available();
        $u['calculator_enabled'] = $calculator->enabled((int) $u['id']);
        return $u;
    }
    public function requireUser(): array
    {
        return $this->user() ?? fail('error_auth', 401);
    }
    public function rate(string $key, int $limit, int $seconds = 900): void
    {
        $bucket = hash('sha256', $key);
        $this->db->run(
            'INSERT INTO rate_limits(bucket,attempts,expires_at) VALUES (?,1,?) ON DUPLICATE KEY UPDATE attempts=IF(expires_at<UTC_TIMESTAMP(),1,attempts+1),expires_at=IF(expires_at<UTC_TIMESTAMP(),VALUES(expires_at),expires_at)',
            [$bucket, gmdate('Y-m-d H:i:s', time() + $seconds)],
        );
        $r = $this->db->one('SELECT attempts FROM rate_limits WHERE bucket=?', [$bucket]);
        if ((int) $r['attempts'] > $limit) {
            fail('error_rate', 429);
        }
    }
    private function signIn(array $u): void
    {
        $this->forgetLogin();
        session_regenerate_id(true);
        $_SESSION = [
            'user_id' => (int) $u['id'],
            'auth_version' => (int) $u['auth_version'],
            'csrf' => bin2hex(random_bytes(32)),
            'seen_at' => time(),
        ];
        $s = $this->db->one('SELECT language,session_timeout_minutes FROM user_settings WHERE user_id=?', [$u['id']]);
        $this->configureSession((int) ($s['session_timeout_minutes'] ?? 1440));
        languageCookie($s['language'] ?? 'en');
        (new CalculatorAccess($this->db))->remember((int) $u['id']);
    }
    public function calculatorLogin(array $d): void
    {
        $this->rate('calculator-ip:' . ($_SERVER['REMOTE_ADDR'] ?? 'cli'), 50);
        $device = (new CalculatorAccess($this->db))->device();
        if (!$device) fail('error_login', 401);
        $this->rate('calculator-user:' . $device['id'], 8);
        $code = $d['code'] ?? null;
        if (!is_string($code) || !preg_match('/^[0-9]{6,12}$/D', $code) || !password_verify($code, $device['code_hash'])) {
            fail('error_login', 401);
        }
        $this->db->run('DELETE FROM rate_limits WHERE bucket=?', [hash('sha256', 'calculator-user:' . $device['id'])]);
        $this->signIn($device);
    }

    public function configureSession(int $minutes): void
    {
        $_SESSION['session_timeout_minutes'] = $minutes;
        $_SESSION['seen_at'] = time();
        if ($minutes === 0) {
            $this->forgetLogin();
            $token = bin2hex(random_bytes(32));
            $this->db->run('INSERT INTO persistent_logins(token_hash,user_id,auth_version) VALUES (?,?,?)', [
                hash('sha256', $token), $_SESSION['user_id'], $_SESSION['auth_version'],
            ]);
            self::cookie(self::LOGIN_COOKIE, $token, time() + 31536000);
            $_COOKIE[self::LOGIN_COOKIE] = $token;
        } else {
            // Turning off unlimited login also prevents older devices from
            // restoring an unlimited session after its PHP session is gone.
            $this->db->run('DELETE FROM persistent_logins WHERE user_id=?', [$_SESSION['user_id']]);
            $this->forgetLogin();
        }
        $this->refreshSessionCookie(true);
    }

    public static function sessionState(): ?array
    {
        if (empty($_SESSION['user_id'])) return null;
        $minutes = (int) ($_SESSION['session_timeout_minutes'] ?? 1440);
        return [
            'timeout_minutes' => $minutes,
            'expires_at' => $minutes === 0 ? null : (int) $_SESSION['seen_at'] + $minutes * 60,
            'server_time' => time(),
        ];
    }

    private static function cookie(string $name, string $value, int $expires): void
    {
        setcookie($name, $value, [
            'expires' => $expires, 'path' => '/', 'secure' => (bool) config('secure_cookies'),
            'httponly' => true, 'samesite' => 'Lax',
        ]);
    }

    private function refreshSessionCookie(bool $force = false): void
    {
        if (!$force && ($_SESSION['cookie_refreshed_at'] ?? 0) > time() - 86400) return;
        self::cookie(session_name(), session_id(), time() + 31536000);
        if (($_SESSION['session_timeout_minutes'] ?? 1440) === 0 && $this->loginHash()) {
            self::cookie(self::LOGIN_COOKIE, $_COOKIE[self::LOGIN_COOKIE], time() + 31536000);
        }
        $_SESSION['cookie_refreshed_at'] = time();
    }

    private function loginHash(): ?string
    {
        $token = $_COOKIE[self::LOGIN_COOKIE] ?? null;
        return is_string($token) && preg_match('/^[a-f0-9]{64}$/D', $token)
            ? hash('sha256', $token) : null;
    }

    private function forgetLogin(): void
    {
        if ($hash = $this->loginHash()) {
            $this->db->run('DELETE FROM persistent_logins WHERE token_hash=?', [$hash]);
        }
        if (isset($_COOKIE[self::LOGIN_COOKIE])) {
            self::cookie(self::LOGIN_COOKIE, '', time() - 3600);
            unset($_COOKIE[self::LOGIN_COOKIE]);
        }
    }

    private function restoreLogin(): void
    {
        $hash = $this->loginHash();
        if (!$hash) return;
        $u = $this->db->one(
            "SELECT u.id,u.auth_version FROM persistent_logins p JOIN users u ON u.id=p.user_id JOIN user_settings s ON s.user_id=u.id WHERE p.token_hash=? AND p.auth_version=u.auth_version AND u.status='active' AND s.session_timeout_minutes=0",
            [$hash],
        );
        if (!$u) { $this->forgetLogin(); return; }
        session_regenerate_id(true);
        $_SESSION = [
            'user_id' => (int) $u['id'], 'auth_version' => (int) $u['auth_version'],
            'csrf' => bin2hex(random_bytes(32)), 'seen_at' => time(),
        ];
    }
    public function login(array $d): void
    {
        $email = Validate::email($d['email'] ?? null);
        $this->rate('login-ip:' . ($_SERVER['REMOTE_ADDR'] ?? 'cli'), 50);
        $this->rate('login-email:' . $email, 12);
        $u = $this->db->one('SELECT * FROM users WHERE email=?', [$email]);
        $hash =
            $u['password_hash'] ?? '$2y$12$vbxSzvPax3GhGiG6YcL1HeEGaD7E1xqiv5iMh1vo66fK3f0OWFz7K';
        $password = Validate::text($d, 'password', 72);
        if (
            !password_verify($password, $hash) ||
            !$u ||
            $u['status'] !== 'active' ||
            $u['setup_token_hash']
        ) {
            fail('error_login', 401);
        }
        if (password_needs_rehash($hash, PASSWORD_DEFAULT)) {
            $this->db->run('UPDATE users SET password_hash=? WHERE id=?', [
                password_hash($password, PASSWORD_DEFAULT),
                $u['id'],
            ]);
        }
        $this->db->run('DELETE FROM rate_limits WHERE bucket=?', [
            hash('sha256', 'login-email:' . $email),
        ]);
        $this->signIn($u);
    }
    public function register(array $d): void
    {
        $this->rate('register:' . ($_SERVER['REMOTE_ADDR'] ?? 'cli'), 8, 3600);
        if (
            ($this->db->one(
                "SELECT setting_value FROM platform_settings WHERE setting_key='registration_enabled'",
            )['setting_value'] ??
                '1') !==
            '1'
        ) {
            fail('error_registration', 403);
        }
        $email = Validate::email($d['email'] ?? null);
        $name = Validate::text($d, 'name', 100);
        $password = Validate::password($d['password'] ?? null);
        $language = Validate::choice($d['language'] ?? 'en', ['en', 'es']);
        if ($email === 'aleinarossui@gmail.com') {
            fail('error_registration');
        }
        try {
            $id = $this->db->transaction(function () use ($name, $email, $password, $language) {
                $this->db->run('INSERT INTO users(name,email,password_hash) VALUES (?,?,?)', [
                    $name,
                    $email,
                    password_hash($password, PASSWORD_DEFAULT),
                ]);
                $id = $this->db->id();
                if ((new MindSpacesModel($this->db, ['id' => $id]))->available()) {
                    $this->db->run('INSERT INTO mindspaces(owner_user_id) VALUES (?)', [$id]);
                }
                $this->db->run("INSERT INTO user_roles(user_id,role) VALUES (?,'user')", [$id]);
                $this->db->run('INSERT INTO user_settings(user_id,language) VALUES (?,?)', [
                    $id,
                    $language,
                ]);
                return $id;
            });
        } catch (PDOException $e) {
            if ($e->getCode() === '23000') {
                fail('error_registration');
            }
            throw $e;
        }
        $this->signIn($this->db->one('SELECT * FROM users WHERE id=?', [$id]));
    }
    public function setup(array $d): void
    {
        $this->rate('setup:' . ($_SERVER['REMOTE_ADDR'] ?? 'cli'), 10, 3600);
        $token = Validate::text($d, 'token', 128);
        $password = Validate::password($d['password'] ?? null);
        $u = $this->db->transaction(function () use ($token, $password) {
            $u = $this->db->one(
                "SELECT * FROM users WHERE setup_token_hash=? AND setup_expires_at>UTC_TIMESTAMP() AND status='active' FOR UPDATE",
                [hash('sha256', $token)],
            );
            if (!$u) {
                fail('error_setup', 403);
            }
            $this->db->run(
                'UPDATE users SET password_hash=?,setup_token_hash=NULL,setup_expires_at=NULL,auth_version=auth_version+1 WHERE id=?',
                [password_hash($password, PASSWORD_DEFAULT), $u['id']],
            );
            $u['auth_version']++;
            return $u;
        });
        $this->signIn($u);
    }
    public function forgotPassword(array $d): void
    {
        $email = Validate::email($d['email'] ?? null);
        $language = Validate::choice($d['language'] ?? 'en', ['en', 'es']);
        $this->rate('recovery-ip:' . ($_SERVER['REMOTE_ADDR'] ?? 'cli'), 20, 3600);
        $mailer = new Mailer();
        if (!$mailer->ready()) {
            fail('error_mail_unavailable', 503);
        }
        // Apply the same limits and response to registered and unknown addresses.
        try {
            $this->rate('recovery-email:' . $email, 3, 3600);
        } catch (AppError $e) {
            if ($e->key === 'error_rate') {
                return;
            }
            throw $e;
        }
        $this->rate('recovery-global-minute', 8, 60);
        $this->rate('recovery-global-day', 90, 86400);
        $this->db->run('DELETE FROM password_resets WHERE expires_at<=UTC_TIMESTAMP()');
        $u = $this->db->one("SELECT id,auth_version FROM users WHERE email=? AND status='active'", [
            $email,
        ]);
        if (!$u) {
            return;
        }
        $token = bin2hex(random_bytes(32));
        $hash = hash('sha256', $token);
        $this->db->run(
            'INSERT INTO password_resets(token_hash,user_id,auth_version,expires_at) VALUES (?,?,?,?)',
            [$hash, $u['id'], $u['auth_version'], gmdate('Y-m-d H:i:s', time() + 1800)],
        );
        try {
            $sent = $mailer->recovery($email, $token, $language);
        } catch (Throwable $e) {
            $sent = false;
        }
        if (!$sent) {
            $this->db->run('DELETE FROM password_resets WHERE token_hash=?', [$hash]);
            error_log('MI RUTINA: password recovery mail was not accepted by the mail transport.');
        }
    }
    public function resetPassword(array $d): void
    {
        $this->rate('reset-ip:' . ($_SERVER['REMOTE_ADDR'] ?? 'cli'), 20, 3600);
        $token = Validate::text($d, 'token', 64);
        if (!preg_match('/^[a-f0-9]{64}$/D', $token)) {
            fail('error_reset', 403);
        }
        $password = Validate::password($d['password'] ?? null);
        $this->db->transaction(function () use ($token, $password) {
            $hash = hash('sha256', $token);
            $r = $this->db->one('SELECT user_id FROM password_resets WHERE token_hash=?', [$hash]);
            if (!$r) {
                fail('error_reset', 403);
            }
            $u = $this->db->one(
                'SELECT id,email,status,auth_version FROM users WHERE id=? FOR UPDATE',
                [$r['user_id']],
            );
            $r = $this->db->one(
                'SELECT auth_version FROM password_resets WHERE token_hash=? AND expires_at>UTC_TIMESTAMP() FOR UPDATE',
                [$hash],
            );
            if (
                !$u ||
                $u['status'] !== 'active' ||
                !$r ||
                (int) $r['auth_version'] !== (int) $u['auth_version']
            ) {
                fail('error_reset', 403);
            }
            $this->db->run(
                'UPDATE users SET password_hash=?,setup_token_hash=NULL,setup_expires_at=NULL,auth_version=auth_version+1 WHERE id=?',
                [password_hash($password, PASSWORD_DEFAULT), $u['id']],
            );
            $this->db->run('DELETE FROM password_resets WHERE user_id=?', [$u['id']]);
            (new CalculatorAccess($this->db))->revoke((int) $u['id']);
            $this->db->run('DELETE FROM rate_limits WHERE bucket=?', [
                hash('sha256', 'login-email:' . $u['email']),
            ]);
        });
        $this->logout();
    }
    public function logout(): void
    {
        $this->forgetLogin();
        $_SESSION = [];
        session_regenerate_id(true);
        self::cookie(session_name(), session_id(), 0);
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
}
