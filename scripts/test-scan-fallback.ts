import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
assert.ok(!app.includes('Trang chưa được lưu'), 'không được hủy trang khi thiếu 4 góc')
assert.ok(app.includes('fallbackPages++'), 'phải đếm trang dự phòng')
assert.ok(app.includes('dataUrl = await processImage(item.source, item.filter)'), 'phải lưu ảnh gốc dự phòng')
console.log('scan fallback tests passed')
