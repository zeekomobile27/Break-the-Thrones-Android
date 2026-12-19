// A bounded public map projection; never grants ownership, modifies coordinates or exposes UID.
import type {State} from './engine';
import {SKINS,type Skin} from './catalog';
import {validKingdom,type KingdomId} from './kingdoms';
import {validCoord,type Point} from './world';
export type CityAppearance={level:number;skin:Skin;hazm:number};
export type CityAppearanceRecord=CityAppearance&{version:1;realm:KingdomId;x:number;y:number};
const int=(x:unknown,min:number,max:number):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const validSkin=(x:unknown):x is Skin=>typeof x==='string'&&Object.hasOwn(SKINS,x);
export function cityAppearance(s:State):CityAppearance{
 const a={level:s.buildings.CASTLE,skin:s.activeSkin,hazm:s.hazm?.CASTLE??0};
 if(!int(a.level,1,30)||!validSkin(a.skin)||!int(a.hazm,0,10)||a.hazm>0&&a.level!==30)throw Error('WORLD_CITY_APPEARANCE_INTEGRITY');
 return a;
}
export function appearanceRecord(s:State):CityAppearanceRecord{
 const h=s.home;if(!h||!validKingdom(h.realm)||!validCoord(h.x)||!validCoord(h.y))throw Error('WORLD_CITY_APPEARANCE_INTEGRITY');
 return {version:1,realm:h.realm,x:h.x,y:h.y,...cityAppearance(s)};
}
// Unknown/corrupt records never become fabricated level-one castles. A single bad visual
// projection must not deny access to the rest of the sector or to gameplay.
export function readCityAppearance(raw:unknown,realm:KingdomId,p:Point):CityAppearance|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const r=raw as CityAppearanceRecord;
 if(Object.keys(r).length!==7||!['version','realm','x','y','level','skin','hazm'].every(k=>Object.hasOwn(r,k))||r.version!==1||r.realm!==realm||r.x!==p.x||r.y!==p.y||!int(r.level,1,30)||!validSkin(r.skin)||!int(r.hazm,0,10)||r.hazm>0&&r.level!==30)return null;
 return {level:r.level,skin:r.skin,hazm:r.hazm};
}
export function equalCityAppearance(a:CityAppearance|null,b:CityAppearance):boolean{return !!a&&a.level===b.level&&a.skin===b.skin&&a.hazm===b.hazm;}
export function sameCityAppearance(before:State|undefined,after:State):boolean{
 return !!before?.home&&!!after.home&&before.home.realm===after.home.realm&&before.home.x===after.home.x&&before.home.y===after.home.y&&equalCityAppearance(cityAppearance(before),cityAppearance(after));
}
