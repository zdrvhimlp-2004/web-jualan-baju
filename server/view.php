<?php if (!isset($csrf)) { http_response_code(403); exit; } ?>
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Admin — Si Kecil</title>
  <link rel="stylesheet" href="admin.css">
</head>
<body>
<?php $token = '<input type="hidden" name="csrf" value="' . e($csrf) . '">'; ?>

<?php if (!$logged): ?>
  <form method="post" class="box login">
    <?= $token ?>
    <h1>Admin Si Kecil</h1>
    <?php if ($flash): ?><p class="flash"><?= e($flash) ?></p><?php endif ?>
    <?php if (!$hasAccount): ?>
      <p>Pertama kali dibuka: buat username dan kata sandi admin.</p>
      <input type="hidden" name="act" value="setup">
      <label>Username baru<input name="username" minlength="3" maxlength="30" required autofocus autocomplete="username"></label>
      <label>Kata sandi baru<input name="password" type="password" minlength="8" required autocomplete="new-password"></label>
      <button>Buat akun</button>
    <?php else: ?>
      <input type="hidden" name="act" value="login">
      <label>Username<input name="username" required autofocus autocomplete="username"></label>
      <label>Kata sandi<input name="password" type="password" required autocomplete="current-password"></label>
      <button>Masuk</button>
    <?php endif ?>
  </form>

<?php else: ?>
  <header>
    <b>Admin Si Kecil</b>
    <nav>
      <?php foreach (['pesanan' => 'Pesanan', 'pelanggan' => 'Pelanggan', 'pengaturan' => 'Pengaturan'] as $k => $label): ?>
        <a href="?tab=<?= $k ?>" class="<?= $tab === $k ? 'on' : '' ?>"><?= $label ?></a>
      <?php endforeach ?>
    </nav>
    <form method="post"><?= $token ?><input type="hidden" name="act" value="logout"><button class="ghost">Keluar</button></form>
  </header>
  <main>
    <?php if ($flash): ?><p class="flash"><?= e($flash) ?></p><?php endif ?>

    <?php if (empty($data['settings']['wa'])): ?>
      <p class="flash warn">Nomor WhatsApp toko belum diisi, pembeli belum bisa memesan. Isi di tab Pengaturan.</p>
    <?php endif ?>

    <?php if ($tab === 'pesanan'): ?>
      <div class="stats">
        <div class="box"><span>Total pesanan</span><b><?= count($data['orders']) ?></b></div>
        <div class="box"><span>Pesanan baru</span><b><?= count(array_filter($data['orders'], fn($o) => $o['status'] === 'Baru')) ?></b></div>
        <div class="box"><span>Omzet (selesai)</span><b><?= rupiah(array_sum(array_column(array_filter($data['orders'], fn($o) => $o['status'] === 'Selesai'), 'total'))) ?></b></div>
      </div>
      <?php if (!$data['orders']): ?><p class="box">Belum ada pesanan.</p><?php endif ?>
      <?php foreach ($data['orders'] as $o): ?>
        <article class="box order">
          <div class="head"><b><?= e($o['id']) ?></b><span><?= e($o['time']) ?></span><em><?= e($o['status']) ?></em></div>
          <p><b><?= e($o['name']) ?></b> · <a href="https://wa.me/<?= e($o['phone']) ?>" target="_blank" rel="noopener"><?= e($o['phone']) ?></a><br><?= e($o['address']) ?></p>
          <ul>
            <?php foreach ($o['items'] as $i): ?>
              <li>[<?= e($i['id']) ?>] <?= e($i['name']) ?> — <?= e($i['size']) ?> × <?= (int) $i['qty'] ?></li>
            <?php endforeach ?>
          </ul>
          <?php if ($o['note'] !== ''): ?><p>Catatan: <?= e($o['note']) ?></p><?php endif ?>
          <p><b><?= rupiah($o['total']) ?></b> <small>· Email: <?= e($o['email']) ?></small></p>
          <div class="tools">
            <form method="post">
              <?= $token ?><input type="hidden" name="act" value="status"><input type="hidden" name="id" value="<?= e($o['id']) ?>">
              <select name="status" aria-label="Status">
                <?php foreach (STATUSES as $s): ?><option <?= $s === $o['status'] ? 'selected' : '' ?>><?= $s ?></option><?php endforeach ?>
              </select>
              <button>Simpan</button>
            </form>
            <details>
              <summary>Hapus</summary>
              <form method="post">
                <?= $token ?><input type="hidden" name="act" value="delete"><input type="hidden" name="id" value="<?= e($o['id']) ?>">
                <button class="danger">Ya, hapus permanen</button>
              </form>
            </details>
          </div>
        </article>
      <?php endforeach ?>

    <?php elseif ($tab === 'pelanggan'): ?>
      <p><a class="btn" href="?export=1">Unduh CSV</a></p>
      <div class="box scroll">
        <table>
          <tr><th>Nama</th><th>Telepon</th><th>Alamat</th><th>Pesanan</th><th>Total belanja</th><th>Terakhir</th></tr>
          <?php foreach ($customers as $c): ?>
            <tr><td><?= e($c['name']) ?></td><td><?= e($c['phone']) ?></td><td><?= e($c['address']) ?></td><td><?= $c['count'] ?></td><td><?= rupiah($c['total']) ?></td><td><?= e($c['last']) ?></td></tr>
          <?php endforeach ?>
          <?php if (!$customers): ?><tr><td colspan="6">Belum ada pelanggan.</td></tr><?php endif ?>
        </table>
      </div>

    <?php else: $s = $data['settings']; ?>
      <form method="post" class="box">
        <?= $token ?><input type="hidden" name="act" value="settings">
        <h2>Toko</h2>
        <label>Nomor WhatsApp toko (tujuan pesanan)<input name="wa" inputmode="tel" value="<?= e($s['wa'] ?? '') ?>" placeholder="62812xxxxxxx"></label>
        <label>Gmail pengirim<input name="gmail" type="email" value="<?= e($s['gmail'] ?? '') ?>"></label>
        <label>App Password Gmail<input name="app_password" type="password" autocomplete="new-password" placeholder="<?= empty($s['app_password']) ? '16 huruf dari Google' : 'Sudah tersimpan — kosongkan jika tidak diganti' ?>"></label>
        <label>Kirim data pesanan ke (kosong = Gmail pengirim)<input name="email_to" type="email" value="<?= e($s['email_to'] ?? '') ?>"></label>
        <button>Simpan</button>
      </form>
      <form method="post" class="box">
        <?= $token ?><input type="hidden" name="act" value="test">
        <p>App Password dibuat di akun Google: Keamanan → Verifikasi 2 langkah → Sandi aplikasi.</p>
        <button class="ghost">Kirim email tes</button>
      </form>
      <form method="post" class="box">
        <?= $token ?><input type="hidden" name="act" value="account">
        <h2>Akun admin</h2>
        <label>Username<input name="username" value="<?= e($data['username']) ?>" minlength="3" maxlength="30" required autocomplete="username"></label>
        <label>Kata sandi lama<input name="old_password" type="password" required autocomplete="current-password"></label>
        <label>Kata sandi baru (kosongkan jika tidak diganti)<input name="password" type="password" minlength="8" autocomplete="new-password"></label>
        <button>Simpan akun</button>
      </form>
    <?php endif ?>
  </main>
<?php endif ?>
</body>
</html>
