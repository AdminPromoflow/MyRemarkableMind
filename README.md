# MyRemarkable Mind

Plataforma bilingüe de ideas, diagramas, hábitos, rutinas y colaboración. PHP 8.2+, MySQL 8.0.16+ / MariaDB 10.4+, HTML, CSS y JavaScript; sin Node.js, Composer ni Docker en producción.

## Estructura por módulos

El proyecto sigue la separación de vistas, controladores, seguridad y modelos de Dot63. Cada pantalla tiene su plantilla PHP/HTML, su JavaScript y sus estilos en `view/`. El HTML está en plantillas `<template>`: los cambios de pantalla y la edición del diagrama se dibujan en la página actual. Seleccionar otro diagrama recarga el documento completo para abrir el elegido.

```text
index.php                         Entrada de la aplicación
view/
  layout/                         Documento HTML, navegación y marco de la aplicación
  home/                           Accesos a secciones en Inicio y editor de diagramas
  mindspace/                      Pestañas, carpetas y editores de documentos
  habits/                         Hábitos y sus formularios
  categories/                     Categorías y suscripciones
  category_week/                  Tablero semanal por categoría
  routines/                       Rutinas
  calendar/                       Calendario
  progress/                       Progreso
  sharing/                        Colaboración
  profile/                        Preferencias de la cuenta
  auth/                           Acceso y recuperación de contraseña
  admin/                          Administración
  global/                         AJAX, eventos delegados y componentes compartidos
controller/
  diagrams/index.php              Endpoint AJAX público del módulo
  diagrams/diagrams.php           Controlador de acciones del diagrama
  habits/, categories/, ...      Controladores de los demás módulos
  security/                      Sesiones, CSRF, permisos, validación y errores
  config/                        Conexión PDO y manifiesto de vistas/recursos
  emails/                        Correo de recuperación
  routes.php                     Lista explícita de acciones y módulos
model/
  diagrams/diagrams.php           Consultas de diagramas privados
  habits/, categories/, ...      Operaciones de cada módulo
  base.php                       Contexto de usuario y funciones compartidas
database/migrations/             Cambios de esquema incrementales
translations/                    Textos de interfaz en inglés y español
config/local.php                 Configuración privada de cada instalación
```

Ejemplo del recorrido completo de una acción:

```text
view/home/home.php               HTML del botón y del nodo
  → view/home/home.js            Evento → método → makeRequest()
  → view/global/request.js       Petición AJAX y respuesta JSON
  → controller/diagrams/index.php
  → controller/security/request.php  Sesión, CSRF, acción y método HTTP
  → controller/diagrams/diagrams.php
  → model/diagrams/diagrams.php   Propiedad del registro y consultas preparadas
  → MySQL
  → respuesta JSON → JavaScript → actualización del mismo nodo
```

Los constructores JavaScript registran las acciones una sola vez. Los eventos compartidos delegan al controlador de cada pantalla. Las plantillas reciben campos con nombre, como `{{heading}}` o `{{name}}`; los datos personales se escapan antes de insertarse. Las solicitudes comparten el transporte AJAX para evitar copias divergentes de la lógica de sesiones y errores.

`api.php` y `app/bootstrap.php` se conservan como entradas de compatibilidad; la implementación está en las carpetas nuevas. Solo los `index.php` de controladores enumerados son endpoints públicos. Los modelos, la configuración y los archivos internos de seguridad están bloqueados por el router local y `.htaccess`.

## MindSpace

Inicio reúne seis secciones compactas: **My Day Today**, **My Goals** y **My Progress**, destacadas en la primera fila, seguidas de **Main spaces**, **My Life** y **Sharing & collaboration**. Cada una tiene un acceso directo a su pantalla; los textos se adaptan al idioma y las tarjetas al tema claro u oscuro y al ancho de pantalla. Main spaces conserva una lista desplazable de espacios principales: pulsar un nombre abre su carpeta raíz y **Ver todos los espacios** abre el explorador completo. **All main spaces** (Todos los espacios principales) es un ítem independiente del menú lateral, al mismo nivel que Inicio, y abre el explorador completo en el área central. Su flecha despliega o contrae el árbol de espacios, carpetas, subcarpetas y documentos en la barra lateral, sin cerrar el editor; el estado se recuerda por cuenta. Pulsar el nombre también despliega ese árbol. Dentro de cada espacio, los documentos se reúnen en un contenedor con pestañas y un botón **+**. Permite crear diagramas, hojas de cálculo, tableros **Kanban - Scrum**, espacios de hábitos y notas. Los diagramas existentes se incorporan mediante referencias a sus identificadores originales; sus nodos y enlaces se conservan.

En el área de trabajo, un doble clic sobre el título de MindSpace o el nombre de la carpeta/documento activa la edición en el mismo lugar y selecciona todo el texto. **Enter** o un clic fuera guarda; **Escape** cancela. Un clic simple mantiene el título como texto. Los cambios actualizan las pestañas y la barra lateral y respetan los permisos de edición.

La barra morada muestra solo los documentos que se han abierto, en el orden de apertura. Un clic en una pestaña vuelve al documento y abrirlo de nuevo no la duplica. Las pestañas se recuerdan en este navegador por cuenta y MindSpace, también al recargar. La **X** aparece a la derecha al pasar el mouse o enfocar la pestaña con el teclado; en pantallas táctiles está siempre visible. Cerrar una pestaña no elimina el documento. Si está activa, primero guarda los cambios y abre la siguiente pestaña (o la anterior si era la última de la fila); al cerrar la única pestaña vuelve a los archivos del espacio. Si falla el guardado, conserva la pestaña y sus ediciones.

En las celdas de **Fecha / Date**, un clic o **Enter** abre un calendario. Las celdas vacías empiezan con la fecha actual de Bogotá (calculada al abrir); las fechas existentes se muestran seleccionadas. **OK** confirma y pulsar un día guarda directamente. Se puede cambiar de mes o año, volver a **Hoy** o cancelar sin cambiar la celda. También se aplica a Inicio/Vencimiento de la plantilla de proyectos. Se conserva el guardado automático, las fórmulas, el formato y los colores mensuales del libro de contabilidad.

