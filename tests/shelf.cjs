// Optional in-browser backup. Use only the bundled example in a new profile.
const {chromium}=require('playwright');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const url=pathToFileURL(path.resolve(__dirname,'..','index.html')).href;

async function run(){
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true,chromiumSandbox:true});
 try{
  const page=await browser.newPage({offline:true,viewport:{width:320,height:640},hasTouch:true,isMobile:true,acceptDownloads:true});
  const errors=[],downloads=[];
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  page.on('download',d=>downloads.push(d.suggestedFilename()));
  const tap=id=>page.locator('#'+id).tap();
  const visible=id=>page.locator('#'+id).waitFor({state:'visible'});
  const status=text=>page.waitForFunction(t=>document.querySelector('#shelfStatus')?.textContent.includes(t),text);
  const fit=async()=>assert.ok(await page.locator('#modal').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
  async function exportClip(seconds){
   await tap('demo');await tap('plan');
   await page.fill('#instructions','第1条 0秒到'+seconds+'秒');
   await tap('run');await tap('export');
   await page.locator('#saveFilm').waitFor({state:'visible',timeout:120000});
   return page.getAttribute('#saveFilm','download');
  }
  async function confirmAction(id,accept,label){
   const prompt=page.waitForEvent('dialog');
   const done=tap(id);
   const box=await prompt;
   assert.equal(box.type(),'confirm');
   assert.match(box.message(),label);
   if(accept)await box.accept();else await box.dismiss();
   await done;
  }
  async function reopen(seconds){
   await page.reload();await tap('shelfHome');await visible('shelfDownload');await fit();
   await page.waitForFunction(t=>{
    const v=document.querySelector('#modal video');
    return v?.readyState>=1&&Math.abs(v.duration-t)<.05;
   },seconds);
  }
  await page.goto(url);
  assert.equal(page.url(),url);
  assert.match(await page.title(),/昊好剪/);
  assert.ok(await page.isHidden('#shelfHome'));
  const name=await exportClip(1);await visible('keepHere');await fit();
  await status('同一浏览器');
  assert.ok(await page.locator('#shelfHome').evaluate(n=>n.hidden));
  // Simulate a failed transaction after put, not just a synchronous exception.
  async function failNextWrite(){
   await page.evaluate(()=>{
    const put=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(...args){
     const pending=put.apply(this,args);
     IDBObjectStore.prototype.put=put;
     this.transaction.abort();
     return pending;
    };
   });
  }
  await failNextWrite();await tap('keepHere');await status('没存好');
  assert.ok(await page.locator('#shelfHome').evaluate(n=>n.hidden));
  await tap('keepHere');await status('已留');
  assert.deepEqual(downloads,[]);
  await reopen(1);
  const [dl]=await Promise.all([page.waitForEvent('download'),tap('shelfDownload')]);
  assert.equal(dl.suggestedFilename(),name);
  assert.ok(fs.statSync(await dl.path()).size>1000);
  await tap('shelfClose');
  await exportClip(2);await visible('keepHere');
  await confirmAction('keepHere',false,/替换/);
  await failNextWrite();await confirmAction('keepHere',true,/替换/);
  await status('没存好');await reopen(1);
  await tap('shelfClose');await exportClip(2);
  await confirmAction('keepHere',true,/替换/);await status('已留');await reopen(2);
  await confirmAction('shelfDelete',false,/删除/);
  await visible('shelfDownload');
  await confirmAction('shelfDelete',true,/删除/);
  await page.locator('#modal').waitFor({state:'hidden'});
  // A storage failure must not block regular export.
  await page.addInitScript(()=>Object.defineProperty(window,'indexedDB',{get(){throw new DOMException('disabled','SecurityError')}}));
  await page.reload();await exportClip(1);
  assert.ok(await page.isHidden('#keepHere'));
  assert.equal(downloads.length,1);
  assert.deepEqual(errors,[]);
  console.log('暂存、刷新播放、下载、替换及删除确认、写入中断保留旧视频、禁用存储和窄屏通过。');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
