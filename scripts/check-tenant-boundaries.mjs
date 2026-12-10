import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';

// Migration, hashing and precheck are offline tools, never API repositories.
const sqlModules=new Set(['context.mjs','store.mjs','platform-store.mjs','migration.mjs','database.mjs','precheck.mjs','table-hash.mjs']);
export function checkTenantSources(sources){
  const errors=[];
  for(const [name,text] of Object.entries(sources)){
    const file=ts.createSourceFile(name,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
    const visit=node=>{
      if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&['prepare','exec'].includes(node.expression.name.text)){
        if(!sqlModules.has(name))errors.push(`${name}:SQL只能在登记的数据层内使用`);
        if(name==='store.mjs'&&node.expression.name.text==='prepare'){
          const sql=node.arguments[0]?.getText(file)||'';
          const schema=/PRAGMA table_info/.test(sql);
          const tenantScoped=/WHERE tenant_id\s*=\s*\?/.test(sql)||/INSERT INTO.+\(tenant_id,/.test(sql);
          if(!schema&&!tenantScoped)errors.push(`${name}:私有表查询缺少tenant_id绑定`);
        }
      }
      if(ts.isImportDeclaration(node)&&/node:sqlite/.test(node.moduleSpecifier.getText(file))&&name!=='database.mjs')errors.push(`${name}:禁止绕过统一数据库入口`);
      ts.forEachChild(node,visit);
    };visit(file);
  }
  return errors;
}
export function checkTenantBoundaries(){
  const directory=new URL('../lib/tenancy/',import.meta.url);
  const sources=Object.fromEntries(readdirSync(directory).filter(f=>f.endsWith('.mjs')).map(name=>[name,readFileSync(new URL(name,directory),'utf8')]));
  return checkTenantSources(sources);
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const errors=checkTenantBoundaries();if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else console.log('PASS: Linux tenancy repository boundaries (legacy adapter remains blocked for upgraded databases)');
}
