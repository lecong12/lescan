import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, FileText, FolderOpen, Search, Plus, X, ChevronLeft, Download, Trash2, ImagePlus, ScanLine, Settings, ShieldCheck, Check, Files, Sparkles, Languages, Upload, Pencil, FolderInput, FolderPlus, GripVertical, RefreshCw, RotateCw, Copy, Home as HomeIcon, Grid2X2, UserRound, Star, Merge, Flashlight, Trash, Lock, Crop, Zap } from 'lucide-react'
import { deleteDocument, exportBackup, getDocuments, importBackup, requestPersistentStorage, saveDocument } from './lib/db'
import { fileToDataUrl, processImage, perspectiveCrop, type CropPoint } from './lib/image'
import { detectDocumentCorners } from './lib/documentDetection'
import type { PdfQuality } from './lib/pdf'
import { downloadBlob } from './lib/download'
import { PIN_KEY, validPin, makePinRecord, checkPin } from './lib/pin'
import { frameDiff, STABLE_DIFF, MOTION_DIFF } from './lib/stability'
import { recognizeVietnamese } from './lib/ocr'
import type { ScanDocument, ScanFilter, ScanPage } from './types'
import { matchesDocumentQuery } from './lib/search'

const uid = () => crypto.randomUUID()
const APP_VERSION = '0.4.0'
const cameraAlwaysSaved = () => localStorage.getItem('lescan-camera-always') !== '0'
const pinRecordSaved = () => localStorage.getItem(PIN_KEY)
const fmtDate = (v: number) => new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(v)

