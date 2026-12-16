// node tests/workflow.cjs [截图和 MP4 输出目录]
// 仅使用内嵌示例。需安装 Playwright 和 Edge，可用 BROWSER_CHANNEL=chrome 切换。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const url = pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href;
const out = process.argv[2] && path.resolve(process.argv[2]);
const channel = process.env.BROWSER_CHANNEL || 'msedge';
const errors = [], network = [];

function near(actual, expected, tolerance = 0.002) {
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + ' 与预期 ' + expected + ' 不符');
}

async function open(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 768 },
    isMobile: mobile, hasTouch: mobile, offline: true, acceptDownloads: true,
    serviceWorkers: 'block'
  });
  page.setDefaultTimeout(12000);
  page.on('request', r => { if (/^https?:|^wss?:/i.test(r.url())) network.push(r.url()); });
  page.on('websocket', ws => network.push(ws.url()));
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => {
    if (['warning', 'error'].includes(msg.type())) errors.push(msg.text().slice(0, 300));
  });
  await page.goto(url);
  assert.equal(page.url(), url);
  assert.match(await page.title(), /昊好剪/);
  assert.ok(await page.locator('#choose').isVisible());
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  const act = sel => mobile ? page.locator(sel).tap() : page.locator(sel).click();
  const shot = async (state, fullPage = false) => {
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(width <= page.viewportSize().width + 1, state + ' 超出屏幕宽度 ' + width);
    if (!out) return;
    const file = (mobile ? 'mobile-' : 'desktop-') + state + '.png';
    await page.screenshot({ path: path.join(out, file), fullPage, animations: 'disabled' });
  };
  if (mobile) await shot('home');
  await act('#demo');
  await page.waitForFunction(() => {
    const video = document.querySelector('#screen video');
    return video.readyState >= 2 && !video.seeking && !document.querySelector('#editor').hidden;
  });
  const meta = await page.locator('#screen video').evaluate(v => [v.videoWidth, v.videoHeight, v.duration]);
  assert.deepEqual(meta.slice(0, 2), [960, 540]);
  near(meta[2], 22.8, 0.03);
  assert.ok(await page.locator('#picture').evaluate(c => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    return data.some((v, i) => i % 4 !== 3 && v > 60);
  }), '示例已载入，但画面未绘制');
  await shot('editor');
  if (mobile) await shot('editor-full', true);
  return { page, act, shot };
}

async function checkDownload(page, filename) {
  // 重新解析真正下载到磁盘的文件，检查容器、编解码、每帧时间戳及人声。
  const result = await page.evaluate(async base64 => {
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const B = window.Mediabunny;
    const input = new B.Input({ formats: B.ALL_FORMATS, source: new B.BlobSource(new Blob([bytes])) });
    try {
      const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
      if (!v || !a) throw Error('下载文件缺少画面或原声');
      const pts = [];
      for await (const p of new B.EncodedPacketSink(v).packets()) pts.push(p.timestamp);
      pts.sort((x, y) => x - y);
      const voiced = [false, false];
      for await (const { timestamp, buffer } of new B.AudioBufferSink(a).buffers()) {
        if (buffer.getChannelData(0).some(x => Math.abs(x) > 0.01)) voiced[+(timestamp >= 4)] = true;
      }
      return {
        mp4: await input.getFormat() === B.MP4,
        video: await v.getCodec(), audio: await a.getCodec(),
        size: [await v.getDisplayWidth(), await v.getDisplayHeight()],
        frames: pts.length, ptsError: Math.max(...pts.map((x, i) => Math.abs(x - i / 25))),
        videoSeconds: await v.computeDuration(), audioSeconds: await a.computeDuration(), voiced
      };
    } finally { input.dispose(); }
  }, fs.readFileSync(filename).toString('base64'));
  console.log('下载回读', result);
  assert.equal(result.mp4, true);
  assert.equal(result.video, 'avc');
  assert.equal(result.audio, 'aac');
  assert.deepEqual(result.size, [960, 540]);
  assert.equal(result.frames, 495);
  near(result.ptsError, 0, 0.0001);
  near(result.videoSeconds, 19.8);
  near(result.audioSeconds, 19.8, 0.03); // AAC 帧尾可能有不足一帧的填充。
  assert.deepEqual(result.voiced, [true, true]);
}

