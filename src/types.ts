export type ScanPage = { id: string; dataUrl: string; createdAt: number; filter: ScanFilter; text?: string }
export type ScanFilter = 'original' | 'document' | 'gray' | 'bw'
export type ScanDocument = { id: string; title: string; pages: ScanPage[]; createdAt: number; updatedAt: number }