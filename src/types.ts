export type OcrLine = { text: string; x: number; y: number; width?: number; height: number; paragraphIndex?: number; blockIndex?: number }
export type ScanPage = { id: string; dataUrl: string; createdAt: number; filter: ScanFilter; fallback?: boolean; text?: string; ocrLines?: OcrLine[] }
export type ScanFilter = 'original' | 'document' | 'gray' | 'bw' | 'enhance' | 'lighten'
export type ScanDocument = { id: string; title: string; pages: ScanPage[]; createdAt: number; updatedAt: number; tags?: string[]; locked?: boolean; folder?: string; favorite?: boolean; deletedAt?: number }