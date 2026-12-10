import {env} from 'cloudflare:workers';
import {legacyRequest,legacySocket} from './legacy-network';
type Socket=EventTarget&{send(value:string):void;close(code?:number):void};
type NetworkBinding={fetchPublic?:(input:string,options:RequestInit&{purpose:string;timeout:number})=>Promise<Response>;openWebSocket?:(input:string)=>Promise<Socket>};
const binding=()=>env as unknown as NetworkBinding;
export function requestExternal(input:string,options:RequestInit={},purpose='collector'){
 const transport=binding().fetchPublic;
 return transport?transport(input,{...options,purpose,timeout:18000}):legacyRequest(input,options);
}
export function openExternalSocket(input:string){const transport=binding().openWebSocket;return transport?transport(input):legacySocket(input);}
