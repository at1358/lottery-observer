// Workers/D1 stays single-tenant. Only this transport adapter may use the
// platform fetch/WebSocket API; business services use external-network.ts.
export const legacyRequest=(input:string,options:RequestInit)=>fetch(input,options);
export async function legacySocket(input:string){
 const response=await fetch(input.replace(/^wss:/,'https:').replace(/^ws:/,'http:'),{headers:{Upgrade:'websocket'},signal:AbortSignal.timeout(15000)});
 const socket=response.webSocket;if(!socket)throw Error('开奖推送连接失败');socket.accept();return socket;
}