En **All main spaces**, el botón **Nuevo MindSpace** permite crear un espacio principal. El explorador conserva las ramas desplegadas por cuenta. Volver a Inicio guarda las ediciones pendientes y limpia la selección de la URL, de modo que recargar mantiene la lista; los enlaces directos a espacios, carpetas y documentos siguen abriendo su contenido. Los botones **+ Añadir** dentro de cada espacio o carpeta conservan todas las opciones de carpetas y documentos. Cada MindSpace conserva sus propias carpetas y pestañas. El explorador permite crear carpetas y subcarpetas, abrirlas y volver mediante la ruta superior. El botón **+** crea dentro de la carpeta abierta. Arrastra un archivo, una pestaña o una carpeta sobre una carpeta del explorador para moverlo; **Mover a…** ofrece el mismo control con teclado y en móvil. Se impide mover una carpeta dentro de sí misma o de sus descendientes. Las pestañas muestran únicamente los documentos del MindSpace seleccionado. El árbol del explorador muestra carpetas y documentos de cada espacio, conserva las ramas desplegadas y ofrece **+ Añadir** al final de cada carpeta. Los **tres puntos** aparecen al pasar el mouse o enfocar una fila (siempre visibles en pantallas táctiles) y abren **New, Rename, Share y Delete**. **New** despliega a la derecha las opciones **Add Folder, Add Diagram, Add Spreadsheet, Add Kanban - Scrum, Add Habits y Add Notes** al pasar el mouse; también se abre con clic o flecha derecha. La flecha izquierda o Escape vuelve al menú principal. En un espacio o carpeta se crea dentro de ese contenedor; desde un documento, en su misma carpeta. Solo el submenú New de un espacio y el botón Añadir general ofrecen crear un MindSpace nuevo, siempre al mismo nivel que los demás. En pantallas estrechas, el submenú se despliega dentro del menú para mantenerse visible. La eliminación pide confirmación y borra el contenido completo de la carpeta o espacio, incluidos sus diagramas; los hábitos registrados en Mis hábitos se conservan. Un espacio eliminado no reaparece al recargar, incluso si era el último.

El **clic derecho** abre el mismo menú de los tres puntos sobre MindSpaces, carpetas y documentos, tanto en la barra lateral como en el explorador de **All main spaces**, los listados de Inicio y el contenido de cada carpeta. También está disponible en las pestañas, los títulos y la ruta de carpetas; sobre el fondo de una carpeta muestra las opciones de esa carpeta. El menú aparece junto al cursor, se ajusta a los bordes de la pantalla y conserva los permisos del elemento seleccionado.

Los diagramas, hojas de cálculo, notas, tableros y documentos de hábitos se abren en vista normal tanto en computador como en celular. El botón de ampliar activa la pantalla completa solo cuando se pulsa; la **X** superior derecha restaura la vista normal, conservando el editor y las ediciones pendientes. Recargar, abrir otro documento o volver a Inicio restablece la vista normal. Las carpetas mantienen la navegación normal. En el tema claro, solo `aside.sidebar` y `.topbar` usan la paleta morada oscura; el contenido conserva sus colores originales. No requiere una migración adicional.

Notas, celdas y tableros se guardan automáticamente y antes de navegar. **Kanban - Scrum** es una sola opción, con **Pending, In Progress y Done** por defecto. Las tarjetas antiguas de **To Do** se muestran en **Pending** y sus enlaces siguen funcionando. **Añadir columna**, arriba a la derecha de cada sprint junto a **Editar sprint**, permite agregar contenedores como **Review** (hasta 50 columnas por sprint). **New**, abajo a la derecha, añade otro sprint debajo con sus propias columnas, nombre, objetivo y fechas (hasta 50 sprints por tablero). Pulsar la flecha o el nombre de un sprint lo contrae o expande; la preferencia se recuerda en este navegador por cuenta y tablero. Las tarjetas pueden moverse entre columnas y sprints mediante arrastre o el selector de estado. Los enlaces a una tarjeta o columna expanden el sprint de destino y el PDF incluye todos los sprints. Los tableros existentes conservan tarjetas, puntos, fechas y enlaces; no requiere SQL adicional. Los espacios de hábitos reutilizan el seguimiento existente. Las hojas admiten hasta 200 filas y 52 columnas, operaciones aritméticas, referencias, SUM/SUMA, AVERAGE/PROMEDIO, MIN, MAX y COUNT/CONTAR, pegado tabulado desde Excel y exportación CSV. No son un importador de libros `.xlsx`.

Al pulsar **Crear** en una nueva hoja de cálculo aparece el selector de **Libro de contabilidad, Presupuesto mensual, Inventario, Seguimiento de proyectos** y **Hoja en blanco**. La hoja se crea al confirmar la plantilla. El libro incluye Fecha, Descripción, Categoría, Entrada, Salida y Saldo acumulado, con totales de entradas, salidas y saldo a la derecha. Los colores siguen el mes de cada fecha y se adaptan al tema claro u oscuro. Fechas admitidas: `AAAA-MM-DD` y `DD/MM/AAAA`; los importes usan punto decimal sin separador de miles y se redondean a centavos por movimiento. Los datos inválidos se señalan y los importes inválidos bloquean el total, sin tratarse como cero. Los encabezados y columnas calculadas están protegidos, incluso al pegar; las filas nuevas reciben sus fórmulas automáticamente. Las plantillas funcionan también en espacios compartidos con permiso Edit y no requieren SQL adicional.

Selecciona una o varias celdas y usa **Ajustes**, al pie de la hoja, para elegir un estilo predefinido o personalizar fondo, color y tamaño del texto, negrita, cursiva, alineación y bordes. Arrastrar o **Shift + clic** selecciona un rango; **Ctrl/Cmd + clic** añade o quita celdas separadas. **Shift + flechas** amplía el rango y **Ctrl/Cmd + A**, desde una celda, selecciona toda la hoja. El resaltado y el contador indican qué celdas recibirán el formato. Un ajuste individual conserva los demás estilos de cada celda; elegir un estilo predefinido sustituye el formato completo de la selección. El panel ofrece vista previa y **Restablecer estilo**; **Cancelar** descarta los cambios del panel. Los estilos se guardan por celda junto al documento, incluso en celdas vacías o calculadas, sin cambiar sus valores ni fórmulas. Se requiere permiso de edición y no hace falta una migración de base de datos.

En la hoja, **Delete/Supr** o **Backspace** vacía el contenido de las celdas seleccionadas y conserva sus estilos. **Ctrl/Cmd + C** copia la selección y **Ctrl/Cmd + V** la pega desde la esquina superior izquierda del destino, manteniendo filas, columnas y celdas vacías. Un valor único rellena toda la selección. El portapapeles admite texto tabulado de Excel y campos con comillas o saltos de línea; las fórmulas se copian con sus referencias originales. Los encabezados y las columnas calculadas permanecen protegidos, y el borrado y pegado se guardan automáticamente. **Doble clic** o **F2** activa la edición del texto de una celda, donde los atajos mantienen su comportamiento normal. Para pegar una tabla, el destino debe ser una celda o un rango continuo.

Las **notas** usan la misma hoja con ramas y 15 renglones de **My day to day**. La letra inicial es **Edwardian Script ITC**, con **Roboto** como segunda opción; ambas fuentes se sirven desde `assets/fonts/`. **Añadir fecha**, arriba a la derecha, coloca la fecha de hoy y permite cambiarla o quitarla. Al llenar una hoja, el texto y el cursor continúan automáticamente en la siguiente. El botón **+** del centro del borde derecho inserta una hoja en blanco después de la actual; las flechas recorren las hojas existentes. Las páginas creadas manualmente permanecen separadas al editar o cambiar de tipografía. Texto, fechas y letra se guardan automáticamente; las notas antiguas mantienen su contenido y no requieren migración SQL adicional. Deshacer y rehacer conservan el contenido entre hojas. El PDF reproduce la hoja completa tal como se muestra: ramas, renglones, Edwardian Script ITC o Roboto, fecha y contador de páginas. Conserva los saltos y las páginas en blanco, también después de cambiar el ancho de pantalla; excluye los controles de edición. La fecha se muestra como día/mes/año tanto en el editor como en el PDF.