async function run() {
  if (out) fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel, headless: true, chromiumSandbox: true });
  try {
    console.log(channel, browser.version());
    const desktop = await open(browser, false);
    await desktop.page.close();
    const { page, act, shot } = await open(browser, true);
    const text = sel => page.locator(sel).innerText();
    const at = async seconds => {
      await page.waitForFunction(t => {
        const v = document.querySelector('#screen video');
        return !v.seeking && v.readyState >= 2 && Math.abs(v.currentTime - t) < .001;
      }, seconds);
      near(Number(await page.locator('#slider').inputValue()), seconds);
      assert.ok((await text('#clock')).startsWith('00:' + seconds.toFixed(2).padStart(5, '0')));
    };

    await act('[data-n=".1"]'); await at(.1);
    await act('[data-n="-.1"]'); await at(0);
    await act('#next'); await at(.04); // 示例为 25 fps。
    await act('#prev'); await at(0);
    await act('#editTime');
    await page.locator('#start').fill('4.0');
    await page.locator('#end').fill('7.0');
    await act('#setTime');
    await at(4);
    assert.equal(await text('#in small'), '00:04.000');
    assert.equal(await text('#out small'), '00:07.000');
    await act('#remove');
    const order = () => page.locator('#strip .tile span').allTextContents();
    assert.deepEqual(await order(), ['00:04.0', '00:15.8']);
    assert.match(await text('#info'), /2 .*2 .*00:19\.8/);
    await at(7);

    await act('#seam');
    await page.locator('#done').waitFor({ timeout: 60000 });
    await page.waitForFunction(() => {
      const v = document.querySelector('#modal video');
      return v && !v.paused && v.currentTime > 1.65;
    });
    const seam = await page.locator('#modal video').evaluate(v => [v.duration, v.loop, v.muted]);
    near(seam[0], 3.2, 0.03);
    assert.deepEqual(seam.slice(1), [true, false]);
    await shot('seam');
    await act('#done');
    await act('#earlier');
    assert.deepEqual(await order(), ['00:15.8', '00:04.0']);
    await act('#undo');
    assert.deepEqual(await order(), ['00:04.0', '00:15.8']);
    await at(7);

    await act('#export');await act('#mergeAll');
    await page.locator('#saveFilm').waitFor({ timeout: 120000 });
    await page.waitForFunction(() => document.querySelector('#modal video')?.readyState === 4);
    near(await page.locator('#modal video').evaluate(v => v.duration), 19.8, 0.03);
    assert.match(await text('#saveFilm'), /MP4/);
    // 实际播放导出窗口中的文件，避免只读到容器信息而没有验证解码。
    await page.locator('#modal video').evaluate(v => v.play());
    await page.waitForFunction(() => document.querySelector('#modal video').currentTime > 1);
    await shot('export');
    const [download] = await Promise.all([page.waitForEvent('download'), act('#saveFilm')]);
    assert.match(download.suggestedFilename(), /\.mp4$/i);
    assert.equal(await download.failure(), null);
    const file = out ? path.join(out, 'demo-edited.mp4') : await download.path();
    if (out) await download.saveAs(file);
    await checkDownload(page, file);
    assert.deepEqual(network, [], '不应访问外部网络');
    assert.deepEqual(errors, [], '存在浏览器错误或警告');
    console.log('通过：断网加载、点按微调、逐帧、删中段、试听、排序、撤销、下载、音画回读。');
  } finally { await browser.close(); }
}

run().catch(err => { console.error(err); process.exitCode = 1; });
