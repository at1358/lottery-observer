import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {existsSync,realpathSync} from 'node:fs';

// Every Linux tenant connection goes through this factory. Immutable is only
// valid for a stopped, consistent copy with no pending WAL or rollback journal.
export function openTenantDatabase(file,{readOnly=false,immutable=false}={}){
  if(immutable)file=realpathSync(file);
  if(immutable&&['-wal','-journal'].some(suffix=>existsSync(file+suffix)))throw Error('只读预检需要无WAL/回滚日志的一致性离线副本；不会忽略日志或自行checkpoint');
  const target=immutable?pathToFileURL(file).href+'?mode=ro&immutable=1':file;
  const db=new DatabaseSync(target,{readOnly});
  try{
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA cache_size=-8192; PRAGMA mmap_size=0; PRAGMA temp_store=FILE');
    if(readOnly)db.exec('PRAGMA query_only=ON');
    if(db.prepare('PRAGMA foreign_keys').get().foreign_keys!==1)throw Error('外键检查未启用');
    return db;
  }catch(error){db.close();throw error;}
}
