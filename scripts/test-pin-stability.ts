import assert from 'node:assert'
import { validPin, makePinRecord, checkPin } from '../src/lib/pin.ts'
import { frameDiff, STABLE_DIFF, MOTION_DIFF } from '../src/lib/stability.ts'

assert.equal(validPin('1234'), true)
assert.equal(validPin('123456'), true)
assert.equal(validPin('123'), false)
assert.equal(validPin('1234567'), false)
assert.equal(validPin('12a4'), false)
const record = await makePinRecord('2468')
assert.ok(!record.includes('2468'), 'không lưu PIN gốc')
assert.equal(await checkPin('2468', record), true)
assert.equal(await checkPin('2469', record), false)
assert.equal(await checkPin('2468', null), false)
assert.equal(await checkPin('2468', 'hong'), false)

const a = new Uint8Array([100, 100, 100, 100])
assert.equal(frameDiff(a, new Uint8Array([101, 100, 102, 100])), 0.75)
assert.ok(frameDiff(a, new Uint8Array([101, 100, 102, 100])) < STABLE_DIFF)
assert.ok(frameDiff(a, new Uint8Array([200, 20, 200, 20])) > MOTION_DIFF)
assert.equal(frameDiff(null, a), Infinity)
console.log('test-pin-stability: đạt')
