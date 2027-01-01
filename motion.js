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
  let gz=-1,az=0,gravityZ=-1
  function orientation(e){
    if(!Number.isFinite(e.beta)||!Number.isFinite(e.gamma))return
    const b=e.beta*rad,g=e.gamma*rad
    gx=Math.sin(g)*Math.cos(b)
    gy=Math.sin(b)
    gz=-Math.cos(g)*Math.cos(b)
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
        if(Number.isFinite(g.z))gz=clamp(-filtered[2]*scale,1)
      }
    }
    const sign=ios?-1:1
    ax=clamp(-sign*(a?.x||0),40)
    ay=clamp(sign*(a?.y||0),40)
    az=clamp(-sign*(a?.z||0),40)
    const rate=e.rotationRate
    spin=clamp((rate?.alpha||0)*rad,9)
    burst=clamp(Math.abs(a?.z||0)+Math.hypot(rate?.beta||0,rate?.gamma||0)*.014,32)
    motionAt=now
    wake()
  }
  // World units are canvas units. Velocities are per fixed 1/120 s tick.
  const depth=86,width=480,step=1000/120,cols=14
  let height,stones=[],accumulator=0,gravityX=0,gravityY=0
  let bins,next,atlas,still=0,resting=false
  const stride=2+Math.ceil(width/32)
  function disturb(power){
    resting=false
    still=0
    if(power)for(const s of stones){
      const angle=Math.random()*2*Math.PI
      const speed=power*(.35+Math.random()*.65)*.5
      s.vz+=(Math.random()-.35)*speed*2
      s.vx+=Math.cos(angle)*speed
      s.vy+=Math.sin(angle)*speed
      s.omega+=(Math.random()-.5)*speed*.07
    }
    wake()
  }
  // Normal impulse and Coulomb friction at the contact between two spheres.
  function collide(a,b){
    const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,r=a.r+b.r
    const d2=dx*dx+dy*dy+dz*dz
    if(d2>=r*r)return
    const d=Math.sqrt(d2)||1
    const nx=d2?dx/d:1,ny=dy/d,nz=dz/d
    const inv=1/(a.invMass+b.invMass)
    const correction=(r-d)*inv*.94
    a.x-=nx*correction*a.invMass
    a.y-=ny*correction*a.invMass
    b.x+=nx*correction*b.invMass
    b.y+=ny*correction*b.invMass
    a.z-=nz*correction*a.invMass
    b.z+=nz*correction*b.invMass
    const vx=b.vx-a.vx,vy=b.vy-a.vy,vz=b.vz-a.vz
    const closing=-(vx*nx+vy*ny+vz*nz)
    if(closing<=0)return
    const j=closing*inv*(closing>1?1.18:1)
    // Tangential sliding plus spin about the screen normal.
    const spin=a.omega*a.r+b.omega*b.r
    const tx=vx+closing*nx+ny*spin,ty=vy+closing*ny-nx*spin,tz=vz+closing*nz
    const f=Math.min(inv*.28,j*.48/(Math.sqrt(tx*tx+ty*ty+tz*tz)||1))
    const ix=nx*j-tx*f,iy=ny*j-ty*f,iz=nz*j-tz*f
    a.vx-=ix*a.invMass
    a.vy-=iy*a.invMass
    a.vz-=iz*a.invMass
    b.vx+=ix*b.invMass
    b.vy+=iy*b.invMass
    b.vz+=iz*b.invMass
    const torque=2.5*f*(nx*ty-ny*tx)
    a.omega+=torque*a.invMass/a.r
    b.omega+=torque*b.invMass/b.r
  }
  function walls(s){
    if(s.z<s.r||s.z>depth-s.r){
      s.z=Math.max(s.r,Math.min(depth-s.r,s.z))
      if((s.z-depth/2)*s.vz>0){
        s.vz*=Math.abs(s.vz)>1?-.24:0
        s.vx*=.985
        s.vy*=.985
      }
    }
    if(s.x<s.r||s.x>width-s.r){
      s.x=Math.max(s.r,Math.min(width-s.r,s.x))
      if((s.x-width/2)*s.vx>0)s.vx*=-.16
      s.vy*=.91
    }
    if(s.y<s.r||s.y>height-s.r){
      s.y=Math.max(s.r,Math.min(height-s.r,s.y))
      if((s.y-height/2)*s.vy>0)s.vy*=-.16
      s.vx*=.91
    }
  }
  function integrate(flat,kick,turn){
    const damp=flat ? .923:.991
    for(const s of stones){
      const noise=kick*.014
      const shakeX=kick?noise*(Math.random()-.5):0
      const shakeY=kick?noise*(Math.random()-.5):0
      s.vx=s.vx*damp+gravityX*.625+shakeX+turn*(s.y-height/2)*.00021
      s.vy=s.vy*damp+gravityY*.625+shakeY-turn*(s.x-width/2)*.00021
      s.vz=s.vz*.987+gravityZ*.625+noise*(Math.random()-.5)
      const speed2=s.vx*s.vx+s.vy*s.vy+s.vz*s.vz
      if(speed2>81){
        const scale=9/Math.sqrt(speed2)
        s.vx*=scale
        s.vy*=scale
        s.vz*=scale
      }
      s.oldX=s.x; s.oldY=s.y; s.oldZ=s.z
      s.z+=s.vz
      s.x+=s.vx
      s.y+=s.vy
      s.omega*=flat ? .9:.974
      s.angle+=s.omega
    }
    // A bin is wider than any stone. Only the eight adjacent bins can touch.
    for(let pass=0;pass<7;pass++){
      bins.fill(-1)
      for(let i=0;i<stones.length;i++){
        const s=stones[i]
        walls(s)
        const bin=1+(s.x>>5)+stride*(1+(s.y>>5))
        for(let k=bin-stride;k<=bin+stride;k+=stride){
          for(let cell=k-1;cell<=k+1;cell++){
            for(let j=bins[cell];j!==-1;j=next[j])collide(s,stones[j])
          }
        }
        next[i]=bins[bin]
        bins[bin]=i
      }
    }
    let peak=0
    for(const s of stones){
      walls(s)
      // Feed contact corrections back into velocity to keep stacks stable.
      const dx=s.x-s.oldX,dy=s.y-s.oldY,dz=s.z-s.oldZ
      s.vz+=.65*(dz-s.vz)
      s.vx+=.65*(dx-s.vx)
      s.vy+=.65*(dy-s.vy)
      peak=Math.max(peak,dx*dx+dy*dy+dz*dz+25*s.omega*s.omega)
    }
    return peak
  }
  function texture(c,s,rgb){
    c.save()
    c.translate(s.u+32,s.v+32)
    c.scale(2,2)
    const shade=(scale,offset)=>'rgb('+rgb.map(v=>v*scale+offset).join(',')+')'
    const gradient=c.createRadialGradient(-5,-6,0,0,0,s.r)
    gradient.addColorStop(0,shade(1.05,42))
    gradient.addColorStop(.52,shade(.96,4))
    gradient.addColorStop(.85,shade(.66,0))
    gradient.addColorStop(1,shade(.36,0))
    c.fillStyle=gradient
    c.beginPath()
    const sides=11+Math.floor(Math.random()*4)
    for(let i=0;i<sides;i++){
      const a=i*2*Math.PI/sides
      const r=s.r*(.97+.05*Math.random())
      c.lineTo(Math.cos(a)*r,Math.sin(a)*r)
    }
    c.closePath()
    c.fill()
    c.clip()
    for(let i=0;i<70;i++){
      c.fillStyle=i%2?'#ffffff23':'#00000023'
      c.fillRect(Math.random()*28-14,Math.random()*28-14,.75,.75)
    }
    c.restore()
  }
  // Prepare immutable artwork in small batches. Never simulate speculative motion.
  const label=document.querySelector('#preparing'),progress=label.querySelector('progress')
  const jobs=new Map()
  function prepare(src){
    if(jobs.has(src))return jobs.get(src)
    const w=src===cover?src.naturalWidth:src.width,h=src===cover?src.naturalHeight:src.height
    if(!w||!h)return
    const boxHeight=Math.round(width*h/w),rows=Math.round(boxHeight*cols/width)
    const palette=document.createElement('canvas')
    palette.width=cols
    palette.height=rows
    const sampler=palette.getContext('2d')
    sampler.imageSmoothingQuality='high'
    sampler.drawImage(src,0,0,cols,rows)
    const colors=sampler.getImageData(0,0,cols,rows).data
    const sheet=document.createElement('canvas')
    sheet.width=cols*64
    sheet.height=rows*64
    const ctx=sheet.getContext('2d')
    const items=[]
    const job={sheet,items,boxHeight,count:rows*cols}
    jobs.set(src,job)
    function batch(){
      const start=performance.now()
      do{
        const i=items.length,col=i%cols,row=Math.floor(i/cols)
        const r=10+Math.random()*5.4
        const s={x:(col+.5)*width/cols+4*Math.random()-2,y:(row+.5)*boxHeight/rows+4*Math.random()-2,
          r,z:r+Math.random()*(depth-2*r),vz:0,invMass:1/(r*r*r*(.8+Math.random()*.4)),vx:0,vy:0,omega:0,
          angle:Math.random()*6.28,u:col*64,v:row*64}
        const rgb=Array.from(colors.slice(4*i,4*i+3),v=>Math.min(245,Math.max(42,128+(v-128)*1.5)))
        texture(ctx,s,rgb)
        items.push(s)
      }while(items.length<job.count&&performance.now()-start<3)
      if(jobs.get(src)!==job)return
      if(!two.hidden && src===(picture.hidden?cover:picture)){
        progress.value=items.length/job.count
        if(items.length===job.count)reset()
      }
      if(items.length<job.count)setTimeout(batch,0)
    }
    setTimeout(batch,0)
    return job
  }
  function reset(){
    cancelAnimationFrame(frame)
    frame=last=accumulator=gravityX=gravityY=still=0
    resting=false
    stones=[]
    layer.hidden=true
    surface.classList.remove('active')
    if(two.hidden)return
    const job=prepare(picture.hidden?cover:picture)
    label.hidden=!!job&&job.items.length===job.count
    if(!label.hidden){
      progress.value=job?job.items.length/job.count:0
      return
    }
    atlas=job.sheet
    height=job.boxHeight
    stones=job.items.map(item=>({...item}))
    order=stones.slice()
    bins=new Int16Array(stride*(2+Math.ceil(height/32)))
    next=new Int16Array(stones.length)
    layer.width=width*1.5
    layer.height=Math.round(height*1.5)
    layer.hidden=false
    surface.classList.add('active')
    wake()
  }
  // Pinhole projection through the front face. Keep solver order independent.
  let order=[]
  const shadow=document.createElement('canvas')
  shadow.width=shadow.height=64
  const sc=shadow.getContext('2d')
  const falloff=sc.createRadialGradient(32,32,0,32,32,32)
  falloff.addColorStop(0,'#000e')
  falloff.addColorStop(.55,'#0009')
  falloff.addColorStop(1,'#0000')
  sc.fillStyle=falloff
  sc.fillRect(0,0,64,64)
  const byDepth=(a,b)=>a.z-b.z
  function render(){
    const cx=width/2+clamp(gravityX,1)*145,cy=height/2+clamp(gravityY,1)*160
    const focal=760,scale=focal/(focal+depth)
    const x=cx*(1-scale),y=cy*(1-scale),w=width*scale,h=height*scale
    brush.setTransform(1.5,0,0,1.5,0,0)
    brush.fillStyle='#111418'
    brush.fillRect(0,0,width,height)
    function wall(color,a,b,c,d,e,f,g,h){
      brush.fillStyle=color
      brush.beginPath()
      brush.moveTo(a,b)
      brush.lineTo(c,d)
      brush.lineTo(e,f)
      brush.lineTo(g,h)
      brush.fill()
    }
    wall('#191d22',0,0,width,0,x+w,y,x,y)
    wall('#272c31',0,0,x,y,x,y+h,0,height)
    wall('#454a50',width,0,width,height,x+w,y+h,x+w,y)
    wall('#50555a',0,height,x,y+h,x+w,y+h,width,height)
    const floor=brush.createLinearGradient(x,y,x+w,y+h)
    floor.addColorStop(0,'#23272d')
    floor.addColorStop(1,'#3b4149')
    brush.fillStyle=floor
    brush.fillRect(x,y,w,h)
    brush.strokeStyle='#0009'
    brush.strokeRect(x,y,w,h)
    order.sort(byDepth)
    for(const s of order){
      const size=(s.r*1.6+s.z*.21)*scale
      brush.globalAlpha=1-.78*s.z/depth
      brush.drawImage(shadow,x+(s.x+s.z*.23)*scale-size,y+(s.y+s.z*.31)*scale-size,2*size,2*size)
    }
    brush.globalAlpha=1
    for(const s of order){
      const k=focal/(focal+depth-s.z)
      const px=cx+(s.x-cx)*k,py=cy+(s.y-cy)*k
      brush.globalAlpha=.74+.26*s.z/depth
      const cos=1.5*k*Math.cos(s.angle),sin=1.5*k*Math.sin(s.angle)
      brush.setTransform(cos,sin,-sin,cos,1.5*px,1.5*py)
      brush.drawImage(atlas,s.u,s.v,64,64,-16,-16,32,32)
    }
    brush.setTransform(1.5,0,0,1.5,0,0)
    brush.globalAlpha=1
    brush.strokeStyle='#ffffff55'
    brush.lineWidth=2
    brush.strokeRect(1,1,width-2,height-2)
  }
  function draw(now){
    frame=0
    accumulator+=last?Math.min(50,now-last):1000/60
    last=now
    const [x,y]=drag?[drag.x,drag.y]:axes(gx,gy)
    const decay=Math.exp(-Math.max(0,now-motionAt-16)/24)
    const [fx,fy]=axes(ax*decay,ay*decay)
    const tx=clamp(x+fx/9.81,2.4),ty=clamp(y+fy/9.81,2.4)
    const tz=drag?-.36:clamp(gz+az*decay/9.81,2.4)
    if(Math.abs(tz-gravityZ)>.035){
      gravityZ=tz
      disturb(0)
    }
    const flat=Math.hypot(tx,ty)<.025
    if(flat && (gravityX||gravityY)){
      disturb(0)
      gravityX=gravityY=0
    }else if(!flat && Math.hypot(tx-gravityX,ty-gravityY)>.016){
      gravityX=tx
      gravityY=ty
      disturb(0)
    }
    const kick=Math.max(0,burst*decay-2)
    const turn=Math.abs(spin*decay)>.2?spin*decay:0
    if(kick||turn)disturb(0)
    if(resting){last=accumulator=0;return}
    while(accumulator>=step){
      const peak=integrate(flat,kick,turn)
      still=peak<.03?still+1:0
      accumulator-=step
    }
    if(still>30){
      resting=true
      for(const s of stones)s.vx=s.vy=s.vz=s.omega=0
    }
    render()
    if(!resting)wake()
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
    gz=-1
    az=0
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
    if(!original.hidden&&!jobs.has(picture)){
      picture.width=original.width
      picture.height=original.height
      picture.getContext('2d').drawImage(original,0,0)
    }
    reset()
    waiting=true
    try{
      // Request both during the same user gesture on iOS.
      const results=await Promise.allSettled([Motion,Orientation].filter(Boolean).map(
        async type=>type.requestPermission?type.requestPermission():'granted'))
      if(two.hidden)return
      if(results.some(r=>r.value==='granted'))listen(true)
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
  function preload(){
    prepare(cover)
    if(!two.hidden&&picture.hidden)reset()
  }
  if(cover.complete)preload()
  else cover.addEventListener('load',preload,{once:true})
  new MutationObserver(()=>{
    jobs.delete(picture)
    if(!original.hidden){
      picture.width=original.width
      picture.height=original.height
      picture.getContext('2d').drawImage(original,0,0)
      prepare(picture)
    }
  }).observe(original,{attributes:true,attributeFilter:['hidden']})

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
