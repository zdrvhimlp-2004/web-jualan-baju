# Si Kecil — Toko Baju Anak

Web jualan baju anak: katalog, preview 3D dan video, pesan lewat WhatsApp, data pesanan dikirim ke Gmail, dan halaman admin.

## Menjalankan di komputer

Butuh PHP 8.1 atau lebih baru (ekstensi `mbstring` dan `openssl`). Dari folder proyek:

```bash
php -S localhost:8000
```

- Toko: <http://localhost:8000>
- Admin: <http://localhost:8000/server/>

Membuka `index.html` langsung (klik dua kali) tidak akan jalan, harus lewat server.

## Pengaturan pertama (wajib)

1. Buka `/server/` **segera setelah web diunggah**. Siapa pun yang pertama membukanya bisa membuat akun admin.
2. Buat username dan kata sandi (minimal 8 karakter), lalu masuk. Keduanya bisa diganti di tab **Pengaturan**.
3. Di tab **Pengaturan**, isi:
   - **Nomor WhatsApp toko**. Tanpa ini pembeli belum bisa memesan.
   - **Gmail pengirim** dan **App Password** (Akun Google → Keamanan → Verifikasi 2 langkah → Sandi aplikasi). Bukan kata sandi Gmail biasa.
   - **Kirim data pesanan ke**, boleh dikosongkan.
4. Klik **Kirim email tes**.

## Alur pembeli

Pilih baju → pilih ukuran → tambah ke katalog → isi nama, **nomor telepon (wajib)**, alamat → pesanan disimpan dan dikirim ke Gmail → diarahkan ke WhatsApp toko dengan teks berisi kode pesanan, kode baju, ukuran, jumlah, total, dan data pembeli.

Bila email gagal, pesanan tetap tersimpan dan penyebabnya tampil di kartu pesanan admin.

## Fitur

- Carousel di halaman utama; foto tiap kartu berganti setiap 15 detik.
- Preview **3D** (putar dengan jari, cubit untuk zoom): Diam, Jalan, Lari, Lompat, Dadah, Putar, Pose T, mode Manekin, dan tampilan Rangka.
- Preview **Video** (MP4 kecil) untuk HP yang berat menjalankan 3D.
- Cari ukuran berdasarkan usia, favorit, filter, pencarian.
- Admin: pesanan dan statusnya, rekap pelanggan, unduh CSV, pengaturan Gmail dan WhatsApp.

## Susunan folder

```
index.html          halaman toko
assets/
  style.css  app.js   tampilan dan logika toko
  model.js            bentuk karakter low-poly
  studio.js           rangka dan animasi
  garment.js          bentuk baju dari foto produk
  products.json       daftar produk dan harga
  img/  video/        foto dan video preview
  three.min.js        pustaka 3D (lisensi MIT)
server/
  index.php  view.php  admin.css   halaman admin
  api.php                          penerima pesanan
  lib.php                          penyimpanan dan email
tools/render-video.mjs             pembuat video preview
```

## Menambah atau mengubah baju

1. Edit `assets/products.json`. Harga di sini yang dipakai server. **Harga yang ada sekarang hanya contoh.**
2. Taruh 4 foto di `assets/img/` dengan nama `KODE-1.webp` sampai `KODE-4.webp` (jumlah lain bisa lewat `"photos": [...]`).
3. Untuk baju 3D: taruh foto depan baju (latar putih) sebagai `KODE-baju.webp` untuk `look.photo`, dan potongan kain persegi `KODE-kain.webp` untuk `look.texture` (dipakai di belakang dan lengan).
   `look.cut` berisi ukuran dalam piksel foto: `rows` (tepi kiri-kanan badan baju), lengan, kancing, kerah, saku, renda, pita. Salin dari produk yang modelnya mirip lalu sesuaikan. Tanpa `look.cut`, baju hanya diberi motif kain.
   - `model`: `boy` atau `girl`
   - `top`: `shirt`, `puff`, atau `flutter`
4. Buat videonya (butuh Node, Playwright, ffmpeg). Jalankan `php -S 127.0.0.1:8765`, lalu di terminal lain:

```bash
node tools/render-video.mjs BJ004
```

## Karakter 3D

Low-poly, polos tanpa wajah, kulit sawo terang dan rambut hitam, dibuat dari kode. Rangkanya 27 joint: 7 di tubuh (pinggul sampai kepala), 5 di tiap lengan, dan 5 di tiap kaki.

Bentuk baju di 3D adalah perkiraan memakai motif dari foto, bukan replika jahitan. Foto produk tetap acuan utama.

## Catatan hosting dan keamanan

- Perlu hosting yang menjalankan PHP. Hosting statis (misalnya GitHub Pages) tidak bisa menerima pesanan.
- Pakai **HTTPS**.
- Folder `server/` harus bisa ditulis oleh PHP.
- Data pelanggan dan App Password tersimpan di `server/data.php`. File ini tidak tampil di browser selama PHP aktif. Jangan unggah ke Git (sudah ada di `.gitignore`) dan cadangkan secara berkala.
- Lupa username atau kata sandi: di `server/data.php`, ubah nilai `"password"` menjadi `""`, lalu buka `/server/` lagi.
