import {ESLint} from 'eslint';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
const base='0535786224d2a6e70f6328bc15e15c74989866bf';
const git=args=>spawnSync('git',args,{encoding:'utf8'});
const files=[...new Set([git(['diff',base,'--name-only']).stdout,git(['ls-files','--others','--exclude-standard']).stdout].join('\n').split(/\r?\n/).filter(f=>/\.(ts|tsx|mjs)$/.test(f)))];
const eslint=new ESLint(),rows=[];
const counts=messages=>{const value={};for(const message of messages.filter(m=>m.severity===2)){const key=message.ruleId||'parser';value[key]=(value[key]||0)+1;}return value;};
for(const file of files){
 const previous=git(['show',base+':'+file]);
 const options={filePath:path.resolve(file)};
 const before=previous.status===0?counts((await eslint.lintText(previous.stdout,options))[0].messages):{};
 const after=counts((await eslint.lintText(readFileSync(file,'utf8'),options))[0].messages);
 const added=Object.entries(after).filter(([rule,n])=>n>(before[rule]||0)).map(([rule,n])=>({rule,added:n-(before[rule]||0)}));
 rows.push({file,before,after,added});
}
writeFileSync('outputs/stage2-lint-baseline.json',JSON.stringify({base,files:rows},null,2));
const failed=rows.filter(r=>r.added.length);
if(failed.length){console.error(JSON.stringify(failed,null,2));process.exitCode=1;}
else console.log('PASS: no new lint errors in '+rows.length+' changed/new code files; legacy errors retained: '+rows.reduce((n,r)=>n+Object.values(r.after).reduce((a,b)=>a+b,0),0));
