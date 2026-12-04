// Pure public-information interface: no RunState, hidden identity or RNG accepted.
export function inferPublic(board,mode='neighbors8'){
 const live=board.filter(c=>c.present),known=new Map(live.filter(c=>c.known).map(c=>[c.id,c.known]));
 const explicit=new Set(known.keys());let contradiction=false,passes=0;
 for(;passes<30;passes++){
  const equations=[];let changes=0;
  for(const c of board.filter(c=>c.marked&&Number.isInteger(c.number))){
   const near=live.filter(b=>mode==='neighbors8'?Math.max(Math.abs(c.x-b.x),Math.abs(c.y-b.y))<=1:Math.abs(c.x-b.x)+Math.abs(c.y-b.y)<=1);
   equations.push({ids:new Set(near.filter(b=>!known.has(b.id)).map(b=>b.id)),n:c.number-near.filter(b=>known.get(b.id)==='threat').length});
  }
  const base=[...equations];for(const a of base)for(const b of base)if(a!==b&&a.ids.size<b.ids.size&&[...a.ids].every(id=>b.ids.has(id)))equations.push({ids:new Set([...b.ids].filter(id=>!a.ids.has(id))),n:b.n-a.n});
  for(const e of equations){if(e.n<0||e.n>e.ids.size){contradiction=true;break;}if(e.n!==0&&e.n!==e.ids.size)continue;
   const identity=e.n===0?'safe':'threat';for(const id of e.ids){if(known.has(id)&&known.get(id)!==identity){contradiction=true;break;}if(!known.has(id)){known.set(id,identity);changes++;}}
  }
  if(contradiction||!changes)break;
 }
 return {inferred:contradiction?{}:Object.fromEntries([...known].filter(([id])=>!explicit.has(id))),contradiction,passes,coverage:'zero/all + pairwise subset propagation; no global enumeration'};
}
