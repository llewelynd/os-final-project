// Run with: node tests/pagereplacement.test.js
const assert = require('assert');
const PR = require('../js/pagereplacement.js');

// Classic textbook reference string, 3 frames: FIFO 15, LRU 12, OPT 9 faults.
const R = [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1];
assert.strictEqual(PR.fifo(R, 3).faults, 15);
assert.strictEqual(PR.lru(R, 3).faults, 12);
assert.strictEqual(PR.optimal(R, 3).faults, 9);

// Belady's anomaly: FIFO gets worse with more frames (9 faults at 3, 10 at 4).
const B = [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5];
assert.strictEqual(PR.fifo(B, 3).faults, 9);
assert.strictEqual(PR.fifo(B, 4).faults, 10);
assert.strictEqual(PR.lru(B, 3).faults, 10);
assert.strictEqual(PR.optimal(B, 3).faults, 7);

// Step detail: FIFO on the textbook string, first replacement happens at the 4th reference.
let o = PR.fifo(R, 3);
assert.deepStrictEqual(o.steps[2].frames, [7, 0, 1]);
assert.strictEqual(o.steps[3].replaced, 7);
assert.deepStrictEqual(o.steps[3].frames, [2, 0, 1]);
assert.strictEqual(o.steps[4].hit, true);
assert.strictEqual(o.hits + o.faults, R.length);
assert.ok(Math.abs(o.faultRatio - 0.75) < 1e-9);

// LRU keeps a recently-hit page: 1,2,1,3 with 2 frames evicts 2, not 1.
o = PR.lru([1, 2, 1, 3], 2);
assert.strictEqual(o.steps[3].replaced, 2);

// Edge cases: single frame, repeated page, run() dispatch and bad name.
assert.strictEqual(PR.fifo([1, 1, 1], 1).faults, 1);
assert.strictEqual(PR.run('OPT', R, 3).faults, 9);
assert.throws(() => PR.run('NOPE', R, 3));
console.log('Legacy page replacement assertions passed.');

const { test } = require('node:test');
const refs13 = [7,0,1,2,0,3,0,4,2,3,0,3,2];
for(const [name,frames,flags,victims,hits] of [
  ['FIFO','7-- 70- 701 201 201 231 230 430 420 423 023 023 023','FFFFHFFFFFFHH','---7-012304--',3],
  ['LRU', '7-- 70- 701 201 201 203 203 403 402 432 032 032 032','FFFFHFHFFFFHH','---7-1-2304--',4],
  ['OPT', '7-- 70- 701 201 201 203 203 243 243 243 203 203 203','FFFFHFHFHHFHH','---7-1-0--4--',6]
]){
  test(name+' independent 13-reference trace',()=>{
    const out=PR.run(name,refs13,3);
    assert.strictEqual(out.steps.map(st=>st.frames.map(n=>n??'-').join('')).join(' '),frames);
    assert.strictEqual(out.steps.map(st=>st.hit?'H':'F').join(''),flags);
    assert.strictEqual(out.steps.map(st=>st.replaced??'-').join(''),victims);
    assert.deepStrictEqual([out.hits,out.faults,out.hitRatio,out.faultRatio],[hits,13-hits,hits/13,(13-hits)/13]);
  });
}
test('invalid pages, references and frame counts fail at every API',()=>{
  for(const fn of [PR.fifo,PR.lru,PR.optimal]){
    for(const refs of [null,[],Array(101).fill(1),[NaN],[-1],['text'],[1.5],[2**53],Array(1)]) assert.throws(()=>fn(refs,3),RangeError);
    for(const frames of [0,11,-1,2.5,NaN,'3',Infinity]) assert.throws(()=>fn([1],frames),RangeError);
  }
});
test('single page, one frame, spare capacity, 100 references, maximum safe page',()=>{
  for(const algo of ['FIFO','LRU','OPT']){
    for(const [refs,n,faults] of [[[Number.MAX_SAFE_INTEGER],1,1],[[1,1,2,2,1],1,3],[[1,2,3],10,3],[Array(100).fill(3),10,1]]){
      const out=PR.run(algo,refs,n);assert.strictEqual(out.faults,faults);assert.strictEqual(out.steps.length,refs.length);
    }
  }
});
test('OPT breaks never-used-again ties by lowest frame index',()=>{
  assert.deepStrictEqual(PR.optimal([1,2,3,4],2).steps.map(st=>st.replaced),[null,null,1,3]);
});
