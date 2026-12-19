# Instalar en Hostinger

## Completar tareas en Pendientes — 19 de diciembre de 2026

Se aplicó y registró `041_pending_task_completion.sql` en Hostinger. La columna `calendar_tasks.pending_completed_on` guarda la fecha de realización de una tarea sin programarla y vuelve a `NULL` al desmarcarla.

Se verificaron las 41 migraciones y sus sumas de comprobación. Se conservaron las 63 tareas, incluidas las 8 pendientes, y los 38 registros de realización. En Chrome se confirmó que las 8 tareas pendientes del sitio publicado tenían casilla. Las pruebas de marcar, recargar y desmarcar se hicieron con datos de prueba en local.

## Relaciones en las tareas — 18 de diciembre de 2026

El formulario de la agenda publicada ocultaba **Relationships** porque la base de datos llegaba hasta la migración 038. Se verificaron las 38 versiones anteriores y se aplicaron y registraron en phpMyAdmin `039_task_selections.sql` y `040_activity_picker_usage.sql`. La primera habilita las categorías adicionales y los vínculos con personas de My Life. La segunda inicializó el historial de los selectores con 26 registros de uso.

Las 40 versiones y sus sumas de comprobación coinciden con el proyecto. Se verificaron las tres tablas nuevas y sus cinco claves foráneas. Los conteos se mantuvieron en 63 tareas, 20 hábitos, 1 perfil y 13 metas. En Chrome se abrió **Relationships** al crear y editar una tarea y se comprobó el formulario **New relationship** sin guardar datos de prueba. Para actualizar una pestaña anterior al cambio, guarda primero cualquier borrador y recarga la página.

## Guardado de elementos del diagrama — 11 de diciembre de 2026

Corregido en Hostinger el error `error_database` al añadir elementos al diagrama. El código publicado consultaba y guardaba `diagram_nodes.web_url`, pero la base `u348170507_habits` solo tenía las migraciones 001–037 y esa columna no existía.

Se comprobaron los checksums de las 37 migraciones existentes contra los archivos del proyecto y se aplicó únicamente `038_diagram_web_links.sql`: añade `web_url VARCHAR(2048) NULL`. Se registró su SHA-256 `effa92e3e1c8fd5ff3e38fcc6011865d7dacb24dc1c6fbff81fbee66b2e71552` en `schema_migrations`. La consulta posterior confirmó las 38 versiones y sus checksums, además del tipo, longitud y nulabilidad de la columna. No quedan migraciones pendientes respecto al proyecto revisado.

Los conteos antes y después de la migración permanecieron en **30 diagramas, 256 elementos, 17 hábitos, 44 tareas y 13 metas**. Después se pulsó **Try again** en el diagrama abierto de Safari para guardar el elemento que la usuaria ya había intentado crear. La interfaz confirmó **Diagram saved** y el elemento permaneció tras recargar. No se crearon ejemplos de prueba ni se publicaron otros archivos de aplicación.

## Check de tareas y creación en Pendings — 11 de diciembre de 2026

Safari mostró errores HTTP 404 repetidos en `controller/dashboard/index.php?action=data`, la consulta que actualiza la pantalla después de completar una actividad o guardar un pendiente. En la misma sesión autenticada, esa ruta y `api.php?action=data` devolvieron HTTP 200 con JSON válido al consultarlas con `cache: 'no-store'`. Las peticiones AJAX usan ahora esa opción para evitar reutilizar datos antiguos o errores del alojamiento almacenados en caché.

La corrección está en `view/global/request.js` y debe publicarse por Git; no requiere SQL. Se verificaron 31 pruebas JavaScript, incluidas regresiones de marcar/desmarcar tareas y hábitos, crear pendientes y mostrar fallos reales de conexión sin repetir el guardado. Las tres regresiones de caché fallan al retirar la corrección. La suite del servidor pasó 536 comprobaciones HTTP en una base aislada. El diagnóstico de producción solo consultó datos; no modificó actividades reales.

## Enlace a Mis finanzas — 11 de diciembre de 2026

Se reprodujo en Safari el error al seguir la flecha de «11. Mis finanzas» del diagrama Me. La petición `controller/dashboard/index.php?action=data` devolvía HTTP 404. Los enlaces a documentos consultan ahora el catálogo autorizado mediante `mindspace`, sin depender de actualizar todo el dashboard. Conservan el guardado pendiente, la validación del destino y los enlaces a celdas; los destinos de hábitos específicos mantienen su comprobación actualizada de hábitos.

Validación: 38 pruebas JavaScript y navegación real en Chrome con la ruta de dashboard simulada como HTML 404. Se comprobó apertura del libro con cuatro pestañas, regreso al diagrama, apertura y recarga de una celda concreta y regreso al cuadro de origen. El cambio de código queda preparado para publicación por Git; no requiere migración SQL ni modifica los datos de la hoja.

## Excepciones de hábitos — 11 de diciembre de 2026

Al revisar el error de base de datos en Chrome, el código publicado ya incluía las excepciones, pero `u348170507_habits` llegaba hasta `036_goal_subfolders.sql` y no tenía `habit_exceptions`. Se aplicó únicamente `037_habit_exceptions.sql` mediante phpMyAdmin y se registró su SHA-256 `0a8ac6733e346671f1a8676d4323a8ca06629acc3777547d02bbfc2901f208fb` en `schema_migrations`, sin ejecutar semillas ni importar datos.

La consulta posterior confirmó el checksum, la tabla vacía y sus dos claves foráneas. Los conteos antes y después permanecieron en **57 hábitos, 27 registros de cumplimiento, 43 tareas y 13 metas**. Chrome cargó la pantalla de acceso del sitio después de la corrección; la sesión de la aplicación no estaba iniciada, por lo que no se verificó el calendario autenticado. La sesión de Hostinger sí permitió comprobar y corregir la base publicada.

## Eliminación de Ejercicios — 11 de diciembre de 2026

Por solicitud de la propietaria, se eliminó en `u348170507_habits` la categoría **Ejercicios** (`id=6`, `owner_user_id=1`), sus **40 hábitos**, **1 rutina** y **1 registro de cumplimiento**. Se ejecutó una transacción desde phpMyAdmin con condiciones sobre la identidad, los conteos y la ausencia de dependencias, manteniendo activas las claves foráneas. Antes del borrado se verificó que no había tareas de esa categoría ni vínculos con metas, documentos o colaboraciones.

phpMyAdmin confirmó los cuatro borrados y una consulta independiente posterior verificó **0 categorías, 0 hábitos y 0 rutinas de Ejercicios**. Permanecieron **17 hábitos, 26 registros de cumplimiento, 43 tareas y 13 metas**. El calendario autenticado no se verificó porque Chrome mostró la pantalla de inicio de sesión al recargar la aplicación. La referencia SQL está en `output/sql/delete-exercises.sql`; no hace falta volver a ejecutarla.

## Requisitos

PHP 8.2 o posterior con `pdo_mysql`, `mbstring`, `json` y `session`; MySQL 8.0.16+ o MariaDB 10.4+; HTTPS y Apache/LiteSpeed con `.htaccess`. La aplicación funciona dentro de un subdirectorio como `/MyRemarkableMind/` porque las rutas del frontend son relativas.

## Sitio de esta instalación

La sesión de hPanel revisada el 23 de noviembre de 2026 corresponde a **aleinarossui.com**. El repositorio MyRemarkableMind está conectado a `public_html/MyRemarkableMind`. La instalación conserva la base **u348170507_habits**, con usuario **u348170507_habits**. Estos nombres no son contraseñas. El archivo `config/local.php` de desarrollo contiene credenciales del MySQL local y no debe copiarse a producción.

## Duración de la sesión — 8 de diciembre de 2026

**Ajustes → Sesión** permite conservar el acceso al cerrar el navegador o elegir 1–10.080 minutos de inactividad. Antes de desplegar este código, aplicar `035_session_preferences.sql` y registrar su checksum mediante el flujo de migraciones. Añade `user_settings.session_timeout_minutes` y `persistent_logins`; mantiene 1.440 minutos como valor inicial. Aplicada y verificada en la base local `mi_rutina` y en `u348170507_habits` de Hostinger, conservando los registros existentes.

