<?php
// Endpoint publik: menerima pesanan, menyimpan, kirim email, balas tautan WhatsApp.
require __DIR__ . '/lib.php';
header('Content-Type: application/json; charset=utf-8');

function reply(int $code, array $body): never
{
    http_response_code($code);
    echo json_encode($body);
    exit;
}

// Hanya JSON: form dari situs lain tidak bisa mengirim tipe ini tanpa izin CORS.
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) {
    reply(405, ['ok' => false, 'error' => 'Permintaan tidak valid.']);
}
$in = json_decode(file_get_contents('php://input', false, null, 0, 20000), true);
if (!is_array($in) || !empty($in['website'])) {
    reply(400, ['ok' => false, 'error' => 'Data tidak valid.']);
}

function field(array $in, string $key, int $max): string
{
    $v = is_string($in[$key] ?? null) ? $in[$key] : '';
    return mb_substr(trim(preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $v) ?? ''), 0, $max);
}

$name = field($in, 'name', 80);
$address = field($in, 'address', 300);
$note = field($in, 'note', 200);
$phone = preg_replace('/^0/', '62', preg_replace('/[\s.+-]/', '', field($in, 'phone', 20)));
if ($name === '' || $address === '') {
    reply(422, ['ok' => false, 'error' => 'Nama dan alamat wajib diisi.']);
}
if (!preg_match('/^628\d{7,11}$/', $phone)) {
    reply(422, ['ok' => false, 'error' => 'Nomor telepon tidak valid.']);
}

// Harga dan nama diambil dari katalog di server, bukan dari browser.
$catalog = array_column(json_decode(file_get_contents(__DIR__ . '/../assets/products.json'), true), null, 'id');
$items = [];
$total = 0;
foreach (array_slice((array) ($in['items'] ?? []), 0, 30) as $i) {
    $p = is_string($i['id'] ?? null) ? ($catalog[$i['id']] ?? null) : null;
    $qty = (int) ($i['qty'] ?? 0);
    if (!$p || !in_array($i['size'] ?? '', $p['sizes'], true) || $qty < 1 || $qty > 20) {
        reply(422, ['ok' => false, 'error' => 'Ada barang di katalog yang tidak valid. Hapus lalu tambahkan lagi.']);
    }
    $items[] = ['id' => $p['id'], 'name' => $p['name'], 'size' => $i['size'], 'qty' => $qty, 'price' => $p['price']];
    $total += $p['price'] * $qty;
}
if (!$items) {
    reply(422, ['ok' => false, 'error' => 'Katalog masih kosong.']);
}

date_default_timezone_set('Asia/Jakarta');
$order = [
    'id' => 'SK' . date('ymd') . '-' . strtoupper(bin2hex(random_bytes(3))),
    'time' => date('Y-m-d H:i'), 'name' => $name, 'phone' => $phone, 'address' => $address,
    'note' => $note, 'items' => $items, 'total' => $total, 'status' => 'Baru', 'email' => 'menunggu',
];

try {
    [$error, $settings] = db(function (array &$d) use ($order) {
        if (empty($d['settings']['wa'])) {
            return ['Toko belum mengatur nomor WhatsApp.', null];
        }
        $now = time();
        $who = hash('sha256', $_SERVER['REMOTE_ADDR'] ?? '');
        $d['hits'] = array_values(array_filter($d['hits'], fn($h) => $h[1] > $now - 600));
        if (count(array_filter($d['hits'], fn($h) => $h[0] === $who)) >= 5) {
            return ['Terlalu banyak pesanan. Coba lagi beberapa menit.', null];
        }
        $d['hits'][] = [$who, $now];
        array_unshift($d['orders'], $order);
        return ['', $d['settings']];
    });
    if ($error !== '') {
        reply(429, ['ok' => false, 'error' => $error]);
    }

    $text = order_text($order);
    $mail = send_gmail($settings, "Pesanan baru {$order['id']} - $name", $text);
    db(function (array &$d) use ($order, $mail) {
        foreach ($d['orders'] as &$o) {
            if ($o['id'] === $order['id']) {
                $o['email'] = $mail ?: 'terkirim';
            }
        }
    });
} catch (RuntimeException $e) {
    error_log($e->getMessage());
    reply(500, ['ok' => false, 'error' => 'Server toko sedang bermasalah.']);
}

reply(200, ['ok' => true, 'id' => $order['id'], 'wa' => "https://wa.me/{$settings['wa']}?text=" . rawurlencode($text)]);
