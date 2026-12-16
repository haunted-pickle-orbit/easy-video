// Some Android encoders emit AVC Baseline with an avcC compatibility
// byte of 03 although their SPS has C0. WebView then rejects avc1.4203xx.
// Change only that exact mismatch in a copy. Never scan or rewrite mdat.
async function normalizeAvc(file){
 if(!file.slice||file.size<128||file.type==='video/webm')return file;
 try{
  let position=0;
  for(let n=0;n<64&&position+8<=file.size;n++){
   const h=new DataView(await file.slice(position,position+16).arrayBuffer());
   const type=h.getUint32(4);
   if(n===0&&type!==0x66747970)return file; // ftyp
   let size=h.getUint32(0),header=8;
   if(size===1){
    size=h.getUint32(8)*4294967296+h.getUint32(12);
    header=16;
   }
   if(!Number.isSafeInteger(size)||size<header||size>file.size-position)return file;
   if(type===0x6d6f6f76){ // moov
    const offset=position+header;
    const bytes=new Uint8Array(await file.slice(offset,offset+Math.min(65536,size-header)).arrayBuffer());
    const view=new DataView(bytes.buffer);
    // stsd, its first visual sample entry and the first avcC child.
    for(let i=102;i+16<=bytes.length;i++){
     if(bytes[i]!==0x61||view.getUint32(i)!==0x61766343||view.getUint32(i-86)!==0x61766331||
        view.getUint32(i-102)!==0x73747364||view.getUint32(i-94)!==1)continue;
     const configSize=view.getUint32(i-4),entrySize=view.getUint32(i-90);
     if(configSize<20||entrySize<86+configSize||i-90+entrySize>bytes.length)continue;
     if(bytes[i+4]!==1||bytes[i+5]!==66||bytes[i+6]!==3||(bytes[i+9]&31)!==1||
        view.getUint16(i+10)<4||(bytes[i+12]&31)!==7||bytes[i+13]!==66||
        bytes[i+14]!==192||bytes[i+15]!==bytes[i+7])continue;
     const at=offset+i+6;
     const parts=[file.slice(0,at),Uint8Array.of(192),file.slice(at+1)];
     return typeof file.name==='string'?new File(parts,file.name,{type:file.type,lastModified:file.lastModified}):
      new Blob(parts,{type:file.type});
    }
    return file;
   }
   position+=size;
  }
 }catch{/* Other containers and unreadable files are handled by the regular importer. */}
 return file;
}
if(typeof module!=='undefined'&&module.exports)module.exports=normalizeAvc;
