// Reproduce a WebView MediaCodec avcC / SPS mismatch without any private footage.
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const normalize=require('../src/avc.js');
(async()=>{
 const demo=fs.readFileSync(path.resolve(__dirname,'../practice/demo.mp4'));
 const mp4=bytes=>new Blob([bytes],{type:'video/mp4'});
 const normal=mp4(demo);
 assert.equal(await normalize(normal),normal);
 const input=Buffer.from(demo),i=input.indexOf('avcC');
 assert.ok(i>0);
 input[i+5]=input[i+13]=66;
 input[i+6]=3;input[i+14]=192;
 const original=mp4(input),fixed=await normalize(original);
 const expected=Buffer.from(input);expected[i+6]=192;
 assert.equal(fixed.size,original.size);
 assert.ok(Buffer.from(await fixed.arrayBuffer()).equals(expected));
 assert.ok(Buffer.from(await original.arrayBuffer()).equals(input));
 assert.equal(await normalize(fixed),fixed);
 input[i+14]=0;
 const other=mp4(input);
 assert.equal(await normalize(other),other);
 const cut=mp4(input.subarray(0,i+8));
 assert.equal(await normalize(cut),cut);
 console.log('Android MP4 标记修正、原件保留、正常与不匹配的视频均通过');
})().catch(e=>{console.error(e);process.exitCode=1});
