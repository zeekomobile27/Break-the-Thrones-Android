// Catalog only: no payment or entitlement action is exposed. Prices are draft USD cents.
import { ITEMS, Item, SKINS } from './catalog';
export type StoreCategory='resources'|'speedups'|'royal'|'heroes'|'materials'|'skins'|'packs';
type Product={id:string;category:StoreCategory;ar:string;en:string;priceCents:number;items?:Partial<Record<Item,number>>;resources?:{wheat:number;iron:number;gold:number};skin?:keyof typeof SKINS};
const itemCategory=(k:Item):StoreCategory=>k.startsWith('SPEED_')?'speedups':k.startsWith('VIP_')||k.startsWith('SHIELD_')?'royal':k.endsWith('XP_BOOK')?'heroes':'materials';
const draftPrice=(k:Item)=>k==='VIP_30D'?999:k.endsWith('_7D')?499:k.endsWith('_3D')||k==='SPEED_8H'?299:k.endsWith('_24H')||k==='SPEED_2H'?199:99;
const individual:Product[]=Object.keys(ITEMS).map(raw=>{const k=raw as Item;return {id:'btt_item_'+k.toLowerCase(),category:itemCategory(k),ar:'',en:'',priceCents:draftPrice(k),items:{[k]:1}};});
const products:Product[]=[...individual,
{id:'btt_supply_wheat',category:'resources',ar:'حمولة القمح',en:'Wheat shipment',priceCents:99,resources:{wheat:10000,iron:0,gold:0}},
{id:'btt_supply_iron',category:'resources',ar:'حمولة الحديد',en:'Iron shipment',priceCents:99,resources:{wheat:0,iron:10000,gold:0}},
{id:'btt_supply_gold',category:'resources',ar:'حمولة الذهب',en:'Gold shipment',priceCents:99,resources:{wheat:0,iron:0,gold:5000}},
{id:'btt_pack_foundation',category:'packs',ar:'حزمة المعمار',en:'Builder pack',priceCents:499,items:{SPEED_BUILD_15M:4,DEVELOPMENT_MEDAL:2},resources:{wheat:5000,iron:5000,gold:1000}},
{id:'btt_pack_academy',category:'packs',ar:'حزمة دار الحكمة',en:'Academy pack',priceCents:499,items:{SPEED_RESEARCH_15M:4,XP_BOOK:4,HERO_XP_BOOK:4}},
{id:'btt_pack_artisan',category:'packs',ar:'حزمة الحرفيين',en:'Artisan pack',priceCents:499,items:{FORGE_MATERIAL:5,REFINE_MATERIAL:5}},
{id:'btt_pack_royal',category:'packs',ar:'حزمة الضيافة الملكية',en:'Royal hospitality',priceCents:499,items:{VIP_24H:1,SHIELD_24H:1,SPEED_15M:4}},
...Object.keys(SKINS).filter(k=>k!=='DEFAULT').map(k=>({id:'btt_skin_'+k.toLowerCase(),category:'skins' as const,ar:'',en:'',priceCents:499,skin:k as keyof typeof SKINS}))];
export const COMMERCE={version:1,currency:'USD',mode:'CATALOG_PREVIEW_ONLY',products,resourceAdOffers:[{id:'ad_wheat',resource:'wheat',amount:500},{id:'ad_iron',resource:'iron',amount:500},{id:'ad_gold',resource:'gold',amount:200}],adsEnabled:false,purchasesEnabled:false} as const;
