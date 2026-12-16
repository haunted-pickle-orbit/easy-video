// node tests/captions.cjs （可选 BROWSER_CHANNEL=chrome）
// 同一课堂画面重复三次，比较小号、特大和无字幕。下载后再解码，验证字幕确实进入成片。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

async function inspectFilm(page, download) {
  assert.equal(await download.failure(), null);
  const bytes = fs.readFileSync(await download.path());
  const result = await page.evaluate(async base64 => {
    const B = window.Mediabunny;
    const data = Uint8Array.from(atob(base64), ch => ch.charCodeAt(0));
    const input = new B.Input({ source: new B.BlobSource(new Blob([data])), formats: B.ALL_FORMATS });
    try {
      const track = await input.getPrimaryVideoTrack();
      const w = await track.getDisplayWidth(), h = await track.getDisplayHeight();
      const sink = new B.CanvasSink(track);
      const pixels = async t => {
        const { canvas } = await sink.getCanvas(t);
        return canvas.getContext('2d').getImageData(0, 0, w, h).data;
      };
      const original = await pixels(1.2);
      function measure(frame) {
        // 用第三段作对照。每行有足够多像素变暗才视为字幕底板，忽略编码噪点。
        let rows = 0, white = 0;
        for (let y = 0; y < h; y++) {
          let count = 0, left = w, right = 0;
          for (let x = 0; x < w; x++) {
            const k = (y*w+x)*4;
            if (original[k+1] - frame[k+1] > 60) {
              count++; left = Math.min(x,left); right = x;
            }
          }
          if (count < w*.04) continue;
          rows++;
          for (let x = left; x <= right; x++) {
            const k = (y*w+x)*4;
            if (Math.min(frame[k],frame[k+1],frame[k+2]) > 225) white++;
          }
        }
        return {rows,white};
      }
      return {seconds:await track.computeDuration(), size:[w,h],
        small:measure(await pixels(.24)), huge:measure(await pixels(.72))};
    } finally { input.dispose(); }
  }, bytes.toString('base64'));
  console.log('下载回读', result);
  assert.ok(Math.abs(result.seconds-1.44)<.001);
  assert.deepEqual(result.size,[960,540]);
  assert.ok(result.small.rows > 25 && result.small.white > 150, '成片缺少小号字幕');
  assert.ok(result.huge.rows > result.small.rows*1.65, '特大字幕的底板高度未增大');
  assert.ok(result.huge.white > result.small.white*2, '特大字幕的字形面积未增大');
}

async function run() {
  const channel = process.env.BROWSER_CHANNEL || 'msedge';
  const browser = await chromium.launch({channel, headless:true, chromiumSandbox:true});
  const page = await browser.newPage({
    viewport:{width:390,height:844}, hasTouch:true, isMobile:true,
    offline:true, serviceWorkers:'block', acceptDownloads:true
  });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/^https?:/i.test(r.url())) errors.push(r.url()); });
  const el = selector => page.locator(selector);
  const tap = selector => el(selector).tap();
  const choose = n => tap('[data-caption-size="'+n+'"]');
  const selected = async n => assert.deepEqual(
    await el('[data-caption-size][aria-pressed="true"]').evaluateAll(ns=>ns.map(x=>Number(x.dataset.captionSize))), [n]);
  const checkFit = async () => {
    assert.ok(await page.evaluate(() => {
      const modal=document.querySelector('#modal');
      return document.documentElement.scrollWidth<=innerWidth+1 && modal.scrollWidth<=modal.clientWidth+1
        && Array.from(modal.querySelectorAll('[data-caption-size],#captionPreview,#saveOpt')).every(e=>{
          const r=e.getBoundingClientRect();
          return r.width>0 && r.left>=-1 && r.right<=innerWidth+1;
        });
    }), '手机弹窗或字幕按钮横向溢出');
  };
  // 示例画面下部中央是浅色池塘，四档字号的深色底板覆盖面积应依次增加。
  const darkArea = selector => el(selector).evaluate(async canvas => {
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    const w=canvas.width, h=canvas.height;
    const data=canvas.getContext('2d').getImageData(.3*w,.65*h,.4*w,.33*h).data;
    let count=0;
    for (let i=1; i<data.length; i+=4) if(data[i]<108) count++;
    return count/(w*h);
  });
  const open = async (i, text, size, shortcut=false) => {
    await tap('.tile[data-i="'+i+'"]');
    await page.waitForFunction(()=>{
      const v=document.querySelector('#screen video');
      return !v.seeking && v.readyState>=2;
    });
    assert.equal(await el('#captionShortcut').innerText(), text?'改字幕':'加字幕');
    await tap(shortcut?'#captionShortcut':'#options');
    assert.equal(await el('#caption').inputValue(), text);
    await selected(size);
    assert.equal(await el('#captionAll').isChecked(), false);
  };
  const word='课堂精彩';
  try {
    console.log(channel, browser.version());
    await page.goto(pathToFileURL(path.resolve(__dirname,'..','index.html')).href);
    await tap('#demo'); await tap('#plan');
    await el('#instructions').fill(Array(3).fill('第1条 0秒到0.48秒').join('\n'));
    await tap('#run'); await open(0,'',2);
    await el('#caption').fill(word);
    await checkFit();
    const areas=[];
    for (let i=0; i<4; i++) {
      await choose(i); await selected(i); areas.push(await darkArea('#captionPreview'));
    }
    assert.ok(areas.every((a,i)=>i===0 || a>areas[i-1]), '预览字号未逐档增大 '+areas);
    await page.setViewportSize({width:320,height:640});
    await el('#caption').fill(word.repeat(9)); await checkFit();
    await el('#rot').selectOption('90'); await checkFit();
    await tap('#close'); await page.setViewportSize({width:390,height:844});
    await open(0,'',2,true); await checkFit();
    await el('#caption').fill(word); await choose(0); await tap('#saveOpt');
    const small = await darkArea('#picture');
    await tap('#undo'); await open(0,'',2);
    await el('#caption').fill(word); await choose(0); await tap('#saveOpt');
    await open(0,word,0,true); await tap('#close');
    await open(1,'',2); await el('#caption').fill(word); await choose(3); await tap('#saveOpt');
    assert.ok(await darkArea('#picture')>small*1.5,'保存后主画面字号未增大');
    await open(2,'',2); await tap('#close');
    await tap('#export'); await tap('#mergeAll'); await el('#saveFilm').waitFor({timeout:60000});
    const [download]=await Promise.all([page.waitForEvent('download'),tap('#saveFilm')]);
    await inspectFilm(page,download);
    await tap('#back');
    await open(0,word,0,true); await el('#caption').fill('老师提问'); await choose(1);
    await tap('#captionAll'); await tap('#saveOpt');
    // 批量只同步字号，不覆盖其余片段的字幕内容，整次修改可一步撤销。
    for(const [i,text] of ['老师提问',word,''].entries()) {
      await open(i,text,1); await tap('#close');
    }
    await tap('#undo');
    for(const [i,size] of [0,3,2].entries()) {
      await open(i,i===2?'':word,size); await tap('#close');
    }
    assert.deepEqual(errors,[]);
    console.log('通过四档字号、预览、窄屏、保存、取消、统一字号、撤销和成片回读');
  } finally { await browser.close(); }
}

run().catch(e=>{console.error(e);process.exitCode=1});