Aplica **013_mindspaces.sql** y **014_mindspace_folders.sql** mediante `php bin/migrate.php` después de subir los archivos. Si faltan estas migraciones, se mantiene el editor anterior: las carpetas no aparecen todavía. Véase [la actualización de MindSpace](docs/MINDSPACE-MIGRATION.md).

Al final de cada documento de MindSpace, **Descargar PDF** guarda los cambios pendientes y descarga el elemento abierto: diagramas completos, hojas con valores calculados y totales del libro contable, tableros con sus columnas y tarjetas, hábitos de la fecha seleccionada y notas. Las hojas anchas se dividen por grupos de columnas y los textos largos continúan en otras páginas. También está disponible con acceso compartido de lectura. La generación se realiza en el navegador con bibliotecas locales, sin servicios externos ni requisitos adicionales en el servidor.

## Sharing & collaboration

Los espacios, carpetas y documentos se comparten desde **Share**, entre Rename y Delete. La invitación se dirige a un correo y permite marcar **Edit, Move, Delete y Share** de forma independiente; el acceso de lectura comienza al aceptar. Edit permite crear y cambiar contenido; Move permite trasladar elementos dentro del contenido compartido; Delete permite eliminarlo; Share permite invitar a otras personas con un subconjunto de los permisos recibidos. **Manage permissions** permite cambiarlos después. Revocar o abandonar una colaboración cierra el acceso y el de las invitaciones que dependan de ella.

Las cuatro pestañas son **All** (inicial), **Shared with me**, **Shared by me** e **Invitations**. Shared by me incluye invitaciones pendientes y aceptadas; Shared with me muestra las aceptadas y All reúne ambas listas. Invitations conserva las enviadas y recibidas. Sharing & collaboration se despliega en la barra izquierda y muestra por participante las colaboraciones vigentes, incluidas las invitaciones pendientes. Si todavía no hay un nombre disponible, muestra el correo. Al seleccionar una persona con un único workspace se abre directamente; si hay varios recursos, aparece una lista para elegir. El espacio abierto despliega su árbol de carpetas y archivos debajo de esa persona, con los mismos controles de MindSpace. El emisor puede editarlo antes de que se acepte la invitación; quien la recibe debe aceptarla para acceder. Los documentos se abren dentro de esta sección con el mismo explorador y editor de MindSpace, trabajando sobre el contenido original y conservando el control de versiones. Los hábitos muestran el seguimiento de la persona que los usa.

La campana superior muestra un contador rojo de avisos sin leer al enviar o recibir invitaciones. Se actualiza cada 15 segundos y al volver a la ventana, incluso mientras se edita. Las invitaciones funcionan dentro de la aplicación; el aviso por correo utiliza el transporte configurado en el servidor (`mail_transport=mail`, URL HTTPS y remitente válido). Solo se envía a cuentas activas que pueden recibir la invitación; la respuesta no revela si el correo existe.

Aplica **015_mindspace_shares.sql** y **016_mindspace_share_permissions.sql** con `php bin/migrate.php` antes de usar esta función. Las invitaciones anteriores conservan acceso de lectura hasta que su emisor les asigne permisos.

## Editor de diagramas

Los cuadros con hijos muestran un botón circular pequeño a la izquierda: **▼** indica que la rama está abierta y **▶** que está cerrada. Clic, Enter o Espacio oculta o muestra todos sus descendientes y sus conexiones; abrir una rama también abre sus subramas. El cuadro pulsado conserva su posición y el zoom. La vista se recuerda en este navegador por cuenta y diagrama, también para lectores, sin cambiar los datos del documento ni requerir migraciones. Añadir un hijo o seguir un enlace a un cuadro oculto abre sus ancestros. El PDF respeta las ramas visibles y omite los botones.

El icono de **paleta**, situado sobre el cuadro seleccionado, abre **Colores del diagrama**. Ofrece ocho combinaciones con vistas previas: **Crema, Arcoíris pastel, Rosa, Noche, Bruma, Salvia, Terracota y Tinta**. Arcoíris pastel combina rosa, durazno, amarillo mantequilla, menta, celeste y lavandas sobre crema claro. Todas las combinaciones usan fondos casi blancos, con matices sutiles crema, rosa, lavanda, azul o salvia que armonizan con el fondo de la página; cada una conserva su familia de colores para los cuadros. Se mantienen dos controles: **Color del diagrama** y **Color del fondo**. Las combinaciones asignan colores por rama; elegir un color personalizado colorea todos los cuadros. **Aplicar** guarda, **Cancelar** descarta y **Restablecer colores** recupera Crema. Los colores se conservan al recargar, al deshacer y en el PDF; las conexiones ajustan su contraste al fondo, incluso si se elige un color personalizado oscuro. La barra `.mindspace-tabbar` usa el morado de la navegación. Requiere la migración `017_diagram_colors.sql`, mediante `php bin/migrate.php`; las nuevas paletas usan el mismo campo y no necesitan otra migración. Al publicar Arcoíris pastel, incluir también el modelo `model/diagrams/diagrams.php`, que autoriza el identificador `rainbow` al guardar.

En los tres puntos, **Enlace** (primera opción de la segunda fila) permite elegir cualquier elemento de tus MindSpaces: diagramas, hojas de cálculo, Kanban - Scrum, hábitos, notas y carpetas. **Elemento de destino / Destination element** abre un árbol organizado por espacio, carpeta, subcarpeta y documento. Las flechas expanden o contraen cada rama; **Expandir todo / Contraer todo** controla el árbol completo. Pulsar el nombre de una carpeta o documento lo selecciona y actualiza la vista previa. Al abrir el selector se despliega la ruta del destino actual; Escape cierra primero el selector. Puedes enlazar el **elemento completo** o seleccionar un **cuadro del diagrama**, una **celda de la hoja**, una **columna**, una **tarjeta** o un **hábito**. Las notas y carpetas se abren completas. Este selector no requiere una migración de base de datos.

La vista previa de Kanban - Scrum muestra las tres columnas predeterminadas y las columnas añadidas de cada sprint, con las tarjetas agrupadas por estado. Pulsar el encabezado elige la columna completa, incluso si está vacía; pulsar una tarjeta elige solo esa tarjeta. También se puede elegir desde las opciones **Elemento completo / Columna / Tarjeta** y el selector inferior. Un enlace a columna conserva su estado de destino aunque sus tarjetas cambien de estado, abre la columna enfocada y resaltada y muestra su flecha de regreso en el encabezado.

