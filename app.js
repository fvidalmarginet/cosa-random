const $ = s => document.querySelector(s)
const canvas = $('canvas'), ctx = canvas.getContext('2d')
const statusText = $('#status'), player = $('audio')
const limit = 10
let recorder, timer, file, busy = false
const palette = '181548 302187 5338ec 7563ff a894ff e5cfff fff0cd ffc465 ff805c ff4e55 d42c72 98267e 551e77 214394 339eae 73e4cb'.split(' ').map(x=>parseInt(x,16))
const indices = new Map(palette.map((c,i)=>[c,i]))

function paint(size, value){
  canvas.width = canvas.height = size
  const pixels = ctx.createImageData(size,size)
  for(let i=0;i<size*size;i++){
    const c=palette[value(i)]
    pixels.data.set([c>>16,c>>8&255,c&255,255],4*i)
  }
  ctx.putImageData(pixels,0,0)
}

function example(){
  paint(640,i=>{
    const x=(i%640-320)/12, y=(Math.floor(i/640)-320)/12
    const r=Math.hypot(x,y)
    return Math.floor(32+r*.85+3*Math.sin(x*.31+y*.12)+2*Math.cos(y*.47)+Math.random()*.8)%16
  })
  $('#caption').textContent='Exemple'
}

// SONA v1 · length (little endian) · SHA-256 · recorded bytes
const magic=[83,79,78,65,1]
async function encode(bytes){
  const data=new Uint8Array(41+bytes.length)
  data.set(magic)
  new DataView(data.buffer).setUint32(5,bytes.length,true)
  data.set(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),9)
  data.set(bytes,41)
  paint(Math.ceil(Math.sqrt(data.length*2)),i=>
    i%2 ? data[i>>1]&15 : data[i>>1]>>4)
  return new Promise(resolve=>canvas.toBlob(resolve))
}

async function decode(blob){
  const bitmap=await createImageBitmap(blob,{colorSpaceConversion:'none'})
  const size=bitmap.width
  try{
    if(size!==bitmap.height || size<10 || size>4096) throw Error()
    canvas.width=canvas.height=size
    ctx.drawImage(bitmap,0,0)
  }finally{bitmap.close()}
  const pixels=ctx.getImageData(0,0,size,size).data
  const data=new Uint8Array(Math.floor(size*size/2))
  for(let i=0;i<2*data.length;i++){
    const j=i*4
    const n=indices.get(pixels[j]*65536+pixels[j+1]*256+pixels[j+2])
    if(n===undefined) throw Error()
    data[i>>1]|=i%2?n:n<<4
  }
  const length=new DataView(data.buffer).getUint32(5,true)
  if(!magic.every((v,i)=>v===data[i]) || !length || length+41>data.length) throw Error()
  const bytes=data.slice(41,41+length)
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  if(!hash.every((v,i)=>v===data[i+9])) throw Error()
  return bytes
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
function mode(read){
  if(busy) return
  clearResult()
  example()
  $('#create').setAttribute('aria-pressed',!read)
  $('#read').setAttribute('aria-pressed',read)
  $('#title').innerHTML=read?'Escolta la<br>imatge.':'Fes visible<br>el so.'
  $('#intro').textContent=read?'Carrega un PNG original de Sonograma per recuperar el so.':'Grava fins a 10 segons i transforma el so en una imatge que es pot escoltar.'
  $('#controls').hidden=read
  $('#upload').hidden=!read
  $('time').textContent='00:00'
}
function show(bytes){
  player.src=URL.createObjectURL(new Blob([bytes],{type:bytes[0]===26?'audio/webm':bytes[0]===79?'audio/ogg':'audio/mp4'}))
  $('#caption').textContent=canvas.width+' × '+canvas.height+' px'
  $('#result').hidden=false
  $('#actions').hidden=!file
}
player.onerror=()=>{if(player.hasAttribute('src'))statusText.textContent='Aquest navegador no pot reproduir el format de so.'}
$('#create').onclick=()=>mode(false)
$('#read').onclick=()=>mode(true)
$('#info').onclick=()=>$('dialog').showModal()
$('#instructions').innerHTML='<p>1. Grava un so. Cada píxel representa quatre bits de dades amb un dels setze colors.</p><p>2. Envia el PNG com a fitxer original. Una captura de pantalla o una foto comprimida pot perdre dades.</p><p>3. Qui el rebi pot obrir aquesta web, prémer Desxifra i triar el PNG.</p><p>Tot es processa al dispositiu. Qualsevol persona amb la imatge pot escoltar el so.</p>'
$('input').onchange=async e=>{
  const image=e.target.files[0]
  if(!image || busy) return
  busy=true
  clearResult()
  e.target.value=''
  try{show(await decode(image))}
  catch{example();statusText.textContent='No es pot recuperar el so. Demana el PNG original sense modificar.'}
  finally{busy=false}
}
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
  let stream
  const finish=()=>{
    clearInterval(timer)
    stream?.getTracks().forEach(t=>t.stop())
    record.textContent='Torna a gravar'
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
        const bytes=new Uint8Array(await new Blob(parts).arrayBuffer())
        if(!bytes.length)throw Error()
        file=new File([await encode(bytes)],'sonograma.png',{type:'image/png'})
        $('#save').href=URL.createObjectURL(file)
        $('#share').hidden=!navigator.canShare?.({files:[file]})
        statusText.textContent='Envia el PNG com a fitxer original per conservar el so.'
        show(bytes)
      }catch{statusText.textContent='No s’ha pogut crear la imatge. Torna-ho a provar.'}
      finally{finish()}
    }
    recorder.start()
    record.textContent='Atura'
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
