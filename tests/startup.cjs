// 模拟微信标识、慢加载及能力缺失。没有连接真机，不启动本地服务器。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const file = path.resolve(__dirname, '..', 'index.html');
const sample = path.resolve(__dirname, '..', 'practice', 'demo.mp4');
const url = pathToFileURL(file).href;
const ua = 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 Chrome/113.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.49';
const out = process.argv[2];
const channel = process.env.BROWSER_CHANNEL || 'msedge';
const errors = [];

async function run() {
  const browser = await chromium.launch({ channel, headless:true, chromiumSandbox:true });
  async function open(mode, width=360) {
    const p = await browser.newPage({viewport:{width,height:740},isMobile:true,hasTouch:true,
      offline:true,serviceWorkers:'block',userAgent:ua,javaScriptEnabled:mode!=='noscript'});
    p.setDefaultTimeout(9000);
    p.on('pageerror', e => errors.push(e.message));
    p.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
    await p.addInitScript(mode=>{
      // Avoid modifying the machine clipboard, exercise both success and permission denial.
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{
        if (mode==='unsupported') throw Error('permission denied');
        window.testClipboard=t;
      }}});
      document.execCommand=()=>false;
      if(mode==='unsupported') Object.defineProperty(window,'VideoEncoder',{value:undefined});
      if(mode==='compat') HTMLDialogElement.prototype.showModal=undefined;
    },mode);
    if(mode==='slow' || mode==='failed') {
      const html=fs.readFileSync(file,'utf8');
      const chunks=html.split('<script>');
      assert.equal(chunks.length,6);
      // Replace missing or delayed scripts with inert tags. Re-enable one at a time.
      const staged=chunks.map((c,i)=>i===0?c:((mode==='slow'?i>=3:i===2)?'<script type="text/plain" data-part="'+i+'">':'<script>')+c).join('');
      await p.route(url,route=>route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:staged.replace("document.addEventListener('DOMContentLoaded', function () {","document.addEventListener('testcomplete', function () {")}));
    }
    await p.goto(url);
    if (mode!=='noscript') await p.locator('#opening').waitFor();
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    return p;
  }
  async function shot(p,name){
    if(!out)return;
    fs.mkdirSync(out,{recursive:true});
    await p.screenshot({path:path.join(out,'wx-'+name+'.png'),animations:'disabled'});
  }
  async function load(p,list){
    for(const n of list)await p.evaluate(n=>{
      const s=document.createElement('script');
      s.textContent=document.querySelector('script[data-part="'+n+'"]').textContent;
      document.body.appendChild(s);
    },n);
  }
  async function pick(p,what=sample){
    const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.locator('#files').tap()]);
    await chooser.setFiles(what);
  }
  const playing=p=>p.waitForFunction(()=>document.querySelector('#screen video').readyState>=2 && !document.querySelector('#editor').hidden);
  try {
    let p=await open('normal',390);
    await shot(p,'home');
    assert.match(await p.innerText('#opening'),/在浏览器打开/);
    await p.tap('#copyLink');
    assert.equal(await p.evaluate(()=>window.testClipboard),await p.inputValue('#address'));
    // The browser may never return a result from the OS chooser.
    const [ignored] = await Promise.all([p.waitForEvent('filechooser'),p.tap('#files')]);
    await p.waitForSelector('#notice[data-picker]');
    assert.match(await p.innerText('#notice'),/微信右上角/);
    await ignored.setFiles([]);
    await p.tap('#demo');await playing(p);await p.close();
    p=await open('normal');
    await p.evaluate(()=>{Mediabunny.Input.prototype.getPrimaryVideoTrack=async()=>null;});
    await p.tap('#demo');await p.waitForFunction(()=>document.querySelector('#watch video').readyState>=2);
    await p.tap('#endWatch');await p.close();

    p=await open('unsupported',320);
    await p.tap('#copyLink');assert.match(await p.innerText('#copied'),/长按/);
    await p.tap('#demo');await p.waitForFunction(()=>document.querySelector('#watch video').readyState>=2);
    await shot(p,'preview');
    await p.tap('#endWatch');assert.ok(await p.isHidden('#watch'));
    await pick(p);await p.waitForFunction(()=>document.querySelector('#watch video').readyState>=2);
    await p.tap('#endWatch');await p.close();
    console.log('微信提示、复制与拒绝授权、无编码器时示例和文件预览、关闭通过');

    p=await open('slow');
    await p.tap('#demo');assert.match(await p.innerText('#boot'),/加载课堂示例/);
    await load(p,[3,4,5]);await playing(p);await p.close();
    p=await open('slow');await pick(p);assert.match(await p.innerText('#boot'),/已收到选择/);
    await load(p,[3,4]);await playing(p);await p.close();

    p=await open('failed');
    await p.tap('#help');assert.match(await p.innerText('#boot'),/微调/);
    await p.tap('#demo');await p.waitForFunction(()=>document.querySelector('#watch video').readyState>=2);
    await p.close();
    p=await open('noscript');
    assert.ok(await p.isHidden('#choose'));assert.match(await p.innerText('body'),/当前窗口无法运行剪辑工具/);await p.close();
    console.log('加载中提前点示例和文件、核心脚本缺失、禁用脚本通过');

    p=await open('compat');await p.tap('#help');await p.tap('#got');
    await pick(p,{name:'坏文件.mp4',mimeType:'video/mp4',buffer:Buffer.from('invalid')});
    await p.waitForSelector('#filetitle');await p.tap('#close');
    await p.evaluate(()=>{window.oldTrack=Mediabunny.Input.prototype.getPrimaryVideoTrack;Mediabunny.Input.prototype.getPrimaryVideoTrack=()=>new Promise(()=>{});});
    await p.tap('#demo');await p.tap('#cancel');
    await p.waitForSelector('#modal',{state:'hidden'});
    await p.evaluate(()=>{Mediabunny.Input.prototype.getPrimaryVideoTrack=window.oldTrack;});
    await p.tap('#demo');await playing(p);
    await p.tap('#options');await p.tap('#close');assert.ok(await p.isHidden('#modal'));await p.close();
    assert.deepEqual(errors,[]);
    console.log('旧版弹窗、坏文件、读取卡住后取消和重试通过',channel,browser.version());
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e,errors);process.exitCode=1});
