import Dashboard from './dashboard';
import LoginScreen from './login-screen';
import {principal,accountState} from '../lib/accounts';
import {ensurePageAccess} from '../lib/tenant-access';
export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<{view?:string,folder?:string,group?:string,alertSource?:string}>}){
 const query=await searchParams,user=await principal();
 if(!user)return <LoginScreen {...await accountState()}/>;
 await ensurePageAccess(query.view||'overview');
 return <Dashboard user={user} initialView={query.view||'overview'} initialFolder={query.folder||''} initialSelfGroup={query.group||''} initialAlertSource={query.alertSource||''}/>;
}
