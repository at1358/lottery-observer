import {PRIVATE_TABLES,PLATFORM_TABLES} from './tables.mjs';
import {denied} from './context.mjs';

const privateTables=new Set(PRIVATE_TABLES),platformTables=new Set(PLATFORM_TABLES);
const reserved=new Set('WHERE JOIN LEFT RIGHT FULL INNER OUTER CROSS NATURAL ON USING GROUP ORDER LIMIT OFFSET HAVING UNION EXCEPT INTERSECT RETURNING SET INDEXED NOT WINDOW AS'.split(' '));
const quote=name=>'"'+name.replaceAll('"','""')+'"';
// This compiler accepts internal application SQL only, never request SQL. It
// numbers original bind slots first, then uses one extra tenant bind everywhere.
export function sqlTokens(sql){
  const tokens=[];let i=0,depth=0;
  while(i<sql.length){
    if(/\s/.test(sql[i])){i++;continue;}
    if(sql.startsWith('--',i)||sql.startsWith('/*',i))throw denied('业务SQL不允许注释');
    const start=i,ch=sql[i];let kind='symbol';
    if(ch==="'"||ch==='"'||ch==='`'||ch==='['){
      const end=ch==='['?']':ch;kind=ch==="'"?'string':'word';i++;
      while(i<sql.length){if(sql[i]===end){if(sql[i+1]===end&&ch!=='['){i+=2;continue;}i++;break;}i++;}
      if(sql[i-1]!==end)throw denied('业务SQL字符串未闭合');
    }else if(/[a-z_]/i.test(ch)){kind='word';while(i<sql.length&&/[a-z0-9_$]/i.test(sql[i]))i++;}
    else if(ch==='?'){kind='parameter';i++;if(/\d/.test(sql[i]||''))throw denied('业务SQL必须使用匿名绑定');}
    else {i++;if(ch===';'||ch===':'||ch==='@'||ch==='$')throw denied('不支持的业务SQL语法');}
    const raw=sql.slice(start,i);if(raw===')')depth--;
    if(depth<0)throw denied('业务SQL括号不匹配');
    const value=kind==='word'&&/^["`[]/.test(raw)?raw.slice(1,-1):raw;
    tokens.push({raw,value,upper:value.toUpperCase(),kind,start,end:i,depth});
    if(raw==='(')depth++;
  }
  if(depth!==0)throw denied('业务SQL括号不匹配');
  return tokens;
}
export function compileTenantSql(sql,args,tenantId){
  if(typeof tenantId!=='string'||!tenantId)throw denied();
  const tokens=sqlTokens(sql),command=tokens[0]?.upper;
  if(!['SELECT','INSERT','UPDATE','DELETE'].includes(command))throw denied('不支持的业务SQL操作');
  const patches=[],reads=[];let target=null,parameters=0;
  const ctes=new Set();
  for(let i=0;i<tokens.length;i++)if(tokens[i].raw.toUpperCase()==='WITH'){
    let j=i+1;if(tokens[j]?.upper==='RECURSIVE')j++;
    const name=tokens[j]?.value.toLowerCase();
    if(privateTables.has(name)||platformTables.has(name))throw denied('CTE不能遮蔽登记表');
    if(tokens[j]?.kind==='word')ctes.add(name);
  }
  const add=(start,end,text)=>patches.push({start,end,text});
  for(const token of tokens)if(token.kind==='parameter')add(token.start,token.end,'?'+(++parameters));
  if(parameters!==args.length)throw denied('业务SQL绑定数量不匹配');
  const binding='?'+(parameters+1);
  let targetIndex=-1;
  if(command==='UPDATE')targetIndex=1;
  if(command==='INSERT')targetIndex=tokens.findIndex(t=>t.depth===0&&t.upper==='INTO')+1;
  if(command==='DELETE')targetIndex=2;
  if(targetIndex>=0){
    target=tokens[targetIndex]?.value.toLowerCase();
    if(!privateTables.has(target)||tokens[targetIndex+1]?.raw==='.')throw denied('业务写入只能访问租户私有表');
  }
  const clauses=new Map();
  for(let i=0;i<tokens.length;i++){
    const t=tokens[i],previous=tokens[i-1];
    if(t.upper==='FROM'||t.upper==='JOIN')clauses.set(t.depth,'from');
    if(['WHERE','GROUP','ORDER','HAVING','LIMIT','UNION','SET','RETURNING'].includes(t.upper))clauses.delete(t.depth);
    const tablePosition=previous&&(previous.upper==='FROM'||previous.upper==='JOIN'||previous.raw===','&&clauses.get(t.depth)==='from');
    if(tablePosition&&t.kind==='string')throw denied('表名不能使用字符串引号');
    if(tablePosition&&t.raw==='('&&!['SELECT','WITH'].includes(tokens[i+1]?.upper))throw denied('不支持未限定的括号表组');
    if(t.kind!=='word')continue;
    const table=t.value.toLowerCase();
    if(platformTables.has(table)&&tablePosition)throw denied('业务SQL不能访问平台表');
    if(tablePosition&&i!==targetIndex&&!privateTables.has(table)&&!ctes.has(table)&&!(table==='json_each'&&tokens[i+1]?.raw==='('))throw denied('业务查询表未登记');
    if(!privateTables.has(table)||i===targetIndex||!tablePosition)continue;
    if(tokens[i+1]?.raw==='.'||previous.raw==='.')throw denied('不允许显式指定数据库schema');
    const next=tokens[i+1],hasAlias=next?.upper==='AS'||next?.kind==='word'&&!reserved.has(next.upper);
    add(t.start,t.end,`(SELECT rowid AS rowid,* FROM main.${quote(table)} WHERE tenant_id=${binding})`+(hasAlias?'':' AS '+quote(table)));
    reads.push({table,alias:hasAlias?(next.upper==='AS'?tokens[i+2]?.value:next.value):table});
  }
  // Schema-qualified references cannot bypass the derived-table scope.
  for(let i=0;i<tokens.length;i++)if(['MAIN','TEMP','SQLITE_MASTER','SQLITE_SCHEMA'].includes(tokens[i].upper))throw denied('业务SQL不能访问底层schema');
  if(command==='UPDATE'||command==='DELETE'){
    const targetToken=tokens[targetIndex],next=tokens[targetIndex+1];
    const alias=next?.upper==='AS'?tokens[targetIndex+2].value:targetToken.value;
    const where=tokens.find(t=>t.depth===0&&t.upper==='WHERE');
    const boundary=tokens.find(t=>t.depth===0&&['RETURNING','ORDER','LIMIT'].includes(t.upper));
    const end=boundary?.start??sql.length;
    const guard=quote(alias)+'.tenant_id='+binding;
    if(where){add(where.start,where.end,'WHERE '+guard+' AND (');add(end,end,') ');}
    else add(end,end,' WHERE '+guard+' ');
    if(tokens.some((t,i)=>t.value.toLowerCase()==='tenant_id'&&tokens[i+1]?.raw==='='))throw denied('业务代码不能改写租户');
  }
  if(command==='INSERT'){
    const open=tokens[targetIndex+1];
    if(open?.raw!=='(')throw denied('租户写入必须明确列名');
    const closeIndex=tokens.findIndex((t,i)=>i>targetIndex+1&&t.raw===')'&&t.depth===0);
    if(closeIndex<0||tokens.slice(targetIndex+2,closeIndex).some(t=>t.value.toLowerCase()==='tenant_id'))throw denied('业务代码不能指定租户');
    add(open.end,open.end,'tenant_id,');
    const valuesIndex=tokens.findIndex((t,i)=>i>closeIndex&&t.depth===0&&['VALUES','SELECT'].includes(t.upper));
    if(valuesIndex<0)throw denied('不支持的租户插入');
    if(tokens[valuesIndex].upper==='SELECT')add(tokens[valuesIndex].end,tokens[valuesIndex].end,' '+binding+',');
    else{
      for(let i=valuesIndex+1;i<tokens.length;i++){
        if(tokens[i].depth===0&&tokens[i].upper==='ON')break;
        if(tokens[i].raw==='('&&tokens[i].depth===0)add(tokens[i].end,tokens[i].end,binding+',');
      }
    }
    const conflict=tokens.findIndex(t=>t.depth===0&&t.upper==='CONFLICT');
    if(conflict>=0&&tokens[conflict+1]?.raw==='(')add(tokens[conflict+1].end,tokens[conflict+1].end,'tenant_id,');
  }
  // INSERT/UPDATE/DELETE always bind the tenant. A table-free SELECT such as
  // changes() has no extra bind but still requires a validated request context.
  const scoped=!!target||reads.length>0;
  let compiled=sql;
  for(const patch of patches.sort((a,b)=>b.start-a.start||b.end-a.end))compiled=compiled.slice(0,patch.start)+patch.text+compiled.slice(patch.end);
  return {sql:compiled,args:scoped?[...args,tenantId]:args,command,target,reads};
}
