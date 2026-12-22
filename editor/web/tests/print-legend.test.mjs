import {test} from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const {outputFiles}=await build({entryPoints:['src/print/legend.ts'],bundle:true,write:false,platform:'node',format:'esm'})
const {pageLegend,footerY}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'))
const materials=[{id:'a',name:'A'},{id:'b',name:'B'}]
const page={widthCm:42,heightCm:29.7,placements:[{id:'a',row:0,column:0,targetXcm:20,targetYcm:1,widthCm:10,heightCm:28.2},{id:'b',row:1,column:2,targetXcm:.5,targetYcm:1,widthCm:10,heightCm:27,rotation:90}]}
test('print legend uses reading order, keeps original numbering, tiles and stacking',()=>{
 const before=structuredClone(page)
 assert.deepEqual(pageLegend(page,materials).map(l=>[l.code,l.tile]),[['CUT002','R2 C3'],['CUT001','R1 C1']])
 assert.deepEqual(page,before)
})
test('footer clears artwork, including narrow margins and sheets filled to the edge',()=>{
 for(const gap of [0,.01,.35,.5,1,2]){
  const sheet=structuredClone(page)
  sheet.placements[0].heightCm=sheet.heightCm-1-gap
  const y=footerY(sheet)
  if(gap<.5)assert.equal(y,null)
  else assert(y>0&&y+8<gap*72/2.54)
 }
})
test('PDF creation leaves grouped project unchanged',async()=>{
 const {outputFiles}=await build({entryPoints:['src/print/exportPDF.ts'],bundle:true,write:false,platform:'node',format:'cjs',packages:'external'})
 const mod={exports:{}}
 new Function('module','require',outputFiles[0].text)(mod,require)
 const doc={canvas:{physical:{unitsPerCm:20}},layers:[{id:'g',type:'group',children:[{id:'child'}]}]}
 const before=structuredClone(doc)
 const pdf=await mod.exports.exportPrintPDF(doc,materials.map(m=>({...m,ids:[],left:0,top:0})),[{...page,placements:page.placements.map(p=>({...p,scale:1,sourceXcm:0,sourceYcm:0}))}],{prepare:async()=>{}},()=>{})
 assert.deepEqual(doc,before)
 assert.equal((await require('pdf-lib').PDFDocument.load(pdf)).getPageCount(),2)
})
