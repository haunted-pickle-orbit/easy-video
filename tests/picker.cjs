// node tests/picker.cjs   可设置 BROWSER_CHANNEL=msedge 或 chrome 单独运行。
// 触屏模拟验证网页能唤起浏览器文件选择器，不能替代 Android 相册、权限及内置浏览器实测。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const url = pathToFileURL(path.join(root, 'index.html')).href;
const sample = path.join(root, 'practice', 'demo.mp4');
const other = { name:'第二段.mp4', mimeType:'video/mp4', buffer:fs.readFileSync(sample) };

function tone() {
  // 半秒单声道 WAV，测试无需外部素材。
  const rate = 16000, data = Buffer.alloc(44 + rate);
  data.write('RIFF', 0);
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(rate, 40);
  for (let i = 0; i < rate / 2; i++) {
    data.writeInt16LE(Math.round(5000 * Math.sin(i * 440 * 2 * Math.PI / rate)), 44 + 2*i);
  }
  return { name:'测试音.wav', mimeType:'audio/wav', buffer:data };
}

async function check(channel) {
  const browser = await chromium.launch({channel, headless:true, chromiumSandbox:true});
  try {
    const p = await browser.newPage({
      viewport:{ width:390, height:844 }, isMobile:true, hasTouch:true,
      offline:true, serviceWorkers:'block'
    });
    p.setDefaultTimeout(8500);
    const problems = [], indirect = [];
    let opened = 0, requests = 0, removed = 0;
    p.on('pageerror', err => problems.push(err.message));
    p.on('request', req => { if (/^https?:/.test(req.url())) problems.push(req.url()); });
    p.on('filechooser', () => opened++);
    p.on('dialog', async d => {
      if (d.type() === 'confirm' && /移除/.test(d.message())) { removed++; await d.accept(); }
      else { problems.push('意外对话框 '+d.message()); await d.dismiss(); }
    });
    await p.goto(url);
    assert.equal(await p.evaluate(() => navigator.onLine),false);
    const nativeClicks = [];
    await p.exposeFunction('recordPickerClick', trusted => nativeClicks.push(trusted));
    await p.evaluate(() => {
      document.addEventListener('click', e => {
        if (e.target.matches('input[type=file]')) window.recordPickerClick(e.isTrusted);
      }, true);
    });
    console.log(channel, browser.version(), '390×844 touch');
    const $ = s => p.locator(s);
    const tap = s => $(s).tap();
    const text = s => $(s).innerText();
    const modal = async () => {
      await tap('#options');
      await $('#modal[open] #pickMusic').waitFor();
    };
    const count = n => p.waitForFunction(n => {
      const video = document.querySelector('#screen video');
      return !document.querySelector('#modal').open && !document.querySelector('#editor').hidden
        && document.querySelectorAll('#strip .tile').length === n && video.readyState >= 2;
    }, n);
    async function pick(selector, files) {
      const control = $(selector);
      await control.waitFor();
      await control.scrollIntoViewIfNeeded();
      const point = await control.evaluate(el => {
        const box = el.getBoundingClientRect();
        const x = Math.floor(box.x + box.width / 2), y = Math.floor(box.y + box.height / 2);
        const hit = document.elementFromPoint(x, y);
        return { x, y, direct:el.contains(hit) && hit.matches('input[type=file]'), tag:hit?.tagName };
      });
      if (!point.direct) indirect.push(selector+' → '+point.tag);
      requests++;
      // 先监听再点屏幕。只有这次轻触实际触发了选择器，才可能提供测试文件。
      const [chooser] = await Promise.all([
        p.waitForEvent('filechooser', {timeout:3500}),
        p.touchscreen.tap(point.x, point.y)
      ]);
      const music = selector === '#pickMusic';
      const single = selector === '#singlePick' || selector === '#singleAdd';
      assert.equal(chooser.isMultiple(), !(music || single));
      const input = chooser.element();
      const accept = await input.getAttribute('accept');
      if (single) assert.ok(!accept, selector+' 不限制系统文件类型');
      else assert.match(accept, music ? /audio|\.wav/ : /video|\.mp4/);
      if (point.direct) {
        assert.ok(await input.evaluate((el, s) => document.querySelector(s)?.contains(el), selector));
      }
      // 空列表模拟选择器返回时没有选中文件，不代表已触发 Android 系统的取消事件。
      await chooser.setFiles(files);
      assert.equal(opened, requests, '一次点击只应唤起一次选择器');
      console.log(selector, point.direct ? '直接命中原生输入框' : '间接触发', Array.isArray(files) && !files.length ? '空选' : '选中');
    }

    await pick('#choose', []);
    assert.ok(await $('#home').isVisible());
    await pick('#choose', sample);
    await count(1);
    await pick('#add', []);
    await count(1);
    await pick('#add', sample);
    await count(2);
    await pick('#add', sample);
    await count(3);
    assert.deepEqual(await $('#strip .tile').evaluateAll(els => els.map(el => el.ariaLabel.endsWith('demo.mp4'))), [true,true,true]);

    await modal();
    await pick('#pickMusic', []);
    assert.ok(await $('#modal').isVisible() && await $('#clearMusic').isDisabled());
    const song = tone();
    await pick('#pickMusic', song);
    await $('#bgLabel').waitFor();
    assert.match(await text('#song'), /测试音\.wav/);
    await pick('#pickMusic', []);
    assert.match(await text('#song'), /测试音\.wav/);
    await pick('#pickMusic', song);
    await p.waitForFunction(() => !document.querySelector('#saveOpt').disabled);
    assert.equal(await text('#err'), '');
    await $('#caption').fill('看图说话');
    await $('#volume').fill('0.35');
    await $('#rot').selectOption('90');
    await tap('#saveOpt');
    await count(3);
    assert.match(await text('#info'), /有配乐/);
    await modal();
    assert.equal(await $('#caption').inputValue(), '看图说话');
    assert.equal(await $('#volume').inputValue(), '0.35');
    assert.equal(await $('#rot').inputValue(), '90');
    await tap('#clearMusic');
    assert.ok(await $('#bgLabel').isHidden());
    await tap('#saveOpt');
    assert.doesNotMatch(await text('#info'), /有配乐/);
    await modal();
    assert.ok(await $('#clearMusic').isDisabled());
    await tap('#reuse');
    await count(4);
    assert.equal(await $('#strip .selected').getAttribute('data-i'), '3');
    async function removeAll(total) {
      const before = removed;
      for (let n = total-1; n >= 0; n--) {
        await modal();
        await tap('#drop');
        if (n) await count(n);
      }
      await $('#home').waitFor();
      assert.equal(removed-before,total);
      assert.ok(await $('#editor').isHidden());
    }
    await removeAll(4);
    await pick('#singlePick', []);
    assert.ok(await $('#home').isVisible());
    await pick('#singlePick', sample);
    await count(1);
    await pick('#singleAdd', []);
    await count(1);
    await pick('#singleAdd', sample);
    await count(2);
    await removeAll(2);
    await pick('#choose', []);
    await pick('#choose', [{ ...other, name:'第一段.mp4' }, other]);
    await count(2);
    const names = await $('#strip .tile').evaluateAll(els => els.map(el => el.ariaLabel));
    assert.match(names[0],/第一段\.mp4/);
    assert.match(names[1],/第二段\.mp4/);
    assert.ok(await $('#export').isEnabled());
    assert.equal(opened,requests);
    assert.deepEqual(problems, []);
    console.log(channel, opened+' 次选择器事件，完成导入、重选、配乐、字幕、音量、旋转、取段、移除、重新多选');
    assert.deepEqual(indirect, [], '点击中心未直接命中文件输入框');
    assert.deepEqual(nativeClicks, Array(requests).fill(true), '须由浏览器真实点击原生控件，且仅触发一次');
  } finally { await browser.close(); }
}

(async () => {
  for (const channel of process.env.BROWSER_CHANNEL ? [process.env.BROWSER_CHANNEL] : ['msedge', 'chrome']) {
    try { await check(channel); }
    catch (e) { console.error(channel, e); process.exitCode = 1; }
  }
})();
