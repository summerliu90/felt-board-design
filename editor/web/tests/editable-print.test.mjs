import test from 'node:test'
import assert from 'node:assert/strict'
import {editablePrintCommands,imageEditability} from '../src/print/editable.mjs'
import {packMaterials} from '../src/print/physical.mjs'
const doc={canvas:{physical:{unitsPerCm:20}},layers:[{id:'t',name:'文字',type:'text',text:'可以修改',x:100,y:200,width:200,height:100,rotation:0,visible:true,style:{fill:'#123456',fontSize:30}},{id:'i',name:'图片',type:'image',x:100,y:300,width:200,height:100,rotation:0,visible:true,image:{url:'/assets/a.png',originalWidth:800,originalHeight:400}}]}
const material={id:'m',ids:['t','i'],left:100,top:200,widthCm:10,heightCm:10}
test('editable boards retain native text, styles, image bytes reference and physical size',()=>{
 const before=structuredClone(doc),plan=editablePrintCommands(doc,[material],packMaterials([material]))
 assert.deepEqual(doc,before)
 assert.equal(plan.commands[0].type,'addBoard')
 assert.equal(plan.commands[1].widthCm,29.7)
 const layers=plan.commands[2].layers
 assert.equal(layers[0].text,'可以修改');assert.deepEqual(layers[0].style,doc.layers[0].style)
 assert.deepEqual(layers[1].image,doc.layers[1].image)
 assert.equal(layers[0].width,200);assert.equal(layers[0].x,10);assert.equal(layers[0].y,10)
 assert.equal(layers[1].y,110);assert.equal(plan.mapping.length,2)
})
test('rotation retains layer dimensions and rotates native objects together',()=>{
 const m={...material,widthCm:35,heightCm:20}
 const plan=editablePrintCommands(doc,[m],packMaterials([m]))
 const layers=plan.commands[2].layers
 assert.equal(layers[0].rotation,90);assert.equal(layers[0].width,200)
 assert.equal(layers[0].x,410);assert.equal(layers[0].y,10)
 assert.equal(layers[1].x,310)
})
test('tiling keeps full native text and source layers, never turns them into screenshots',()=>{
 const m={...material,widthCm:60,heightCm:70}
 const plan=editablePrintCommands(doc,[m],packMaterials([m]))
 const inserts=plan.commands.filter(c=>c.type==='insertLayers')
 assert.ok(inserts.length>1)
 for(const cmd of inserts)assert.equal(cmd.layers[0].text,'可以修改')
 assert.throws(()=>editablePrintCommands(doc,[{...m,ids:['missing']}],packMaterials([m])),/源图层/)
})
test('quality and editing boundaries distinguish native text from cropped low resolution bitmap',()=>{
 assert.equal(imageEditability(doc.layers[0]).low,false)
 const cropped={...doc.layers[1],image:{...doc.layers[1].image,crop:{width:100,height:50}}}
 const info=imageEditability(cropped)
 assert.equal(info.low,true);assert.match(info.label,/裁切位图/);assert.match(info.label,/内部不可拆层/)
})
import {printItems} from '../src/print/editable.mjs'
test('print on white, preserve sticker text without flattening or dropping unrelated artwork',()=>{
 const board={canvas:{width:8000,height:2080},layers:[
 {id:'bg',type:'shape',shape:{kind:'rect'},name:'底板示意',width:8000,height:2080,visible:true},
 {...doc.layers[1],name:'D01 · 底图 扣'}, {...doc.layers[0],name:'D01 · 扣'},
 {...doc.layers[0],id:'hidden',visible:false}, {...doc.layers[0],id:'title',name:'D02 · 小标题'}]}
 assert.deepEqual(printItems(board).map(i=>i.ids),[['i','t'],['title']])
})

test('preflight follows nested group scale, crops and visibility without changing the source',async()=>{
 const {build}=await import('esbuild')
 const {outputFiles}=await build({entryPoints:['src/print/sourceWarnings.ts'],bundle:true,write:false,format:'esm'})
 const {sourceWarnings}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'))
 const img={...doc.layers[1],x:0,y:0}
 const group={type:'group',name:'outer',visible:true,x:0,y:0,width:400,height:200,children:[
  {type:'group',name:'inner',visible:true,x:0,y:0,width:200,height:100,children:[img,{...img,name:'hidden',visible:false}]}]}
 const before=structuredClone(group)
 assert.equal(sourceWarnings([img]).length,0)
 assert.deepEqual(sourceWarnings([group]).map(w=>w.name),[img.name])
 assert.equal(sourceWarnings([{...img,image:{...img.image,crop:{width:100,height:100}}}]).length,1)
 assert.deepEqual(group,before)
})
