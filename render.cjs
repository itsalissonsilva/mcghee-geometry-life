// Render each preset and the map illustrations from the interactive models.
// Run with Node 22 or later from the project directory.
const fs = require('node:fs')
const zlib = require('node:zlib')
const vm = require('node:vm')
const source = ['shell','forms','growth','bio'].map(name => fs.readFileSync('dist/'+name+'.js','utf8')).join('\n')
const Bio = vm.runInThisContext(source+'\n;Bio')
const int = n => {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
const block = (tag,body) => {
  const bytes = Buffer.concat([Buffer.from(tag),body])
  return Buffer.concat([int(body.length), bytes, int(zlib.crc32(bytes))])
}
function cache(kind, form, size, path) {
  const canvas = {
    width:size, height:size,
    getContext:()=>({
      createImageData:()=>({data:new Uint8ClampedArray(size*size*4)}),
      putImageData:a=>canvas.data=a.data
    })
  }
  if (form.map) {
    const unit=size/6
    canvas.data=new Uint8ClampedArray(size*size*4)
    for(let j=0;j<4;j++)for(let i=0;i<6;i++){
      const target={width:unit,height:unit,getContext:()=>({
        createImageData:()=>({data:new Uint8ClampedArray(unit*unit*4)}),
        putImageData:({data})=>{
          for(let y=0;y<unit;y++)canvas.data.set(data.subarray(y*unit*4,(y+1)*unit*4),((j*unit+y)*size+i*unit)*4)
        }
      })}
      const p=Bio.at(kind,(i+.5)/6,1-(j+.5)/4)
      const view=kind==='shell'?{pitch:-.12,yaw:-.1,roll:0,zoom:1}:Bio.view(kind,p)
      Bio.render(target,kind,p,view,'detail')
    }
  } else Bio.render(canvas,kind,form,Bio.view(kind,form),'detail')
  const data = Buffer.from(canvas.data.buffer), stride = size*4
  const pix = Buffer.alloc((stride+1)*size)
  for(let y=0;y<size;y++)
    data.copy(pix,y*(stride+1)+1,y*stride,(y+1)*stride)
  fs.writeFileSync('dist/models/'+path+'.png',Buffer.concat([
    Buffer.from('89504e470d0a1a0a','hex'),
    block('IHDR',Buffer.concat([int(size),int(size),Buffer.from([8,6,0,0,0])])),
    block('IDAT',zlib.deflateSync(pix)), block('IEND',Buffer.alloc(0))
  ]))
}
fs.mkdirSync('dist/models',{recursive:true})
const wanted = process.argv.slice(2)
for(const [kind,group] of Object.entries(Bio.groups)){
  const selected=id=>!wanted.length||wanted.includes(kind)||wanted.includes(id)
  const name=kind==='shell'?'atlas':kind+'-atlas'
  if(selected(name))cache(kind,{map:true},900,name)
  for(const form of group.presets.filter(p=>selected(p.id))){
    cache(kind,form,156,form.id+'-small')
    cache(kind,form,form.id==='ammonite'?1160:960,form.id)
  }
}