La vista previa permite seleccionar el destino con un clic. Para diagramas incluye acercar, alejar y ajustar, además de un selector accesible con teclado. Pellizcar con dos dedos acerca o aleja alrededor del cursor; deslizar dos dedos en el touchpad desplaza la vista en ambas direcciones. También admite pellizco táctil y arrastrar el fondo. Estos gestos actúan solo en la vista previa, sin desplazar el modal, cambiar el zoom de la página ni editar el diagrama principal. Al cerrar o cambiar de elemento se desconectan los gestos anteriores; para hojas incluye todas las celdas, incluso las vacías, y un campo para escribir la dirección (por ejemplo, B3 o AA12). La flecha del cuadro guarda los cambios pendientes y abre el destino enfocado y resaltado. Cada celda, tarjeta o hábito enlazado muestra su propia flecha **←** para regresar al cuadro de origen, guardando antes las ediciones. Al pasar el cursor o enfocar la flecha se muestran el diagrama y el cuadro de origen; si hay varios, permite elegir entre ellos. Los enlaces al documento completo se muestran en **Enlaces desde** en su cabecera. Los enlaces dentro del mismo diagrama no recargan la página. Volver a abrir Enlace permite cambiar o quitar el destino.

Los enlaces son privados, se conservan al recargar y al copiar cuadros, y no alteran las líneas padre/hijo. Si el destino desaparece, se avisa sin perder las ediciones del origen. La migración `012_diagram_node_links.sql` añade el almacenamiento: aplicarla antes de desplegar esta función. Quedó aplicada en localhost y en Hostinger el 24 de noviembre de 2026. Los enlaces a otros elementos reutilizan esa columna y las tablas de las migraciones 013–014; no requieren una nueva migración.

El topic de destino muestra automáticamente una flechita de regreso (←) al topic de origen, sin reemplazar su propio enlace (→). Si recibe varios enlaces, la flecha de regreso permite elegir el origen. Los regresos se actualizan al cambiar o quitar el enlace original.

Los enlaces a **diagramas completos** muestran una flechita en el cuadro de origen del padre, con un fondo pequeño sobre su borde inferior derecho. El diagrama de destino no recibe una flecha de regreso en sus cuadros: se vuelve usando la ruta en la esquina superior izquierda del lienzo. Cada nivel muestra un solo nombre. Si el padre tiene varios hijos, una flechita desplegable junto al nombre permite cambiar de hermano conservando el mismo padre; los hermanos no aparecen como niveles consecutivos. Desde el padre se muestra inicialmente el primer hijo, por orden alfabético. **Cambiar orden de los hijos** permite subir/bajar cada uno o restablecer el orden alfabético. Esta preferencia se guarda en el navegador, separada por cuenta e instalación.

Los nombres de la ruta abren los antecesores o hijos y ajustan el diagrama completo al lienzo. Solo los enlaces a diagramas completos forman esta jerarquía; los enlaces a topics no la modifican. El recorrido se conserva al recargar y se valida contra los enlaces vigentes. Esta presentación no requiere otra migración de base de datos.

El **asterisco** crea una sola idea hermana del cuadro seleccionado: comparte su padre y copia distribución, direcciones, ancho, imagen, etiquetas y estado de casilla, sin copiar descendientes ni el texto principal. El nuevo cuadro aparece vacío y con el cursor listo. Si la idea seleccionada no tiene padre, su hermana también queda sin padre dentro del mismo diagrama; cada idea principal puede tener su propio árbol. Las posiciones se calculan de nuevo para separar los cuadros. Se guarda automáticamente aunque su texto esté vacío, igual que un hijo nuevo.

Cada diagrama tiene un nombre propio en el recuadro de la esquina superior izquierda del lienzo. **Doble clic** lo convierte en un campo editable con el cursor al final; **Enter** o salir del campo guarda el nombre y **Escape** cancela. Un nombre vacío conserva el anterior. El título es independiente del texto de la idea central y permanece fijo al desplazar o ampliar el lienzo.

Se pueden crear múltiples diagramas, sin un límite de cantidad impuesto por la aplicación. **Mis diagramas** permite elegir cualquiera de los guardados y **Crear diagrama** permanece disponible junto al selector. Cada selección guarda los cambios pendientes y recarga la página con el diagrama elegido; su identificador queda en la URL para conservarlo al volver a recargar. Si el guardado falla, se mantiene abierto el diagrama actual para reintentar. Cada creación empieza con un lienzo independiente y conserva los diagramas anteriores.

En Inicio, **Crear diagrama** muestra inmediatamente un rectángulo con esquinas redondeadas en el centro y guarda su creación como «Nuevo diagrama». Queda seleccionado, con cinco símbolos alrededor. **Un clic** selecciona el cuadro; **doble clic** habilita la edición con el cursor al final del texto, sin seleccionarlo. Los iconos exteriores miden 28 px. Los tres puntos abren el panel de herramientas; el símbolo de ramas abre el selector central de distribución. El botón «+» añade una idea hija al cuadro seleccionado. Las herramientas de formato, enlaces, calendario y flechas diagonales siguen pendientes de definir. Pulsar fuera del cuadro oculta los símbolos y guarda la edición. También se puede usar Tab para enfocar el nodo y Enter o F2 para editarlo.

El botón «+» crea un hijo vacío, sin «New idea» ni texto de ejemplo, con el cursor listo para escribir. Se guarda automáticamente aunque no tenga texto; hacer clic fuera o pulsar Enter conserva el cuadro vacío. Escape permite cancelar un borrador que todavía no se ha enviado. El nodo tiene 10 px de espacio interior y ajusta su altura al texto: durante la edición, **Shift + Enter** añade una línea y **Enter** guarda y termina de editar. Los textos y saltos de línea se guardan automáticamente y se recuperan al volver a entrar. Escape restaura el último texto guardado al editar, o deselecciona el cuadro fuera de la edición. Los diagramas son privados y tienen control de versión para no sobrescribir cambios hechos en otra pestaña.

Mantener presionado «+» y arrastrarlo sobre otro cuadro crea una conexión adicional, sin cambiar los padres ni crear hijos. Durante el arrastre se muestra la línea y se resalta el destino válido. La conexión tiene el mismo color, grosor y trazado horizontal/vertical con esquinas suavizadas que las demás. Se guarda y se ajusta al mover los cuadros. Soltar sobre el fondo o pulsar Escape cancela; no se permiten conexiones duplicadas, al mismo cuadro ni entre un padre y su hijo directo ya conectados. Borrar una rama elimina sus conexiones, pero conserva los cuadros de otras ramas que estuvieran conectados. Copiar y pegar una rama conserva sus conexiones internas. La migración `011_diagram_connections.sql` habilita su guardado.

Un clic en cualquier conector lo selecciona con un trazo más oscuro y grueso y muestra tres puntos en su centro. **Delete/Retroceso** o **Eliminar** en ese menú quita únicamente la línea, conservando los cuadros, sus posiciones y la jerarquía; se aplica también a las líneas entre padres e hijos. «+» permite volver a unir una línea eliminada. El menú permite añadir o editar un texto central y elegir flecha a la izquierda, a la derecha, en ambos extremos o ninguna. En líneas verticales, izquierda corresponde al extremo superior y derecha al inferior. El texto vacío quita la etiqueta.

Con la línea seleccionada, arrastrar un tramo vertical lo mueve horizontalmente y arrastrar uno horizontal lo mueve verticalmente, manteniendo unidos sus extremos a los cuadros. **Doble clic** añade un quiebre con tramos rectos que también se pueden arrastrar. Escape cancela un arrastre en curso. Recorridos, textos, flechas y líneas eliminadas se guardan y se recuperan al recargar. La selección se puede recorrer con Tab; Escape la cancela. Esta ampliación utiliza `connections_json` de la migración 011 y no requiere otra migración.

