// Merekam video preview (MP4) dari model 3D.  Butuh: php, ffmpeg, playwright.
//   php -S 127.0.0.1:8765        (di folder proyek, terminal lain)
//   node tools/render-video.mjs [ID_PRODUK ...]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://127.0.0.1:8765';
const only = process.argv.slice(2);
const products = JSON.parse(await readFile(new URL('../assets/products.json', import.meta.url)))
  .filter(p => !only.length || only.includes(p.id));
const FPS = 24, W = 432, H = 540;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('pageerror', e => { console.error(e); process.exit(1); });
await page.goto(`${base}/assets/three.LICENSE.txt`);
await page.setContent(`<canvas style="width:${W}px;height:${H}px"></canvas>`);
await page.evaluate(async () => {
  const m = await import('/assets/studio.js');
  window.studio = m;
  window.viewer = m.createViewer(document.querySelector('canvas'), { interactive: false });
});
const actions = await page.evaluate(() => window.studio.ACTIONS);

for (const p of products) {
  await page.evaluate(look => window.viewer.load({ ...look, texture: look.texture && '/' + look.texture, photo: look.photo && '/' + look.photo }), p.look);
  for (const [name, { period }] of Object.entries(actions)) {
    const loops = period < 1 ? 2 : 1;
    const frames = Math.round(period * loops * FPS);
    const out = `assets/video/${p.id}-${name}.mp4`;
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', FPS, '-i', '-',
      '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-crf', '27', '-movflags', '+faststart', out],
      { stdio: ['pipe', 'inherit', 'inherit'] });
    await page.evaluate(a => window.viewer.play(a), name);
    for (let i = 0; i < frames; i++) {
      const url = await page.evaluate(t => { window.viewer.renderAt(t); return document.querySelector('canvas').toDataURL('image/png'); },
        i / frames * period * loops);
      ff.stdin.write(Buffer.from(url.split(',')[1], 'base64'));
    }
    ff.stdin.end();
    await new Promise((ok, fail) => ff.on('close', c => (c ? fail(new Error('ffmpeg gagal')) : ok())));
    console.log('ok', out);
  }
}
await browser.close();
