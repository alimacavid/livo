import test from 'node:test';
import assert from 'node:assert/strict';
import {validTrainingDate,trainingDateError} from '../src/lib/admin/roster-model.ts';
test('training dates require a real ISO calendar date',()=>{
 for(const value of ['2026-12-03','2024-02-29','2026-01-01'])assert(validTrainingDate(value));
 for(const value of [null,undefined,'','12/03/2026','2026-02-29','2026-02-30','2026-13-01','2026-12-03T00:00:00Z'])assert(!validTrainingDate(value));
});
test('every ticked skill requires a real date between 2020-01-01 and Vancouver today',()=>{
 const today='2026-12-03';
 assert.match(trainingDateError('',today),/required/);
 assert.match(trainingDateError(null,today),/required/);
 for(const value of ['2026-02-30','2026-12','junk','2026-13-03'])assert.match(trainingDateError(value,today),/complete, real/);
 assert.match(trainingDateError('2019-12-31',today),/before 2020-01-01/);
 assert.match(trainingDateError('2026-12-04',today),/future/);
 for(const value of ['2020-01-01','2024-02-29',today])assert.equal(trainingDateError(value,today),'');
});