**Command Z** en Mac o **Control Z** en Windows deshace los últimos cambios del diagrama abierto: cuadros y ramas, textos, nombre, movimientos, anchos, distribuciones, casillas, imágenes, etiquetas, enlaces y conexiones. Cada pulsación retrocede un paso y guarda el resultado automáticamente, incluso si había otro guardado pendiente. Al escribir en un campo conserva el deshacer nativo del texto. No se añaden atajos con Shift. Se conservan hasta 50 pasos durante la sesión del diagrama; recargar, cambiar de diagrama o cuenta, o recibir una actualización externa reinicia el historial. El zoom y el desplazamiento se guardan aparte. El borrado confirmado del diagrama completo sigue siendo irreversible.

El icono de dos triángulos debajo a la derecha ajusta el ancho del cuadro seleccionado: mantener presionado y arrastrar horizontalmente permite estrecharlo o ensancharlo entre 100 y 600 px. El texto se redistribuye y la altura se ajusta automáticamente. El ancho se guarda al soltar, es independiente para cada cuadro y se conserva al cambiar de estilo. Con el icono enfocado, las flechas izquierda/derecha cambian 10 px (Shift: 50 px), e Inicio/Fin seleccionan los límites. El arrastre tiene en cuenta el zoom del lienzo.

Solo en **Free form / Libre**, al arrastrar un cuadro o ajustar su ancho aparecen guías rojas cuando sus bordes o centros se alinean con otros cuadros. Los centros usan líneas discontinuas. Al moverlo también se miden, de borde a borde, los espacios horizontales y verticales entre hermanos consecutivos. Si se aproxima a otra separación del mismo grupo, ambas medidas se resaltan con «≈». Las ideas principales sin padre también son hermanas. La tolerancia visual se mantiene con el zoom; los hijos que se mueven junto al cuadro no generan guías entre sí. Las guías se ocultan al soltar o perder la coincidencia y no cambian la posición elegida ni requieren cambios en la base de datos. Los ajustes de ancho con el teclado muestran guías mientras se mantiene la tecla.

En los tres puntos, la segunda opción de la segunda fila abre las casillas. Los radios «Solo este cuadro» y «Este cuadro y todos sus hijos» permiten elegir dónde se aplicará la acción: «Sin casilla», «Alternar estado», «Casilla sin marcar» o «Casilla marcada». La segunda opción aplica el mismo estado al cuadro seleccionado y a todos sus descendientes, sin cambiar sus padres ni otras ramas. Cada vez que se abre el menú empieza seleccionado «Solo este cuadro»; elegir un radio no modifica datos hasta pulsar una acción. La casilla aparece a la izquierda del texto y se puede pulsar directamente o con Espacio al enfocarla, cambiando solo ese cuadro. Los estados se guardan y se recuperan al recargar. «Alternar estado» se deshabilita cuando el cuadro seleccionado no tiene casilla. Escape vuelve al panel de herramientas. La migración `009_diagram_node_checkbox.sql` añade este estado; ejecutar `php bin/migrate.php` antes de habilitar la actualización en el servidor.

El selector ofrece distribución libre, horizontal, vertical, lista, de arriba abajo, lineal, radial y matriz; las ocho opciones están habilitadas. Radial coloca las ramas alrededor del cuadro central. Lineal dibuja una línea horizontal continua desde el cuadro principal y tramos verticales hacia los temas, con ángulos rectos como una línea de tiempo. Permite «Arriba y abajo» (normal o compacto), «Solo arriba» y «Solo abajo»; los subtemas heredados forman columnas con sangría hacia el exterior. Compacto intercala las columnas de lados opuestos sin superponer sus cuadros. La dirección de derecha a izquierda refleja la estructura manteniendo el orden de los temas. Debajo se elige «Modificar todos los hijos» (el cuadro seleccionado y sus descendientes) o «Modificar todo el diagrama» (todos los cuadros desde la raíz). Aplicar guarda el estilo y la dirección en el grupo elegido, reemplazando sus estilos propios anteriores; Cancelar o Escape descartan la elección. «Heredar del padre» toma el estilo del ancestro más cercano. Para todo el diagrama, esta opción cambia a «Predeterminado», que usa horizontal.

Los cuadros y sus conexiones se redistribuyen en el mismo lienzo, sin recargar. Un clic selecciona un cuadro. En **Free form / Libre**, arrastrarlo mueve su rama y guarda sus coordenadas. En las distribuciones predeterminadas, arrastrarlo entre hermanos cambia únicamente su orden; una línea azul señala el lugar de inserción. Soltarlo sobre el centro de otro cuadro lo convierte en hijo de ese cuadro, junto con todos sus descendientes. Las ramas se reajustan automáticamente, sin medidas ni coordenadas libres. El padre de destino se abre si estaba plegado. Soltar fuera de un destino válido o pulsar Escape cancela el cambio; no se permite arrastrar una rama dentro de sí misma ni superar la profundidad máxima. Orden y parentesco se guardan, se pueden deshacer y reutilizan `sort_order` y `parent_key`, sin nuevas migraciones. Al aplicar otro estilo se redistribuye el grupo elegido y se limpian sus posiciones manuales. Los conectores salen del centro del lado del padre y comparten una ramificación a mitad del espacio hacia los hijos, respetando la orientación de la distribución incluso en grupos altos o anchos. Tienen tramos horizontales y verticales con giros suavizados de hasta 6 px; Lineal usa ángulos rectos para sus ramificaciones compartidas. El fondo se desplaza manteniendo el clic y arrastrando, o deslizando dos dedos en el trackpad. Separar o juntar dos dedos acerca o aleja el lienzo entre 20 % y 300 %, tomando como referencia el cursor. El desplazamiento y el zoom se guardan automáticamente por diagrama y por cuenta en este navegador (`localStorage`), y se recuperan al recargar o volver en otra sesión, incluso después de cerrar el navegador. Cada diagrama nuevo empieza centrado al 100 %. Se conserva el desplazamiento relativo al centro del lienzo, también si cambia el tamaño de la ventana. Estos ajustes de vista no modifican los nodos ni la versión del diagrama; si se borran los datos del navegador, se pierde la vista guardada. Cada diagrama admite hasta 200 ideas. El editor no depende de servicios externos de SimpleMind.

El menú de tres puntos permite **Copiar**, **Cortar**, **Pegar** y **Eliminar** el cuadro con toda su rama. Con un cuadro seleccionado y enfocado, **Delete/Suprimir** o **Retroceso** (la tecla Delete del Mac) elimina ese cuadro y todos sus hijos. Mientras se edita un texto, las teclas solo borran caracteres. Mantener la tecla oprimida no elimina consecutivamente los cuadros restantes. Pegar añade la copia como hija del cuadro seleccionado, con identificadores nuevos y conservando texto, ancho, estilo, casilla, imagen y etiquetas. El portapapeles permanece en la pestaña al cambiar de diagrama; no utiliza el portapapeles del sistema. Eliminar la única idea principal pide confirmar el borrado del diagrama completo; si hay otras ideas principales, se conservan sus árboles.

