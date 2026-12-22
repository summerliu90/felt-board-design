import type {PrintPage} from './physical.mjs'

// Reading order is independent of stacking order. Never sort the saved placements in place.
export function pageLegend(page:PrintPage, materials:readonly {id:string;name:string}[]) {
 return [...page.placements].sort((a,b)=>a.targetYcm-b.targetYcm||a.targetXcm-b.targetXcm).map(p=>{
  const index=materials.findIndex(m=>m.id===p.id)
  if(index<0) throw new Error('素材清单不完整')
  const code='CUT'+String(index+1).padStart(3,'0')
  return {code,name:materials[index].name,tile:'R'+(p.row+1)+' C'+(p.column+1),p}
 })
}

// Coordinates relative to the bottom edge, in points. Include clearance for glyphs and cut lines.
export function footerY(page:PrintPage) {
 const pt=72/2.54
 const free=Math.min(page.heightCm,...page.placements.map(p=>page.heightCm-p.targetYcm-p.heightCm))*pt
 return free<14 ? null : Math.min(17,free-9)
}
