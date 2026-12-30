const te=new TextEncoder(),s=crypto.subtle;
export const b64=(b)=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=/g,"");
export const un=(t)=>Uint8Array.from(atob(t.replace(/-/g,"+").replace(/_/g,"/")),(c)=>c.charCodeAt(0));
const cat=(...a)=>{const o=new Uint8Array(a.reduce((n,x)=>n+x.length,0));let i=0;for(const x of a){o.set(x,i);i+=x.length}return o};
const hkdf=async(salt,ikm,info,n)=>new Uint8Array(await s.deriveBits({name:"HKDF",hash:"SHA-256",salt,info},await s.importKey("raw",ikm,"HKDF",false,["deriveBits"]),n*8));
export const keys=()=>s.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
export async function send(sub,msg,vapid,contact){
  const ua=un(sub.keys.p256dh),auth=un(sub.keys.auth),pub=new Uint8Array(await s.exportKey("raw",vapid.publicKey));
  const me=await s.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]),mine=new Uint8Array(await s.exportKey("raw",me.publicKey));
  const secret=new Uint8Array(await s.deriveBits({name:"ECDH",public:await s.importKey("raw",ua,{name:"ECDH",namedCurve:"P-256"},false,[])},me.privateKey,256));
  const ikm=await hkdf(auth,secret,cat(te.encode("WebPush: info\0"),ua,mine),32),salt=crypto.getRandomValues(new Uint8Array(16));
  const cek=await hkdf(salt,ikm,te.encode("Content-Encoding: aes128gcm\0"),16),nonce=await hkdf(salt,ikm,te.encode("Content-Encoding: nonce\0"),12);
  const enc=new Uint8Array(await s.encrypt({name:"AES-GCM",iv:nonce},await s.importKey("raw",cek,"AES-GCM",false,["encrypt"]),cat(te.encode(JSON.stringify(msg)),new Uint8Array([2]))));
  const body=cat(salt,new Uint8Array([0,0,16,0,65]),mine,enc);
  const part=(o)=>b64(te.encode(JSON.stringify(o))),head=part({typ:"JWT",alg:"ES256"})+"."+part({aud:new URL(sub.endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub:contact});
  const jwt=head+"."+b64(await s.sign({name:"ECDSA",hash:"SHA-256"},vapid.privateKey,te.encode(head)));
  return fetch(sub.endpoint,{method:"POST",headers:{TTL:"600","Content-Encoding":"aes128gcm","Content-Type":"application/octet-stream",Authorization:`vapid t=${jwt}, k=${b64(pub)}`},body});
}