El 8 de diciembre se corrigió `error_database` en producción: el código de sesiones ya estaba desplegado, pero faltaban las migraciones **034_calculator_access.sql** y **035_session_preferences.sql**. Se aplicaron mediante phpMyAdmin desde Chrome y se registraron sus checksums SHA-256: `29d7bc9f8fe0d5151469d6bce5c6857c6e69e94e5cd190730f118ed66e5cbf20` y `b240c47992bb603291ff26f676f6abdbea61ff578b658011dcf3c294f84a54e1`, respectivamente. Se verificaron las tres tablas nuevas, sus tres claves foráneas, la columna con valor inicial 1440 y la restricción `session_timeout_range`. Antes y después se conservaron 2 usuarios, 57 hábitos, 26 diagramas y 161 nodos. En la sesión existente de Safari se abrió cada uno de los seis accesos del Home y se confirmó que recargar vuelve a mostrar el Home sin el error. Esta reparación no publicó archivos ni modificó contenidos de usuario.

## Sin terminar en My day to day — 2 de diciembre de 2026

La categoría **Sin terminar / Not finished** reúne en la hoja de hoy todas las tareas programadas para fechas anteriores que aún no tienen registro de cumplimiento. Conserva sus fechas, categorías y vínculos originales. Se excluyen hábitos, tareas terminadas, fechas futuras y actividades sin fecha de **Pendings**. Completar una tarea desde esta categoría registra la fecha de su ocurrencia y la retira de la agrupación. No requiere migración SQL.

El despliegue Git `49fe910b` quedó completado en `public_html/MyRemarkableMind`. Verificado en Chrome con la sesión de Hostinger de `aleinarossui.com`: la categoría aparece junto a las habituales y la hoja de hoy muestra las seis tareas anteriores sin terminar. La prueba de completar se realizó únicamente en una vista local aislada. Pasaron 53 pruebas JavaScript de calendario, filtros, recurrencias, completado, navegación, prioridades y progreso; se comprobó también la vista a 390 px y ambos idiomas.

## Grupos de My Life — 30 de noviembre de 2026

**My Life → Nuevo perfil de vida → Grupo**, o **Crear grupo**, crea un grupo con nombre propio. Puede combinar perfiles existentes y nuevos de vínculos, áreas, situaciones, triggers y temas personales. Los nuevos integrantes también aparecen como perfiles individuales en My Life. Ajustes del perfil permite añadir o retirar integrantes; retirarlos conserva sus perfiles y las observaciones anteriores.

Cada experiencia del grupo guarda fecha, descripción general y notas y valoraciones independientes por integrante. Diario presenta todas las observaciones; Panorama permite elegir un sentimiento para comparar integrantes o filtrar uno y explorar sus sentimientos. Analizar juntos conserva su función independiente para comparar perfiles individuales. El grupo no copia sus registros a las historias individuales ni concede acceso a ellas al compartirlo.

Al registrar o editar un evento, cada integrante aparece en una sección numerada con su tipo de evento, descripción y gráfica independiente. El número de secciones corresponde al grupo; al editar también se conservan los integrantes históricos de ese evento. Cambiar el tipo o la selección de una sección no altera las demás. Guardar incluye las selecciones pendientes de todas las gráficas, y los registros antiguos mantienen sus valoraciones generales. Cada integrante conserva su `kind` dentro de `participants_json`; no requiere otra migración en Hostinger. Publicar el código actualizado, incluido `view/life/rating-picker.js`, mediante Git.

Validación del formulario separado: 476 comprobaciones HTTP, nueve de esquema y 47 pruebas JavaScript relacionadas. Se probaron grupos de 1, 3 y 5 integrantes, errores y reintentos sin pérdida de borradores, filtros por tipo individual, y guardado y recarga con cuatro secciones en navegador. La edición del catálogo mantiene las selecciones pendientes de las otras gráficas. Vista móvil comprobada a 390 px, sin desbordamiento y con el botón Guardar accesible.

Aplicada y verificada **033_life_groups.sql** en `mi_rutina` local y `u348170507_habits` en Hostinger. Añade `life_profiles.profile_kind`, `life_group_members` y `life_events.participants_json`. SHA-256: `1efb260af2728cb7266d12cc39ed77066ceaad27bee907bf342bc5aec94a059b`. Hostinger confirmó checksum, las dos columnas y las dos relaciones con `life_profiles`. Se conservaron hábitos/tareas/metas/documentos/perfiles/eventos: local `40 / 0 / 0 / 0 / 0 / 0`, Hostinger `56 / 9 / 5 / 68 / 2 / 4`. No se insertaron ejemplos en las bases reales. Evidencia: `tests/.runtime/life-groups-hostinger.png`.

Validación: 475 comprobaciones HTTP y nueve de esquema en una base aislada, 43 pruebas JavaScript relacionadas, sintaxis y `git diff --check`. Se comprobó en navegador la creación con perfiles existentes y nuevos, notas y sentimientos independientes, guardado y recarga, Panorama, filtro por integrante, edición de integrantes, separación de Analizar juntos y formularios móviles de 390 px. Los permisos y las clasificaciones históricas incluyen las observaciones por integrante. El código queda en el proyecto local para la publicación habitual por Git; Hostinger recibió únicamente el cambio de base de datos.

## My Life — 29 de noviembre de 2026

Comparaciones: **My Life → Analizar juntos** permite seleccionar varios vínculos, áreas, situaciones u otros perfiles; una línea por ítem compara el mismo sentimiento y sus descendientes sobre fechas reales. Se pueden guardar comparaciones privadas con nombre, filtros de fecha y agrupación por evento/día/semana/mes. La escala relativa conserva el signo: 8/10 y 800/1000 son 80 %, y −8 con límite −10 es −80 %. Cada punto conserva el valor y la escala originales y permite abrir la experiencia y regresar. Cero cuenta como valoración; la ausencia queda sin observación. Las diferencias relativas se expresan en puntos porcentuales.

Aplicada y verificada `032_life_analysis.sql` en `mi_rutina` local y `u348170507_habits` en Hostinger. Crea `life_analysis_views`, con propietario, configuración JSON y control de versión. SHA-256: `8819c5c7bc34070a8bf51d2e77b9a915c9193f740076b761ebd5ffeb61232af2`. Se conservaron hábitos/tareas/metas/documentos: local `40 / 0 / 0 / 0`, Hostinger `54 / 9 / 6 / 51`. Hostinger confirmó checksum correcto, tabla vacía y relación con `users`. Evidencia: `tests/.runtime/life-analysis-hostinger.png`. No se insertaron ejemplos en bases reales. El código queda para publicación por Git; no se subieron archivos de aplicación.

La comparación incorpora cambios locales y consulta observaciones actuales cada 15 segundos mientras está visible, además de actualizar al recuperar el foco y mediante Actualizar ahora. Una respuesta antigua no puede reemplazar un evento recién guardado. Cada consulta comprueba permisos: los perfiles compartidos solo aportan eventos compartidos y dejan de aportar datos al revocar acceso. Guardar una comparación no concede acceso adicional.

Validación de comparaciones: 43 pruebas JavaScript relacionadas (24 nuevas de cálculo y actualización), 10 grupos de aceptación HTTP sobre una base aislada, sintaxis y `git diff --check`. Navegador: tres tipos de perfil con escalas distintas y negativos, guardado y recuperación tras recargar, desglose del sentimiento, agrupación semanal, escala original, ocultar líneas, detalle del valor original, navegación de ida/vuelta y refresco automático de 700/1000 a 800/1000. Vista móvil de 390 px sin desbordamiento horizontal de la página; la gráfica tiene desplazamiento propio. Capturas: `tests/.runtime/life-analysis-desktop.jpg` y `tests/.runtime/life-analysis-mobile.jpg`.

Panorama muestra las acciones Editar y Añadir contenido como dos iconos pequeños dentro de cada tarjeta de la línea del tiempo. Se retiró la tarjeta grande del evento seleccionado que aparecía debajo de la gráfica. Las acciones mantienen el evento de destino, las etiquetas accesibles y el regreso desde archivos al mismo cuadrito. Cambio de JavaScript/CSS, sin migración de base de datos; publicar por Git. Verificados ambos botones en navegador.

