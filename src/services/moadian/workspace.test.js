import test from 'node:test';
import assert from 'node:assert/strict';
import { listOptions, listPipeline } from './workspace.js';
import { hasPermission, permissions } from '../../rbac.js';

test('workspace filter normalizes Persian dates and escapes literal queries', () => {
  const options = listOptions({ q:'  ۱۲.*  ', from:'۱۴۰۵/۰۱/۰۲', to:'1405-06-31', page:'3' });
  assert.equal(options.from,'1405-01-02');
  const stages = listPipeline('123', options, 'bills','submissions');
  assert.equal(stages[0].$match.companyId,'123');
  assert.equal(stages[2].$lookup.pipeline[0].$match.companyId,'123');
  const query = stages.at(-2).$match.$or[0].number.$regex;
  assert.equal(new RegExp(query).test('12abc'),false);
  assert.equal(new RegExp(query).test('12.*'),true);
  assert.equal(stages.at(-1).$facet.rows[1].$skip,40);
});
test('reject invalid paging, untrusted filters and reversed dates', () => {
  for (const bad of [{from:'1405-14-01'},{page:'-2'},{page:'0'},{status:'$ne'},
    {q:{$ne:''}},{q:'a'.repeat(101)},{from:'1405-05-01',to:'1405-01-01'}])
    assert.equal(listOptions(bad),null);
});
test('queue excludes external and invalid bills, history requires recorded attempts', () => {
  const build = params => listPipeline('1',listOptions(params),'bills','submissions');
  assert.equal(build({status:'numbered'}).at(-2).$match.state,'numbered');
  const queue = build({status:'draft'});
  assert.equal(queue.at(-2).$match.state,'draft');
  assert.deepEqual(queue.at(-3).$set.state.$switch.branches.map(b=>b.then).slice(1),['sepidar','cancelled','numbered']);
  assert.deepEqual(build({history:'1'}).at(-2).$match['attempt._id'],{$exists:true});
});
test('only explicit grants on an active role enable tax operations', () => {
  const reader = { code:'accountant', isActive:true, permissions:['tax.read'] };
  assert.equal(hasPermission([reader],permissions.taxRead),true);
  for (const key of ['taxBatch','taxCreate','taxUpdate','taxProducts']) {
    assert.equal(hasPermission([reader],permissions[key]),false);
    assert.equal(hasPermission([{...reader,permissions:[permissions[key]]}],permissions[key]),true);
  }
  assert.equal(hasPermission([{...reader,isActive:false}],permissions.taxRead),false);
});
