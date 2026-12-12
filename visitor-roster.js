import {hasDisplayMedia} from './public-media.js';
// Registration, walking and close-ups use the same character design.
function visitor(id,gender,label,description,edition){
  const folder='assets/'+edition+'/'+id+'/';
  const studio='assets/visitors-fitted/'+id+'/';
  const referenceImage=studio+'reference.webp';
  return {id,gender,label,description,profile:(gender==='female'?'女访客':'男访客')+' · 三维角色',
    body:folder+'gallery.glb',walkingBody:folder+'walking.bin',detailBody:folder+'portrait.glb',portrait:studio+'card.webp',
    reference:hasDisplayMedia(referenceImage)?{
      image:referenceImage,caption:label+(id==='qing'?' · 整身扫描四面参考图':' · AI 生成的造型参考图'),url:folder+'SOURCES.md'
    }:null};
}
export const VISITORS=[
  visitor('qing','female','青禾','蓝白条纹衬衫 · 靛蓝牛仔裤与黑白运动鞋','visitors-trousers'),
  visitor('heng','male','行川','驼色麂皮夹克 · 白色圆领衫与炭灰长裤','visitors-fitted')
];

// Retired choices can still occur in bookmarks, local storage or an older room.
const identities = new Map([
  ...['qing', 'maya', 'rose', 'cardigan', 'slate', 'hoodie'].map(id => [id, 'qing']),
  ...['heng', 'sam', 'denim', 'linen', 'brick', 'sage'].map(id => [id, 'heng'])
]);

export function resolveVisitorId(value) {
  return identities.get(value) ?? null;
}

// The previous presence protocol already had these two gendered wire IDs.
// They never select a file. Keeping them on the wire allows staggered refreshes.
export function legacyVisitorId(canonical) {
  if (canonical === 'qing') return 'maya';
  if (canonical === 'heng') return 'sam';
  return null;
}
