// Exercise the WebView bridge and embedded-browser affordances without a phone.
const {chromium}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const url=pathToFileURL(path.resolve(__dirname,'..','index.html')).href;
(async()=>{
 const b=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true,chromiumSandbox:true});
 try{
  for(const installed of [true,false]){
   const p=await b.newPage({offline:true,viewport:{width:360,height:740},hasTouch:true,isMobile:true,
    userAgent:'Mozilla/5.0 (Linux; Android 14) '+(installed?'wv':'MicroMessenger/8.0')});
   p.setDefaultTimeout(60000);
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   p.on('download',()=>errors.push('unexpected download'));
   await p.addInitScript(installed=>{
    window.test={mode:'fail',count:0};
    const s=window.test;
    Object.defineProperty(window,'showSaveFilePicker',{value:()=>{throw Error('unavailable')}});
    Object.defineProperty(navigator,'canShare',{value:({files})=>files[0].size>0});
    Object.defineProperty(navigator,'share',{value:async({files})=>{
     s.shared=files[0].name;
     if(s.mode==='fail')throw new DOMException('cancel','AbortError');
    }});
    if(installed)window.HaoAlbum={
     begin(name,size){Object.assign(s,{size,name,bytes:0});s.count++;return true},
     append(data){s.bytes+=atob(data).length;return s.mode!=='fail'},
     abort(){s.abort=true},finish(){return s.mode==='short'?'':s.name},
     openAlbum(){s.played=true;return true},recover(){s.pick=true}
    };
   },installed);
   const tap=id=>p.locator('#'+id).tap();
   const visible=id=>p.locator('#'+id).waitFor();
   const mode=value=>p.evaluate(v=>window.test.mode=v,value);
   await p.goto(url);
   assert.equal(p.url(),url);
   assert.match(await p.title(),/昊好剪/);
   if(installed){
    assert.ok(await p.locator('#androidApp').isHidden());
    await tap('recoverVideo');assert.ok(await p.evaluate(()=>window.test.pick));
   }else assert.ok(await p.locator('#androidApp').isVisible());
   await tap('demo');await tap('plan');await p.fill('#instructions','第1条 0秒到1秒');await tap('run');
   if(installed){
    await tap('preview');await visible('putAlbum');
    assert.equal(await p.evaluate(()=>window.test.count),0);
    await tap('putAlbum');await visible('putAlbum');
    await p.waitForFunction(()=>window.test.abort);
    assert.match(await p.innerText('#modal h2'),/还没存好/);
    await mode('short');await tap('putAlbum');
    await p.waitForFunction(()=>window.test.count===2&&document.querySelector('#putAlbum'));
    assert.match(await p.innerText('#modal h2'),/还没存好/);
    await mode('ok');await tap('putAlbum');await visible('openAlbum');
    assert.match(await p.innerText('#modal h2'),/已存入相册/);
    await tap('openAlbum');
    const s=await p.evaluate(()=>window.test);
    assert.ok(s.played&&s.bytes>0&&s.size===s.bytes);
    await tap('back');await tap('export');await visible('openAlbum');
    assert.equal(await p.evaluate(()=>window.test.count),3);
    await tap('back');await tap('plan');await p.fill('#instructions','第1条 0秒到1秒\n第1条 1秒到2秒');await tap('run');
    await tap('export');await p.locator('[data-export-index="0"]').tap();await visible('nextPart');
    assert.match(await p.evaluate(()=>window.test.name),/第1段/);
    await tap('nextPart');await visible('openAlbum');
    assert.match(await p.evaluate(()=>window.test.name),/第2段/);
    assert.match(await p.innerText('#saveHint'),/全部 2 段/);
   }else{
    await tap('export');await visible('saveFilm');await visible('keepHere');
    assert.ok(await p.locator('#saveAs').isHidden());
    assert.ok(await p.locator('#fileName').isHidden());
    await tap('shareVideo');
    assert.match(await p.innerText('#saveHint'),/已取消分享/);
    await mode('ok');await tap('shareVideo');
    assert.match(await p.evaluate(()=>window.test.shared),/昊好剪.*\.mp4/);
    assert.match(await p.innerText('#saveHint'),/确认视频/);
   }
   assert.ok(await p.locator('#modal').evaluate(m=>m.scrollWidth<=m.clientWidth+1));
   assert.deepEqual(errors,[]);
   await p.close();
   console.log(installed?'App: preview, partial writes, retry, album, separate clips OK':'Embedded: unsupported picker hidden, sharing and cancel OK');
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
