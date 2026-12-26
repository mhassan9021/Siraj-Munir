(function(){
/* 1.0.0 store builds keep the values that hold credentials encrypted on the
   device. Everything in this block is off unless APP_CONFIG.storeBuild is
   true, so the public build reads and writes exactly what it always did.
   The key is device-local (32 random bytes in localStorage under mimo.dk1),
   and each value carries its own random nonce. */
var SB=!!(window.APP_CONFIG&&window.APP_CONFIG.storeBuild);
/* keys whose contents can hold a playlist URL, an Xtream username or password,
   a portal MAC address, or a stream URL with the login inside it */
var ENC={sources:1,history:1,favs:1};
var DK="mimo.dk1", DKEY=null, DKTRIED=false;

function rotl(v,n){return ((v<<n)|(v>>>(32-n)))>>>0;}
function le32(b,o){return (b[o]|(b[o+1]<<8)|(b[o+2]<<16)|(b[o+3]<<24))>>>0;}
function qr(x,a,b,c,d){
  x[a]=(x[a]+x[b])>>>0; x[d]=rotl(x[d]^x[a],16);
  x[c]=(x[c]+x[d])>>>0; x[b]=rotl(x[b]^x[c],12);
  x[a]=(x[a]+x[b])>>>0; x[d]=rotl(x[d]^x[a],8);
  x[c]=(x[c]+x[d])>>>0; x[b]=rotl(x[b]^x[c],7);
}
/* ChaCha20 (RFC 8439), 32-byte key, 12-byte nonce, counter from 1 */
function ksBlock(key,nonce,counter){
  var s=new Uint32Array(16),x=new Uint32Array(16),i;
  s[0]=0x61707865;s[1]=0x3320646e;s[2]=0x79622d32;s[3]=0x6b206574;
  for(i=0;i<8;i++)s[4+i]=le32(key,i*4);
  s[12]=counter>>>0;s[13]=le32(nonce,0);s[14]=le32(nonce,4);s[15]=le32(nonce,8);
  x.set(s);
  for(i=0;i<10;i++){
    qr(x,0,4,8,12);qr(x,1,5,9,13);qr(x,2,6,10,14);qr(x,3,7,11,15);
    qr(x,0,5,10,15);qr(x,1,6,11,12);qr(x,2,7,8,13);qr(x,3,4,9,14);
  }
  var o=new Uint8Array(64);
  for(i=0;i<16;i++){var v=(x[i]+s[i])>>>0;o[i*4]=v&255;o[i*4+1]=(v>>>8)&255;o[i*4+2]=(v>>>16)&255;o[i*4+3]=(v>>>24)&255;}
  return o;
}
function xorKS(key,nonce,data){
  var out=new Uint8Array(data.length),c=1,off=0,blk,i;
  while(off<data.length){
    blk=ksBlock(key,nonce,c++);
    for(i=0;i<blk.length&&off<data.length;i++,off++)out[off]=data[off]^blk[i];
  }
  return out;
}
function rnd(n){
  var b=new Uint8Array(n),i;
  try{if(window.crypto&&crypto.getRandomValues){crypto.getRandomValues(b);return b;}}catch(e){}
  for(i=0;i<n;i++)b[i]=Math.floor(Math.random()*256);
  return b;
}
function s2b(s){
  try{return new TextEncoder().encode(s);}catch(e){}
  var u=unescape(encodeURIComponent(s)),b=new Uint8Array(u.length),i;
  for(i=0;i<u.length;i++)b[i]=u.charCodeAt(i)&255;
  return b;
}
function b2s(b){
  try{return new TextDecoder().decode(b);}catch(e){}
  var u="",i;
  for(i=0;i<b.length;i++)u+=String.fromCharCode(b[i]);
  return decodeURIComponent(escape(u));
}
var B64="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function b64(b){
  var o="",i,c1,c2,c3;
  for(i=0;i<b.length;i+=3){
    c1=b[i];c2=b[i+1];c3=b[i+2];
    o+=B64.charAt(c1>>2);
    o+=B64.charAt(((c1&3)<<4)|((c2||0)>>4));
    o+=i+1<b.length?B64.charAt(((c2&15)<<2)|((c3||0)>>6)):"=";
    o+=i+2<b.length?B64.charAt(c3&63):"=";
  }
  return o;
}
function unb64(s){
  var o=[],i,c1,c2,c3,c4;
  s=s.replace(/[^A-Za-z0-9+/=]/g,"");
  for(i=0;i<s.length;i+=4){
    c1=B64.indexOf(s.charAt(i));c2=B64.indexOf(s.charAt(i+1));
    c3=B64.indexOf(s.charAt(i+2));c4=B64.indexOf(s.charAt(i+3));
    if(c1<0||c2<0)return null;
    o.push((c1<<2)|(c2>>4));
    if(c3>=0)o.push(((c2&15)<<4)|(c3>>2));
    if(c4>=0)o.push(((c3&3)<<6)|c4);
  }
  var b=new Uint8Array(o.length);
  for(i=0;i<o.length;i++)b[i]=o[i];
  return b;
}
/* the device key: made once, then read back from the same storage. If storage
   will not keep it (private mode, full quota) the build falls back to plain
   storage rather than locking the user out of their own data. */
function devKey(){
  if(DKTRIED)return DKEY;
  DKTRIED=true;
  try{
    var s=localStorage.getItem(DK);
    if(s){var b=unb64(s);if(b&&b.length===32){DKEY=b;return DKEY;}}
  }catch(e){}
  var k=rnd(32);
  try{
    localStorage.setItem(DK,b64(k));
    var back=localStorage.getItem(DK);
    if(back!==b64(k)){DKEY=null;return null;}
  }catch(e){DKEY=null;return null;}
  DKEY=k;
  return DKEY;
}
function encStr(s){
  if(!SB||s==null||s==="")return s;
  var k=devKey();
  if(!k)return s;
  var pt=s2b("M1|"+s),nonce=rnd(12),ct=xorKS(k,nonce,pt),all=new Uint8Array(12+ct.length);
  all.set(nonce,0);all.set(ct,12);
  return "e1:"+b64(all);
}
function decStr(v){
  if(typeof v!=="string"||v.indexOf("e1:")!==0)return v;
  var k=devKey();
  if(!k)return null;
  var all=unb64(v.slice(3));
  if(!all||all.length<13)return null;
  var s=b2s(xorKS(k,all.subarray(0,12),all.subarray(12)));
  if(s.indexOf("M1|")!==0)return null;
  return s.slice(3);
}
/* a single short value (a PIN), encrypted in place */
function encVal(v){return (typeof v==="string"&&v.indexOf("e1:")!==0)?encStr(v):v;}
function decVal(v){
  if(typeof v!=="string"||v.indexOf("e1:")!==0)return v;
  var d=decStr(v);
  return d==null?v:d;
}
function pinWrap(p){
  if(!SB||!p||typeof p!=="object")return p;
  var c={},k;
  for(k in p)if(p.hasOwnProperty(k))c[k]=p[k];
  if(c.parental&&typeof c.parental==="object"&&c.parental.pin)c.parental={on:c.parental.on,pin:encVal(c.parental.pin)};
  /* a key the user typed (their own SubDL, TMDB or API-Football key) is a
     credential too, so it is kept the same way as the PIN */
  for(k in c)if(c.hasOwnProperty(k)&&/Key$/.test(k)&&typeof c[k]==="string")c[k]=encVal(c[k]);
  if(c.profiles&&c.profiles.length){
    c.profiles=c.profiles.map(function(x){
      var y={},j;
      for(j in x)if(x.hasOwnProperty(j))y[j]=x[j];
      if(y.pin)y.pin=encVal(y.pin);
      return y;
    });
  }
  return c;
}
function pinUnwrap(p){
  if(!SB||!p||typeof p!=="object")return p;
  var c={},k;
  for(k in p)if(p.hasOwnProperty(k))c[k]=p[k];
  if(c.parental&&typeof c.parental==="object"&&c.parental.pin)c.parental={on:c.parental.on,pin:decVal(c.parental.pin)};
  for(k in c)if(c.hasOwnProperty(k)&&/Key$/.test(k)&&typeof c[k]==="string")c[k]=decVal(c[k]);
  if(c.profiles&&c.profiles.length){
    c.profiles=c.profiles.map(function(x){
      var y={},j;
      for(j in x)if(x.hasOwnProperty(j))y[j]=x[j];
      if(y.pin)y.pin=decVal(y.pin);
      return y;
    });
  }
  return c;
}

function load(k,d){
  try{
    var v=localStorage.getItem(k);
    if(!v)return d;
    if(SB&&ENC[k]){
      if(v.indexOf("e1:")===0){
        var p=decStr(v);
        if(p==null)return d;
        try{return JSON.parse(p);}catch(e){return d;}
      }
      /* a value written by an older build, before encryption: read it, then
         keep it the new way so nothing is lost and nothing stays in plain text */
      try{
        var o=JSON.parse(v);
        try{save(k,o);}catch(e){}
        return o;
      }catch(e){return d;}
    }
    return JSON.parse(v);
  }catch(e){return d;}
}
/* 0.9.39: profiles. The first profile keeps the keys it always had, so nothing
   already watched or saved is lost; every other profile gets its own prefix. */
function prof(){try{var p=load("prefs",{});var id=p.profile||"main";return id==="main"?"":id+"|";}catch(e){return "";}}
function save(k,v){
  try{
    var s=JSON.stringify(v);
    if(SB&&ENC[k])s=encStr(s);
    localStorage.setItem(k,s);
  }catch(e){}
}
var S={
  history:function(){var h=load("history",{}),p=prof()+S.active()+"|";return Object.keys(h).filter(function(k){return k.indexOf(p)===0;}).map(function(k){return h[k];}).sort(function(a,b){return b.t-a.t;});},
  progressOf:function(it){var h=load("history",{})[prof()+S.active()+"|"+it.id];return h?{pos:h.pos||0,dur:h.dur||0}:null;},
  touch:function(it,pos,dur){var h=load("history",{}),k=prof()+S.active()+"|"+it.id,o=h[k]||{};
    h[k]={id:it.id,name:it.name,logo:it.logo||o.logo,cat:it.cat,type:it.type,url:it.url,seriesId:it.seriesId,streamId:it.streamId,subs:it.subs,show:it.show,season:it.season,ep:it.ep,thumb:it.thumb,backdrop:it.backdrop,epName:it.epName,tmdb:it.tmdb,imdb:it.imdb,year:it.year,t:Date.now(),pos:pos!=null?pos:(o.pos||0),dur:dur!=null?dur:(o.dur||0)};
    var ks=Object.keys(h);if(ks.length>60){ks.sort(function(a,b){return h[a].t-h[b].t;}).slice(0,ks.length-60).forEach(function(x){delete h[x];});}
    save("history",h);},
  watched:function(it){var w=load("watched",{})[prof()+S.active()+"|"+it.id];return w===true?true:(w===false?false:null);},
  setWatched:function(it,on){var w=load("watched",{}),k=prof()+S.active()+"|"+it.id;w[k]=!!on;save("watched",w);
    if(!on){var h=load("history",{});if(h[k]){h[k].pos=0;save("history",h);}}},
  lastSeen:function(it){var h=load("history",{})[prof()+S.active()+"|"+it.id];return h?(h.t||0):0;},
  prefs:function(){return pinUnwrap(load("prefs",{}));},
  setPref:function(k,v){var p=load("prefs",{});p[k]=v;save("prefs",pinWrap(p));},
  sources:function(){return load("sources",[]);},
  saveSources:function(a){save("sources",a);},
  addSource:function(s){var a=S.sources();s.id="src"+Date.now();a.push(s);S.saveSources(a);S.setActive(s.id);return s;},
  removeSource:function(id){S.saveSources(S.sources().filter(function(s){return s.id!==id;}));if(S.active()===id)S.setActive((S.sources()[0]||{}).id||"");},
  active:function(){return load("active","");},
  setActive:function(id){save("active",id);},
  favs:function(){return load("favs",{});},
  isFav:function(it){return !!S.favs()[prof()+S.active()+"|"+it.id];},
  toggleFav:function(it){var f=S.favs(),k=prof()+S.active()+"|"+it.id;if(f[k])delete f[k];else f[k]={id:it.id,name:it.name,logo:it.logo,backdrop:it.backdrop,cat:it.cat,type:it.type,url:it.url,seriesId:it.seriesId,streamId:it.streamId};save("favs",f);return !!f[k];},
  favItems:function(){var f=S.favs(),p=prof()+S.active()+"|";return Object.keys(f).filter(function(k){return k.indexOf(p)===0;}).map(function(k){return f[k];});}
};
window.Store=S;
})();
