ALTER TABLE habit_shares
    MODIFY recipient_user_id BIGINT UNSIGNED NULL,
    ADD CONSTRAINT chk_habit_share_recipient CHECK (recipient_user_id IS NOT NULL OR status IN ('pending','revoked'));

CREATE TABLE invitation_links (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    token_hash CHAR(64) CHARACTER SET ascii NOT NULL,
    expires_at DATETIME NOT NULL,
    habit_share_id BIGINT UNSIGNED NULL UNIQUE,
    mindspace_share_id BIGINT UNSIGNED NULL UNIQUE,
    life_share_id BIGINT UNSIGNED NULL UNIQUE,
    INDEX ix_invitation_token (token_hash),
    FOREIGN KEY (habit_share_id) REFERENCES habit_shares(id) ON DELETE CASCADE,
    FOREIGN KEY (mindspace_share_id) REFERENCES mindspace_shares(id) ON DELETE CASCADE,
    FOREIGN KEY (life_share_id) REFERENCES life_shares(id) ON DELETE CASCADE,
    CHECK ((habit_share_id IS NOT NULL) + (mindspace_share_id IS NOT NULL) + (life_share_id IS NOT NULL) = 1)
) ENGINE=InnoDB;
