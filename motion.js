// Display layer only. The encoder and download always use the untouched canvas.
;(()=>{
  const surface=document.querySelector('#surface')
  const cover=surface.querySelector('img')
  const picture=surface.querySelector('canvas')
  const layer=document.querySelector('#particles')
  const brush=layer.getContext('2d',{alpha:false})
  const Motion=window.DeviceMotionEvent, Orientation=window.DeviceOrientationEvent
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1)
  let active=false, waiting=false, frame=0, last=0
  let gx=0,gy=0,ax=0,ay=0,burst=0,spin=0,tiltAt=-Infinity,motionAt=-Infinity
  let filtered=null,drag=null,ignoreClick=false
  let accelerometer=null,sensorTimer=0,resume=false
  // Chromium devices may expose Accelerometer without DeviceMotion events.
  function fallbackSensor(){
    if(!active||motionAt!==-Infinity||!window.Accelerometer)return
    try{
      accelerometer=new Accelerometer({frequency:60})
      accelerometer.onreading=()=>{
        if(active)motion({accelerationIncludingGravity:accelerometer})
      }
      accelerometer.onerror=()=>accelerometer?.stop()
      accelerometer.start()
    }catch{accelerometer=null}
  }
  const clamp=(v,max)=>Math.max(-max,Math.min(v,max))
  const rad=Math.PI/180
  // Keep the physics world in the device frame used on entry, even if the
  // browser swaps its viewport axes. Only pointer events use screen axes.
  const screenAngle=()=>screen.orientation?.angle ?? window.orientation ?? 0
  let entryAngle=0,rotation=0,locked=false
  function axes(x,y,angle=entryAngle*rad){
    return [x*Math.cos(angle)+y*Math.sin(angle),y*Math.cos(angle)-x*Math.sin(angle)]
  }
  function wake(){
    if(!two.hidden && !document.hidden && !frame && stones.length)frame=requestAnimationFrame(draw)
  }
  function orientation(e){
    if(!Number.isFinite(e.beta)||!Number.isFinite(e.gamma))return
    const b=e.beta*rad,g=e.gamma*rad
    gx=Math.sin(g)*Math.cos(b)
    gy=Math.sin(b)
    tiltAt=performance.now()
    wake()
  }
  function motion(e){
    const now=performance.now(),g=e.accelerationIncludingGravity
    let a=e.acceleration
    // Accelerometers report opposite gravity signs on iOS and Android.
    if(g && Number.isFinite(g.x) && Number.isFinite(g.y)){
      const sample=[g.x,g.y,g.z||0]
      const k=1-Math.exp(-Math.min(100,now-motionAt)/35)
      filtered=filtered?filtered.map((v,i)=>v+k*(sample[i]-v)):sample
      if(!Number.isFinite(a?.x))a={x:g.x-filtered[0],y:g.y-filtered[1],z:sample[2]-filtered[2]}
      if(now-tiltAt>90){
        const scale=(ios?-1:1)/9.81
        gx=clamp(-filtered[0]*scale,1)
        gy=clamp(filtered[1]*scale,1)
      }
    }
    const sign=ios?-1:1
    ax=clamp(-sign*(a?.x||0),40)
    ay=clamp(sign*(a?.y||0),40)
    const rate=e.rotationRate
    spin=clamp((rate?.alpha||0)*rad,9)
    burst=clamp(Math.abs(a?.z||0)+Math.hypot(rate?.beta||0,rate?.gamma||0)*.014,32)
    motionAt=now
    wake()
  }
  const {Bodies,Body,Composite,Engine,Sleeping}=Matter
  const width=480,step=1000/120
  let engine,height,stones=[],accumulator=0,gravityX=0,gravityY=0
  function disturb(power){
    for(const stone of stones){
      Sleeping.set(stone,false)
      if(!power)continue
      const angle=Math.random()*Math.PI*2
      const speed=power*(.35+Math.random()*.65)
      Body.setVelocity(stone,{
        x:stone.velocity.x+Math.cos(angle)*speed,
        y:stone.velocity.y+Math.sin(angle)*speed
      })
      Body.setAngularVelocity(stone,(Math.random()-.5)*speed*.07)
    }
    wake()
  }
  // Rasterize each convex stone once. The silhouette follows its rigid body.
  function texture(stone,rgb){
    const sprite=document.createElement('canvas')
    sprite.width=sprite.height=96
    const c=sprite.getContext('2d')
    c.translate(48,48)
    c.scale(3,3)
    const shade=(scale,offset)=>'rgb('+rgb.map(v=>v*scale+offset).join(',')+')'
    const gradient=c.createRadialGradient(-5,-6,0,0,0,15)
    gradient.addColorStop(0,shade(1.05,42))
    gradient.addColorStop(.52,shade(.96,4))
    gradient.addColorStop(.85,shade(.66,0))
    gradient.addColorStop(1,shade(.36,0))
    // Cache the contact shadow with the stone instead of redrawing ellipses.
    c.fillStyle='#0007'
    c.beginPath()
    c.ellipse(1,2,11,9,0,0,2*Math.PI)
    c.fill()
    c.fillStyle=gradient
    c.beginPath()
    for(const v of stone.vertices)c.lineTo(v.x-stone.position.x,v.y-stone.position.y)
    c.closePath()
    c.fill()
    c.clip()
    for(let i=0;i<70;i++){
      c.fillStyle=i%2?'#ffffff23':'#00000023'
      c.fillRect(Math.random()*28-14,Math.random()*28-14,.75,.75)
    }
    return sprite
  }
  function reset(){
    cancelAnimationFrame(frame)
    frame=last=accumulator=gravityX=gravityY=0
    stones=[]
    layer.hidden=true
    surface.classList.remove('active')
    if(two.hidden)return
    const src=picture.hidden?cover:picture
    const w=src===cover?src.naturalWidth:src.width,h=src===cover?src.naturalHeight:src.height
    if(!w||!h)return
    height=Math.round(width*h/w)
    layer.width=width*1.5
    layer.height=Math.round(height*1.5)
    const cols=14,rows=Math.round(height*cols/width)
    const palette=document.createElement('canvas')
    palette.width=cols
    palette.height=rows
    const sampler=palette.getContext('2d')
    sampler.imageSmoothingQuality='high'
    sampler.drawImage(src,0,0,cols,rows)
    const colors=sampler.getImageData(0,0,cols,rows).data
    engine=Engine.create({enableSleeping:true,positionIterations:8,velocityIterations:4})
    engine.gravity.scale=.009
    const wall={isStatic:true,friction:.65,restitution:.12}
    Composite.add(engine.world,[
      Bodies.rectangle(-32,height/2,64,height+128,wall),
      Bodies.rectangle(width+32,height/2,64,height+128,wall),
      Bodies.rectangle(width/2,-32,width,64,wall),
      Bodies.rectangle(width/2,height+32,width,64,wall)
    ])
    for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
      const radius=10+Math.random()*5.4
      const stone=Bodies.polygon((col+.5)*width/cols,(row+.5)*height/rows,
        6+Math.floor(Math.random()*4),radius,{
          density:.002+Math.random()*.001,friction:.58,frictionStatic:1.2,
          frictionAir:.018,restitution:.16,sleepThreshold:48,slop:.025
        })
      Body.scale(stone,1,.72+Math.random()*.28)
      const i=4*(row*cols+col)
      const rgb=Array.from(colors.slice(i,i+3),v=>Math.min(245,Math.max(42,128+(v-128)*1.5)))
      stone.sprite=texture(stone,rgb)
      Body.setAngle(stone,Math.random()*Math.PI)
      stones.push(stone)
    }
    Composite.add(engine.world,stones)
    layer.hidden=false
    surface.classList.add('active')
    wake()
  }
  function draw(now){
    frame=0
    accumulator+=last?Math.min(50,now-last):1000/60
    last=now
    const [x,y]=drag?[drag.x,drag.y]:axes(gx,gy)
    const decay=Math.exp(-Math.max(0,now-motionAt-16)/24)
    const [fx,fy]=axes(ax*decay,ay*decay)
    const tx=clamp(x+fx/9.81,2.4),ty=clamp(y+fy/9.81,2.4)
    const flat=Math.hypot(tx,ty)<.025
    if(flat && (gravityX||gravityY)){
      gravityX=gravityY=0
    }else if(!flat && Math.hypot(tx-gravityX,ty-gravityY)>.016){
      gravityX=tx
      gravityY=ty
      disturb(0)
    }
    engine.gravity.x=gravityX
    engine.gravity.y=gravityY
    const kick=Math.max(0,burst*decay-2)
    const turn=spin*decay
    while(accumulator>=step){
      for(const s of stones){
        // Surface drag increases as the tray lies flat.
        s.frictionAir=flat ? .14 : .018
        if(kick||Math.abs(turn)>.2){
          Sleeping.set(s,false)
          const accel=.0002*kick
          Body.applyForce(s,s.position,{
            x:s.mass*(accel*(Math.random()-.5)+turn*(s.position.y-height/2)*.000003),
            y:s.mass*(accel*(Math.random()-.5)-turn*(s.position.x-width/2)*.000003)
          })
        }
        // Keep travel per substep below the smallest stone diameter.
        if(s.speed>26)Body.setSpeed(s,26)
      }
      Engine.update(engine,step)
      // A dense impact can push a body through a wall between solver passes.
      for(const s of stones){
        const {x,y}=s.position
        const nx=Math.max(6,Math.min(width-6,x))
        const ny=Math.max(6,Math.min(height-6,y))
        if(nx!==x||ny!==y){
          Body.setPosition(s,{x:nx,y:ny})
          Body.setVelocity(s,{x:nx===x?s.velocity.x:0,y:ny===y?s.velocity.y:0})
        }
      }
      accumulator-=step
    }
    brush.setTransform(1.5,0,0,1.5,0,0)
    brush.fillStyle='#151619'
    brush.fillRect(0,0,width,height)
    brush.strokeStyle='#393a3b'
    brush.lineWidth=3
    brush.strokeRect(0,0,width,height)
    for(const s of stones){
      const {x,y}=s.position
      const cos=1.5*Math.cos(s.angle),sin=1.5*Math.sin(s.angle)
      brush.setTransform(cos,sin,-sin,cos,1.5*x,1.5*y)
      brush.drawImage(s.sprite,-16,-16,32,32)
    }
    if(kick||Math.abs(turn)>.2||stones.some(s=>!s.isSleeping))wake()
    else last=0
  }
  function listen(on){
    clearTimeout(sensorTimer)
    accelerometer?.stop()
    accelerometer=null
    if(on)sensorTimer=setTimeout(fallbackSensor,1000)
    active=on

    const method=on?'addEventListener':'removeEventListener'
    window[method]('deviceorientation',orientation)
    window[method]('devicemotion',motion)
    filtered=null
    gx=gy=ax=ay=spin=burst=0
    motionAt=tiltAt=-Infinity
    cancelAnimationFrame(frame)
    frame=last=0
    if(on)wake()
  }
  const first=document.querySelector('#first'),second=document.querySelector('#second')
  const one=document.querySelector('#one'),two=document.querySelector('#two')
  const swap=document.querySelector('#swap'),original=one.querySelector('canvas')
  function alignBox(){
    if(two.hidden)return
    const next=(screenAngle()-entryAngle+720)%360
    if(next!==rotation)start=drag=null
    rotation=next
    const sideways=rotation%180!==0
    const w=sideways?innerHeight:innerWidth
    const h=sideways?innerWidth:innerHeight
    const root=document.body
    root.classList.toggle('turned',rotation!==0)
    root.style.setProperty('--turn',-rotation+'deg')
    root.style.setProperty('--box-w',w+'px')
    root.style.setProperty('--box-h',h+'px')
    root.classList.toggle('wide-box',w>h && h<=600)
    wake()
  }
  async function pinBox(){
    entryAngle=screenAngle()
    alignBox()
    const orientation=screen.orientation
    if(!orientation?.lock||!orientation.type||!navigator.maxTouchPoints)return
    try{
      await orientation.lock(orientation.type)
      if(two.hidden)orientation.unlock()
      else locked=true
    }catch{
      // Safari and ordinary browser tabs often only allow visual compensation.
    }
  }
  screen.orientation?.addEventListener?.('change',alignBox)
  window.addEventListener('orientationchange',alignBox)
  window.addEventListener('resize',alignBox)
  function select(secondTab){
    one.hidden=secondTab
    two.hidden=!secondTab
    for(const tab of [first,second]){
      const chosen=(tab===second)===secondTab
      tab.setAttribute('aria-selected',String(chosen))
      tab.tabIndex=chosen?0:-1
    }
  }
  first.onclick=()=>{
    resume=false
    start=drag=null
    listen(false)
    select(false)
    if(locked)screen.orientation.unlock()
    locked=false
    rotation=0
    document.body.classList.remove('turned','wide-box')
  }
  swap.onclick=()=>{
    picture.hidden=!picture.hidden
    cover.hidden=!picture.hidden
    reset()
  }
  surface.onclick=()=>{
    if(!ignoreClick)disturb(11)
    ignoreClick=false
  }
  document.querySelector('nav').onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
    e.preventDefault()
    const tab=e.key==='Home'?first:e.key==='End'?second:e.target===first?second:first
    tab.click()
    if(tab.getAttribute('aria-selected')==='true')tab.focus()
  }
  second.onclick=async()=>{
    if(busy||waiting||!two.hidden)return
    player.pause()
    select(true)
    pinBox()
    swap.hidden=original.hidden
    picture.hidden=original.hidden
    cover.hidden=!picture.hidden
    if(!original.hidden){
      picture.width=original.width
      picture.height=original.height
      picture.getContext('2d').drawImage(original,0,0)
    }
    waiting=true
    try{
      // Request both during the same user gesture on iOS.
      const results=await Promise.allSettled([Motion,Orientation].filter(Boolean).map(
        async type=>type.requestPermission?type.requestPermission():'granted'))
      if(two.hidden)return
      if(results.some(r=>r.value==='granted'))listen(true)
      reset()
    }finally{waiting=false}
  }
  // Direct manipulation also works when motion access is unavailable.

  let start=null
  surface.addEventListener('pointerdown',e=>{
    if(!e.isPrimary || e.button!==0)return
    ignoreClick=false
    start={x:e.clientX,y:e.clientY,id:e.pointerId}
    surface.setPointerCapture(e.pointerId)
  })
  surface.addEventListener('pointermove',e=>{
    if(!start||e.pointerId!==start.id)return
    const [dx,dy]=axes(e.clientX-start.x,e.clientY-start.y,-rotation*rad)
    if(!drag && Math.hypot(dx,dy)<6)return

    ignoreClick=true
    const scale=Math.max(40,surface.clientWidth*.22)
    drag={x:clamp(dx/scale,1.8),y:clamp(dy/scale,1.8)}
    if(!stones.length)reset()
    wake()
  })
  function release(e){
    if(start?.id!==e.pointerId)return
    start=null
    drag=null
    wake()
  }
  surface.addEventListener('pointerup',release)
  surface.addEventListener('pointercancel',release)
  cover.addEventListener('load',reset)

  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      resume=active
      start=drag=null
      listen(false)
    }else if(resume){
      resume=false
      listen(true)
    }
  })
})()
