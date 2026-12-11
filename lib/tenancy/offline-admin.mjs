import {verifyPassword} from '../password.mjs';
import {audit,denied} from './context.mjs';
import {READINESS_KEY} from './readiness.mjs';
const grants=new WeakMap();
export async function authenticateOffline(db,username,password,purpose){
 if(!['readiness','automation'].includes(purpose))throw denied('离线操作类型无效');
 const row=db.prepare("SELECT * FROM app_users WHERE username=? AND user_kind='platform_admin' AND enabled=1 AND deleted_at IS NULL").get(username);
 if(!row||!await verifyPassword(password,row.password_hash))throw denied('需要现有已启用超级管理员的有效凭证');
 const grant=Object.freeze({});grants.set(grant,{db,id:row.id,hash:row.password_hash,revision:row.auth_revision,purpose});return grant;
}
export function offlineActor(db,grant,purpose){const saved=grants.get(grant);if(!saved||saved.db!==db||saved.purpose!==purpose)throw denied('缺少离线授权');const row=db.prepare("SELECT * FROM app_users WHERE id=? AND user_kind='platform_admin' AND enabled=1 AND deleted_at IS NULL").get(saved.id);if(!row||row.password_hash!==saved.hash||row.auth_revision!==saved.revision)throw denied('超级管理员状态已变化，请重新验证');return row.id;}
export function forgetOffline(grant){grants.delete(grant);}
export function enableReadiness(db,grant,{origin,confirmation,expectedConfirmation,dryRun=false,stages}={}){
 const actor=offlineActor(db,grant,'readiness');let url;try{url=new URL(origin);}catch{throw denied('请先配置有效HTTPS入口');}
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||stages!=='1,2,3,4,5,6'||!expectedConfirmation||confirmation!==expectedConfirmation)throw denied('HTTPS、验收阶段或确认内容不完整');
 const value={version:1,stages:Object.fromEntries([1,2,3,4,5,6].map(n=>[n,'accepted']))};if(dryRun)return {dryRun:true,wouldEnable:true,origin:url.origin};
 db.exec('BEGIN IMMEDIATE');try{offlineActor(db,grant,'readiness');db.prepare('INSERT INTO platform_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(READINESS_KEY,JSON.stringify(value));audit(db,actor,null,'offline-release-readiness',READINESS_KEY);db.exec('COMMIT');return {enabled:true,origin:url.origin};}catch(error){db.exec('ROLLBACK');throw error;}
}
