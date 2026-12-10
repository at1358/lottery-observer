import Workspace from '../../workspace';
import LoginScreen from '../../login-screen';
import {principal,accountState} from '../../../lib/accounts';
import {ensurePageAccess} from '../../../lib/tenant-access';
export const dynamic='force-dynamic';
export default async function CustomMaterialPage({params}:{params:Promise<{materialId:string}>}){
 const {materialId}=await params,user=await principal();if(!user)return <LoginScreen {...await accountState()}/>;
 await ensurePageAccess('self-materials',{materialId});
 return <Workspace user={user} initialView="self-materials" initialSelfMaterial={materialId}/>;
}
