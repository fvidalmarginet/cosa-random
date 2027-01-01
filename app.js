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

function paint(bytes,samples){
  const n=Math.max(160,8*Math.ceil(Math.sqrt(bytes.length*8)/8))
  const prefix=Array.from(bytes.slice(0,8),b=>b.toString(16).padStart(2,'0')).join('')
  const site='https://fvidalmarginet.github.io/cosa-random/'
  const footer=new TextEncoder().encode(site)
  const footerRows=Math.ceil(footer.length*8/n)
  const hint=[
    'AUDIO FILE. Decode with Python and Pillow.',
    'Read only cell centers in grayscale. Ignore colors. W=width, H=height.',
    'Audio grid immediately above footer: '+n+' rows x '+n+' columns. N='+n+'.',
    'Footer: last '+footerRows+' rows. Read first '+footer.length+' bytes as ASCII URL to create audio images.',
    'Cell size S=W/N. Audio starts at Y=H-(N+'+footerRows+')*S.',
    'For row r=0..N-1, then column c=0..N-1, read pixel',
    'x=int((c+0.5)*W/N), y=int(Y+(r+0.5)*S).',
    'Gray below 128 means bit 1, else 0. Read left to right, top to bottom.',
    'Pack each 8 bits into a byte, first bit worth 128, last worth 1.',
    'Keep first '+bytes.length+' bytes. Hex starts '+prefix+'.',
    'Save raw bytes as audio.'+format(bytes)+'.'
  ].join('\n')
  const header=new TextEncoder().encode(hint+'\0')
  const cell=8
  const rows=Math.ceil(header.length*8/n)
  const labelRows=Math.ceil(n/24)
  const audioStart=1+rows+labelRows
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
  // Keep the landscape aligned across all sections.
  for(let row=1;row<height;row++){
    if(row>rows && row<audioStart)continue
    const [source,start]=row<audioStart?[header,1]:
      row<footerStart?[bytes,audioStart]:[footer,footerStart]
    for(let col=0;col<n;col++){
      const i=(row-start)*n+col
      const bit=i<source.length*8 ? source[i>>3]&(128>>(i%8)) : source===bytes && scene.rand()<.5
      const x=col*cell,y=row*cell
      ctx.fillStyle=scene.color(col,(col+.5)/n,(row+.5)/height)
      ctx.fillRect(x,y,cell,cell)
      ctx.fillStyle=bit?'black':'white'
      ctx.fillRect(x+2,y+2,4,4)
    }
  }
  // Preserve the first calibration row and the ASCII header above this clue.
  const baseline=(1+rows)*cell
  ctx.fillStyle='#111'
  ctx.fillRect(0,baseline,canvas.width,labelRows*cell)
  ctx.fillStyle='white'
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  ctx.font='bold '+Math.floor(canvas.width/38)+'px monospace'
  ctx.fillText('AUDIO IN PIXELS  /  '+n+' COLUMNS  /  ASCII HEADER  /  PNG: AudioBase64',
    canvas.width/2,baseline+labelRows*cell/2,canvas.width*.96)
  return hint
}

// Standard PNG tEXt chunks. All keys and values here are ASCII.
function pngText(key,value){
  const data=new TextEncoder().encode('tEXt'+key+'\0'+value)
  const chunk=new Uint8Array(data.length+8)
  const view=new DataView(chunk.buffer)
  view.setUint32(0,data.length-4)
  chunk.set(data,4)
  let crc=0xffffffff
  for(const byte of data){
    crc^=byte
    for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
  }
  view.setUint32(chunk.length-4,~crc)
  return chunk
}

async function encode(bytes){
  const hint=paint(bytes,await samplesOf(bytes))
  const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
  // PNG signature and mandatory IHDR occupy 33 bytes.
  return new Blob([
    png.slice(0,33),
    pngText('Title','Landscape containing a recorded audio message'),
    pngText('Description','The AudioBase64 field contains the entire recording. Standard Base64 decoding yields audio.'+format(bytes)+'. The same bytes are encoded in the pixel grid.'),
    pngText('PixelFormat',hint),
    pngText('AudioBase64',btoa(String.fromCharCode(...bytes))),
    png.slice(33)
  ],{type:'image/png'})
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
