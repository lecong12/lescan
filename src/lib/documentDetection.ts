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

  const cv = await loadOpenCv()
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
