import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {build} from 'esbuild'
const require=createRequire(import.meta.url)
const {outputFiles}=await build({stdin:{contents:"export * from './src/render/renderer.ts';export * from './src/print/exportPDF.ts'",resolveDir:process.cwd()},bundle:true,packages:'external',write:false,platform:'node',format:'cjs'})
const mod={exports:{}}
new Function('module','require',outputFiles[0].text)(mod,require)
const {Renderer,exportPrintPDF}=mod.exports
const ck=await require('canvaskit-wasm')({wasmBinary:readFileSync('node_modules/canvaskit-wasm/bin/canvaskit.wasm')})
test('repeated print rendering reuses the WASM raster buffer',()=>{
 const renderer=new Renderer(ck,{})
 const board={canvas:{width:1600,height:1600,background:'#ffffff'},layers:[]}
 const render=()=>renderer.encode(board)
 render()
 const start=ck.HEAPU8.buffer.byteLength
 for(let i=0;i<18;i++)render()
 assert.equal(ck.HEAPU8.buffer.byteLength,start)
 renderer.dispose()
})
test('failed encoding releases the snapshot and the surface',()=>{
 const released=[]
 const renderer=new Renderer({MakeSurface:()=>({getCanvas:()=>({clear(){},scale(){},translate(){}}),makeImageSnapshot:()=>({encodeToBytes(){throw Error('encoding failure')},delete(){released.push('image')}}),dispose(){released.push('surface')}}),ImageFormat:{}},{})
 assert.throws(()=>renderer.encode({canvas:{width:12,height:14},layers:[]},{transparent:true}),/encoding failure/)
 assert.deepEqual(released,['image','surface'])
})
test('large group PDF tiles have bounded pixel dimensions and preserve the print scale',async()=>{
 const renderer=new Renderer(ck,{})
 const layer={id:'g',name:'g',type:'group',visible:true,x:0,y:0,width:780,height:480,rotation:0,opacity:1,children:[{id:'rect',type:'shape',shape:{kind:'rect'},x:0,y:0,width:780,height:480,rotation:0,opacity:1,visible:true,style:{fill:'#123456'}}]}
 const doc={canvas:{width:8000,height:2080,physical:{unitsPerCm:20}},layers:[layer]}
 const item={id:'a',ids:['g'],left:0,top:0,widthCm:39,heightCm:24}
 const plan={widthCm:42,heightCm:29.7,placements:[{id:'a',widthCm:39,heightCm:24,row:0,column:0,scale:1,sourceXcm:0,sourceYcm:0,targetXcm:1,targetYcm:1}]}
 const read=renderer.printPixels.bind(renderer),areas=[]
 renderer.printPixels=(b,a,k)=>{assert(k>=300/2.54/20);assert(Math.max(a.width,a.height)*k<=1536.001);areas.push(a);return read(b,a,k)}
 const data=await exportPrintPDF(doc,[item],[plan],renderer,()=>{})
 const pdf=await require('pdf-lib').PDFDocument.load(data)
 assert.equal(pdf.getPageCount(),2)
 const {PDFName}=require("pdf-lib")
 const objects=pdf.getPages()[1].node.Resources().lookup(PDFName.of("XObject"))
 assert.equal(objects.keys().length,1,"tile boundaries must not be independent PDF images")
 const img=objects.lookup(objects.keys()[0])
 assert.equal(img.dict.lookup(PDFName.of("Width")).asNumber(),Math.ceil(39*300/2.54))
 assert(img.dict.has(PDFName.of("SMask")))
 assert(areas.length>1)
 assert(Math.max(...areas.map(a=>a.left+a.width))>=780)
 assert(Math.max(...areas.map(a=>a.top+a.height))>=480)
 renderer.dispose()
})
