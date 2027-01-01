const $ = s => document.querySelector(s)
const canvas = $('canvas'), ctx = canvas.getContext('2d')
const statusText = $('#status'), player = $('audio')
const limit = 10
let recorder, timer, file, busy = false
function format(bytes){
  if(bytes[0]===26) return 'webm'
  if(bytes[0]===79) return 'ogg'
  return 'mp4'
}

// Decode a copy so the original container can still be embedded verbatim.
async function samplesOf(bytes){
  try{
    const audio=new OfflineAudioContext(1,1,16000)
    return (await audio.decodeAudioData(bytes.slice().buffer)).getChannelData(0)
  }catch{
    // Some mobile browsers can record containers they cannot decode here.
    return null
  }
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
  const colors=palettes[Math.floor(rand()*palettes.length)]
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
  return {rand,color(col,x,y){
    for(let j=ridges.length-1;j>=0;j--)if(y>ridges[j][col])return colors[j+2]
    return Math.hypot(x-sx,y-sy)<radius?colors[1]:colors[0]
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
  const n=Math.max(160,8*Math.ceil(Math.sqrt(audio.length*8)/8))
  const site='https://fvidalmarginet.github.io/cosa-random/'
  const url=new TextEncoder().encode(site)
  const footer=protect(url)
  const footerRows=Math.ceil(footer.length*8/n)
  const hint=[
    'AUDIO FILE. Python Pillow. N='+n+' columns. S=width/N. Sample centers.',
    'Gray<128 is 1, else 0. Rows left to right, top down. Pack MSB first.',
    'Last '+footerRows+' rows: ASCII URL L='+url.length+'. Audio: NxN square just above URL.',
    'Audio L='+bytes.length+' bytes. Save first L bytes as audio.'+format(bytes)+'. CRC32='+crc32(bytes).toString(16).padStart(8,'0')+'.',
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

async function encode(bytes){
  paint(bytes,await samplesOf(bytes))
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
function show(bytes){
  player.src=URL.createObjectURL(new Blob([bytes],{type:bytes[0]===26?'audio/webm':bytes[0]===79?'audio/ogg':'audio/mp4'}))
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
    recorder=new MediaRecorder(stream,{audioBitsPerSecond:8000})
    const parts=[]
    recorder.ondataavailable=e=>parts.push(e.data)
    recorder.onstop=async()=>{
      clearInterval(timer)
      stream.getTracks().forEach(t=>t.stop())
      try{
        const bytes=new Uint8Array(await new Blob(parts).arrayBuffer())
        if(bytes.length>12800){statusText.textContent='Àudio massa llarg';return}
        if(!bytes.length)throw Error()
        const id=crypto.getRandomValues(new Uint32Array(1))[0].toString().padStart(10,'0')
        file=new File([await encode(bytes)],'IMG_'+id+'.png',{type:'image/png'})
        $('#save').download=file.name
        $('#save').href=URL.createObjectURL(file)
        $('#share').hidden=!navigator.canShare?.({files:[file]})
        show(bytes)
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
