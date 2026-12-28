// Layout is supplied from final exported scene, in Unity metres. No fallback/test
// village in production process. Walls/obstructions include avatar collision radius.
export function compileLayout(data){
  if(data?.schemaVersion!==1||!Array.isArray(data.spawns)||data.spawns.length!==4
      ||!Array.isArray(data.blocked)||!data.bounds||typeof data.sceneRevision!=='string'||!data.sceneRevision)
    throw new Error('Final authoritative layout required');
  const validRect=r=>r&&[r.xMin,r.xMax,r.zMin,r.zMax].every(Number.isFinite)&&r.xMin<r.xMax&&r.zMin<r.zMax;
  if(!validRect(data.bounds)||data.blocked.some(r=>!validRect(r)))throw new Error('Invalid collision layout');
  const radius=.32;
  const bounds=data.bounds,blocked=data.blocked;
  const isWalkable=(x,z)=>Number.isFinite(x)&&Number.isFinite(z)&&
    x>=bounds.xMin+radius&&x<=bounds.xMax-radius&&z>=bounds.zMin+radius&&z<=bounds.zMax-radius&&
    !blocked.some(r=>x>=r.xMin-radius&&x<=r.xMax+radius&&z>=r.zMin-radius&&z<=r.zMax+radius);
  if(data.spawns.some(s=>!s||!isWalkable(s.x,s.z)))throw new Error('Invalid player spawn');
  if(new Set(data.spawns.map(s=>s.x+','+s.z)).size!==4)throw new Error('Duplicate player spawn');
  return {spawns:data.spawns,isWalkable,sceneRevision:data.sceneRevision};
}
