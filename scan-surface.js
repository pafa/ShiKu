import * as THREE from 'three';

// One clock per visitor. Changing mesh resolution mid-blink must not reopen the eyes.
export function visitorBlink(random=Math.random){
  let phase,targets=[];
  const {smoothstep}=THREE.MathUtils;
  function apply(){
    const weight=phase<.085?smoothstep(phase,0,.085):1-smoothstep(phase,.11,.26);
    for(const {values,index} of targets)values[index]=weight;
  }
  function reset(){phase=-1.65-random()*1.9;apply();}
  reset();
  return {
    reset,
    bind(figure){
      targets=[];
      figure.traverse(mesh=>{
        const index=mesh.morphTargetDictionary?.Blink;
        if(index!=null&&mesh.morphTargetInfluences)targets.push({values:mesh.morphTargetInfluences,index});
      });
      apply();
    },
    update(dt){
      if(!targets.length||!(dt>0))return;
      phase+=Math.min(dt,.1);
      if(phase>=.26)phase=-2.35-random()*3.15;
      apply();
    }
  };
}

// The source scan supplies both the surface classification and the two eye patches.
// Use the original iris detail even on the smaller moving mesh.
const atlases=new Map();
function acquireAtlas(url){
  let entry=atlases.get(url);
  if(!entry){
    const texture=new THREE.TextureLoader().load(url);
    texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=2;
    entry={texture,users:0};atlases.set(url,entry);
  }
  entry.users++;
  return {texture:entry.texture,release(){if(--entry.users===0){entry.texture.dispose();atlases.delete(url);}}};
}

const expressions=new WeakMap();
const declarations=`
  varying vec4 scanSurfaceParts;
  varying vec3 scanRest;
  uniform sampler2D scanEyes;
  uniform vec3 scanEyeCenter[2];
  uniform vec3 scanEyeRight[2];
  uniform vec3 scanEyeUp[2];
  uniform vec3 scanEyeShape[2];
  uniform vec2 scanLook;
  uniform float eyelid;
  uniform bool eyesReady;

  vec2 eyeUv(vec2 p,int i){
    vec2 unit=clamp((p+vec2(1.6,.85))/vec2(3.2,1.9),vec2(.002),vec2(.998));
    return vec2((unit.x+float(i))*.5,(8.+160.*unit.y)/168.);
  }
  // Work in each photographed eye's tangent frame. The last eight rows
  // of the atlas carry the upper and lower lash lines of this capture.
  float eyeSurface(inout vec3 baseColor){
    if(!eyesReady)return 0.;
    float cornea=0.;
    for(int i=0;i<2;i++){
      vec3 delta=scanRest-scanEyeCenter[i];
      float r=scanEyeShape[i].x;
      if(dot(delta,delta)>r*r*2.7)continue;
      vec2 p=vec2(dot(delta,scanEyeRight[i]),dot(delta,scanEyeUp[i]))/r;
      if(abs(p.x)>1.16||p.y<-.64||p.y>.9)continue;
      vec2 photo=eyeUv(p,i);
      float upper=1.05-1.9*textureLod(scanEyes,vec2(photo.x,6./168.),0.).a;
      float lower=1.05-1.9*textureLod(scanEyes,vec2(photo.x,2./168.),0.).a;
      float width=1.-smoothstep(.82,1.02,abs(p.x));
      float aperture=smoothstep(lower-.028,lower+.092,p.y)*
        (1.-smoothstep(upper-.09,upper+.015,p.y))*width;
      // Offset the photographed pupil from the off-axis acquisition gaze.
      vec2 rest=i==0?vec2(-.151,-.135):vec2(.311,-.120);
      vec2 offset=(rest+scanLook*.64)*width;
      vec2 iris=(i==0?vec2(.025,.24):vec2(-.25,.31))+offset;
      float pupil=1.-smoothstep(.35,.55,length(p-iris));
      vec2 source=p-offset*mix(.58,1.,pupil);
      vec3 color=textureLod(scanEyes,eyeUv(source,i),0.).rgb;
      vec3 around=textureLod(scanEyes,photo,0.).rgb;
      float socket=width*smoothstep(lower-.22,lower-.09,p.y)*(1.-smoothstep(upper+.13,upper+.30,p.y));
      baseColor=mix(baseColor,mix(around,color,aperture)*.88,socket);
      float h=max(.16,upper-lower);
      float high=upper-.76*h*eyelid;
      float low=lower+.24*h*eyelid;
      float wet=smoothstep(low-.045,low+.055,p.y)*(1.-smoothstep(high-.049,high+.01,p.y));
      cornea=max(cornea,wet*width*(1.-smoothstep(.61,.94,eyelid)));
      // The morph supplies the silhouette while the upper lash follows
      // the fold over the cornea. No copy of the iris remains at closure.
      float zone=smoothstep(lower-.12,lower-.02,p.y)*(1.-smoothstep(upper+.04,upper+.16,p.y))*width;
      zone=mix(zone,1.,smoothstep(.65,.98,eyelid)*smoothstep(lower-.21,lower+.01,p.y)*(1.-smoothstep(upper+.05,upper+.23,p.y))*width);
      vec3 skin=textureLod(scanEyes,eyeUv(vec2(p.x,upper+.25),i),0.).rgb;
      float lash=1.-smoothstep(.035,.14,abs(p.y-high));
      float curve=.74+.20*smoothstep(lower-.1,upper+.2,p.y);
      vec3 lidColor=skin*curve*mix(1.,.13,lash);
      baseColor=mix(baseColor,lidColor,zone*smoothstep(.0,.48,eyelid)*(1.-wet*(1.-smoothstep(.66,.94,eyelid))));
    }
    return cornea;
  }`;

