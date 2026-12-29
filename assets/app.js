const $ = s => document.querySelector(s);
const rupiah = n => 'Rp' + n.toLocaleString('id-ID');
const icon = (id, cls = '') => `<svg class="ico ${cls}"><use href="#i-${id}"/></svg>`;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* mode privat */ } },
};
const photos = p => p.photos ?? [1, 2, 3, 4].map(i => `assets/img/${p.id}-${i}.webp`);

const products = await (await fetch('assets/products.json', { cache: 'no-cache' })).json();
const byId = id => products.find(p => p.id === id);
let cart = store.get('cart', []).filter(i => byId(i.id));
let favs = new Set(store.get('favs', []));
let filter = 'semua';

/* ---------- Carousel utama ---------- */
const track = $('#track');
const tagline = ['Koleksi baru', 'Manis dipakai harian', 'Adem untuk bermain'];
track.innerHTML = products.map((p, i) => `
  <article class="slide" data-id="${p.id}">
    <div><small>${tagline[i % tagline.length]}</small><h2>${esc(p.name)}</h2><p>${esc(p.desc)}</p>
    <button class="btn" data-open="foto">${icon('bag')} Lihat ${rupiah(p.price)}</button>
    <button class="btn ghost" data-open="3d">${icon('cube')} Coba 3D</button></div>
    <img src="${photos(p)[0]}" alt="${esc(p.name)}">
  </article>`).join('');
$('#heroDots').innerHTML = products.map((_, i) => `<button aria-label="Slide ${i + 1}"></button>`).join('');
let slide = 0, hold = 0;
const go = i => track.scrollTo({ left: (i + products.length) % products.length * track.clientWidth, behavior: 'smooth' });
const markDot = () => {
  slide = Math.round(track.scrollLeft / track.clientWidth);
  [...$('#heroDots').children].forEach((d, i) => d.classList.toggle('on', i === slide));
};
track.addEventListener('scroll', markDot, { passive: true });
$('#prev').onclick = () => { hold = 2; go(slide - 1); };
$('#next').onclick = () => { hold = 2; go(slide + 1); };
$('#heroDots').onclick = e => { const i = [...e.currentTarget.children].indexOf(e.target); if (i >= 0) { hold = 2; go(i); } };
track.addEventListener('pointerdown', () => { hold = 2; });
setInterval(() => { if (hold) hold--; else if (!document.hidden && !document.querySelector('dialog[open]')) go(slide + 1); }, 5000);
markDot();

/* ---------- Kartu produk: foto berganti tiap 15 detik ---------- */
$('#grid').innerHTML = products.map(p => `
  <article class="item" data-id="${p.id}">
    <div class="shot" data-open="foto">
      ${photos(p).map((src, i) => `<img src="${src}" alt="${i ? '' : esc(p.name)}" loading="lazy" class="${i ? '' : 'on'}">`).join('')}
      <div class="dots">${photos(p).map((_, i) => `<button aria-label="Foto ${i + 1}" class="${i ? '' : 'on'}"></button>`).join('')}</div>
    </div>
    <button class="btn icon fav" aria-label="Favorit">${icon('heart')}</button>
    <div class="meta">
      <small>${p.id}</small><h3 data-open="foto">${esc(p.name)}</h3><p class="price">${rupiah(p.price)}</p>
      <div class="row">
        <button class="btn" data-open="foto">${icon('plus')} Katalog</button>
        <button class="btn ghost icon" data-open="3d" aria-label="Lihat 3D">${icon('cube')}</button>
        <button class="btn ghost icon" data-open="video" aria-label="Lihat video">${icon('video')}</button>
      </div>
    </div>
  </article>`).join('');

function showPhoto(card, n) {
  const imgs = card.querySelectorAll('.shot img');
  const i = n % imgs.length;
  imgs.forEach((m, k) => m.classList.toggle('on', k === i));
  card.querySelectorAll('.dots button').forEach((d, k) => d.classList.toggle('on', k === i));
  card.dataset.n = i;
}
setInterval(() => document.querySelectorAll('.item').forEach(c => showPhoto(c, +(c.dataset.n || 0) + 1)), 15000);

function applyFilter() {
  const q = $('#search').value.trim().toLowerCase();
  let shown = 0;
  document.querySelectorAll('.item').forEach(c => {
    const p = byId(c.dataset.id);
    const ok = (filter === 'semua' || (filter === 'favorit' ? favs.has(p.id) : p.category === filter))
      && (!q || `${p.id} ${p.name} ${p.desc}`.toLowerCase().includes(q));
    c.hidden = !ok; shown += ok;
    c.querySelector('.fav').classList.toggle('on', favs.has(p.id));
  });
  $('#empty').hidden = shown > 0;
}
$('#filters').onclick = e => {
  const b = e.target.closest('[data-f]');
  if (!b) return;
  filter = b.dataset.f;
  $('#filters').querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === b));
  applyFilter();
};
$('#search').oninput = applyFilter;

