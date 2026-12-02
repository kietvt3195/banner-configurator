<?php
declare(strict_types=1);

/**
 * Dynamic Banner Ordering Storefront API (PHP 8+ / MySQL PDO)
 * Drop into your existing PHP backend and configure $pdo credentials.
 */

header('Content-Type: application/json; charset=utf-8');

$dsn = getenv('BANNER_DB_DSN') ?: 'mysql:host=localhost;dbname=your_store_db;charset=utf8mb4';
$dbUser = getenv('BANNER_DB_USER') ?: 'db_user';
$dbPass = getenv('BANNER_DB_PASS') ?: 'db_password';

try {
    $pdo = new PDO($dsn, $dbUser, $dbPass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Database connection failed.']);
    exit;
}

function getSettingsMap(PDO $pdo): array
{
    $rows = $pdo->query('SELECT setting_key, setting_value FROM banner_settings')->fetchAll();
    $map = [];
    foreach ($rows as $row) {
        $map[$row['setting_key']] = $row['setting_value'];
    }
    return $map;
}

function calculateAuthoritativeTotal(PDO $pdo, array $cfg, float $w, float $h, int $materialId, int $sides, array $finishingIds, int $qty, string $turnaround): array
{
    $minW = (float)($cfg['min_w'] ?? 0.5);
    $maxW = (float)($cfg['max_w'] ?? 15.0);
    $minH = (float)($cfg['min_h'] ?? 0.5);
    $maxH = (float)($cfg['max_h'] ?? 5.0);

    if ($w < $minW || $w > $maxW || $h < $minH || $h > $maxH) {
        throw new InvalidArgumentException("Dimensions must stay within {$minW}-{$maxW}m W and {$minH}-{$maxH}m H.");
    }

    $stmt = $pdo->prepare('SELECT * FROM banner_materials WHERE id = ? AND is_active = 1');
    $stmt->execute([$materialId]);
    $mat = $stmt->fetch();
    if (!$mat) {
        throw new InvalidArgumentException('Selected material is inactive or missing.');
    }

    if ($sides === 2 && !(bool)$mat['allow_double_sided']) {
        $sides = 1;
    }

    $area = round($w * $h, 4);
    $perimeter = round(2 * ($w + $h), 4);
    $base = $area * (float)$mat['rate_per_sqm'];
    $doublePct = (float)($cfg['double_sided_pct'] ?? 65);
    $doubleSurcharge = $sides === 2 ? $base * ($doublePct / 100.0) : 0.0;

    $finishingTotal = 0.0;
    if (!empty($finishingIds)) {
        $placeholders = implode(',', array_fill(0, count($finishingIds), '?'));
        $fStmt = $pdo->prepare("SELECT * FROM banner_finishing_options WHERE id IN ($placeholders) AND is_active = 1");
        $fStmt->execute(array_map('intval', $finishingIds));
        foreach ($fStmt->fetchAll() as $opt) {
            $finishingTotal += match ($opt['pricing_mode']) {
                'per_perimeter_m' => $perimeter * (float)$opt['surcharge'],
                'per_sqm'         => $area * (float)$opt['surcharge'],
                default           => (float)$opt['surcharge'],
            };
        }
    }

    $minFloor = (float)($cfg['min_order_floor'] ?? 25.0);
    $unitPrice = max($minFloor, $base + $doubleSurcharge + $finishingTotal);
    $qty = max(1, min(500, $qty));
    $rushFee = $turnaround === 'rush' ? (float)($cfg['rush_fee'] ?? 25.0) : 0.0;
    $total = round(($unitPrice * $qty) + $rushFee, 2);

    return [
        'area_sqm' => round($area, 2),
        'sides' => $sides,
        'unit_price' => round($unitPrice, 2),
        'total' => $total,
    ];
}

$action = $_GET['action'] ?? 'config';

if ($action === 'config') {
    $materials = $pdo->query('SELECT * FROM banner_materials WHERE is_active = 1 ORDER BY sort_order, id')->fetchAll();
    $finishing = $pdo->query('SELECT * FROM banner_finishing_options WHERE is_active = 1 ORDER BY group_key, sort_order, id')->fetchAll();
    echo json_encode([
        'materials' => $materials,
        'finishing' => $finishing,
        'settings'  => getSettingsMap($pdo),
    ]);
    exit;
}

if ($action === 'quote' || $action === 'order') {
    $cfg = getSettingsMap($pdo);
    $w = (float)($_POST['width_m'] ?? 0);
    $h = (float)($_POST['height_m'] ?? 0);
    $materialId = (int)($_POST['material_id'] ?? 0);
    $sides = (int)($_POST['sides'] ?? 1);
    $qty = (int)($_POST['qty'] ?? 1);
    $turnaround = ($_POST['turnaround'] ?? 'standard') === 'rush' ? 'rush' : 'standard';
    $finishingIds = json_decode((string)($_POST['finishing_ids'] ?? '[]'), true) ?: [];

    try {
        $calc = calculateAuthoritativeTotal($pdo, $cfg, $w, $h, $materialId, $sides, $finishingIds, $qty, $turnaround);
    } catch (InvalidArgumentException $e) {
        http_response_code(422);
        echo json_encode(['error' => $e->getMessage()]);
        exit;
    }

    if ($action === 'quote') {
        echo json_encode($calc);
        exit;
    }

    // Handle Artwork Upload Validation
    $artworkPath = null;
    if (!empty($_FILES['artwork']['name'])) {
        $file = $_FILES['artwork'];
        $maxBytes = ((int)($cfg['upload_max_mb'] ?? 25)) * 1024 * 1024;
        $allowedExts = array_filter(array_map('trim', explode(',', strtolower($cfg['upload_allowed_exts'] ?? 'pdf,png,jpg'))));
        $ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));

        if (!in_array($ext, $allowedExts, true)) {
            http_response_code(422);
            echo json_encode(['error' => 'Disallowed artwork format .' . $ext]);
            exit;
        }
        if ($file['size'] > $maxBytes || $file['error'] !== UPLOAD_ERR_OK) {
            http_response_code(422);
            echo json_encode(['error' => 'Artwork file exceeds maximum allowed size or failed upload.']);
            exit;
        }
        $safeName = bin2hex(random_bytes(8)) . '.' . $ext;
        $uploadDir = __DIR__ . '/uploads/artwork/';
        if (!is_dir($uploadDir)) {
            mkdir($uploadDir, 0755, true);
        }
        move_uploaded_file($file['tmp_name'], $uploadDir . $safeName);
        $artworkPath = 'uploads/artwork/' . $safeName;
    }

    $jobName = trim((string)($_POST['job_name'] ?? 'Custom Banner'));
    $guidelines = trim((string)($_POST['guidelines_text'] ?? ''));
    $shipping = ($_POST['shipping'] ?? 'ship') === 'pickup' ? 'pickup' : 'ship';
    $emailProof = (int)($_POST['email_proof'] ?? 1);

    $ins = $pdo->prepare('INSERT INTO banner_orders (job_name, width_m, height_m, area_sqm, sides, material_id, finishing_json, qty, turnaround, shipping_method, calculated_total, artwork_path, guidelines_text, email_proof) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $ins->execute([
        $jobName, $w, $h, $calc['area_sqm'], $calc['sides'], $materialId,
        json_encode($finishingIds), $qty, $turnaround, $shipping,
        $calc['total'], $artworkPath, $guidelines, $emailProof
    ]);

    echo json_encode([
        'status' => 'created',
        'order_id' => (int)$pdo->lastInsertId(),
        'quote' => $calc,
    ]);
}
