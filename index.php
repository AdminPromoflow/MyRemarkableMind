<?php
declare(strict_types=1);
require_once __DIR__ . '/controller/security/bootstrap.php';
securityHeaders(allowMicrophone: true);
$calculatorMode = false;
if (isset($_COOKIE[CalculatorAccess::COOKIE])) {
    beginSession();
    $calculatorMode = (bool) (new CalculatorAccess(database()))->device();
    // Opening the page locks the server session too, before any private data is sent.
    if ($calculatorMode) (new Auth(database()))->logout();
}
$lang = in_array($_COOKIE['rutina_language'] ?? 'en', ['en', 'es'], true)
    ? $_COOKIE['rutina_language'] ?? 'en'
    : 'en';
require PROJECT_ROOT . '/view/layout/index.php';
