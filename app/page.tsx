import Workspace from './workspace';
import LoginScreen from './login-screen';
import {principal,accountState} from '../lib/accounts';
import {ensurePageAccess} from '../lib/tenant-access';
import {initialWorkspaceView} from '../lib/client-permissions.mjs';
export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<{view?:string,folder?:string,group?:string,alertSource?:string}>}){
 const query=await searchParams,user=await principal();
 if(!user)return <LoginScreen {...await accountState()}/>;
 const view=query.view||initialWorkspaceView(user);await ensurePageAccess(view);
 return <Workspace user={user} initialView={view} initialFolder={query.folder||''} initialSelfGroup={query.group||''} initialAlertSource={query.alertSource||''}/>;
}
