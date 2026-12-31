import assert from 'node:assert'
import { stripDiacritics, lightSize } from '../src/lib/pdfText.ts'
assert.equal(stripDiacritics('Họ Lê Công đồng'), 'Ho Le Cong dong')
assert.deepEqual(lightSize(3200, 2400), { width: 1600, height: 1200 })
assert.deepEqual(lightSize(800, 600), { width: 800, height: 600 })
console.log('test-pdf: ok')
