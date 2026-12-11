<?php
declare(strict_types=1);

final class PlannerDiagramSync extends BaseModel
{
    // Runs in the activity transaction, using the same lock/version as diagram edits.
    public function setCheckbox(array $entry, bool $checked, bool $onlyMissing = false): void
    {
        if (empty($entry['source_diagram_id']) || empty($entry['source_node_key']) || (int) $entry['owner_user_id'] !== $this->uid()) return;
        $diagram = $this->db->one('SELECT id FROM diagrams WHERE id=? AND owner_user_id=? FOR UPDATE', [$entry['source_diagram_id'], $this->uid()]);
        if (!$diagram) return;
        $node = $this->db->one('SELECT checkbox_state FROM diagram_nodes WHERE diagram_id=? AND node_key=? FOR UPDATE', [$diagram['id'], $entry['source_node_key']]);
        // Deleted sources must never prevent recording progress or be recreated.
        if (!$node || ($node['checkbox_state'] !== null && ($onlyMissing || (bool) $node['checkbox_state'] === $checked))) return;
        $this->db->run('UPDATE diagram_nodes SET checkbox_state=? WHERE diagram_id=? AND node_key=?', [(int) $checked, $diagram['id'], $entry['source_node_key']]);
        $this->db->run('UPDATE diagrams SET version=version+1,updated_at=UTC_TIMESTAMP() WHERE id=?', [$diagram['id']]);
    }
}
