<?php
declare(strict_types=1);
require __DIR__ . '/../controller/security/bootstrap.php';
if (PHP_SAPI !== 'cli' || !str_starts_with(config('db_name'), 'mi_rutina_test_') || ini_get('sendmail_path') !== '/usr/bin/false') {
    throw new RuntimeException('An isolated database and a rejecting local mail stub are required.');
}

$db = database();
$log = tempnam(sys_get_temp_dir(), 'mrm-invitations-');
ini_set('error_log', $log);
$config['mail_transport'] = 'mail';
$config['app_url'] = 'https://example.test/MyRemarkableMind';
$config['mail_from'] = 'sender@example.test';
$mailer = new Mailer();
$recipient = 'nobody@example.test';
$sender = $db->one('SELECT id,email FROM users ORDER BY id LIMIT 1');
$emails = new InvitationEmails($db, $sender);
$receipt = $db->one('SELECT id,share_id FROM invitation_receipts WHERE recipient_email=? AND owner_user_id=?', [$recipient, $sender['id']]);
$resend = ['kind'=>'habit', 'id'=>$receipt['id']];
try {
    if (!$mailer->ready()) throw new RuntimeException('Valid HTTPS mail configuration rejected.');
    try {
        $db->transaction(function () use ($db, $emails, $receipt) {
            // A pre-042 receipt has no grant yet. Resend must repair it without changing permissions.
            $db->run("INSERT INTO invitation_receipts(owner_user_id,recipient_email,habit_id,permission,progress_visibility)
                SELECT owner_user_id,'legacy@example.test',habit_id,'participant','summary' FROM invitation_receipts WHERE id=?", [$receipt['id']]);
            $legacyId = $db->id();
            $emails->resend(['kind'=>'habit', 'id'=>$legacyId]);
            if (!$db->one("SELECT r.id FROM invitation_receipts r JOIN habit_shares s ON s.id=r.share_id
                JOIN invitation_links l ON l.habit_share_id=s.id WHERE r.id=? AND s.recipient_user_id IS NULL
                AND s.permission='participant' AND s.progress_visibility='summary' AND s.status='pending'", [$legacyId])) {
                throw new RuntimeException('Legacy pending receipt could not be resent.');
            }
            fail('rollback');
        });
    } catch (AppError $error) {
        if ($error->key !== 'rollback') throw $error;
    }
    $db->transaction(static fn() => null);
    if (file_get_contents($log) !== '') throw new RuntimeException('Rolled-back invitation attempted email.');
    $db->transaction(fn() => $emails->resend($resend));
    $logText = file_get_contents($log);
    if (!str_contains($logText, 'rejected by the mail transport') || str_contains($logText, $recipient)) {
        throw new RuntimeException('Rejected mail must be logged without a recipient.');
    }
    $config['mail_from'] = "invalid\r\nBcc: other@example.test";
    if ($mailer->ready()) throw new RuntimeException('Invalid sender accepted.');
    $config['mail_from'] = '';
    $config['app_url'] = 'http://example.test';
    if ($mailer->ready()) throw new RuntimeException('Non-HTTPS origin accepted.');
    $config['mail_transport'] = 'disabled';
    $mailer->invitation($recipient, 'es', 'habit-1');
    if (!str_contains(file_get_contents($log), 'email unavailable')) throw new RuntimeException('Disabled transport missed.');

    // Exercise the real claim query with a controlled clock boundary and a revoked receipt.
    $db->pdo->beginTransaction();
    $token = bin2hex(random_bytes(32));
    $db->run("UPDATE invitation_links SET token_hash=?,expires_at=UTC_TIMESTAMP()-INTERVAL 1 SECOND WHERE habit_share_id=?", [hash('sha256', $token), $receipt['share_id']]);
    $db->run("INSERT INTO users(name,email,password_hash) VALUES ('Invitation test',?,?)", [$recipient, password_hash(bin2hex(random_bytes(16)), PASSWORD_DEFAULT)]);
    $claimer = new InvitationEmails($db, ['id'=>$db->id(), 'email'=>$recipient]);
    foreach (['expired', 'revoked'] as $state) {
        if ($state === 'revoked') {
            $db->run("UPDATE invitation_links SET expires_at=UTC_TIMESTAMP()+INTERVAL 1 DAY WHERE habit_share_id=?", [$receipt['share_id']]);
            (new SharingModel($db, $sender))->changeShare(['id'=>$receipt['id'], 'status'=>'revoked']);
        }
        try {
            $claimer->claim(['kind'=>'habit','token'=>$token]);
            throw new RuntimeException('Unexpected claim of ' . $state . ' invitation.');
        } catch (AppError $error) {
            if ($error->key !== 'error_invitation_link') throw $error;
        }
    }
    echo "Legacy resend, rollback, mail transport, expiration and revocation checks passed.\n";
} finally {
    if ($db->pdo->inTransaction()) $db->pdo->rollBack();
    ini_restore('error_log');
    unlink($log);
}
