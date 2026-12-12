// Compare both exhibition rigs on a flat track. This page never joins a room.
import * as T from 'three';
import {acquireVisitorFigure} from './visitor-model.js';
import {makeWholeMotion} from './whole-motion.js';
import {visitorContact} from './visitor-contact.js';
import {VISITORS} from './visitor-roster.js';
import {portraitLight} from './portrait-light.js';

const $=s=>document.querySelector(s);
const canvas=$('canvas'),stage=$('#stage'),play=$('#play'),time=$('#time');
const fps=60,speed=1.28,duration=6;
const specs=['qing','heng'].map(id=>VISITORS.find(person=>person.id===id));

// Run the same motion solver as the gallery, independently for each body.
// Cache local joint transforms so seeking backwards never re-runs foot locks
// out of order. The first left heel strike aligns the two views only once.
function record(figure,spec){
  const world=new T.Group(),joints=[],frames=[];
  world.add(figure);
  figure.traverse(node=>{if(node.isBone)joints.push(node);});
  const rig=makeWholeMotion(figure,{id:spec.id});
  const dt=1/fps;
  let previous=0,cycles=0;
  for(let i=1;frames.length<=duration*fps;i++){
    if(!frames.length&&i>4*fps)throw Error(spec.id+' 未检测到左脚着地');
    world.position.z=-speed*i*dt;
    world.updateMatrixWorld(true);
    rig.update({dt});
    const phase=rig.captureState().phase;
    const strike=phase<previous;
    if(frames.length)cycles+=phase-previous+Number(strike);
    previous=phase;
    if(!frames.length&&(i<2*fps||!strike))continue;
    frames.push(joints.map(j=>({p:j.position.clone(),q:j.quaternion.clone()})));
  }
  world.position.z=0;
  const contact=visitorContact(world,()=>0);
  contact.bind(figure);
  const cadence=120*cycles/duration;
  $('#'+spec.id+'-stats').textContent=cadence.toFixed(1)+' 步/分 · 每步 '+(speed*60/cadence).toFixed(2)+' 米';
  return {world,seek(seconds){
    const frame=seconds*fps,i=Math.min(frames.length-2,Math.floor(frame)),t=frame-i;
    const a=frames[i],b=frames[i+1];
    joints.forEach((joint,k)=>{
      joint.position.lerpVectors(a[k].p,b[k].p,t);
      joint.quaternion.slerpQuaternions(a[k].q,b[k].q,t);
    });
    contact.update();
  }};
}

async function study(){
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.08;
  const scene=new T.Scene(),lights=portraitLight(scene,renderer);
  lights.focus('full');
  renderer.setScissorTest(true);
  const camera=new T.PerspectiveCamera(25,1,.05,20);
  const floor=new T.Mesh(new T.PlaneGeometry(80,80).rotateX(-Math.PI/2),new T.MeshStandardMaterial({color:0xbcb5a4,roughness:.98}));
  floor.receiveShadow=true;
  const grid=new T.GridHelper(20,40,0xa49d8c,0xa49d8c);
  grid.position.y=.001;
  scene.add(floor,grid);
  const leases=await Promise.all(specs.map(spec=>acquireVisitorFigure(spec)));
  const actors=leases.map(({figure},i)=>record(figure,specs[i]));
  for(const actor of actors)scene.add(actor.world);

  let cursor=0,yaw=Math.PI/2,isPlaying=!matchMedia('(prefers-reduced-motion: reduce)').matches,slow=false,last=0;
  let drawnTime,drawnYaw,drawnLight;
  function controls(){
    play.textContent=isPlaying?'暂停':cursor>=duration?'重播':'播放';
    play.setAttribute('aria-pressed',String(isPlaying));
  }
  play.onclick=()=>{
    if(cursor>=duration)cursor=0;
    isPlaying=!isPlaying;
    last=0;
    controls();
  };
  $('#slow').onclick=e=>{slow=!slow;e.target.setAttribute('aria-pressed',String(slow));};
  const angles=document.querySelectorAll('[data-yaw]');
  for(const button of angles)button.onclick=()=>{
    yaw=Number(button.dataset.yaw)*Math.PI/180;
    angles.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  };
  time.oninput=()=>{isPlaying=false;cursor=duration*Number(time.value)/1000;controls();};

  function render(now){
    if(isPlaying&&last&&!document.hidden){
      cursor+=Math.min(.10,(now-last)/1000)*(slow?.5:1);
      // The two strides finish at different phases. Hold the last pose
      // rather than cutting both legs back to the first heel strike.
      if(cursor>=duration){cursor=duration;isPlaying=false;controls();}
    }
    last=now;
    const w=stage.clientWidth,h=stage.clientHeight;
    if(!w||!h){requestAnimationFrame(render);return;}
    if(canvas.width!==Math.floor(w*renderer.getPixelRatio())||canvas.height!==Math.floor(h*renderer.getPixelRatio()))renderer.setSize(w,h,false);
    else if(cursor===drawnTime&&yaw===drawnYaw&&drawnLight===scene.environment){
      requestAnimationFrame(render);
      return;
    }
    drawnTime=cursor;drawnYaw=yaw;drawnLight=scene.environment;
    grid.position.z=(cursor*speed)%.5;
    for(const [side,actor] of actors.entries()){
      for(const other of actors)other.world.visible=other===actor;
      actor.seek(cursor);
      const left=Math.floor(side*w/2),width=Math.floor((side+1)*w/2)-left;
      camera.aspect=width/h;
      const radius=Math.max(4.5,.65/Math.max(.1,camera.aspect*Math.tan(camera.fov*Math.PI/360)));
      camera.position.set(Math.sin(yaw)*radius,1.06,-Math.cos(yaw)*radius);
      camera.lookAt(0,.83,0);
      camera.updateProjectionMatrix();
      renderer.setViewport(left,0,width,h);
      renderer.setScissor(left,0,width,h);
      renderer.render(scene,camera);
    }
    time.value=String(Math.round(cursor/duration*1000));
    time.setAttribute('aria-valuetext',cursor.toFixed(2)+' 秒，共 '+duration+' 秒');
    requestAnimationFrame(render);
  }
  document.querySelectorAll('button,input').forEach(el=>el.disabled=false);
  controls();
  $('#status').textContent='';
  requestAnimationFrame(render);
}
study().catch(e=>{console.error(e);$('#status').textContent='三维对照未能载入，请刷新或使用支持 WebGL 的浏览器。';});
