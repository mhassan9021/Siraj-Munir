/* Stalker / Ministra portal login (bring your own portal).
   Works only where Mimo has a native helper that can send its own headers:
   the LG webOS helper service and the Android app. A browser page cannot send
   the MAC cookie or the portal's User-Agent, so there the app says so instead.
   No channels are shipped: everything comes from the user's own portal. */
(function(){
var MAG_UA="Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Safari/533.3";
var andSeq=0;

function nativeOK(){return (typeof window.MimoNative!=="undefined"&&window.MimoNative&&window.MimoNative.fetchH)||(typeof window.PalmServiceBridge!=="undefined")||!!window.__portalTest;}
function trimSlash(u){return String(u||"").replace(/\/+$/,"");}
function withScheme(u){u=String(u||"").trim();if(!u)return "";if(!/^https?:\/\//i.test(u))u="http://"+u;return trimSlash(u);}
function bases(portal){
  var u=withScheme(portal),out=[];
  if(!u)return out;
  out.push(u);
  if(!/\/c$/i.test(u)&&!/\/stalker_portal/i.test(u)){out.push(u+"/c");out.push(u+"/stalker_portal/c");}
  return out;
}
function cookieFor(mac){return "mac="+encodeURIComponent(String(mac||"").replace(/[^0-9A-Fa-f:]/g,""))+"; stb_lang=en; timezone=Europe%2FLondon; adid=;";
}

/* one request, through whichever helper this device has */
function req(url,headers,ms){
  headers=headers||{};
  return new Promise(function(res,rej){
    if(typeof window.MimoNative!=="undefined"&&window.MimoNative&&window.MimoNative.fetchH){
      var cb="__sk"+(++andSeq);
      window[cb]=function(j){
        window[cb]=null;
        var m;try{m=JSON.parse(j);}catch(e){return rej(new Error("helper reply"));}
        if(m.error)return rej(new Error(String(m.error)));
        var parts=[],off=0,chunk=m.chunk||200000;
        var next=function(){
          if(off>=m.len)return Promise.resolve();
          var b64;try{b64=window.MimoNative.read(m.id,off);}catch(e){return Promise.reject(e);}
          parts.push(b64||"");off+=chunk;return next();
        };
        next().then(function(){
          var txt="";
          try{txt=decodeB64(parts.join(""));}catch(e){return rej(new Error("helper text"));}
          res({status:m.status,text:txt});
        },rej);
      };
      try{window.MimoNative.fetchH(cb,String(url),MAG_UA,ms||15000,JSON.stringify(headers));}catch(e){window[cb]=null;rej(e);}
      return;
    }
    if(typeof window.PalmServiceBridge!=="undefined"){
      var done=false,t=setTimeout(function(){if(!done){done=true;rej(new Error("helper timeout"));}},ms||18000);
      try{
        var b=new window.PalmServiceBridge();
        b.onservicecallback=function(m){
          if(done)return;done=true;clearTimeout(t);
          var r;try{r=JSON.parse(m);}catch(e){return rej(new Error("helper reply"));}
          if(r.returnValue===false)return rej(new Error(r.errorText||r.error||"helper failed"));
          if(r.error)return rej(new Error(String(r.error)));
          res({status:r.status||200,text:r.text||""});
        };
        b.call("luna://io.byoplayer.tv.service/fetch",JSON.stringify({url:String(url),ua:MAG_UA,headers:headers,timeout:ms||15000}));
      }catch(e){done=true;clearTimeout(t);rej(e);}
      return;
    }
    /* browser: only used by the test page. A real device has no helper here. */
    if(window.__portalTest){
      fetch(url,{headers:headers}).then(function(r){return r.text().then(function(x){res({status:r.status,text:x});});},rej);
      return;
    }
    rej(new Error("Portal login needs the LG or Android app"));
  });
}
function decodeB64(s){
  var bin=atob(s),out="",i=0;
  for(;i<bin.length;i++)out+=String.fromCharCode(bin.charCodeAt(i));
  try{return decodeURIComponent(escape(out));}catch(e){return out;}
}
function jget(txt){
  var s=String(txt||"").replace(/^\uFEFF/,"").trim();
  try{return JSON.parse(s);}catch(e){}
  var a=s.indexOf("{"),b=s.lastIndexOf("}");
  if(a>=0&&b>a){try{return JSON.parse(s.slice(a,b+1));}catch(e){}}
  return null;
}
function api(base,query,headers,ms){
  return req(base+"/portal.php?"+query,headers,ms).then(function(r){
    var j=jget(r.text);
    if(!j)throw new Error("The portal did not answer like a Stalker portal (HTTP "+r.status+").");
    if(j.error)throw new Error(String(j.error));
    return j.js||j;
  });
}
function handshake(base,mac,ms){
  var h={"User-Agent":MAG_UA,"Cookie":cookieFor(mac),"Accept":"*/*","X-User-Agent":"Model: MAG250; Link: WiFi"};
  return api(base,"type=stb&action=handshake&token=&JsHttpRequest=1-xml",h,ms).then(function(js){
    var tok=js&&(js.token||js.random);
    if(!tok)throw new Error("The portal did not give a login token.");
    return tok;
  });
}
function authed(base,mac,token){
  return {"User-Agent":MAG_UA,"Cookie":cookieFor(mac),"Authorization":"Bearer "+token,"Accept":"*/*","X-User-Agent":"Model: MAG250; Link: WiFi"};
}
function channelList(base,mac,token,ms){
  var h=authed(base,mac,token);
  return api(base,"type=itv&action=get_all_channels",h,ms).then(function(js){
    var data=(js&&js.data)||[];
    if(!data.length)throw new Error("The portal answered but returned no channels. The MAC may not be registered for this portal.");
    return data;
  });
}
function genres(base,mac,token,ms){
  return api(base,"type=itv&action=get_genres",authed(base,mac,token),ms).catch(function(){return [];});
}
function playUrl(base,ch,token){
  var cmd=String(ch.cmd||"").replace(/^(ffmpeg|auto)\s+/i,"").trim();
  if(cmd){
    if(/^https?:\/\//i.test(cmd))return cmd;
    if(cmd.charAt(0)==="/")return base.replace(/\/c$/i,"")+cmd;
  }
  return base+"/play/live.php?mac=&stream="+encodeURIComponent(ch.id||"")+"&play_token="+encodeURIComponent(token||"");
}
function load(src){
  return new Promise(function(res,rej){
    if(!nativeOK())return rej(new Error("Portal login needs the LG or Android app. On this device add the provider's M3U link instead."));
    var mac=String(src.mac||"").trim().toUpperCase();
    if(!/^([0-9A-F]{2}[:-]){5}[0-9A-F]{2}$/.test(mac))return rej(new Error("That MAC address does not look right. It looks like 00:1A:79:12:34:56."));
    var cands=bases(src.portal);
    if(!cands.length)return rej(new Error("Enter the portal address first."));
    var i=0,lastErr=null;
    var tryNext=function(){
      if(i>=cands.length)return rej(lastErr||new Error("Could not reach the portal."));
      var base=cands[i++];
      return handshake(base,mac,15000).then(function(token){
        return channelList(base,mac,token,20000).then(function(data){
          return genres(base,mac,token,15000).then(function(gs){
            var gmap={};
            (gs||[]).forEach(function(g){if(g&&g.id!=null)gmap[String(g.id)]=String(g.title||g.name||"");});
            var items=[];
            data.forEach(function(c){
              if(!c||c.id==null)return;
              var url=playUrl(base,c,token);
              if(!/^https?:\/\//i.test(url))return;
              var name=String(c.name||c.title||("Channel "+c.id));
              items.push({id:"sk-"+c.id,name:name,logo:String(c.logo||""),cat:gmap[String(c.tv_genre_id)]||"Portal channels",type:"live",url:url});
            });
            if(!items.length)return rej(new Error("The portal listed channels but none had a playable address."));
            res({items:items,base:base,token:token});
          });
        });
      }).catch(function(e){lastErr=e;return tryNext();});
    };
    tryNext();
  });
}
window.Stalker={load:load,nativeOK:nativeOK,withScheme:withScheme,bases:bases,playUrl:playUrl,cookieFor:cookieFor,MAG_UA:MAG_UA};
})();
