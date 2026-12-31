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
  const hint=[
    'AUDIO FILE. Decode with Python and Pillow.',
    'Read only cell centers in grayscale. Ignore colors. W=width, H=height.',
    'Audio grid: bottom square, '+n+' rows x '+n+' columns. N='+n+'.',
    'For row r=0..N-1, then column c=0..N-1, read pixel',
    'x=int((c+0.5)*W/N), y=H-W+int((r+0.5)*W/N).',
    'Gray below 128 means bit 1, else 0. Read left to right, top to bottom.',
    'Pack each 8 bits into a byte, first bit worth 128, last worth 1.',
    'Keep first '+bytes.length+' bytes. Hex starts '+prefix+'.',
    'Save raw bytes as audio.'+format(bytes)+'.'
  ].join('\n')
  const header=new TextEncoder().encode(hint)
  const cell=8
  const rows=Math.ceil(header.length*8/n)
  const height=n+rows+2
  canvas.width=n*cell
  canvas.height=height*cell
  const scene=landscape(bytes,samples,n)
  // High-contrast timing row and separator. All data use the same centers.
  ctx.fillStyle='white'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.fillStyle='black'
  for(let col=0;col<n;col+=2)ctx.fillRect(col*cell,0,cell,cell)
  for(let row=1;row<height;row++){
    if(row===rows+1)continue
    const isHeader=row<=rows
    const source=isHeader?header:bytes
    for(let col=0;col<n;col++){
      const i=(row-(isHeader?1:rows+2))*n+col
      const bit=i<source.length*8 ? source[i>>3]&(128>>(i%8)) : !isHeader && scene.rand()<.5
      const x=col*cell,y=row*cell
      ctx.fillStyle=scene.color(col,(col+.5)/n,(row+.5)/height)
      ctx.fillRect(x,y,cell,cell)
      ctx.fillStyle=bit?'black':'white'
      ctx.fillRect(x+2,y+2,4,4)
    }
  }
}

function example(){
  const data=new Uint8Array(2048)
  crypto.getRandomValues(data)
  paint(data)
  $('#caption').textContent='Exemple'
}

async function encode(bytes){
  paint(bytes,await samplesOf(bytes))
  return new Promise(resolve=>canvas.toBlob(resolve))
}

function clearResult(){
  player.pause()
  if(player.src) URL.revokeObjectURL(player.src)
  player.removeAttribute('src')
  if(file) URL.revokeObjectURL($('#save').href)
  file=null
  $('#result').hidden=true
  statusText.textContent=''
}
function mode(){
  example()
  $('#intro').textContent='Grava fins a 10 segons. El teu so dibuixa un paisatge. Comparteix-lo i deixa que qui el rebi descobreixi el missatge.'
}
function show(bytes){
  player.src=URL.createObjectURL(new Blob([bytes],{type:bytes[0]===26?'audio/webm':bytes[0]===79?'audio/ogg':'audio/mp4'}))
  $('#caption').textContent=canvas.width+' × '+canvas.height+' px'
  $('#result').hidden=false
  $('#actions').hidden=!file
}
player.onerror=()=>{if(player.hasAttribute('src'))statusText.textContent='Aquest navegador no pot reproduir el format de so.'}
$('#info').onclick=()=>$('dialog').showModal()
$('#instructions').innerHTML='<p>1. Grava un missatge. La capçalera conté instruccions en ASCII binari. Llegeix el centre de cada cel·la. Negre equival a 1 i blanc a 0.</p><p>2. Comparteix la imatge sencera. Tria qualitat HD si pots. Si falla, envia el PNG com a fitxer.</p><p>3. El destinatari pot donar la foto a una IA que pugui analitzar píxels i executar codi per recuperar l’àudio.</p><p>El so es processa al dispositiu. Qualsevol persona amb la imatge el pot recuperar.</p>'
$('#share').onclick=async()=>{
  try{await navigator.share({files:[file]})}
  catch(e){if(e.name!=='AbortError')statusText.textContent='Desa el PNG i envia’l com a fitxer.'}
}
const record=$('#record')
record.onclick=async()=>{
  if(recorder?.state==='recording'){recorder.stop();return}
  if(busy)return
  busy=true
  clearResult()
  example()
  let stream
  const finish=()=>{
    document.body.classList.remove('recording')
    clearInterval(timer)
    stream?.getTracks().forEach(t=>t.stop())
    record.textContent='Torna a gravar'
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
        if(bytes.length>12800){statusText.textContent='El so ocupa massa espai. Prova una gravació més curta.';example();return}
        if(!bytes.length)throw Error()
        file=new File([await encode(bytes)],'image.png',{type:'image/png'})
        $('#save').href=URL.createObjectURL(file)
        $('#share').hidden=!navigator.canShare?.({files:[file]})
        statusText.textContent='Comparteix la foto sencera, preferiblement en HD.'
        show(bytes)
      }catch{statusText.textContent='No s’ha pogut crear la imatge. Torna-ho a provar.'}
      finally{finish()}
    }
    recorder.start()
    record.textContent='Atura'
    document.body.classList.add('recording')
    const start=performance.now()
    $('time').textContent='00:00'
    timer=setInterval(()=>{
      const seconds=Math.min(limit,Math.floor((performance.now()-start)/1000))
      $('time').textContent='00:'+String(seconds).padStart(2,'0')
      if(seconds>=limit && recorder.state==='recording')recorder.stop()
    },100)
  }catch{finish();statusText.textContent='Comprova el permís del micròfon i utilitza un navegador compatible amb HTTPS.'}
}
mode(false)

// Decorative waveform, independent of the exported canvas.
$('svg path').setAttribute('d', Array.from({length:110},(_,i)=>{
  const peak=(center,width)=>Math.exp(-(((i-center)/width)**2))
  const height=1+(24*peak(22,7)+29*peak(47,10)+16*peak(77,6)+7*peak(93,4))*(.65+.35*Math.cos(i*2.7))
  return 'M'+(2+i*4)+' '+(32-height)+'v'+2*height
}).join(' '))
