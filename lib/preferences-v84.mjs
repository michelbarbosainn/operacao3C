export const shortcutKeys=['routes','sac','protocols','operational-summary','control-tower','management','billing','people'];
export const landingKeys=['home','routes','sac','operational-summary'];
export const periodKeys=['today','past7','next7','all'];
export function sanitizePreferences(value){
 const raw=value&&typeof value==='object'?value:{};
 const shortcuts=Array.isArray(raw.shortcuts)?[...new Set(raw.shortcuts.filter(k=>shortcutKeys.includes(k)))]:[...shortcutKeys];
 return {shortcuts,start:landingKeys.includes(raw.start)?raw.start:'home',period:periodKeys.includes(raw.period)?raw.period:'today'};
}
export function moveShortcut(keys,key,direction){
 const out=[...keys],index=out.indexOf(key),next=index+direction;
 if(index<0||![-1,1].includes(direction)||next<0||next>=out.length)return out;
 [out[index],out[next]]=[out[next],out[index]];return out;
}
export function visibleShortcuts(preferences,permitted){
 return sanitizePreferences(preferences).shortcuts.filter(key=>permitted.includes(key));
}
