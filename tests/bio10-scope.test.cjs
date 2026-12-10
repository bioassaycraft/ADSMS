const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('研发分析平台_产品原型_BIO-10.html', 'utf8');
function section(start, end) {
  const a = html.indexOf(start), b = html.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `missing ${start}`);
  return html.slice(a, b);
}
function setup() {
  const c = vm.createContext({
    receiveDate: '2026-12-09', cardDate: '2026-12-09', cardMode: '实际',
    selected: new Set(), render() {}, showToast() {},
    reservations: [
      {id:'A',date:'2026-12-09',actual:2,received:0,status:'待反馈'},
      {id:'B',date:'2026-12-10',actual:1,received:0,status:'待反馈'},
    ],
    samples: [{ctrl:'A',id:'S01',items:'SEC',received:false},{ctrl:'B',id:'S01',items:'SEC',received:false}],
    visible: ['A'],
    document: {querySelectorAll() { return c.visible.map(value=>({value,closest(){return {hidden:false}}})); }},
    statusRecv: ()=>'待收样', copyText(s) {c.copied=s;},
  });
  vm.runInContext(section('function setReceiveDate(', 'function setReceipt('), c);
  vm.runInContext(section('function batchReceive()', '\n'), c);
  vm.runInContext(section('function cardRows(', 'V.cards='), c);
  return c;
}
test('切日清空选择，旧日期不能误收', () => {
  const c=setup(); c.selected.add('A'); c.setReceiveDate('2026-12-10');
  assert.equal(c.selected.size,0); c.selected.add('A'); c.batchReceive();
  assert.equal(c.reservations[0].received,0); assert.equal(c.samples[0].received,false);
});
test('筛选范围变化时整批拒绝，范围内样品不受影响', () => {
  const c=setup(); c.selected.add('A'); c.visible=[]; c.batchReceive();
  assert.equal(c.reservations[0].received,0); assert.equal(c.samples[0].received,false);
  c.visible=['A']; c.selected.add('A'); c.batchReceive();
  assert.equal(c.reservations[0].received,2); assert.equal(c.samples[0].received,true);
  assert.equal(c.reservations[1].received,0); assert.equal(c.samples[1].received,false);
});
test('卡片行与日期一致', () => {
  const c=setup(), def={rows:[['A','下游',[1]],['B','下游',[2]]],cols:['SEC']};
  assert.deepEqual(Array.from(c.cardRows(def),r=>r[0]),['A']);
  c.cardDate='2026-12-10'; assert.deepEqual(Array.from(c.cardRows(def),r=>r[0]),['B']);
  c.cardDate='2026-12-11'; assert.equal(c.cardRows(def).length,0);
});

function quantitySetup() {
  const c=vm.createContext({classifyItem: name=>/HCP/.test(name)?'生化':'理化'});
  vm.runInContext(section('function quantityItems(', 'function editQuantities('),c);
  return c;
}
test('修改受控号需求仅更新该对象并留存前后值',()=>{
  const c=quantitySetup();
  const a={items:'2-SEC ×3 / HCP ×2',plan:5,actual:4,received:2};
  const b={items:'2-SEC ×1',plan:1,actual:1,received:0};
  const items=c.quantityItems(a);
  c.applyQuantityChanges(a,0,[[items[0].id,'5']],{name:'8-RP',group:'理化',quantity:'2'});
  assert.equal(a.items,'2-SEC ×5 / HCP ×2 / 8-RP ×2');
  assert.deepEqual([a.plan,a.actual,a.received],[5,4,2]);
  assert.equal(a.quantityHistory[0].before,'2-SEC ×3 / HCP ×2');
  assert.equal(b.items,'2-SEC ×1');
});
test('无效数量、重复检项及旧版本不能部分写入',()=>{
  const c=quantitySetup(),r={items:'2-SEC ×3 / HCP ×2'};
  const items=c.quantityItems(r);
  assert.throws(()=>c.applyQuantityChanges(r,0,[[items[0].id,'4'],[items[1].id,'-1']],null));
  assert.equal(r.items,'2-SEC ×3 / HCP ×2');
  assert.throws(()=>c.applyQuantityChanges(r,0,[],{name:'2-SEC',group:'理化',quantity:'1'}));
  c.applyQuantityChanges(r,0,[[items[0].id,'4']],null);
  assert.throws(()=>c.applyQuantityChanges(r,0,[[items[1].id,'6']],null));
  assert.equal(r.items,'2-SEC ×4 / HCP ×2');
});
test('检项搜索支持代码、名称、别名及大小写',()=>{
  const c=vm.createContext({});
  vm.runInContext(section('function filterQuantityOptions(', 'function setupQuantityCombo('),c);
  const catalog=[['2','SEC','纯度、SEC-HPLC'],['8','RP','RP-HPLC'],['21','吐温80','PS80']];
  for(const [query,code] of [['2','2'],['sec','2'],['纯度','2'],['ps80','21'],['ＲＰ','8']]) {
    assert.equal(c.filterQuantityOptions(catalog,query)[0][0],code);
  }
  assert.equal(c.filterQuantityOptions(catalog,'不存在').length,0);
  assert.equal(c.filterQuantityOptions(catalog,'').length,3);
});
