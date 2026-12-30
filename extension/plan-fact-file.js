(()=>{
'use strict';
const app=globalThis.RQWorkday;
const {check,card,sources,savedPlan}=app.planCore;
const LIMIT=12*1024*1024,decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
const table=Uint32Array.from({length:256},(_,i)=>{
  let v=i;for(let j=0;j<8;j++)v=v&1?(v>>>1)^0xedb88320:v>>>1;return v>>>0;
});
function crc(data){
  let x=0xffffffff;
  for(const b of data)x=table[(x^b)&255]^(x>>>8);
  return (x^0xffffffff)>>>0;
}
// Strict local export format. Only read the first entry. Never extract paths or load an HTML document.
async function readFile(file){
  check(file.size>0&&file.size<=LIMIT,'size');
  const bytes=new Uint8Array(await file.arrayBuffer()),view=new DataView(bytes.buffer);
  if(view.getUint32(0,true)!==0x04034b50)return decode(bytes);
  const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
  check((u16(6)&~2048)===0&&[0,8].includes(u16(8)),'zip');
  const n=u16(26),pos=30+n+u16(28),len=u32(18),size=u32(22);
  check(size>0&&size<=LIMIT&&len>0&&pos+len<=bytes.length,'size');
  check(decode(bytes.subarray(30,30+n))==='route-plan-fact.html','zip');
  const data=bytes.subarray(pos,pos+len);
  let out=data;
  if(u16(8)===8){
    const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    out=new Uint8Array(size);
    let offset=0;
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      if(offset+value.length>size){await reader.cancel();throw Error('size')}
      out.set(value,offset);offset+=value.length;
    }
    check(offset===size,'zip');
  }
  check(out.length===size&&crc(out)===u32(14),'zip');
  return decode(out);
}
function decodeExport(text,expected){
  function island(name){
    const start='<script type="application/json" id="'+name+'">';
    const pos=text.indexOf(start),end=text.indexOf('</script>',pos+start.length);
    check(pos>=0&&end>pos+start.length&&text.lastIndexOf(start)===pos,'file');
    return JSON.parse(text.slice(pos+start.length,end));
  }
  const link=/<input id="url" type="url" value="([^"]{1,1000})"/.exec(text)?.[1];
  const ctx=card(link?.replaceAll('&amp;','&'));
  check(ctx,'file');
  if(expected)check(ctx.company===expected.company&&ctx.courier===expected.courier&&ctx.route===expected.route&&
    ctx.day===expected.day&&(ctx.depot===expected.depot||ctx.depot==='all'||expected.depot==='all'),'match');
  const snap=island('snapshot-data'),raw=island('plan-data');
  check(snap?.meta?.date===ctx.day&&String(snap?.meta?.route)===ctx.route,'match');
  const plan=savedPlan(raw,ctx.day);
  const fact=sources(snap.positions,ctx,!expected);
  check(Number.isSafeInteger(raw.routeIndex)&&raw.routeIndex>=0&&raw.routeIndex<100000,'route');
  return {ctx,plan,...fact,planLabel:'Рейс №'+(raw.routeIndex+1)+' из файла',fromFile:true};
}
app.planFile=async(file,expected)=>decodeExport(await readFile(file),expected);
})();
