import {env} from 'cloudflare:workers';
import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
type Actor={id:string;username:string;name:string;role:'admin'|'operator'|'viewer';bootstrap:boolean;canManagePush?:boolean};
type PageResources={sourceId?:string;materialId?:string};
type NodeTenancy={enabled():boolean;protect(request:Request,callback:()=>Promise<Response>):Promise<Response>;
 accountState():{initialized:boolean;standalone:boolean};principal(headers:Headers):Promise<Actor|null>;
 requirePrincipal(write:boolean):Actor;requirePoint(point:string):void;maintenanceTenant():string;authorizeService():void;bootstrap(input:unknown,request:Request):never;
 tickPhase():string;tickShouldYield():boolean;tickCheckpoint():void;
 login(input:unknown,request:Request):Promise<{user:Actor;cookie:string}>;logout(request:Request):Promise<string>;
 users():unknown[];createUser(input:unknown):Promise<unknown>;updateUser(input:unknown):unknown;changePassword(input:unknown):Promise<unknown>;
 pageAccess(headers:Headers,view:string,resources:PageResources):Promise<void>};
const binding=()=> (env as unknown as {tenancy?:NodeTenancy}).tenancy;
export const tenantRuntime=()=>{const runtime=binding();return runtime?.enabled()?runtime:null;};
export function requireTenantPoint(point:string){tenantRuntime()?.requirePoint(point);}
export function maintenanceTenant(){return tenantRuntime()?.maintenanceTenant()||'single-tenant';}
export function tickPhase(){return tenantRuntime()?.tickPhase()||'full';}
export function tickShouldYield(){return tenantRuntime()?.tickShouldYield()||false;}
export function tickCheckpoint(){tenantRuntime()?.tickCheckpoint();}
export function withApiAccess(request:Request,callback:(request:Request)=>Promise<Response>){const runtime=binding();return runtime?runtime.protect(request,()=>callback(request.clone() as Request)):callback(request);}
export async function ensurePageAccess(view:string,resources:PageResources={}){const runtime=tenantRuntime();if(!runtime)return;try{await runtime.pageAccess(await headers(),view,resources);}catch(error:unknown){if(error&&typeof error==='object'&&[403,404].includes((error as {status:number}).status))notFound();throw error;}}