document.querySelector('main').addEventListener('click', e => {
  const card = e.target.closest('[data-id]');
  if (!card) return;
  const dot = e.target.closest('.dots button');
  if (dot) return showPhoto(card, [...dot.parentNode.children].indexOf(dot));
  if (e.target.closest('.fav')) {
    favs.has(card.dataset.id) ? favs.delete(card.dataset.id) : favs.add(card.dataset.id);
    store.set('favs', [...favs]); return applyFilter();
  }
  const open = e.target.closest('[data-open]');
  if (open) openProduct(byId(card.dataset.id), open.dataset.open);
});

/* ---------- Cari ukuran ---------- */
const sizeFor = age => age < 2 ? 0 : age < 3 ? 1 : age < 4 ? 2 : age < 5 ? 3 : 4;
const age = $('#age');
age.value = store.get('age', 3);
const showAge = () => { $('#ageOut').textContent = `${age.value} tahun → ukuran ${products[0].sizes[sizeFor(+age.value)]}`; store.set('age', age.value); };
age.oninput = showAge; showAge();

/* ---------- Detail produk: foto / 3D / video ---------- */
const dlg = $('#product'), canvas = $('#pCanvas'), video = $('#pVideo');
const ACT = { idle: 'Diam', walk: 'Jalan', run: 'Lari', jump: 'Lompat', wave: 'Dadah', spin: 'Putar', tpose: 'Pose T' };
let current, size, tab = 'foto', action = 'walk', viewer, bonesOn = false, dummyOn = false, request = 0;

$('#actions').innerHTML = Object.entries(ACT).map(([k, v]) => `<button data-a="${k}">${icon(k)}<span>${v}</span></button>`).join('')
  + `<button id="dummyBtn">${icon('idle')}<span>Manekin</span></button><button id="bonesBtn">${icon('bone')}<span>Rangka</span></button>`;

function openProduct(p, to) {
  current = p;
  size = p.sizes[sizeFor(+age.value)] ?? p.sizes[0];
  $('#pId').textContent = `Kode ${p.id}`;
  $('#pName').textContent = p.name;
  $('#pPrice').textContent = rupiah(p.price);
  $('#pDesc').textContent = p.desc;
  $('#pSizes').innerHTML = p.sizes.map(s => `<button class="chip ${s === size ? 'on' : ''}">${s}</button>`).join('');
  $('#thumbs').innerHTML = photos(p).map((s, i) => `<button class="${i ? '' : 'on'}"><img src="${s}" alt="Foto ${i + 1}"></button>`).join('');
  $('#pPhoto').src = photos(p)[0];
  $('#pPhoto').alt = p.name;
  dlg.showModal();
  setTab(to);
}

function message(text) { $('#stageMsg').textContent = text; $('#stageMsg').hidden = !text; }

async function setTab(to) {
  tab = to;
  const mine = ++request;
  dlg.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === to));
  $('#pPhoto').hidden = to !== 'foto'; canvas.hidden = to !== '3d'; video.hidden = to !== 'video';
  $('#thumbs').hidden = to !== 'foto'; $('#actions').hidden = to === 'foto';
  $('#bonesBtn').hidden = $('#dummyBtn').hidden = to !== '3d';
  viewer?.stop(); video.pause(); message('');
  if (to === 'video') playVideo();
  if (to === '3d') {
    message('Menyiapkan model 3D…');
    try {
      const studio = await import('./studio.js');
      viewer ??= studio.createViewer(canvas);
      await new Promise(r => setTimeout(r, 30)); // beri waktu teks "menyiapkan" tampil
      await viewer.load({ ...current.look, mannequin: dummyOn });
      if (mine !== request) return;
      viewer.play(action); viewer.bones(bonesOn); viewer.start(); message('');
    } catch (err) {
      console.error(err);
      if (mine === request) message('3D tidak didukung di perangkat ini. Silakan pakai tab Video.');
    }
  }
  markAction();
}
function playVideo() {
  message('');
  video.onerror = () => message('Video untuk baju ini belum tersedia. Coba tab 3D.');
  video.src = `assets/video/${current.id}-${action}.mp4`;
  video.play().catch(() => { video.controls = true; });
}
function markAction() { $('#actions').querySelectorAll('[data-a]').forEach(b => b.classList.toggle('on', b.dataset.a === action)); }

