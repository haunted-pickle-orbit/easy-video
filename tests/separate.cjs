// node tests/separate.cjs  （可选 BROWSER_CHANNEL=chrome）
// 只用课堂示例。实点保存，比较浏览器下载的两个单段和整片，不读取编辑器内部状态。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const channel = process.env.BROWSER_CHANNEL || 'msedge';

async function inspect(page, file, seconds) {
  const result = await page.evaluate(async ({ base64, seconds }) => {
    const B = window.Mediabunny;
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const source = new B.BlobSource(new Blob([bytes]));
    const input = new B.Input({ source, formats:B.ALL_FORMATS });
    try {
      const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
      if (!v || !a) throw Error('缺少视频或音频轨');
      const times = [];
      for await (const p of new B.EncodedPacketSink(v).packets()) times.push(p.timestamp);
      times.sort((x,y) => x-y);
      const sound = Array(seconds/6).fill(false);
      for await (const { timestamp, buffer } of new B.AudioBufferSink(a).buffers()) {
        const i = Math.floor(timestamp/6);
        if (i>=0 && i<sound.length && buffer.getChannelData(0).some(s => Math.abs(s)>.01)) sound[i]=true;
      }
      // 取每段第 2 秒画面上半部的课堂文字，避免背景图相同掩盖取错段的错误。
      const sink = new B.CanvasSink(v,{width:160,height:90,fit:'contain'});
      const pictures=[];
      for (let t=2; t<seconds; t+=6) {
        const { canvas } = await sink.getCanvas(t);
        const { data } = canvas.getContext('2d').getImageData(12,4,136,40);
        pictures.push(Array.from(data.filter((_,i)=>i%4===1)));
      }
      return {
        mp4:await input.getFormat()===B.MP4, video:await v.getCodec(), audio:await a.getCodec(),
        size:[await v.getDisplayWidth(),await v.getDisplayHeight()],
        length:await v.computeDuration(), audioLength:await a.computeDuration(),
        count:times.length, maxError:Math.max(...times.map((t,i)=>Math.abs(t-i/25))), sound, pictures
      };
    } finally { input.dispose(); }
  }, { base64:fs.readFileSync(file).toString('base64'), seconds });
  assert.equal(result.mp4,true);
  assert.deepEqual([result.video,result.audio],['avc','aac']);
  assert.deepEqual(result.size,[960,540]);
  assert.ok(Math.abs(result.length-seconds)<.002, '视频时长错误 '+result.length);
  assert.ok(Math.abs(result.audioLength-seconds)<.03, '音频时长错误 '+result.audioLength);
  assert.equal(result.count,seconds*25);
  assert.ok(result.maxError<.0001, '画面时间戳错误');
  assert.ok(result.sound.every(Boolean), '六秒片段缺少原声');
  return result.pictures;
}

const distance = (a,b) => a.reduce((sum,x,i)=>sum+Math.abs(x-b[i]),0)/a.length;

