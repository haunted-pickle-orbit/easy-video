// node tests/controls.cjs  （可选 BROWSER_CHANNEL=chrome）
// 只使用内置课堂练习，经可见控件操作，不调用应用的编辑函数。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function run() {
  const channel = process.env.BROWSER_CHANNEL || 'msedge';
  const browser = await chromium.launch({ channel, headless: true, chromiumSandbox: true });
  const page = await browser.newPage({
    offline: true, serviceWorkers: 'block', viewport: { width: 390, height: 844 },
    hasTouch: true, isMobile: true, acceptDownloads: true
  });
  page.setDefaultTimeout(10000);
  const errors = [], requests = [], pressed = new Set();
  page.on('request', r => { if (/^https?:/i.test(r.url())) requests.push(r.url()); });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 250)); });

  const el = s => page.locator(s);
  const text = s => el(s).innerText();
  const tap = async s => { await el(s).tap(); pressed.add(s); };
  const fill = (s, value) => el(s).fill(String(value));
  const visible = s => el(s).waitFor({ state: 'visible', timeout: 60000 });
  const closed = () => el('#modal').waitFor({ state: 'hidden', timeout: 30000 });
  const order = async (...list) => assert.deepEqual(await el('.tile span').allTextContents(), list);
  const at = t => page.waitForFunction(time => {
    const v = document.querySelector('#screen video');
    return v.paused && !v.seeking && v.readyState >= 2 && Math.abs(v.currentTime - time) < .001
      && Math.abs(Number(document.querySelector('#slider').value) - time) < .001;
  }, t);
  const moving = (selector, t) => page.waitForFunction(([s, t]) => {
    const v = document.querySelector(s);
    return v && !v.paused && v.currentTime > t && v.readyState >= 2;
  }, [selector, t]);
  const jump = async t => {
    await tap('#clock'); await fill('#goto', t); await tap('#setTime'); await at(t);
  };
  const range = async (a, b) => {
    await tap('#editTime'); await fill('#start', a); await fill('#end', b); await tap('#setTime');
  };
  const pressConfirm = async (selector, accept) => {
    const action = new Promise((resolve, reject) => page.once('dialog', d => {
      if (d.type() !== 'confirm') return reject(Error('意外弹窗 ' + d.message()));
      (accept ? d.accept() : d.dismiss()).then(resolve, reject);
    }));
    await Promise.all([action, tap(selector)]);
  };
  const seam = async () => {
    await visible('#done');
    await moving('#modal video', .1);
    assert.equal(await el('#modal video').evaluate(v => v.loop), true);
    await tap('#done'); await closed();
  };

  try {
    console.log(channel, browser.version());
    await page.goto(pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href);
    assert.equal(await page.evaluate(() => navigator.onLine), false);
    await tap('#help'); await visible('#got'); await tap('#got'); await closed();
    await tap('#demo'); await visible('#play'); await at(0);
    await tap('#guide'); await tap('#close'); await closed();
    await order('00:22.8');
    for (const s of ['#undo', '#seam', '#match', '#earlier', '#later']) assert.ok(await el(s).isDisabled(), s);
    await tap('#play'); await moving('#screen video', .15); await tap('#play');
    const pausedAt = await el('#screen video').evaluate(v => v.paused && v.currentTime);
    assert.ok(pausedAt > .1);
    await tap('#picture'); await moving('#screen video', pausedAt + .1); await tap('#picture');
    assert.ok(await el('#screen video').evaluate(v => v.paused));
    await tap('#slider');
    assert.ok(Math.abs(Number(await el('#slider').inputValue()) - 11.4) < .2);

    await tap('#clock');
    for (const t of ['-1', '0:61', '23', '']) {
      await fill('#goto', t); await tap('#setTime'); assert.ok((await text('#problem')).length);
    }
    await fill('#goto', '00:01.20'); await tap('#setTime'); await at(1.2);
    for (const [delta, t] of [['1',2.2],['.1',2.3],['-.1',2.2],['-1',1.2]]) {
      await tap('[data-n="' + delta + '"]'); await at(t);
    }
    await tap('#next'); await at(1.24); await tap('#prev'); await at(1.2);
    await jump(22.8); await tap('#prev'); await at(22.76); await tap('#next'); await at(22.8);
    await tap('#in'); assert.match(await text('#notice'), /末尾/);
    await jump(0); await tap('#out'); assert.match(await text('#notice'), /开头/);
    await tap('#split'); assert.match(await text('#notice'), /中间/);
    await tap('#keep'); assert.match(await text('#notice'), /整段/);
    console.log('指南、触摸播放、时间条、微调、首尾与逐帧通过');

    await range(6, 4);
    assert.ok((await text('#problem')).length);
    await fill('#end', '99'); await tap('#setTime'); assert.ok((await text('#problem')).length);
    await tap('#reset'); await closed();
    await jump(1); await tap('#in'); await jump(2); await tap('#out');
    assert.equal(await text('#in small'), '00:01.000'); assert.equal(await text('#out small'), '00:02.000');
    await tap('#listen'); await moving('#screen video', 1.1); await at(2);
    await tap('#keep'); await order('00:01.0'); await at(1);
    await tap('#undo'); await order('00:22.8');
    await tap('#export'); await tap('#use'); await order('00:01.0');
    await tap('#undo'); await tap('#preview'); await tap('#skip'); await order('00:01.0', '00:20.8');
    await tap('#undo'); await tap('#export'); await tap('#reset'); await closed();
    await range(4, 7); await at(4); await tap('#remove');
    await order('00:04.0', '00:15.8');
    await tap('#earlier'); await order('00:15.8', '00:04.0');
    await tap('#later'); await order('00:04.0', '00:15.8');
    await tap('.tile[data-i="0"]'); await at(0);
    await tap('.tile[data-i="1"]'); await at(7);
    await tap('#undo'); await tap('#undo'); await tap('#undo'); await order('00:22.8');
    await tap('#editTime'); await tap('#reset');
    await jump(3); await tap('#split'); await order('00:03.0', '00:19.8');
    await tap('#anchor'); assert.match(await text('#anchor'), /已标记/);
    await tap('#anchor'); assert.doesNotMatch(await text('#anchor'), /已标记/);
    await tap('#undo'); await tap('#undo'); await tap('#undo'); await order('00:22.8');
    await pressConfirm('#remove', false); await order('00:22.8');
    await pressConfirm('#remove', true); await visible('#home');
    await tap('#undo'); await at(3); await order('00:22.8');
    console.log('试听选段、保留、待处理选段、删除、排序、分开、标记、撤销通过');

    await tap('#export'); await tap('#cancel'); await closed();
    assert.match(await text('#notice'), /取消/); await order('00:22.8');
    await tap('#plan');
    for (const plan of ['','不是剪辑单','[','[]','第2条 0秒到1秒','第1条 0秒到99秒','第1条 2秒到1秒']) {
      await fill('#instructions', plan); await tap('#run'); assert.ok((await text('#planError')).length, plan);
    }
    await fill('#instructions', '第1条 0秒到2秒\n第1条 1秒到3秒');
    await tap('#run'); await closed(); await order('00:02.0', '00:02.0'); await at(0);
    await tap('#quality'); await tap('[data-limit="3840"]'); await closed();
    assert.match(await text('#quality'), /960.*540/);
    await tap('#sharp');
    assert.ok(await el('#every').isChecked());
    for (const n of [0,1,2]) {
      const selector = '[data-sharp="' + n + '"]';
      await tap(selector); assert.equal(await el(selector).getAttribute('aria-pressed'), 'true');
    }
    // 实际长按，核对按下显示原画，释放恢复之前选择的档位。
    await el('#original').hover(); await page.mouse.down();
    assert.equal(await el('[data-sharp="0"]').getAttribute('aria-pressed'), 'true');
    await page.mouse.up();
    await visible('[data-sharp="2"][aria-pressed="true"]');
    await tap('#setSharp'); assert.match(await text('#sharp'), /加强/);
    await tap('.tile[data-i="1"]'); assert.match(await text('#sharp'), /加强/);
    await tap('#sharp'); await tap('#every'); assert.ok(!await el('#every').isChecked());
    await tap('[data-sharp="0"]'); await tap('#setSharp'); assert.match(await text('#sharp'), /原画/);
    await tap('.tile[data-i="0"]'); assert.match(await text('#sharp'), /加强/);
    await tap('#undo'); await tap('#undo'); assert.match(await text('#sharp'), /自然/);
    console.log('取消导出、剪辑单、无效输入、画质与锐化通过');

    await tap('#match'); await tap('#scan'); await visible('#accept');
    await tap('#accept'); await seam();
    await tap('#undo'); await order('00:02.0', '00:02.0');
    await tap('#seam'); await seam();
    await tap('#plan');
    // 分开和删除中段都不应把末尾定格复制到前半段。
    await fill('#instructions', JSON.stringify([{ source: 1, start: 0, end: 4, hold: .48 }]));
    await tap('#run'); await order('00:04.5'); await at(0);
    await jump(1); await tap('#split');
    await order('00:01.0', '00:03.5');
    assert.match(await text('#info'), /总长 00:04\.5/);
    await tap('#undo'); await order('00:04.5');
    await range(1, 2); await at(1); await tap('#remove');
    await order('00:01.0', '00:02.5');
    assert.match(await text('#info'), /总长 00:03\.5/);
    console.log('分开与删除中段均保留一次结尾定格');
    await tap('#plan');
    await fill('#instructions', JSON.stringify([{ source: 1, start: 1, end: 1.5, hold: .48 }]));
    await tap('#run'); await order('00:01.0');
    await tap('#preview'); await visible('#back'); await moving('#modal video', .05);
    assert.ok(Math.abs(await el('#modal video').evaluate(v => v.duration) - .98) < .03);
    await tap('#back'); await closed();
    await tap('#export'); await visible('#saveFilm');
    const [download] = await Promise.all([page.waitForEvent('download'), tap('#saveFilm')]);
    assert.equal(await download.failure(), null);
    assert.match(download.suggestedFilename(), /\.(mp4|webm)$/i);
    await tap('#back'); await closed();
    assert.deepEqual(errors, []); assert.deepEqual(requests, []);
    console.log('接点、接缝试听、定格预览、保存通过。已触摸 ' + pressed.size + ' 种控件。');
  } catch (e) {
    console.error('最后成功操作', Array.from(pressed).slice(-5), '浏览器错误', errors);
    console.error((await el('body').innerText()).slice(-650));
    throw e;
  } finally { await browser.close(); }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
