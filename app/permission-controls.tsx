'use client';
import {createContext,useContext,useEffect,useState,type ButtonHTMLAttributes,type AnchorHTMLAttributes,type ReactNode} from 'react';
import {clientCan,clientView} from '../lib/client-permissions.mjs';
export type PermissionUser={id:string;name:string;username?:string;role:string;userKind?:string;tenantId?:string|null;tenantName?:string|null;viewMode?:string;permissions?:string[];writeLeaseExpiresAt?:string|null};
const Access=createContext<{user:PermissionUser;at:number}|null>(null);
export function PermissionProvider({user,children}:{user:PermissionUser;children:ReactNode}){const [at,setAt]=useState(()=>Date.now());useEffect(()=>{if(user.userKind!=='platform_admin'||!user.writeLeaseExpiresAt)return;const timer=setInterval(()=>setAt(Date.now()),1000);return()=>clearInterval(timer);},[user.userKind,user.writeLeaseExpiresAt]);return <Access.Provider value={{user,at}}>{children}</Access.Provider>;}
export function usePermissions(){const state=useContext(Access);return {can:(point:string)=>!!state&&clientCan(state.user,point,state.at),view:(view:string)=>!!state&&clientView(state.user,view),user:state?.user};}
export function PermissionButton({point,...props}:{point:string|string[]}&ButtonHTMLAttributes<HTMLButtonElement>){const {can}=usePermissions();return (Array.isArray(point)?point:[point]).every(can)?<button {...props}/>:null;}
export function PermissionLink({point,...props}:{point:string}&AnchorHTMLAttributes<HTMLAnchorElement>){const {can}=usePermissions();return can(point)?<a {...props}/>:null;}
