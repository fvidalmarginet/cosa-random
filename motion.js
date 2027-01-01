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
  let active=false, waiting=false, frame=0, last=0, tiles=[]
  let gx=0,gy=0,ax=0,ay=0,burst=0,spin=0,tiltAt=-Infinity,motionAt=-Infinity
  let filtered=null,activity=0,drag=null,ignoreClick=false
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
  function axes(x,y){
    const angle=(screen.orientation?.angle ?? window.orientation ?? 0)*rad
    return [x*Math.cos(angle)+y*Math.sin(angle),y*Math.cos(angle)-x*Math.sin(angle)]
  }
  function wake(){
    if((active||drag||activity||last) && !document.hidden && !frame && tiles.length)frame=requestAnimationFrame(draw)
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
      const k=1-Math.exp(-Math.min(100,now-motionAt)/180)
      filtered=filtered?filtered.map((v,i)=>v+k*(sample[i]-v)):sample
      if(!Number.isFinite(a?.x))a={x:g.x-filtered[0],y:g.y-filtered[1],z:sample[2]-filtered[2]}
      if(now-tiltAt>350){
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
  function reset(impulse=0){
    cancelAnimationFrame(frame)
    frame=last=0
    activity=typeof impulse==='number'?impulse:0
    tiles=[]
    layer.hidden=true
    surface.classList.remove('active')
    const src=picture.hidden?cover:picture
    const w=src.naturalWidth||src.width,h=src.naturalHeight||src.height
    if(!w||!h||(!active&&!drag&&!activity))return
    // Group small cells on slower displays while keeping every source pixel.
    const size=src===picture?16:15
    layer.width=w
    layer.height=h
    for(let y=0;y<h;y+=size)for(let x=0;x<w;x+=size){
      const angle=Math.random()*2*Math.PI
      tiles.push({x,y,w:Math.min(size,w-x),h:Math.min(size,h-y),u:0,v:0,dx:0,dy:0,
        mass:.24+Math.random()**2*1.6,rx:Math.cos(angle),ry:Math.sin(angle)})
    }
    wake()
  }
  function draw(now){
    frame=0
    const dt=last?Math.min(.033,(now-last)/1000):1/60
    last=now
    const [x,y]=drag?[drag.x,drag.y]:axes(gx,gy)
    const decay=Math.exp(-Math.max(0,now-motionAt-35)/65)
    const [fx,fy]=axes(ax*decay,ay*decay)
    const kick=Math.max(0,Math.hypot(fx,fy)+burst*decay-1)
    activity=Math.max(activity*Math.exp(-dt*3),kick)
    const w=layer.width,h=layer.height
    const damping=Math.exp(-dt*6.8)
    brush.fillStyle='#070708'
    brush.fillRect(0,0,w,h)
    let moving=false
    const src=picture.hidden?cover:picture
    for(const t of tiles){
      const force=w*t.mass
      const turn=spin*decay*2
      const scatter=activity*.19
      // Damped springs return each piece to its exact position when level.
      t.dx=(t.dx+dt*(force*(3*x+fx*.55+scatter*t.rx)+turn*(t.y-h/2)-32*t.u))*damping
      t.dy=(t.dy+dt*(force*(3*y+fy*.55+scatter*t.ry)-turn*(t.x-w/2)-32*t.v))*damping
      t.u+=t.dx*dt
      t.v+=t.dy*dt
      if(t.x+t.u<0||t.x+t.u>w-t.w){
        t.u=Math.max(0,Math.min(w-t.w,t.x+t.u))-t.x
        t.dx*=-.23
      }
      if(t.y+t.v<0||t.y+t.v>h-t.h){
        t.v=Math.max(0,Math.min(h-t.h,t.y+t.v))-t.y
        t.dy*=-.23
      }
      if(Math.abs(t.dx)+Math.abs(t.dy)>1)moving=true
      brush.drawImage(src,t.x,t.y,t.w,t.h,Math.round(t.x+t.u),Math.round(t.y+t.v),t.w,t.h)
    }
    layer.hidden=false
    surface.classList.add('active')
    if(moving||activity>.05)wake()
    else {
      last=0
      if(!active&&!drag)reset()
    }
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
    reset()
  }
  const first=document.querySelector('#first'),second=document.querySelector('#second')
  const one=document.querySelector('#one'),two=document.querySelector('#two')
  const swap=document.querySelector('#swap'),original=one.querySelector('canvas')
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
  }
  swap.onclick=()=>{
    picture.hidden=!picture.hidden
    cover.hidden=!picture.hidden
    reset(10)
  }
  surface.onclick=()=>{
    if(!ignoreClick)reset(18)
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
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)reset(10)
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
    const dx=e.clientX-start.x,dy=e.clientY-start.y
    if(!drag && Math.hypot(dx,dy)<6)return

    ignoreClick=true
    const scale=Math.max(40,surface.clientWidth*.22)
    drag={x:clamp(dx/scale,1.8),y:clamp(dy/scale,1.8)}
    if(!tiles.length)reset()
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