**Imagen** permite subir, reemplazar o quitar una imagen PNG, JPG, WebP o GIF de hasta 10 MB. Se optimiza a una imagen fija de hasta 1024 px y 256 KiB; el diagrama admite hasta 2 MiB de imágenes codificadas. Se almacenan con los nodos privados. **Etiqueta** permite añadir, editar y quitar hasta diez etiquetas por cuadro: **Label** aparece fuera y **Label in topic** dentro. Imágenes y etiquetas se guardan automáticamente y se conservan al recargar.

## Mi día a día

La hoja de hoy incluye la categoría **Sin terminar / Not finished**, que reúne automáticamente las tareas sin completar de cualquier fecha anterior, con su fecha original y de más antigua a más reciente. Solo incluye tareas; los hábitos y las actividades sin fecha de **Pendings** mantienen sus vistas habituales. La categoría se puede mostrar u ocultar como las demás y conserva esa selección. Marcar una tarea aquí registra su cumplimiento en la fecha programada y la retira de Sin terminar; editarla permite reprogramarla. Las fechas, categorías originales y vínculos se conservan, y las hojas históricas mantienen sus registros. Las tareas antiguas con repetición muestran por separado cada fecha sin completar. No requiere migración SQL.

Cada actividad muestra una banderita entre el checkbox y el nombre, rellena con el color de su categoría. Al pasar el mouse, enfocar con teclado o tocar la banderita, aparece el nombre de la categoría a su derecha, sin cubrir el checkbox. Los hábitos compartidos conservan el nombre y color de su categoría aunque esta no esté en el catálogo personal.

Debajo de **Tareas**, las banderitas con el nombre y color de cada categoría filtran las actividades de la fecha seleccionada. **Todas** está seleccionada al entrar y permite volver a mostrar todas las actividades. El filtro vuelve a la primera hoja, se conserva al cambiar de fecha y también incluye las categorías de hábitos compartidos y **Sin categoría** cuando hay actividades sin asignar. La fila se desplaza horizontalmente cuando no cabe.

Todas las páginas con contenido principal desplazable tienen flechas flotantes para ir al inicio o al final, centradas horizontalmente en `main`: una arriba y otra abajo. Cada flecha se oculta al llegar a su extremo; ambas desaparecen cuando el contenido cabe completo. En pantalla completa se centran en el documento ampliado y lo desplazan, respetando la preferencia del sistema para reducir movimiento.

La hoja abre en vista normal. Comparte con los diagramas el botón para entrar en pantalla completa y la **X** para salir; la vista ampliada se conserva al cambiar de día o abrir el calendario mensual, pero no al recargar la página. En escritorio amplía la hoja hasta 820 px.

**Mi día a día** tiene dos pestañas: **Mi día a día**, con la hoja de actividades programadas, y **Pendientes / Pendings**, con las actividades sin fecha agrupadas por categoría. Debajo de Categoría, el formulario incluye **Pendiente / Pending** para tareas y hábitos: al marcarlo se ocultan y deshabilitan la fecha, la hora, la frecuencia y los días. Se guardan sin fecha ni repetición y no cuentan en el calendario ni en el progreso. Desde Pendientes se puede abrir una actividad y desmarcar la casilla para programarla; agregar desde esa pestaña empieza como pendiente. El tipo, la categoría y los vínculos con diagramas se conservan. Requiere **021_planner_pending.sql** mediante `php bin/migrate.php`; los registros existentes conservan su programación.

El formulario de actividad incluye **Categoría** para ambos tipos. Desde un cuadro ofrece primero su carpeta actual y la carpeta padre, después todas las demás carpetas y espacios propios con su ruta, las categorías personales y el catálogo global. **Nueva categoría** muestra un campo de nombre dentro del mismo formulario y se guarda junto con la actividad. Elegir una carpeta crea una categoría privada vinculada y la reutiliza; renombrar la carpeta actualiza su nombre y eliminarla conserva las actividades y su categoría. Requiere **020_planner_categories.sql**. Las categorías privadas de otras cuentas no se pueden seleccionar.

Las tarjetas de **Kanban - Scrum** también muestran ese icono de calendario en su esquina superior derecha. Abre el mismo formulario con el título y la descripción de la tarjeta; al guardar, la actividad aparece en **Mi día a día**. Volver a pulsarlo abre la tarea o hábito ya vinculado. Guarda primero los cambios pendientes del tablero y conserva las actividades si después se elimina la tarjeta o el tablero. Los tableros compartidos con permiso de edición permiten crear una actividad en la agenda personal, igual que los diagramas compartidos. Requiere **022_card_calendar.sql** para guardar los vínculos de tarjetas propias.

Al marcar como realizada una tarea vinculada a una tarjeta propia, la tarjeta pasa automáticamente a **Done** en su mismo sprint. También se aplica a los hábitos vinculados cuando el propietario alcanza la meta de la actividad. El registro y el movimiento se guardan juntos; se conserva el resto del tablero y se actualiza su versión para protegerlo frente a ediciones antiguas. Desmarcar una actividad solo retira su registro de cumplimiento, sin mover la tarjeta hacia atrás. Las actividades cuyo tablero o tarjeta se eliminó siguen pudiendo completarse. No requiere otra migración.

El icono de calendario de los tres puntos de un cuadro abre **Agregar actividad**, con el texto del cuadro como nombre inicial. Al volver a abrirlo, se edita la actividad ya vinculada. El mismo formulario se abre desde el **+** superior de **Mi día a día**, con la fecha de la hoja seleccionada. Presenta dos opciones: **Tarea**, para una fecha concreta con hora opcional, y **Hábito**, para repetir cada año, mes, semana o día. La descripción es opcional y empieza contraída. Los hábitos se incorporan también a **Mis hábitos**, dentro de una categoría privada **Mi día a día**. Las tareas permanecen en la agenda personal.

Al guardar una actividad desde un cuadro de un diagrama propio, aparece automáticamente una **casilla sin marcar** en ese cuadro. Marcar o desmarcar la tarea en **Mi día a día** actualiza la casilla y se conserva al recargar; en los hábitos se marca al alcanzar la meta registrada para esa fecha. Para actividades repetidas, refleja el cumplimiento de la fecha que se acaba de registrar. Editar la actividad conserva su casilla. El diagrama abierto se actualiza al regresar a la pestaña o en la actualización periódica, siempre que no haya ediciones pendientes. La sincronización incrementa la versión del diagrama, respeta el progreso personal del propietario y admite cuadros eliminados sin impedir registrar la actividad. No requiere migración SQL.

La agenda usa la hoja ilustrada proporcionada por la usuaria, con el título **Tareas**, la fecha arriba a la derecha y quince renglones. Cada actividad muestra un checkbox pequeño con el color de su categoría, su nombre y la hora en texto tenue; completar una actividad tacha su nombre. Los nombres largos ocupan los renglones necesarios y las actividades que no caben continúan en otra hoja de la misma fecha. Las flechas laterales aparecen al pasar el mouse o enfocar la hoja (siempre visibles en dispositivos táctiles): recorren primero todas las hojas del día y después cambian de fecha. Retroceder desde la primera hoja abre la última del día anterior. La flecha superior izquierda abre el calendario mensual; elegir una fecha vuelve a su primera hoja. **Hoy** vuelve a la fecha actual de la cuenta. La distribución se recalcula al cambiar el ancho de pantalla.

