<?php
declare(strict_types=1);
final class ProjectsController
{
    public function __construct(private DB $db, private Auth $auth, private array $user) {}
    public function handle(string $action, array $data): mixed
    {
        $model = new ProjectsModel($this->db,$this->user);
        if (!$model->available()) fail('projects_setup',503);
        return match ($action) {
            'saveProject' => $model->save($data),
            'deleteProject' => $model->delete($data),
            'changeProjectGoals' => $model->changeGoals($data),
            'moveProjectGoal' => $model->move(['type'=>'goal','ref'=>$data['goal_id'] ?? null] + $data),
            'moveProjectEntry' => $model->move($data),
            'addProjectResource' => $model->addResource($data),
            'removeProjectResource' => $model->removeResource($data),
            default => fail('error_not_found',404),
        };
    }
}
