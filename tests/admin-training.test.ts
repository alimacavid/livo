import test from 'node:test';
import assert from 'node:assert/strict';
import {validTrainingDate} from '../src/lib/admin/roster-model.ts';
test('training dates require a real ISO calendar date',()=>{
 for(const value of ['2026-12-03','2024-02-29','2026-01-01'])assert(validTrainingDate(value));
 for(const value of [null,undefined,'','12/03/2026','2026-02-29','2026-02-30','2026-13-01','2026-12-03T00:00:00Z'])assert(!validTrainingDate(value));
});
