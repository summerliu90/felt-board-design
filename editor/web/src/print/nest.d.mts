export interface Shape {id:string;width:number;height:number;alpha:Uint8Array;fixed?:boolean}
export function nest(items:Shape[],W:number,H:number,gap?:number,rotate?:boolean):{id:string;x:number;y:number;angle:0|90|180|270;left:number;top:number;w:number;h:number}[][]