Corrección del formulario de experiencias: Guardar cambios incluye el sentimiento y la intensidad seleccionados aunque no se haya pulsado «Añadir esta valoración». El autoguardado redibuja Panorama y selecciona la escala del evento guardado. «Añadir contenido» está disponible al crear y editar un evento; guarda primero los cambios y vincula el nuevo archivo al ID persistido. Enter conserva la acción de guardar. El formulario desplaza sus campos sin cubrir los botones de guardar/cancelar y la gráfica explica cuando no hay valoraciones. Este ajuste solo modifica JavaScript, CSS y traducciones: no requiere migración ni SQL en Hostinger; publicar el código por Git. Validado con 75 pruebas JavaScript (cinco nuevas de regresión), sintaxis y pruebas de navegador de guardado directo, autoguardado más cierre, recarga, Enter, diagrama y spreadsheet vinculados, regreso al evento y pantalla pequeña. Los ejemplos se crearon únicamente en la base aislada de pruebas.

Aplicada `030_my_life.sql` en XAMPP (`mi_rutina`) y Hostinger (`u348170507_habits`). SHA-256: `b9be7697094bdd790c2e91052f856ae4fd35029be3fe42d976e86cbabe2d06c7`. Añade los tipos de documento `life` y `goal`, siete tablas de My Life y doce relaciones. Hostinger confirmó las siete tablas, las doce relaciones y el registro de migración. Se conservaron los conteos de hábitos/tareas/metas/documentos: local `40 / 0 / 0 / 0`, Hostinger `54 / 9 / 6 / 49`. Se ejecutó únicamente la migración 030 y su registro, sin semillas ni contenido de prueba en las bases reales.

My Life organiza perfiles por vínculos, áreas, situaciones, triggers, temas personales y clasificaciones creadas por la persona. Los perfiles son documentos de All main spaces y aparecen también en el índice My Life. Diario presenta eventos y notas; Panorama presenta valoraciones sobre una línea de eventos, con exploración de categorías y subcategorías. Los registros conservan su escala original y su clasificación histórica; la gráfica separa escalas y promedia las observaciones de cada categoría sin convertir datos ausentes en cero.

Los contenidos se guardan en la carpeta asociada. El visor de consulta permite Anterior/Siguiente entre notas, diagramas, hojas, Kanban–Scrum, hábitos, archivos y metas. Editar abre el documento original, con regreso al perfil o evento. Las metas comparten identidad con My Goals y sincronizan sus nombres. Compartir un perfil permite consultar y comentar los eventos y contenidos seleccionados; las carpetas compartidas no exponen los perfiles ni los documentos creados para ellos. Eliminar un evento conserva sus archivos y retira la visibilidad compartida de sus asociaciones.

Validación: 459 comprobaciones HTTP y nueve de esquema en una base aislada; 93 pruebas JavaScript; sintaxis de 16 archivos PHP y nueve JavaScript. Se revisó en navegador la creación del perfil, las emociones por niveles, valores negativos, escalas históricas, aspectos personalizados, varias notas, Scrum, navegación del visor, edición del original, regreso al evento y presencia de la misma meta en My Goals. Las capturas y datos de demostración pertenecen exclusivamente al entorno de pruebas.

El código de aplicación queda en el proyecto local para la publicación habitual mediante Git. Incluir `controller/life`, `model/life`, `view/life`, las traducciones y los cambios de rutas, activos, navegación e integración. Hostinger recibió el cambio de base de datos; no se subieron archivos de aplicación por el administrador de archivos.

## Plazos, carpetas y orden de metas

La migración `031_goal_folder_order.sql` añade el orden persistente de las carpetas de My Goals. Aplicada y verificada el 29 de noviembre de 2026 en XAMPP (`mi_rutina`) y Hostinger (`u348170507_habits`), con SHA-256 `31031a4e1e51c245f4d9e2629a4a79e4b9670a38160e00e541fc57d79dd99bb9`. Se comprobaron la columna `sort_order`, el índice por usuario/orden y el registro de migración. Los conteos de metas/carpetas/hábitos/tareas se conservaron: local `0 / 0 / 40 / 0`, Hostinger `6 / 0 / 54 / 9`. Se ejecutaron únicamente la migración y su registro, sin semillas ni despliegue de código.

Las carpetas y las metas se pueden arrastrar desde el primer clic para cambiar su posición. Una marca indica el lugar de inserción, tanto en filas como en columnas; las carpetas nuevas quedan al final y renombrarlas conserva el orden. También se pueden ordenar desde su control de movimiento con Alt + flechas. Verificado el arrastre, el traslado de metas a carpetas y la persistencia al recargar; 450 comprobaciones HTTP, nueve de esquema y 11 pruebas JavaScript pasaron en el entorno aislado. El código queda preparado para publicación mediante Git.

La migración `029_goal_organization.sql` añade carpetas privadas, orden persistente y los plazos diario, semanal, mensual, anual, diez años y personalizado. El plazo clasifica la meta; la fecha objetivo sigue siendo opcional y no se reinician automáticamente los aportes. Las metas anteriores conservan sus vínculos y quedan sin carpeta ni plazo definido.

Aplicada y verificada el 29 de noviembre de 2026 en XAMPP (`mi_rutina`) y Hostinger (`u348170507_habits`). SHA-256: `f1483a940b02084a8854b470e698b144cea2b099df67a7a3689446978e5c7fd5`. Se comprobaron la tabla, las cinco columnas nuevas y el registro de migración. Se conservaron los conteos de hábitos/tareas/metas: local `40 / 0 / 0`, Hostinger `54 / 9 / 6`. Se aplicó únicamente esta migración, sin ejecutar semillas ni desplegar archivos.

El código queda para publicación mediante Git. «Nueva meta» desde una actividad abre el formulario completo y vuelve al borrador con la nueva meta seleccionada. My Goals muestra las carpetas como iconos de archivo, igual que My Space: se abren con un clic y la ruta superior permite volver a la raíz. Se pueden arrastrar metas a una carpeta, sacarlas arrastrándolas a «Mis metas» en la ruta y reordenarlas dentro de la carpeta. Una meta nueva toma como destino la carpeta abierta. El teclado permite reordenar con Alt + flechas; al editar una meta también se puede cambiar su carpeta. Eliminar una carpeta conserva sus metas y aportes. La presentación inicial de carpetas reutiliza la migración 029; su orden manual utiliza la migración 031 descrita arriba.

Validación: 445 comprobaciones HTTP y nueve de esquema en una base aislada, pruebas de arrastre y contribuciones, y revisión visual de creación desde actividad, cancelación, plazos personalizados, carpetas, orden y recarga. Producción solo recibió la migración de estructura.

## Importancia y urgencia de las actividades

La migración `028_activity_priority.sql` agrega `importance`, `urgency` y `priority_scale` a hábitos, tareas y metas, y la escala personal a `user_settings`. Las tarjetas conservan estos campos en su contenido JSON. Una tarjeta y su actividad programada sincronizan sus puntuaciones; las actualizaciones de clientes anteriores conservan los valores existentes.

Aplicada y verificada el 27 de noviembre de 2026 tanto en `mi_rutina` local como en `u348170507_habits` de Hostinger. Checksum: `a4935a78f7df2ec172e437a0022d0249f1e00bead2e19c08447978db078f9672`. Se verificaron las diez columnas nuevas y se conservaron los conteos de hábitos, tareas y metas: local `40 / 0 / 0`; Hostinger `53 / 9 / 6`. Se ejecutó únicamente esta migración y su registro, sin reinsertar categorías ni plantillas.

El código se publica mediante Git. Después de publicarlo, comprobar en Ajustes las escalas 1–5, 1–10 (predeterminada), 1–100, 1–1000, personalizada y 0–1 (no/sí). Al cambiar la escala se adaptan las puntuaciones mostradas sin borrar las valoraciones guardadas. En Mi día a día y Pendientes, la bandera roja significa urgente y la verde importante; el texto accesible y la ayuda muestran su puntuación. Las dos opciones son independientes.

