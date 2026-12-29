<?php
// Fungsi bersama: penyimpanan data dan pengiriman email Gmail.

const DATA_FILE = __DIR__ . '/data.php';
// Baris pertama membuat isi file data tidak pernah tampil bila dibuka lewat browser.
const DATA_GUARD = "<?php http_response_code(403); exit; ?>\n";

/** Baca, ubah, lalu simpan data dengan kunci file. Mengembalikan hasil $fn. */
function db(callable $fn)
{
    $f = fopen(DATA_FILE, 'c+');
    if (!$f || !flock($f, LOCK_EX)) {
        throw new RuntimeException('Folder server/ harus bisa ditulis.');
    }
    $raw = stream_get_contents($f);
    $data = json_decode(substr($raw, strlen(DATA_GUARD)), true);
    if ($raw !== '' && !is_array($data)) {
        throw new RuntimeException('File data rusak, periksa server/data.php.');
    }
    $data = ($data ?: []) + ['settings' => [], 'orders' => [], 'username' => '', 'password' => '', 'hits' => []];
    $before = json_encode($data);
    $result = $fn($data);
    $after = json_encode($data);
    if ($after !== $before) {
        rewind($f);
        ftruncate($f, 0);
        fwrite($f, DATA_GUARD . $after);
    }
    fclose($f);
    return $result;
}

function rupiah(int $n): string
{
    return 'Rp' . number_format($n, 0, ',', '.');
}

function order_text(array $o): string
{
    $lines = ["Halo, saya mau pesan ({$o['id']}):", ''];
    foreach ($o['items'] as $i) {
        $lines[] = "- [{$i['id']}] {$i['name']} | ukuran {$i['size']} | {$i['qty']}x = " . rupiah($i['price'] * $i['qty']);
    }
    array_push($lines, '', 'Total: ' . rupiah($o['total']), '', "Nama: {$o['name']}", "Telepon: {$o['phone']}", "Alamat: {$o['address']}");
    if ($o['note'] !== '') {
        $lines[] = "Catatan: {$o['note']}";
    }
    return implode("\n", $lines);
}

/** Kirim lewat SMTP Gmail memakai App Password. Mengembalikan '' bila berhasil. */
function send_gmail(array $s, string $subject, string $body): string
{
    $user = $s['gmail'] ?? '';
    $pass = $s['app_password'] ?? '';
    $to = ($s['email_to'] ?? '') ?: $user;
    if (!filter_var($user, FILTER_VALIDATE_EMAIL) || !filter_var($to, FILTER_VALIDATE_EMAIL) || $pass === '') {
        return 'Gmail belum diatur';
    }
    $sock = @stream_socket_client(getenv('SMTP_HOST') ?: 'ssl://smtp.gmail.com:465', $no, $err, 8);
    if (!$sock) {
        return "Tidak bisa terhubung ke Gmail: $err";
    }
    stream_set_timeout($sock, 8);
    $talk = function (?string $cmd, string $expect) use ($sock): void {
        if ($cmd !== null) {
            fwrite($sock, $cmd . "\r\n");
        }
        do {
            $line = fgets($sock, 1024);
        } while ($line !== false && isset($line[3]) && $line[3] === '-');
        if ($line === false || !str_starts_with($line, $expect)) {
            throw new RuntimeException(trim((string) $line) ?: 'tidak ada balasan');
        }
    };
    try {
        $talk(null, '220');
        $talk('EHLO localhost', '250');
        $talk('AUTH LOGIN', '334');
        $talk(base64_encode($user), '334');
        $talk(base64_encode($pass), '235');
        $talk("MAIL FROM:<$user>", '250');
        $talk("RCPT TO:<$to>", '250');
        $talk('DATA', '354');
        $msg = implode("\r\n", [
            "From: Toko Si Kecil <$user>",
            "To: <$to>",
            'Subject: =?UTF-8?B?' . base64_encode($subject) . '?=',
            'Date: ' . date('r'),
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: base64',
            '',
            chunk_split(base64_encode($body)),
        ]);
        $talk($msg . "\r\n.", '250');
        fwrite($sock, "QUIT\r\n");
        return '';
    } catch (RuntimeException $e) {
        return 'Gmail menolak: ' . $e->getMessage();
    } finally {
        fclose($sock);
    }
}