export default function App() {
  const [docs, setDocs] = useState<ScanDocument[]>([])
  const [active, setActive] = useState<ScanDocument | null>(null)
  const [screen, setScreen] = useState<'home'|'files'|'camera'|'crop'|'editor'|'batch'|'tools'|'me'|'settings'>(() => pinRecordSaved() ? 'home' : cameraAlwaysSaved() ? 'camera' : 'home')
  const [cameraAlways, setCameraAlways] = useState(cameraAlwaysSaved)
  const [cameraGranted, setCameraGranted] = useState(() => localStorage.getItem('lescan-camera-granted') === '1')
  const [autoCapture, setAutoCapture] = useState(() => localStorage.getItem('lescan-auto-capture') !== '0')
  const [autoStatus, setAutoStatus] = useState('')
  const [locked, setLocked] = useState(() => !!pinRecordSaved())
  const [hasPin, setHasPin] = useState(() => !!pinRecordSaved())
  const [pinInput, setPinInput] = useState('')
  const [recropPageId, setRecropPageId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null)
  const [sortMode, setSortMode] = useState<'recent'|'name'|'pages'>('recent')
  const [previewPage, setPreviewPage] = useState<number | null>(null)
  const [storageInfo, setStorageInfo] = useState('')
  const [trashDocs, setTrashDocs] = useState<ScanDocument[]>([])
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [pdfQuality, setPdfQuality] = useState<PdfQuality>(() => localStorage.getItem('lescan-pdf-quality') === 'light' ? 'light' : 'original')
  const [torchOn, setTorchOn] = useState(false)
  const [showFolderManager, setShowFolderManager] = useState(false)
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([])
  const [selectedPageIds, setSelectedPageIds] = useState<string[]>([])
  const [draggingPageId, setDraggingPageId] = useState<string | null>(null)
  const [selectionMode, setSelectionMode] = useState(false)
  const [showBulkMore, setShowBulkMore] = useState(false)
  const [showMoveCopy, setShowMoveCopy] = useState(false)
  const [filter, setFilter] = useState<ScanFilter>(() => {
    const saved = localStorage.getItem('lescan-scan-filter') as ScanFilter | null
    return saved && ['original', 'document', 'gray', 'bw', 'enhance', 'lighten'].includes(saved) ? saved : 'original'
  })
  const [cameraError, setCameraError] = useState('')
  const [busy, setBusy] = useState(false)
  const [scanSession, setScanSession] = useState<{ source: string; filter: ScanFilter }[]>([])
  const [toast, setToast] = useState('')
  const [pendingSource, setPendingSource] = useState<string | null>(null)
  const [pendingTitle, setPendingTitle] = useState<string | undefined>()
  const [cropSize, setCropSize] = useState({ w: 1, h: 1 })
  const [corners, setCorners] = useState<CropPoint[]>([{x:120,y:55},{x:880,y:55},{x:880,y:945},{x:120,y:945}])
  const [dragging, setDragging] = useState<number | null>(null)
  const [detecting, setDetecting] = useState(false)
  const cropSvgRef = useRef<SVGSVGElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const importRef = useRef<HTMLInputElement>(null)
  const backupRef = useRef<HTMLInputElement>(null)
  const autoRef = useRef({ last: null as Uint8Array | null, stable: 0, armed: true, lastShot: 0 })
  const captureRef = useRef<() => void>(() => {})

   useEffect(() => { requestPersistentStorage(); getDocuments(true).then(all => { setDocs(all.filter(d => !d.deletedAt)); setTrashDocs(all.filter(d => d.deletedAt)) }).catch(() => notify('Không thể đọc kho tài liệu.')); navigator.storage?.estimate?.().then(e => { if (e.usage != null) setStorageInfo(`Đã dùng khoảng ${(e.usage/1048576).toFixed(1)} MB${e.quota ? ` / ${(e.quota/1073741824).toFixed(1)} GB (${Math.round(e.usage/e.quota*100)}%)` : ''} trên thiết bị${e.quota && e.usage/e.quota > 0.8 ? ' — sắp đầy, hãy sao lưu rồi xóa bớt' : ''}`) }).catch(() => {}) }, [])
  useEffect(() => { if (screen === 'camera' && !locked) startCamera(); else stopCamera(); return () => stopCamera() }, [screen, locked])
  const folderNames = useMemo(() => Array.from(new Set(docs.map(doc => doc.folder?.trim() || 'Chưa phân loại'))).sort((a,b) => a.localeCompare(b, 'vi')), [docs])
  const filtered = useMemo(() => docs.filter(d => (!onlyFavorites || d.favorite) && matchesDocumentQuery(d, query) && (selectedFolder === null || (d.folder?.trim() || 'Chưa phân loại') === selectedFolder)).sort((a,b) => (Number(b.favorite || false) - Number(a.favorite || false)) || (sortMode === 'name' ? a.title.localeCompare(b.title, 'vi') : sortMode === 'pages' ? b.pages.length - a.pages.length : b.updatedAt - a.updatedAt)), [docs, query, selectedFolder, sortMode, onlyFavorites])
  function notify(s: string) { setToast(s); window.setTimeout(() => setToast(''), 2600) }
  async function refresh() { const all = await getDocuments(true); setDocs(all.filter(d => !d.deletedAt)); setTrashDocs(all.filter(d => d.deletedAt)) }
  async function startCamera() {
    setCameraError('')
    if (!navigator.mediaDevices?.getUserMedia) { setCameraError('Trình duyệt này không hỗ trợ camera trực tiếp. Hãy chọn ảnh từ thư viện.'); return }
    try {
      // Hỏi trạng thái quyền trước (nếu trình duyệt hỗ trợ) để không hỏi lại khi đã Cho phép luôn.
      try { const st = await navigator.permissions?.query({ name: 'camera' as PermissionName }); if (st?.state === 'granted') { localStorage.setItem('lescan-camera-granted', '1'); setCameraGranted(true) } } catch {}
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } }, audio: false })
      localStorage.setItem('lescan-camera-granted', '1'); setCameraGranted(true)
      streamRef.current = stream; if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play() }
    } catch (error: any) {
      if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') setCameraError('Camera đang bị chặn. Để cho phép luôn: bấm biểu tượng aA trên thanh địa chỉ Safari → Cài đặt trang web → Camera → Cho phép. Hoặc vào Cài đặt iPhone → Safari → Camera → Cho phép. Xong bấm “Thử mở camera lại”.')
      else if (error?.name === 'NotFoundError') setCameraError('Không tìm thấy camera trên thiết bị này. Hãy chọn ảnh từ thư viện.')
      else setCameraError('Không mở được camera (có thể đang bận ở ứng dụng khác). Bấm “Thử mở camera lại” hoặc chọn ảnh từ thư viện.')
    }
  }
  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0] as any
    if (!track?.getCapabilities?.().torch) { notify('Camera này không hỗ trợ đèn flash trong trình duyệt.'); return }
    try { await track.applyConstraints({ advanced: [{ torch: !torchOn }] }); setTorchOn(!torchOn) } catch { notify('Không bật được đèn flash.') }
  }
  function stopCamera() { setTorchOn(false); streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null }
  async function findCorners(source: string) {
    setDetecting(true)
    try {
      const found = await detectDocumentCorners(source)
      if (found) { setCorners(found); notify('Đã tự động nhận diện mép giấy.') }
      else notify('Chưa tìm thấy đủ bốn mép giấy. Hãy kéo các điểm thủ công.')
    } catch (error) { notify(error instanceof Error ? error.message + ' Bạn vẫn có thể chỉnh bốn góc thủ công.' : 'Không tải được bộ nhận diện. Bạn vẫn có thể chỉnh bốn góc thủ công.') }
    finally { setDetecting(false) }
  }
  async function addImage(source: string, title?: string) {
    const img = new Image()
    img.onload = () => {
      setCropSize({ w: img.naturalWidth, h: img.naturalHeight })
      setPendingSource(source); setPendingTitle(title)
      // Start with an A4-portrait guide fitted to the actual photo dimensions.
      const guideHeight = 0.90
      const guideWidth = Math.min(0.90, guideHeight * (210 / 297) / (img.naturalWidth / img.naturalHeight))
      const left = (1 - guideWidth) * 500
      const top = (1 - guideHeight) * 500
      setCorners([{x:left,y:top},{x:1000-left,y:top},{x:1000-left,y:1000-top},{x:left,y:1000-top}])
      setScreen('crop')
      void findCorners(source)
    }
    img.onerror = () => notify('Không đọc được ảnh. Vui lòng chọn ảnh khác.')
    img.src = source
  }
  async function confirmCrop() {
    if (!pendingSource) return
    setBusy(true)
    try {
      const warped = await perspectiveCrop(pendingSource, corners, cropSize.w, cropSize.h)
      const dataUrl = await processImage(warped, filter)
      if (recropPageId && active) {
        const pages = active.pages.map(pg => pg.id === recropPageId ? { ...pg, dataUrl, filter, fallback: undefined, text: undefined, ocrLines: undefined } : pg)
        await updateDoc({ ...active, pages, updatedAt: Date.now() })
        setRecropPageId(null); setPendingSource(null); setScreen('batch')
        notify('Đã cắt tay lại trang. Văn bản OCR cũ đã xóa, hãy OCR lại nếu cần.')
        return
      }
      const page: ScanPage = { id: uid(), dataUrl, createdAt: Date.now(), filter }
      const now = Date.now()
      const doc: ScanDocument = active ? { ...active, pages: [...active.pages, page], updatedAt: now } : { id: uid(), title: pendingTitle || `Tài liệu ${fmtDate(now)}`, pages: [page], createdAt: now, updatedAt: now }
      await saveDocument(doc); setActive(doc); await refresh(); setPendingSource(null)
      setScreen('editor')
      notify('Đã chỉnh phối cảnh và lưu trang quét trên iPhone.')
    } catch { notify('Không thể chỉnh phối cảnh. Hãy điều chỉnh lại bốn góc.') } finally { setBusy(false) }
  }
  function moveCropPoint(event: React.PointerEvent<SVGSVGElement>) {
    if (dragging === null) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = Math.max(0, Math.min(1000, (event.clientX - rect.left) / rect.width * 1000))
    const y = Math.max(0, Math.min(1000, (event.clientY - rect.top) / rect.height * 1000))
    setCorners(old => old.map((p,i) => i === dragging ? {x,y} : p))
  }
  async function capture() {
    const video = videoRef.current
    if (!video || !video.videoWidth || busy) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d')?.drawImage(video, 0, 0)
    const source = canvas.toDataURL('image/jpeg', .95)
    autoRef.current = { last: autoRef.current.last, stable: 0, armed: false, lastShot: Date.now() }
    setScanSession(current => [...current, { source, filter }])
    notify('Đã chụp trang ' + (scanSession.length + 1) + '. Tiếp tục quét trang kế tiếp.')
  }
  captureRef.current = () => { void capture() }
  useEffect(() => {
    if (screen !== 'camera' || locked || !autoCapture || cameraError) { setAutoStatus(''); return }
    autoRef.current = { last: null, stable: 0, armed: true, lastShot: Date.now() }
    const canvas = document.createElement('canvas'); canvas.width = 48; canvas.height = 64
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const timer = window.setInterval(() => {
      const video = videoRef.current
      if (!video || !video.videoWidth || !ctx || busy) return
      if (Date.now() - autoRef.current.lastShot < 1800) return
      ctx.drawImage(video, 0, 0, 48, 64)
      const px = ctx.getImageData(0, 0, 48, 64).data
      const gray = new Uint8Array(48 * 64)
      let bright = 0
      for (let i = 0; i < gray.length; i++) { gray[i] = (px[i*4] * 3 + px[i*4+1] * 6 + px[i*4+2]) / 10; bright += gray[i] }
      bright /= gray.length
      const diff = frameDiff(autoRef.current.last, gray)
      autoRef.current.last = gray
      if (diff > MOTION_DIFF) { autoRef.current.armed = true; autoRef.current.stable = 0; setAutoStatus('Tự động chụp: đang chờ giấy ổn định…'); return }
      if (diff < STABLE_DIFF && bright > 35) {
        autoRef.current.stable++
        setAutoStatus(autoRef.current.armed ? `Tự động chụp: giữ yên ${autoRef.current.stable}/3…` : 'Đã chụp. Đưa trang tiếp theo vào khung.')
        if (autoRef.current.armed && autoRef.current.stable >= 3) { autoRef.current.armed = false; autoRef.current.stable = 0; captureRef.current() }
      } else autoRef.current.stable = 0
    }, 650)
    return () => window.clearInterval(timer)
  }, [screen, locked, autoCapture, cameraError, busy])
  async function finishScanSession() {
    if (!scanSession.length || busy) return
    setBusy(true)
    try {
      const pages: ScanPage[] = []
      let fallbackPages = 0
      for (let index = 0; index < scanSession.length; index++) {
        const item = scanSession[index]
        const image = new Image()
        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve()
          image.onerror = () => reject(new Error('Không đọc được ảnh trang ' + (index + 1)))
          image.src = item.source
        })
        let pageCorners: CropPoint[] | null = null
        try {
          pageCorners = await detectDocumentCorners(item.source)
        } catch {
          pageCorners = null
        }
        // Không nhận diện đủ 4 góc (bao bì, vật thể, nền phức tạp) thì
        // vẫn lưu ảnh gốc đã áp bộ lọc, tuyệt đối không làm mất trang.
        // Người dùng có thể cắt tay lại sau trong Quản lý trang.
        let dataUrl: string
        let usedFallback = !pageCorners
        if (pageCorners) {
          try {
            const cropped = await perspectiveCrop(item.source, pageCorners, image.naturalWidth, image.naturalHeight)
            dataUrl = await processImage(cropped, item.filter)
          } catch {
            fallbackPages++; usedFallback = true
            dataUrl = await processImage(item.source, item.filter)
          }
        } else {
          fallbackPages++
          dataUrl = await processImage(item.source, item.filter)
        }
        pages.push({ id: uid(), dataUrl, createdAt: Date.now(), filter: item.filter, fallback: usedFallback || undefined })
      }
      const now = Date.now()
      const doc: ScanDocument = active
        ? { ...active, pages: [...active.pages, ...pages], updatedAt: now }
        : { id: uid(), title: 'Tài liệu ' + fmtDate(now), pages, createdAt: now, updatedAt: now }
      await saveDocument(doc)
      setActive(doc)
      await refresh()
      setScanSession([])
      setScreen('editor')
      notify(fallbackPages
        ? 'Đã lưu ' + pages.length + ' trang. ' + fallbackPages + ' trang chưa nhận diện đủ 4 góc nên được lưu nguyên ảnh gốc, anh có thể cắt tay lại sau.'
        : 'Đã xử lý và lưu ' + pages.length + ' trang. Tổng cộng ' + doc.pages.length + ' trang.')
    } catch (error) {
      notify(error instanceof Error ? 'Xử lý tài liệu chưa thành công: ' + error.message : 'Không thể xử lý các trang đã quét.')
    } finally { setBusy(false) }
  }
  function beginScan() {
    setScanSession([])
    setScreen('camera')
  }
  async function pickFiles(files: FileList | null) {
    if (!files?.length || busy) return
    const selected = Array.from(files).filter(file =>
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf') || file.type.startsWith('image/')
    )
    if (!selected.length) { notify('Chỉ hỗ trợ tệp PDF hoặc ảnh.'); return }
    setBusy(true)
    let worker: any
    try {
      const pages: ScanPage[] = []
      for (let fileIndex = 0; fileIndex < selected.length; fileIndex++) {
        const file = selected[fileIndex]
        if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
          notify(`Đang nhập ${fileIndex + 1}/${selected.length}: ${file.name}`)
          const { importPdf } = await import('./lib/pdfImport')
          const imported = await importPdf(file, (page, total) => notify(`Đang đọc ${file.name}: trang ${page}/${total}`))
          if (!worker) {
            notify('Đang khởi tạo nhận dạng tiếng Việt…')
            const { createWorker } = await import('tesseract.js')
            worker = await createWorker('vie+eng')
          }
          for (let i = 0; i < imported.length; i++) {
            const item = imported[i]
            const page: ScanPage = { id: uid(), dataUrl: item.dataUrl, createdAt: Date.now(), filter: 'original', text: item.text, ocrLines: item.ocrLines }
            notify(`Đang nhận dạng ${file.name}: trang ${i + 1}/${imported.length}`)
            const result = await recognizeVietnamese(worker, page.dataUrl)
            const recognized = extractOcr(page, result.data)
            pages.push(recognized.ocrLines?.length && recognized.text?.trim() ? recognized : page)
          }
        } else {
          notify(`Đang nhập ảnh ${fileIndex + 1}/${selected.length}: ${file.name}`)
          const source = await fileToDataUrl(file)
          const dataUrl = await processImage(source, filter)
          pages.push({ id: uid(), dataUrl, createdAt: Date.now(), filter })
        }
      }
      if (!pages.length) { notify('Không tìm thấy trang hợp lệ trong các tệp đã chọn.'); return }
      const now = Date.now()
      const firstName = selected[0].name.replace(/\.[^.]+$/, '').trim()
      const title = selected.length === 1 ? firstName : (firstName || 'Tài liệu') + ` và ${selected.length - 1} tệp khác`
      const doc: ScanDocument = {
        id: uid(), title: title || 'Tài liệu ' + fmtDate(now),
        pages, createdAt: now, updatedAt: now
      }
      await saveDocument(doc)
      setActive(doc)
      await refresh()
      setScreen('editor')
      notify(`Đã nhập ${selected.length} tệp thành một tài liệu gồm ${pages.length} trang.`)
    } catch (error) {
      notify(error instanceof Error ? 'Không nhập được tài liệu: ' + error.message : 'Không nhập được các tệp đã chọn.')
    } finally {
      await worker?.terminate()
      setBusy(false)
      if (importRef.current) importRef.current.value = ''
    }
  }
  async function updateDoc(doc: ScanDocument) { await saveDocument(doc); setActive(doc); await refresh() }
  async function exportPdf() {
    if (!active) return; setBusy(true)
    try { const { makePdf } = await import('./lib/pdf'); downloadBlob(await makePdf(active, pdfQuality), `${safeName(active.title)}.pdf`); notify(pdfQuality === 'light' ? 'Đã tạo PDF bản nhẹ. Chọn nơi lưu hoặc chia sẻ.' : 'Đã tạo PDF. Chọn nơi lưu hoặc chia sẻ.') }
    catch { notify('Xuất PDF không thành công.') } finally { setBusy(false) }
  }
  function safeName(s: string) { return s.replace(/[\\/:*?"<>|]/g, '-').slice(0, 70) || 'LeScan' }
  function extractOcr(page: ScanPage, data: any): ScanPage {
    const imageWidth = Math.max(1, data.imageWidth || data.imageSize?.width || 1)
    const imageHeight = Math.max(1, data.imageHeight || data.imageSize?.height || 1)
    const normalizeLine = (line: any, paragraphIndex: number, blockIndex: number) => ({
      text: String(line.text || '').trim(),
      x: Math.max(0, Math.min(1, (line.bbox?.x0 || 0) / imageWidth)),
      width: Math.max(0, Math.min(1, ((line.bbox?.x1 || 0) - (line.bbox?.x0 || 0)) / imageWidth)),
      y: Math.max(0, Math.min(1, (line.bbox?.y0 || 0) / imageHeight)),
      height: Math.max(0.008, Math.min(0.08, ((line.bbox?.y1 || 0) - (line.bbox?.y0 || 0)) / imageHeight)),
      paragraphIndex,
      blockIndex
    })
    let lines = (data.blocks || []).flatMap((block: any, blockIndex: number) =>
      (block.paragraphs || []).flatMap((paragraph: any, paragraphIndex: number) =>
        (paragraph.lines || []).map((line: any) => normalizeLine(line, blockIndex * 10000 + paragraphIndex, blockIndex))
      )
    ).filter((line: any) => line.text)
    // Tesseract.js can omit blocks depending on its output configuration.
    // Fall back to its line/word arrays so a DOCX never silently becomes image-only.
    if (!lines.length && Array.isArray(data.lines)) {
      lines = data.lines.map((line: any, index: number) => normalizeLine(line, index, 0)).filter((line: any) => line.text)
    }
    if (!lines.length && Array.isArray(data.words)) {
      const grouped = new Map<string, any[]>()
      data.words.filter((word: any) => String(word.text || '').trim()).forEach((word: any, index: number) => {
        const key = String(word.line_num ?? word.lineNum ?? index)
        grouped.set(key, [...(grouped.get(key) || []), word])
      })
      lines = [...grouped.values()].map((words: any[], index: number) => {
        const first = words[0], last = words[words.length - 1]
        const bbox = {
          x0: Math.min(...words.map(word => word.bbox?.x0 ?? 0)),
          y0: Math.min(...words.map(word => word.bbox?.y0 ?? 0)),
          x1: Math.max(...words.map(word => word.bbox?.x1 ?? 0)),
          y1: Math.max(...words.map(word => word.bbox?.y1 ?? 0))
        }
        return normalizeLine({ text: words.map(word => word.text).join(' '), bbox }, index, 0)
      })
    }
    return { ...page, text: data.text || '', ocrLines: lines }
  }
  async function runOcr(page: ScanPage) {
    setBusy(true); notify('Đang nhận dạng chữ. Lần đầu cần tải dữ liệu ngôn ngữ.')
    let worker: any
    try {
      const { createWorker } = await import('tesseract.js')
      worker = await createWorker('vie+eng')
      const result = await recognizeVietnamese(worker, page.dataUrl)
      const updated = extractOcr(page, result.data)
      if (active) await updateDoc({ ...active, pages: active.pages.map(p => p.id === page.id ? updated : p), updatedAt: Date.now() })
      notify('Đã nhận dạng văn bản và lưu vị trí các dòng.')
    } catch (error) { notify(error instanceof Error ? 'OCR lỗi: ' + error.message : 'OCR chưa thực hiện được. Hãy thử lại khi có kết nối mạng.') }
    finally { await worker?.terminate(); setBusy(false) }
  }
  async function exportWord() {
    if (!active) return
    setBusy(true)
    let worker: any
    try {
      let pages = [...active.pages]
      if (pages.some(page => !page.text || !page.ocrLines?.length)) {
        notify('Đang OCR các trang chưa nhận dạng để dựng bố cục Word…')
        const { createWorker } = await import('tesseract.js')
        worker = await createWorker('vie+eng')
        for (let i = 0; i < pages.length; i++) {
          if (!pages[i].text || !pages[i].ocrLines?.length) {
            const result = await recognizeVietnamese(worker, pages[i].dataUrl)
            pages[i] = extractOcr(pages[i], result.data)
          }
        }
        const updatedDoc = { ...active, pages, updatedAt: Date.now() }
        await updateDoc(updatedDoc)
        setActive(updatedDoc)
      }
      const { makeWord } = await import('./lib/word'); downloadBlob(await makeWord({ ...active, pages }), `${safeName(active.title)}.docx`)
      notify('Đã xuất Word có thể chỉnh sửa. Hãy kiểm tra lại các trang có bố cục phức tạp.')
    } catch (error) { notify(error instanceof Error ? 'Xuất Word lỗi: ' + error.message : 'Không thể xuất Word. Hãy thử OCR lại các trang.') }
    finally { await worker?.terminate(); setBusy(false) }
  }
  async function runOcrAll() {
    if (!active || busy) return
    const pending = active.pages.filter(page => !page.text?.trim())
    if (!pending.length) { notify('Mọi trang đã có văn bản OCR.'); return }
    setBusy(true); let worker: any
    try {
      const { createWorker } = await import('tesseract.js'); worker = await createWorker('vie+eng')
      let pages = [...active.pages]
      for (let i = 0; i < pages.length; i++) {
        if (pages[i].text?.trim()) continue
        notify(`Đang OCR trang ${i + 1}/${pages.length}…`)
        const result = await recognizeVietnamese(worker, pages[i].dataUrl)
        pages[i] = extractOcr(pages[i], result.data)
      }
      await updateDoc({ ...active, pages, updatedAt: Date.now() })
      notify(`Đã OCR ${pending.length} trang. PDF xuất ra sẽ tìm kiếm được chữ.`)
    } catch (error) { notify(error instanceof Error ? 'OCR lỗi: ' + error.message : 'OCR chưa thực hiện được.') }
    finally { await worker?.terminate(); setBusy(false) }
  }
  async function mergeSelectedDocs() {
    const targets = await getSelectedDocs()
    if (targets.length < 2) { notify('Chọn ít nhất 2 tài liệu để gộp.'); return }
    if (!confirm(`Gộp ${targets.length} tài liệu thành một? Các tài liệu gốc sẽ vào thùng rác.`)) return
    const now = Date.now()
    const merged: ScanDocument = { id: uid(), title: targets[0].title + ' (đã gộp)', pages: targets.flatMap(d => d.pages), createdAt: now, updatedAt: now, folder: targets[0].folder, tags: [...new Set(targets.flatMap(d => d.tags || []))] }
    await saveDocument(merged)
    for (const doc of targets) if (!doc.locked) await saveDocument({ ...doc, deletedAt: now, updatedAt: now })
    setSelectedDocIds([]); setSelectionMode(false); await refresh(); setActive(merged); setScreen('editor')
    notify(`Đã gộp thành tài liệu ${merged.pages.length} trang.`)
  }
  async function extractSelectedPages() {
    if (!active || !selectedPageIds.length) return
    const now = Date.now()
    const doc: ScanDocument = { id: uid(), title: active.title + ' - Trang đã chọn', pages: active.pages.filter(p => selectedPageIds.includes(p.id)).map(p => ({ ...p, id: uid() })), createdAt: now, updatedAt: now, folder: active.folder }
    await saveDocument(doc); setSelectedPageIds([]); await refresh(); setActive(doc); setScreen('editor')
    notify(`Đã tách ${doc.pages.length} trang thành tài liệu mới.`)
  }
  async function restoreTrash(doc: ScanDocument) { const { deletedAt: _d, ...rest } = doc; await saveDocument({ ...rest, updatedAt: Date.now() }); await refresh(); notify('Đã khôi phục tài liệu.') }
  async function purgeTrash() { if (!trashDocs.length || !confirm(`Xóa vĩnh viễn ${trashDocs.length} tài liệu trong thùng rác? Không khôi phục được.`)) return; for (const doc of trashDocs) await deleteDocument(doc.id); await refresh(); notify('Đã dọn thùng rác.') }
  async function backup() { downloadBlob(await exportBackup(), `LeScan-backup-${new Date().toISOString().slice(0,10)}.json`); notify('Đã tạo tệp sao lưu.') }
  async function restore(file?: File) { if (!file) return; try { const n = await importBackup(file); await refresh(); notify(`Đã khôi phục ${n} tài liệu.`) } catch { notify('Tệp sao lưu không hợp lệ.') } }
  function toggleDocSelection(id: string) { setSelectedDocIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]) }
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const suppressNextFileClick = useRef(false)
  function startFileLongPress(id: string) {
    if (selectionMode) return
    if (longPressTimer.current) clearTimeout(longPressTimer.current)
    longPressTimer.current = setTimeout(() => {
      suppressNextFileClick.current = true
      setSelectionMode(true)
      setSelectedDocIds([id])
      longPressTimer.current = null
    }, 500)
  }
  function cancelFileLongPress() {
    if (longPressTimer.current) clearTimeout(longPressTimer.current)
    longPressTimer.current = null
  }
  function handleFileRowClick(doc: ScanDocument) {
    if (suppressNextFileClick.current) { suppressNextFileClick.current = false; return }
    if (selectionMode) toggleDocSelection(doc.id)
    else { setActive(doc); setScreen('editor') }
  }
  function toggleSelectAll() { setSelectedDocIds(current => current.length === filtered.length && filtered.length > 0 ? [] : filtered.map(doc => doc.id)) }
  async function getSelectedDocs() { return docs.filter(doc => selectedDocIds.includes(doc.id)) }
  async function shareSelectedDocs() {
    const targets = await getSelectedDocs()
    if (!targets.length) { notify('Chọn ít nhất một tài liệu để chia sẻ.'); return }
    const files: File[] = []
    const { makePdf } = await import('./lib/pdf'); for (const doc of targets) files.push(new File([await makePdf(doc)], `${safeName(doc.title)}.pdf`, { type: 'application/pdf' }))
    if (navigator.share && (!navigator.canShare || navigator.canShare({ files }))) await navigator.share({ files, title: targets.length === 1 ? targets[0].title : 'Tài liệu LeScan' })
    else { for (const file of files) downloadBlob(file, file.name); notify('Đã xuất PDF. Hãy dùng nút Chia sẻ của trình duyệt để gửi qua Email hoặc máy tính.') }
    setShowBulkMore(false)
  }
  async function saveSelectedImages() {
    const targets = await getSelectedDocs()
    if (!targets.length) { notify('Chọn ít nhất một tài liệu.'); return }
    for (const doc of targets) for (let i=0;i<doc.pages.length;i++) {
      const response = await fetch(doc.pages[i].dataUrl)
      downloadBlob(await response.blob(), `${safeName(doc.title)}-trang-${i+1}.jpg`)
    }
    notify('Đã xuất ảnh các trang đã chọn.')
    setShowBulkMore(false)
  }
  async function printSelectedDocs() {
    const targets = await getSelectedDocs()
    if (!targets.length) { notify('Chọn ít nhất một tài liệu.'); return }
    const { makePdf } = await import('./lib/pdf'); for (const doc of targets) downloadBlob(await makePdf(doc), `${safeName(doc.title)}.pdf`)
    notify('Đã tạo PDF. Mở tệp PDF và chọn In.')
    setShowBulkMore(false)
  }
  async function tagSelectedDocs() {
    if (!selectedDocIds.length) { notify('Chọn ít nhất một tài liệu.'); return }
    const tag = prompt('Nhập thẻ để gắn cho tài liệu đã chọn:')
    if (!tag?.trim()) return
    const targets = await getSelectedDocs()
    for (const doc of targets) await saveDocument({ ...doc, tags: [...new Set([...(doc.tags || []), tag.trim()])], updatedAt: Date.now() })
    await refresh(); notify('Đã gắn thẻ cho tài liệu.')
    setShowBulkMore(false)
  }
  async function toggleSelectedLock() {
    if (!selectedDocIds.length) { notify('Chọn ít nhất một tài liệu.'); return }
    const targets = await getSelectedDocs()
    if (!targets.length) return
    const shouldLock = targets.some(doc => !doc.locked)
    for (const doc of targets) await saveDocument({ ...doc, locked: shouldLock, updatedAt: Date.now() })
    await refresh(); notify(shouldLock ? 'Đã đánh dấu khóa tài liệu.' : 'Đã bỏ khóa tài liệu.')
    setShowBulkMore(false)
  }
  async function renameSelectedDocs() {
    const targets = await getSelectedDocs()
    if (!targets.length) return
    if (!targets.length) { notify('Chọn một tài liệu để đổi tên.'); return }
    if (targets.length > 1) { notify('Đổi tên chỉ áp dụng cho từng tài liệu. Hãy chọn một tài liệu.'); return }
    const title = prompt('Tên tài liệu mới:', targets[0].title)
    if (!title?.trim()) return
    await saveDocument({ ...targets[0], title: title.trim(), updatedAt: Date.now() })
    await refresh(); notify('Đã đổi tên tài liệu.'); setSelectedDocIds([])
  }
  async function copySelectedDocs() {
    const targets = await getSelectedDocs()
    if (!targets.length) { notify('Chọn ít nhất một tài liệu.'); return }
    for (const doc of targets) await saveDocument({ ...doc, id: uid(), title: `${doc.title} - Bản sao`, createdAt: Date.now(), updatedAt: Date.now(), locked: false })
    await refresh(); setSelectedDocIds([]); setShowMoveCopy(false); notify(`Đã sao chép ${targets.length} tài liệu.`)
  }
  async function renameFolder(oldName: string) {
    if (oldName === 'Chưa phân loại') { notify('Không thể đổi tên mục Chưa phân loại.'); return }
    const nextName = prompt('Tên thư mục mới:', oldName)?.trim()
    if (!nextName || nextName === oldName) return
    if (folderNames.some(name => name.toLocaleLowerCase('vi') === nextName.toLocaleLowerCase('vi'))) { notify('Tên thư mục đã tồn tại.'); return }
    const targets = docs.filter(doc => (doc.folder?.trim() || 'Chưa phân loại') === oldName)
    for (const doc of targets) await saveDocument({ ...doc, folder: nextName, updatedAt: Date.now() })
    if (selectedFolder === oldName) setSelectedFolder(nextName)
    await refresh()
    notify(`Đã đổi tên thư mục thành “${nextName}”.`)
  }
  async function deleteFolder(folderName: string) {
    if (folderName === 'Chưa phân loại') { notify('Không thể xóa mục Chưa phân loại.'); return }
    const targets = docs.filter(doc => (doc.folder?.trim() || 'Chưa phân loại') === folderName)
    if (!confirm(`Xóa thư mục “${folderName}”? ${targets.length} tài liệu sẽ được chuyển về Chưa phân loại; không xóa nội dung tài liệu.`)) return
    for (const doc of targets) { const { folder: _folder, ...rest } = doc; await saveDocument({ ...rest, updatedAt: Date.now() }) }
    if (selectedFolder === folderName) setSelectedFolder(null)
    await refresh()
    notify(`Đã xóa thư mục; giữ nguyên ${targets.length} tài liệu.`)
  }
  async function moveSelectedDocs() {
    if (!selectedDocIds.length) { notify('Chọn ít nhất một tài liệu.'); return }
    const folder = prompt('Di chuyển vào thư mục (nhập tên thư mục):')
    if (!folder?.trim()) return
    const targets = await getSelectedDocs()
    for (const doc of targets) await saveDocument({ ...doc, folder: folder.trim(), updatedAt: Date.now() })
    await refresh(); setSelectedDocIds([]); setShowMoveCopy(false); notify(`Đã chuyển ${targets.length} tài liệu vào “${folder.trim()}”.`)
  }
  async function removeSelectedDocs() {
    const selectedTargets = docs.filter(doc => selectedDocIds.includes(doc.id))
    const targets = selectedTargets.filter(doc => !doc.locked)
    if (!targets.length) { notify('Các tài liệu đã chọn đang khóa.'); return }
    if (!confirm(`Đưa ${targets.length} tài liệu đã chọn vào thùng rác? Khôi phục được trong mục Tôi.`)) return
    for (const doc of targets) await saveDocument({ ...doc, deletedAt: Date.now(), updatedAt: Date.now() })
    if (active && selectedDocIds.includes(active.id)) { setActive(null); setScreen('files') }
    setSelectedDocIds([])
    await refresh()
    notify(`Đã đưa ${targets.length} tài liệu vào thùng rác (khôi phục được trong mục Tôi).${selectedTargets.length > targets.length ? ' Bỏ qua tài liệu đang khóa.' : ''}`)
  }
  async function removeDoc() { if (!active) return; if (active.locked) { notify('Tài liệu đang khóa. Hãy bỏ khóa trước khi xóa.'); return }; if (!confirm(`Đưa “${active.title}” vào thùng rác? Khôi phục được trong mục Tôi.`)) return; await saveDocument({ ...active, deletedAt: Date.now(), updatedAt: Date.now() }); setActive(null); await refresh(); setScreen('home'); notify('Đã đưa tài liệu vào thùng rác.') }
  async function removePage(pageId: string) { if (!active) return; const pages = active.pages.filter(p => p.id !== pageId); if (!pages.length) { await removeDoc(); return }; await updateDoc({ ...active, pages, updatedAt: Date.now() }) }
  function reorderPage(sourceId: string, targetId: string) {
    if (!active || sourceId === targetId) return
    const from = active.pages.findIndex(page => page.id === sourceId)
    const to = active.pages.findIndex(page => page.id === targetId)
    if (from < 0 || to < 0 || from === to) return
    const pages = [...active.pages]
    const [moved] = pages.splice(from, 1)
    pages.splice(to, 0, moved)
    void updateDoc({ ...active, pages, updatedAt: Date.now() })
  }
  function handlePagePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!draggingPageId) return
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-page-id]')
    const targetId = target?.dataset.pageId
    if (targetId && targetId !== draggingPageId) reorderPage(draggingPageId, targetId)
  }
  async function rotatePage(pageId: string) {
    if (!active) return
    const page = active.pages.find(item => item.id === pageId)
    if (!page) return
    const image = new Image()
    image.src = page.dataUrl
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('Không đọc được ảnh trang.')) })
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalHeight
    canvas.height = image.naturalWidth
    const context = canvas.getContext('2d')
    if (!context) { notify('Không thể xoay ảnh trang.'); return }
    context.translate(canvas.width / 2, canvas.height / 2)
    context.rotate(Math.PI / 2)
    context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2)
    const updated = { ...page, dataUrl: canvas.toDataURL('image/jpeg', 0.94), createdAt: Date.now() }
    await updateDoc({ ...active, pages: active.pages.map(item => item.id === pageId ? updated : item), updatedAt: Date.now() })
    notify('Đã xoay trang 90 độ.')
  }
  async function duplicatePage(pageId: string) {
    if (!active) return
    const index = active.pages.findIndex(item => item.id === pageId)
    if (index < 0) return
    const copy = { ...active.pages[index], id: uid(), createdAt: Date.now() }
    const pages = [...active.pages]
    pages.splice(index + 1, 0, copy)
    await updateDoc({ ...active, pages, updatedAt: Date.now() })
    notify('Đã nhân bản trang.')
  }
  function togglePageSelection(pageId: string) {
    setSelectedPageIds(current => current.includes(pageId) ? current.filter(id => id !== pageId) : [...current, pageId])
  }
  async function removeSelectedPages() {
    if (!active || !selectedPageIds.length) return
    if (selectedPageIds.length >= active.pages.length) {
      if (!confirm('Đã chọn toàn bộ trang. Bạn có muốn xóa cả tài liệu này không?')) return
      await removeDoc()
      setSelectedPageIds([])
      return
    }
    if (!confirm(`Xóa ${selectedPageIds.length} trang đã chọn?`)) return
    await updateDoc({ ...active, pages: active.pages.filter(page => !selectedPageIds.includes(page.id)), updatedAt: Date.now() })
    setSelectedPageIds([])
    notify('Đã xóa các trang được chọn.')
  }

  async function unlock() {
    if (await checkPin(pinInput, pinRecordSaved())) { setLocked(false); setPinInput(''); if (cameraAlways) { setActive(null); beginScan() } }
    else { setPinInput(''); notify('Mã PIN chưa đúng.') }
  }
  async function setPin() {
    const pin = prompt(hasPin ? 'Nhập mã PIN mới (4-6 số):' : 'Đặt mã PIN khóa ứng dụng (4-6 số):')
    if (pin === null) return
    if (!validPin(pin.trim())) { notify('Mã PIN phải gồm 4-6 chữ số.'); return }
    const again = prompt('Nhập lại mã PIN để xác nhận:')
    if (again?.trim() !== pin.trim()) { notify('Hai lần nhập PIN không khớp.'); return }
    localStorage.setItem(PIN_KEY, await makePinRecord(pin.trim())); setHasPin(true)
    notify('Đã đặt khóa PIN. Lần mở ứng dụng sau sẽ hỏi PIN.')
  }
  async function removePin() {
    const pin = prompt('Nhập mã PIN hiện tại để bỏ khóa:')
    if (pin === null) return
    if (!(await checkPin(pin.trim(), pinRecordSaved()))) { notify('Mã PIN chưa đúng.'); return }
    localStorage.removeItem(PIN_KEY); setHasPin(false); notify('Đã bỏ khóa PIN.')
  }
  function toggleCameraAlways() {
    const next = !cameraAlways; setCameraAlways(next); localStorage.setItem('lescan-camera-always', next ? '1' : '0')
    notify(next ? 'Đã bật: mở ứng dụng là vào thẳng camera quét.' : 'Đã tắt mở thẳng camera khi khởi động.')
  }
  if (locked) return <div className="app-shell lock-screen"><div className="lock-box"><div className="brand-mark"><Lock size={24}/></div><h1>LeScan đang khóa</h1><p>Nhập mã PIN để mở ứng dụng.</p><input className="pin-input" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pinInput} onChange={e => setPinInput(e.target.value.replace(/\D/g, ''))} onKeyDown={e => { if (e.key === 'Enter') void unlock() }} placeholder="••••" aria-label="Mã PIN"/><button className="lock-open" disabled={!validPin(pinInput)} onClick={() => void unlock()}>Mở khóa</button>{toast && <div className="toast"><Check size={17}/>{toast}</div>}</div></div>
  return <div className="app-shell">
    <header className="topbar"><div className="brand"><div className="brand-mark"><ScanLine size={22}/></div><div><b>LeScan</b><small>Quét tài liệu thông minh</small></div></div><button className="icon-btn dark" aria-label="Cài đặt" onClick={() => setScreen('settings')}><Settings size={19}/></button></header>
    {screen === 'home' && <main className="home-camscanner">
      <div className="home-search"><Search size={20}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder='Tìm kiếm tài liệu, như "OCR"'/></div>
      <section className="home-tools home-tools-camscanner">
        <button onClick={() => { setActive(null); beginScan() }}><span className="tool-icon teal"><ScanLine size={29}/></span><b>Quét</b></button>
        <button onClick={() => setScreen('tools')}><span className="tool-icon coral"><FileText size={27}/></span><b>Công cụ PDF</b></button>
        <button onClick={() => importRef.current?.click()}><span className="tool-icon blue"><ImagePlus size={27}/></span><b>Nhập ảnh</b></button>
        <button onClick={() => importRef.current?.click()}><span className="tool-icon blue"><FolderInput size={27}/></span><b>Nhập tệp</b></button>
        <button onClick={() => setScreen('tools')}><span className="tool-icon teal"><Grid2X2 size={27}/></span><b>Thẻ ID</b></button>
        <button onClick={() => { const d=docs[0]; if(d){setActive(d);setScreen('editor')}else notify('Hãy nhập tài liệu trước.') }}><span className="tool-icon teal"><Languages size={27}/></span><b>Trích xuất văn bản</b></button>
        <button onClick={() => setScreen('tools')}><span className="tool-icon blue"><ImagePlus size={27}/></span><b>Tạo ảnh ID</b></button>
        <button onClick={() => setScreen('tools')}><span className="tool-icon green"><Grid2X2 size={27}/></span><b>Tất cả</b></button>
      </section>
      <div className="home-recent-heading"><h2>{query ? 'Kết quả tìm kiếm' : 'Gần đây'}</h2><button onClick={() => setScreen('files')}>Xem tất cả <ChevronLeft size={15}/></button></div>
      {filtered.length ? <div className="home-recent-list">{(query ? filtered : filtered.slice(0,5)).map(doc => <button className="home-document" key={doc.id} onClick={() => { setActive(doc); setScreen('editor') }}>
        {doc.pages[0]?.dataUrl ? <img className="home-doc-preview" src={doc.pages[0].dataUrl} alt=""/> : <span className="home-doc-preview home-doc-placeholder"><FileText size={30}/></span>}
        <span className="home-doc-info"><b>{doc.title}</b><small>{fmtDate(doc.updatedAt)} · {doc.pages.length} trang</small></span><ChevronLeft className="home-doc-chevron" size={19}/>
      </button>)}</div> : <div className="empty"><div className="empty-icon"><FolderOpen size={30}/></div><b>{query || selectedFolder ? 'Không tìm thấy tài liệu' : 'Chưa có tài liệu nào'}</b><p>{query || selectedFolder ? 'Thử từ khóa khác hoặc chọn thư mục khác.' : 'Bắt đầu bằng cách quét giấy tờ hoặc nhập ảnh, PDF.'}</p></div>}
      <div className="home-private"><ShieldCheck size={16}/><span>Lưu riêng tư trên iPhone · Không tải lên máy chủ</span></div>
      <input ref={importRef} type="file" accept="image/*,application/pdf,.pdf" multiple hidden onChange={e => pickFiles(e.target.files)}/>
    </main>}
    {screen === 'files' && <main className="content files-screen">
      {selectionMode ? <div className="selection-topbar"><button onClick={() => { setSelectedDocIds([]); setSelectionMode(false) }}>Hủy</button><b>Đã chọn {selectedDocIds.length}</b><button onClick={toggleSelectAll}>{selectedDocIds.length === filtered.length ? 'Bỏ chọn' : 'Chọn tất cả'}</button></div> : <div className="files-heading"><div><h1>Tập tin</h1><small>{filtered.length} tài liệu trên thiết bị</small></div><div className="files-heading-actions"><button className="text-action" onClick={() => { setSelectionMode(true); setSelectedDocIds([]) }}>Chọn</button><button className="icon-btn" onClick={() => importRef.current?.click()}><Plus/></button></div></div>}
      <div className="home-search"><Search size={20}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Tìm kiếm tài liệu"/></div>
      <div className="sort-row"><button className={onlyFavorites ? 'fav-filter active' : 'fav-filter'} onClick={() => setOnlyFavorites(!onlyFavorites)}><Star size={14}/> Yêu thích</button><span>Sắp xếp</span><select value={sortMode} onChange={e => setSortMode(e.target.value as typeof sortMode)} aria-label="Sắp xếp tài liệu"><option value="recent">Mới cập nhật</option><option value="name">Tên A–Z</option><option value="pages">Nhiều trang nhất</option></select></div>
      <div className="folder-strip-head"><span>Thư mục</span><button onClick={() => setShowFolderManager(true)}><FolderPlus size={15}/> Quản lý</button></div>
      <div className="folder-filter-strip" aria-label="Lọc theo thư mục">
        <button className={selectedFolder === null ? 'active' : ''} onClick={() => setSelectedFolder(null)}>Tất cả <small>{docs.length}</small></button>
        {folderNames.map(folder => <button key={folder} className={selectedFolder === folder ? 'active' : ''} onClick={() => setSelectedFolder(folder)}><FolderOpen size={14}/>{folder}<small>{docs.filter(doc => (doc.folder?.trim() || 'Chưa phân loại') === folder).length}</small></button>)}
      </div>
      {showFolderManager && <div className="bulk-more-backdrop" onClick={() => setShowFolderManager(false)}><section className="bulk-more-sheet folder-manager-sheet" onClick={e => e.stopPropagation()}><header><b>Quản lý thư mục</b><button onClick={() => setShowFolderManager(false)}><X/></button></header><p>Đổi tên hoặc xóa thư mục. Khi xóa, tài liệu được giữ nguyên và chuyển về “Chưa phân loại”.</p><div className="bulk-more-list">{folderNames.filter(folder => folder !== 'Chưa phân loại').map(folder => <div className="folder-manager-row" key={folder}><span><FolderOpen size={18}/><b>{folder}</b><small>{docs.filter(doc => doc.folder?.trim() === folder).length} tài liệu</small></span><button onClick={() => void renameFolder(folder)} aria-label={`Đổi tên ${folder}`}><Pencil size={16}/></button><button onClick={() => void deleteFolder(folder)} aria-label={`Xóa ${folder}`}><Trash2 size={16}/></button></div>)}</div><button className="folder-create-help" onClick={() => { setShowFolderManager(false); setSelectionMode(true); setSelectedDocIds([]); notify('Chọn tài liệu rồi dùng Di chuyển/Sao chép để tạo thư mục mới.') }}><FolderPlus size={17}/> Tạo thư mục bằng cách chuyển tài liệu đã chọn</button></section></div>}
      {filtered.length ? <div className="home-recent-list">{filtered.map(doc => <div className={`home-document file-select-row ${selectedDocIds.includes(doc.id) ? 'is-selected' : ''}`} key={doc.id} onPointerDown={() => startFileLongPress(doc.id)} onPointerUp={cancelFileLongPress} onPointerLeave={cancelFileLongPress} onPointerCancel={cancelFileLongPress} onContextMenu={e => e.preventDefault()} onClick={() => handleFileRowClick(doc)}>
        {doc.pages[0]?.dataUrl ? <img className="home-doc-preview" src={doc.pages[0].dataUrl} alt=""/> : <span className="home-doc-preview home-doc-placeholder"><FileText size={30}/></span>}
        <span className="home-doc-info"><b>{doc.title}</b><small>{doc.favorite ? '★ ' : ''}{fmtDate(doc.updatedAt)} · ▣ {doc.pages.length}{doc.folder ? ` · ${doc.folder}` : ''}{doc.tags?.length ? ` · #${doc.tags.join(' #')}` : ''}</small></span>
        {selectionMode && <span className={`file-select-check ${selectedDocIds.includes(doc.id) ? 'checked' : ''}`}>{selectedDocIds.includes(doc.id) ? <Check size={16}/> : null}</span>}
      </div>)}</div> : <div className="empty"><FolderOpen size={32}/><b>Chưa có tài liệu</b><p>Quét giấy hoặc nhập ảnh, PDF để bắt đầu.</p></div>}
      {selectionMode && <div className="file-selection-bar">
        <button onClick={shareSelectedDocs}><Upload/><span>Chia sẻ</span></button>
        <button onClick={() => setShowMoveCopy(true)}><Files/><span>Di chuyển/<br/>Sao chép</span></button>
        <button onClick={renameSelectedDocs}><Pencil/><span>Đổi tên</span></button>
        <button className="file-delete-action" onClick={removeSelectedDocs}><Trash2/><span>Xóa</span></button>
        <button onClick={() => setShowBulkMore(true)}><span className="dots">•••</span><span>Thêm</span></button>
      </div>}
      {showMoveCopy && <div className="bulk-more-backdrop" onClick={() => setShowMoveCopy(false)}><section className="bulk-more-sheet" onClick={e => e.stopPropagation()}><header><b>Di chuyển / Sao chép</b><button onClick={() => setShowMoveCopy(false)}><X/></button></header><div className="bulk-more-list"><button onClick={moveSelectedDocs}><FolderInput/>Di chuyển vào thư mục…</button><button onClick={copySelectedDocs}><Files/>Sao chép tài liệu đã chọn</button></div></section></div>}
      {showBulkMore && <div className="bulk-more-backdrop" onClick={() => setShowBulkMore(false)}><section className="bulk-more-sheet" onClick={e => e.stopPropagation()}><header><b>Thêm thao tác</b><button onClick={() => setShowBulkMore(false)}><X/></button></header><div className="bulk-more-list">
        <button onClick={saveSelectedImages}><Download/>Lưu ảnh các trang</button>
        <button onClick={shareSelectedDocs}><Upload/>Chia sẻ / Email / Gửi tới PC</button>
        <button onClick={printSelectedDocs}><FileText/>Xuất PDF để in</button>
        <button onClick={mergeSelectedDocs}><Merge/>Gộp thành một tài liệu</button><button onClick={tagSelectedDocs}><Files/>Gắn thẻ</button>
        <button onClick={toggleSelectedLock}><ShieldCheck/>{(docs.filter(d=>selectedDocIds.includes(d.id)).every(d=>d.locked)) ? 'Bỏ khóa tài liệu' : 'Khóa đánh dấu'}</button>
      </div><p>Chia sẻ sẽ mở bảng chia sẻ của iPhone nếu trình duyệt hỗ trợ. Fax và tải lên dịch vụ ngoài cần tích hợp riêng.</p></section></div>}
      <input ref={importRef} type="file" accept="image/*,application/pdf,.pdf" multiple hidden onChange={e => pickFiles(e.target.files)}/>
    </main>}
    {screen === 'tools' && <main className="content tools-screen">
      <div className="files-heading"><h1>Công cụ</h1><Search size={23}/></div>
      <section className="tools-section"><h2>Quét</h2><div className="tools-grid">
        <button onClick={() => { setActive(null); beginScan() }}><span className="tool-icon teal"><ScanLine/></span><b>Quét tài liệu</b></button>
        <button onClick={() => importRef.current?.click()}><span className="tool-icon teal"><ImagePlus/></span><b>Nhập ảnh</b></button>
        <button onClick={() => importRef.current?.click()}><span className="tool-icon blue"><FileText/></span><b>Nhập PDF</b></button>
        <button onClick={() => backup()}><span className="tool-icon green"><Upload/></span><b>Sao lưu</b></button>
      </div></section>
      <section className="tools-section"><h2>Xử lý tài liệu</h2><div className="tools-grid">
        <button onClick={() => { const d=docs[0]; if(d){setActive(d);setScreen('editor')}else notify('Hãy quét hoặc nhập tài liệu trước.') }}><span className="tool-icon blue"><Languages/></span><b>OCR văn bản</b></button>
        <button onClick={() => { const d=docs[0]; if(d){setActive(d);setScreen('editor')}else notify('Hãy tạo tài liệu trước.') }}><span className="tool-icon coral"><FileText/></span><b>Thành Word</b></button>
        <button onClick={() => { const d=docs[0]; if(d){setActive(d);setScreen('editor')}else notify('Hãy tạo tài liệu trước.') }}><span className="tool-icon green"><Download/></span><b>Xuất PDF</b></button>
        <button onClick={() => setScreen('settings')}><span className="tool-icon blue"><Settings/></span><b>Cài đặt</b></button>
      </div></section>
      <input ref={importRef} type="file" accept="image/*,application/pdf,.pdf" multiple hidden onChange={e => pickFiles(e.target.files)}/>
    </main>}
    {screen === 'me' && <main className="content me-screen">
      <h1>Tôi</h1><div className="setting-card"><div className="setting-icon"><ShieldCheck/></div><div><b>Dữ liệu riêng tư</b><p>Tài liệu được lưu trên iPhone của bạn, không tải lên máy chủ.</p></div></div>
      <button className="setting-row" onClick={backup}><Download/><span><b>Sao lưu tài liệu</b><small>Xuất thư viện thành tệp JSON</small></span><ChevronLeft/></button>
      <button className="setting-row" onClick={() => backupRef.current?.click()}><Upload/><span><b>Khôi phục tài liệu</b><small>Nhập tệp sao lưu LeScan</small></span><ChevronLeft/></button>
      <button className="setting-row" onClick={() => setScreen('settings')}><Settings/><span><b>Cài đặt</b><small>Thiết lập ứng dụng</small></span><ChevronLeft/></button>
      {trashDocs.length > 0 && <section className="trash-box"><h2><Trash size={16}/> Thùng rác ({trashDocs.length})</h2>{trashDocs.map(doc => <div className="trash-row" key={doc.id}><span><b>{doc.title}</b><small>{doc.pages.length} trang</small></span><button onClick={() => void restoreTrash(doc)}>Khôi phục</button></div>)}<button className="trash-purge" onClick={purgeTrash}>Xóa vĩnh viễn tất cả</button></section>}
      <div className="version">LeScan {APP_VERSION}{storageInfo ? ` · ${storageInfo}` : ''}</div>
      <input ref={backupRef} hidden type="file" accept="application/json,.json" onChange={e => restore(e.target.files?.[0])}/>
    </main>}
    {screen === 'camera' && <main className="camera-screen"><div className="screen-head"><button className="icon-btn" onClick={() => { if (scanSession.length && !confirm('Bỏ các trang vừa quét?')) return; setScanSession([]); setScreen('home') }}><X/></button><div><b>Quét tài liệu</b><small>Đặt giấy trong khung hình</small></div><button className="icon-btn" aria-label="Đèn flash" onClick={toggleTorch}><Flashlight size={18}/></button><span className="live-dot"/></div><div className="camera-stage">{cameraError ? <div className="camera-fallback"><Camera size={42}/><p>{cameraError}</p><button className="outline-btn" onClick={() => void startCamera()}>Thử mở camera lại</button><button className="outline-btn" onClick={() => importRef.current?.click()}>Chọn ảnh từ thư viện</button></div> : <><video ref={videoRef} playsInline muted/><div className="scan-frame"><i/><i/><i/><i/></div><div className="camera-hint">Căn chỉnh tài liệu trong khung</div></>}{scanSession.length > 0 && <div className="scan-session-thumb"><img src={scanSession[scanSession.length - 1].source} alt={'Trang vừa quét ' + scanSession.length}/><span>{scanSession.length}</span></div>}<input ref={importRef} type="file" accept="image/*,application/pdf,.pdf" multiple hidden onChange={e => pickFiles(e.target.files)}/></div><div className="camera-controls"><div className="filter-row">{(['original','document','enhance','lighten','gray','bw'] as ScanFilter[]).map(f => <button key={f} className={filter===f?'selected':''} onClick={() => { setFilter(f); localStorage.setItem('lescan-scan-filter', f) }}>{({original:'Màu',document:'Tài liệu',enhance:'Rõ nét',lighten:'Sáng',gray:'Xám',bw:'Trắng đen'})[f]}</button>)}</div><div className="shutter-row"><button className="gallery-btn" onClick={() => importRef.current?.click()}><ImagePlus/></button><button className="shutter" disabled={!!cameraError || busy} onClick={capture}><span/></button><button className="scan-done-btn" disabled={!scanSession.length || busy} onClick={finishScanSession}>Xong</button></div><p>{busy ? 'Đang xử lý toàn bộ tài liệu…' : autoCapture && autoStatus ? autoStatus : scanSession.length ? 'Đã quét ' + scanSession.length + ' trang · Tiếp tục chụp hoặc nhấn Xong' : 'Chụp trang đầu tiên để bắt đầu'}</p><button className={autoCapture ? 'auto-capture-btn on' : 'auto-capture-btn'} onClick={() => { const next = !autoCapture; setAutoCapture(next); localStorage.setItem('lescan-auto-capture', next ? '1' : '0') }}><Zap size={13}/> Tự động chụp khi giấy ổn định: {autoCapture ? 'Bật' : 'Tắt'}</button></div></main>}
    {screen === 'crop' && pendingSource && <main className="crop-screen"><div className="crop-head"><button className="icon-btn" onClick={() => { setPendingSource(null); if (recropPageId) { setRecropPageId(null); setScreen('batch') } else setScreen(active ? 'camera' : 'home') }}><X/></button><div><b>Điều chỉnh mép giấy</b><small>Kéo bốn điểm vào đúng góc tài liệu</small></div><span className="crop-step">4 GÓC</span></div><div className="crop-workspace"><div className="crop-image-wrap" style={{aspectRatio:`${cropSize.w}/${cropSize.h}`}}><img src={pendingSource} alt="Ảnh cần cắt"/><svg ref={cropSvgRef} viewBox="0 0 1000 1000" preserveAspectRatio="none" onPointerMove={moveCropPoint} onPointerUp={() => setDragging(null)} onPointerCancel={() => setDragging(null)}><polygon points={corners.map(p=>`${p.x},${p.y}`).join(' ')} /><rect x="0" y="0" width="1000" height="1000" fill="transparent" onPointerDown={() => setDragging(null)}/>{corners.map((p,i)=><g key={i} onPointerDown={e=>{e.stopPropagation(); cropSvgRef.current?.setPointerCapture(e.pointerId); setDragging(i)}}><circle cx={p.x} cy={p.y} r="34" className="crop-handle-hit"/><circle cx={p.x} cy={p.y} r="13" className="crop-handle"/><text x={p.x} y={p.y+4} textAnchor="middle">{i+1}</text></g>)}</svg></div></div><div className="crop-footer"><p>{detecting ? 'LeScan đang tự động tìm bốn góc của tờ giấy…' : 'Bạn có thể kéo chỉnh bốn góc và lưu ngay; nhận diện tự động chạy nền. Nếu chưa khớp, hãy thử tìm lại.'}</p><button className="crop-redetect" disabled={detecting || busy} onClick={() => findCorners(pendingSource)}><ScanLine size={16}/>{detecting ? 'Đang nhận diện…' : 'Tự động tìm mép giấy'}</button><button className="crop-confirm" disabled={busy} onClick={confirmCrop}><Check size={18}/> Cắt và lưu tài liệu</button></div></main>}
    {screen === 'batch' && active && <main className="content batch-screen">
      <div className="batch-header"><button className="icon-btn" onClick={() => { setSelectedPageIds([]); setScreen('editor') }}><X/></button><div><b>Quản lý trang</b><small>{selectedPageIds.length ? `Đã chọn ${selectedPageIds.length}/${active.pages.length} trang` : `${active.pages.length} trang trong tài liệu`}</small></div><button className="batch-done" onClick={() => { setSelectedPageIds(active.pages.map(page => page.id)) }}>Chọn tất cả</button></div>
      <div className="batch-summary"><b>{active.title}</b><span>Kéo thứ tự bằng các nút mũi tên. Có thể xóa trang chưa đạt.</span></div>
      <div className="batch-pages" onPointerMove={handlePagePointerMove} onPointerUp={() => setDraggingPageId(null)} onPointerCancel={() => setDraggingPageId(null)}>{active.pages.map((page,i)=><article data-page-id={page.id} className={`batch-page ${selectedPageIds.includes(page.id) ? 'page-selected' : ''} ${draggingPageId === page.id ? 'page-dragging' : ''}`} key={page.id} onContextMenu={e => { e.preventDefault(); togglePageSelection(page.id) }}>
        <button className={`page-select-toggle ${selectedPageIds.includes(page.id) ? 'checked' : ''}`} onClick={() => togglePageSelection(page.id)} aria-label={selectedPageIds.includes(page.id) ? 'Bỏ chọn trang' : 'Chọn trang'}>{selectedPageIds.includes(page.id) ? <Check size={16}/> : <span/>}</button><img src={page.dataUrl} alt={'Trang '+(i+1)}/>
        <div className="batch-page-info"><div className="batch-page-title"><button className="page-drag-handle" aria-label="Giữ để kéo sắp xếp trang" onPointerDown={e => { e.preventDefault(); setDraggingPageId(page.id) }} onPointerUp={() => setDraggingPageId(null)} onPointerCancel={() => setDraggingPageId(null)}><GripVertical size={18}/></button><b>Trang {i+1}</b></div><small>{page.fallback ? 'Ảnh gốc chưa cắt mép — bấm Cắt lại' : page.text?.trim()?'Đã nhận dạng văn bản':'Ảnh đã được lưu'}</small>
          <div className="batch-page-actions"><button disabled={i===0} onClick={() => { const pages=[...active.pages]; [pages[i-1],pages[i]]=[pages[i],pages[i-1]]; void updateDoc({...active,pages,updatedAt:Date.now()}) }}><ChevronLeft size={15}/> Lên</button><button disabled={i===active.pages.length-1} onClick={() => { const pages=[...active.pages]; [pages[i+1],pages[i]]=[pages[i],pages[i+1]]; void updateDoc({...active,pages,updatedAt:Date.now()}) }}>Xuống <ChevronLeft size={15} style={{transform:'rotate(180deg)'}}/></button><button onClick={() => { setRecropPageId(page.id); void addImage(page.dataUrl) }}><Crop size={14}/> Cắt lại</button><button onClick={() => void rotatePage(page.id)}><RotateCw size={14}/> Xoay</button><button onClick={() => void duplicatePage(page.id)}><Copy size={14}/> Nhân bản</button><button className="batch-delete" onClick={() => removePage(page.id)}><Trash2 size={14}/> Xóa</button></div>
        </div>
      </article>)}</div>
      <div className="batch-footer">{selectedPageIds.length > 0 ? <><button className="batch-add" onClick={() => setSelectedPageIds([])}>Bỏ chọn</button><button className="batch-add" onClick={extractSelectedPages}>Tách {selectedPageIds.length} trang thành tài liệu mới</button><button className="batch-finish batch-delete-selected" onClick={removeSelectedPages}><Trash2 size={18}/> Xóa {selectedPageIds.length} trang</button></> : <><button className="batch-add" onClick={() => beginScan()}><Camera size={18}/> Quét trang tiếp theo</button><button className="batch-finish" onClick={() => { setScreen('editor') }}><Check size={18}/> Hoàn tất tài liệu · {active.pages.length} trang</button></>}</div>
    </main>}
    {screen === 'editor' && active && <main className="content editor-content"><div className="editor-head"><button className="back-btn" onClick={() => setScreen('home')}><ChevronLeft/> Tài liệu</button><span className="editor-head-actions"><button className="icon-btn" aria-label="Yêu thích" onClick={() => updateDoc({ ...active, favorite: !active.favorite, updatedAt: Date.now() })}><Star size={18} fill={active.favorite ? '#e8a13a' : 'none'} color={active.favorite ? '#e8a13a' : undefined}/></button><button className="icon-btn" onClick={removeDoc}><Trash2 size={18}/></button></span></div><input className="title-input" value={active.title} onChange={e => updateDoc({ ...active, title: e.target.value, updatedAt: Date.now() })}/><div className="editor-sub">{active.pages.length} trang · Cập nhật {fmtDate(active.updatedAt)}</div><div className="editor-actions"><button onClick={() => beginScan()}><Camera size={18}/> Thêm trang</button><button className="export-btn" disabled={busy} onClick={exportPdf}><Download size={18}/> Xuất PDF</button><button className="word-export-btn" disabled={busy} onClick={exportWord}><FileText size={18}/> Xuất Word</button><button onClick={() => setScreen('batch')}><Files size={18}/> Quản lý trang</button><button disabled={busy} onClick={runOcrAll}><Languages size={18}/> OCR tất cả trang</button><label className="pdf-quality">PDF<select value={pdfQuality} onChange={e => { const v = e.target.value as PdfQuality; setPdfQuality(v); localStorage.setItem('lescan-pdf-quality', v) }} aria-label="Chất lượng PDF"><option value="original">Gốc</option><option value="light">Nhẹ</option></select></label></div><div className="page-grid">{active.pages.map((page, i) => <div className="page-card" key={page.id}><button className="page-preview-btn" onClick={() => setPreviewPage(i)} aria-label={`Xem lớn trang ${i+1}`}><img src={page.dataUrl} alt={`Trang ${i+1}`}/></button><div className="page-meta"><b>Trang {i+1}</b><button onClick={() => removePage(page.id)} aria-label="Xóa trang"><Trash2 size={16}/></button></div><div className="page-tools"><button onClick={() => runOcr(page)}><Languages size={15}/> OCR</button><button onClick={() => { fetch(page.dataUrl).then(r => r.blob()).then(blob => downloadBlob(blob, `page-${i+1}.jpg`)); notify('Đang xuất ảnh JPG.') }}><Download size={15}/> Ảnh</button></div>{page.text && <details className="ocr-result"><summary>Văn bản nhận dạng</summary><p>{page.text}</p><button className="copy-ocr" onClick={() => navigator.clipboard?.writeText(page.text || '').then(() => notify('Đã chép văn bản OCR.')).catch(() => notify('Không chép được văn bản.'))}>Chép văn bản</button></details>}</div>)}</div><div className="local-tip"><ShieldCheck size={17}/> Tài liệu chỉ lưu trong bộ nhớ trình duyệt trên thiết bị này.</div></main>}
    {previewPage !== null && active?.pages[previewPage] && <div className="page-preview-modal" role="dialog" aria-modal="true" aria-label={`Trang ${previewPage+1}`}><header><button onClick={() => setPreviewPage(null)} aria-label="Đóng"><X/></button><b>Trang {previewPage+1}/{active.pages.length}</b><span/></header><img src={active.pages[previewPage].dataUrl} alt={`Trang ${previewPage+1}`}/><footer><button disabled={previewPage===0} onClick={() => setPreviewPage(previewPage-1)}>Trang trước</button><button disabled={previewPage>=active.pages.length-1} onClick={() => setPreviewPage(previewPage+1)}>Trang sau</button></footer></div>}
    {screen === 'settings' && <main className="content settings-content"><div className="editor-head"><button className="back-btn" onClick={() => setScreen('home')}><ChevronLeft/> Trở về</button></div><span className="eyebrow">THIẾT LẬP</span><h1>Cài đặt<br/><em>LeScan</em></h1><div className="setting-card"><div className="setting-icon"><ShieldCheck/></div><div><b>Dữ liệu riêng tư</b><p>LeScan lưu tài liệu trong IndexedDB trên thiết bị. Không có tài khoản hoặc máy chủ dữ liệu.</p></div></div><button className="setting-row" onClick={backup}><Download/><span><b>Sao lưu tài liệu</b><small>Xuất toàn bộ thư viện thành tệp JSON</small></span><ChevronLeft/></button><button className="setting-row" onClick={() => backupRef.current?.click()}><Upload/><span><b>Khôi phục tài liệu</b><small>Nhập tệp sao lưu LeScan</small></span><ChevronLeft/></button><button className="setting-row" onClick={toggleCameraAlways}><Camera/><span><b>Luôn dùng camera khi mở ứng dụng</b><small>{cameraAlways ? 'Đang bật: mở LeScan là vào thẳng màn quét' : 'Đang tắt'} · Quyền camera: {cameraGranted ? 'đã được cho phép' : 'chưa ghi nhận'} — Safari hỏi một lần, chọn Cho phép để lần sau tự mở</small></span><ChevronLeft/></button>
      <button className="setting-row" onClick={() => { const next = !autoCapture; setAutoCapture(next); localStorage.setItem('lescan-auto-capture', next ? '1' : '0') }}><Zap/><span><b>Tự động chụp khi giấy ổn định</b><small>{autoCapture ? 'Đang bật' : 'Đang tắt'}: giữ yên khoảng 2 giây là tự chụp, đổi trang mới chụp tiếp</small></span><ChevronLeft/></button>
      <button className="setting-row" onClick={() => void setPin()}><Lock/><span><b>{hasPin ? 'Đổi mã PIN khóa ứng dụng' : 'Đặt mã PIN khóa ứng dụng'}</b><small>Khóa màn hình LeScan bằng PIN 4-6 số (khóa giao diện, dữ liệu vẫn nằm trên máy)</small></span><ChevronLeft/></button>
      {hasPin && <><button className="setting-row" onClick={() => { stopCamera(); setLocked(true); setScreen('home') }}><Lock/><span><b>Khóa ngay</b><small>Khóa LeScan ngay lập tức</small></span><ChevronLeft/></button>
      <button className="setting-row" onClick={() => void removePin()}><X/><span><b>Bỏ khóa PIN</b><small>Cần nhập PIN hiện tại</small></span><ChevronLeft/></button></>}
      <input ref={backupRef} hidden type="file" accept="application/json,.json" onChange={e => restore(e.target.files?.[0])}/><div className="version">LeScan {APP_VERSION}{storageInfo ? ` · ${storageInfo}` : ''}</div></main>}
    {toast && <div className="toast"><Check size={17}/>{toast}</div>}
    {busy && <div className="busy-indicator"><RefreshCw size={16}/> Đang xử lý...</div>}
    <nav className="bottom-nav bottom-nav-five">
      <button className={screen==='home'?'active':''} onClick={() => setScreen('home')}><HomeIcon/><span>Trang chủ</span></button>
      <button className={screen==='files'?'active':''} onClick={() => setScreen('files')}><FolderOpen/><span>Tập tin</span></button>
      <button className="nav-scan" onClick={() => { setActive(null); beginScan() }}><span><Camera/></span><small>Quét</small></button>
      <button className={screen==='tools'?'active':''} onClick={() => setScreen('tools')}><Grid2X2/><span>Công cụ</span></button>
      <button className={screen==='me' || screen==='settings'?'active':''} onClick={() => setScreen('me')}><UserRound/><span>Tôi</span></button>
    </nav>
  </div>
}