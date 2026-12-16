// node tests/duration.cjs （可选 BROWSER_CHANNEL=chrome）
// 手机触屏选取 30 秒。只在浏览器内合成 65 秒的编号画面，不依赖本机素材。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function syntheticClip(page) {
  const bytes = await page.evaluate(async () => {
    const B = window.Mediabunny;
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 180;
    const ctx = canvas.getContext('2d', { alpha: false });
    const target = new B.BufferTarget();
    const out = new B.Output({ target, format: new B.Mp4OutputFormat() });
    const video = new B.CanvasSource(canvas, { codec: 'avc', bitrate: 300000 });
    out.addVideoTrack(video, { frameRate: 2 });
    await out.start();
    for (let id = 0; id < 130; id++) {
      // 将源帧序号写成 8 个黑白条，回读成片时能识别选错位置但时长相同的情况。
      for (let bit = 0; bit < 8; bit++) {
        ctx.fillStyle = id & (1 << bit) ? '#fff' : '#000';
        ctx.fillRect(bit * 40, 0, 40, 180);
      }
      await video.add(id / 2, .5);
    }
    await out.finalize();
    return Array.from(new Uint8Array(target.buffer));
  });
  return { name: '65秒.mp4', mimeType: 'video/mp4', buffer: Buffer.from(bytes) };
}

async function verifyDownload(page, download) {
  assert.equal(await download.failure(), null);
  assert.match(download.suggestedFilename(), /\.mp4$/i);
  const encoded = fs.readFileSync(await download.path()).toString('base64');
  const result = await page.evaluate(async base64 => {
    const B = window.Mediabunny;
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const input = new B.Input({ source: new B.BlobSource(new Blob([bytes])), formats: B.ALL_FORMATS });
    try {
      const video = await input.getPrimaryVideoTrack();
      const ids = [];
      for await (const { canvas } of new B.CanvasSink(video).canvases()) {
        const row = canvas.getContext('2d').getImageData(0, 90, 320, 1).data;
        let n = 0;
        for (let bit = 0; bit < 8; bit++) if (row[4 * (20 + bit * 40)] > 128) n |= 1 << bit;
        ids.push(n);
      }
      return { mp4: await input.getFormat() === B.MP4, seconds: await video.computeDuration(), ids };
    } finally { input.dispose(); }
  }, encoded);
  assert.ok(result.mp4);
  assert.ok(Math.abs(result.seconds - 30) < .001);
  assert.deepEqual(result.ids, Array.from({length:60}, (_, i) => i + 10));
}

async function run() {
  const channel = process.env.BROWSER_CHANNEL || 'msedge';
  const browser = await chromium.launch({ channel, headless: true, chromiumSandbox: true });
  const page = await browser.newPage({
    offline: true, serviceWorkers: 'block', viewport: { width: 390, height: 844 },
    hasTouch: true, isMobile: true, acceptDownloads: true
  });
  page.setDefaultTimeout(10000);
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/^https?:/i.test(r.url())) requests.push(r.url()); });
  const el = s => page.locator(s);
  const tap = s => el(s).tap();
  const text = s => el(s).innerText();
  const at = t => page.waitForFunction(time => {
    const v = document.querySelector('#screen video');
    return v.paused && !v.seeking && v.readyState >= 2 && Math.abs(v.currentTime - time) < .001
      && Math.abs(Number(document.querySelector('#slider').value) - time) < .001;
  }, t);
  const startAt = async t => {
    await tap('#clock'); await el('#goto').fill(String(t)); await tap('#setTime');
    await at(t); await tap('#in');
  };
  const range = async (start, end, pos) => {
    await at(pos);
    assert.equal(await text('#in small'), start);
    assert.equal(await text('#out small'), end);
  };
  try {
    console.log(channel, browser.version());
    await page.goto(pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href);
    const file = await syntheticClip(page);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tap('#files')]);
    await chooser.setFiles(file);
    await at(0);
    assert.equal(await text('.tile span'), '01:05.0');
    await startAt(5);
    await tap('[data-length="30"]');
    await range('00:05.000', '00:35.000', 35);
    assert.equal(await text('#selectedTime'), '已选 30 秒');
    assert.equal(await el('[data-length="30"]').getAttribute('aria-pressed'), 'true');
    await tap('#keep');
    assert.equal(await text('.tile span'), '00:30.0');
    await tap('#export');
    await el('#saveFilm').waitFor({ timeout: 60000 });
    const [download] = await Promise.all([page.waitForEvent('download'), tap('#saveFilm')]);
    await verifyDownload(page, download);
    await tap('#back'); await tap('#undo');
    await range('00:05.000', '00:35.000', 35);
    assert.equal(await text('.tile span'), '01:05.0');
    console.log('5 秒开头选 30 秒、保留、下载回读 MP4 的 60 个源帧、撤销通过');

    await tap('#customLength');
    for (const minutes of [2, 3, 5]) {
      await tap('[data-minutes="' + minutes + '"]');
      assert.equal(await el('#seconds').inputValue(), String(minutes * 60));
      assert.match(await text('#lengthResult'), /只剩.*片尾/);
    }
    for (const bad of ['', '0', '-1', '0:61']) {
      await el('#seconds').fill(bad); await tap('#applyLength');
      assert.ok(await el('#seconds').isVisible(), '不应接受无效时长 ' + bad);
      assert.match(await text('#lengthError'), /有效时长/);
      assert.equal(await text('#out small'), '00:35.000');
    }
    await el('#seconds').fill('12.5'); await tap('#applyLength');
    await range('00:05.000', '00:17.500', 17.5);
    await tap('[data-length="60"]'); await range('00:05.000', '01:05.000', 65);
    await tap('[data-length="10"]'); await range('00:05.000', '00:15.000', 15);
    await tap('#toEnd'); await range('00:05.000', '01:05.000', 65);
    await startAt(20);
    await tap('[data-length="30"]');
    await range('00:20.000', '00:50.000', 50);
    await startAt(45);
    await tap('[data-length="30"]');
    await range('00:45.000', '01:05.000', 65);
    assert.match(await text('#notice'), /只剩 20 秒.*片尾/);
    assert.equal(await text('#selectedTime'), '已选 20 秒');
    assert.equal(await el('[data-length="30"]').getAttribute('aria-pressed'), 'false');
    assert.equal(await text('.tile span'), '01:05.0');
    assert.deepEqual(errors, []); assert.deepEqual(requests, []);
    console.log('自定秒数、无效输入、1/2/3/5 分钟、10 秒、选至结尾、更改开头和不足 30 秒的提示通过');
  } catch (e) {
    console.error((await text('body')).slice(-650), errors);
    throw e;
  } finally { await browser.close(); }
}

run().catch(e => { console.error(e); process.exitCode = 1; });
