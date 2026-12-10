import {randomBytes,scryptSync,createCipheriv,createDecipheriv} from 'node:crypto';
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