Validación: `node --test tests/activity-priority.cjs tests/calendar.cjs tests/calendar-order.cjs tests/card-calendar.cjs tests/goals.cjs tests/progress.cjs tests/mindspace.cjs tests/diagrams.cjs` y `tests/functional.py` sobre una base aislada. La comprobación visual incluyó guardado, recarga, conversión 7/10 → 70/100, modo binario, escala personalizada, las dos banderas junto a la hora y banderas independientes en pendientes.

## Conexión de producción

Crea directamente en el servidor `public_html/MyRemarkableMind/config/local.php` (se excluye de Git):

```php
<?php
return [
    'db_host' => 'localhost',
    'db_port' => 3306,
    'db_name' => 'u348170507_habits',
    'db_user' => 'u348170507_habits',
    'db_password' => 'CONTRASEÑA_ELEGIDA_EN_HOSTINGER',
    'db_socket' => '',
    'app_url' => 'https://aleinarossui.com/MyRemarkableMind',
    'secure_cookies' => true,
    'session_path' => __DIR__ . '/../storage/sessions',
    'mail_transport' => 'mail',
    'mail_from' => '', // Usa no-reply@aleinarossui.com.
];
```

En la instalación realizada, `local.php` lee la contraseña desde `config/database-password.txt` usando `rtrim(file_get_contents(...), "\r\n")`. Ese archivo contiene únicamente la contraseña, sin comillas, y también está excluido de Git y protegido por `.htaccess`. Este método evita problemas con caracteres especiales dentro de una cadena PHP.

Si utilizas el ejemplo anterior, completa la contraseña real directamente en el servidor. Conserva las comillas; si la contraseña contiene comillas simples o barras invertidas, hay que escaparlas en PHP. No incluyas este archivo en un commit. Los permisos deben permitir su lectura al proceso PHP del alojamiento (normalmente 600/640, según propietario), sin permitir acceso HTTP.

El directorio `storage` y su subdirectorio `sessions` deben poder ser escritos por el usuario de PHP. No uses permisos 777. En Hostinger, PHP suele ejecutarse con el propietario de los archivos; comprueba los permisos reales.

## Importar el esquema y los datos

La exportación `storage/hostinger-mi-rutina.sql` se importa en **la nueva base vacía**, desde phpMyAdmin → Importar. No contiene `CREATE DATABASE`, `DROP DATABASE`, `GRANT`, procedimientos, disparadores ni definidores. Incluye tablas, cuenta de Aleina, roles, preferencias, categorías, plantillas y rutina. No incluye sesiones ni límites de intentos del entorno local.

Si partes desde cero y tienes SSH, ejecuta `php bin/install.php` y `php bin/import-routine.php` después de guardar la conexión. Si ya importaste la exportación, ejecutar el instalador de nuevo es idempotente.

Tras importar, el enlace de activación de Aleina utiliza el mismo token de un solo uso, reemplazando el origen local por `https://aleinarossui.com/MyRemarkableMind/`. Si Aleina ya había activado su cuenta antes de exportar, inicia sesión con la misma contraseña. Para emitir un nuevo enlace, mediante SSH:

```sh
php bin/reset-password.php aleinarossui@gmail.com
```

Este comando invalida sesiones anteriores y genera un enlace que caduca en una hora. No envía correos.

## Recuperación de contraseña

La pantalla de acceso incluye **Recuperar contraseña / Forgot password?**. La cuenta inicial utiliza `aleinarossui@gmail.com`. Aplica `003_password_recovery.sql` con el migrador antes de desplegar la recuperación; para esta instalación, `storage/hostinger-recovery.sql` contiene la migración, su checksum y la corrección autorizada del correo de Aleina, conservando su identificador y contenido.

Configura `mail_transport` como `mail` en el `local.php` de producción. Un `mail_from` vacío usa `no-reply@` seguido del dominio de `app_url`; se incluyen también las cabeceras Date y Message-ID. Si se configura una dirección propia, debe pertenecer al dominio autorizado para enviar. Revisa el buzón y spam para comprobar la entrega. No copies los correos de prueba a producción.

Los enlaces duran 30 minutos y solo pueden usarse una vez. Pedir un enlace no cambia la contraseña. El restablecimiento invalida las sesiones anteriores y requiere iniciar sesión de nuevo. La aplicación restringe las solicitudes a 3 por dirección/hora, 20 por IP/hora, 8 por minuto y 90 por día para toda la plataforma. Para mayor volumen y entregabilidad, integra un proveedor SMTP autenticado antes de ampliar límites.

## Invitaciones por correo

1. Con el código actualizado, ejecuta `php bin/migrate.php` desde la raíz de MyRemarkableMind. La migración `042_invitation_email.sql` crea `invitation_links` y permite guardar invitaciones de hábitos pendientes de registro. Conserva los permisos y los datos existentes.
2. Comprueba en `config/local.php` que `app_url` sea la URL HTTPS completa de la aplicación, incluido el subdirectorio, y que `mail_transport` sea `mail`. Usa en `mail_from` una dirección autorizada del dominio. Las variables `RUTINA_APP_URL`, `RUTINA_MAIL_TRANSPORT` y `RUTINA_MAIL_FROM` tienen prioridad sobre el archivo.
3. Si no llega el aviso, consulta el registro de errores de PHP. El mensaje `email unavailable` indica que el correo está desactivado, que falta la función `mail()` o que la configuración es inválida. El mensaje `rejected by the mail transport` indica que falló el intento de envío. Si PHP aceptó el mensaje, comprueba la entrega con el proveedor y revisa el correo no deseado.
4. Para recuperar solicitudes pendientes, usa **Reenviar correo** en **Invitaciones** o en el diálogo para compartir un perfil de **My Life**. La actualización no envía automáticamente las solicitudes antiguas.

## Git y despliegues

### Bibliotecas de Archivos — 27 de noviembre de 2026

Se aplicó **027_file_libraries.sql** en `u348170507_habits` desde phpMyAdmin después de confirmar que no estaban la migración ni las tablas nuevas. Añade `files` a los tipos de MindSpace y crea `library_entries` (9 columnas) y `library_file_chunks` (3 columnas), con tres relaciones de borrado en cascada. Se verificó el checksum `c385e48ed1d150d7c6649bc6d4ffa5cfda24d5a7bd647bfb644c2ab9169a1430` en `schema_migrations`.

La aplicación publicada mostraba «The database is unavailable» al crear My files porque faltaba este esquema. Se reintentó el formulario abierto en Safari y se creó correctamente el ítem 68, dentro del espacio 186 y la carpeta 67. El conteo pasó de 38 a 39 documentos, con una biblioteca de archivos; la pantalla muestra Upload files, Create PDF, New folder y orden por fecha. No se modificaron los documentos anteriores.

Validación local: 403 comprobaciones HTTP, 72 pruebas de MindSpace/PDF/fechas, cuatro pruebas específicas de carga multipart/orden/navegación y ocho comprobaciones de errores de base de datos. En navegador se verificaron carpetas, carga múltiple de imágenes y PDF, generación de PDFs con orientación mixta, persistencia, descarga y apertura automática con páginas enfrentadas. Los datos de prueba se usaron en una base temporal aislada. El MySQL de XAMPP estaba detenido; las pruebas no cambiaron la base local real. El código sigue el flujo de publicación habitual de la usuaria mediante Git.

### Comprobantes en Accounting ledger — 27 de noviembre de 2026

Las hojas nuevas creadas con la plantilla Accounting ledger incluyen la columna G, «Invoice / Comprobante». Cada celda de datos abre las opciones de tomar una foto o elegir una imagen, con vista previa, descarga, reemplazo y retirada. Las fotos se optimizan en el navegador (hasta 2400 px y 1 MB por imagen guardada). Se acepta una imagen de origen de hasta 20 MB que el navegador pueda decodificar. Las hojas anteriores conservan sus columnas y contenido.

La migración `026_spreadsheet_invoices.sql` añade una tabla privada por documento y celda. Los listados y el guardado de celdas transportan solo los nombres; las imágenes se solicitan al abrir el comprobante. Se aplicó en **u348170507_habits** desde phpMyAdmin y se verificaron las tres columnas, la relación con borrado en cascada y el checksum `8df1053e5b66b57382396145bb51fa7ee40189561459d9b6873d5f19fb3b5dd9`. La operación agregó la tabla vacía y el registro de migración, sin modificar los documentos existentes. El código de aplicación queda local para su publicación habitual mediante Git.

