// Conservative 1 mm columns: enclose every visible pixel, including holes within a column.
// Keep the original material intact. All offsets refer only to the print copy.
function profile(item,angle){
 const {width:w,height:h,alpha}=item
 const W=angle%180?h:w,H=angle%180?w:h
 const top=new Int32Array(W).fill(H),bottom=new Int32Array(W)
 let x0=W,y0=H,x1=0,y1=0,area=0
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(alpha[y*w+x]){
  const u=angle===90?h-1-y:angle===180?w-1-x:angle===270?y:x
  const v=angle===90?x:angle===180?h-1-y:angle===270?w-1-x:y
  top[u]=Math.min(top[u],v);bottom[u]=Math.max(bottom[u],v+1)
  x0=Math.min(x0,u);x1=Math.max(x1,u+1);y0=Math.min(y0,v);y1=Math.max(y1,v+1);area++
 }
 if(!area)throw Error('检测到全透明素材，请检查图片')
 return {angle,x0,y0,w:x1-x0,h:y1-y0,area,top:top.slice(x0,x1).map(n=>n-y0),bottom:bottom.slice(x0,x1).map(n=>n-y0)}
}
function stamp(bin,p,x,y,gap){
 for(let j=0;j<p.w;j++)if(p.bottom[j]>p.top[j]){
  const h=y+p.bottom[j]+gap
  for(let k=Math.max(0,x+j-gap);k<=Math.min(bin.length-1,x+j+gap);k++)if(bin[k]<h)bin[k]=h
 }
}
export function nest(items,W,H,gap=6,rotate=true){
 const data=items.map(item=>{
  const variants=(rotate&&!item.fixed?[0,180,90,270]:[0]).map(a=>profile(item,a)).filter(v=>v.w<=W&&v.h<=H)
  if(!variants.length)throw Error('存在需要分纸的素材，请先按纸张尺寸分片')
  const p=variants[0]
  return {item,variants,size:p.w*p.h,area:p.area,long:Math.max(p.w,p.h),curve:p.area<p.w*p.h*.22&&p.w>.8*W}
 })
 function pack(order,tall){
  const bins=[]
  for(const d of order){
   let best
   for(let i=0;i<=bins.length;i++){
    const bin=bins[i]??{sky:new Int32Array(W),placed:[],height:0}
    for(const p of d.variants)for(let x=0;x<=W-p.w;x++){
     let y=0
     for(let j=0;j<p.w;j++)if(p.bottom[j]>p.top[j]){
      y=Math.max(y,bin.sky[x+j]-p.top[j])
      if(y+p.h>H)break
     }
     if(y+p.h>H)continue
     const score=(tall&&!bin.height?p.w*6:0)+Math.max(0,y+p.h-bin.height)*4+y+p.h+Math.min(x,W-p.w-x)*.15+(p.angle?1:0)
     if(!best||score<best.score)best={i,bin,p,x,y,score}
    }
    if(best)break
   }
   const {i,bin,p,x,y}=best
   stamp(bin.sky,p,x,y,gap)
   bin.height=Math.max(bin.height,y+p.h)
   bin.placed.push({id:d.item.id,x:x-p.x0,y:y-p.y0,angle:p.angle,left:x,top:y,w:p.w,h:p.h})
   bins[i]=bin
  }
  return bins.map(b=>b.placed)
 }
 let best
 for(const tall of [false,true])for(const reverse of [true,false])for(const key of [d=>d.size,d=>d.area,d=>d.long*1000000+d.area,d=>d.size+d.area,d=>d.size-d.area*.6,d=>d.size+d.long*500]){
  const pages=pack([...data].sort((a,b)=>Number(b.curve)-Number(a.curve)||(a.curve&&reverse?key(a)-key(b):key(b)-key(a))),tall)
  if(!best||pages.length<best.length)best=pages
 }
 return best??[]
}
