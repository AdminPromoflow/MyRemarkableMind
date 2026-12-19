<?php
declare(strict_types=1);
final class Mailer
{
    public function ready(): bool
    {
        $transport = config('mail_transport');
        if ($transport === 'file') {
            return PHP_SAPI === 'cli-server' &&
                str_starts_with((string) config('db_name'), 'mi_rutina_test_');
        }
        $url = (string) config('app_url');
        return $transport === 'mail' && function_exists('mail') &&
            str_starts_with($url, 'https://') && filter_var($url, FILTER_VALIDATE_URL) &&
            !strpbrk($url, '?#') && parse_url($url, PHP_URL_USER) === null &&
            $this->sender() !== null;
    }
    private function sender(): ?string
    {
        $domain = parse_url((string) config('app_url'), PHP_URL_HOST);
        if (!is_string($domain) || !preg_match('/^[a-z0-9.-]+$/iD', $domain)) {
            return null;
        }
        $from = trim((string) config('mail_from'));
        if ($from === '') {
            $from = 'no-reply@' . $domain;
        }
        return filter_var($from, FILTER_VALIDATE_EMAIL) && !preg_match('/[\r\n]/', $from) ? $from : null;
    }
    public function recovery(string $email, string $token, string $language): bool
    {
        $dict = require PROJECT_ROOT . '/translations/' . $language . '.php';
        $link = rtrim(config('app_url'), '/') . '/#reset=' . $token;
        $body =
            $dict['reset_email_body'] .
            "\n\n" .
            $link .
            "\n\n" .
            $dict['reset_email_ignore'] .
            "\n";
        return $this->send($email, $dict['reset_email_subject'], $body);
    }
    public function invitation(string $email, string $language, string $destination): void
    {
        try {
            if (!$this->ready()) {
                error_log('MyRemarkable Mind: invitation saved, email unavailable. Check mail_transport, app_url and mail_from.');
                return;
            }
            $language = in_array($language, ['en', 'es'], true) ? $language : 'en';
            $dict = require PROJECT_ROOT . '/translations/' . $language . '.php';
            $link = rtrim(config('app_url'), '/') . '/#invitation=' . $destination;
            $body = $dict['invitation_email_body'];
            if (preg_match('/-[a-f0-9]{64}$/D', $destination)) {
                $body .= "\n\n" . $dict['invitation_email_register'];
            }
            $body .= "\n\n" . $link . "\n";
            if ($this->send($email, $dict['invitation_email_subject'], $body)) {
                return;
            }
        } catch (Throwable) {
            // An email failure must never invalidate a committed invitation or reveal the recipient.
        }
        error_log('MyRemarkable Mind: invitation saved, email rejected by the mail transport.');
    }
    private function send(string $email, string $subject, string $body): bool
    {
        if (!$this->ready()) {
            return false;
        }
        if (config('mail_transport') === 'file') {
            $dir = PROJECT_ROOT . '/tests/.runtime/mail';
            if (!is_dir($dir)) {
                mkdir($dir, 0700, true);
            }
            $path = $dir . '/' . bin2hex(random_bytes(16)) . '.json';
            $written = file_put_contents(
                $path,
                json_encode(
                    ['to' => $email, 'subject' => $subject, 'body' => $body],
                    JSON_THROW_ON_ERROR,
                ),
                LOCK_EX,
            );
            if ($written !== false) {
                chmod($path, 0600);
            }
            return $written !== false;
        }
        $domain = parse_url((string) config('app_url'), PHP_URL_HOST);
        $headers = [
            'MIME-Version' => '1.0',
            'Content-Type' => 'text/plain; charset=UTF-8',
            'Content-Transfer-Encoding' => '8bit',
            'Date' => gmdate('D, d M Y H:i:s') . ' +0000',
            'Message-ID' => '<' . bin2hex(random_bytes(16)) . '@' . $domain . '>',
        ];
        $headers['From'] = 'MyRemarkable Mind <' . $this->sender() . '>';
        return @mail(
            $email,
            '=?UTF-8?B?' . base64_encode($subject) . '?=',
            $body,
            $headers,
        );
    }
}
