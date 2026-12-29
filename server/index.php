<?php
// Halaman admin (logika). Tampilan ada di view.php.
require __DIR__ . '/lib.php';

session_set_cookie_params([
    'httponly' => true, 'samesite' => 'Strict',
    'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
]);
session_start();
date_default_timezone_set('Asia/Jakarta');
header('X-Frame-Options: DENY');
header('Cache-Control: no-store');
header("Content-Security-Policy: default-src 'self'");

const STATUSES = ['Baru', 'Diproses', 'Dikirim', 'Selesai', 'Batal'];
const KODE_FILE = __DIR__ . '/kode-setup.php';

function e($v): string
{
    return htmlspecialchars((string) $v, ENT_QUOTES, 'UTF-8');
}

function back(string $tab, string $msg = ''): never
{
    $_SESSION['flash'] = $msg;
    header('Location: ?tab=' . $tab);
    exit;
}

$csrf = $_SESSION['csrf'] ??= bin2hex(random_bytes(16));
$hasPassword = db(function (array &$d) {
    if ($d['password'] !== '') {
        return true;
    }
    // Pemasangan pertama: hanya pemilik file server yang bisa membaca kode ini.
    if ($d['setup'] === '' || !is_file(KODE_FILE)) {
        $d['setup'] = bin2hex(random_bytes(4));
        file_put_contents(KODE_FILE, "<?php exit; // KODE SETUP: {$d['setup']}\n");
    }
    return false;
});
$logged = !empty($_SESSION['admin']);

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!hash_equals($csrf, (string) ($_POST['csrf'] ?? ''))) {
        back('pesanan', 'Sesi kedaluwarsa, coba lagi.');
    }
    $act = $_POST['act'] ?? '';
    $pass = (string) ($_POST['password'] ?? '');

    if ($act === 'setup' && !$hasPassword) {
        $msg = db(function (array &$d) use ($pass) {
            if ($d['password'] !== '') {
                return 'Kata sandi sudah dibuat.';
            }
            if (!hash_equals($d['setup'], trim((string) ($_POST['kode'] ?? '')))) {
                return 'Kode setup salah.';
            }
            if (strlen($pass) < 8) {
                return 'Kata sandi minimal 8 karakter.';
            }
            $d['password'] = password_hash($pass, PASSWORD_DEFAULT);
            $d['setup'] = '';
            @unlink(KODE_FILE);
            return 'Kata sandi dibuat, silakan masuk.';
        });
        back('pesanan', $msg);
    }

    if ($act === 'login') {
        // Maksimal 8 percobaan gagal per 15 menit untuk tiap alamat IP.
        $msg = db(function (array &$d) use ($pass) {
            $now = time();
            $who = 'login:' . hash('sha256', $_SERVER['REMOTE_ADDR'] ?? '');
            $d['hits'] = array_values(array_filter($d['hits'], fn($h) => $h[1] > $now - 900));
            if (count(array_filter($d['hits'], fn($h) => $h[0] === $who)) >= 8) {
                return 'Terlalu banyak percobaan. Tunggu 15 menit.';
            }
            if ($d['password'] === '' || !password_verify($pass, $d['password'])) {
                $d['hits'][] = [$who, $now];
                return 'Kata sandi salah.';
            }
            return '';
        });
        if ($msg === '') {
            session_regenerate_id(true);
            $_SESSION['admin'] = true;
        }
        back('pesanan', $msg);
    }

    if (!$logged) {
        back('pesanan');
    }

    if ($act === 'logout') {
        session_destroy();
        header('Location: ./');
        exit;
    }
    if ($act === 'status' && in_array($_POST['status'] ?? '', STATUSES, true)) {
        db(function (array &$d) {
            foreach ($d['orders'] as &$o) {
                if ($o['id'] === ($_POST['id'] ?? '')) {
                    $o['status'] = $_POST['status'];
                }
            }
        });
        back('pesanan', 'Status diperbarui.');
    }
    if ($act === 'delete') {
        db(function (array &$d) {
            $d['orders'] = array_values(array_filter($d['orders'], fn($o) => $o['id'] !== ($_POST['id'] ?? '')));
        });
        back('pesanan', 'Pesanan dihapus.');
    }
    if ($act === 'settings') {
        $wa = preg_replace('/^0/', '62', preg_replace('/\D/', '', (string) ($_POST['wa'] ?? '')));
        $gmail = trim((string) ($_POST['gmail'] ?? ''));
        $to = trim((string) ($_POST['email_to'] ?? ''));
        $app = preg_replace('/\s/', '', (string) ($_POST['app_password'] ?? ''));
        if ($wa !== '' && !preg_match('/^62\d{8,13}$/', $wa)) {
            back('pengaturan', 'Nomor WhatsApp tidak valid.');
        }
        foreach ([$gmail, $to] as $mail) {
            if ($mail !== '' && !filter_var($mail, FILTER_VALIDATE_EMAIL)) {
                back('pengaturan', 'Alamat email tidak valid.');
            }
        }
        db(function (array &$d) use ($wa, $gmail, $to, $app) {
            $keep = $app === '' ? ($d['settings']['app_password'] ?? '') : $app;
            $d['settings'] = ['wa' => $wa, 'gmail' => $gmail, 'email_to' => $to, 'app_password' => $keep];
        });
        back('pengaturan', 'Pengaturan disimpan.');
    }
    if ($act === 'test') {
        $s = db(fn(array &$d) => $d['settings']);
        $err = send_gmail($s, 'Tes email toko', 'Kalau email ini masuk, pengaturan Gmail sudah benar.');
        back('pengaturan', $err ?: 'Email tes terkirim.');
    }
    if ($act === 'password') {
        if (strlen($pass) < 8) {
            back('pengaturan', 'Kata sandi minimal 8 karakter.');
        }
        db(function (array &$d) use ($pass) {
            $d['password'] = password_hash($pass, PASSWORD_DEFAULT);
        });
        back('pengaturan', 'Kata sandi diganti.');
    }
    back('pesanan');
}

$data = $logged ? db(fn(array &$d) => ['orders' => $d['orders'], 'settings' => $d['settings']]) : null;

// Rekap pelanggan per nomor telepon.
$customers = [];
foreach ($data['orders'] ?? [] as $o) {
    $c = &$customers[$o['phone']];
    $c ??= ['name' => $o['name'], 'phone' => $o['phone'], 'address' => $o['address'], 'count' => 0, 'total' => 0, 'last' => $o['time']];
    $c['count']++;
    $c['total'] += $o['status'] === 'Batal' ? 0 : $o['total'];
    unset($c);
}

if ($logged && isset($_GET['export'])) {
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="pelanggan-' . date('Ymd') . '.csv"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF");
    fputcsv($out, ['Nama', 'Telepon', 'Alamat', 'Jumlah pesanan', 'Total belanja', 'Terakhir'], ',', '"', '');
    foreach ($customers as $c) {
        // Awalan kutip mencegah isian pembeli dijalankan sebagai rumus di Excel.
        fputcsv($out, array_map(fn($v) => preg_match('/^[=+\-@]/', (string) $v) ? "'$v" : $v, array_values($c)), ',', '"', '');
    }
    exit;
}

$tab = in_array($_GET['tab'] ?? '', ['pelanggan', 'pengaturan'], true) ? $_GET['tab'] : 'pesanan';
$flash = $_SESSION['flash'] ?? '';
unset($_SESSION['flash']);
require __DIR__ . '/view.php';
