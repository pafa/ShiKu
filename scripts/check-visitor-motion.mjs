// Exercise the shipped rig and capture on each mesh that a visitor can load.
// Read geometry, skin weights and joints. Surface materials need a browser.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import {gunzipSync} from 'node:zlib';
import {VISITORS} from '../visitor-roster.js';
import {makeWalker} from '../walking.js';

const root=new URL('../',import.meta.url);
registerHooks({resolve(specifier,context,next){
  if(specifier==='three')return {url:new URL('real-viewer/vendor/three.module.min.js',root).href,shortCircuit:true};
  return next(specifier,context);
}});
const motionURL=new URL('assets/visitors-whole/motions/cmu-poses.bin',root);
const originalFetch=globalThis.fetch;
globalThis.fetch=(url,...options)=>url instanceof URL&&url.href===motionURL.href
  ?readFile(url).then(bytes=>new Response(bytes)):originalFetch(url,...options);
const {makeWholeMotion}=await import('../whole-motion.js');
globalThis.fetch=originalFetch;
const THREE=await import('three');
const {visitorBlink}=await import('../scan-surface.js');
const {prepareSplats,bindSplats,disposeSplats}=await import('../visitor-splats.js');
const {GLTFLoader}=await import('../real-viewer/vendor/addons/loaders/GLTFLoader.js');
const loader=new GLTFLoader().register(()=>({name:'motion-test-material',loadMaterial:async()=>new THREE.MeshStandardMaterial()}));
const flat={snap:p=>({...p}),route:(_,p)=>[p],slide:(p,x,z)=>({x:p.x+x,z:p.z+z})};

// A rig can walk even if the portrait layer is missing or its blink
// displacement is out of sync. Check all three load paths before posing it.
async function checkField(gltf,path){
  const {scene,parser}=gltf, field=parser.json.extras?.shikuGaussians;
  const head=scene.getObjectByName('Head'),face=scene.getObjectByName('Portrait');
  assert(head?.isBone&&face?.skeleton?.bones.includes(head),path+' missing head joint');
  assert(field?.version===1&&Number.isInteger(field.count)&&field.count>0&&field.count<=500000,path+' invalid field');
  assert.equal(parser.json.bufferViews[field.bufferView].byteLength,field.count*18,path);
  await prepareSplats(gltf);
  const release=bindSplats(scene,scene);
  const dots=head.children.find(c=>c.geometry?.isInstancedBufferGeometry);
  assert(dots&&release,path+' splats not attached to Head');
  const {attributes:a,instanceCount,boundingSphere}=dots.geometry;
  assert.equal(instanceCount,field.count,path);
  const p=new THREE.Vector3(),n=new THREE.Vector3(),d=new THREE.Vector3();
  let left=false,right=false;
  for(let i=0;i<instanceCount;i++){
    p.fromBufferAttribute(a.center,i).multiplyScalar(.00001);
    n.fromBufferAttribute(a.axis,i);
    d.fromBufferAttribute(a.closure,i).multiplyScalar(.0001);
    if(!boundingSphere.containsPoint(p)||Math.abs(n.length()-1)>.01||
       !a.shape.getX(i)||!a.shape.getY(i)||d.length()>.013)assert.fail(path+' invalid splat '+i);
    if(d.lengthSq()>0){
      if(p.z<=0||p.y<=0||Math.abs(p.x)>.07)assert.fail(path+' blink outside face '+i);
      if(d.y<-.002&&a.pigment.getW(i)>0){if(p.x<0)left=true;else right=true;}
    }
  }
  assert(left&&right,path+' missing left/right lid closure');
  const lid=face.morphTargetDictionary.Blink;
  for(const w of [0,.5,1,0]){
    face.morphTargetInfluences[lid]=w;
    dots.onBeforeRender(null,scene);
    assert.equal(dots.material.uniforms.blink.value,w,path);
  }
  release();disposeSplats(scene);assert.equal(dots.parent,null,path);
}

async function readMesh(path,compressed){
  const bytes=await readFile(new URL(path,root));
  const glb=compressed?gunzipSync(bytes):bytes;
  const gltf=await loader.parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
  await checkField(gltf,path);
  const {scene}=gltf;
  scene.rotation.y=Math.PI;
  return scene;
}

