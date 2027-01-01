const $ = s => document.querySelector(s)
const canvas = $('canvas'), ctx = canvas.getContext('2d')
const statusText = $('#status'), player = $('audio')
const limit = 10
let recorder, timer, file, busy = false
// Codec2 1.2.0, mode 5: 320 mono samples at 8 kHz per 48-bit frame.
// Separate replaceable LGPL module. Source and build recipe in codec/.
let modulePromise
async function voice(samples){
  if(!modulePromise){
    modulePromise=fetch('codec/voice.wasm').then(r=>r.arrayBuffer())
      .then(data=>WebAssembly.compile(data))
      .catch(error=>{modulePromise=null;throw error})
  }
  // Fresh instance per recording so no state is shared between messages.
  const instance=await WebAssembly.instantiate(await modulePromise,{
    wasi_snapshot_preview1:{
      fd_prestat_get:()=>8,fd_prestat_dir_name:()=>8,
      proc_exit:()=>{throw Error('Codec2')},
      random_get:(offset,size)=>{
        crypto.getRandomValues(new Uint8Array(instance.exports.memory.buffer,offset,size))
        return 0
      }
    }
  })
  const m=instance.exports
  m._initialize()
  const enc=m.codec2_create(5),dec=m.codec2_create(5)
  const pcm=m.malloc(640),packed=m.malloc(6)
  if(!enc||!dec||!pcm||!packed)throw Error('Codec2')
  const frames=Math.ceil(samples.length/320)
  const bytes=new Uint8Array(7+frames*6)
  bytes.set([0xc0,0xde,0xc2,0,8,5,0]) // Standard .c2 header for FFmpeg.
  const decoded=new Int16Array(frames*320)
  const input=new Int16Array(m.memory.buffer,pcm,320)
  const bits=new Uint8Array(m.memory.buffer,packed,6)
  for(let f=0;f<frames;f++){
    for(let i=0;i<320;i++){
      input[i]=Math.max(-32768,Math.min(32767,Math.round((samples[f*320+i]||0)*32768)))
    }
    m.codec2_encode(enc,packed,pcm)
    bytes.set(bits,7+f*6)
    m.codec2_decode(dec,pcm,packed)
    decoded.set(input,320*f)
  }
  return {bytes,preview:wav(decoded)}
}

function wav(pcm){
  const h=new DataView(new ArrayBuffer(44))
  const tag=(i,s)=>new Uint8Array(h.buffer,i,s.length).set(new TextEncoder().encode(s))
  tag(0,'RIFF')
  h.setUint32(4,36+pcm.byteLength,true)
  tag(8,'WAVEfmt ')
  h.setUint32(16,16,true)
  h.setUint16(20,1,true)
  h.setUint16(22,1,true)
  h.setUint32(24,8000,true)
  h.setUint32(28,16000,true)
  h.setUint16(32,2,true)
  h.setUint16(34,16,true)
  tag(36,'data')
  h.setUint32(40,pcm.byteLength,true)
  return new Blob([h.buffer,pcm],{type:'audio/wav'})
}

