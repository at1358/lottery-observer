import test from 'node:test';
import assert from 'node:assert/strict';
import {tenantFixture} from './fixtures/tenant-database.mjs';
import {compileTenantSql} from '../lib/tenancy/scoped-sql.mjs';

test('SQL repository scopes every JOIN and nested private table, including duplicate IDs and rowid',async()=>{
  const f=await tenantFixture();try{
    f.db.exec("INSERT INTO tenants(id,name,status,created_at,updated_at) VALUES('b','B','active','now','now')");
    f.db.exec("INSERT INTO sources(tenant_id,id,name,kind,year,created_at) VALUES('b','source-a','B-secret','号码',2026,'now')");
    f.db.exec("INSERT INTO predictions(tenant_id,id,source_id,year,issue,kind,raw,parsed,first_seen,last_seen) VALUES('b','p-a','source-a',2026,'001','号码','B-secret','{}','now','now')");
    const c=compileTenantSql('SELECT p.*,s.name FROM predictions p JOIN sources s ON s.id=p.source_id WHERE p.id=? AND EXISTS(SELECT 1 FROM draws d WHERE d.year=p.year)', ['p-a'],'default');
    assert.equal(c.reads.length,3);assert.equal((c.sql.match(/WHERE tenant_id=\?2/g)||[]).length,3);
    const rows=f.db.prepare(c.sql).all(...c.args);assert.equal(rows.length,1);assert.notEqual(rows[0].raw,'B-secret');assert.equal(typeof rows[0].rowid,'number');
    assert.throws(()=>compileTenantSql('SELECT * FROM sources',[],null),e=>e.status===403);
    for(const sql of ['SELECT * FROM main.sources',"SELECT * FROM 'sources'",'SELECT * FROM (sources s JOIN predictions p ON p.source_id=s.id)','SELECT * FROM sqlite_dbpage','SELECT * FROM pragma_foreign_key_check','SELECT * FROM app_users','SELECT * FROM sources; DELETE FROM sources','PRAGMA foreign_keys=OFF'])assert.throws(()=>compileTenantSql(sql,[],'default'),e=>e.status===403,sql);
  }finally{f.close();}
});
test('SQL repository scopes writes, UPSERT conflicts, INSERT SELECT and subqueries atomically',async()=>{
  const f=await tenantFixture();try{
    const execute=(sql,args=[])=>{const c=compileTenantSql(sql,args,'default');return f.db.prepare(c.sql).run(...c.args);};
    f.db.exec("INSERT INTO tenants(id,name,status,created_at,updated_at) VALUES('b','B','active','now','now')");
    f.db.prepare('INSERT INTO settings VALUES(?,?,?)').run('b','new','"B-secret"');
    execute('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',['new','"A"']);
    assert.equal(f.db.prepare("SELECT value FROM settings WHERE tenant_id='b' AND key='new'").get().value,'"B-secret"');
    execute('UPDATE settings SET value=? WHERE key=? OR key=?',['"updated"','new','absent']);
    execute('INSERT OR IGNORE INTO settings(key,value) SELECT ?,? WHERE EXISTS(SELECT 1 FROM sources WHERE id=?)',['copied','true','source-a']);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM settings WHERE tenant_id='default' AND key='copied'").get().n,1);
    execute('DELETE FROM settings WHERE key IN(SELECT key FROM settings WHERE key=?)',['new']);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM settings WHERE tenant_id='b' AND key='new'").get().n,1);
    assert.throws(()=>execute('UPDATE settings SET tenant_id=?',['b']),e=>e.status===403);
  }finally{f.close();}
});
