importScripts('shell.js','growth.js')
self.onmessage = ({data:{size, family, params, view, mesh}}) => {
  const canvas = new OffscreenCanvas(size, size)
  if(family==='shell')Shell.render(canvas,params,view,'detail',mesh)
  else Growth.render(canvas,family,params,view,'detail',mesh)
  const result=canvas.transferToImageBitmap()
  self.postMessage(result,[result])
}