Validación: 397 comprobaciones HTTP y nueve comprobaciones de esquema en un MySQL temporal aislado; pruebas JavaScript del editor, selección, fechas, permisos y formulario de imágenes. Se comprobaron los permisos de lectura/edición, conflictos de versión, persistencia, reemplazo, eliminación por fila y traslado de las imágenes al reordenar filas. En Chrome local se abrió un comprobante guardado, se seleccionó un PNG ficticio, se optimizó a JPG y se guardó en G3. La cámara se abre solo por acción explícita del usuario; en móviles se solicita la cámara trasera mediante el selector del dispositivo, y en escritorio se usa la cámara del navegador. No se capturaron imágenes de la cámara real durante las pruebas.

Desde el 25 de noviembre de 2026, la usuaria publica los cambios desde su terminal mediante Git. Dejar las modificaciones en el proyecto local, sin crear paquetes ZIP, carpetas de builds ni subir archivos de aplicación a Hostinger. Revisar e indicar si cada cambio requiere migraciones de base de datos. El ajuste de posición y centrado de las flechas de desplazamiento solo modifica CSS y no requiere cambios de base de datos.

Confirmado el 26 de noviembre de 2026: cuando una modificación requiera cambios de base de datos, aplicarlos también en Hostinger y verificar el resultado. Cuando solo cambie el código, dejarlo preparado para que la usuaria lo publique mediante Git. La selección de categorías de My Day Today se conserva en el navegador por cuenta e instalación; no requiere migración.

Se retiraron a la papelera de Hostinger los siete ZIP históricos de `.builds` (planner, categories, week, note, note-fullscreen, flags-scroll y scroll-center), conservando `logs`, y `mindspace-sidebar-update.zip` de la raíz publicada. Se eliminaron también los catorce ZIP temporales locales de `/private/tmp` y `tests/.runtime`; las referencias posteriores a esos paquetes son un registro histórico.

Para los enlaces entre diagramas/cuadros, aplicar `012_diagram_node_links.sql` antes de habilitar el modelo actualizado. Se aplicó en esta instalación el 24 de noviembre de 2026, conservando dos diagramas y quince nodos. El guardado pendiente del enlace en Safari pasó de `error_database` a «Diagram saved» al reintentar después de añadir `link_json`.

Para la selección voluntaria de categorías, aplica `004_category_choices.sql` antes de desplegar esa versión. Conserva inscripciones de categorías globales que ya tengan hábitos/rutinas; las categorías privadas propias permanecen disponibles. El catálogo global se conserva en Hostinger, mientras que cada usuario elige en Ajustes cuáles añadir. En Mis hábitos se muestran las categorías con hábitos, y cada una abre su tablero semanal.

Para el editor de diagramas, aplica todas las migraciones pendientes antes de desplegar los archivos nuevos. Actualmente llegan hasta `011_diagram_connections.sql`: la 005 crea `diagrams`, la 006 añade los nodos, la 007 sus anchos individuales, la 008 imágenes/etiquetas, la 009 casillas, la 010 permite ideas vacías y la 011 añade conexiones adicionales. Si falta una tabla o columna requerida, la consulta o el guardado devuelve `error_database`, aunque MySQL esté funcionando. El migrador registra el nombre y el SHA-256 de cada archivo en `schema_migrations`.

El 24 de noviembre de 2026 se aplicaron 010 y 011 en Hostinger mediante phpMyAdmin: se retiró `chk_diagram_node_text`, se añadió `connections_json` y se registraron los checksums. Se conservaron un diagrama y doce nodos. Safari volvió a abrir el diagrama al reintentar. La versión anterior del controlador confundía el rechazo SQL de un cuadro vacío con un elemento duplicado.

Sube los archivos de aplicación, incluidos `.htaccess`, `assets`, `app`, `controller`, `model`, `view` y `translations`. Los archivos `config/local.php` y el contenido de `storage` no se versionan. No despliegues `tests/.runtime`, archivos SQL privados ni la carpeta `.git` a una ruta pública.

Comprueba que la estrategia de despliegue de Hostinger conserva archivos no versionados. Si reemplaza todo `public_html/MyRemarkableMind`, conserva la configuración y las sesiones fuera de la carpeta reemplazada y proporciona sus rutas/valores mediante variables `RUTINA_DB_*`, `RUTINA_APP_URL`, `RUTINA_SESSION_PATH` y `RUTINA_SECURE_COOKIES=1`.

## Reparación de diagramas del 23 de noviembre de 2026

En la revisión posterior desde Safari se confirmó que Hostinger no tenía `image_data`, `labels_json` ni `checkbox_state`. Se aplicaron las migraciones 008 y 009 mediante Chrome/phpMyAdmin y se registraron los checksums de los archivos locales. Se conservaron el diagrama y sus nueve nodos. Safari mostró «Diagram saved» y recuperó los nueve cuadros después de recargar; la instalación local ya tenía ambas migraciones. No se subieron archivos del proyecto.

Se comprobó mediante Chrome y phpMyAdmin que producción tenía 21 tablas y las migraciones `001`–`004`, pero no `diagrams`. Se aplicó únicamente `005_diagrams.sql` y se registró su checksum `485f348de5d73507f7b262655be8bea654df2537890c47fb72a7f33da00184cb` en `schema_migrations`.

La comprobación posterior mostró 22 tablas, checksum correcto y la clave foránea `diagrams.owner_user_id → users.id` con `ON DELETE CASCADE`. Los conteos comparados antes y después se conservaron: 1 usuario, 41 hábitos, 1 rutina y 1 registro de cumplimiento. La tabla nueva quedó vacía. No se importaron datos iniciales ni se desplegaron archivos de aplicación durante esta reparación.

El modelo documentado desde las migraciones está en [database-model](database-model/). La página pública cargó el formulario de acceso y la usuaria confirmó posteriormente que, al iniciar sesión, el panel volvió a abrir correctamente y desapareció `error_database`.

## Verificación en producción

Para esta instalación, verificar siempre la base publicada desde Hostinger/phpMyAdmin en Chrome al revisar cambios o incidencias; las pruebas locales no sustituyen esa comprobación. Utilizar consultas de solo lectura para revisar migraciones, columnas y datos, y comprobar también la carga real del sitio.

### Auditoría de todos los chats del proyecto — 27 de noviembre de 2026

Se revisaron los mensajes y resultados de **21 chats**: los 20 asociados a MyRemarkableMind y el chat original de creación en Habits. Se contrastaron las solicitudes vigentes con el código actual, sin reactivar diseños sustituidos posteriormente (horario semanal, filtro All, columna To Do o pantalla completa automática).

**Despliegue confirmado:** hPanel → GIT mostró **Completed**, raíz `public_html/MyRemarkableMind`, rama `main`, repositorio `AdminPromoflow/MyRemarkableMind` y commit `5dffdd0d93fcf1a034a75e0d5bbcd661f06121de`, idéntico al HEAD local al terminar la revisión. El remoto local todavía usa la dirección `AdminPromoflow/Habits`; esa diferencia de nombre no produjo una diferencia de commit. El último commit solo añadió/actualizó bytecode de pruebas; los archivos de aplicación corresponden a la versión que se probó. No se publicó código desde esta auditoría.

**Archivos públicos:** se descargaron y compararon por SHA-256 los 69 archivos versionados de JavaScript, CSS, imágenes, fuentes y bibliotecas públicas. Coincidieron exactamente 68, incluido todo el JavaScript, CSS y las fuentes. La única diferencia fue `assets/planner/notepaper.png`: ambas copias miden 902 × 1272, pero tienen distinta compresión/metadatos y 293 canales de color difieren como máximo en 1 nivel de 255. La hoja publicada conserva el diseño; no se sustituyó la imagen.

**Base de datos:** phpMyAdmin confirmó las **25 migraciones (001–025)**, con todos los checksums exactos. Se comparó además la estructura real contra una instalación aislada creada con esas migraciones: **33 tablas, 254 columnas y 64 relaciones** coincidentes. La firma de columnas incluye tabla, nombre, tipo de dato, nulabilidad y longitud máxima de texto; la firma de relaciones incluye las columnas de origen y destino. No quedaron migraciones pendientes ni fue necesario modificar datos de producción.

