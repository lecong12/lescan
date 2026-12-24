import type { ScanFilter } from '../types'

export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = reject; r.readAsDataURL(file) })
}
export function processImage(source: string, filter: ScanFilter): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas'); const max = 2400; const scale = Math.min(1, max / Math.max(img.width, img.height))
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale)
      const ctx = canvas.getContext('2d'); if (!ctx) return reject(new Error('Không thể xử lý ảnh.'))
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      if (filter !== 'original') {
        const image = ctx.getImageData(0, 0, canvas.width, canvas.height); const d = image.data
        for (let i = 0; i < d.length; i += 4) {
          const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
          if (filter === 'gray') d[i] = d[i + 1] = d[i + 2] = lum
          if (filter === 'bw') { const v = lum > 165 ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v }
          if (filter === 'document') { const v = Math.max(0, Math.min(255, (lum - 128) * 1.55 + 145)); d[i] = d[i + 1] = d[i + 2] = v }
          if (filter === 'lighten') { const v = Math.max(0, Math.min(255, lum * 1.12 + 18)); d[i] = d[i + 1] = d[i + 2] = v }
          if (filter === 'enhance') { const v = Math.max(0, Math.min(255, (lum - 128) * 1.32 + 138)); d[i] = d[i + 1] = d[i + 2] = v }
        }
        ctx.putImageData(image, 0, 0)
      }
      resolve(canvas.toDataURL('image/jpeg', 0.88))
    }
    img.onerror = () => reject(new Error('Không đọc được ảnh.')); img.src = source
  })
}
export async function imageToJpegBytes(dataUrl: string): Promise<Uint8Array> {
  const response = await fetch(dataUrl); return new Uint8Array(await response.arrayBuffer())
}

export type CropPoint = { x: number; y: number }

// Warp a four-corner selection into a flat rectangle using a projective homography.
export function perspectiveCrop(source: string, points: CropPoint[], sourceWidth: number, sourceHeight: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      try {
        const p = points.map(q => ({ x: q.x / 1000 * img.naturalWidth, y: q.y / 1000 * img.naturalHeight }))
        const distance = (a: CropPoint, b: CropPoint) => Math.hypot(a.x - b.x, a.y - b.y)
        const width = Math.max(2, Math.round(Math.max(distance(p[0], p[1]), distance(p[3], p[2]))))
        const height = Math.max(2, Math.round(Math.max(distance(p[0], p[3]), distance(p[1], p[2]))))
        const dest = [{x:0,y:0},{x:width,y:0},{x:width,y:height},{x:0,y:height}]
        const matrix: number[][] = []
        for (let i=0;i<4;i++) {
          const {x,y}=dest[i], {x:u,y:v}=p[i]
          matrix.push([x,y,1,0,0,0,-u*x,-u*y,u])
          matrix.push([0,0,0,x,y,1,-v*x,-v*y,v])
        }
        for (let col=0;col<8;col++) {
          let pivot=col
          for (let row=col+1;row<8;row++) if (Math.abs(matrix[row][col])>Math.abs(matrix[pivot][col])) pivot=row
          if (Math.abs(matrix[pivot][col])<1e-10) throw new Error('Bốn góc chọn không hợp lệ.')
          ;[matrix[col],matrix[pivot]]=[matrix[pivot],matrix[col]]
          const divisor=matrix[col][col]
          for (let j=col;j<9;j++) matrix[col][j]/=divisor
          for (let row=0;row<8;row++) if (row!==col) { const factor=matrix[row][col]; for (let j=col;j<9;j++) matrix[row][j]-=factor*matrix[col][j] }
        }
        const h=matrix.map(row=>row[8])
        const input=document.createElement('canvas'); input.width=img.naturalWidth; input.height=img.naturalHeight
        const ictx=input.getContext('2d',{willReadFrequently:true}); if(!ictx) throw new Error('Canvas unavailable')
        ictx.drawImage(img,0,0); const src=ictx.getImageData(0,0,input.width,input.height)
        const output=document.createElement('canvas'); output.width=width; output.height=height
        const octx=output.getContext('2d'); if(!octx) throw new Error('Canvas unavailable')
        const out=octx.createImageData(width,height); const s=src.data, d=out.data
        for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
          const den=h[6]*x+h[7]*y+1; const sx=(h[0]*x+h[1]*y+h[2])/den; const sy=(h[3]*x+h[4]*y+h[5])/den
          const ix=Math.max(0,Math.min(input.width-1,Math.round(sx))), iy=Math.max(0,Math.min(input.height-1,Math.round(sy)))
          const si=(iy*input.width+ix)*4, di=(y*width+x)*4
          d[di]=s[si]; d[di+1]=s[si+1]; d[di+2]=s[si+2]; d[di+3]=255
        }
        octx.putImageData(out,0,0); resolve(output.toDataURL('image/jpeg',0.94))
      } catch(e) { reject(e) }
    }
    img.onerror=()=>reject(new Error('Không đọc được ảnh để chỉnh phối cảnh.'))
    img.src=source
  })
}