// Measure the posed skeleton, not the motion data before foot placement.
// These are regression budgets for this 60 Hz flat-floor replay, not human
// gait criteria. An earlier solver snapped 16-18° in one frame and stayed
// at the reach limit for up to nine frames just before heel strike.
function checkLevelWalk(body,visitor,advance,forward,dt){
  const point=bone=>bone.getWorldPosition(new THREE.Vector3());
  const legs=['Left','Right'].map(side=>({
    hip:body.getObjectByName(side+'UpLeg'),knee:body.getObjectByName(side+'Leg'),
    foot:body.getObjectByName(side+'Foot'),hand:body.getObjectByName(side+'Hand'),
    strikes:[],lock:0
  }));
  let frame=0,peak=0,longest=0,slip=0,gap=0,apart=0,opposed=0,speedSum=0;
  advance(3,forward);
  advance(10,forward,1,({state,after})=>{
    speedSum+=state.lastSpeed;
    const separation=after[0].z-after[1].z;
    if(Math.abs(separation)>.2){
      apart++;
      const swing=point(legs[0].hand).z-point(legs[1].hand).z;
      if(swing*separation<0&&Math.abs(swing)>.05)opposed++;
    }
    assert(state.feet.some(f=>f.held),visitor.id+' walked without a supporting foot');
    for(const [i,leg] of legs.entries()){
      const knee=point(leg.knee),shin=after[i].clone().sub(knee);
      const angle=THREE.MathUtils.radToDeg(shin.angleTo(knee.sub(point(leg.hip))));
      const change=leg.angle==null?Infinity:Math.abs(angle-leg.angle);
      if(frame)peak=Math.max(peak,change);
      leg.lock=angle<13&&change<.001?leg.lock+1:0;
      if(leg.lock)longest=Math.max(longest,leg.lock+1);
      leg.angle=angle;
      const {anchor,held}=state.feet[i];
      gap=Math.max(gap,held?Math.abs(anchor.y):-anchor.y);
      if(held&&frame&&!leg.previous)leg.strikes.push(frame);
      if(held&&leg.previous){
        // Follow the SAME spot on the shoe. A heel-to-toe roll changes
        // which vertex touches the floor without sliding the old contact.
        const p=leg.foot.localToWorld(leg.local);
        slip=Math.max(slip,Math.hypot(p.x-leg.previous.x,p.z-leg.previous.z));
      }
      leg.previous=held?anchor:null;
      if(held)leg.local=leg.foot.worldToLocal(anchor.clone());
    }
    frame++;
  });
  // Count complete same-foot intervals to avoid bias from partial cycles
  // at either edge of the sample. Each interval contains two steps.
  let cycles=0,elapsed=0;
  for(const {strikes} of legs){
    assert(strikes.length>=3,visitor.id+' missing repeated heel strikes');
    cycles+=strikes.length-1;
    elapsed+=(strikes.at(-1)-strikes[0])*dt;
  }
  const cadence=120*cycles/elapsed,stepLength=speedSum/frame*60/cadence;
  console.log(visitor.label+' 平地行走 '+cadence.toFixed(1)+' 步/分，平均步长 '+stepLength.toFixed(3)+
    ' m，单帧膝角最大变化 '+peak.toFixed(2)+'°，最长伸膝平台 '+longest+
    ' 帧，支撑脚单帧最大滑移 '+(slip*1000).toFixed(2)+' mm，接地偏差 '+(gap*1000).toFixed(2)+' mm');
  assert(peak<12,visitor.id+' knee snapped during a straight walk');
  assert(longest<=3,visitor.id+' knee locked near full extension');
  assert(slip<.005&&gap<.003,visitor.id+' shoe lost contact or slid under load');
  assert(apart>frame*.25&&opposed>apart*.8,visitor.id+' arm swing fell out of step');
}

