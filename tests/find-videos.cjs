// Browser downloads and Android album help. No actual media library is opened.
const {chromium}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const url=pathToFileURL(path.resolve(__dirname,'..','index.html')).href;

async function run(){
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true,chromiumSandbox:true});
 try{
  const p=await browser.newPage({offline:true,viewport:{width:320,height:640},isMobile:true,hasTouch:true});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,180))});
  p.setDefaultTimeout(8000);
  const tap=id=>p.locator('#'+id).tap();
  const modal=p.locator('#modal');
  async function openHelp(){
   await tap('findVideos');
   assert.ok(await modal.isVisible());
   assert.ok(await modal.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
   return modal.innerText();
  }
  await p.goto(url);
  assert.equal(p.url(),url);
  assert.match(await p.title(),/昊好剪/);
  const web=await openHelp();
  assert.match(web,/不用去百度搜/);
  assert.match(web,/浏览器[\s\S]*菜单[\s\S]*下载管理[\s\S]*\.mp4[\s\S]*\.webm[\s\S]*文件管理/);
  assert.match(web,/只点「导出」还没保存/);
  assert.doesNotMatch(web,/微信/);
  assert.equal(await p.locator('#findAlbum').count(),0);
  await tap('found');
  assert.ok(await modal.isHidden());

  await p.addInitScript(()=>Object.defineProperty(navigator,'userAgent',{value:navigator.userAgent+' MicroMessenger/8.0'}));
  await p.reload();
  assert.match(await openHelp(),/微信[\s\S]*在浏览器打开/);
  await tap('found');

  // A bridge may report failure or throw when there is no recent movie.
  await p.addInitScript(()=>{
   window.albumCalls=0;
   window.HaoAlbum={openAlbum(){
    ++window.albumCalls;
    if(window.albumCalls===1)return false;
    if(window.albumCalls===2)throw new Error('No gallery');
    return true;
   }};
  });
  await p.reload();
  const native=await openHelp();
  assert.match(native,/相册[\s\S]*昊好剪/);
  assert.doesNotMatch(native,/浏览器|下载|百度|文件管理|微信/);
  assert.equal(await p.innerText('#findAlbum'),'看最近保存的视频');
  assert.equal(await p.evaluate(()=>window.albumCalls),0);
  for(let i=0;i<2;i++){
   await tap('findAlbum');
   assert.match(await p.innerText('#albumHint'),/手机相册[\s\S]*昊好剪/);
  }
  await tap('findAlbum');
  assert.equal(await p.evaluate(()=>window.albumCalls),3);
  assert.equal(await p.innerText('#albumHint'),'');
  await tap('found');
  assert.ok(await modal.isHidden());
  assert.deepEqual(errors,[]);
  console.log('窄屏查找下载、微信提示、安卓相册提示、模拟查看成片失败及重试通过。');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