async function run() {
  const browser = await chromium.launch({channel,headless:true,chromiumSandbox:true});
  const p = await browser.newPage({
    offline:true,serviceWorkers:'block',viewport:{width:390,height:844},
    hasTouch:true,isMobile:true,acceptDownloads:true
  });
  p.setDefaultTimeout(15000);
  const errors=[], downloads=[];
  p.on('request',r=>{if (/^(https?|wss?):/i.test(r.url())) errors.push(r.url());});
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if (m.type()==='error') errors.push(m.text().slice(0,200));});
  p.on('download',d=>downloads.push(d.suggestedFilename()));
  const el = s=>p.locator(s);
  const tap = s=>el(s).tap();
  const text = s=>el(s).innerText();
  const fill = (s,t)=>el(s).fill(String(t));
  const order = async (...expected)=>assert.deepEqual(await el('.tile span').allTextContents(),expected);
  const at = t=>p.waitForFunction(time=>{
    const v=document.querySelector('#screen video');
    return !document.querySelector('#modal').open && v.paused && v.readyState>=2 && !v.seeking
      && Math.abs(v.currentTime-time)<.001;
  }, t);
  const part = i=>'[data-export-index="'+i+'"]';
  const fit = async ()=>assert.ok(await p.evaluate(()=>{
    const m=document.querySelector('#modal');
    return m.open && m.scrollWidth<=m.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth+1;
  }), '手机导出弹窗存在横向溢出');
  const menu = async ()=>{
    await el('#mergeAll').waitFor();
    assert.match(await text('#mergeAll'),/合|拼/);
    assert.equal(await el('[data-export-index]').count(),2);
    for(const i of [0,1]) assert.ok(await el(part(i)).isEnabled());
    assert.ok(await el('#saveFilm').isHidden());
    await fit();
  };
  // A white link on a transparent background still passes a browser tap test.
  async function readable(selector) {
    const contrast=await el(selector).evaluate(node=>{
      const style=getComputedStyle(node);
      const luminance=color=>{
        const channels=color.match(/[\d.]+/g).map(Number);
        if(channels.length===4 && channels[3]<1)return NaN;
        const [r,g,b]=channels.map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
        return .2126*r+.7152*g+.0722*b;
      };
      const x=luminance(style.color),y=luminance(style.backgroundColor);
      if(node.offsetHeight<44||parseFloat(style.opacity)<1)return 0;
      return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
    });
    assert.ok(contrast>=4.5,selector+' 的文字与按钮背景对比不足，或背景透明');
  }
  async function prepared(seconds) {
    await el('a#saveFilm[download]').waitFor({timeout:120000});
    await readable('#saveFilm');
    const name=await el('#saveFilm').getAttribute('download');
    assert.match(name,/昊好剪.*\.mp4$/i);
    assert.ok(await el('#fileName').isHidden(),'默认不显示容易误当网址的文件名');
    await tap('.locate summary');
    assert.ok((await text('#fileName')).includes(name), '文件名提示与下载链接不一致');
    await tap('.locate summary');
    assert.match(await text('#saveHint'),/还没保存|尚未保存/);
    assert.match(await text('#findHint'),/文件管理|下载/);
    await p.waitForFunction(t=>{
      const v=document.querySelector('#modal video');
      return v && v.readyState>=1 && Math.abs(v.duration-t)<.03;
    }, seconds);
    await fit();
    return name;
  }
  async function save(seconds) {
    const name=await prepared(seconds);
    const count=downloads.length;
    const [dl]=await Promise.all([p.waitForEvent('download'),tap('#saveFilm')]);
    assert.equal(await dl.failure(),null);
    assert.equal(dl.suggestedFilename(),name);
    assert.equal(downloads.length,count+1);
    assert.match(await text('#saveHint'),/下载/);
    const pictures=await inspect(p,await dl.path(),seconds);
    console.log(name, seconds+' 秒',seconds*25+' 帧，MP4 AVC/AAC');
    return pictures;
  }
  try {
    console.log(channel,browser.version());
    await p.goto(pathToFileURL(path.join(root,'index.html')).href);
    await tap('#demo');await el('#plan').waitFor();await at(0);
    await tap('#plan');await fill('#instructions','第1条 0秒到13秒');await tap('#run');
    await order('00:13.0');
    await tap('#clock');await fill('#goto',6);await tap('#setTime');await at(6);
    await tap('#split');await order('00:06.0','00:07.0');
    await tap('#editTime');await fill('#start',6);await fill('#end',12);await tap('#setTime');
    await at(6);await tap('#keep');await order('00:06.0','00:06.0');
    await tap('#export');await menu();

    await tap(part(0));const [first]=await save(6);
    await readable('#nextPart');await readable('#saveFilm');
    await tap('#nextPart');const [second]=await save(6);
    await tap('#back');await order('00:06.0','00:06.0');
    await tap('#export');await menu();await tap('#mergeAll');
    const merged=await save(12);
    const apart=distance(first,second);
    const errorsByPart=[distance(first,merged[0]),distance(second,merged[1])];
    assert.ok(apart>5,'两个单段取到了同一画面');
    assert.ok(errorsByPart.every(n=>n<apart/4),'单段与合成中的对应画面不符');
    console.log('前后片段差异',apart.toFixed(2),'合成对应误差',errorsByPart.map(n=>n.toFixed(2)));

    // 再从合成结果切回第二段，防止整个项目的缓存被误当成单段。
    await p.setViewportSize({width:320,height:640});
    await tap('#pickExport');await menu();await tap(part(1));await prepared(6);
    await tap('#back');await order('00:06.0','00:06.0');
    assert.equal(downloads.length,3,'只准备单段不应自动下载');
    assert.equal(new Set(downloads).size,3,'不同成片的文件名不能重复');
    ['第1段','第2段','合成'].forEach((tag,i)=>assert.ok(downloads[i].includes(tag)));

    // 重新打开后只列出点过保存的三个建议文件名，不包含只看过的预览。
    await p.reload();await tap('#findVideos');await fit();
    assert.match(await text('#modal'),/文件管理/);
    assert.deepEqual(await el('.recentNames li').allTextContents(),downloads.slice().reverse());
    await tap('#forgetNames');assert.equal(await el('.recentNames li').count(),0);
    await tap('#found');await p.reload();await tap('#findVideos');
    assert.equal(await el('.recentNames li').count(),0);
    await tap('#found');assert.ok(await el('#modal').isHidden());
    assert.deepEqual(errors,[]);
    console.log('13 秒分割、单段保存、下一段、合并、缓存切换、窄屏和查找下载记录通过');
  } catch (e) {
    console.error((await text('body')).slice(-720),errors);
    throw e;
  } finally { await browser.close(); }
}

run().catch(e=>{console.error(e);process.exitCode=1;});