| Cambios revisados | Evidencia |
| --- | --- |
| Home, espacios, carpetas, pestañas persistentes, títulos editables y menús de tres puntos/clic derecho | Código publicado idéntico y pruebas de navegación/MindSpace. |
| Diagramas: nodos, imágenes, etiquetas, casillas, conexiones, estilos, enlaces, zoom, guías, reordenación y deshacer | Código publicado idéntico y pruebas del editor, geometría, permisos y persistencia. |
| Hojas de cálculo: plantillas, fechas, selección múltiple, estilos, copiar/pegar y limpieza de celdas | Código publicado idéntico, pruebas de hoja y documento existente cargado en producción. |
| Kanban–Scrum: Pending/In Progress/Done, columnas propias, varios sprints, edición/eliminación y calendario de tarjetas | Tablero real con dos sprints, calendarios y formulario Edit sprint verificados sin guardar cambios. Sincronización de cumplimientos probada en la base aislada. |
| My Day Today: hoja diaria, categorías, colores, filtros persistentes, orden por día y Pendings | Código publicado idéntico, filtros actuales visibles y pruebas del planificador. |
| Inicio/fin de tareas y hábitos, fechas, horas AM/PM y metas asociadas | Formulario publicado revisado; selector de hora y cierre automático del calendario al elegir el día comprobados. |
| My Goals y contribuciones en My Progress | Metas existentes, formulario de nueva meta y sección de avance presentes en producción; asociaciones, permisos y guardado probados en la base aislada. |
| Gráficas por día, semana, mes y año | Cuatro pestañas y gráfica por categoría visibles en producción; cálculos y curvas comprobados por pruebas. |
| Notas con hojas, fechas, tipografías y PDF | Nota existente con Edwardian y paginación cargada; descarga real de `New note (1).pdf`, 401.742 bytes y cabecera PDF válida. |
| Compartir, participantes, invitaciones y permisos independientes | All / Shared with me / Shared by me / Invitations presentes; permisos y aislamiento comprobados en las pruebas. No se enviaron invitaciones. |

Pasaron **465 pruebas JavaScript**, **385 comprobaciones HTTP** y **9 verificaciones de esquema/código**. Las pruebas de escritura, eliminación y permisos utilizaron una base MySQL aislada; en producción se comprobaron estructura, despliegue, carga y controles sin crear actividades de prueba ni cambiar contenido. Se cerró la pestaña de auditoría, conservando la pestaña original de la usuaria.

Chats incluidos: «Agregar menú contextual al clic derecho», «Convertir MindSpace en pestañas», «Filtrar tareas por categoría», «Convert My Day to weekly schedule», «Añadir gráficas por periodo», «Iguala el formato de My Day Today», «Añadir agenda de hábitos y tareas», «Mostrar iconos al pulsar Enter», «Add New submenu to menu», «Add sibling reorder guides», «Simplifica Home y el slider», «Elimina la sección de Excel», «Mejorar menú de espacios y folders», «Ajusta conectores en diagramas listing», «Añadir descarga de PDF por elemento», «Corrige el error», «Permite crear varios diagramas», «Actualiza el panel de hábitos», «Activa controles del cuadrito», «Agregar checklist de progreso» y «Crear plataforma Mi Rutina 3.0».

### Inicio y fin de actividades — 26 de noviembre de 2026

El formulario compartido por tareas y hábitos muestra **Inicio** (fecha y hora) y **Fin** (fecha y hora). La fecha y la hora finales son opcionales e independientes; la hora inicial sigue siendo opcional. Las tareas de una sola fecha conservan ahora su fecha de fin al guardar, sin convertirse en actividades repetitivas. Los hábitos mantienen su límite de repetición y los pendientes se guardan sin fechas ni horas.

Se aplicó `024_activity_end_time.sql` en local y en Hostinger mediante phpMyAdmin, con SHA-256 `958d345732921e6b69572ebfa31f94ea382c6700b73c913f6a0ab30ea803c5d0`. Añade `end_time TIME NULL` a `habits` y `calendar_tasks`. Se verificaron ambas columnas y el registro de migración. Los conteos permanecieron iguales: 40 hábitos y 0 tareas en local; 48 hábitos y 3 tareas en producción. No se ejecutaron semillas ni se subieron archivos de aplicación; el código queda para publicar mediante Git.

Pasaron 366 comprobaciones HTTP, 9 de esquema/código y 31 pruebas JavaScript. La revisión en navegador de la base aislada confirmó los cuatro campos al reabrir una tarea después de recargar, un hábito con hora final sin fecha final y las etiquetas en inglés y español.

En la revisión posterior del aviso de que la hora no cambiaba, Hostinger todavía mostraba el formulario anterior: **Date / Time (optional)**, sin los campos de fin. La publicación del código mediante Git sigue pendiente. Se comprobó en la base aislada la edición de horas sin cambiar fechas: una tarea pasó de `00:15 / 01:45` a `14:20 / 15:55`; un hábito guardó `10:10 / 11:40` manteniendo la fecha final vacía. Ambos recuperaron las nuevas horas tras recargar. En producción solo se inspeccionó y cerró el formulario, sin guardar actividades.

La hoja de **Mi día a día** muestra ahora el intervalo horario en pequeño a la derecha de cada actividad. Al pasar el mouse, enfocar con el teclado o tocarlo, aparece un detalle de dos líneas con las fechas y horas de inicio y fin. Los datos opcionales sin definir se indican explícitamente; un pequeño reloj permite consultar las fechas de actividades sin horas. Escape cierra el detalle. Se comprobaron tareas, hábitos, hover sin foco y navegación por teclado; pasaron las 31 pruebas JavaScript del calendario y la navegación. Este ajuste solo modifica código y traducciones, no requiere otra migración y queda para publicar mediante Git.

### Selectores de fecha y hora — 27 de noviembre de 2026

Los cuatro campos de Inicio/Fin del formulario compartido por tareas y hábitos abren selectores propios. El calendario se cierra al elegir un día, incluso al volver a elegir el día guardado. Permite cambiar mes/año, respeta la fecha mínima de fin y admite flechas y Enter. La ventanita de hora ofrece hora, minutos y AM/PM; **Usar hora** confirma y cierra. Los campos opcionales pueden borrarse individualmente, y Escape cierra el selector sin cerrar la actividad. No requiere migración; el código queda para publicar mediante Git.

Se probaron en la base aislada los dos calendarios, febrero de 2028, fechas finales anteriores deshabilitadas, selección por teclado, los selectores de hábitos y tareas, y guardado/recarga de `12 PM` como `12:00` y `12 AM` como `00:00`. Pasaron las 32 pruebas JavaScript de calendario/navegación; después del ajuste del cambio de año se repitieron las nueve del calendario y la comprobación en navegador.

### Pendientes, calendario de tarjetas y orden diario — 26 de noviembre de 2026

El aviso «The database is unavailable» al guardar una actividad pendiente correspondía a un esquema desactualizado: producción solo tenía las migraciones 001–020. Se descargó primero una copia SQL completa desde phpMyAdmin (`u348170507_habits.sql`, 72.837 bytes, en Descargas; contiene datos privados y no se incorpora al repositorio). Después se aplicaron las tres migraciones pendientes y se registraron sus checksums:

| Migración | Cambio | SHA-256 |
| --- | --- | --- |
| `021_planner_pending.sql` | Recurrencia `pending` y fecha inicial anulable en hábitos y tareas. | `60a7b92dc13815cbbb7df2d0fc0caf4c6bf26a82daebc489a1a263e337ac3170` |
| `022_card_calendar.sql` | Vínculo de hábitos y tareas con el tablero y la tarjeta de origen. | `22848c3066726cd77bde65b68d1cec18b5ca4cd5b81fb9f2e21e36cc778e589f` |
| `023_planner_day_order.sql` | Tabla `calendar_day_orders` para conservar el orden por usuario y día. | `e2fc8acdf96ae87eafe0bd1c3f81ebd3f86cbb2d9d76673fc2b73170985217ef` |

