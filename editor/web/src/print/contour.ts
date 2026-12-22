import type {Document} from '../types'
import type {Renderer} from '../render/renderer'
import type {PrintMaterial} from './exportPDF'
import {nest,type Shape} from './nest.mjs'
import {type PrintPage, type Tile,validatePrintPages} from './physical.mjs'

// Only preflighted, frozen placements may overlap in their transparent margins.
// Never trust a serialized layout or allow a dragged rectangle to bypass validation.
const checked=new WeakSet<PrintPage[]>()
export const isContour=(pages:PrintPage[])=>checked.has(pages)
export async function contourLayout(doc:Document,materials:PrintMaterial[],pages:PrintPage[],renderer:Renderer,rotate:boolean,progress:(s:string)=>void){
 validatePrintPages(pages)
 const first=pages[0],u=doc.canvas.physical?.unitsPerCm
 if(!first||!u)throw Error('请先加入打印素材')
 const W=Math.round(first.widthCm*10)-10,H=Math.round(first.heightCm*10)-10
 const shapes:Shape[]=[],tiles:(Tile & {id:string})[]=[]
 await renderer.prepare(doc)
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true})!
 for(const page of pages)for(const t of page.placements){
  const m=materials.find(m=>m.id===t.id)!
  const w=t.rotation===90?t.heightCm:t.widthCm,h=t.rotation===90?t.widthCm:t.heightCm
  const width=Math.ceil(w*10-1e-8),height=Math.ceil(h*10-1e-8)
  const area={left:m.left+t.sourceXcm*u,top:m.top+t.sourceYcm*u,width:w*u,height:h*u}
  progress('检查透明轮廓 '+(tiles.length+1))
  const bytes=renderer.encode(doc,{format:'png',transparent:true,ids:m.ids,area,scale:40/u})
  const bmp=await createImageBitmap(new Blob([bytes as BlobPart],{type:'image/png'}))
  canvas.width=width*4;canvas.height=height*4
  ctx.drawImage(bmp,0,0,canvas.width,canvas.height);bmp.close()
  const data=ctx.getImageData(0,0,canvas.width,canvas.height).data,alpha=new Uint8Array(width*height)
  for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++)if(data[4*(y*canvas.width+x)+3])alpha[(y>>2)*width+(x>>2)]=1
  if(!alpha.includes(1))throw Error('素材渲染为空，请检查 '+m.name)
  const split=w<m.widthCm-1e-6||h<m.heightCm-1e-6
  shapes.push({id:String(tiles.length),width,height,alpha,fixed:split})
  tiles.push({...t,widthCm:w,heightCm:h})
 }
 const plans=nest(shapes,W,H,7,rotate)
 const result:PrintPage[]=plans.map(items=>{
  const placements=items.map(({id,x,y,angle})=>{
   const t=tiles[Number(id)],swap=angle===90||angle===270
   return Object.freeze({...t,rotation:angle,widthCm:swap?t.heightCm:t.widthCm,heightCm:swap?t.widthCm:t.heightCm,targetXcm:(x+5)/10,targetYcm:(y+5)/10})
  })
  Object.freeze(placements)
  return Object.freeze({widthCm:first.widthCm,heightCm:first.heightCm,placements})
 })
 Object.freeze(result)
 checked.add(result)
 return result
}