$('#actions').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'bonesBtn') { bonesOn = !bonesOn; b.classList.toggle('on', bonesOn); viewer?.bones(bonesOn); return; }
  if (b.id === 'dummyBtn') { dummyOn = !dummyOn; b.classList.toggle('on', dummyOn); setTab('3d'); return; }
  action = b.dataset.a; markAction();
  tab === 'video' ? playVideo() : viewer?.play(action);
};
dlg.querySelector('.tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); };
$('#thumbs').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  $('#pPhoto').src = b.firstChild.src;
  [...b.parentNode.children].forEach(x => x.classList.toggle('on', x === b));
};
$('#pSizes').onclick = e => {
  if (!e.target.matches('.chip')) return;
  size = e.target.textContent;
  [...e.currentTarget.children].forEach(c => c.classList.toggle('on', c === e.target));
};
dlg.addEventListener('close', () => { request++; viewer?.stop(); video.pause(); video.removeAttribute('src'); });
document.addEventListener('visibilitychange', () => {
  if (!dlg.open) return;
  if (document.hidden) { viewer?.stop(); video.pause(); }
  else if (tab === '3d') viewer?.start();
  else if (tab === 'video') video.play().catch(() => {});
});

/* ---------- Katalog & pesan ---------- */
const cartDlg = $('#cart'), form = $('#order');
function renderCart() {
  store.set('cart', cart);
  const count = cart.reduce((n, i) => n + i.qty, 0);
  $('#cartCount').textContent = count;
  $('#cartCount').hidden = !count;
  $('#cartList').innerHTML = cart.map((i, k) => {
    const p = byId(i.id);
    return `<li data-k="${k}"><img src="${photos(p)[0]}" alt="">
      <div><b>${esc(p.name)}</b><small>${p.id} · ${esc(i.size)}</small><span>${rupiah(p.price * i.qty)}</span></div>
      <div class="qty"><button data-d="-1" aria-label="Kurangi">${icon('minus', 'sm')}</button><em>${i.qty}</em><button data-d="1" aria-label="Tambah">${icon('plus', 'sm')}</button></div></li>`;
  }).join('') || '<li class="empty">Katalog masih kosong.</li>';
  $('#cartTotal').textContent = rupiah(cart.reduce((n, i) => n + byId(i.id).price * i.qty, 0));
  $('#send').disabled = !cart.length;
}
function add() {
  const found = cart.find(i => i.id === current.id && i.size === size);
  if (found) found.qty = Math.min(20, found.qty + 1); else cart.push({ id: current.id, size, qty: 1 });
  renderCart();
}
let toastTimer;
function toast(t) {
  const el = $('#toast');
  el.textContent = t; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}
$('#addBtn').onclick = () => { add(); dlg.close(); toast(`${current.name} masuk katalog`); };
$('#buyBtn').onclick = () => {
  if (!cart.some(i => i.id === current.id && i.size === size)) add();
  dlg.close(); cartDlg.showModal();
};
$('#openCart').onclick = () => cartDlg.showModal();
$('#cartList').onclick = e => {
  const b = e.target.closest('[data-d]');
  if (!b) return;
  const k = +b.closest('li').dataset.k;
  cart[k].qty = Math.min(20, cart[k].qty + +b.dataset.d);
  if (cart[k].qty < 1) cart.splice(k, 1);
  renderCart();
};
for (const d of [dlg, cartDlg]) d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });

const saved = store.get('buyer', {});
for (const k of ['name', 'phone', 'address']) form.elements[k].value = saved[k] ?? '';

form.onsubmit = async e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  const fail = (text, field) => { $('#formErr').textContent = text; form.elements[field]?.focus(); };
  if (!data.name.trim()) return fail('Isi nama dulu ya.', 'name');
  if (!/^(\+?62|0)8\d{7,11}$/.test(data.phone.replace(/[\s.-]/g, ''))) return fail('Isi nomor telepon yang benar, contoh 081234567890.', 'phone');
  if (!data.address.trim()) return fail('Isi alamat pengiriman.', 'address');
  fail('');
  $('#send').disabled = true;
  try {
    const res = await fetch('server/api.php', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, items: cart }),
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error);
    store.set('buyer', { name: data.name, phone: data.phone, address: data.address });
    cart = []; renderCart();
    location.href = out.wa;
  } catch (err) {
    fail(err.name === 'Error' ? err.message : 'Pesanan belum terkirim. Periksa koneksi lalu coba lagi.');
    $('#send').disabled = false;
  }
};

renderCart();
applyFilter();
