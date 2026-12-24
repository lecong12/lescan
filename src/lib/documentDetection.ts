type Point = { x: number; y: number }
type OpenCv = any

declare global {
  interface Window { cv?: OpenCv }
}

let openCvPromise: Promise<OpenCv> | null = null

function loadOpenCv(): Promise<OpenCv> {
  if (window.cv?.Mat) return Promise.resolve(window.cv)
  if (openCvPromise) return openCvPromise

  openCvPromise = new Promise((resolve, reject) => {
    let settled = false
    let pollId = 0
    const timeout = window.setTimeout(() => {
      if (settled) return
      settled = true
      window.clearInterval(pollId)
      reject(new Error('OpenCV không khởi tạo được trong 20 giây.'))
    }, 20000)

    const finish = () => {
      const cv = window.cv
      // OpenCV may finish its WASM runtime before the script's load event.
      // Poll for the actual API instead of relying on onRuntimeInitialized,
      // which can otherwise be missed on Safari/iOS.
      if (cv?.Mat && typeof cv.imread === 'function') {
        if (settled) return
        settled = true
        window.clearTimeout(timeout)
        window.clearInterval(pollId)
        resolve(cv)
      }
    }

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
        reject(new Error('Không tải được OpenCV từ máy chủ.'))
      }
      document.head.appendChild(script)
    } else if (script.dataset.failed === 'true') {
      script.remove()
    }

    pollId = window.setInterval(finish, 100)
    finish()
  }).catch(error => {
    openCvPromise = null
    throw error
  })
  return openCvPromise
}

function orderCorners(points: Point[]): Point[] {
  const sums = points.map(p => p.x + p.y)
  const diffs = points.map(p => p.x - p.y)
  const tl = points[sums.indexOf(Math.min(...sums))]
  const br = points[sums.indexOf(Math.max(...sums))]
  const tr = points[diffs.indexOf(Math.max(...diffs))]
  const bl = points[diffs.indexOf(Math.min(...diffs))]
  return [tl, tr, br, bl]
}

export async function detectDocumentCorners(source: string): Promise<Point[] | null> {
  const image = new Image()
  image.decoding = 'async'
  image.src = source
  await new Promise<void>((resolve, reject) => {
    if (image.complete && image.naturalWidth) resolve()
    else { image.onload = () => resolve(); image.onerror = () => reject(new Error('Ảnh không hợp lệ.')) }
  })

  const maxSide = 1100
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
  const width = Math.max(1, Math.round(image.naturalWidth * scale))
  const height = Math.max(1, Math.round(image.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Không thể đọc ảnh.')
  context.drawImage(image, 0, 0, width, height)

  const cv = await loadOpenCv()
  const src = cv.imread(canvas)
  const gray = new cv.Mat()
  const blurred = new cv.Mat()
  const edges = new cv.Mat()
  const dilated = new cv.Mat()
  const kernel = cv.Mat.ones(3, 3, cv.CV_8U)
  let best: { points: Point[]; area: number } | null = null

  try {
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY)
    cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT)
    for (const [low, high] of [[35, 110], [55, 150], [80, 200]]) {
      const contours = new cv.MatVector()
      const hierarchy = new cv.Mat()
      const approx = new cv.Mat()
      try {
        cv.Canny(blurred, edges, low, high)
        cv.dilate(edges, dilated, kernel)
        cv.findContours(dilated, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)
        for (let i = 0; i < contours.size(); i++) {
          const contour = contours.get(i)
          try {
            const perimeter = cv.arcLength(contour, true)
            cv.approxPolyDP(contour, approx, 0.02 * perimeter, true)
            if (approx.rows !== 4 || !cv.isContourConvex(approx)) continue
            const area = Math.abs(cv.contourArea(approx))
            const ratio = area / (width * height)
            if (ratio < 0.06 || ratio > 0.94 || (best && area <= best.area)) continue
            const data = approx.data32S
            const points: Point[] = [
              { x: data[0], y: data[1] }, { x: data[2], y: data[3] },
              { x: data[4], y: data[5] }, { x: data[6], y: data[7] }
            ]
            const ordered = orderCorners(points)
            // Prefer page-like proportions (A4 portrait or landscape), not the desk/book around it.
            const edgeLength = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
            const horizontal = (edgeLength(ordered[0], ordered[1]) + edgeLength(ordered[3], ordered[2])) / 2
            const vertical = (edgeLength(ordered[0], ordered[3]) + edgeLength(ordered[1], ordered[2])) / 2
            const pageRatio = horizontal / Math.max(1, vertical)
            if (!((pageRatio >= 0.48 && pageRatio <= 0.92) || (pageRatio >= 1.08 && pageRatio <= 1.95))) continue
            const cross = (a: Point, b: Point, c: Point) => (b.x-a.x)*(c.y-b.y) - (b.y-a.y)*(c.x-b.x)
            const turns = ordered.map((p, index) => cross(p, ordered[(index+1)%4], ordered[(index+2)%4]))
            if (turns.some(v => Math.abs(v) < 8)) continue
            best = { points: ordered, area }
          } finally { contour.delete() }
        }
      } finally { contours.delete(); hierarchy.delete(); approx.delete() }
    }
  } finally {
    src.delete(); gray.delete(); blurred.delete(); edges.delete(); dilated.delete(); kernel.delete()
  }

  if (!best) return null
  return best.points.map(p => ({
    x: Math.max(0, Math.min(1000, p.x / width * 1000)),
    y: Math.max(0, Math.min(1000, p.y / height * 1000))
  }))
}