function landscape(bytes,samples,n){
  let seed=2166136261
  const mix=v=>{seed=Math.imul(seed^v,16777619)}
  const energy=new Float32Array(n),treble=new Float32Array(n)
  if(samples){
    for(let i=0;i<samples.length;i++){
      const k=Math.floor(i*n/samples.length),v=samples[i]
      mix(Math.round(v*32767))
      energy[k]+=v*v
      treble[k]+=(v-(samples[i-1]||0))**2
    }
    for(const band of [energy,treble]){
      const peak=Math.max(...band)||1
      for(let i=0;i<n;i++) band[i]=Math.sqrt(band[i]/peak)
    }
  }else bytes.forEach(mix)
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const palettes=[
    ['#fff0cc','#ff4218','#ffac6e','#ee532d','#95344a','#481e40','#11152e'],
    ['#162556','#ffefbc','#9588cd','#615393','#343475','#18254d','#080f28'],
    ['#fff1c6','#fa7941','#a2d0b1','#429c93','#116276','#16374d','#0d192b'],
    ['#ffccaf','#fff5a0','#f68479','#c44867','#722f64','#411d54','#191634'],
    ['#abe1ec','#fffad6','#79b7d0','#4287ad','#265581','#192955','#0d162c']
  ]
  const palette=Math.floor(rand()*palettes.length)
  const scene=Math.floor(rand()*6)
  const colors=palettes[scene===2? [0,3][palette%2] : scene===3?1 : scene===5? [2,4][palette%2] : palette]
  const sx=.23+.54*rand(),sy=.31+.09*rand(),radius=.13+.086*rand()
  const ridges=colors.slice(2).map((_,j)=>{
    const phase=rand()*6.28, freq=4+rand()*6, offset=Math.floor(rand()*n)
    const band=j%2?treble:energy
    return Array.from({length:n},(_,i)=>{
      const x=i/n
      let level=0
      for(let k=-4;k<=4;k++)level+=band[(i+k+offset+n)%n]*(5-Math.abs(k))/25
      return .54+j*.108-.16*level+.088*Math.sin(freq*x+phase)
        +.025*Math.cos(29*x+phase)+.009*Math.sin(87*x+phase)+.013*rand()
    })
  })
  // Each scene uses its own silhouette and the same audio-derived palette.
  const mirror=rand()<.5
  const horizon=.48+.13*rand()
  const phase=rand()*Math.PI*2
  const {sin,cos,abs,hypot}=Math
  const dunes=Array.from({length:5},(_,i)=>({
    start:.38+i*.135, wave:3+rand()*3, angle:phase+i*2.4
  }))
  const pines=Array.from({length:3},(_,j)=>{
    const line=new Float32Array(n).fill(1)
    for(let i=0;i<n;i+=1+Math.floor(rand()*n*.04)){
      const base=.62+.16*j+.09*sin(i/n*6+phase+j)
      const h=.045+rand()**3*(.16+.105*j)+energy[i]*.09
      const w=Math.ceil(n*h*.24)
      for(let k=-w;k<=w;k++){
        if(i+k<0 || i+k>=n)continue
        const tip=base-h+h*abs(k)/w
        line[i+k]=Math.min(line[i+k],base,tip+.018*rand())
      }
    }
    return line
  })
  const stars=Array.from({length:n},()=>rand()<.28?rand()*.45:-1)
  function ink(col,x,y){
    const d=hypot(x-sx,y-sy)
    const sky=d<radius?1:0
    const level=energy[col],high=treble[col]
    switch(scene){
      case 0: // Folded mountain ranges
        for(let j=4;j>=0;j--)if(y>ridges[j][col])return j+2
        return sky
      case 1: { // Headland and reflected sunset
        const cliff=.16+.72*x+.05*sin(13*x+phase)-.06*level
        if(x<.32 && y>cliff)return 6
        if(x<.58 && y>.4+x*.32-.04*level)return 5
        if(y<horizon)return hypot(x-.68,y-horizon+.07)<radius?1:0
        const ripple=sin(y*178+phase)+.6*sin(y*325)
        if(abs(x-.68+.055*ripple)<.07+.07*(y-horizon) && ripple>-.65)return 1
        return y+.025*ripple<.7?2:y+.05*ripple<.85?3:4
      }
      case 2: // Wind-sculpted dunes
        for(let j=4;j>=0;j--){
          const {start,wave,angle}=dunes[j]
          const u=x*wave+angle
          if(y>start+.106*sin(u)+.03*sin(2*u)-.015*level)return Math.min(6,2+j+(cos(u)>.64?1:0))
        }
        return sin(29*y+phase)>.93 && y<.26?2:0
      case 3: // Pine forest and crescent
        for(let j=2;j>=0;j--)if(y>pines[j][col])return 4+j
        if(y>ridges[0][col])return 2
        if(hypot(x-sx,y-.25)<.105 && hypot(x-sx-.05,y-.22)>.095)return 1
        return abs(y-stars[col])<.003?1:0
      case 4: { // Snow peak mirrored in a lake
        const u=x-.43-.09*sin(phase)
        const z=y<.65?y:1.3-y+.022*sin(180*y+phase)
        const slope=.19+abs(u)*.86+.018*sin(49*x)-.04*high
        if(y>ridges[4][col])return 6
        if(z>slope){
          if(z<.31+.035*sin(x*46)+.085*level)return 1
          return u>.06*sin(z*18)?5:3
        }
        return y>.65?2:0
      }
      case 5: { // Breaking waves
        for(let j=4;j>=0;j--){
          const u=x*(6+j)+phase+j*1.6
          const crest=.39+j*.145+.115*sin(u+.95*sin(u))-.044*high
          if(y>crest)return y<crest+.024 && cos(u)<.3?1:2+j
        }
        return 0
      }
    }
  }
  return {rand,color(col,x,y){
    return colors[ink(col,mirror?1-x:x,y)]
  }}
}