for(const visitor of VISITORS){
  const rootGroup=new THREE.Group(),walker=makeWalker(flat),dt=1/60;
  const forward={x:0,z:-1},left={x:-1,z:0},right={x:1,z:0};
  const bodies=await Promise.all([
    readMesh(visitor.walkingBody,true),readMesh(visitor.body,false),readMesh(visitor.detailBody,false)
  ]);
  const blink=visitorBlink(()=>0);
  for(const body of bodies){
    const face=body.getObjectByName('Portrait');
    const lid=face?.morphTargetDictionary?.Blink;
    assert(lid!=null,visitor.label+' missing eyelid morph');
    const delta=face.geometry.morphAttributes.position[lid];
    assert.equal(delta.count,face.geometry.attributes.position.count);
    assert(delta.array.every(Number.isFinite)&&delta.array.some(x=>Math.abs(x)>.002));
    blink.bind(body);
    assert.equal(face.morphTargetInfluences[lid],0);
    for(let frame=0;frame<105;frame++)blink.update(dt);
    assert.equal(face.morphTargetInfluences[lid],1);
    const next=bodies[(bodies.indexOf(body)+1)%bodies.length].getObjectByName('Portrait');
    assert.equal(next.morphTargetInfluences[next.morphTargetDictionary.Blink],0);
    blink.bind(next);
    assert.equal(next.morphTargetInfluences[next.morphTargetDictionary.Blink],1);
    for(let frame=0;frame<12;frame++)blink.update(dt);
    assert.equal(next.morphTargetInfluences[next.morphTargetDictionary.Blink],0);
    blink.bind(body);blink.reset();
    assert.equal(face.morphTargetInfluences[lid],0);
    rootGroup.add(body);
    rootGroup.position.set(0,0,0);rootGroup.rotation.y=0;rootGroup.updateMatrixWorld(true);
    walker.reset(0,0,0);
    const rig=makeWholeMotion(body,{id:visitor.id});
    const feet=['LeftFoot','RightFoot'].map(name=>body.getObjectByName(name));
    const footPositions=()=>feet.map(bone=>bone.getWorldPosition(new THREE.Vector3()));
    function advance(seconds,input,pace=1,observe){
      for(let i=0;i<Math.round(seconds/dt);i++){
        const before=footPositions(),wasBraking=rig.captureState().stopping;
        walker.step(dt,input,pace);
        rootGroup.position.set(walker.state.x,0,walker.state.z);
        rootGroup.rotation.y=walker.state.heading;rootGroup.updateMatrixWorld(true);
        rig.update({dt});
        const after=footPositions(),state=rig.captureState();
        observe?.({after,state,wasBraking,travel:Math.max(...after.map((p,side)=>p.distanceTo(before[side])))});
      }
    }

    if(body===bodies[0]){
      checkLevelWalk(body,visitor,advance,forward,dt);
      walker.reset(0,0,0);rootGroup.position.set(0,0,0);rootGroup.updateMatrixWorld(true);rig.reset();
    }
    advance(.3,null);advance(3.14,forward);advance(1.4,null);advance(2.35,left);
    let pivots=0;
    advance(1.8,right,1,({wasBraking,state,travel})=>{
      if(!wasBraking||state.stopping||state.turnWeight<=0)return;
      assert(travel<.055,visitor.id+' changed foot location abruptly while turning');
      pivots++;
    });
    assert(pivots>0,'direction reversal did not exercise brake-to-pivot transition');
    advance(.87,right);advance(1.65,null);advance(.11,right);
    let tapPeak=0;
    advance(1.3,null,1,({travel})=>{tapPeak=Math.max(tapPeak,travel);});
    assert(tapPeak<.035,visitor.id+' kicked a foot forward after releasing a short tap');
    assert.equal(rig.isSettling(),false,'idle pose never settled');

    advance(3,right);
    for(const pace of [.42,.22]){
      advance(1,right,pace);
      const offsets=[],supports=new Set();
      advance(3,right,pace,({after,state})=>{
        offsets.push(after[0].x-after[1].x);
        const [l,r]=state.feet.map(f=>f.held);
        if(l!==r)supports.add(l?'left':'right');
      });
      assert.equal(supports.size,2,'slow walk did not alternate single-foot support');
      assert(Math.max(...offsets)-Math.min(...offsets)>.2,'feet stayed still during slow forward travel');
    }
    rootGroup.remove(body);
  }

  // Local and remote visitors can both switch mesh while a foot carries load.
  const [far,near]=await Promise.all([readMesh(visitor.walkingBody,true),readMesh(visitor.detailBody,false)]);
  const atOrigin=()=>{rootGroup.position.set(0,0,0);rootGroup.rotation.y=0;rootGroup.updateMatrixWorld(true);};
  rootGroup.add(far,near);atOrigin();walker.reset(0,0,0);
  const outgoing=makeWholeMotion(far,{id:visitor.id}),incoming=makeWholeMotion(near,{id:visitor.id});
  for(let frame=0;frame<150;frame++){
    walker.step(dt,frame<126?forward:null);
    rootGroup.position.set(walker.state.x,0,walker.state.z);rootGroup.updateMatrixWorld(true);
    outgoing.update({dt});
    if(outgoing.captureState().stopBlend>.2)break;
  }
  const before=outgoing.captureState();
  assert(before.stopBlend>0&&before.stopBlend<1,'LOD scenario missed the braking blend');
  incoming.restoreState(before);
  const after=incoming.captureState();
  for(const key of ['phase','stopTime','stopBlend','stopping','turnWeight','walkWeight'])assert.equal(after[key],before[key],key);
  for(const side of ['LeftFoot','RightFoot']){
    const oldFoot=far.getObjectByName(side).getWorldPosition(new THREE.Vector3());
    const newFoot=near.getObjectByName(side).getWorldPosition(new THREE.Vector3());
    assert(oldFoot.distanceTo(newFoot)<.035,'switching mesh displaced the foot');
  }
  console.log(visitor.label+'：短按、折返、慢行交替承重、收步和行进中切换精度通过。');
}
