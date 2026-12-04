import { random } from '../core/random.js';
import type { RunState } from '../core/types.js';
// Grow a connected, irregular silhouette; all coordinates remain logical grid cells.
export function generateMap(count:number,s:RunState):[number,number][] {
 const cells:[number,number][]=[[0,0]],seen=new Set(['0,0']);
 const directions=[[1,0],[-1,0],[0,1],[0,-1]];
 while(cells.length<count){
  const candidates=new Map<string,[number,number]>();
  for(const [x,y] of cells)for(const [dx,dy] of directions){const n:[number,number]=[x+dx!,y+dy!],key=n.join(',');if(!seen.has(key))candidates.set(key,n);}
  const options=[...candidates.values()].sort((a,b)=>(a[0]**2+a[1]**2)-(b[0]**2+b[1]**2));
  const pick=options[Math.floor(random(s)*Math.min(options.length,7))]!;
  cells.push(pick);seen.add(pick.join(','));
 }
 // Avoid accidentally generating a complete rectangle at a square population size.
 const xs=cells.map(c=>c[0]),ys=cells.map(c=>c[1]);
 if((Math.max(...xs)-Math.min(...xs)+1)*(Math.max(...ys)-Math.min(...ys)+1)===count){
  const corner=cells.findIndex(([x,y])=>x===Math.max(...xs)&&y===Math.max(...ys));
  cells.splice(corner,1);cells.push([Math.min(...xs)-1,Math.min(...ys)]);
 }
 const minX=Math.min(...cells.map(c=>c[0])),minY=Math.min(...cells.map(c=>c[1]));
 return cells.map(([x,y])=>[x-minX,y-minY]);
}
