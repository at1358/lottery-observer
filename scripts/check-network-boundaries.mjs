import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
const transports=new Set(['lib/legacy-network.ts','lib/tenancy/ssrf.mjs','lib/tenancy/safe-websocket.mjs']);
export function checkNetworkSources(sources){
 const errors=[];
 for(const [name,text] of Object.entries(sources)){
  if(transports.has(name))continue;
  const file=ts.createSourceFile(name,text,ts.ScriptTarget.Latest,true,name.endsWith('.ts')?ts.ScriptKind.TS:ts.ScriptKind.JS);
  const visit=node=>{
   if(ts.isCallExpression(node)||ts.isNewExpression(node)){
    const callee=node.expression,identifier=ts.isIdentifier(callee)?callee.text:ts.isPropertyAccessExpression(callee)?callee.name.text:'';
    if(['fetch','WebSocket'].includes(identifier))errors.push(`${name}:禁止直接调用${identifier}`);
    if(identifier==='request'&&ts.isPropertyAccessExpression(callee)&&/https?/.test(callee.expression.getText(file)))errors.push(`${name}:禁止直接HTTP请求`);
   }
   if(ts.isImportDeclaration(node)&&/^(node:)?https?$/.test(node.moduleSpecifier.text)){
    const names=node.importClause?.namedBindings;
    if(!names||!ts.isNamedImports(names)||names.elements.some(e=>['request','get'].includes((e.propertyName||e.name).text)))errors.push(`${name}:HTTP连接仅允许统一传输器导入`);
   }
   if(ts.isIdentifier(node)&&node.text==='fetch'&&ts.isPropertyAssignment(node.parent)&&node.parent.initializer===node)errors.push(`${name}:禁止转存裸fetch`);
   ts.forEachChild(node,visit);
  };visit(file);
 }
 return errors;
}
export function checkNetworkBoundaries(){
 const sources={};
 const walk=(root,prefix)=>{for(const entry of readdirSync(root,{withFileTypes:true})){const path=new URL(entry.name+(entry.isDirectory()?'/':''),root),name=prefix+entry.name;if(entry.isDirectory())walk(path,name+'/');else if(/\.(mjs|ts)$/.test(name))sources[name]=readFileSync(path,'utf8');}};
 walk(new URL('../lib/',import.meta.url),'lib/');return checkNetworkSources(sources);
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const errors=checkNetworkBoundaries();if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else console.log('PASS: business egress uses the unified SSRF transport');}
