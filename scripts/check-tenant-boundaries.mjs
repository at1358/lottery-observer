import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {PRIVATE_TABLES} from '../lib/tenancy/tables.mjs';

export function unscopedPrivateAliases(sql){
 const found=[],reserved=new Set('WHERE ON JOIN LEFT RIGHT INNER OUTER GROUP ORDER LIMIT SET UNION RETURNING'.split(' '));
 const pattern=new RegExp('\\b(?:FROM|JOIN|UPDATE)\\s+["`]?('+PRIVATE_TABLES.join('|')+')["`]?(?:\\s+(?:AS\\s+)?([a-z_][a-z0-9_]*))?','ig');
 for(const match of sql.matchAll(pattern)){const alias=match[2]&&!reserved.has(match[2].toUpperCase())?match[2]:null;found.push({table:match[1],alias});}
 const counts=new Map();for(const item of found)if(item.alias)counts.set(item.alias,(counts.get(item.alias)||0)+1);
 return found.filter(item=>{
  if(item.alias)return [...sql.matchAll(new RegExp('\\b'+item.alias+'\\.tenant_id\\s*=\\s*\\?','ig'))].length<counts.get(item.alias);
  return found.length>1||!/\b(?:WHERE|AND)\s+tenant_id\s*=\s*\?/i.test(sql);
 }).map(item=>item.alias||item.table);
}

// Migration, hashing and precheck are offline tools, never API repositories.
// Product backup repositories operate only after the platform boundary. Their
// unscoped scans are confined to a private archive/staging DB; the final running
// DB transaction only inserts a new UUID tenant. No business service gets SQL.
const sqlModules=new Set(['restore-manifest.mjs','offline-admin.mjs','offline-activation.mjs','backup-schema.mjs','backup-hash.mjs','backup-policy.mjs','backup-validation.mjs','backup-store.mjs','backup-http.mjs','context.mjs','store.mjs','platform-store.mjs','migration.mjs','database.mjs','precheck.mjs','table-hash.mjs','accounts.mjs','http-access.mjs','readiness.mjs','tick-coordinator.mjs','platform-maintenance.mjs']);
export function checkTenantSources(sources){
  const errors=[];
  for(const [name,text] of Object.entries(sources)){
    const file=ts.createSourceFile(name,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
    const visit=node=>{
      if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&['prepare','exec'].includes(node.expression.name.text)){
        if(!sqlModules.has(name))errors.push(`${name}:SQL只能在登记的数据层内使用`);
        if(['store.mjs','http-access.mjs','tick-coordinator.mjs'].includes(name)&&node.expression.name.text==='prepare'){
          const arg=node.arguments[0],sql=arg&&(ts.isStringLiteral(arg)||ts.isNoSubstitutionTemplateLiteral(arg))?arg.text:arg?.getText(file)||'';
          const schema=/PRAGMA table_info/.test(sql);
          const tenantScoped=/WHERE (?:[a-z_]\w*\.)?tenant_id\s*=\s*\?/i.test(sql)||/INSERT INTO.+\(tenant_id,/.test(sql);
          const platformOnly=name==='tick-coordinator.mjs'&&!/\bsettings\b/i.test(sql);
          if(!schema&&!platformOnly&&(!tenantScoped||unscopedPrivateAliases(sql).length))errors.push(`${name}:私有表或JOIN/子查询别名缺少tenant_id绑定`);
        }
      }
      if(ts.isImportDeclaration(node)&&!/^(offline-|restore-manifest)/.test(name)&&/offline-(admin|activation)/.test(node.moduleSpecifier.getText(file)))errors.push(`${name}:运行时禁止导入离线写权限模块`);
      if(ts.isImportDeclaration(node)&&/node:sqlite/.test(node.moduleSpecifier.getText(file))&&name!=='database.mjs')errors.push(`${name}:禁止绕过统一数据库入口`);
      ts.forEachChild(node,visit);
    };visit(file);
  }
  return errors;
}
export function checkTenantBoundaries(){
  const directory=new URL('../lib/tenancy/',import.meta.url);
  const sources=Object.fromEntries(readdirSync(directory).filter(f=>f.endsWith('.mjs')).map(name=>[name,readFileSync(new URL(name,directory),'utf8')]));
  const errors=checkTenantSources(sources);
  const businessDir=new URL('../lib/',import.meta.url);
  for(const name of readdirSync(businessDir).filter(f=>f.endsWith('-service.ts')||['manage.ts','plan-lifecycle.ts','wecom.ts','backup.ts','service.ts'].includes(f))){
    const text=readFileSync(new URL(name,businessDir),'utf8');
    const file=ts.createSourceFile(name,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
    const visit=node=>{
      if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&['prepare','exec'].includes(node.expression.name.text))errors.push(`${name}:业务服务必须经由统一db层`);
      if(ts.isImportDeclaration(node)&&/node:sqlite|runtime-node|tenancy\/database/.test(node.moduleSpecifier.text))errors.push(`${name}:业务服务绕过租户适配器`);
      ts.forEachChild(node,visit);
    };visit(file);
  }
  return errors;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const errors=checkTenantBoundaries();if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else console.log('PASS: tenant repositories and ALL business services use the scoped database boundary');
}