En **Mi día a día**, las banderitas asignan un color distinto a cada categoría, corrigiendo colores duplicados y manteniendo la misma correspondencia en filtros y tareas. Arrastra el nombre de una actividad o su asa de puntos para ordenarla; la línea morada señala dónde se insertará. En pantallas táctiles se arrastra desde el asa. **Alt + ↑/↓** también mueve la actividad enfocada. Mantener el arrastre sobre una flecha lateral pasa a otra hoja de la misma fecha. El orden se guarda por cuenta y día, se conserva al recargar y no modifica las horas ni el progreso; al filtrar una categoría, las demás conservan sus posiciones. Un error de guardado restaura el orden anterior. Requiere **023_planner_day_order.sql**.

Al crear o editar tareas y hábitos, **Inicio** y **Fin** agrupan sus respectivas fechas y horas. La fecha y la hora de fin se pueden dejar vacías por separado; la hora inicial también es opcional. Los pendientes no requieren programación. Aplicar **024_activity_end_time.sql** antes de publicar esta versión; ya está aplicada en la instalación local y en Hostinger.

Las repeticiones anuales permiten elegir meses o seleccionarlos cada N meses. Las mensuales permiten un intervalo entre meses y fechas concretas (por ejemplo, el día 5), o días de semanas específicas (por ejemplo, el primer y último lunes). **Selecciona los días / Select the dates** muestra los encabezados de lunes a domingo y las fechas alineadas con el mes de inicio indicado. Cambiar la fecha de inicio actualiza el calendario conservando la selección; las fechas que no existen en ese mes siguen disponibles debajo. Las semanales permiten seleccionar cualquiera de los siete días y tienen un acceso rápido de lunes a viernes. Si un mes no tiene una fecha seleccionada, se usa su último día. El progreso se registra por fecha y no se puede completar una actividad futura. Las fichas de tareas y hábitos propios incluyen **Eliminar / Delete habit**, con confirmación. Eliminar un hábito retira su progreso y acceso compartido y limpia las referencias de documentos, conservando el diagrama de origen. La edición o eliminación afecta a toda la serie.

Requiere **018_daily_planner.sql** y **019_planner_recurrence.sql** mediante `php bin/migrate.php`; las migraciones conservan los hábitos existentes con su programación semanal. Las pruebas `node --test tests/calendar.cjs` y el módulo `tests/calendar_acceptance.py` de la suite funcional verifican fechas, persistencia, permisos, progreso y eliminación.

## Progreso por día, semana, mes y año

**Progreso** abre directamente con una gráfica de líneas, sin resumen superior. Cada línea representa una categoría, con su propio color, un trazo continuo suavizado y puntos seleccionables. Las curvas pasan por los valores reales, redondean los cambios de dirección y no sobrepasan el rango de sus datos. Se conserva el progreso por categoría a su lado y el detalle de tareas debajo. Día agrupa por hora programada, con «Sin hora» aparte; Semana muestra lunes a domingo; Mes muestra cada día; Año muestra los doce meses. La vista diaria refleja el cumplimiento de las actividades programadas en cada hora, no una cronología de cuándo se marcaron: esos registros no conservan la hora de completado.

La escala permanece en 0–100%. Cada punto usa `completadas / programadas × 100` dentro de su propia categoría y período, sin apilar porcentajes ni promediar porcentajes diarios. Tres de cinco equivale al 60%. Seleccionar un punto muestra las tareas de esa categoría y fecha; seleccionar una fecha muestra todas. La leyenda permite destacar una línea y acceder a sus puntos cuando coinciden con otra. El selector de categoría sigue filtrando todo el informe.

Las fechas futuras se excluyen. Los períodos sin actividades interrumpen la línea, en lugar de convertirse en 0%; un único dato se muestra como punto aislado. Cada repetición de tarea o hábito cuenta una vez, y un hábito solo se completa al alcanzar su meta. Los hábitos archivados solo aportan días con registros, porque no se conserva una fecha de archivo; los cambios de programación se reflejan según la configuración actual. Se mantienen la zona horaria y los permisos del progreso personal. No requiere migraciones ni dependencias nuevas. Pruebas: `node --test tests/progress.cjs tests/calendar.cjs`.

## Goals: carpetas y subcarpetas

En **My Goals / Mis metas**, abre una carpeta y pulsa **Nueva carpeta** para crear una subcarpeta dentro. El campo **Crear dentro de** permite elegir otra ubicación; al editar también permite trasladar una carpeta con sus descendientes. La ruta superior abre cualquier nivel anterior y los selectores de metas muestran la ruta completa de cada carpeta.

Las carpetas se ordenan entre hermanas mediante arrastre o **Alt + flechas**. Al eliminar una carpeta, sus metas y subcarpetas pasan al nivel superior, conservando el progreso y la estructura interna. No se permite mover una carpeta dentro de sí misma ni de sus descendientes. Requiere **036_goal_subfolders.sql** mediante `php bin/migrate.php`; las carpetas existentes permanecen en el nivel principal con su orden. Pruebas: `node --test tests/goals.cjs tests/goal-drag.cjs` y `tests/goal_organization_acceptance.py`, incluida en la suite funcional.

## Archivos: carpetas, imágenes y PDFs

**Añadir → Archivos** crea una biblioteca como los demás documentos de MindSpace. Dentro se pueden crear carpetas y subcarpetas, subir varias imágenes JPG, PNG, WebP o GIF y PDFs, renombrarlos, descargarlos y eliminarlos con confirmación. La fecha corresponde a la carga: por defecto aparecen primero los más recientes, con un selector para ver los más antiguos. Renombrar no cambia esa fecha.

**Crear PDF** permite añadir varias imágenes o tomar fotos sucesivas desde el dispositivo, ordenar las páginas y quitar alguna antes de guardar. Cada imagen ocupa una página A4 con orientación automática, manteniendo sus proporciones. El PDF queda guardado en la carpeta abierta. Se admiten hasta 50 páginas; las fotos se ajustan a 2.200 píxeles para reducir el peso. El acceso a la cámara depende del dispositivo y del navegador; también se pueden seleccionar fotos existentes.

Al abrir un PDF aparece un libro digital con páginas enfrentadas en pantallas amplias y una página en pantallas pequeñas. Incluye cambio de vista, zoom, ajuste, salto a una página y navegación con botones, teclado o deslizamiento táctil. Los PDFs protegidos con contraseña se pueden descargar para abrirlos fuera de la aplicación. PDF.js y jsPDF se sirven desde la instalación, sin enviar los documentos a un visor externo.

