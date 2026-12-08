# Modo calculadora

Ejecutar `php bin/migrate.php` para aplicar `034_calculator_access.sql`. Sin la migración, el acceso habitual sigue funcionando y la opción permanece oculta.

En **My Profile / Mi perfil → Modo calculadora**, activar la opción, elegir un código de 6 a 12 dígitos, confirmarlo y escribir la contraseña actual. Guardar conserva la sesión abierta. La siguiente apertura o recarga de la página cierra la sesión en el servidor antes de mostrar la calculadora; cerrar sesión también vuelve a ella. Teclear **AC → código → =** inicia sesión. Los ceros iniciales forman parte del código.

El modo se guarda por cuenta. Cada navegador queda asociado al activarlo o al iniciar sesión normalmente con esa cuenta. La cookie de asociación dura un año, es HttpOnly y no permite entrar sin el código. Un navegador nuevo o sin cookies necesita primero el acceso habitual. No se modifica la portada de otros usuarios.

La calculadora admite suma, resta, multiplicación, división, decimales, cambio de signo, porcentajes, operaciones encadenadas y repetición de igual. Funciona con ratón, pantalla táctil y teclado (Enter, coma/punto, Retroceso, Escape). Solo un número tecleado directamente de 6 a 12 dígitos seguido de igual intenta entrar; los resultados de operaciones nunca desbloquean. Un código incorrecto conserva el número en pantalla. El menú **•••** ofrece el acceso por correo y la recuperación de contraseña.

La contraseña actual es obligatoria para activar, desactivar o cambiar el código. Los cambios invalidan las demás sesiones. Los códigos se almacenan con `password_hash`; las asociaciones aleatorias de 256 bits se guardan únicamente como hashes SHA-256. El servidor valida CSRF y limita intentos por cuenta e IP. No se devuelven identificadores, códigos ni hashes a visitantes. Cambiar o recuperar la contraseña elimina el código y todas las asociaciones.

Pruebas: `node --test tests/calculator.cjs` y `python3 tests/calculator_acceptance.py`. La segunda crea una base aislada y prueba autenticación, revocación, permisos y persistencia. `tests/calculator-browser.cjs` verifica el flujo en navegador contra el servidor aislado indicado por `CALCULATOR_TEST_URL`.
