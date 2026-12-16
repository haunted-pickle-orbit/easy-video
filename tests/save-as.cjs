// Exercise the optional save dialog without choosing, creating or overwriting a real user file.
const {chromium}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
async function run(){
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true,chromiumSandbox:true});
 try{
  const p=await browser.newPage({offline:true,viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('download',()=>errors.push('自选路径不应同时触发浏览器下载'));
  await p.addInitScript(()=>{
   Object.defineProperty(window,'showSaveFilePicker',{value:async ({suggestedName})=>{
    if(window.mode==='cancel')throw new DOMException('取消','AbortError');
    return {name:suggestedName,async createWritable(){
     return {
      async write(file){
       if(window.mode==='fail')throw Error('拒绝写入');
       window.written=file.size;
      },
      async abort(){window.aborted=true},
      async close(){await new Promise(resolve=>{window.finishWriting=resolve})}
     };
    }};
   }});
  });
  await p.goto(pathToFileURL(path.resolve(__dirname,'..','index.html')).href);
  const tap=id=>p.locator('#'+id).tap();
  const mode=state=>p.evaluate(state=>window.mode=state,state);
  await tap('demo');await tap('plan');await p.fill('#instructions','第1条 0秒到1秒');await tap('run');
  await tap('export');await p.waitForSelector('#saveAs');
  const original=await p.getAttribute('#saveFilm','href');
  await mode('cancel');await tap('saveAs');
  assert.match(await p.innerText('#saveHint'),/已取消/);
  assert.equal(await p.getAttribute('#saveFilm','href'),original);
  await mode('fail');await tap('saveAs');
  assert.match(await p.innerText('#saveHint'),/无法写入/);
  assert.ok(await p.evaluate(()=>window.aborted));
  await mode('success');await tap('saveAs');
  await p.waitForFunction(()=>window.finishWriting!=null);
  assert.equal(await p.getAttribute('#saveFilm','href'),null);
  assert.ok(await p.isDisabled('#back'));
  await p.keyboard.press('Escape');
  assert.ok(await p.isVisible('#modal'));
  await p.evaluate(()=>window.finishWriting());
  assert.ok(await p.evaluate(()=>window.written>0));
  assert.match(await p.innerText('#saveHint'),/已写入/);
  assert.equal(await p.getAttribute('#saveFilm','href'),original);
  await tap('back');assert.deepEqual(errors,[]);
  console.log('另存位置模拟测试通过。取消、失败后重试、写入锁定、关闭文件后提示已保存。');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