// Systematic shortened RS(255,223), compatible with reedsolo.RSCodec(32).
// The original bytes stay contiguous. Adjacent bytes use different codewords.
const protect=(()=>{
  function multiply(a,b){
    let result=0
    while(b){
      if(b&1)result^=a
      a=(a<<1)^((a&128)?0x11d:0)
      b>>=1
    }
    return result
  }
  const generator=new Uint8Array(33)
  generator[0]=1
  let root=1
  for(let i=1;i<=32;i++){
    for(let j=i;j>0;j--)generator[j]^=multiply(generator[j-1],root)
    root=multiply(root,2)
  }
  return data=>{
    const blocks=Math.ceil(data.length/223)
    const result=new Uint8Array(data.length+32*blocks)
    result.set(data)
    for(let j=0;j<blocks;j++){
      const parity=new Uint8Array(32)
      for(let i=j;i<data.length;i+=blocks){
        const lead=data[i]^parity[0]
        for(let k=0;k<32;k++)parity[k]=(parity[k+1]||0)^multiply(lead,generator[k+1])
      }
      for(let k=0;k<32;k++)result[data.length+k*blocks+j]=parity[k]
    }
    return result
  }
})()

function paint(bytes,samples){
  const audio=protect(bytes)
  const n=Math.max(112,8*Math.ceil(Math.sqrt(audio.length*8)/8))
  const site='https://fvidalmarginet.github.io/cosa-random/'
  const url=new TextEncoder().encode(site)
  const footer=protect(url)
  const footerRows=Math.ceil(footer.length*8/n)
  const hint=[
    'AUDIO FILE. Python Pillow. N='+n+' columns. S=width/N. Sample centers.',
    'Gray<128 is 1, else 0. Rows left to right, top down. Pack MSB first.',
    'Last '+footerRows+' rows: ASCII URL L='+url.length+'. Audio: NxN square just above URL.',
    'Audio L='+bytes.length+' bytes. Save first L bytes as audio.c2. CRC32='+crc32(bytes).toString(16).padStart(8,'0')+'.',
    'Codec2 1200 bps. Convert: ffmpeg -i audio.c2 audio.wav',
    'Repair each section separately: header L=669 starts at row 1 (zero based).',
    'D=first L bytes; B=(L+222)//223; P=next 32*B bytes.',
    'from reedsolo import RSCodec',
    'out=bytearray(L)',
    'for j in range(B): out[j::B]=RSCodec(32).decode(D[j::B]+P[j::B])[0]'
  ].join('\n')
  const padded=new Uint8Array(669)
  padded.set(new TextEncoder().encode(hint+'\0'))
  const header=protect(padded)
  const cell=8
  const rows=Math.ceil(header.length*8/n)
  const audioStart=1+rows
  const footerStart=audioStart+n
  const height=footerStart+footerRows
  canvas.width=n*cell
  canvas.height=height*cell
  const scene=landscape(bytes,samples,n)
  // High-contrast timing row. All data use the same centers.
  ctx.fillStyle='white'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.fillStyle='black'
  for(let col=0;col<n;col+=2)ctx.fillRect(col*cell,0,cell,cell)
  // Continuous grid across header, audio and footer.
  for(let row=1;row<height;row++){
    const [source,start]=row<audioStart?[header,1]:
      row<footerStart?[audio,audioStart]:[footer,footerStart]
    for(let col=0;col<n;col++){
      const i=(row-start)*n+col
      const bit=i<source.length*8 ? source[i>>3]&(128>>(i%8)) : source===audio && scene.rand()<.5
      const x=col*cell,y=row*cell
      ctx.fillStyle=scene.color(col,(col+.5)/n,(row+.5)/height)
      ctx.fillRect(x,y,cell,cell)
      ctx.fillStyle=bit?'black':'white'
      ctx.fillRect(x+2,y+2,4,4)
    }
  }
}

