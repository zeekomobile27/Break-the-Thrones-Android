// Layout is supplied from final exported scene, in Unity metres. No fallback/test
// village in production process. Walls/obstructions include avatar collision radius.
export function compileLayout(data){
  if(data?.schemaVersion!==1||!Array.isArray(data.spawns)||data.spawns.length!==4
      ||!Array.isArray(data.blocked)||!data.bounds||typeof data.sceneRevision!=='string'||!data.sceneRevision)
    throw new Error('Final authoritative layout required');
  const validRect=r=>r&&[r.xMin,r.xMax,r.zMin,r.zMax].every(Number.isFinite)&&r.xMin<r.xMax&&r.zMin<r.zMax;
  if(!validRect(data.bounds)||data.blocked.some(r=>!validRect(r)))throw new Error('Invalid collision layout');
  const radius=.32;
  const bounds=data.bounds,blocked=data.blocked,doors=data.doors??[],merchant=data.merchant??null;
  if(!Array.isArray(doors)||doors.length!==0&&doors.length!==4||
      doors.some((d,i)=>d.seat!==i||!validRect(d.rect)||!validRect(d.openRect)||!Number.isFinite(d.point?.x)||!Number.isFinite(d.point?.z)))
    throw new Error('Invalid door geometry');
  if(merchant&&(!Number.isFinite(merchant.x)||!Number.isFinite(merchant.z)||!Number.isFinite(merchant.radius)||merchant.radius<=0||merchant.radius>3))
    throw new Error('Invalid merchant point');
  const overlaps=(r,x,z)=>x>=r.xMin-radius&&x<=r.xMax+radius&&z>=r.zMin-radius&&z<=r.zMax+radius;
  const isWalkable=(x,z,openDoors=[])=>Number.isFinite(x)&&Number.isFinite(z)&&
    x>=bounds.xMin+radius&&x<=bounds.xMax-radius&&z>=bounds.zMin+radius&&z<=bounds.zMax-radius&&
    !blocked.some(r=>overlaps(r,x,z))&&!doors.some(d=>overlaps(openDoors[d.seat]?d.openRect:d.rect,x,z));
  if(data.spawns.some(s=>!s||!isWalkable(s.x,s.z)))throw new Error('Invalid player spawn');
  if(new Set(data.spawns.map(s=>s.x+','+s.z)).size!==4)throw new Error('Duplicate player spawn');
  return {spawns:data.spawns,isWalkable,doors,merchant,sceneRevision:data.sceneRevision};
}
