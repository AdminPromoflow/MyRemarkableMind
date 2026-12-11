-- Operación completada en la base publicada el 11 de diciembre de 2026.
-- Se ejecutó con comprobaciones adicionales de dependencias vacías.
-- Resultado verificado: categoría, hábitos y rutina de Ejercicios ausentes.
-- Alcance verificado: categoría Ejercicios (6), cuenta de Aleina (1),
-- 40 hábitos, 1 rutina, 1 registro de cumplimiento y 0 tareas.
-- Referencia del borrado; no es necesario volver a ejecutarlo.
-- No desactiva las claves foráneas. Si se reutiliza, ejecutar el bloque completo.
USE u348170507_habits;
START TRANSACTION;

-- Si cambia la categoría o cualquiera de esos conteos, no borrar nada.
SET @exercise_category = (
    SELECT c.id
    FROM habit_categories c
    JOIN users u ON u.id = c.owner_user_id
    WHERE c.id = 6 AND c.name = 'Ejercicios'
      AND u.id = 1 AND u.email = 'aleinarossui@gmail.com'
      AND (SELECT COUNT(*) FROM habits h WHERE h.category_id = c.id) = 40
      AND NOT EXISTS (SELECT 1 FROM habits h WHERE h.category_id = c.id AND h.owner_user_id <> u.id)
      AND (SELECT COUNT(*) FROM routines r WHERE r.category_id = c.id AND r.owner_user_id = u.id) = 1
      AND NOT EXISTS (SELECT 1 FROM calendar_tasks t WHERE t.category_id = c.id)
      AND (SELECT COUNT(*) FROM habit_completions hc JOIN habits h ON h.id = hc.habit_id WHERE h.category_id = c.id) = 1
    FOR UPDATE
);

DELETE hc FROM habit_completions hc
JOIN habits h ON h.id = hc.habit_id
WHERE h.category_id = @exercise_category AND h.owner_user_id = 1;

DELETE FROM habits
WHERE category_id = @exercise_category AND owner_user_id = 1;

DELETE FROM routines
WHERE category_id = @exercise_category AND owner_user_id = 1;

DELETE FROM habit_categories
WHERE id = @exercise_category AND owner_user_id = 1 AND name = 'Ejercicios';

COMMIT;

SELECT @exercise_category AS categoria_procesada,
       (SELECT COUNT(*) FROM habit_categories WHERE id = 6) AS categorias_restantes,
       (SELECT COUNT(*) FROM habits WHERE category_id = 6) AS ejercicios_restantes,
       (SELECT COUNT(*) FROM routines WHERE category_id = 6) AS rutinas_restantes;
