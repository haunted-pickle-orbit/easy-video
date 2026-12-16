// node tests/frames.cjs  或在 BROWSER_CHANNEL=chrome 下运行。
// 全部素材在内存中合成。仅对比时间戳无法发现解码器复用画面导致的跳帧。
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const assert = require('node:assert/strict');

async function run() {
  const channel = process.env.BROWSER_CHANNEL || 'msedge';
  const browser = await chromium.launch({ channel, headless: true, chromiumSandbox: true });
  try {
    const page = await browser.newPage({ offline: true, serviceWorkers: 'block' });
    const errors = [], network = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (/^https?:/i.test(r.url())) network.push(r.url()); });
    await page.goto(pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href);
    console.log(channel, browser.version());

    const results = await page.evaluate(async () => {
      const B = window.Mediabunny;
      const requireTrue = (ok, message) => { if (!ok) throw Error(message); };
      const near = (a, b, label) => requireTrue(Math.abs(a - b) < 0.0001, label + ' 实测 ' + a + '，预期 ' + b);

      // 上下两排互补灰码用于机器读帧。中间的十进制编号和进度条便于定位错误。
      function paint(ctx, id, fraction) {
        const { width: w, height: h } = ctx.canvas;
        const gray = id ^ (id >> 1);
        ctx.fillStyle = '#162431';
        ctx.fillRect(0, 0, w, h);
        for (let bit = 0; bit < 8; bit++) {
          for (let row = 0; row < 2; row++) {
            ctx.fillStyle = ((gray >> bit) & 1) ^ row ? '#f6f6f6' : '#101010';
            ctx.fillRect(bit * w / 8, h * (row ? .75 : .05), w / 8, .2 * h);
          }
        }
        ctx.font = 'bold ' + Math.floor(w / 3) + 'px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(String(id).padStart(3, '0'), w / 2, h / 2);
        ctx.fillRect(0, .6 * h, w * fraction, h * .05);
      }

      async function source(codec, fps, base, width, height) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
        const target = new B.BufferTarget();
        const output = new B.Output({ target, format: new B.Mp4OutputFormat() });
        const video = new B.CanvasSource(canvas, { codec, bitrate: 3000000, latencyMode: 'quality' });
        output.addVideoTrack(video, { frameRate: fps });
        await output.start();
        const frames = [];
        for (let i = 0; i < fps * 2; i++) {
          const id = base + i, fraction = (i + 1) / (fps * 2);
          paint(ctx, id, fraction);
          await video.add(i / fps, 1 / fps);
          frames.push({ id, fraction, duration: 1 / fps });
        }
        await output.finalize();
        return { file: new File([target.buffer], codec + fps + '.mp4', { type: 'video/mp4' }), frames, fps };
      }

      // 同步读取当前帧像素，先检查互补码，再按灰码逆变换还原画面编号。
      function readFrame(ctx, frame, label) {
        ctx.drawImage(frame, 0, 0, 160, 240);
        const pixels = ctx.getImageData(0, 0, 160, 240).data;
        const red = (x, y) => pixels[(y * 160 + x) * 4];
        let gray = 0;
        for (let i = 0; i < 8; i++) {
          const x = 10 + i * 20, a = red(x, 36), b = red(x, 204);
          requireTrue(Math.abs(a - b) > 120, label + ' 第 ' + i + ' 位校验失败');
          if (a > b) gray |= 1 << i;
        }
        let id = 0, bar = 0;
        for (let n = gray; n; n >>= 1) id ^= n;
        for (let x = 0; x < 160; x++) if (red(x, 150) > 128) bar++;
        return { id, fraction: bar / 160 };
      }

      async function verify(file, expected, label) {
        const input = new B.Input({ source: new B.BlobSource(file), formats: B.ALL_FORMATS });
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 240;
        const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
        try {
          const track = await input.getPrimaryVideoTrack();
          requireTrue(track && await track.canDecode(), label + ' 无法解码');
          let index = 0, elapsed = 0;
          for await (const sample of new B.VideoSampleSink(track).samples()) {
            const where = label + ' 第 ' + index + ' 帧';
            try {
              const want = expected[index];
              requireTrue(want, where + ' 多出一帧');
              near(sample.timestamp, elapsed, where + ' 时间');
              near(sample.duration, want.duration, where + ' 时长');
              const frame = sample.toVideoFrame();
              try {
                const got = readFrame(ctx, frame, where);
                requireTrue(got.id === want.id, where + ' 画面编号 ' + got.id + '，预期 ' + want.id);
                requireTrue(Math.abs(got.fraction - want.fraction) < .01, where + ' 进度条位置不符');
              } finally { frame.close(); }
              index++;
              elapsed += want.duration;
            } finally { sample.close(); }
          }
          requireTrue(index === expected.length, label + ' 缺少 ' + (expected.length - index) + ' 帧');
          near(await track.computeDuration(), elapsed, label + ' 总时长');
          return { frames: index, seconds: Number(elapsed.toFixed(6)), codec: await track.getCodec() };
        } finally { input.dispose(); }
      }

      const results = [];
      for (const codec of ['avc', 'hevc']) {
        // H.264 必测。缺少硬件 HEVC 编码器时明确报告跳过，不用其他格式冒充。
        if (codec === 'hevc' && !await B.canEncodeVideo(codec, {
          width: 540, height: 960, bitrate: 3000000, frameRate: 30, latencyMode: 'quality'
        })) {
          results.push({ source: codec, skipped: '本机没有可用的 HEVC 编码器' });
          continue;
        }
        const a = await source(codec, 30, 1, 540, 960);
        const b = await source(codec, 29, 129, 720, 1280);
        for (const s of [a, b]) {
          const info = await verify(s.file, s.frames, codec + ' ' + s.fps + ' fps 原片');
          requireTrue(info.codec === codec, '原片编码不匹配，实际为 ' + info.codec);
        }

        // 各片段均从非首帧开始。末段只有一帧，定格额外 0.48 秒，不能读到其后画面。
        const plan = [[b, 3, 25], [a, 9, 51], [b, 32, 55], [a, 56, 57]];
        const clips = plan.map(([s, start, end], i) => ({
          file: s.file, start: start / s.fps, end: end / s.fps,
          muted: true, rotation: 0, caption: '', hold: i === plan.length - 1 ? .48 : 0
        }));
        const expected = plan.flatMap(([s, start, end]) => s.frames.slice(start, end));
        const last = expected.at(-1);
        for (let i = 0; i < 12; i++) expected.push({ ...last, duration: 1 / 25 });
        const progress = [];
        const film = await window.exportMovie({
          clips, width: 720, height: 1280, onProgress: p => progress.push(p)
        });
        requireTrue(progress[0] === 0 && progress.at(-1) === 1 && progress.some(p => p > 0 && p < 1),
          '导出进度需包括开始、中间、完成');
        requireTrue(progress.every((p, i) => p >= 0 && p <= 1 && (!i || p >= progress[i - 1])),
          '导出进度倒退或越界');
        const result = await verify(film, expected, codec + ' 拼接');
        results.push({ source: codec, ...result, hold: .48, progressEvents: progress.length });
      }
      return results;
    });
    console.table(results);
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
  } finally { await browser.close(); }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
