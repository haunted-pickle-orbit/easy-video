// Only the locally bundled Android editor provides HaoAlbum. A browser
// download is never treated as confirmation of a MediaStore write.
async function putAlbumVideo(file,name,progress){
 const bridge=window.HaoAlbum;
 if(!bridge.begin(name,file.size))throw Error('无法创建相册文件');
 try{
  // Bound the bridge's temporary memory even for long clips.
  const size=192*1024;
  for(let i=0;i<file.size;i+=size){
   const part=file.slice(i,i+size);
   const data=await new Promise((ok,fail)=>{
    const reader=new FileReader();
    reader.onload=()=>ok(reader.result.split(',')[1]);
    reader.onerror=reader.onabort=()=>fail(Error('读取失败'));
    reader.readAsDataURL(part);
   });
   if(!bridge.append(data))throw Error('写入失败');
   progress.value=(i+part.size)/file.size;
  }
  const actual=bridge.finish();
  if(!actual)throw Error('相册未确认写入');
  return actual;
 }catch(error){
  bridge.abort();
  throw error;
 }
}

async function albumResult({part,preview,file,url,filename,size,label,ext}){
 const multi=clips.length>1;
 const display=state=>{
  const saved=state==='saved', failed=state==='failed';
  const title=saved?'已存入相册':failed?'还没存好':'预览'+label;
  const hint=saved?'打开手机「相册」，在「昊好剪」里找。':
   failed?'请检查手机剩余空间，腾出空间后可以直接重试。':'满意后点下面的「存进相册」。';
  const poster=cache.poster||clips[Math.max(part,0)].poster;
  dialog(title,'<section class="savePanel albumPanel">'+
   '<video controls playsinline '+(state==='preview'?'autoplay ':'poster="'+esc(poster)+'" ')+'src="'+url+'"></video>'+
   '<div class="saveSummary">'+label+' · '+size+' · '+ext.toUpperCase()+'</div>'+
   '<p id="saveHint" role="status" class="'+(saved?'requested':'')+'">'+hint+'</p>'+
   (ext==='webm'?'<p>这台手机导出的是 WebM，部分相册可能不显示。可在此播放。</p>':'')+
   (saved?'<button id="openAlbum" class="green">看刚存的视频</button>':
    '<button id="putAlbum" class="green">'+(failed?'再试一次':'存进相册')+'</button>')+
   (saved&&part>=0?'<button id="nextPart" class="wide" hidden></button>':'')+
   '<div class="row">'+(multi?'<button id="pickExport">重选片段</button>':'')+
   '<button id="back">继续剪辑</button></div></section>');
  if(saved){
   bind('openAlbum',()=>{
    $('#modal video').pause();
    if(!window.HaoAlbum.openAlbum())$('#saveHint').textContent='请打开手机相册，在「昊好剪」里找。';
   });
   if(part>=0)nextSave(part);
  }else bind('putAlbum',write);
  if(multi)bind('pickExport',pickExport);
  bind('back',()=>modal.close());
 };
 const write=async()=>{
  if(writingFile)return;
  writingFile=true;
  try{
   dialog('正在存入相册','<progress max="1" value="0"></progress><p>请等到显示「已存入相册」再离开。</p>',true);
   const name=await putAlbumVideo(file,filename,$('progress'));
   recordExport(part,name);
   cache.albumName=name;
  }catch{
   display('failed');
   return;
  }finally{writingFile=false}
  display('saved');
 };
 if(preview)return display('preview');
 if(cache.albumName)return display('saved');
 await write();
}
