/* 0.9.57: small ZIP reader for subtitle downloads (SubDL sends .zip). ES5, no library.
   Stored and deflated entries only. Zip.entries(buf) -> [{name,get()}] ; get() -> Uint8Array. */
(function(){
var LB=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258],
    LE=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0],
    DB=[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577],
    DE=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13],
    CL=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
function mk(lens,off,n){
  var t={c:new Uint16Array(16),s:new Uint16Array(n)},i,offs=new Uint16Array(16),sum=0;
  for(i=0;i<n;i++)t.c[lens[off+i]]++;
  t.c[0]=0;
  for(i=0;i<16;i++){offs[i]=sum;sum+=t.c[i];}
  for(i=0;i<n;i++)if(lens[off+i])t.s[offs[lens[off+i]]++]=i;
  return t;
}
function inflate(src,start,outLen){
  var out=new Uint8Array(outLen),op=0,sp=start,bitbuf=0,bitcnt=0;
  function bit(){if(!bitcnt){bitbuf=src[sp++];bitcnt=8;}var b=bitbuf&1;bitbuf>>=1;bitcnt--;return b;}
  function bits(n){var v=0,i;for(i=0;i<n;i++)v|=bit()<<i;return v;}
  function sym(t){var sum=0,cur=0,len=0;do{cur=2*cur+bit();len++;sum+=t.c[len];cur-=t.c[len];}while(cur>=0&&len<16);if(len>15)throw new Error("bad data");return t.s[sum+cur];}
  var fl=null,fd=null;
  function fixed(){
    if(fl)return;var l=new Uint8Array(288),i;
    for(i=0;i<144;i++)l[i]=8;for(;i<256;i++)l[i]=9;for(;i<280;i++)l[i]=7;for(;i<288;i++)l[i]=8;
    fl=mk(l,0,288);var d=new Uint8Array(30);for(i=0;i<30;i++)d[i]=5;fd=mk(d,0,30);
  }
  function codes(lt,dt){
    for(;;){
      var s=sym(lt);
      if(s<256){if(op>=outLen)throw new Error("overflow");out[op++]=s;}
      else if(s===256)return;
      else{
        s-=257;var len=LB[s]+bits(LE[s]),ds=sym(dt),dist=DB[ds]+bits(DE[ds]);
        if(dist>op)throw new Error("bad distance");
        for(var i=0;i<len;i++){if(op>=outLen)throw new Error("overflow");out[op]=out[op-dist];op++;}
      }
    }
  }
  var last;
  do{
    last=bit();var type=bits(2);
    if(type===0){
      bitcnt=0;var ln=src[sp]|(src[sp+1]<<8);sp+=4;
      for(var k=0;k<ln;k++)out[op++]=src[sp++];
    }else if(type===1){fixed();codes(fl,fd);}
    else if(type===2){
      var hl=bits(5)+257,hd=bits(5)+1,hc=bits(4)+4,lens=new Uint8Array(320),i;
      for(i=0;i<hc;i++)lens[CL[i]]=bits(3);
      var ct=mk(lens,0,19);
      var n=0;lens=new Uint8Array(320);
      while(n<hl+hd){
        var s=sym(ct),rep,v;
        if(s<16){lens[n++]=s;}
        else{
          if(s===16){v=lens[n-1];rep=3+bits(2);}
          else if(s===17){v=0;rep=3+bits(3);}
          else{v=0;rep=11+bits(7);}
          while(rep--)lens[n++]=v;
        }
      }
      codes(mk(lens,0,hl),mk(lens,hl,hd));
    }else throw new Error("bad block");
  }while(!last);
  return out;
}
function u16(b,o){return b[o]|(b[o+1]<<8);}
function u32(b,o){return (b[o]|(b[o+1]<<8)|(b[o+2]<<16)|(b[o+3]<<24))>>>0;}
function entries(buf){
  var b=new Uint8Array(buf),i,e=-1;
  for(i=b.length-22;i>=0&&i>b.length-70000;i--){if(b[i]===0x50&&b[i+1]===0x4b&&b[i+2]===5&&b[i+3]===6){e=i;break;}}
  if(e<0)throw new Error("not a zip");
  var n=u16(b,e+10),p=u32(b,e+16),list=[];
  for(i=0;i<n;i++){
    if(u32(b,p)!==0x02014b50)break;
    var method=u16(b,p+10),csz=u32(b,p+20),usz=u32(b,p+24),nl=u16(b,p+28),xl=u16(b,p+30),cl=u16(b,p+32),lo=u32(b,p+42),name="",k;
    for(k=0;k<nl;k++)name+=String.fromCharCode(b[p+46+k]);
    try{name=decodeURIComponent(escape(name));}catch(e1){}
    (function(method,csz,usz,lo,name){
      list.push({name:name,size:usz,get:function(){
        var ln=u16(b,lo+26),lx=u16(b,lo+28),ds=lo+30+ln+lx;
        if(method===0)return b.subarray(ds,ds+usz);
        if(method===8)return inflate(b,ds,usz);
        throw new Error("zip method "+method+" not supported");
      }});
    })(method,csz,usz,lo,name);
    p+=46+nl+xl+cl;
  }
  return list;
}
window.Zip={entries:entries,inflate:inflate};
})();
