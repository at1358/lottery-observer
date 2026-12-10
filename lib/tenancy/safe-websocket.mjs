import {request as httpRequest} from 'node:http';
import {request as httpsRequest} from 'node:https';
import {createHash,randomBytes} from 'node:crypto';
import {publicTarget,pinnedLookup} from './ssrf.mjs';

const reject=message=>Object.assign(Error(message),{code:'WEBSOCKET_REJECTED'});
const guid='258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
function frame(opcode,payload){
  const data=Buffer.from(payload),mask=randomBytes(4),length=data.length;
  const header=Buffer.alloc(length<126?2:length<65536?4:10);header[0]=0x80|opcode;
  if(length<126)header[1]=0x80|length;else if(length<65536){header[1]=0xfe;header.writeUInt16BE(length,2);}else{header[1]=0xff;header.writeBigUInt64BE(BigInt(length),2);}
  const body=Buffer.from(data);for(let i=0;i<body.length;i++)body[i]^=mask[i%4];return Buffer.concat([header,mask,body]);
}
class PinnedWebSocket extends EventTarget{
  constructor(socket,head,maxBytes){
    super();this.socket=socket;this.readyState=1;this.buffer=Buffer.alloc(0);this.fragments=[];this.fragmentOpcode=0;this.fragmentBytes=0;this.maxBytes=maxBytes;
    socket.on('data',chunk=>this.receive(chunk));
    socket.on('error',()=>this.dispatchEvent(new Event('error')));
    socket.on('close',()=>{this.readyState=3;this.dispatchEvent(new Event('close'));});
    if(head.length)setImmediate(()=>this.receive(head));
  }
  send(value){if(this.readyState!==1)throw reject('开奖推送已关闭');const bytes=Buffer.from(String(value));if(bytes.length>this.maxBytes)throw reject('推送帧过大');this.socket.write(frame(1,bytes));}
  close(){if(this.readyState!==1)return;this.readyState=2;this.socket.write(frame(8,Buffer.alloc(0)));this.socket.end();}
  receive(chunk){
    try{
      this.buffer=Buffer.concat([this.buffer,chunk]);
      while(this.buffer.length>=2){
        const bytes=this.buffer,fin=!!(bytes[0]&0x80),opcode=bytes[0]&15;
        if(bytes[0]&0x70||bytes[1]&0x80||![0,1,2,8,9,10].includes(opcode))throw reject('推送帧协议无效');
        let length=bytes[1]&127,offset=2;
        if(length===126){if(bytes.length<4)return;length=bytes.readUInt16BE(2);offset=4;}
        else if(length===127){if(bytes.length<10)return;const big=bytes.readBigUInt64BE(2);if(big>BigInt(this.maxBytes))throw reject('推送帧过大');length=Number(big);offset=10;}
        if(length>this.maxBytes||opcode>=8&&(!fin||length>125))throw reject('推送帧过大或控制帧无效');
        if(bytes.length<offset+length)return;
        const payload=bytes.subarray(offset,offset+length);this.buffer=bytes.subarray(offset+length);
        if(opcode===8){this.close();return;}if(opcode===9){this.socket.write(frame(10,payload));continue;}if(opcode===10)continue;
        if(opcode===0&&!this.fragmentOpcode||opcode!==0&&this.fragmentOpcode)throw reject('推送分片无效');
        if(opcode!==0)this.fragmentOpcode=opcode;
        this.fragmentBytes+=payload.length;if(this.fragmentBytes>this.maxBytes)throw reject('推送消息过大');this.fragments.push(payload);
        if(fin){const body=Buffer.concat(this.fragments),text=this.fragmentOpcode===1?new TextDecoder('utf-8',{fatal:true}).decode(body):body;this.fragments=[];this.fragmentBytes=0;this.fragmentOpcode=0;const event=new Event('message');Object.defineProperty(event,'data',{value:text});this.dispatchEvent(event);}
      }
    }catch{this.dispatchEvent(new Event('error'));this.socket.destroy();this.readyState=3;}
  }
}
// The native WebSocket API does not expose a pinned DNS lookup. Upgrade with
// the same validated HTTP transport instead; no second OS DNS resolution.
export function safeWebSocket({lookup,connect,connectionGate}={}){
  return async function open(input,{timeout=15000,maxBytes=1_200_000}={}){
    if(!Number.isInteger(timeout)||timeout<1||timeout>60000||!Number.isInteger(maxBytes)||maxBytes<1||maxBytes>3_000_000)throw reject('推送连接限制无效');
    const deadline=Date.now()+timeout;let current=input;
    for(let hop=0;hop<=5;hop++){
      let timer;
      const target=await Promise.race([publicTarget(current,{purpose:'draw-websocket',lookup}),new Promise((_,fail)=>{timer=setTimeout(()=>fail(reject('推送解析超时')),Math.max(1,deadline-Date.now()));})]).finally(()=>clearTimeout(timer));
      if(connectionGate)await connectionGate(target.url.href,deadline);
      const remaining=deadline-Date.now();if(remaining<=0)throw reject('推送连接超时');
      const key=randomBytes(16).toString('base64'),expected=createHash('sha1').update(key+guid).digest('base64');
      const url=new URL(target.url);url.protocol=url.protocol==='wss:'?'https:':'http:';
      const result=await new Promise((resolve,fail)=>{
        let settled=false;const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);if(error)fail(error);else resolve(value);};
        const request=(connect||(url.protocol==='https:'?httpsRequest:httpRequest))(url,{method:'GET',agent:false,lookup:pinnedLookup(target.addresses,url.hostname),servername:url.hostname,rejectUnauthorized:true,headers:{Connection:'Upgrade',Upgrade:'websocket','Sec-WebSocket-Version':'13','Sec-WebSocket-Key':key}},response=>{
          response.resume();
          if([301,302,303,307,308].includes(response.statusCode)&&response.headers.location){finish(null,{redirect:new URL(response.headers.location,target.url).href});return;}
          finish(reject('开奖推送握手失败'));
        });
        request.on('upgrade',(response,socket,head)=>{
          if(settled){socket.destroy();return;}
          if(response.statusCode!==101||String(response.headers.upgrade).toLowerCase()!=='websocket'||!/(^|,)\s*upgrade\s*(,|$)/i.test(response.headers.connection||'')||response.headers['sec-websocket-accept']!==expected||response.headers['sec-websocket-extensions']||response.headers['sec-websocket-protocol']){socket.destroy();finish(reject('开奖推送握手无效'));return;}
          finish(null,{socket:new PinnedWebSocket(socket,head,maxBytes),droppedAddresses:target.droppedAddresses});
        });
        request.on('error',()=>finish(reject('开奖推送连接失败')));
        timer=setTimeout(()=>{request.destroy();finish(reject('开奖推送连接超时'));},remaining);request.end();
      });
      if(result.socket)return result.socket;
      if(!result.redirect||hop===5)throw reject('推送跳转次数过多');current=result.redirect;
    }
    throw reject('推送连接失败');
  };
}
