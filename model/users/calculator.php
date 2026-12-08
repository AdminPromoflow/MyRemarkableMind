<?php
declare(strict_types=1);

/** A remembered browser identifies the account; only its code can authenticate it. */
final class CalculatorAccess
{
    public const COOKIE = 'rutina_calculator';

    public function __construct(private DB $db) {}

    public function available(): bool
    {
        static $available;
        return $available ??= (int) $this->db->one(
            "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('calculator_access','calculator_devices')",
        )['n'] === 2;
    }

    public function enabled(int $uid): bool
    {
        return $this->available() && (bool) $this->db->one('SELECT user_id FROM calculator_access WHERE user_id=?', [$uid]);
    }

    public function device(): ?array
    {
        $token = $_COOKIE[self::COOKIE] ?? '';
        if (!is_string($token) || !preg_match('/^[a-f0-9]{64}$/D', $token) || !$this->available()) return null;
        return $this->db->one(
            "SELECT u.id,u.auth_version,a.code_hash FROM calculator_devices d JOIN calculator_access a ON a.user_id=d.user_id JOIN users u ON u.id=d.user_id WHERE d.token_hash=? AND d.expires_at>UTC_TIMESTAMP() AND u.status='active' AND u.setup_token_hash IS NULL",
            [hash('sha256', $token)],
        );
    }

    private function cookie(string $token): void
    {
        $path = rtrim(parse_url((string) config('app_url'), PHP_URL_PATH) ?: '', '/') . '/';
        setcookie(self::COOKIE, $token, [
            'expires' => $token === '' ? time() - 3600 : time() + 31536000,
            'path' => $path,
            'secure' => (bool) config('secure_cookies'),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        if ($token === '') unset($_COOKIE[self::COOKIE]);
        else $_COOKIE[self::COOKIE] = $token;
    }

    public function remember(int $uid): void
    {
        if (!$this->enabled($uid)) {
            if (isset($_COOKIE[self::COOKIE])) $this->cookie('');
            return;
        }
        $device = $this->device();
        $token = $device && (int) $device['id'] === $uid
            ? $_COOKIE[self::COOKIE]
            : bin2hex(random_bytes(32));
        $this->db->run('DELETE FROM calculator_devices WHERE expires_at<=UTC_TIMESTAMP()');
        $this->db->run(
            'INSERT INTO calculator_devices(token_hash,user_id,expires_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE expires_at=VALUES(expires_at)',
            [hash('sha256', $token), $uid, gmdate('Y-m-d H:i:s', time() + 31536000)],
        );
        $this->cookie($token);
    }

    public function revoke(int $uid): void
    {
        if ($this->available()) $this->db->run('DELETE FROM calculator_access WHERE user_id=?', [$uid]);
    }

    public function save(int $uid, array $data): void
    {
        if (!$this->available()) fail('error_database', 503);
        $u = $this->db->one('SELECT password_hash FROM users WHERE id=? FOR UPDATE', [$uid]);
        if (!password_verify(Validate::text($data, 'current_password', 72), $u['password_hash'])) fail('error_login', 403);
        if (!is_bool($data['calculator_enabled'] ?? null)) fail('error_validation');
        if (!$data['calculator_enabled']) {
            $this->revoke($uid);
        } else {
            $code = $data['calculator_code'] ?? '';
            if (!is_string($code)) fail('calculator_code_invalid');
            if ($code !== '' || !$this->enabled($uid)) {
                if (!preg_match('/^[0-9]{6,12}$/D', $code)) fail('calculator_code_invalid');
                if ($code !== ($data['confirm_calculator_code'] ?? null)) fail('calculator_code_mismatch');
                $this->db->run(
                    'INSERT INTO calculator_access(user_id,code_hash) VALUES (?,?) ON DUPLICATE KEY UPDATE code_hash=VALUES(code_hash)',
                    [$uid, password_hash($code, PASSWORD_DEFAULT)],
                );
            }
        }
        // Changing an alternate credential invalidates sessions on other devices.
        $this->db->run('UPDATE users SET auth_version=auth_version+1 WHERE id=?', [$uid]);
        $_SESSION['auth_version']++;
        session_regenerate_id(true);
        $this->db->run('DELETE FROM rate_limits WHERE bucket=?', [hash('sha256', 'calculator-user:' . $uid)]);
        $this->remember($uid);
    }
}
