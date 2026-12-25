type Point = { x: number; y: number }
type OpenCv = any

declare global { interface Window { cv?: OpenCv } }

let openCvPromise: Promise<OpenCv> | null = null

function loadOpenCv(): Promise<OpenCv> {
  if (window.cv?.Mat && typeof window.cv.imread === 'function') return Promise.resolve(window.cv)
  if (openCvPromise) return openCvPromise
  openCvPromise = new Promise((resolve, reject) => {
    let settled = false
    let pollId = 0
    const finish = () => {
      if (settled) return
      const cv = window.cv
      if (cv?.Mat && typeof cv.imread === 'function') {
        settled = true
        window.clearTimeout(timeout)
        window.clearInterval(pollId)
        resolve(cv)
      }
    }
    const timeout = window.setTimeout(() => {
      if (settled) return
      settled = true
      window.clearInterval(pollId)
      reject(new Error('Bộ nhận diện mép giấy tải quá lâu. Hãy kiểm tra kết nối mạng rồi thử lại.'))
    }, 25000)
    let script = document.querySelector<HTMLScriptElement>('script[data-lescan-opencv]')
    if (!script) {
      script = document.createElement('script')
      script.src = 'https://docs.opencv.org/4.x/opencv.js'
      script.async = true
      script.dataset.lescanOpencv = 'true'
      script.onerror = () => {
        if (settled) return
        settled = true
        window.clearTimeout(timeout)
        window.clearInterval(pollId)
        script?.remove()
        reject(new Error('Không tải được bộ nhận diện mép giấy.'))
      }
      document.head.appendChild(script)
    }
    pollId = window.setInterval(finish, 100)
    finish()
  }).catch(error => { openCvPromise = null; throw error })
  return openCvPromise
}

function orderCorners(points: Point[]): Point[] {
  const sums = points.map(p => p.x + p.y)
  const diffs = points.map(p => p.x - p.y)
  return [
    points[sums.indexOf(Math.min(...sums))],
    points[diffs.indexOf(Math.max(...diffs))],
    points[sums.indexOf(Math.max(...sums))],
    points[diffs.indexOf(Math.min(...diffs))]
  ]
}

function distance(a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y) }


function detectPaperByColor(canvas: HTMLCanvasElement, width: number, height: number): Point[] | null {
  // Lightweight offline fallback for iOS browsers that block the OpenCV CDN.
  // Work on a small raster to keep memory and CPU use predictable.
  const max = 260
  const scale = Math.min(1, max / Math.max(width, height))
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const sample = document.createElement('canvas')
  sample.width = w
  sample.height = h
  const ctx = sample.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(canvas, 0, 0, w, h)
  const pixels = ctx.getImageData(0, 0, w, h).data
  const mask = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const r = pixels[i * 4], g = pixels[i * 4 + 1], b = pixels[i * 4 + 2]
    const maxC = Math.max(r, g, b), minC = Math.min(r, g, b)
    const lum = 0.299 * r + 0.587 * g + 0.114 * b
    if (lum > 145 && maxC - minC < 38) mask[i] = 1
  }
  // Close tiny gaps in paper edges.
  const closed = mask.slice()
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x
    if (!mask[i] && mask[i-1] && mask[i+1] && mask[i-w] && mask[i+w]) closed[i] = 1
  }
  const seen = new Uint8Array(w * h)
  let best: number[] = []
  const queue = new Int32Array(w * h)
  for (let start = 0; start < closed.length; start++) {
    if (!closed[start] || seen[start]) continue
    let head = 0, tail = 0
    queue[tail++] = start
    seen[start] = 1
    const component: number[] = []
    while (head < tail) {
      const index = queue[head++]
      component.push(index)
      const x = index % w
      const neighbors = [index - 1, index + 1, index - w, index + w]
      for (let n = 0; n < 4; n++) {
        const next = neighbors[n]
        if (next < 0 || next >= closed.length || seen[next] || !closed[next]) continue
        if ((n === 0 && x === 0) || (n === 1 && x === w - 1)) continue
        seen[next] = 1
        queue[tail++] = next
      }
    }
    if (component.length > best.length) best = component
  }
  if (best.length < w * h * 0.08) return null
  let tl = best[0], tr = best[0], br = best[0], bl = best[0]
  let minSum = Infinity, maxSum = -Infinity, minDiff = Infinity, maxDiff = -Infinity
  for (const index of best) {
    const x = index % w, y = Math.floor(index / w)
    const sum = x + y, diff = x - y
    if (sum < minSum) { minSum = sum; tl = index }
    if (sum > maxSum) { maxSum = sum; br = index }
    if (diff < minDiff) { minDiff = diff; bl = index }
    if (diff > maxDiff) { maxDiff = diff; tr = index }
  }
  const points = [tl, tr, br, bl].map(index => ({ x: (index % w) / w * width, y: Math.floor(index / w) / h * height }))
  const [a,b,c,d] = points
  const horizontal = (distance(a,b) + distance(d,c)) / 2
  const vertical = (distance(a,d) + distance(b,c)) / 2
  const ratio = horizontal / Math.max(1, vertical)
  if (ratio < 0.48 || ratio > 0.96 || vertical < height * 0.25) return null
  return points.map(p => ({ x: Math.max(0, Math.min(1000, p.x / width * 1000)), y: Math.max(0, Math.min(1000, p.y / height * 1000)) }))
}

