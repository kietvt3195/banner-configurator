<?php
declare(strict_types=1);

/**
 * No-Code Admin Pricing & Rules API (PHP 8+ / MySQL PDO)
 * Protect with your existing admin session check before deployment.
 */

session_start();
header('Content-Type: application/json; charset=utf-8');

// Example guard: wire this to your site's existing admin login session
if (empty($_SESSION['is_admin'])) {
    http_response_code(403);
    echo json_encode(['error' => 'Admin authentication required.']);
    exit;
}

$dsn = getenv('BANNER_DB_DSN') ?: 'mysql:host=localhost;dbname=your_store_db;charset=utf8mb4';
$pdo = new PDO($dsn, getenv('BANNER_DB_USER') ?: 'db_user', getenv('BANNER_DB_PASS') ?: 'db_password', [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
]);

$input = json_decode(file_get_contents('php://input') ?: '{}', true) ?: [];
$action = $_GET['action'] ?? '';

if ($action === 'save_material') {
    if (!empty($input['id'])) {
        $stmt = $pdo->prepare('UPDATE banner_materials SET name=?, spec_label=?, rate_per_sqm=?, allow_double_sided=?, is_active=? WHERE id=?');
        $stmt->execute([$input['name'], $input['spec'], $input['rate'], (int)$input['double'], (int)$input['active'], (int)$input['id']]);
    } else {
        $stmt = $pdo->prepare('INSERT INTO banner_materials (slug, name, spec_label, rate_per_sqm, allow_double_sided, is_active) VALUES (?, ?, ?, ?, ?, ?)');
        $stmt->execute(['mat-' . time(), $input['name'], $input['spec'], $input['rate'], (int)$input['double'], 1]);
    }
    echo json_encode(['ok' => true]);
    exit;
}

if ($action === 'save_finishing') {
    if (!empty($input['id'])) {
        $stmt = $pdo->prepare('UPDATE banner_finishing_options SET group_key=?, label=?, pricing_mode=?, surcharge=?, is_active=? WHERE id=?');
        $stmt->execute([$input['group'], $input['label'], $input['mode'], $input['surcharge'], (int)$input['active'], (int)$input['id']]);
    } else {
        $stmt = $pdo->prepare('INSERT INTO banner_finishing_options (group_key, label, pricing_mode, surcharge, is_active) VALUES (?, ?, ?, ?, 1)');
        $stmt->execute([$input['group'], $input['label'], $input['mode'], $input['surcharge']]);
    }
    echo json_encode(['ok' => true]);
    exit;
}

if ($action === 'save_settings') {
    $stmt = $pdo->prepare('INSERT INTO banner_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)');
    foreach ($input as $k => $v) {
        $stmt->execute([(string)$k, (string)$v]);
    }
    echo json_encode(['ok' => true]);
    exit;
}

http_response_code(400);
echo json_encode(['error' => 'Unknown action']);