Las consultas posteriores confirmaron las columnas, la tabla nueva y la coincidencia exacta de los tres hashes. Los conteos inmediatamente antes y después de las migraciones fueron iguales: 46 hábitos, 0 tareas, 17 diagramas, 56 nodos y 25 elementos. La cuenta siguió utilizándose durante la revisión; otra consulta confirmó dos tareas pendientes con fecha nula y vínculos válidos a tarjetas, y un orden diario con JSON válido. La recarga final de la agenda recuperó tres tareas pendientes.

En Chrome se abrió el calendario de una tarjeta Scrum existente y se guardó su actividad pendiente sin cambiar sus valores. Se confirmó «Saved to My day to day», la reapertura de la misma actividad y su presencia en **Pendings**, bajo la categoría de la carpeta. También se comprobó la hoja diaria y que el clic derecho sobre el tablero ofrece **New / Rename / Share / Delete** tanto en la barra lateral como en el listado principal, igual que los tres puntos; el diagrama del listado abrió esas mismas opciones.

Durante la primera comprobación, el guardado cerró el formulario pero la actualización posterior recibió un HTTP 404 en `controller/dashboard/index.php?action=data`. La navegación directa a ese endpoint respondió `ok: true`; después de recargar la aplicación, el guardado y la actualización terminaron correctamente. No se determinó la causa de ese 404 transitorio. No se crearon actividades de prueba ni se desplegaron archivos de aplicación desde esta revisión; la publicación del código continúa mediante Git desde la terminal de la usuaria.

### Hoja diaria de tareas — 25 de noviembre de 2026

Las flechas globales se centraron horizontalmente en `main` (o en el documento ampliado) mediante `.builds/mrm-scroll-center-20261125.zip`, con dos archivos y SHA-256 `329ec41f171f55e70f88aaed14c3795303fddc999ce204b4ec8930dbeadf0322`. Se comprobó localmente que ambas coinciden con el centro del contenido en vista normal y pantalla completa. Chrome confirmó la posición centrada tras publicar y recargar en Hostinger. Evidencia: `tests/.runtime/scroll-centered-hostinger.png`.

Se publicaron las banderitas de categoría y las flechas globales de desplazamiento mediante `.builds/mrm-flags-scroll-20261125.zip` (ocho archivos; SHA-256 `c3a3901d1ebca6014e552d89e30f1b089001c1f5e813d167f54c375f86c6145e`). Cada banderita aparece entre checkbox y tarea, usa el color de la categoría y muestra su nombre hacia la derecha al pasar el mouse, enfocar o tocar. Las flechas globales van al inicio/final de `main`, o del documento ampliado, y se ocultan en cada extremo o cuando no hay contenido que desplazar; el pie de página por sí solo no las activa.

Las doce pruebas de calendario/navegación y las verificaciones de sintaxis pasaron. La revisión local confirmó límites de desplazamiento en la hoja, Ajustes, Inicio sin desbordamiento y pantalla completa; a 390 px, el tooltip permaneció dentro de pantalla y separado del checkbox. En Chrome/Hostinger se confirmó el tooltip **Ejercicios**, las banderitas de distintos colores, la flecha superior como único control al llegar abajo y la inferior como único control al volver arriba. No se modificaron actividades reales. Evidencia: `tests/.runtime/planner-flags-scroll-hostinger.png`.

Se añadió después el control de pantalla completa compartido con los diagramas mediante `.builds/mrm-note-fullscreen-20261125.zip` (dos archivos: plantilla y CSS; SHA-256 `38b7d83f18499d9f7ac4e02dbfbad566af9e6a279375290d8ce605664b1a6b92`). La hoja ampliada alcanza 820 px en escritorio, conserva los controles de tareas y ofrece una **X** para salir. La revisión local en escritorio y móvil confirmó entrada, salida, navegación entre días y recarga en vista normal. Chrome confirmó también en Hostinger el botón inicial desactivado, la X al ampliar, la salida y el regreso a vista normal al recargar desde pantalla completa. Evidencia: `tests/.runtime/planner-note-fullscreen-hostinger.png`.

Se sustituyó la agenda semanal por la hoja ilustrada solicitada, con título **Tareas**, fecha, checkbox con color de categoría, nombre y hora tenue. El paquete `.builds/mrm-note-20261125.zip` contiene ocho archivos de aplicación e imagen, con SHA-256 `8b96a9f467e5f0d4555c7390cf10fae22b1e5cddf72d82d760a4dd3dc19e2324`, y se extrajo en `public_html/MyRemarkableMind`. No requiere migraciones ni incluye configuración, sesiones o datos.

Después de recargar, Chrome mostró las diez actividades existentes del 25 de noviembre. Se verificó en producción que la flecha superior abre el calendario mensual, elegir el 23 vuelve a su hoja, la flecha derecha avanza al 24 y **Today** vuelve al 25. Evidencia: `tests/.runtime/planner-note-hostinger.png`. No se modificaron actividades reales durante estas comprobaciones.

Pasaron las doce pruebas de calendario y navegación, las comprobaciones de sintaxis y `git diff --check`. La revisión visual local cubrió escritorio y móvil de 390 px, texto largo en varios renglones, tachado persistente al completar y tres hojas de una misma fecha antes de avanzar al siguiente día. Retroceder abre la última hoja del día anterior. Las dieciocho tareas temporales se retiraron de la base aislada de pruebas al finalizar.

### Horario semanal y colores por categoría — 25 de noviembre de 2026

Se confirmó que Hostinger todavía entregaba las vistas Day/Week/Month/Year después de recargar. Se publicó `.builds/mrm-week-20261125.zip` en `public_html/MyRemarkableMind`, actualizando únicamente los siete archivos de calendario, estado/navegación y traducciones. No requiere migraciones ni incluye configuración, sesiones o datos.

Chrome confirmó la vista única **Week**, las columnas Monday–Sunday, las 07:00 como primera hora visible y las actividades existentes. La flecha siguiente avanzó de 23–29 de noviembre a 30 de noviembre–6 de diciembre; **Today** volvió a la semana actual. Los bloques toman el color almacenado de su categoría, con una tonalidad suave de fondo y el color exacto en el borde, también en las listas de tareas por categoría. Los hábitos compartidos utilizan el color que acompaña al hábito si su categoría no aparece en el catálogo personal.

La consulta de solo lectura de `habit_categories` en phpMyAdmin confirmó Ejercicios `#CBE8DD`, My day to day `#B8A4D4` y Nutrition `#F8D8C5`, coherentes con las tarjetas de Categorías y el horario publicado. No se crearon ni modificaron actividades de prueba en producción. Pasaron las 10 pruebas de calendario y navegación. Evidencia: `tests/.runtime/planner-week-hostinger.png`.

### Categorías y navegación del planificador — 25 de noviembre de 2026

Se aplicó `020_planner_categories.sql` tanto en local como en Hostinger mediante phpMyAdmin, registrando el SHA-256 `8e6994d38bd11b612a2b9dd9ea609f9d4fd6cc2346096f7657835406fb0f5edc`. Añade la categoría opcional de las tareas y el vínculo de las categorías con carpetas o espacios principales. Los conteos de producción antes y después se conservaron: 42 hábitos, 0 tareas, 14 diagramas y 7 categorías.

Se publicaron los 13 archivos de aplicación y migración del paquete `mrm-categories-20261125.zip`, conservando la configuración y las sesiones. Chrome confirmó el acceso único **My day to day** en la barra lateral, las pestañas **My day to day / Categories**, **Day** como vista inicial y el selector **Category** con carpetas, categorías existentes y **New category**. La pestaña Categories mostró los conteos de hábitos y tareas y la acción **View activities**. No se crearon actividades de prueba en producción.

La validación aislada pasó 297 comprobaciones HTTP, 9 comprobaciones de esquema/código y 4 pruebas JavaScript. Incluye reutilización de categorías de carpetas, cambios de categoría, permisos, compatibilidad con clientes anteriores y reversión completa cuando falla el guardado. La revisión visual local confirmó la creación de una categoría desde el formulario y su recuperación al editar una tarea.

### Planificador — 24 de noviembre de 2026

