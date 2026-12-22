import CanvasKitInit from 'canvaskit-wasm/bin/canvaskit.js'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {Renderer} from './src/render/renderer'
import {packMaterials,validatePrintPages} from './src/print/physical.mjs'
import {editablePrintCommands,printItems} from './src/print/editable.mjs'
import {exportPrintPDF,type PrintMaterial} from './src/print/exportPDF'
import {packEditableProject} from './src/print/projectPackage'
import type {Document} from './src/types'
const root=process.argv[2],raw=JSON.parse(readFileSync(root+'/full-result-final.json','utf8')),project=raw.document??raw
const ref=process.argv[4]??project.active
const doc=project.boards.find((b:any)=>b.id===ref||b.name===ref) as Document
if(!doc?.canvas.physical)throw Error('请选择已设置厘米尺寸的画板')
const {physical}=doc.canvas, u=physical.unitsPerCm
const originalFetch=globalThis.fetch
globalThis.fetch=((s:any,i?:any)=>originalFetch(typeof s==='string'&&s.startsWith('/')?'http://127.0.0.1:7789'+s:s,i)) as typeof fetch
const ck=await CanvasKitInit({wasmBinary:readFileSync(process.argv[3])})
const renderer=new Renderer(ck,{
 async font(family,weight,italic){const q=new URLSearchParams({family,weight:String(weight),italic:italic?'1':'0'});const r=await fetch('/api/fonts/face?'+q);return r.ok?{bytes:await r.arrayBuffer(),weight:Number(r.headers.get('x-font-weight'))||weight,italic:r.headers.get('x-font-italic')==='true'}:null},
 async image(url){const r=await fetch(url);return r.ok?await r.arrayBuffer():null}
})
await renderer.prepare(doc)
const manifest=existsSync(root+'/design-manifest.json')
 ? JSON.parse(readFileSync(root+'/design-manifest.json','utf8'))
 : {printUnits:Object.fromEntries(printItems(doc).map((item,i)=>[String(i+1),item.ids]))}
const materials:PrintMaterial[]=Object.entries(manifest.printUnits).map(([id,names]:[string,any],index)=>{
 const layers=doc.layers.filter(l=>names.includes(l.id)||names.includes(l.name));if(layers.length!==names.length)throw new Error('Missing unit '+id)
 const boxes=layers.map(l=>renderer.bounds(l)),left=Math.min(...boxes.map(b=>b.left)),top=Math.min(...boxes.map(b=>b.top)),width=Math.max(...boxes.map(b=>b.left+b.width))-left,height=Math.max(...boxes.map(b=>b.top+b.height))-top
 return {id:`CUT${String(index+1).padStart(3,'0')}`,name:id,ids:layers.map(l=>l.id),left,top,width,height,widthCm:width/u,heightCm:height/u}
})
const options={paper:'A3',marginCm:1,gapCm:.3,overlapCm:.5,allowRotation:true}
const portrait=packMaterials(materials,options),landscape=packMaterials(materials,{...options,landscape:true}),pages=landscape.length<portrait.length?landscape:portrait
validatePrintPages(pages)
const plan=editablePrintCommands(doc,materials,pages,'A3-全量可编辑排版')
writeFileSync(root+'/print-plan.json',JSON.stringify({options,portraitPages:portrait.length,landscapePages:landscape.length,materials,pages,mapping:plan.mapping},null,2))
writeFileSync(root+'/print-import.json',JSON.stringify({type:'batch',commands:plan.commands},null,2))
console.log('Cut units',materials.length,'A3 pages',pages.length,'orientation',pages[0].widthCm,pages[0].heightCm)
const full=[{type:'addBoard',name:'全板分层源稿',width:doc.canvas.width,height:doc.canvas.height,background:doc.canvas.background},{type:'setPhysicalCanvas',...physical},{type:'insertLayers',layers:structuredClone(doc.layers),offset:0}]
writeFileSync(root+'/全板-可编辑工程包.zip',await packEditableProject(full,[]))
writeFileSync(root+'/A3-全部可编辑工程包.zip',await packEditableProject(plan.commands,plan.mapping))
console.log('Editable packages written')
const boards:any[]=[]
for(const c of plan.commands){if(c.type==='addBoard')boards.push({id:`board_print_v008_${boards.length+1}`,name:c.name,canvas:{width:c.width,height:c.height,background:'#ffffff'},layers:[]});else if(c.type==='setPhysicalCanvas')boards.at(-1).canvas.physical={widthCm:c.widthCm,heightCm:c.heightCm,unitsPerCm:c.unitsPerCm};else if(c.type==='insertLayers')boards.at(-1).layers=(c.layers as any[]).map((l,i)=>({...l,id:`v008_page${boards.length}_layer${i+1}`}))}
writeFileSync(root+'/A3-native-project.json',JSON.stringify({version:2,active:boards[0].id,boards},null,2))
let last=0
const pdf=await exportPrintPDF(doc,materials,pages,renderer,status=>{if(Date.now()-last>10000){console.log(status);last=Date.now()}})
writeFileSync(root+'/A3-全部素材-实际尺寸打印.pdf',pdf)
console.log('PDF completed',pdf.length)