Requiere **027_file_libraries.sql** mediante `php bin/migrate.php`. Los metadatos y bytes se guardan en MySQL, separados del catálogo de MindSpace. Las cargas son atómicas y sus reintentos no duplican archivos. Descargar requiere una sesión y acceso al ítem; en espacios compartidos, cargar y renombrar requieren Edit, y eliminar requiere Delete. Eliminar una carpeta o biblioteca borra también sus archivos. La biblioteca admite 1.000 elementos y 500 MB; cada archivo tiene un máximo de 20 MB o el límite inferior configurado en PHP, mostrado en pantalla. Para admitir 20 MB, configura `upload_max_filesize=20M` y `post_max_size=24M` en el servidor. Las copias de seguridad deben incluir las tablas `library_entries` y `library_file_chunks`.

Pruebas de HTTP y permisos: `tests/file_library_acceptance.py`, incluida en `tests/functional.py`.

## Actualizar una instalación existente

Los cambios de esta entrega están guardados localmente y no se publican automáticamente. Tras copiar manualmente el proyecto al servidor, ejecuta con PHP 8.2 o superior:

```sh
php bin/migrate.php
```

La migración `005_diagrams.sql` añade la tabla de diagramas; `006_diagram_nodes.sql` añade los nodos, sus padres, estilos y posiciones, y conserva los cuadros ya existentes; `007_diagram_node_width.sql` añade el ancho individual; `008_diagram_node_content.sql` añade imágenes y etiquetas; `009_diagram_node_checkbox.sql` añade casillas; `010_empty_diagram_nodes.sql` permite guardar el texto vacío de las ideas sin cambiar el título del diagrama; `011_diagram_connections.sql` guarda las conexiones adicionales. Aplica todas las migraciones pendientes antes de habilitar los archivos nuevos en Hostinger; consulta [las instrucciones de actualización](docs/DIAGRAM-NODES-MIGRATION.md). No importa una base nueva ni reemplaza usuarios, hábitos, rutinas o registros existentes. Conserva el `config/local.php` propio del servidor.

## Abrir la instalación local

- Aplicación: http://localhost:8782
- Cuenta inicial: `aleinarossui@gmail.com`, con roles `admin` y `user`.
- Categorías elegidas por cada persona en Ajustes. Mis hábitos muestra categorías con contenido y abre su tablero semanal; el catálogo global permanece disponible para inscribirse voluntariamente.
- La contraseña se elige con el enlace privado de un solo uso en `storage/initial-access.txt`. No existe una contraseña predeterminada.
- Iniciar el servidor: `php -S 127.0.0.1:8782 router.php`, desde esta carpeta, con PHP 8.2 o superior.
- En este Mac, PHP compatible está en `/opt/homebrew/bin/php`. El PHP de Apache/XAMPP es 8.0 y no es la versión de producción recomendada.

## Instalación nueva

1. Crea una base MySQL vacía y un usuario exclusivo con acceso a ella.
2. Copia `config/example.php` a `config/local.php` y completa los datos reales. No subas `local.php` a Git.
3. Ejecuta `php bin/install.php` para aplicar migraciones, cargar categorías/plantillas y crear una única cuenta de Aleina.
4. Ejecuta `php bin/import-routine.php` para importar la rutina solicitada.
5. Abre el enlace de `storage/initial-access.txt` y elige la contraseña de Aleina.

El instalador es CLI; no existe un instalador público. Volver a ejecutarlo no modifica la contraseña, preferencias ni el historial. Las migraciones tienen un registro de versión y checksum; nunca edites una migración ya aplicada.

## Incluye

- Autenticación por sesiones, cambio de contraseña y múltiples roles.
- Idioma inglés/español persistente en MySQL; cookie de idioma para visitantes.
- Categorías globales y privadas; aprobación/rechazo con comentarios.
- Rutinas dentro de categorías, hábitos con días/horarios/metas y registro individual por fecha.
- Calendario, progreso parcial, rachas y registros privados de peso.
- Invitaciones internas a hábitos, selección de hábitos o categorías completas.
- Permisos lector, participante y editor; aceptación previa y revocación inmediata en el servidor.
- Consentimiento independiente para mostrar el progreso de cada participante.
- Administración de usuarios, categorías, plantillas, estadísticas agregadas y configuración.
- Diseño pastel adaptable a móvil y escritorio, tema claro/oscuro.

## Rutina incorporada

Categoría privada **Ejercicios** → **Mi semana de entrenamiento** → 40 ejercicios semanales, ocho por día de lunes a viernes, desde el 23/11/2026 hasta el 31/12/2026. Son 232 actividades programadas en ese intervalo. Se conservaron nombres, enfoques, horas, series y repeticiones del PDF; no se inventó historial de completados.

El importador utiliza identificadores de origen para no duplicar rutinas ni ejercicios. Acepta opcionalmente `completions` por ejercicio, con `date`, `amount` y `note`, y nunca reemplaza registros existentes.

## Duración de la sesión

En **Ajustes → Sesión** puedes mantener la sesión iniciada incluso después de cerrar el navegador, o cerrarla tras **1–10.080 minutos de inactividad**. Escribir, pulsar o desplazarte dentro de la app reinicia el contador; las consultas automáticas no lo reinician. La preferencia se guarda por cuenta y se aplica también en otras sesiones. Se conserva el valor inicial de 1.440 minutos hasta que lo cambies. Cerrar sesión, cambiar/restablecer la contraseña o suspender la cuenta invalida los accesos correspondientes; borrar las cookies también requiere volver a entrar.

Requiere **035_session_preferences.sql** mediante `php bin/migrate.php`. Los accesos persistentes se guardan como hashes revocables en `persistent_logins`; no tienen vencimiento por inactividad. La cookie se renueva durante el uso y está sujeta a los límites y limpieza del navegador. Las pruebas de sesión están en `tests/session-preferences.php` y `tests/session-activity.cjs`.

## Pruebas

```sh
PHP_BIN=/opt/homebrew/bin/php python3 tests/functional.py
node --test tests/diagrams.cjs tests/diagram-layout.cjs tests/diagram-viewport.cjs tests/diagram-routing.cjs tests/diagram-link-navigation.cjs
node --test tests/mindspace.cjs tests/mindspace-selection.cjs tests/mindspace-dates.cjs
node --test tests/mindspace-pdf.cjs
```

Requiere Python 3, PHP con PDO MySQL y un usuario de MySQL autorizado para crear una base aislada `mi_rutina_test_*`. Configura `RUTINA_TEST_DB_USER` y `RUTINA_TEST_DB_PASSWORD` según tu entorno; el valor predeterminado `root` sin contraseña corresponde únicamente al XAMPP local. No usa la base real de Aleina.

`tests/constraints.php` verifica restricciones SQL, consistencia del calendario del PDF y diccionarios. `tests/serve.py` permite revisar visualmente la última base de pruebas en el puerto 8783. Los datos de pruebas quedan fuera de Git.

## Documentación

- [Instalar y conectar en Hostinger](docs/HOSTINGER.md)
- [Modelo de acceso y decisiones de privacidad](docs/SECURITY.md)

## Exportar para una instalación vacía

`php bin/export.php` crea `storage/hostinger-mi-rutina.sql` con el esquema y los datos reales, en una instantánea consistente. Contiene datos privados y hashes de autenticación: no se publica en Git ni en el directorio web. Se importa solamente en una base **nueva y vacía**, no encima de una instalación existente.
