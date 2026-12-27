importScripts('shell.js')
self.onmessage = ({data:{size, params, view, mesh}}) => {
  const canvas = new OffscreenCanvas(size, size)
  Shell.render(canvas,params,view,'detail',mesh)
  const result=canvas.transferToImageBitmap()
  self.postMessage(result,[result])
}