function candidateScore(points: Point[], area: number, width: number, height: number): number {
  const [tl, tr, br, bl] = points
  const horizontal = (distance(tl, tr) + distance(bl, br)) / 2
  const vertical = (distance(tl, bl) + distance(tr, br)) / 2
  const ratio = horizontal / Math.max(1, vertical)
  // Accept common portrait/landscape paper proportions, favoring A-series pages.
  const ratioError = Math.min(Math.abs(ratio - 0.707), Math.abs(ratio - 1.414), Math.abs(ratio - 0.773), Math.abs(ratio - 1.294))
  if (ratioError > 0.34) return -1
  const areaRatio = area / (width * height)
  if (areaRatio < 0.08 || areaRatio > 0.92) return -1
  const edgeLengths = [distance(tl,tr), distance(tr,br), distance(br,bl), distance(bl,tl)]
  if (edgeLengths.some(v => v < Math.min(width, height) * 0.12)) return -1
  // Favor a large, page-shaped quadrilateral, but penalize proportions far from paper.
  return areaRatio * (1 - ratioError / 0.45)
}

export async function detectDocumentCorners(source: string): Promise<Point[] | null> {
  const image = new Image()
  image.decoding = 'async'
  image.src = source
  await new Promise<void>((resolve, reject) => {
    if (image.complete && image.naturalWidth) resolve()
    else { image.onload = () => resolve(); image.onerror = () => reject(new Error('Ảnh không hợp lệ.')) }
  })

  const maxSide = 1400
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
  const width = Math.max(1, Math.round(image.naturalWidth * scale))
  const height = Math.max(1, Math.round(image.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Không thể đọc ảnh.')
  context.drawImage(image, 0, 0, width, height)

  let cv: OpenCv
  try { cv = await loadOpenCv() } catch { return detectPaperByColor(canvas, width, height) }
  const src = cv.imread(canvas)
  const gray = new cv.Mat()
  const blurred = new cv.Mat()
  const edges = new cv.Mat()
  const closed = new cv.Mat()
  const kernel = cv.Mat.ones(5, 5, cv.CV_8U)
  let best: { points: Point[]; score: number } | null = null

  try {
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY)
    cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT)
    // Multiple edge thresholds help with white paper on both bright and dark desks.
    for (const [low, high] of [[25, 85], [40, 120], [60, 180], [80, 220]]) {
      const contours = new cv.MatVector()
      const hierarchy = new cv.Mat()
      try {
        cv.Canny(blurred, edges, low, high)
        cv.morphologyEx(edges, closed, cv.MORPH_CLOSE, kernel)
        cv.findContours(closed, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)
        for (let i = 0; i < contours.size(); i++) {
          const contour = contours.get(i)
          const approx = new cv.Mat()
          try {
            const perimeter = cv.arcLength(contour, true)
            cv.approxPolyDP(contour, approx, 0.018 * perimeter, true)
            if (approx.rows !== 4 || !cv.isContourConvex(approx)) continue
            const area = Math.abs(cv.contourArea(approx))
            const data = approx.data32S
            const ordered = orderCorners([
              {x:data[0],y:data[1]}, {x:data[2],y:data[3]},
              {x:data[4],y:data[5]}, {x:data[6],y:data[7]}
            ])
            const cross = (a: Point, b: Point, c: Point) => (b.x-a.x)*(c.y-b.y) - (b.y-a.y)*(c.x-b.x)
            const turns = ordered.map((p, index) => cross(p, ordered[(index+1)%4], ordered[(index+2)%4]))
            if (turns.some(v => Math.abs(v) < 10)) continue
            const score = candidateScore(ordered, area, width, height)
            if (score > (best?.score ?? 0)) best = { points: ordered, score }
          } finally { approx.delete(); contour.delete() }
        }
      } finally { contours.delete(); hierarchy.delete() }
    }
  } finally {
    src.delete(); gray.delete(); blurred.delete(); edges.delete(); closed.delete(); kernel.delete()
  }

  if (!best || best.score < 0.10) return null
  return best.points.map(p => ({
    x: Math.max(0, Math.min(1000, p.x / width * 1000)),
    y: Math.max(0, Math.min(1000, p.y / height * 1000))
  }))
}
