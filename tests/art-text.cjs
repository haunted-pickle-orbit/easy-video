// node tests/art-text.cjs. Six identical classroom clips differ only in caption art.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

async function run(){
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true,chromiumSandbox:true});
 try{
  const p=await browser.newPage({viewport:{width:320,height:640},isMobile:true,hasTouch:true,
   offline:true,serviceWorkers:'block',acceptDownloads:true});
  p.setDefaultTimeout(12000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,180))});
  const el=s=>p.locator(s),tap=s=>el(s).tap();
  const styles=['classic','gold','peach','wave','ink','mint'];
  const caption='荷塘里的小伙伴';
  const selected=async style=>{
   assert.deepEqual(await el('[data-caption-style][aria-pressed=true]').evaluateAll(bs=>bs.map(b=>b.dataset.captionStyle)),[style]);
  };
  const open=async(i,how='#captionShortcut')=>{
   await tap('.tile[data-i="'+i+'"]');
   await p.waitForFunction(()=>{
    const v=document.querySelector('#screen video');
    return v.readyState>=2&&!v.seeking;
   });
   await tap(how);
  };
  await p.goto(pathToFileURL(path.resolve(__dirname,'..','index.html')).href);
  assert.match(await p.title(),/昊好剪/);
  await tap('#demo');await tap('#plan');
  const rows=styles.map((style,i)=>({source:1,start:0,end:.32,caption,captionSize:3,
   captionStyle:i===0?undefined:i===1?'unknown':style}));
  await el('#instructions').fill(JSON.stringify(rows));await tap('#run');
  await open(0);await selected('classic');
  assert.equal(await el('[data-caption-style]').count(),6);
  assert.ok(await el('#modal').evaluate(m=>m.scrollWidth<=m.clientWidth+1&&
   [...m.querySelectorAll('[data-caption-style]')].every(b=>b.clientHeight>=44&&b.clientWidth>=44)));
  // Capture the live preview for comparison, without calling any application APIs.
  for(const style of styles){
   await tap('[data-caption-style="'+style+'"]');await selected(style);
   await el('#captionPreview').evaluate(cv=>{
    (window.samples??=[]).push(cv.getContext('2d').getImageData(230,410,500,100).data);
   });
  }
  await tap('#close');
  await open(0,'#options');await selected('classic');
  await el('#caption').fill('课堂精彩');await tap('[data-caption-size="1"]');
  await tap('[data-caption-style="wave"]');await tap('#styleAll');await tap('#saveOpt');
  await open(2);await selected('wave');
  assert.equal(await el('#caption').inputValue(),caption);
  assert.equal(await el('[data-caption-size="3"]').getAttribute('aria-pressed'),'true');
  await tap('#close');await tap('#undo');
  await open(0);await selected('classic');assert.equal(await el('#caption').inputValue(),caption);
  await tap('#close');await open(2);await selected('peach');await tap('#close');
  await open(1);await selected('classic');
  await tap('[data-caption-style="gold"]');await tap('#saveOpt');
  await open(1,'#options');await selected('gold');await tap('#close');
  await tap('#export');await tap('#mergeAll');await el('#saveFilm').waitFor({timeout:60000});
  const [download]=await Promise.all([p.waitForEvent('download'),tap('#saveFilm')]);
  assert.equal(await download.failure(),null);
  const data=fs.readFileSync(await download.path()).toString('base64');
  const results=await p.evaluate(async b64=>{
   const B=window.Mediabunny;
   const video=new Blob([Uint8Array.from(atob(b64),ch=>ch.charCodeAt(0))]);
   const input=new B.Input({source:new B.BlobSource(video),formats:B.ALL_FORMATS});
   try{
    const track=await input.getPrimaryVideoTrack(),sink=new B.CanvasSink(track),matches=[];
    for(let i=0;i<window.samples.length;i++){
     const {canvas}=await sink.getCanvas(i*.32+.16);
     const film=canvas.getContext('2d').getImageData(230,410,500,100).data;
     // Codec noise is expected. Compare the same region to *all* six previews.
     const differences=window.samples.map(sample=>{
      let total=0;
      for(let k=0;k<sample.length;k+=4){
       for(let j=k;j<k+3;j++)total+=Math.abs(film[j]-sample[j]);
      }
      return total/(sample.length*.75);
     });
     const best=Math.min(...differences);
     matches.push({closest:differences.indexOf(best),error:+best.toFixed(2)});
    }
    return {seconds:await track.computeDuration(),matches};
   }finally{input.dispose()}
  },data);
  console.log(results);
  assert.ok(Math.abs(results.seconds-1.92)<.001);
  assert.deepEqual(results.matches.map(m=>m.closest),[0,1,2,3,4,5]);
  assert.ok(results.matches.every(m=>m.error<18));
  assert.deepEqual(errors,[]);
  console.log('六种花字、旧剪辑单兼容、窄屏、批量应用、撤销和导出回读通过');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
