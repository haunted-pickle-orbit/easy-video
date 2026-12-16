const assert=require('node:assert/strict');
const {filter}=require('../src/sharpen.js');
const E=require('../src/model.js');
const w=32,h=24;
function build(fn){
  const d=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<w*h;i++){
    const v=fn(i%w,i/w|0);
    d.set([v,v+5,v+10,255],i*4);
  }
  return d;
}
for(const mode of [0,1,2]){
  const flat=build((x,y)=>120+(x+y)%2);
  const copy=flat.slice();filter(copy,w,h,mode);
  assert.deepEqual(copy,flat);
}
const soft=build(x=>80+Math.max(0,Math.min(80,(x-14)*10)));
const natural=soft.slice(),strong=soft.slice();
filter(natural,w,h,1);filter(strong,w,h,2);
const p=(w*10+14)*4;
const hard=build(x=>x<15?80:160);
filter(hard,w,h,2);
assert.equal(hard[p],77); // high-contrast outline limited to three levels
assert(strong[p]<natural[p] && natural[p]<soft[p]);
for(const [arr,max] of [[natural,10],[strong,17]]){
  for(let i=0;i<arr.length;i+=4){
    assert.equal(arr[i+3],255);
    assert.equal(arr[i+2]-arr[i],10);
    assert(Math.abs(arr[i]-soft[i])<=max);
  }
}
const c={start:0,end:10,rotation:0,w:1080,h:1920};
assert.deepEqual(E.quality([c]),[1080,1920]);
assert.deepEqual(E.quality([c],1280),[720,1280]);
assert.equal(E.duration(E.cut(c,4,7,false)),7);
assert.equal(E.duration(E.cut(c,1,1+1/30,true)).toFixed(3),'0.033');
const fx={...c,hold:.48,fadeIn:true};
assert.deepEqual(E.cut(fx,1,3,false).map(p=>[p.fadeIn,p.hold]),[[true,0],[false,.48]]);
assert.deepEqual(E.cut(fx,0,3,false).map(p=>[p.fadeIn,p.hold]),[[true,.48]]);
assert.equal(E.parse('1:23.5'),83.5);
assert(Number.isNaN(E.parse('0:61')));
console.log('锐化范围、低对比度噪点、色差、画幅及剪切边界通过。');
