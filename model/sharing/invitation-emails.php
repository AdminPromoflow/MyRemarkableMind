<?php
declare(strict_types=1);

final class InvitationEmails extends BaseModel
{
    private const COLUMNS = [
        'habit' => 'habit_share_id',
        'mindspace' => 'mindspace_share_id',
        'life' => 'life_share_id',
    ];

    public function linksAvailable(): bool
    {
        return (bool) $this->db->one("SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='invitation_links'");
    }

    public function recipient(string $email, ?int $ownerId = null): ?array
    {
        $user = $this->db->one(
            'SELECT u.id,u.status,s.language FROM users u LEFT JOIN user_settings s ON s.user_id=u.id WHERE u.email=?',
            [$email],
        );
        if ($user && ($user['status'] !== 'active' || in_array((int) $user['id'], [$this->uid(), $ownerId], true))) {
            return null;
        }
        if (!$user && !$this->linksAvailable()) {
            error_log('MyRemarkable Mind: apply migration 042 to enable email invitations before registration.');
            return null;
        }
        return ['id' => $user['id'] ?? null, 'language' => $user['language'] ?? $this->user['language'] ?? 'en'];
    }

    /** A selection of habits gets one email, even when it creates several grants. */
    public function schedule(string $kind, array $ids, string $email, ?array $recipient, bool $unbound = false): void
    {
        if (!$ids || !$recipient) return;
        $column = self::COLUMNS[$kind];
        $destination = (string) $ids[0];
        if (!$recipient['id'] || $unbound) {
            if (!$this->linksAvailable()) return;
            $destination = bin2hex(random_bytes(32));
            $hash = hash('sha256', $destination);
            foreach ($ids as $id) {
                $this->db->run(
                    "INSERT INTO invitation_links ($column,token_hash,expires_at) VALUES (?,?,UTC_TIMESTAMP()+INTERVAL 7 DAY)
                     ON DUPLICATE KEY UPDATE token_hash=VALUES(token_hash),expires_at=VALUES(expires_at)",
                    [$id, $hash],
                );
            }
            if (!$recipient['id'] && ($this->db->one("SELECT setting_value FROM platform_settings WHERE setting_key='registration_enabled'")['setting_value'] ?? '1') !== '1') return;
        } elseif ($kind !== 'habit' && $this->linksAvailable()) {
            // A renewed invitation can reuse the row of a revoked or declined one.
            $this->db->run("DELETE FROM invitation_links WHERE $column=?", [$ids[0]]);
        }
        $this->db->afterCommit(static fn() => (new Mailer())->invitation($email, $recipient['language'], "$kind-$destination"));
    }

    /** Prove mailbox ownership, then attach pending invitations. Acceptance is a separate action. */
    public function claim(array $data): int
    {
        $kind = Validate::choice($data['kind'] ?? '', array_keys(self::COLUMNS));
        $token = Validate::text($data, 'token', 64);
        if (!preg_match('/^[a-f0-9]{64}$/D', $token) || !$this->linksAvailable()) fail('error_invitation_link', 404);
        $source = match ($kind) {
            'habit' => "habit_shares s JOIN invitation_receipts r ON r.share_id=s.id AND r.status='pending'
                JOIN users u ON u.id=s.owner_user_id AND u.status='active'",
            'mindspace' => 'mindspace_shares s',
            'life' => "life_shares s JOIN mindspace_items i ON i.id=s.profile_id JOIN mindspaces m ON m.id=i.mindspace_id
                JOIN users u ON u.id=m.owner_user_id AND u.status='active'",
        };
        $column = self::COLUMNS[$kind];
        $address = $kind === 'habit' ? 'r.recipient_email' : 's.recipient_email';
        $unbound = $kind === 'life' ? '' : ' AND s.recipient_user_id IS NULL';
        $rows = $this->db->all(
            "SELECT s.id,l.id AS link_id FROM $source JOIN invitation_links l ON l.$column=s.id
             WHERE l.token_hash=? AND l.expires_at>UTC_TIMESTAMP() AND $address=? AND s.status='pending'$unbound FOR UPDATE",
            [hash('sha256', $token), $this->user['email']],
        );
        if (!$rows) fail('error_invitation_link', 404);
        foreach ($rows as $row) {
            if ($kind === 'mindspace' && !(new MindSpaceShares($this->db, $this->user))->pendingInvitation((int) $row['id'])) {
                fail('error_invitation_link', 404);
            }
            if ($kind !== 'life') {
                $table = $kind === 'habit' ? 'habit_shares' : 'mindspace_shares';
                $this->db->run("UPDATE $table SET recipient_user_id=? WHERE id=?", [$this->uid(), $row['id']]);
            }
            $this->db->run('DELETE FROM invitation_links WHERE id=?', [$row['link_id']]);
        }
        if ($kind !== 'life') $this->notify($this->uid(), 'notification_invitation');
        return (int) $rows[0]['id'];
    }

    public function resend(array $data): void
    {
        $kind = Validate::choice($data['kind'] ?? '', array_keys(self::COLUMNS));
        $id = (int) ($data['id'] ?? 0);
        // A disabled transport must not replace an outstanding verification link.
        if (!(new Mailer())->ready()) fail('invitation_mail_disabled', 503);
        if ($kind === 'habit') {
            (new SharingModel($this->db, $this->user))->resend($id, $this);
            return;
        }
        if ($kind === 'mindspace') {
            (new MindSpaceShares($this->db, $this->user))->resend($id, $this);
            return;
        }
        $share = $this->db->one(
            "SELECT s.recipient_email FROM life_shares s JOIN mindspace_items i ON i.id=s.profile_id
             JOIN mindspaces m ON m.id=i.mindspace_id WHERE s.id=? AND m.owner_user_id=? AND s.status='pending' FOR UPDATE",
            [$id, $this->uid()],
        );
        if (!$share) fail('error_not_found', 404);
        $email = $share['recipient_email'];
        $unbound = $this->linksAvailable() && $this->db->one('SELECT id FROM invitation_links WHERE life_share_id=?', [$id]);
        $this->schedule('life', [$id], $email, $this->recipient($email), $unbound);
    }
}
