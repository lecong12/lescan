import { openDB } from 'idb'
import type { ScanDocument } from '../types'

const DB_NAME = 'lescan-local'
const DB_VERSION = 1
const database = openDB(DB_NAME, DB_VERSION, {
  upgrade(db) { if (!db.objectStoreNames.contains('documents')) db.createObjectStore('documents', { keyPath: 'id' }) }
})

export async function getDocuments(): Promise<ScanDocument[]> {
  const db = await database
  return (await db.getAll('documents')).sort((a, b) => b.updatedAt - a.updatedAt)
}
export async function saveDocument(doc: ScanDocument): Promise<void> {
  const db = await database
  await db.put('documents', doc)
}
export async function deleteDocument(id: string): Promise<void> {
  const db = await database
  await db.delete('documents', id)
}
export async function exportBackup(): Promise<Blob> {
  const docs = await getDocuments()
  return new Blob([JSON.stringify({ app: 'LeScan', version: 1, exportedAt: new Date().toISOString(), documents: docs })], { type: 'application/json' })
}
export async function importBackup(file: File): Promise<number> {
  const parsed = JSON.parse(await file.text()) as { app?: string; documents?: ScanDocument[] }
  if (parsed.app !== 'LeScan' || !Array.isArray(parsed.documents)) throw new Error('Tệp sao lưu không hợp lệ.')
  for (const doc of parsed.documents) await saveDocument(doc)
  return parsed.documents.length
}
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist()
  } catch { /* Browser may deny persistent storage; backups remain available. */ }
  return false
}
