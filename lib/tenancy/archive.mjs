import {randomBytes,scryptSync,createCipheriv,createDecipheriv} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {open,unlink,link} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
const magic=Buffer.from('OBSENC01');
const derive=(password,salt)=>{
  if(typeof password!=='string'||password.length<12||password.length>1024)throw Error('归档口令须为12–1024个字符');
  return scryptSync(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
};
// Versioned binary envelope: authenticated header + AES-256-GCM ciphertext.
// Passphrase is supplied per operation, never stored or returned.
export function encryptArchive(plaintext,password){
  const salt=randomBytes(16),iv=randomBytes(12),header=Buffer.concat([magic,salt,iv]),key=derive(password,salt);
  try{const cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(header);const encrypted=Buffer.concat([cipher.update(plaintext),cipher.final()]);return Buffer.concat([header,cipher.getAuthTag(),encrypted]);}
  finally{key.fill(0);}
}
export function decryptArchive(archive,password){
  if(!Buffer.isBuffer(archive)||archive.length<52||!archive.subarray(0,8).equals(magic))throw Error('加密归档格式无效');
  const key=derive(password,archive.subarray(8,24));
  try{const decipher=createDecipheriv('aes-256-gcm',key,archive.subarray(24,36));decipher.setAAD(archive.subarray(0,36));decipher.setAuthTag(archive.subarray(36,52));return Buffer.concat([decipher.update(archive.subarray(52)),decipher.final()]);}
  catch{throw Error('归档口令不正确或文件已损坏');}finally{key.fill(0);}
}

export async function encryptArchiveFile(source,destination,password){
  const salt=randomBytes(16),iv=randomBytes(12),header=Buffer.concat([magic,salt,iv]),key=derive(password,salt);
  password=undefined;
  const temporary=destination+'.partial-'+randomBytes(12).toString('hex');
  let file;
  try{
    file=await open(temporary,'wx',0o600);await file.write(Buffer.concat([header,Buffer.alloc(16)]));
    const cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(header);
    await pipeline(createReadStream(source,{highWaterMark:64*1024}),cipher,createWriteStream(temporary,{fd:file.fd,start:52,autoClose:false,highWaterMark:64*1024}));
    await file.write(cipher.getAuthTag(),0,16,36);await file.sync();
    await file.close();file=null;await link(temporary,destination);
  }finally{key.fill(0);await file?.close();await unlink(temporary).catch(()=>{});}
}

// No plaintext is published before GCM authentication succeeds. A bad password,
// modified tag, truncation or I/O failure removes the private partial file.
export async function decryptArchiveFile(source,destination,password){
 const input=await open(source,'r');let header;
 try{header=Buffer.alloc(52);const result=await input.read(header,0,52,0);if(result.bytesRead!==52||!header.subarray(0,8).equals(magic))throw Error('加密归档格式无效');}finally{await input.close();}
 const key=derive(password,header.subarray(8,24));password=undefined;
 const temporary=destination+'.partial-'+randomBytes(12).toString('hex');let file;
 try{file=await open(temporary,'wx',0o600);const decipher=createDecipheriv('aes-256-gcm',key,header.subarray(24,36));decipher.setAAD(header.subarray(0,36));decipher.setAuthTag(header.subarray(36,52));
  await pipeline(createReadStream(source,{start:52,highWaterMark:64*1024}),decipher,createWriteStream(temporary,{fd:file.fd,autoClose:false,highWaterMark:64*1024}));
  await file.sync();await file.close();file=null;await link(temporary,destination);
 }catch{throw Error('归档口令不正确或文件已损坏');}finally{key.fill(0);await file?.close();await unlink(temporary).catch(()=>{});}
}