function crc32(data){
  let crc=0xffffffff
  for(const byte of data){
    crc^=byte
    for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
  }
  return (~crc)>>>0
}

async function encode(bytes,samples){
  paint(bytes,samples)
  const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
  // Keep only critical PNG chunks, dropping any browser-added metadata.
  const data=new Uint8Array(await png.arrayBuffer())
  const view=new DataView(data.buffer)
  const parts=[data.subarray(0,8)]
  for(let offset=8;offset+12<=data.length;){
    const end=offset+12+view.getUint32(offset)
    if(end>data.length)break
    const type=String.fromCharCode(...data.subarray(offset+4,offset+8))
    if(['IHDR','PLTE','IDAT','IEND'].includes(type))parts.push(data.subarray(offset,end))
    if(type==='IEND')return new Blob(parts,{type:'image/png'})
    offset=end
  }
  throw Error('PNG incomplet')
}

function clearResult(){
  player.pause()
  if(player.src) URL.revokeObjectURL(player.src)
  player.removeAttribute('src')
  if(file) URL.revokeObjectURL($('#save').href)
  file=null
  $('#result').hidden=true
  $('img').hidden=false
  canvas.hidden=true
  statusText.textContent=''
}
function show(preview){
  player.src=URL.createObjectURL(preview)
  $('#result').hidden=false
  $('img').hidden=true
  canvas.hidden=false
}
player.onerror=()=>{if(player.hasAttribute('src'))statusText.textContent='Àudio no disponible'}
const play=$('#play')
function playbackState(){
  play.classList.toggle('playing',!player.paused)
  play.setAttribute('aria-label',player.paused?'Reprodueix':'Pausa')
}
player.onplay=player.onpause=playbackState
play.onclick=async()=>{
  if(!player.paused)return player.pause()
  try{await player.play()}catch{statusText.textContent='Àudio no disponible'}
}
$('#share').onclick=async()=>{
  try{await navigator.share({files:[file]})}
  catch(e){if(e.name!=='AbortError')statusText.textContent='Compartició no disponible'}
}
const record=$('#record')
record.onclick=async()=>{
  if(recorder?.state==='recording'){recorder.stop();return}
  if(busy)return
  busy=true
  statusText.textContent=''
  let stream
  const finish=()=>{
    document.body.classList.remove('recording')
    clearInterval(timer)
    stream?.getTracks().forEach(t=>t.stop())
    record.setAttribute('aria-label','Grava')
    busy=false
  }
  try{
    stream=await navigator.mediaDevices.getUserMedia({audio:true})
    recorder=new MediaRecorder(stream,{audioBitsPerSecond:64000})
    const parts=[]
    recorder.ondataavailable=e=>parts.push(e.data)
    recorder.onstop=async()=>{
      clearInterval(timer)
      stream.getTracks().forEach(t=>t.stop())
      try{
        const audio=new OfflineAudioContext(1,1,8000)
        const buffer=await audio.decodeAudioData(await new Blob(parts).arrayBuffer())
        const samples=buffer.getChannelData(0).subarray(0,8000*limit)
        if(!samples.length)throw Error()
        const {bytes,preview}=await voice(samples)
        const id=crypto.getRandomValues(new Uint32Array(1))[0].toString().padStart(10,'0')
        file=new File([await encode(bytes,samples)],'IMG_'+id+'.png',{type:'image/png'})
        $('#save').download=file.name
        $('#save').href=URL.createObjectURL(file)
        $('#share').hidden=!navigator.canShare?.({files:[file]})
        show(preview)
      }catch{statusText.textContent='Imatge no disponible'}
      finally{finish()}
    }
    recorder.start()
    clearResult()
    record.setAttribute('aria-label','Atura')
    record.style.setProperty('--remaining',100)
    document.body.classList.add('recording')
    const start=performance.now()
    timer=setInterval(()=>{
      const seconds=Math.min(limit,(performance.now()-start)/1000)
      record.style.setProperty('--remaining',100*(1-seconds/limit))
      if(seconds>=limit && recorder.state==='recording')recorder.stop()
    },100)
  }catch{finish();statusText.textContent='Micròfon no disponible'}
}
