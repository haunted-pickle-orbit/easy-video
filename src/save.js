// The download history contains only suggested filenames, never input names.
// An optional copy of a finished movie is handled separately in shelf.js.
// The native bridge exists only in the installed offline Android edition.
const albumApp=typeof window.HaoAlbum?.begin==='function';
const requestedParts=new Set();
let writingFile=false;
const recentKey='haojian.recentDownloads.v1';
let recentNames=[];
try{
 const saved=JSON.parse(localStorage.getItem(recentKey));
 if(Array.isArray(saved))recentNames=saved.filter(n=>typeof n==='string'&&n.startsWith('昊好剪-')&&n.length<=64).slice(0,5);
}catch{/* Storage may be disabled or unavailable in a local file viewer. */}
function noteRequest(name){
 recentNames=[name,...recentNames.filter(s=>s!==name)].slice(0,5);
 try{localStorage.setItem(recentKey,JSON.stringify(recentNames))}catch{}
}
function showDownloads(){
 const album=window.HaoAlbum;
 const native=typeof album?.openAlbum==='function';
 const wechat=/MicroMessenger/i.test(navigator.userAgent);
 const steps=native?
  '<p>打开手机相册，点下方的<b>「相册」</b>，再点<b>「昊好剪」</b>。</p>'+
  '<button id="findAlbum" class="green">看最近保存的视频</button><p id="albumHint" role="status"></p>':
  '<p><b>先看下载记录，不用去百度搜。</b></p>'+
  '<p>① 在原来的浏览器点<b>菜单</b>（⋮ 或 ☰）。</p>'+
  '<p>② 点<b>「下载」</b>，也叫「下载管理」或「下载内容」。</p>'+
  '<p>③ 找刚才的<b>「昊好剪」</b>视频（.mp4 或 .webm），点开看。</p>'+
  '<p><b>没看到？</b>只点「导出」还没保存。回到剪辑页，点绿色的「保存」，再确认下载。</p>'+
  (wechat?'<p><b>微信里可能无法下载。</b>下次剪之前，先点右上角「···」，选「在浏览器打开」。换浏览器不会带走剪辑进度。</p>':'')+
  '<p>也可以看相册里的最近视频，或从手机桌面打开「文件管理」，在里面搜「昊好剪」。</p>';
 const recent=recentNames.length?'<b>最近点过保存的文件名</b><ul class="recentNames">'+recentNames.map(name=>'<li>'+esc(name)+'</li>').join('')+
  '</ul><small>'+(native?'这里只列出最近 5 个文件名。':'只记住本浏览器最近 5 个建议文件名。下载是否完成，请查看浏览器记录。')+'</small>'+
  '<button class="wide" id="forgetNames">清除记录（保留视频）</button>':'';
 dialog('找回保存的视频',steps+recent+'<button id="found" class="'+(native?'wide':'green')+'">知道了</button>');
 if(native)bind('findAlbum',()=>{
  const hint=$('#albumHint');
  hint.textContent='';
  try{if(album.openAlbum())return}catch{}
  hint.textContent='请打开手机相册，在「昊好剪」里找。';
 });
 if(recent)bind('forgetNames',()=>{
  recentNames=[];
  try{localStorage.removeItem(recentKey)}catch{}
  showDownloads();
 });
 bind('found',()=>modal.close());
}
function movieFilename(part,ext){
 const d=new Date(),two=v=>String(v).padStart(2,'0');
 const date=d.getFullYear()+two(d.getMonth()+1)+two(d.getDate());
 const stamp=two(d.getHours())+two(d.getMinutes())+two(d.getSeconds());
 const tag=part>=0?'第'+(part+1)+'段':clips.length>1?'合成':'视频';
 return '昊好剪-'+tag+'-'+date+'-'+stamp+'.'+ext;
}
function output(preview){
 if(!clips.length||!ready())return;
 if(!preview&&clips.length>1)return pickExport();
 return prepareMovie(-1,preview);
}
function pickExport(){
 const rows=clips.map((c,i)=>{
  const desc=prettyDuration(duration([c]))+(requestedParts.has(i)?(albumApp?' · 已存相册':' · 已点保存'):'');
  const poster=$('.tile[data-i="'+i+'"] img')?.src||c.poster;
  return '<button class="partChoice" data-export-index="'+i+'"><img src="'+esc(poster)+'" alt=""><span>单独导出第 '+(i+1)+' 段<small>'+desc+'</small></span>'+icon('ChevronRight',22)+'</button>';
 }).join('');
 dialog(albumApp?'选好就存入相册':'想怎么保存？',
  '<section class="exportChoices"><h3>分开保存</h3><p>每段一个文件，保存后可继续下一段。</p>'+
  '<div class="partList">'+rows+'</div>'+
  '<h3>合在一起</h3><button id="mergeAll" class="outline wide">合成 1 个视频</button>'+
  '<p class="joinDescription">共 '+clips.length+' 段，按当前顺序连起来 · '+prettyDuration(duration(clips))+'</p></section>');
 for(const btn of $$('[data-export-index]')){
  btn.onclick=()=>prepareMovie(Number(btn.dataset.exportIndex)).catch(fail);
 }
 bind('mergeAll',()=>prepareMovie(-1));
}
function recordExport(part,name){
 requestedParts.add(part);
 if(name)noteRequest(name);
 if(part<0||requestedParts.has(-1)||clips.every((_,i)=>requestedParts.has(i)))dirty=false;
}
function nextSave(part){
 const next=$('#nextPart');
 let i=clips.findIndex((_,i)=>i>part&&!requestedParts.has(i));
 if(i<0)i=clips.findIndex((_,i)=>!requestedParts.has(i));
 next.hidden=i<0;
 if(i<0){
  $('#saveHint').textContent+=albumApp?' 全部 '+clips.length+' 段都已保存。':' 每段都已点过保存，请核对 '+clips.length+' 个文件。';
  return;
 }
 next.textContent='继续导出第 '+(i+1)+' 段';
 bind('nextPart',()=>prepareMovie(i));
}
async function prepareMovie(part,preview=false){
 const separate=part>=0, multi=clips.length>1;
 const parts=separate?[clips[part]]:clips;
 // Bound memory on phones. A split can create two different clips from one File.
 if(!cache||cache.part!==part){
  releaseMovie();
  cache={...await renderMovie(parts,false,part),part};
 }
 const {file,url}=cache;
 const ext=file.type==='video/mp4'?'mp4':'webm';
 const filename=movieFilename(part,ext);
 const label=separate?'第 '+(part+1)+' 段':multi?'合成视频':'视频';
 const title=preview?(multi?'预览合成视频':'预览视频'):label+'已准备好';
 const saveText='保存'+(separate||multi?label:'')+' '+ext.toUpperCase();
 const size=prettyDuration(duration(parts))+' · '+(file.size/1048576).toFixed(1)+' MB';
 if(albumApp)return albumResult({part,preview,file,url,filename,size,label,ext});
 const embedded=/MicroMessenger|wxwork|\bwv\b|baiduboxapp|QQ\/\d/i.test(navigator.userAgent);
 const saveAs=!embedded&&typeof window.showSaveFilePicker==='function'&&window.isSecureContext;
 const find=embedded?'没有下载提示？先别退出。微信等应用可能拦截下载，文件名不用拿去百度搜。':'在这个浏览器点「菜单」→「下载」或「下载管理」，打开最新的视频。不用去百度搜。';
 dialog(title,'<section class="savePanel">'+
  '<video controls playsinline '+(preview?'autoplay':'poster="'+esc(cache.poster||parts[0].poster)+'"')+' src="'+url+'"></video>'+
  '<div class="saveSummary">'+(multi&&!separate?clips.length+' 段合成 1 个视频 · ':'')+size+'</div>'+
  (ext==='webm'?'<p>本次生成 WebM，部分相册可能无法播放。</p>':'')+
  '<a class="green downloadAction" id="saveFilm" href="'+url+'" download="'+filename+'">'+icon('Download')+saveText+'</a>'+
  '<div role="status" id="saveHint">还没保存到下载目录。点上面的绿色按钮下载。</div>'+
  (separate?'<button id="nextPart" class="outline wide" hidden></button>':'')+
  '<button id="keepHere" class="wide outline" hidden>留一份在昊好剪里</button><div id="shelfStatus" role="status"></div>'+
  '<button id="shareVideo" class="wide outline" hidden>用系统分享视频</button>'+
  '<div class="locate"><strong>'+(embedded?'点了保存没反应？':'保存后去哪儿找？')+'</strong><p id="findHint">'+find+'</p><details><summary>查看文件名</summary><div id="fileName">'+filename+'</div></details></div>'+
  (saveAs?'<button id="saveAs" class="wide">自己选择保存位置</button>':'')+
  '<div class="row">'+(multi?'<button id="pickExport">重选片段</button>':'')+'<button id="back">继续剪辑</button></div></section>');
 const link=$('#saveFilm'),hint=$('#saveHint'),next=$('#nextPart');
 setupShelf(file,filename);
 const share=$('#shareVideo');
 try{
  if(typeof navigator.share==='function'&&navigator.canShare){
   const files=[new File([file],filename,{type:file.type})];
   if(navigator.canShare({files})){
    share.hidden=false;
    bind('shareVideo',async()=>{
     if(writingFile)return;
     try{
      await navigator.share({files});
      hint.textContent='请到刚才选择的应用里确认视频。';
     }catch(e){
      hint.textContent=e.name==='AbortError'?'已取消分享，视频还在这里。':'这里不能分享视频，可以试试保存按钮。';
     }
    });
   }
  }
 }catch{/* A WebView may expose sharing but reject file capability checks. */}
 const markRequest=(writtenName)=>{
  recordExport(part,!writtenName||writtenName===filename?filename:null);
  hint.classList.add('requested');
  hint.textContent=writtenName?'已写入你选择的位置。':embedded?'已请求下载。没弹出提示就先别关，视频可能还没保存。':'已请求下载。若有提示请确认，然后到浏览器菜单查看。';
  $('#fileName').textContent=writtenName||filename;
  $('#findHint').textContent=writtenName?'请到刚才选的文件夹里查找。':find;
  link.textContent='再次下载 '+ext.toUpperCase();
  link.classList.add('repeat');
  if(next)nextSave(part);
 };
 bind('saveFilm',()=>{if(!writingFile)markRequest()});
 if(saveAs)bind('saveAs',async()=>{
  if(writingFile)return;
  writingFile=true;
  const buttons=$$('#modal button');
  buttons.forEach(btn=>btn.disabled=true);
  link.removeAttribute('href');
  let timer;
  try{
   hint.textContent='请在弹出的窗口选择位置，取消后可直接下载。';
   const picker=window.showSaveFilePicker({suggestedName:filename,types:[{description:'视频',accept:{[file.type]:['.'+ext]}}]});
   const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('未打开选择窗口')),30000)});
   const handle=await Promise.race([picker,timeout]);
   clearTimeout(timer);
   if(!modal.open||!link.isConnected)return;
   hint.textContent='正在写入，请不要关闭页面…';
   const stream=await handle.createWritable();
   try{await stream.write(file);await stream.close()}catch(e){await stream.abort().catch(()=>{});throw e}
   if(modal.open&&link.isConnected)markRequest(handle.name);
  }catch(e){
   hint.textContent=e.name==='AbortError'?'已取消另存，仍可点上方按钮下载。':'无法写入这个位置，请点上方按钮下载。';
  }finally{
   clearTimeout(timer);
   writingFile=false;
   link.href=url;
   buttons.forEach(btn=>btn.disabled=false);
  }
 });
 if(multi)bind('pickExport',pickExport);
 bind('back',()=>modal.close());
}
