// A static host has no ZIP endpoint. Pack the same public files as the offline
// cache, using standard ZIP store entries and optional native raw DEFLATE.
window.gameArchive=async progress=>{
  const table=Uint32Array.from({length:256},(_,c)=>{
    for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);
    return c;
  });
  const encoder=new TextEncoder(),entries=[],directory=[];
  let offset=0;
  async function add(path,bytes){
    const name=encoder.encode("Last-Advantage/"+path);
    let crc=-1;
    for(let i=0;i<bytes.length;i++)crc=(crc>>>8)^table[(crc^bytes[i])&255];
    let data=bytes;
    if(/\.(js|html|txt)$/.test(path) && window.CompressionStream){
      try{
        const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
        const compressed=new Uint8Array(await new Response(stream).arrayBuffer());
        if(compressed.length<bytes.length)data=compressed;
      }catch{} // Older WebKit supports store entries.
    }
    const local=new DataView(new ArrayBuffer(30));
    local.setUint32(0,0x04034b50,true);
    local.setUint16(4,20,true);
    local.setUint16(8,data===bytes?0:8,true);
    local.setUint16(12,33,true); // ZIP epoch
    local.setUint32(14,~crc,true);
    local.setUint32(18,data.length,true);
    local.setUint32(22,bytes.length,true);
    local.setUint16(26,name.length,true);
    const central=new DataView(new ArrayBuffer(46));
    central.setUint32(0,0x02014b50,true);
    central.setUint16(4,20,true);
    new Uint8Array(central.buffer).set(new Uint8Array(local.buffer,4),6);
    central.setUint32(42,offset,true);
    entries.push(local,name,data);
    directory.push(central,name);
    offset+=30+name.length+data.length;
  }
  await add("START.txt",encoder.encode("Last Advantage — Solo browser edition\nExtract this folder. Run python -m http.server 8090 here and visit http://localhost:8090 or upload the folder to an HTTPS static host. For phone installation, use INSTALL on the hosted game. Private rooms require the separate server.\n"));
  let done=0;
  for(const file of LA_BUNDLE.files){
    const res=await fetch(file);
    if(!res.ok)throw Error(file+" "+res.status);
    await add(file,new Uint8Array(await res.arrayBuffer()));
    progress(Math.round(++done*100/LA_BUNDLE.files.length));
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,directory.length/2,true);
  end.setUint16(10,directory.length/2,true);
  end.setUint32(12,directory.reduce((n,d)=>n+d.byteLength,0),true);
  end.setUint32(16,offset,true);
  return new Blob([...entries,...directory,end],{type:"application/zip"});
};
