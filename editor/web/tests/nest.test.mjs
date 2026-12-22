import {test} from 'node:test'
import assert from 'node:assert/strict'
import {nest} from '../src/print/nest.mjs'
const shape=(id,width,height,f=()=>true)=>({id,width,height,alpha:Uint8Array.from({length:width*height},(_,i)=>Number(f(i%width,Math.floor(i/width))))})
test('transparent curve margins can interlock without moving source objects',()=>{
 const items=[shape('a',100,60,(x,y)=>Math.abs(51-x/2-y)<4),shape('b',100,60,(x,y)=>Math.abs(51-x/2-y)<4),shape('c',15,12)]
 const before=structuredClone(items)
 const pages=nest(items,100,86,6)
 assert.equal(pages.length,1)
 assert.deepEqual(before,items)
 const occupied=new Set()
 for(const t of pages[0]){
  const {width:w,height:h,alpha}=items.find(x=>x.id===t.id)
  const points=[]
  for(let i=0;i<alpha.length;i++)if(alpha[i]){
   const a=i%w,b=Math.floor(i/w)
   const [u,v]=({0:[a,b],90:[h-1-b,a],180:[w-1-a,h-1-b],270:[b,w-1-a]})[t.angle]
   const x=t.x+u,y=t.y+v
   assert(x>=0&&x<100&&y>=0&&y<86&&!occupied.has(x+','+y))
   points.push([x,y])
  }
  for(const [x,y] of points)for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++)occupied.add((x+i)+','+(y+j))
 }
})
test('sheet rotation is physical, split orientation is fixed, transparent input is rejected',()=>{
 const piece=shape('a',12,48)
 assert.equal(nest([piece],60,20)[0][0].angle,90)
 assert.throws(()=>nest([piece],60,20,6,false))
 assert.throws(()=>nest([{...piece,fixed:true}],60,20))
 assert.throws(()=>nest([shape('blank',20,20,()=>false)],25,25))
})