El error «The database is unavailable» del formulario correspondía a la ausencia de la migración 018 en producción. Se aplicaron mediante phpMyAdmin `018_daily_planner.sql` (SHA-256 `a7b90378878401bdce41d8338f0e1f5ae512a9fb43122e9a47722c7e0bb6ff47`) y `019_planner_recurrence.sql` (SHA-256 `ae33f9f20f6e2065ab2841624c23a4516b9a009e81e23ea0aaaf6bae26233b25`), y se registraron en `schema_migrations`.

La verificación confirmó los campos de recurrencia y vínculo al diagrama en `habits` y `calendar_tasks`. Se conservaron los 42 hábitos y 14 diagramas existentes. Se publicaron los archivos del formulario, modelos, controlador y traducciones mediante el administrador de archivos de Hostinger, conservando la configuración del servidor y las sesiones. El paquete de despliegue quedó en `.builds`, fuera de `public_html`.

La página publicada cargó **My day to day**, el selector **Habit / Task**, las opciones de repetición y **Delete habit** al abrir un hábito existente. No se eliminaron hábitos reales ni se crearon actividades de prueba en producción. En una base aislada pasaron 285 comprobaciones HTTP y las tres pruebas JavaScript del calendario; la revisión visual comprobó el guardado mensual y que el icono del diagrama reabre la misma actividad con su nombre inicial.

El 24 de noviembre de 2026 se revisó un aviso `error_server` que desapareció al reintentar; la usuaria confirmó su recuperación. En Chrome, la petición publicada `controller/dashboard/index.php?action=bootstrap` respondió **200** y el diagrama abrió correctamente. La causa del aviso puntual no quedó identificada. En Hostinger se verificaron la migración 017 y su checksum, los tres campos de colores mediante `SHOW COLUMNS`, un diagrama con diez nodos, cero nodos huérfanos y cero documentos con JSON inválido. No se modificaron datos durante esta comprobación.

### Colores del diagrama — 24 de noviembre de 2026

Se verificó la instalación publicada en Chrome. La base tenía las migraciones 001–016, pero faltaban los campos de colores. Se aplicó `017_diagram_colors.sql` mediante phpMyAdmin y se registró el SHA-256 `a980129b25bcad7cb3ba598808673ebf3cf883daf1aa5268412c1d7fa6e9e7c5`. La comprobación posterior confirmó `color_theme VARCHAR(32)`, `diagram_color CHAR(7)` y `canvas_color CHAR(7)`, todos anulables, y el checksum correcto. Se conservaron un diagrama y diez nodos; no había documentos MindSpace con JSON inválido.

El sitio HTTPS cargó el acceso, el espacio y el diagrama después del inicio de sesión. El selector publicado mostró las siete combinaciones y los controles de color del diagrama y del fondo. La aplicación confirmó «Diagram saved» y recuperó los colores al recargar. Una consulta posterior confirmó el tema y un fondo personalizado guardados en MySQL. Durante la comprobación, la usuaria también probó combinaciones; esos cambios explicaron las diferencias entre recargas. No se desplegaron archivos de aplicación durante esta revisión.

La migración 007 se aplicó mediante Chrome/phpMyAdmin el 23 de noviembre de 2026 tras comprobar que faltaba `node_width`. Se registró su checksum, se conservaron un diagrama y ocho nodos, y la usuaria confirmó que el guardado funciona al reintentar. Si una pestaña conserva cambios pendientes tras un error, usar «Try again» antes de recargar para recuperarlos.

1. Abre `/MyRemarkableMind/` y comprueba que aparece el formulario de acceso.
2. Verifica que `/MyRemarkableMind/config/local.php`, `/MyRemarkableMind/storage/initial-access.txt` y `/MyRemarkableMind/.git/config` devuelven 403/404.
3. Inicia sesión, cambia el idioma, recarga y confirma que se conserva.
4. Comprueba la categoría Ejercicios y la rutina de noviembre/diciembre.
5. Comprueba que Aleina puede alternar entre el panel personal y administración.
6. Verifica que las cookies de sesión sean `Secure`, `HttpOnly` y `SameSite=Lax`.
7. Excluye `/MyRemarkableMind/`, `/MyRemarkableMind/api.php` y `/MyRemarkableMind/controller/` del almacenamiento en caché de páginas/CDN. Las respuestas privadas envían `Cache-Control: no-store, private`.
8. Conserva copias de seguridad de MySQL. Para futuras actualizaciones, respalda primero y ejecuta `php bin/migrate.php`; no vuelvas a importar una copia inicial encima de datos existentes.

### Metas personales — 27 de noviembre de 2026

Aplicada `025_personal_goals.sql` en la base local `mi_rutina` y en Hostinger `u348170507_habits`, con SHA-256 `b7d2db2c51b0706ecf0cbeb5ed4192f8a562a2ca22c7f9bf789a53db1b02f1c1`. Crea `goals`, `goal_tasks`, `goal_habits` y `goal_cards`; todas las asociaciones se eliminan en cascada al borrar la meta, sin borrar las actividades. Se ejecutó únicamente esta migración y su registro, sin semillas ni reimportación de datos. Los conteos de Hostinger permanecieron en 48 hábitos y 4 tareas; los locales, en 40 hábitos y 0 tareas.

El código añade My Goals / Mis metas, selección múltiple de metas en tareas, hábitos y tarjetas propias de Kanban, y una sección en My Progress con el total de metas, las tareas cumplidas y sus fechas. El avance distingue las actividades con al menos un cumplimiento de la cantidad de aportes recurrentes. Las tarjetas vinculadas a actividades programadas se cuentan por el historial de la actividad, sin duplicarlas. El usuario puede marcar una meta como lograda. Las metas y sus asociaciones son privadas y no se incluyen en el contenido compartido del tablero.

Los archivos de aplicación quedan en el proyecto para el despliegue habitual por Git de la usuaria. Debe incluirse `.htaccess`, que permite el nuevo endpoint `controller/goals/index.php`, además de las nuevas carpetas `controller/goals`, `model/goals` y `view/goals`. No se subió código mediante el administrador de archivos. La verificación visual se realizó en una base aislada con datos de prueba.

Validación final: 385 comprobaciones HTTP, 9 de esquema/código y 45 pruebas JavaScript. En navegador se verificó crear, editar y eliminar metas, crear una meta sin cerrar el formulario de una tarea, asignar dos metas a una actividad, registrar su cumplimiento, guardar una tarjeta Kanban en Done y conservar los aportes al recargar My Progress.

### Reordenar filas de hojas de cálculo — 27 de noviembre de 2026

Los números de fila permiten seleccionar una fila completa y arrastrarla a otra posición. Se muestra el cursor de mano y una línea de inserción; también se admite Alt + Arriba/Abajo. El endpoint `moveSpreadsheetRow` guarda el movimiento con control de versión y permiso de edición. Mueve las celdas, formatos y comprobantes adjuntos, ajusta las referencias de las fórmulas y reconstruye los cálculos de las plantillas. La fila de encabezados de una plantilla permanece fija; en hojas en blanco también se puede mover la primera fila.

Este cambio reutiliza las tablas existentes y no requiere una migración en Hostinger. Los archivos quedan preparados para el despliegue habitual por Git. Validación aislada: 397 comprobaciones HTTP, 9 de esquema, 13 de transformación de filas y 90 pruebas JavaScript. El navegador confirmó el arrastre de la fila 3 a la posición 2, el cursor `grab`, la selección completa y la conservación del nuevo orden al recargar.

## Referencias oficiales consultadas

- [Crear una base MySQL](https://www.hostinger.com/support/1583542-how-to-create-a-new-mysql-database-in-hostinger/)
- [Importar y configurar una base](https://www.hostinger.com/support/1864324-how-to-upload-and-set-up-your-database-at-hostinger/)
- [Seleccionar la versión de PHP](https://www.hostinger.com/support/1575755-how-to-change-the-php-version-of-your-hostinger-hosting-plan/)
- [Envío PHP en Hostinger](https://www.hostinger.com/tutorials/how-to-send-emails-using-php-mail-function/)
- [Límites del alojamiento](https://www.hostinger.com/support/6976044-parameters-and-limits-of-hosting-plans-in-hostinger/)
