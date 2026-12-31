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

// Both grids use the same integer cell size.
function drawGrid(bytes,columns,top){
  const edge=i=>i*(canvas.width/columns)
  for(let i=0;i<bytes.length*8;i++){
    if(!(bytes[i>>3] & (128>>(i%8)))) continue
    const col=i%columns, row=Math.floor(i/columns)
    ctx.fillRect(edge(col),top+edge(row),edge(col+1)-edge(col),edge(row+1)-edge(row))
  }
}

function paint(bytes){
  const n=Math.max(160,8*Math.ceil(Math.sqrt(bytes.length*8)/8))
  const prefix=Array.from(bytes.slice(0,8),b=>b.toString(16).padStart(2,'0')).join('')
  const hint=[
    'AUDIO FILE. Decode with Python and Pillow.',
    'Use the whole image in grayscale. W=width, H=height.',
    'Audio grid: bottom square, '+n+' rows x '+n+' columns. N='+n+'.',
    'For row r=0..N-1, then column c=0..N-1, read pixel',
    'x=int((c+0.5)*W/N), y=H-W+int((r+0.5)*W/N).',
    'Gray below 128 means bit 1, else 0. Read left to right, top to bottom.',
    'Pack each 8 bits into a byte, first bit worth 128, last worth 1.',
    'Keep first '+bytes.length+' bytes. Hex starts '+prefix+'.',
    'Save raw bytes as audio.'+format(bytes)+'.'
  ].join('\n')
  const header=new TextEncoder().encode(hint)
  const cell=Math.floor(1280/n)
  const rows=Math.ceil(header.length*8/n)
  const top=(rows+2)*cell
  canvas.width=n*cell
  canvas.height=top+canvas.width
  ctx.fillStyle='white'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.fillStyle='black'
  drawGrid(new Uint8Array(n/8).fill(0xaa),n,0)
  drawGrid(header,n,cell)
  drawGrid(bytes,n,top)
}

function example(){
  const data=new Uint8Array(2048)
  crypto.getRandomValues(data)
  paint(data)
  $('#caption').textContent='Exemple'
}

function encode(bytes){
  paint(bytes)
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
  $('#intro').textContent='Grava fins a 10 segons. Comparteix el so com una imatge en blanc i negre i deixa que qui la rebi en descobreixi el missatge.'
}
function show(bytes){
  player.src=URL.createObjectURL(new Blob([bytes],{type:bytes[0]===26?'audio/webm':bytes[0]===79?'audio/ogg':'audio/mp4'}))
  $('#caption').textContent=canvas.width+' × '+canvas.height+' px'
  $('#result').hidden=false
  $('#actions').hidden=!file
}
player.onerror=()=>{if(player.hasAttribute('src'))statusText.textContent='Aquest navegador no pot reproduir el format de so.'}
$('#info').onclick=()=>$('dialog').showModal()
$('#instructions').innerHTML='<p>1. Grava un missatge. La capçalera conté instruccions en ASCII binari. Cada quadradet negre és un 1 i cada quadradet blanc és un 0.</p><p>2. Comparteix la imatge sencera. Tria qualitat HD si pots. Si falla, envia el PNG com a fitxer.</p><p>3. El destinatari pot donar la foto a una IA que pugui analitzar píxels i executar codi per recuperar l’àudio.</p><p>El so es processa al dispositiu. Qualsevol persona amb la imatge el pot recuperar.</p>'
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
