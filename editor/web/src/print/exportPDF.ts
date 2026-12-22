import {isContour} from './contour'
import {pageLegend,footerY} from './legend'
import { drawObject, PDFDocument, StandardFonts, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath, concatTransformationMatrix } from 'pdf-lib'
import { drawNativeLayer, type NativePrintCache } from './vectorPDF'
import type { Document, Layer } from '../types'
import type { Renderer } from '../render/renderer'
import { validatePrintPages } from './physical.mjs'
import type { PrintPage } from './physical.mjs'
export interface PrintMaterial {id:string;name:string;ids:string[];left:number;top:number;width:number;height:number;widthCm:number;heightCm:number}
const PT=72/2.54
/** Embed ordinary image originals byte-for-byte. Render complex native layers page-by-page. */
export async function exportPrintPDF(doc:Document,materials:PrintMaterial[],pages:PrintPage[],renderer:Renderer,onProgress:(text:string)=>void):Promise<Uint8Array>{
 const nested=isContour(pages)
 if(!nested)validatePrintPages(pages)
 const physical=doc.canvas.physical;if(!physical)throw new Error('请先设置厘米画布')
 const snapshot=structuredClone(doc),pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica)
 pdf.setTitle('Actual-size print');pdf.setSubject('Print at actual size / 100%. Do not fit to page.')
 const first=pages[0];if(!first)throw new Error('请先添加素材')
 const calibration=pdf.addPage([first.widthCm*PT,first.heightCm*PT])
 calibration.drawText('ACTUAL SIZE / 100% - disable fit to page',{x:PT,y:calibration.getHeight()-2*PT,size:12,font})
 calibration.drawLine({start:{x:2*PT,y:calibration.getHeight()-4*PT},end:{x:12*PT,y:calibration.getHeight()-4*PT},thickness:1})
 calibration.drawText('Measure this line: 10 cm',{x:2*PT,y:calibration.getHeight()-5*PT,size:12,font})
 // The index remains printable even when a full sheet has no safe footer.
 const legends=pages.map(page=>pageLegend(page,materials))
 let keyPage=calibration,keyY=keyPage.getHeight()-6*PT
 const heading=()=>keyPage.drawText('CUT INDEX   |   top to bottom, then left to right   |   X / Y from top left (cm)',{x:PT,y:keyY,size:9,font})
 heading()
 const cols=Math.max(1,Math.floor((keyPage.getWidth()-2*PT)/220))
 let col=0
 for(const [i,items] of legends.entries())for(const {code,tile,p} of items){
  if(!col)keyY-=14
  if(keyY<PT){
   keyPage=pdf.addPage([first.widthCm*PT,first.heightCm*PT])
   keyY=keyPage.getHeight()-PT
   heading()
   keyY-=14
  }
  keyPage.drawText(`P${i+1}   ${code}   ${tile}   X ${p.targetXcm.toFixed(1)}   Y ${p.targetYcm.toFixed(1)}`,{x:PT+col*220,y:keyY,size:8,font})
  col=(col+1)%cols
 }
 const cache:NativePrintCache={images:new Map(),fonts:new Map()}
 await renderer.prepare(snapshot)
 for(const [index,plan]of pages.entries()){
  onProgress(`导出打印页 ${index+1}/${pages.length}`)
  const page=pdf.addPage([plan.widthCm*PT,plan.heightCm*PT])
  for(const placement of plan.placements){
   const material=materials.find(m=>m.id===placement.id);if(!material)throw new Error('素材清单不完整')
   const rotated=placement.rotation===90||placement.rotation===270
   const sourceWidth=rotated?placement.heightCm:placement.widthCm,sourceHeight=rotated?placement.widthCm:placement.heightCm
   const x=placement.targetXcm*PT,topY=(plan.heightCm-placement.targetYcm)*PT,y=topY-sourceHeight*PT
   page.pushOperators(pushGraphicsState())
   if(placement.rotation===90)page.pushOperators(concatTransformationMatrix(0,-1,1,0,x+sourceHeight*PT-topY,topY+x))
   if(placement.rotation===180)page.pushOperators(concatTransformationMatrix(-1,0,0,-1,2*x+sourceWidth*PT,2*topY-sourceHeight*PT))
   if(placement.rotation===270)page.pushOperators(concatTransformationMatrix(0,1,-1,0,x+topY,topY-x-sourceWidth*PT))
   const sourceLeft=material.left+placement.sourceXcm*physical.unitsPerCm,sourceTop=material.top+placement.sourceYcm*physical.unitsPerCm
   const scale=PT/physical.unitsPerCm
   for(const layer of snapshot.layers.filter(l=>material.ids.includes(l.id))){
    page.pushOperators(pushGraphicsState(),rectangle(x,y,sourceWidth*PT,sourceHeight*PT),clip(),endPath(),concatTransformationMatrix(scale,0,0,-scale,x-sourceLeft*scale,plan.heightCm*PT-placement.targetYcm*PT+sourceTop*scale))
    const native=await drawNativeLayer(pdf,page,layer,renderer,cache)
    page.pushOperators(popGraphicsState())
    if(native)continue
    const bounds=renderer.bounds(layer)
    const left=Math.max(sourceLeft,bounds.left),top=Math.max(sourceTop,bounds.top)
    const right=Math.min(sourceLeft+sourceWidth*physical.unitsPerCm,bounds.left+bounds.width),bottom=Math.min(sourceTop+sourceHeight*physical.unitsPerCm,bounds.top+bounds.height)
    if(right<=left||bottom<=top)continue
    const area={left,top,width:right-left,height:bottom-top}
    // Effects are rendered at least at original image density, never at a lower 300-DPI cap.
    const rasterScale=Math.max(300/2.54/physical.unitsPerCm,originalImageScale(layer))
    // Partition on an integer pixel grid. The last tile is clipped to the
    // original physical extent, without fitting or resampling the artwork.
    const pixelsX=Math.ceil(area.width*rasterScale),pixelsY=Math.ceil(area.height*rasterScale)
    if(!Number.isSafeInteger(pixelsX*pixelsY)||pixelsX*pixelsY>64_000_000)throw new Error(`素材 ${layer.name} 超过单件像素上限，请检查打印尺寸`)
    // One image per clipped layer. Separate PDF tile objects would produce
    // dark seams at translucent boundaries in readers that round image edges.
    const step=1536
    const rgbBytes=new Uint8Array(pixelsX*pixelsY*3),alpha=new Uint8Array(pixelsX*pixelsY)
    for(let py=0;py<pixelsY;py+=step)for(let px=0;px<pixelsX;px+=step){
     const w=Math.min(step,pixelsX-px),h=Math.min(step,pixelsY-py)
     const tile={left:left+px/rasterScale,top:top+py/rasterScale,width:w/rasterScale,height:h/rasterScale}
     const bytes=renderer.printPixels(layer,tile,rasterScale)
     for(let row=0;row<h;row++){
      let k=row*w*4,d=(py+row)*pixelsX+px
      for(let col=0;col<w;col++,d++){
       rgbBytes[3*d]=bytes[k++];rgbBytes[3*d+1]=bytes[k++];rgbBytes[3*d+2]=bytes[k++];alpha[d]=bytes[k++]
      }
     }
    }
    const info={Type:'XObject',Subtype:'Image',Width:pixelsX,Height:pixelsY,BitsPerComponent:8}
    const mask=pdf.context.register(pdf.context.flateStream(alpha,{...info,ColorSpace:'DeviceGray'}))
    const ref=pdf.context.register(pdf.context.flateStream(rgbBytes,{...info,ColorSpace:'DeviceRGB',SMask:mask}))
    const name=page.node.newXObject('Art',ref)
    const pw=pixelsX*scale/rasterScale,ph=pixelsY*scale/rasterScale
    page.pushOperators(pushGraphicsState(),rectangle(x,y,sourceWidth*PT,sourceHeight*PT),clip(),endPath(),
     concatTransformationMatrix(pw,0,0,ph,x+(left-sourceLeft)*scale,topY-(top-sourceTop)*scale-ph),drawObject(name))
    page.pushOperators(popGraphicsState())
   }
   page.pushOperators(popGraphicsState())
   if(!nested)page.drawRectangle({x,y:topY-placement.heightCm*PT,width:placement.widthCm*PT,height:placement.heightCm*PT,borderColor:rgb(.75,.75,.75),borderWidth:.25})
  }
  const yFooter=footerY(plan)
  if(yFooter!==null){
   const prefix=`Page ${index+1}/${pages.length} | 100%`
   const row=prefix+'    '+legends[index].map(l=>l.code+' '+l.tile).join('    ')
   const caption=font.widthOfTextAtSize(row,6)<=page.getWidth()-2*PT?row:prefix+' | See index'
   page.drawText(caption,{x:PT,y:yFooter,size:6,font})
  }
  await new Promise(resolve=>setTimeout(resolve,0))
 }
 return pdf.save()
}

function originalImageScale(layer:Layer,ancestorScale=1):number {
 if(layer.type==='image'&&layer.image){const crop=layer.image.crop;return Math.max((crop?.width??layer.image.originalWidth??layer.width)/Math.max(layer.width,1e-9),(crop?.height??layer.image.originalHeight??layer.height)/Math.max(layer.height,1e-9))/ancestorScale}
 if(layer.type==='group'&&layer.children?.length){const maxX=Math.max(...layer.children.map(l=>l.x+l.width)),minX=Math.min(...layer.children.map(l=>l.x)),maxY=Math.max(...layer.children.map(l=>l.y+l.height)),minY=Math.min(...layer.children.map(l=>l.y));const groupScale=Math.min(layer.width/Math.max(maxX-minX,1e-9),layer.height/Math.max(maxY-minY,1e-9));return Math.max(0,...layer.children.map(child=>originalImageScale(child,ancestorScale*groupScale)))}
 return 0
}
