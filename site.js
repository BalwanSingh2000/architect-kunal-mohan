// Shared behaviour for every page: mobile menu, photo lightbox, interactive 3D viewer
const $=s=>document.querySelector(s)
let clean=()=>{},generation=0
$('#menu').onclick=()=>$('nav').classList.toggle('open')
document.querySelectorAll('.photo').forEach(a=>a.onclick=ev=>{ev.preventDefault();$('dialog img').src=a.href;$('dialog').showModal()})
document.querySelectorAll('.model').forEach(b=>b.onclick=()=>show(b.textContent))

// Home page hero slider
const slides=[['1600607688969-a5bfcd646154','Architecture','The courtyard house','architecture-interiors.html'],['1600607687920-4e2a09cf159d','Interiors','The open plan','architecture-interiors.html'],['1556912172-45b7abe8b7e1','Modular kitchens','The island kitchen','modular-kitchens-wardrobes.html']]
let i=0
function slide(d){
if(!$('.bar'))return
i=(i+d+3)%3
const [id,type,title,url]=slides[i]
$('.hero').style.backgroundImage='url(https://images.unsplash.com/photo-'+id+'?w=2000&q=85)'
$('.copy a').href=url
$('.copy a').textContent='Explore '+type.toLowerCase()+'　 ↗'
$('.bar div').innerHTML='0'+(i+1)+'<span class="track"><i style="margin-left:'+i*100/3+'%"></i></span>03'
$('.caption').innerHTML='<small>Design study / 0'+(i+1)+'</small>'+title
}
slide(0)

async function show(name){
const id=++generation,host=$('#view');clean();host.textContent='Loading 3D…';$('#options').innerHTML=''
try{
const [T,{OrbitControls},{GLTFLoader},{RoomEnvironment}]=await Promise.all(['three','three/addons/controls/OrbitControls.js','three/addons/loaders/GLTFLoader.js','three/addons/environments/RoomEnvironment.js'].map(x=>import(x)))
let obj=new T.Group(),finish=new T.MeshStandardMaterial({color:0x95654a})
const kitchen=name==='Kitchen',cab=kitchen||name==='Wardrobe'
if(!cab){
let file=name==='Chair'?'SheenChair':'GlamVelvetSofa'
obj=(await new GLTFLoader().loadAsync('https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/'+file+'/glTF-Binary/'+file+'.glb')).scene
}else{
function box(x,y,z,w,h,d,c){let mesh=new T.Mesh(new T.BoxGeometry(w,h,d),c?new T.MeshStandardMaterial({color:c}):finish);mesh.position.set(x,y,z);obj.add(mesh)}
let h=kitchen?.84:2.32
box(0,h/2,0,3,h,.58,0x262321)
for(let j=0;j<6;j++){
let x=j*.5-1.25
box(x,h/2+.04,.31,.493,h-.09,.04)
box(x+(j%2?-.2:.2),kitchen?.74:1.1,.36,.014,kitchen?.12:.62,.028,0xb29154)
if(kitchen)box(x,1.93,0,.493,.82,.4)}
if(kitchen){
box(0,.88,0,3.08,.08,.73,0xf5eee2);box(0,1.22,-.27,3,.6,.03,0xf5eee2)
box(.75,.93,0,.78,.02,.49,0x262321);box(-.8,.93,0,.58,.021,.38,0x757575)
box(-.8,1.09,-.21,.035,.34,.035,0xb29154);box(-.8,1.25,-.095,.035,.035,.25,0xb29154)
box(0,.43,1.5,1.65,.86,.68);box(0,.9,1.5,1.84,.08,.87,0xf5eee2)
}}
if(id!==generation)return
const r=new T.WebGLRenderer({antialias:true}),s=new T.Scene(),cam=new T.PerspectiveCamera(38,1,.01,80),ctl=new OrbitControls(cam,r.domElement)
host.replaceChildren(r.domElement);s.background=new T.Color(0xe7e3dc)
const pm=new T.PMREMGenerator(r),env=pm.fromScene(new RoomEnvironment());s.environment=env.texture;pm.dispose()
r.toneMapping=T.ACESFilmicToneMapping
let b=new T.Box3().setFromObject(obj),scale=3.65/b.getSize(new T.Vector3()).length(),wrap=new T.Group()
wrap.add(obj);wrap.scale.setScalar(scale);wrap.position.copy(b.getCenter(new T.Vector3())).multiplyScalar(-scale);s.add(wrap)
const draw=()=>r.render(s,cam)
ctl.enablePan=false;ctl.maxPolarAngle=Math.PI*.49;ctl.minDistance=2;ctl.maxDistance=15;ctl.addEventListener('change',draw)
function resize(){let w=host.clientWidth,h=Math.min(500,w);r.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix();cam.position.set(2.6,1.6,5);ctl.update();draw()}
resize();addEventListener('resize',resize)
clean=()=>{removeEventListener('resize',resize);ctl.dispose();env.dispose();r.dispose();r.domElement.remove()}
$('#options').innerHTML='<p>Drag to rotate · Pinch or scroll to zoom</p>'
if(cab)for(let [label,c] of Object.entries({Walnut:0x95654a,Olive:0x707354,Sand:0xdccdb7})){let btn=document.createElement('button');btn.className='pill';btn.textContent=label;btn.onclick=()=>{finish.color.set(c);draw()};$('#options').append(btn)}
}catch{if(id===generation)host.textContent='3D unavailable. Check your connection and WebGL support.'}
}