export function prepareScanSurface(mesh){
  const data=mesh.userData.scanSurface,attribute=mesh.geometry?.getAttribute('_visitorsurface');
  if(!data?.atlas||data.eyes?.length!==2||!attribute)return;
  const atlas=acquireAtlas(new URL(data.atlas,import.meta.url).href),original=mesh.material;
  const material=original.clone();mesh.material=material;
  const vectors=key=>data.eyes.map(eye=>new THREE.Vector3().fromArray(eye[key]));
  const state={gaze:new THREE.Vector2(),secondary:new THREE.Vector2()};
  expressions.set(mesh,state);
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{
      eyesReady:{get value(){return Boolean(atlas.texture.image);}},
      eyelid:{get value(){return mesh.morphTargetInfluences?.[mesh.morphTargetDictionary?.Blink]??0;}},
      scanEyes:{value:atlas.texture},scanEyeCenter:{value:vectors('center')},scanEyeRight:{value:vectors('right')},
      scanEyeUp:{value:vectors('up')},scanEyeShape:{value:data.eyes.map(e=>new THREE.Vector3(e.radius,e.top,e.bottom))},
      scanLook:{value:state.gaze},scanInertia:{value:state.secondary}
    });
    shader.vertexShader='attribute vec4 _visitorsurface; varying vec4 scanSurfaceParts; varying vec3 scanRest; uniform vec2 scanInertia;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      scanSurfaceParts=_visitorsurface;scanRest=position;
      transformed.xz+=scanInertia*_visitorsurface.w;
    `);
    shader.fragmentShader=declarations+'\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      // Fade the capture seam at the hairline into the surrounding diffuse colour.
      float seam=1.-smoothstep(.0035,.009,length(scanRest-vec3(.082,1.591,.079)));
      vec3 skinTone=vec3(.57,.345,.231);
      diffuseColor.rgb=mix(diffuseColor.rgb,skinTone*.82,seam);
      float scanCornea=eyeSurface(diffuseColor.rgb);
      float hairWeight=smoothstep(.32,.92,scanSurfaceParts.y);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.65,.77,.83),hairWeight);
      // Preserve the photographed blue stripes, including the sleeve cuffs.
      vec3 cloth=diffuseColor.rgb;
      float fabric=smoothstep(.87,.9,scanRest.y)*smoothstep(.32,.84,scanSurfaceParts.z);
      diffuseColor.rgb=mix(cloth,cloth*vec3(.88,.95,1.),fabric);
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      float scanSkin=clamp(scanSurfaceParts.x,0.,1.);
      float scanHair=clamp(scanSurfaceParts.y,0.,1.);
      float scanCloth=clamp(scanSurfaceParts.z,0.,1.);
      // Use the registered eye spacing to locate the nose and forehead on
      // this particular face. The neck, jaw and arms keep their softer sheen.
      float facialSheen=0.;
      if(scanSkin>.06){
        vec3 facePoint=scanRest-(scanEyeCenter[0]+scanEyeCenter[1])*.5;
        float eyeSpacing=max(.03,distance(scanEyeCenter[0],scanEyeCenter[1]));
        vec2 faceUv=vec2(dot(facePoint,scanEyeRight[0]),dot(facePoint,scanEyeUp[0]))/eyeSpacing;
        float bridge=length((faceUv-vec2(0.,-.23))*vec2(5.8,2.7));
        float brow=length((faceUv-vec2(0.,.43))*vec2(1.8,3.8));
        float forward=dot(facePoint,cross(scanEyeRight[0],scanEyeUp[0]));
        facialSheen=(1.-smoothstep(.13,1.,min(bridge,brow)))*smoothstep(-.054,-.006,forward);
      }
      #ifdef USE_ROUGHNESSMAP
        // Recorded roughness retains the original fabric and skin variation.
        roughnessFactor=clamp(roughnessFactor-.045*facialSheen*scanSkin,.15,1.);
      #else
        roughnessFactor=mix(roughnessFactor,.88,scanCloth);
        roughnessFactor=mix(roughnessFactor,.59,scanHair);
        roughnessFactor=mix(roughnessFactor,.58-.105*facialSheen,scanSkin);
      #endif
      roughnessFactor=mix(roughnessFactor,.16,scanCornea);
    `).replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>
      float grazing=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.);
      vec3 roomLight=reflectedLight.indirectDiffuse+.20*reflectedLight.directDiffuse;
      reflectedLight.indirectDiffuse+=roomLight*vec3(.079,.034,.022)*scanSkin*(.32+grazing);
      reflectedLight.indirectSpecular+=roomLight*grazing*(.026*scanCloth+.036*scanHair);
    `);
  };
  material.customProgramCacheKey=()=>'registered-scan-surface-v5';
  return ()=>{expressions.delete(mesh);material.dispose();atlas.release();};
}

// One set of uniform values per skeleton allows people wearing the same look
// to glance at different objects without sharing gaze or hair motion.
export function scanPerformance(figure){
  const states=[];figure.traverse(mesh=>{const s=expressions.get(mesh);if(s)states.push(s);});
  const head=figure.getObjectByName('Head');
  if(!states.length||!head)return null;
  const forward=new THREE.Vector3(0,0,1),inverse=new THREE.Quaternion();
  const frame=new THREE.Quaternion(),rest=new THREE.Quaternion(),local=new THREE.Vector3(),origin=new THREE.Vector3();
  const chest=figure.getObjectByName('Spine2')||head,upperFacing=new THREE.Vector3();
  const lastPos=new THREE.Vector3(),velocity=new THREE.Vector3(),prevVel=new THREE.Vector3(),facing=new THREE.Vector3();
  const swing=new THREE.Vector2(),desired=new THREE.Vector2();
  head.getWorldQuaternion(frame);figure.getWorldQuaternion(rest);const headInverse=rest.clone().invert().multiply(frame).invert();
  let lastYaw=0,lastUpper=0,wasReady=false;
  function reset(){wasReady=false;swing.set(0,0);prevVel.set(0,0,0);for(const s of states){s.gaze.set(0,0);s.secondary.set(0,0);}}
  function update({dt=0,attention}={}){
    dt=Math.min(.12,Math.max(0,dt));if(!dt)return;
    figure.getWorldPosition(origin);figure.getWorldQuaternion(rest);facing.copy(forward).applyQuaternion(rest);
    const yaw=Math.atan2(facing.x,facing.z);
    chest.getWorldQuaternion(frame);
    upperFacing.copy(forward).applyQuaternion(frame);
    const upperYaw=Math.atan2(upperFacing.x,upperFacing.z);
    if(!wasReady){lastPos.copy(origin);lastYaw=yaw;lastUpper=upperYaw;wasReady=true;}
    velocity.copy(origin).sub(lastPos).multiplyScalar(1/dt);
    local.copy(velocity).sub(prevVel).applyQuaternion(inverse.copy(rest).invert());
    const bodyTurn=Math.atan2(Math.sin(yaw-lastYaw),Math.cos(yaw-lastYaw));
    const shoulderTurn=Math.atan2(Math.sin(upperYaw-lastUpper),Math.cos(upperYaw-lastUpper));
    const dyaw=(bodyTurn*.35+shoulderTurn*.65)/dt;lastUpper=upperYaw;
    desired.set(THREE.MathUtils.clamp(-dyaw*.005-local.x*.016,-.016,.016),
      THREE.MathUtils.clamp(-local.z*.022,-.014,.014));
    swing.lerp(desired,1-Math.exp(-dt*6.5));
    prevVel.copy(velocity);lastPos.copy(origin);lastYaw=yaw;
    let gx=0,gy=0;
    if(attention){
      head.getWorldPosition(origin);head.getWorldQuaternion(frame);frame.multiply(headInverse);
      local.set(attention.x,attention.y,attention.z).sub(origin).applyQuaternion(frame.invert());
      if(local.z>.14){
        gx=THREE.MathUtils.clamp(Math.atan2(local.x,local.z)*.36,-.23,.23);
        gy=THREE.MathUtils.clamp(Math.atan2(local.y-.065,Math.hypot(local.x,local.z))*.36,-.13,.16);
      }
    }
    for(const s of states){
      const k=1-Math.exp(-dt*16);s.gaze.x+=(gx-s.gaze.x)*k;s.gaze.y+=(gy-s.gaze.y)*k;
      s.secondary.copy(swing);
    }
  }
  return {reset,update};
}
