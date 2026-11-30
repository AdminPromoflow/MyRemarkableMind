<?php
declare(strict_types=1);

final class LifeController
{
    public function __construct(private DB $db, private Auth $auth, private array $user) {}
    public function handle(string $action, array $data): mixed
    {
        if (in_array($action,['lifeAnalysisViews','lifeAnalysis','saveLifeAnalysisView','deleteLifeAnalysisView'],true)) {
            $analysis = new LifeAnalysisModel($this->db,$this->user);
            return match ($action) {
                'lifeAnalysisViews' => $analysis->views(),
                'lifeAnalysis' => $analysis->analysis($data),
                'saveLifeAnalysisView' => $analysis->save($data),
                'deleteLifeAnalysisView' => $analysis->delete($data),
            };
        }
        $model = new LifeModel($this->db, $this->user);
        return match ($action) {
            'lifeProfile' => $model->profile((int) ($data['id'] ?? 0)),
            'lifeResource' => $model->resource((int) ($data['id'] ?? 0)),
            'lifeFile' => $model->file($data),
            'saveLifeProfile' => $model->saveProfile($data),
            'saveLifeCatalog' => $model->saveCatalog($data),
            'saveLifeEvent' => $model->saveEvent($data),
            'deleteLifeEvent' => $model->deleteEvent($data),
            'createLifeResource' => $model->createResource($data),
            'updateLifeResource' => $model->updateResource($data),
            'shareLifeProfile' => $model->share($data),
            'respondLifeShare' => $model->respondShare($data),
            'saveLifeComment' => $model->saveComment($data),
            'deleteLifeComment' => $model->deleteComment($data),
        };
    }
}
