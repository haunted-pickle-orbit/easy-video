// The original media and encoded blobs stay in this tab. Only our own suggested
// filenames are kept for looking up recent downloads, never source filenames.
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
 const recent=recentNames.length?'<b>最近点过保存的文件名</b><ul class="recentNames">'+recentNames.map(name=>'<li>'+esc(name)+'</li>').join('')+
  '</ul><small>只记住本浏览器最近 5 个建议文件名。下载是否完成，请查看浏览器记录。</small>'+
  '<button class="wide" id="forgetNames">清除记录（保留视频）</button>':'';
 dialog('找回保存的视频',
  '<p>打开手机的「文件管理」，搜索 <b>昊好剪</b>。也可以打开浏览器菜单，查看「下载」或「下载内容」。</p>'+
  '<p>只点「导出」还没保存。请回到剪辑页，点绿色的「保存」按钮，再确认下载。下载的文件不一定出现在相册里。</p>'+
  recent+'<button id="found" class="green">知道了</button>');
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
  const desc=prettyDuration(duration([c]))+(requestedParts.has(i)?' · 已点保存':'');
  const poster=$('.tile[data-i="'+i+'"] img')?.src||c.poster;
  return '<button class="partChoice" data-export-index="'+i+'"><img src="'+esc(poster)+'" alt=""><span>单独导出第 '+(i+1)+' 段<small>'+desc+'</small></span>'+icon('ChevronRight',22)+'</button>';
 }).join('');
 dialog('想怎么保存？',
  '<section class="exportChoices"><h3>分开保存</h3><p>每段一个文件，保存后可继续下一段。</p>'+
  '<div class="partList">'+rows+'</div>'+
  '<h3>合在一起</h3><button id="mergeAll" class="outline wide">合成 1 个视频</button>'+
  '<p class="joinDescription">共 '+clips.length+' 段，按当前顺序连起来 · '+prettyDuration(duration(clips))+'</p></section>');
 for(const btn of $$('[data-export-index]')){
  btn.onclick=()=>prepareMovie(Number(btn.dataset.exportIndex)).catch(fail);
 }
 bind('mergeAll',()=>prepareMovie(-1));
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
 const saveAs=typeof window.showSaveFilePicker==='function' && window.isSecureContext;
 const find='在「文件管理」里搜「昊好剪」，或查浏览器的下载记录。';
 dialog(title,'<section class="savePanel">'+
  '<video controls playsinline '+(preview?'autoplay':'')+' src="'+url+'"></video>'+
  '<div class="saveSummary">'+(multi&&!separate?clips.length+' 段合成 1 个视频 · ':'')+size+'</div>'+
  (ext==='webm'?'<p>本次生成 WebM，部分相册可能无法播放。</p>':'')+
  '<a class="green downloadAction" id="saveFilm" href="'+url+'" download="'+filename+'">'+icon('Download')+saveText+'</a>'+
  '<div role="status" id="saveHint">还没保存，请点上面的绿色按钮。</div>'+
  (separate?'<button id="nextPart" class="outline wide" hidden></button>':'')+
  '<div class="locate"><strong>保存后去哪儿找？</strong><p id="findHint">'+find+'</p><div id="fileName">'+filename+'</div></div>'+
  (saveAs?'<button id="saveAs" class="wide">自己选择保存位置</button>':'')+
  '<div class="row">'+(multi?'<button id="pickExport">重选片段</button>':'')+'<button id="back">继续剪辑</button></div></section>');
 const link=$('#saveFilm'),hint=$('#saveHint'),next=$('#nextPart');
 const markRequest=(writtenName)=>{
  requestedParts.add(part);
  if(!writtenName||writtenName===filename)noteRequest(filename);
  if(!separate||requestedParts.has(-1)||clips.every((_,i)=>requestedParts.has(i)))dirty=false;
  hint.classList.add('requested');
  hint.textContent=writtenName?'已写入你选择的位置。':'已请求下载。若有提示，请确认保存。';
  $('#fileName').textContent=writtenName||filename;
  $('#findHint').textContent=writtenName?'请到刚才选的文件夹里查找。':find;
  link.textContent='再次下载 '+ext.toUpperCase();
  link.classList.add('repeat');
  if(!next)return;
  let i=clips.findIndex((_,i)=>i>part&&!requestedParts.has(i));
  if(i<0)i=clips.findIndex((_,i)=>!requestedParts.has(i));
  if(i<0){
   next.hidden=true;
   hint.textContent+=' 每段都已点过保存，请核对 '+clips.length+' 个文件。';
  }else{
   next.textContent='继续导出第 '+(i+1)+' 段';
   next.hidden=false;
   bind('nextPart',()=>prepareMovie(i));
  }
 };
 bind('saveFilm',()=>{if(!writingFile)markRequest()});
 if(saveAs)bind('saveAs',async()=>{
  if(writingFile)return;
  writingFile=true;
  const buttons=$$('#modal button');
  buttons.forEach(btn=>btn.disabled=true);
  link.removeAttribute('href');
  try{
   const handle=await window.showSaveFilePicker({suggestedName:filename,types:[{description:'视频',accept:{[file.type]:['.'+ext]}}]});
   if(!modal.open||!link.isConnected)return;
   hint.textContent='正在写入，请不要关闭页面…';
   const stream=await handle.createWritable();
   try{await stream.write(file);await stream.close()}catch(e){await stream.abort().catch(()=>{});throw e}
   if(modal.open&&link.isConnected)markRequest(handle.name);
  }catch(e){
   hint.textContent=e.name==='AbortError'?'已取消另存，仍可点上方按钮下载。':'无法写入这个位置，请点上方按钮下载。';
  }finally{
   writingFile=false;
   link.href=url;
   buttons.forEach(btn=>btn.disabled=false);
  }
 });
 if(multi)bind('pickExport',pickExport);
 bind('back',()=>modal.close());
}
