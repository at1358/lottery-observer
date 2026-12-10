import test from 'node:test';import assert from 'node:assert/strict';import {escapeCsvCell,materialsCsv,csvDocument} from '../lib/csv.mjs';
import {formulaSamples,parseCsv} from './fixtures/csv.mjs';
test('one CSV function neutralizes all formula prefixes before quoting and preserves ordinary content',()=>{
 for(const value of formulaSamples)assert.equal(parseCsv(csvDocument([[value]]))[0][0],"'"+value);
 assert.equal(escapeCsvCell('a"b'),'"a""b"');assert.equal(escapeCsvCell(null),'""');assert.equal(escapeCsvCell('01 02\n03'),'"01 02\n03"');
});
test('browser materials CSV uses the same protection for raw records, including tab and carriage return',()=>{
 const values=parseCsv(materialsCsv(formulaSamples.map((raw,i)=>({year:2026,issue:i+1,name:'sample',kind:'numbers',raw,verdict:{status:'review'}})),{review:'待复核'}));
 assert.deepEqual(values.slice(1).map(row=>row[4]),formulaSamples.map(value=>"'"+value));
});
