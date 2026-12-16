// A single opt-in copy of an exported movie. Never write imported media or
// editing history. The browser may evict this copy like any other site data.
const shelfNotice='只留一条。请用同一浏览器打开原网址，清理浏览器数据后会丢失。';

function shelfRecord(change){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('haojian.movieShelf',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('movies');
  request.onerror=()=>reject(new Error('无法打开本机存储'));
  request.onblocked=()=>{
   // The request may resume later. Never save or delete after reporting failure.
   request.onsuccess=()=>request.result.close();
   reject(new Error('本机存储正忙'));
  };
  request.onsuccess=()=>{
   const db=request.result;
   try{
    const tx=db.transaction('movies',change?'readwrite':'readonly');
    const store=tx.objectStore('movies');
    const read=store.get('latest');
    let result,reason;
    tx.oncomplete=()=>resolve(result);
    tx.onabort=()=>reject(reason||tx.error);
    read.onsuccess=()=>{
     result=read.result;
     if(!change)return;
     // Another tab could have saved a new movie while the user was
     // deciding whether to replace or delete the previous one.
     if(result?.id!==change.expected){
      reason=new Error('另一页已更改这条视频，请重新打开后再试。');
      tx.abort();return;
     }
     try{
      result=change.movie;
      if(result)store.put(result,'latest');
      else store.delete('latest');
     }catch(e){reason=e;tx.abort()}
    };
   }catch(e){reject(e)}
   finally{db.close()}
  };
 });
}

async function initShelf(){
 if(albumApp)return;
 const home=$('#shelfHome');
 home.textContent='看我存的视频';
 bind('shelfHome',async()=>{
  let movie;
  try{movie=await shelfRecord()}
  catch{notify('暂时读不到这条视频，请稍后重试。');return}
  if(!movie){
   home.hidden=true;
   notify('这里的视频已经清除。');return;
  }
  if(modal.open||writingFile||!$('#home').contains(home)||$('#home').hidden)return;
  const url=URL.createObjectURL(movie.file);
  dialog('我存的视频','<section class="savePanel">'+
   '<video controls playsinline webkit-playsinline src="'+url+'"></video>'+
   '<a class="green downloadAction" id="shelfDownload" href="'+url+'" download="'+esc(movie.name)+'">'+icon('Download')+'下载到手机</a>'+
   '<p id="shelfInfo" role="status"></p><p>'+shelfNotice+'</p>'+
   '<div class="row"><button id="shelfDelete">删除这份</button><button id="shelfClose">回到首页</button></div></section>');
  modal.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
  const info=$('#shelfInfo');
  bind('shelfDownload',()=>{
   info.textContent='若有提示，请确认下载。到浏览器的「下载管理」查看结果。';
  });
  bind('shelfClose',()=>modal.close());
  bind('shelfDelete',async()=>{
   if(!confirm('删除昊好剪里留的这份视频？原片和下载过的文件不会删除。'))return;
   try{await shelfRecord({expected:movie.id})}
   catch{info.textContent='删除未完成，请回首页重新查看。';return}
   home.hidden=true;
   if(info.isConnected)modal.close();
   notify('已删除昊好剪里的这份视频。');
  });
 });
 try{home.hidden=!(await shelfRecord())}catch{home.hidden=true}
}

async function setupShelf(file,filename){
 if(albumApp)return;
 const keep=$('#keepHere'),status=$('#shelfStatus');
 try{await shelfRecord()}catch{return}
 if(!keep.isConnected||!modal.open)return;
 keep.hidden=false;
 keep.textContent='留一份在昊好剪里';
 status.textContent=shelfNotice;
 let busy=false;
 bind('keepHere',async()=>{
  if(writingFile||busy)return;
  busy=true;
  keep.disabled=true;
  try{
   const previous=await shelfRecord();
   if(!keep.isConnected||!modal.open)return;
   if(previous&&!confirm('这里只能留一条。用这条视频替换上次存的那条吗？'))return;
   status.textContent='正在保存，请先别关页面…';
   const movie={file,name:filename,id:Date.now()+'-'+Math.random()};
   await shelfRecord({expected:previous?.id,movie});
   $('#shelfHome').hidden=false;
   keep.hidden=true;
   status.textContent='已留在本浏览器。下次打开原网址，点「看我存的视频」。清理浏览器数据后会丢失。';
  }catch{
   status.textContent='这次没存好。请检查手机剩余空间，或点上面的按钮下载。';
  }finally{
   busy=false;
   if(!writingFile)keep.disabled=false;
  }
 });
}
