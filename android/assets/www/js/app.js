/* 0.9.179: webOS TV 3.x ships Chromium 38 (LG's own engine table). Three things
   the app uses do not exist there, and each one stops it dead rather than
   degrading: fetch is the whole network, and closest and NodeList.forEach are
   used all over the lists and rows. They are added once here, and every
   browser that already has them is left untouched. */
(function(){
  if(!window.fetch){
    var dec=function(buf){
      if(window.TextDecoder){try{return new TextDecoder("utf-8").decode(new Uint8Array(buf));}catch(e){}}
      var b=new Uint8Array(buf),o="";for(var i=0;i<b.length;i++)o+=String.fromCharCode(b[i]);return o;
    };
    window.fetch=function(url,opt){
      opt=opt||{};
      return new Promise(function(res,rej){
        var x=new XMLHttpRequest();
        try{x.open(opt.method||"GET",String(url),true);x.responseType="arraybuffer";}catch(e){rej(e);return;}
        if(opt.headers){for(var k in opt.headers){if(Object.prototype.hasOwnProperty.call(opt.headers,k)){try{x.setRequestHeader(k,opt.headers[k]);}catch(e){}}}}
        if(opt.signal&&opt.signal.addEventListener){opt.signal.addEventListener("abort",function(){try{x.abort();}catch(e){}});}
        x.onload=function(){
          var st=x.status||0,buf=x.response||new ArrayBuffer(0);
          res({ok:st>=200&&st<300,status:st,statusText:x.statusText||"",
            headers:{get:function(n){try{return x.getResponseHeader(n);}catch(e){return null;}}},
            text:function(){return Promise.resolve(dec(buf));},
            json:function(){return Promise.resolve(dec(buf)).then(function(t){return JSON.parse(t);});},
            arrayBuffer:function(){return Promise.resolve(buf);},
            blob:function(){return Promise.resolve(new Blob([buf]));}});
        };
        x.onerror=function(){rej(new TypeError("Network request failed"));};
        x.ontimeout=function(){rej(new TypeError("Network request timed out"));};
        try{x.send(opt.body===undefined?null:opt.body);}catch(e){rej(e);}
      });
    };
  }
  if(window.Element&&!Element.prototype.closest){
    Element.prototype.closest=function(sel){
      var n=this;
      while(n&&n.nodeType===1){
        if(n.matches){if(n.matches(sel))return n;}
        else if(n.msMatchesSelector&&n.msMatchesSelector(sel))return n;
        n=n.parentNode;
      }
      return null;
    };
  }
  if(window.NodeList&&!NodeList.prototype.forEach){
    NodeList.prototype.forEach=function(fn,ctx){for(var i=0;i<this.length;i++)fn.call(ctx,this[i],i,this);};
  }
})();
(function(){
var $=function(id){return document.getElementById(id);};
var K=Nav.KEY, ROW_MAX=24, ROW_CHUNK=6;
var st={tab:"home",view:"rows",data:{live:[],movies:[],series:[]},loaded:false,query:"",gridList:[],gridTitle:"",hint:"Hold OK on a title to add or remove a favourite",hero:null};
var player={items:[],idx:0,hls:null,live:false,osdTimer:0,histOn:false};
var lastFocus=null, rowState={defs:[],n:0};

/* 0.9.97: a panel font does not always carry the arrow characters, and a missing
   glyph shows up as an empty box on his TV. Every arrow is now a box with
   borders, made here and nowhere else. el() swaps any arrow character it is
   handed for the drawn one, so no screen can bring the character back. */
var ARW_CH=/[\u25BE\u25BC\u25B8\u25B6\u203A\u2039\u2190\u2192\u2304\u275A\u2715\u2716]/;
function arw(kind){var s=document.createElement("span");s.className="arw "+kind;s.setAttribute("aria-hidden","true");return s;}
function setPIco(btn,kind){if(!btn)return;btn.textContent="";btn.appendChild(arw(kind));}
function arwKind(t){
  if(/[\u25BE\u25BC\u2304]/.test(t))return "down";
  if(/[\u275A]/.test(t))return "pause";
  if(/[\u2715\u2716]/.test(t))return "x";
  if(/[\u2039\u2190]/.test(t))return "chev l";
  if(/[\u203A\u2192]/.test(t))return "chev r";
  return "play";
}
function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;
  if(text!=null){
    e.textContent=window.I18N?I18N.t(text):text;
    var t=String(e.textContent);
    if(ARW_CH.test(t)){
      var k=arwKind(t),a=arw(k);
      e.textContent=t.replace(/[\u25BE\u25BC\u25B8\u25B6\u203A\u2039\u2190\u2192\u2304\u275A]/g,"").replace(/\s+$/,"");
      if(k==="down")e.appendChild(a);else e.insertBefore(a,e.firstChild);
    }
  }
  return e;}
var barT=0;
function showBar(){var b=$("status");if(!b)return;var pl=$("player");if(pl&&!pl.classList.contains("hidden")){b.style.opacity="0";return;}
  if(!b.textContent&&typeof st!=="undefined"&&st.hint)b.textContent=st.hint;
  b.style.opacity="1";clearTimeout(barT);barT=setTimeout(function(){b.style.opacity="0";},5000);}
function setStatus(m){$("status").textContent=window.I18N?I18N.t(m):m;showBar();}

var FREE_PL=[["all","All free channels"],["ar","Arabic-language channels"],["reg","Arab-region national TV"],["world","World news"],["sp","Sports and entertainment"],["doc","Documentary and culture"],["kids","Kids"],["rel","Religion"]];
function isAr(c){return /Arabic|Arabi\b|Jazeera Mubasher|Hadath|^Al Arabiya( Business| Programs)?$|Nile|Oman|Qatar|KTV|Sky News Arabia/.test(c.name);}
function inPl(c,pl){var cat=c.cat||"News";
  if(pl==="all")return true;if(pl==="ar")return isAr(c);if(pl==="reg")return /Nile|Oman|Qatar|KTV/.test(c.name);
  if(pl==="world")return cat==="News"&&!isAr(c);if(pl==="sp")return cat==="Sports"||cat==="Entertainment";
  if(pl==="doc")return cat==="Documentary"||cat==="Movies and Culture";if(pl==="kids")return cat==="Kids";if(pl==="rel")return cat==="Religion";return true;}
function freePlList(){var a=window.FREE_CHANNELS||[];return FREE_PL.filter(function(p){return a.some(function(c){return inPl(c,p[0]);});});}
function freeChans(){var pl=Store.prefs().freePl||"all";return (window.FREE_CHANNELS||[]).filter(function(c){return inPl(c,pl);});}
/* Store builds ship with no bundled channel catalogue. One flag in config.js,
   false by default, turns the whole free-channels feature off; the GitHub and
   web builds leave it false and behave exactly as before. js/freech.js is not
   edited: the store package simply carries an empty catalogue. */
var STORE_BUILD=!!(window.APP_CONFIG&&window.APP_CONFIG.storeBuild);
/* 0.9.242: the bundled list of public broadcaster feeds is a per-target decision, not
   a store-build one. The Samsung package and the phone build ship without it, because
   the store listing says the app carries no channels and a reviewer would see the list;
   the LG package and the PC build keep it. One flag in config.js, set by each build:
   freeChannels false turns the whole feature off, catalogue included. */
var FREE_OFF=!!(STORE_BUILD||(window.APP_CONFIG&&window.APP_CONFIG.freeChannels===false));
if(FREE_OFF)window.FREE_CHANNELS=[];
var FREE_SRC={id:"free",name:"Free channels",kind:"free"};
function allSources(){return Store.sources().concat(FREE_OFF?[]:[FREE_SRC]);}
function activeSource(){var id=Store.active();if(id==="free")return FREE_OFF?null:FREE_SRC;return Store.sources().filter(function(s){return s.id===id;})[0]||null;}

/* ---------- playlist files kept on the device ---------- */
var fileMem={};   /* text for this session, so a large file is read once */
function hasFilePicker(){
  try{
    if(window.webOS||window.tizen||window.PalmSystem)return false;
    var ua=navigator.userAgent||"";
    if(/Web0S|webOS|SmartTV|Tizen|NetCast|HbbTV|BRAVIA/i.test(ua))return false;
    var i=document.createElement("input");
    return !!(window.FileReader&&i.files!==undefined);
  }catch(e){return false;}
}
function fileTitle(name){
  var s=String(name||"").replace(/^.*[\\\/]/,"").replace(/\.(m3u8?|txt)$/i,"");
  return (s||"My playlist").slice(0,60);
}
function looksLikeM3U(text){return /#EXTM3U|#EXTINF|#EXTGRP|^https?:\/\//im.test(String(text||""));}
function pickFile(cb){
  var inp=document.createElement("input");
  inp.type="file";
  inp.accept=".m3u,.m3u8,audio/x-mpegurl,application/x-mpegurl,application/vnd.apple.mpegurl,text/plain";
  inp.setAttribute("aria-hidden","true");
  inp.style.position="fixed";inp.style.left="-3000px";inp.style.top="0";inp.style.width="1px";inp.style.height="1px";inp.style.opacity="0";
  document.body.appendChild(inp);
  var done=false;
  function cleanup(){if(done)return;done=true;setTimeout(function(){try{document.body.removeChild(inp);}catch(e){}},0);}
  inp.onchange=function(){
    var f=inp.files&&inp.files[0];
    if(!f){cleanup();return;}
    cb(f);cleanup();
  };
  var onFocus=function(){
    window.removeEventListener("focus",onFocus,true);
    setTimeout(function(){if(!inp.files||!inp.files.length)cleanup();},1500);
  };
  window.addEventListener("focus",onFocus,true);
  try{inp.click();}catch(e){cleanup();setStatus("This device has no file picker. Add a playlist link instead.");}
  return inp;
}
function readTextSmart(f,cb){
  var mb=(f.size||0)/1048576;
  setStatus("Reading "+f.name+(mb>=0.1?" ("+(Math.round(mb*10)/10)+" MB)":"")+"...");
  function finish(text){
    text=String(text||"");
    if(text.charCodeAt(0)===0xFEFF)text=text.slice(1);
    cb(text);
  }
  var fr=new FileReader();
  fr.onerror=function(){setStatus("Could not read that file.");};
  fr.onload=function(){
    var text=String(fr.result||"");
    if(text.indexOf("\uFFFD")>=0){   /* not UTF-8: try windows-1256, common for Arabic playlists */
      try{
        var f2=new FileReader();
        f2.onload=function(){var t2=String(f2.result||"");finish(t2.indexOf("\uFFFD")<0?t2:text);};
        f2.onerror=function(){finish(text);};
        f2.readAsText(f,"windows-1256");
        return;
      }catch(e){}
    }
    finish(text);
  };
  try{fr.readAsText(f,"UTF-8");}catch(e){setStatus("Could not read that file.");}
}
function importPlaylistFile(nameHint,replace){
  if(!hasFilePicker()){setStatus("This device has no file picker. Add a playlist link instead.");return;}
  pickFile(function(f){
    readTextSmart(f,function(text){
      if(!looksLikeM3U(text)){setStatus("That file does not look like an M3U playlist.");return;}
      var nm=String(nameHint||"").replace(/^\s+|\s+$/g,"")||fileTitle(f.name);
      var src=replace||{name:nm,kind:"file"};
      src.kind="file";src.fileName=f.name||"playlist.m3u";src.fileSize=f.size||text.length;src.savedAt=Date.now();src.name=nm;
      if(replace){
        var all=Store.sources();
        all.forEach(function(x){if(x.id===replace.id){x.name=nm;x.kind="file";x.fileName=src.fileName;x.fileSize=src.fileSize;x.savedAt=src.savedAt;}});
        Store.saveSources(all);Store.setActive(replace.id);
      }else Store.addSource(src);
      fileMem[src.id]=text;
      setStatus("Saving the file...");
      FileStore.put(src.id,text,function(err){
        if(err)setStatus("This device could not keep the file. It plays now, but import it again after restarting.");
        else setStatus("Imported "+src.fileName+". Loading...");
        loadSource(src);
      });
    });
  });
}
function rememberFocus(){var a=document.activeElement;if(a&&a.classList&&a.classList.contains("f"))lastFocus=a;}
function restoreFocus(){var t=lastFocus;if(t&&document.body.contains(t)){t.focus({preventScroll:true});return;}var c=document.querySelector("#content .f")||document.querySelector(".tab.on");if(c)c.focus({preventScroll:true});}
function cssUrl(u){return 'url("'+String(u||"").replace(/["\\\n\r]/g,"")+'")';}

/* ---------- data loading ---------- */
function fetchT(url,ms,raw){
  var lim=ms||40000;
  var ctl=window.AbortController?new AbortController():null, t=setTimeout(function(){if(ctl)ctl.abort();},lim);
  /* 0.9.129: a TV without AbortController (webOS 4 and older, Chromium 53) had
     no timeout at all, so a provider that accepted the connection and never
     answered left the app on "Loading your library" for ever. The race gives
     every request a hard end even there. */
  var p0=fetch(url,ctl?{signal:ctl.signal}:{});
  if(!ctl){
    var slow=new Promise(function(_,rej){setTimeout(function(){var e=new Error("No answer from the server after "+Math.round(lim/1000)+" seconds.");e.name="TimeoutError";rej(e);},lim+1000);});
    p0=Promise.race([p0,slow]);
  }
  return p0.then(function(r){clearTimeout(t);if(!r.ok&&!raw)throw new Error("Server answered "+r.status);if(raw==="keep")return r;if(!r.ok){return r.text().then(function(tx){throw new Error("Server answered HTTP "+r.status+(tx?": "+tx.replace(/\s+/g," ").trim().slice(0,70):"")+" (wrong login, expired account, or blocked).");});}return r;});
}
function bytesToText(buf){
  var u=new Uint8Array(buf);
  var done=function(b){try{return new TextDecoder("utf-8").decode(b).replace(/^\uFEFF/,"");}catch(e){var o="";for(var i=0;i<b.length;i++)o+=String.fromCharCode(b[i]);return o;}};
  if(u.length>2&&u[0]===0x1f&&u[1]===0x8b){
    if(window.DecompressionStream){
      try{var ds=new DecompressionStream("gzip");var rs=new Response(new Blob([u]).stream().pipeThrough(ds));return rs.arrayBuffer().then(function(x){return done(new Uint8Array(x));});}catch(e){}
    }
    return Promise.reject(new Error("The playlist is gzip-compressed and this TV cannot unpack it."));
  }
  return Promise.resolve(done(u));
}
/* ---- native helper service (webOS only): fetches with a chosen User-Agent, no browser limits ---- */
var UAS=["VLC/3.0.18 LibVLC/3.0.18","IPTVSmartersPro/3.1.5","okhttp/4.9.3"];
function sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
function mask(u){u=String(u||"");return u.length<=4?u.replace(/./g,"*")+" ("+u.length+" chars)":u.slice(0,2)+"***"+u.slice(-2)+" ("+u.length+" chars)";}
/* 0.9.61: on a TV where the helper service was never installed (for example a package without it), the first call says
   "Service does not exist". From then on the app treats the helper as absent, so the QR buttons disappear and
   fetches go through the browser instead of a service that is not there. */
var SVCDEAD=false;
function svcOK(){return typeof window.PalmServiceBridge!=="undefined"&&!SVCDEAD;}
/* ---- Android WebView bridge (MimoNative): same role as the luna helper on webOS ---- */
var andSeq=0;
function andOK(){return typeof window.MimoNative!=="undefined";}
/* 0.9.264: which build is this? About used to carry one set of sentences for
   every package, so the Windows build told people to open Safari and the
   Samsung build reported the LG helper as "not available", which reads like a
   fault. Each platform now says what is true for it. */
function PLATFORM(){
  try{
    if(window.webOS)return "webos";
    if(window.tizen)return "tizen";
    if(typeof window.MimoNative!=="undefined")return "android";
  }catch(e){}
  var ua=String(navigator.userAgent||"");
  var electron=/Electron\//i.test(ua);
  if(/iPhone|iPad|iPod/i.test(ua))return "ios";
  if(electron)return /Macintosh|Mac OS X/i.test(ua)?"mac":"windows";
  if(/Windows NT/i.test(ua))return "windows";
  if(/Macintosh|Mac OS X/i.test(ua))return "mac";
  if(/Android/i.test(ua))return "android";
  return "web";
}
function isDesktopShell(){var p=PLATFORM();return p==="windows"||p==="mac";}
/* 0.9.258: on the Android shell the page is scaled twice - the WebView zooms the
   1920 wide document to the panel, and this app scales the canvas to the visible
   area - and the hardware video plane does not always follow either. On a 4K set
   that draws the picture at layout pixels, which is a 1924 pixel box across half
   a 3840 pixel panel: the picture in one corner and black everywhere else, while
   the rest of the UI looks right. The video therefore gets its own layer: a child
   of the body, outside the scaled canvas, pinned to the real viewport and sized
   in real CSS pixels, so it needs no scaling at all. */
function andVidLayer(){return typeof window.MimoNative!=="undefined"&&document.documentElement.classList.contains("andvid");}
function andVidSetup(){
  if(!andOK())return false;
  try{
    var v=document.getElementById("video");
    if(!v||document.documentElement.classList.contains("andvid"))return false;
    var a=document.getElementById("app");
    document.body.insertBefore(v,a||null);
    document.documentElement.classList.add("andvid");
    return true;
  }catch(e){return false;}
}
function andVidBox(){return {w:Math.max(320,Math.round(window.innerWidth||1920)),h:Math.max(240,Math.round(window.innerHeight||1080))};}
function andRead(id,off){return new Promise(function(res,rej){var s;try{s=window.MimoNative.read(id,off);}catch(e){return rej(e);}res(s||"");});}
function andFetch(url,ua,ms){
  return new Promise(function(res,rej){
    var cb="__andcb"+(++andSeq);
    window[cb]=function(j){
      window[cb]=null;
      var m;try{m=JSON.parse(j);}catch(e){return rej(new Error("helper bad reply"));}
      if(m.error)return rej(new Error(String(m.error)));
      var parts=[],off=0,chunk=m.chunk||200000;
      var next=function(){
        if(off>=m.len)return Promise.resolve();
        return andRead(m.id,off).then(function(b64){parts.push(b64);off+=chunk;return next();});
      };
      next().then(function(){
        var buf=Subs.b64ToBuf(parts.join(""));
        return bytesToText(new Uint8Array(buf)).then(function(text){
          res({status:m.status,type:m.type||"",bytes:m.len,text:text,head:text.replace(/\s+/g," ").trim().slice(0,70),finalUrl:m.finalUrl||url,via:ua,_buf:buf});
        });
      },rej);
    };
    try{window.MimoNative.fetch(cb,String(url),ua?String(ua):"",ms||15000);}catch(e){window[cb]=null;rej(e);}
  });
}
function luna(method,params,ms){
  return new Promise(function(res,rej){
    var done=false,t=setTimeout(function(){if(!done){done=true;rej(new Error("helper timeout"));}},ms||18000);
    try{
      var b=new window.PalmServiceBridge();
      b.onservicecallback=function(m){
        if(done)return;done=true;clearTimeout(t);
        var r;try{r=JSON.parse(m);}catch(e){return rej(new Error("helper bad reply"));}
        if(r.returnValue===false){var et=String(r.errorText||r.error||"helper failed");if(/does not exist|no such service|not exist/i.test(et))SVCDEAD=true;return rej(new Error(et));}
        res(r);
      };
      b.call("luna://io.byoplayer.tv.service/"+method,JSON.stringify(params));
    }catch(e){clearTimeout(t);if(!done){done=true;rej(e);}}
  });
}
function svcFetch(url,ua,ms){
  if(andOK())return andFetch(url,ua,ms);
  return luna("fetch",{url:url,ua:ua,timeout:ms||15000},(ms||15000)+4000).then(function(m){
    var parts=[],off=0,chunk=m.chunk||200000;
    var next=function(){
      if(off>=m.len)return Promise.resolve();
      return luna("read",{id:m.id,offset:off},15000).then(function(r){parts.push(r.text||"");off+=chunk;return next();});
    };
    return next().then(function(){
      var text=parts.join("");
      return {status:m.status,type:m.type||"",bytes:m.bytes,text:text,head:text.replace(/\s+/g," ").trim().slice(0,70),finalUrl:m.finalUrl||url,via:ua};
    });
  });
}
function browserDiag(url,ms){
  return fetchT(url,ms,"keep").then(function(r){
    var type=r.headers&&r.headers.get?(r.headers.get("content-type")||""):"";
    return r.arrayBuffer().then(function(buf){return bytesToText(buf).then(function(text){
      return {status:r.status,type:type,bytes:buf.byteLength,text:text,head:text.replace(/\s+/g," ").trim().slice(0,70),finalUrl:r.url||url};
    });});
  });
}
/* resolves a diag for HTTP < 400; otherwise tries the helper with other User-Agents; throws a readable error */
function getDiag(url,ms,uaCount){
  return browserDiag(url,ms).then(function(d){return {d:d};},function(e){return {e:e};}).then(function(r){
    if(r.d&&r.d.status<400)return r.d;
    if(!svcOK()&&!andOK()){
      if(r.d)throw new Error("Server answered HTTP "+r.d.status+" (wrong login, expired account, or blocked).");
      throw r.e;
    }
    var i=0,notes=[],lastHttp=r.d?r.d.status:0,maxUA=Math.min(uaCount||2,UAS.length);
    if(r.d&&r.d.status===429)throw new Error("Server answered HTTP 429 (too many requests, the provider is rate limiting).");
    var tryNext=function(){
      if(i>=maxUA){
        var base=r.d?"Server answered HTTP "+r.d.status:"Could not connect";
        throw new Error(base+" in the browser and with "+notes.length+" other User-Agents ("+notes.join("; ")+").");
      }
      var ua=UAS[i++];
      return svcFetch(url,ua,ms?Math.min(ms,12000):12000).then(function(d2){
        if(d2.status<400){st.via=ua;return d2;}
        lastHttp=d2.status;notes.push(ua.split("/")[0]+" "+d2.status);return sleep(500).then(tryNext);
      },function(e2){
        var m=(e2&&e2.message)||"failed";
        if(/not exist|not found|unknown service|ServiceNotExist/i.test(m)){throw new Error((r.d?"Server answered HTTP "+r.d.status:"Could not connect")+" (helper service not installed on this TV).");}
        notes.push(ua.split("/")[0]+" "+m);if(/timeout|ECONN|ENOTFOUND|EHOSTUNREACH|ETIMEDOUT|EAI_AGAIN|ENETUNREACH/i.test(m)){throw new Error((r.d?"Server answered HTTP "+r.d.status:"Could not connect")+"; helper: "+m+".");}return tryNext();
      });
    };
    return tryNext();
  });
}
function diagText(d){return "HTTP "+d.status+", "+d.bytes+" bytes"+(d.type?", type "+d.type.split(";")[0]:"")+(d.head?", starts with: \""+d.head+"\"":", empty reply");}
function explainBad(d,what){
  var t=d.text||"", h=t.slice(0,300).toLowerCase(), why;
  if(!d.bytes) why="The server sent an empty reply. The provider may block this app or the login is wrong or expired.";
  else if(/<html|<!doctype|<body/.test(h)) why="The server sent a web page, not a "+what+". Likely a login page, a block page or a wrong address.";
  else if(/user_info|"auth"|server_info/.test(h)) why="This looks like an Xtream login reply, not a playlist. Use the Xtream login option.";
  else if(/expired|banned|disabled|invalid|denied|forbidden/.test(h)) why="The server refused it: "+d.head+".";
  else why="The reply is not in a format this app understands.";
  return why+" ["+diagText(d)+"]";
}
function xtreamFromUrl(u){
  var m=/^(https?:\/\/[^\/?#]+)(?:\/[^?#]*)?\?(.*)$/i.exec(u||"");if(!m)return null;
  if(!/get\.php|player_api|\/playlist/i.test(u)&&!/username=/i.test(m[2]))return null;
  var q={};m[2].split("&").forEach(function(kv){var i=kv.indexOf("=");if(i>0)q[kv.slice(0,i).toLowerCase()]=decodeURIComponent(kv.slice(i+1).replace(/\+/g," "));});
  if(!q.username||!q.password)return null;
  return {kind:"xtream",server:m[1],user:q.username,pass:q.password};
}
function maskUrl(u){return String(u).replace(/(username=)[^&]*/i,"$1***").replace(/(password=)[^&]*/i,"$1***");}
function serverVariants(raw){
  var t=String(raw||"").trim(),m=/^(https?):\/\//i.exec(t),scheme=m?m[1].toLowerCase():"",rest=t.replace(/^https?:\/\//i,"");
  rest=rest.replace(/[?#].*$/,"");
  var slash=rest.indexOf("/"),hostport=slash<0?rest:rest.slice(0,slash),path=slash<0?"":rest.slice(slash);
  path=path.replace(/\/(player_api|get|panel_api|xmltv)\.php.*$/i,"").replace(/\/c\/?$/i,"").replace(/\/+$/,"");
  var hm=/^(.*?)(?::(\d+))?$/.exec(hostport),host=hm[1],port=hm[2]||"";
  var out=[],seen={};
  var add=function(sc,h,pt,pa){var u=sc+"://"+h+(pt?":"+pt:"")+pa;if(!seen[u]){seen[u]=1;out.push(u);}};
  /* 0.9.252: on an https page the browser refuses every http address before the
     request leaves, so those variants are dropped instead of being tried and
     reported as a connection failure. The https ones are tried first because
     they are the only ones that can answer here. */
  var httpsPage=(typeof location!=="undefined"&&location.protocol==="https:");
  var schemes=httpsPage?["https"]:(scheme?[scheme,scheme==="http"?"https":"http"]:["http","https"]);
  schemes.forEach(function(sc){add(sc,host,port,path);});
  if(path)schemes.forEach(function(sc){add(sc,host,port,"");});
  if(port)schemes.forEach(function(sc){add(sc,host,"",path);if(path)add(sc,host,"","");});
  return out;
}
/* The wait guard lives in memory only: a new app start or a new install never inherits it. It applies only after a real failed try in this session. */
var G={last:0,sig:""},inflightX={};
function loadXtream(src,probe){
  var key=(probe?"p|":(LD?"b|":"f|"))+String(src.server)+"|"+src.user+"|"+src.pass;
  if(inflightX[key])return inflightX[key];
  var pr=loadXtream0(src,probe),clr=function(){delete inflightX[key];};
  inflightX[key]=pr;pr.then(clr,clr);return pr;
}
var LD=null;function ldt(){return LD||st.data;}
function loadXtream0(src,probe){
  var T=ldt();
  var sig=String(src.server)+"|"+src.user+"|"+src.pass,now=Date.now(),cd=0,lt=G.last,ls=G.sig;
  try{cd=+localStorage.getItem("mimo.cool")||0;}catch(e){}
  if(now<cd)return Promise.reject(new Error("The provider blocked this TV for too many tries (HTTP 429). To be safe the app waits "+Math.ceil((cd-now)/60000)+" more minutes before it asks again. Meanwhile check the username (capital letters matter) with Show password."));
  var gap=ls===sig?180000:20000;if(/nogate/.test(location.search)){gap=0;cd=0;}
  if(lt&&now-lt<gap)return Promise.reject(new Error("Not asking the provider again yet, to avoid being blocked. Next try in "+Math.ceil((gap-(now-lt))/1000)+" seconds. If you change the username, password or server it can be tried sooner."));
  G.last=now;G.sig=sig;
  var bases=serverVariants(src.server),tried=[],proven=null,limited=false;
  var who="User \""+src.user+"\" ("+String(src.user||"").length+" chars, upper/lower case matters), password "+String(src.pass||"").length+" chars.";
  /* 0.9.252: an https page cannot fetch an http provider. That is a refusal by
     the browser, not a provider that stayed silent, and the message says so. */
  var mixedPage=(typeof location!=="undefined"&&location.protocol==="https:"&&/^http:\/\//i.test(String(src.server||"")));
  var statusOf=function(m){var x=/HTTP (\d+)/.exec(m||"");return x?+x[1]:0;};
  var note=function(url,e){
    var m=(e&&e.message)||"failed";
    if(typeof location!=="undefined"&&location.protocol==="https:"&&/^http:\/\//i.test(String(url||"")))
      m=I18N.t("refused by the browser: an https page cannot load an http address");
    else if(e&&e.name==="AbortError")m="timed out";
    else if(/^(Failed to fetch|NetworkError|Load failed|TypeError)/i.test(m))m="no connection (wrong address or port, or blocked)";
    tried.push(maskUrl(url)+"  ->  "+m.replace(/ \(wrong login[^)]*\)\.?/,""));
    return m;
  };
  var login=function(base,ep,uaCount){
    var url=Parse.xtreamApi({server:base,user:src.user,pass:src.pass},"").replace("/player_api.php","/"+ep);
    /* 0.9.162: the status bar is on screen, so it says what is happening and
       never the provider's address or the account name. */
    setStatus(I18N.t("Contacting your provider..."));
    return getDiag(url,12000,uaCount||1).then(function(d){
      var info=null;try{info=JSON.parse(d.text);}catch(e){}
      if(info&&info.user_info){
        if(String(info.user_info.auth)==="0")throw {final:"The server answered but rejected the login (wrong username or password, or expired account).\n"+who+"\nURL: "+maskUrl(url)+"\n"+diagText(d)};
        saveAcct(src.id||"",info.user_info);
        return {base:base,info:info};
      }
      proven=base;tried.push(maskUrl(url)+"  ->  "+(info?"JSON but not a login reply":/<html|<!doctype/i.test(d.text.slice(0,300))?"web page, "+diagText(d):diagText(d)));
      return null;
    },function(e){
      var m=note(url,e),sc=statusOf(m);
      if(sc===429)limited=true;
      if(sc>0)proven=base;
      return null;
    });
  };
  var i=0;
  var loop=function(){
    if(limited||i>=bases.length)return Promise.resolve(null);
    var base=bases[i++];
    if(proven&&base!==proven)return loop();
    return login(base,"player_api.php").then(function(r){
      if(r)return r;
      if(limited)return null;
      if(proven===base)return null;
      return sleep(600).then(loop);
    });
  };
  var getM3U=function(){
    if(true||limited||!proven)return Promise.resolve(false);
    var u=proven+"/get.php?username="+encodeURIComponent(src.user)+"&password="+encodeURIComponent(src.pass)+"&type=m3u_plus&output=ts";
    return sleep(800).then(function(){return getDiag(u,20000,1);}).then(function(d){
      var items=Parse.parseM3U(d.text);
      if(items.length){items.forEach(function(it){T[it.type].push(it);});return true;}
      tried.push(maskUrl(u)+"  ->  "+diagText(d));return false;
    },function(e){note(u,e);return false;});
  };
  /* 0.9.167: the six library calls only need the same server, not the login
     answer, so they now start with the login instead of after it. On a provider
     that takes three seconds a call that is three seconds off the start of the
     app instead of six. */
  var libSeq=["get_live_categories","get_live_streams","get_vod_categories","get_vod_streams","get_series_categories","get_series"];
  var libApi=function(a){return getDiag(Parse.xtreamApi(src,a),30000,1).then(function(d){try{return JSON.parse(d.text);}catch(e){return null;}}).catch(function(){return null;});};
  var preLib=Promise.all(libSeq.map(function(a){return libApi(a).then(function(x){loadPTick();return x;});}));
  var buildLib=function(res){
    st.cats={live:res[0]||[],movies:res[2]||[],series:res[4]||[]};
    T.live=Parse.mapXtream(src,"live",res[0],res[1]);
    T.movies=Parse.mapXtream(src,"movies",res[2],res[3]);
    T.series=Parse.mapXtream(src,"series",res[4],res[5]);
    if(!T.live.length&&!T.movies.length&&!T.series.length) throw {final:"Login works but the account has no channels, movies or series listed."};
  };
  var loginDone=loop().then(function(r){
    if(!r){
      if(probe)return Promise.resolve(null);
      return getM3U().then(function(ok){
        if(ok)return "m3u";
        if(limited){try{localStorage.setItem("mimo.cool",String(Date.now()+10*60000));}catch(e){}}
        if(!proven&&!limited){G.last=0;}
        if(limited)throw {final:"The provider is rate limiting this TV (HTTP 429). The app now waits 10 minutes before trying again.\n"+who+"\n"+tried.join("\n")};
        throw {final:"Could not log in. "+who+"\nTried:\n"+tried.join("\n")+"\n"+(proven?"The server answered but not with a login reply. Check the host, port and spelling of the username and password, and compare with the address in your other app.":(mixedPage?I18N.t("This page is served over https and the address you entered is http, so the browser refuses it before it leaves. It is not a wrong address and not a rejected login: the same rule also blocks the player and the channel logos. Use the TV, Windows or Android app, or open a copy of this page over http."):"No address answered: no connection to the provider. Check that the TV is online (Wi-Fi or cable) and the host and port are right. The app will try again by itself."))};
      });
    }
    if(r.base!==src.server&&!probe){
      src.server=r.base;
      try{var all=Store.sources();all.forEach(function(x){if(x.id===src.id)x.server=r.base;});Store.saveSources(all);}catch(e){}
    }
    var info=r.info;
    G.last=0;
    if(probe)return r;
    loadPTick();
    if(info.user_info.status&&!/active/i.test(info.user_info.status)) throw {final:"Account status is "+info.user_info.status+"."};
    var api=function(a){return getDiag(Parse.xtreamApi(src,a),30000,1).then(function(d){try{return JSON.parse(d.text);}catch(e){return null;}}).catch(function(){return null;});};
    /* 0.9.133: the six provider calls used to run one after another, so the
       wait was the sum of all six: on a big library that is the twelve seconds
       he sat through. They are independent, so they now run together and the
       wait is the slowest one, not the total. */
    return r;
  }).catch(function(e){if(e&&e.final)throw new Error(e.final);throw e;});
  if(probe)return loginDone;
  /* 0.9.167: the picture no longer waits for the login answer. The six library
     calls and the login leave together, and the library is built the moment its
     own answers are in; the login only confirms the account behind it. On a
     provider that takes three seconds a call that is the difference between
     waiting for one round and waiting for two. If nothing came back at all the
     login is waited for, because it is the one that can say why. */
  return preLib.then(function(res){
    var any=((res&&res[1])||[]).length||((res&&res[3])||[]).length||((res&&res[5])||[]).length;
    if(!any)return loginDone.then(function(){buildLib(res||[]);});
    buildLib(res);
    /* the login answer lands behind the picture: it only fills in the account
       line and confirms the base, so the app is usable before it arrives */
    loginDone.then(function(){},function(){return null;});
    return res;
  }).catch(function(e){if(e&&e.final)throw new Error(e.final);throw e;});
}
var ADULT=/(\bxxx\b|adult|porn|\b18\s*\+|\+\s*18|erotic|\bsex\b|\u0644\u0644\u0643\u0628\u0627\u0631)/i;
function mergeFree(){
  if(FREE_OFF||Store.prefs().freeCh===false||!window.FREE_CHANNELS)return;
  window.FREE_CHANNELS.forEach(function(c,i){st.raw.live.push({id:"f"+i,name:c.name,logo:"",cat:"Free official channels",type:"live",url:c.url});});
}
/* 0.9.133: a TV starts light. The glow, the zoom and the motion are the three
   things its GPU pays for on every key press, and he asked for the app to be
   lighter; the setting in Performance still turns them back on. */
function tvLike(){
  try{if(window.luna||window.tizen)return true;}catch(e){}
  return /web0s|webos|netcast|tizen|smart-tv|smarttv|hbbtv/i.test(navigator.userAgent||"");
}
function applyPerf(){var p=Store.prefs(),light=(p.perfMode?p.perfMode==="light":tvLike()),b=document.body;
  b.className=b.className.replace(/\b(pf-light|pf-noglow|pf-nozoom|pf-nomotion)\b/g,"").replace(/\s+/g," ");
  if(light)b.className+=" pf-light";
  if(light||p.perfGlow==="off")b.className+=" pf-noglow";
  if(light||p.perfZoom==="off")b.className+=" pf-nozoom";
  if(light||p.perfMotion==="off")b.className+=" pf-nomotion";}
try{applyPerf();}catch(e){}
function applyPrefs(){
  var raw=st.raw;if(!raw)return;
  var pr=Store.prefs(),par=(pr.parental&&pr.parental.on)||profileKids(),sort=pr.sortBy||"provider",out={};
  ["live","movies","series"].forEach(function(t){
    var l=(raw[t]||[]).filter(function(i){return !par||!(ADULT.test(i.cat||"")||ADULT.test(i.name||""));});
    if(sort==="az")l=l.slice().sort(function(a,b){return String(a.name||"").localeCompare(String(b.name||""));});
    else if(sort==="added")l=l.slice().sort(function(a,b){return (b.added||0)-(a.added||0);});
    else if(sort==="year"){var yr=function(i){var m=/\b(19|20)\d\d\b/.exec(i.name||"");return m?+m[0]:0;};l=l.slice().sort(function(a,b){return yr(b)-yr(a);});}
    else if(sort==="rating")l=l.slice().sort(function(a,b){return (b.rating||0)-(a.rating||0);});
    out[t]=l;
  });
  st.data=out;
}
/* 0.9.145: the loading bar is driven by the real load. It used to be a CSS
   animation on an empty bar, and on his set that animation never ran, so the bar
   sat still for the whole wait. Now every finished step of the real work moves
   it: the login, then each of the six provider lists. */
/* 0.9.146: on his set the bar still stood still with the step-driven width,
   because the long part of the wait is one step (the login) and a bar that only
   moves when a step lands looks frozen for the whole of it. It now also walks on
   a plain timer: inside the step it is on, it eases toward just under the next
   step, so the fill is always moving and never claims a step that has not
   landed. The transform and the animation are cleared inline as well as in the
   stylesheet, so an old cached stylesheet cannot freeze the fill off screen. */
var LOADP={done:0,total:0,at:0,timer:null,shown:0,end:0};
function loadPCeil(){return LOADP.total>0?Math.min(100,LOADP.done/LOADP.total*100):0;}
function loadPSet(el,pc){
  if(!el)return;
  var w=(Math.round(pc*10)/10)+"%";
  el.style.width=w;
  el.style.transform="none";
  el.style.animation="none";
  el.style.webkitAnimation="none";
  el.setAttribute("data-pc",String(Math.round(pc)));
  /* 0.9.146: on his set the line painted the first width and then stopped
     updating, which is the opening screen keeping one painted layer. The fill
     is replaced by a fresh node whenever the width moves, so each step is a new
     paint instead of an update to a layer the TV has already cached. */
  var par=el.parentNode,prev=el.getAttribute("data-w");
  if(par&&prev!==w&&(prev===null||Math.abs(parseFloat(w)-parseFloat(prev))>=0.5)){
    var fresh=el.cloneNode(false);
    fresh.setAttribute("data-w",w);
    fresh.style.width=w;
    par.replaceChild(fresh,el);
  }
}
/* 0.9.161: the line walks on its own clock and only ever follows the real work,
   it never jumps. A provider that answers in 200 ms used to fill the whole bar
   in one paint, which reads as a broken line; now it climbs by a fixed step
   every 100 ms and reaches the end only when the library is really in. */
function loadPTarget(){
  /* 0.9.162: the six provider lists are fetched together, so their steps land
     almost at the same moment. The bar is split into the two real phases: the
     login (up to 10%), then the lists (10% to 90%), and it only reaches 100%
     when the library is drawn. Inside a phase it eases slowly toward the end of
     that phase, so it keeps moving during a slow provider without ever claiming
     the phase is finished. */
  var el=Date.now()-LOADP.at;
  if(LOADP.end)return 100;
  var login=LOADP.login?10:Math.min(8,4+el/900);
  var lists=LOADP.lists||0;
  var step=10+(lists/6)*80;
  var creep=10+78*(1-Math.exp(-el/9000));
  return Math.min(96,Math.max(login,Math.max(step,creep)));
}
function loadPPaint(){
  var t=loadPTarget();
  var pc=LOADP.shown||0;
  if(t<pc)t=pc;   /* the line never goes backwards */
  if(pc<t)pc=Math.min(t,pc+6);
  if(pc>t)pc=t;
  if(pc<4)pc=4;
  LOADP.shown=pc;
  loadPSet(document.querySelector("#splash .sp-line i"),pc);
  loadPSet(document.getElementById("loadfill"),pc);
  if(LOADP.end&&pc>=100){loadPStop();if(LOADP.cb){var f=LOADP.cb;LOADP.cb=null;f();}}
}
function loadPStart(total){
  LOADP.done=0;LOADP.total=total||0;LOADP.at=Date.now();LOADP.shown=0;LOADP.end=0;LOADP.login=0;LOADP.lists=0;
  loadPPaint();
  if(LOADP.timer)clearInterval(LOADP.timer);
  LOADP.timer=setInterval(loadPPaint,100);
}
function loadPTick(){
  if(LOADP.total>0&&LOADP.done<LOADP.total)LOADP.done++;
  LOADP.at=Date.now();
  if(!LOADP.login)LOADP.login=1;else LOADP.lists=Math.min(6,(LOADP.lists||0)+1);
}
function loadPStop(){if(LOADP.timer){clearInterval(LOADP.timer);LOADP.timer=null;}}
function loadPDone(cb){
  var sp=document.querySelector("#splash .sp-line i"),f=document.getElementById("loadfill");
  if(!sp&&!f){loadPStop();cb();return;}
  LOADP.end=1;
  if(!LOADP.timer){LOADP.timer=setInterval(loadPPaint,100);}
  if(LOADP.shown>=100){loadPStop();loadPSet(sp,100);loadPSet(f,100);setTimeout(cb,150);return;}
  LOADP.cb=function(){loadPSet(sp,100);loadPSet(f,100);setTimeout(cb,150);};
  setTimeout(function(){if(LOADP.cb){var g=LOADP.cb;LOADP.cb=null;loadPStop();loadPSet(sp,100);loadPSet(f,100);g();}},1800);
}
var srcCache={};
var diskTried={};
function saveLib(src){try{if((src.kind==="xtream"||src.kind==="m3u")&&window.FileStore&&st.raw&&(st.raw.live.length+st.raw.movies.length+st.raw.series.length)>0)FileStore.put("lib."+src.id,JSON.stringify({sig:JSON.stringify(src),at:Date.now(),raw:st.raw,cats:st.cats||null}),function(){});}catch(e){}}
function loadSource(src,force,bg,retry){
  var myTok=0;
  /* 0.9.53: show the last saved library at once, then refresh quietly in the background */
  if(!force&&!bg&&(src.kind==="xtream"||src.kind==="m3u")&&window.FileStore&&!diskTried[src.id]&&!(srcCache[src.id])){
    diskTried[src.id]=1;
    return new Promise(function(res){
      FileStore.get("lib."+src.id,function(text){
        var c=null;try{c=text?JSON.parse(text):null;}catch(e){c=null;}
        if(c&&c.raw&&c.sig===JSON.stringify(src)&&Date.now()-c.at<7*86400000&&(c.raw.live.length+c.raw.movies.length+c.raw.series.length)>0){
          st.loadTok=(st.loadTok||0)+1;          clearTimeout(st.retryT);st.raw=c.raw;st.cats=c.cats||null;st.data={live:c.raw.live,movies:c.raw.movies,series:c.raw.series};_rowCache={};applyPrefs();st.lastError="";st.loaded=true;st.slow=false;clearTimeout(st.slowT);st.tab="home";st.view="rows";st.cat=null;
          setStatus(st.data.live.length+" live, "+st.data.movies.length+" movies, "+st.data.series.length+" series (saved copy, refreshing). "+st.hint);render();focusHero();
          res();loadSource(src,true,true);
        } else {res(loadSource(src,force));}
      });
    });
  }
  clearTimeout(st.retryT);try{live.cat="all";live.q="";live.shown=60;}catch(e){}
  if(!force&&src.kind!=="free"&&srcCache[src.id]&&srcCache[src.id].sig===JSON.stringify(src)&&Date.now()-srcCache[src.id].at<1800000){
    st.loadTok=(st.loadTok||0)+1;
    st.raw=srcCache[src.id].raw;st.data={live:st.raw.live,movies:st.raw.movies,series:st.raw.series};applyPrefs();st.lastError="";st.loaded=true;st.tab="home";st.view="rows";st.cat=null;
    setStatus(st.data.live.length+" live, "+st.data.movies.length+" movies, "+st.data.series.length+" series. "+st.hint);render();focusHero();return Promise.resolve();
  }
  var myLD=null;
  if(bg){myLD=LD={live:[],movies:[],series:[]};}
  else{myTok=st.loadTok=(st.loadTok||0)+1;LD=null;st.loaded=false;
    /* 0.9.130: a retry keeps the reason on screen instead of dropping back to
       "Loading your library" for another 40 seconds, which is what made a
       blocked provider look like a frozen app. */
    if(!retry){st.lastError="";st.retryNote="";}
    else{st.retryNote="Trying again now...";}
    st.data={live:[],movies:[],series:[]};st.view="rows";
    st.slow=false;clearTimeout(st.slowT);
    if(!retry)st.slowT=setTimeout(function(){if(!st.loaded&&!st.lastError){st.slow=true;render();}},45000);
    loadPStart((src.kind==="xtream"||(src.kind==="m3u"&&xtreamFromUrl(src.url)))?7:1);
    render();
  setStatus(retry?"Trying again...":"Loading "+src.name+"...");}
  var T=myLD||st.data;
  if(src.kind==="free"){
    st.loadTok=(st.loadTok||0)+1;
    st.data={live:freeChans().map(function(c,i){return {id:"f-"+String(c.name).toLowerCase().replace(/[^a-z0-9]+/g,"-"),name:c.name,logo:c.logo||"",cat:c.cat||"News",type:"live",url:c.url};}),movies:[],series:[]};
    st.raw={live:st.data.live,movies:[],series:[]};applyPrefs();st.loaded=true;st.tab="home";st.view="rows";
    setStatus(st.data.live.length+" free official channels. "+st.hint);render();focusHero();return Promise.resolve();
  }
  var p;
  if(src.kind==="stalker"){
    p=Stalker.load(src).then(function(r){r.items.forEach(function(i){st.data.live.push(i);});});
  } else if(src.kind==="file"){
    p=new Promise(function(res,rej){
      var go=function(text){
        if(text==null){rej(new Error("The playlist file is not on this device any more. Import it again."));return;}
        try{
          var items=Parse.parseM3U(text);
          if(!items.length){rej(new Error("No channels found in "+(src.fileName||"that file")+"."));return;}
          if(items.length===1&&items[0]._single){rej(new Error("That file is a single stream, not a channel list."));return;}
          items.forEach(function(i){st.data[i.type].push(i);});
          res();
        }catch(e){rej(e);}
      };
      if(fileMem[src.id]!=null){go(fileMem[src.id]);return;}
      FileStore.get(src.id,function(text){if(text!=null)fileMem[src.id]=text;go(text);});
    });
  } else if(src.kind==="m3u"){
    var xs=xtreamFromUrl(src.url);
    var viaM3U=function(){return getDiag(src.url).then(function(d){
      var items=Parse.parseM3U(d.text);
      if(!items.length) throw new Error("No channels found. "+explainBad(d,"playlist"));
      items.forEach(function(i){if(i._single)i.url=src.url;T[i.type].push(i);});
    });};
    if(xs){ /* provider link with username/password: use the Xtream API, it is more reliable */
      p=loadXtream(xs).catch(function(e1){
        T.live=[];T.movies=[];T.series=[];
        return viaM3U().catch(function(e2){throw new Error(e1.message);});
      });
    } else p=viaM3U();
  } else p=loadXtream(src);
  if(bg){
    return p.then(function(){
      if(LD!==myLD){return;}
      LD=null;var a0=activeSource();if(!a0||a0.id!==src.id)return;
      st.raw={live:myLD.live,movies:myLD.movies,series:myLD.series};srcCache[src.id]={raw:st.raw,at:Date.now(),sig:JSON.stringify(src)};
      _rowCache={};applyPrefs();saveLib(src);
      setStatus(st.data.live.length+" live, "+st.data.movies.length+" movies, "+st.data.series.length+" series. "+st.hint);
    }).catch(function(e){if(LD===myLD)LD=null;});
  }
  return p.then(function(){
    if(myTok!==st.loadTok)return;
    _rowCache={};st.raw={live:st.data.live,movies:st.data.movies,series:st.data.series};srcCache[src.id]={raw:st.raw,at:Date.now(),sig:JSON.stringify(src)};applyPrefs();saveLib(src);
    st.loaded=true;st.retryNote="";st.autoTry=0;
    var d=st.data;
    st.tab="home";st.view="rows";
    if(src.kind==="stalker"&&!d.movies.length&&!d.series.length)st.tab="live";
    setStatus(d.live.length+" live, "+d.movies.length+" movies, "+d.series.length+" series. "+st.hint);
    /* the opening screen reaches the end of the bar before it lifts, so the
       hand-over reads as finished instead of cut off at 86% */
    return new Promise(function(done){
      loadPDone(function(){if(myTok===st.loadTok){render();focusHero();}done();});
    });
  }).catch(function(e){
    loadPStop();
    if(myTok!==st.loadTok)return;
    var m=(e&&e.name==="AbortError")?"Timed out after 40 seconds. The server is slow or blocked.":(e&&(e.message||e.final))||"Unknown error ("+String(e)+").";
    if(/^(Failed to fetch|NetworkError|Load failed|TypeError)/i.test(m)) m="Could not reach the server. Either the address is wrong, the TV is offline, or the provider blocks requests from apps (browser CORS block). Check the address first.";
    st.lastError=m;st.slow=false;clearTimeout(st.slowT);st.retryNote="";
    var gw=/Next try in (\d+) seconds/.exec(m);
    st.errKind=gw?"gate":/rate limiting|blocked this TV/.test(m)?"rate":/No address answered|Could not reach|Timed out|no connection/i.test(m)?"net":"other";
    clearTimeout(st.retryT);
    if(st.errKind==="gate"){var gs=(+gw[1]+2);st.retryT=setTimeout(function(){var a=activeSource();if(a&&!st.loaded)loadSource(a,false,false,true);},gs*1000);st.retryNote="The app tries again by itself in "+gs+" seconds.";}
    else if(st.errKind==="net"&&(st.autoTry||0)<3){st.autoTry=(st.autoTry||0)+1;st.retryT=setTimeout(function(){var a=activeSource();if(a&&!st.loaded){G.last=0;loadSource(a,false,false,true);}},15000);st.retryNote="Trying again in 15 seconds (attempt "+(st.autoTry+1)+" of 4).";}
    else if(st.errKind==="other"&&(st.autoTry||0)<1){st.autoTry=1;st.retryT=setTimeout(function(){var a=activeSource();if(a&&!st.loaded)loadSource(a,false,false,true);},8000);st.retryNote="Trying once more in a few seconds.";}
    /* 0.9.130: the reason is on the screen itself now, so the bottom line
       says it briefly instead of running the whole message under the clock. */
    setStatus("Could not load.");
    render();
  });
}
try{window.addEventListener("online",function(){var a=activeSource();if(a&&!st.loaded&&st.errKind==="net"){G.last=0;loadSource(a,false,false,!!st.lastError);}});}catch(e){}


/* ---------- rendering ---------- */
function typeLabel(x){return window.I18N?I18N.t(x==="live"?"Live TV":x==="movies"?"Movie":x==="episode"?"Episode":"Series"):x;}
function groupByCat(list){
  var m={},order=[];
  list.forEach(function(i){if(!(i.cat in m)){m[i.cat]=[];order.push(i.cat);}m[i.cat].push(i);});
  return order.map(function(c){return {title:c,items:m[c]};});
}
var _rowCache={};
function rowCacheKey(k,t){var a=st.data[t]||[];return k+"|"+t+"|"+a.length+"|"+((a[0]&&a[0].id)||"");}
function topRated(t){var ck=rowCacheKey("tr",t);if(_rowCache[ck])return _rowCache[ck];
  var r=(st.data[t]||[]).filter(function(i){return i.rating>0;}).sort(function(a,b){return b.rating-a.rating;});
  return (_rowCache[ck]=r);}
function newest(t){
  var ck=rowCacheKey("nw",t);if(_rowCache[ck])return _rowCache[ck];
  var l=st.data[t]||[],dated=l.filter(function(i){return i.added>0;});
  var out;
  if(dated.length>=Math.min(5,l.length)&&dated.length)out={dated:true,items:dated.sort(function(a,b){return b.added-a.added;})};
  else out={dated:false,items:l.slice()};
  return (_rowCache[ck]=out);}

/* 0.9.126: one place fills in what a saved copy of a title lost. Continue
   watching, My List and the "back from the player" copy only keep a few fields,
   and the poster was one of the ones that could be empty, so the detail page
   opened from Home showed a blank box. Every detail and series page now looks
   the title up in the loaded catalogue by id (then by name) and fills only what
   is missing. */
var _hyIdx=null,_hyKey="";
function hydrate(it){
  if(!it||it.type==="live"||it.type==="episode")return it;
  var m=st.data&&st.data.movies||[],sr=st.data&&st.data.series||[],key=m.length+"|"+sr.length+"|"+Store.active();
  if(_hyKey!==key){_hyKey=key;_hyIdx={id:{},nm:{}};[m,sr].forEach(function(a,ti){a.forEach(function(x){_hyIdx.id[x.id]=x;var k=ti+"|"+nameKey(x.name||"");if(!_hyIdx.nm[k])_hyIdx.nm[k]=x;});});}
  var ref=_hyIdx.id[it.id]||_hyIdx.nm[(it.type==="series"?1:0)+"|"+nameKey(it.name||"")];
  if(ref&&ref!==it)["logo","backdrop","cat","rating","year","added","plot","streamId","seriesId","url","tmdb","imdb"].forEach(function(k){if((it[k]===undefined||it[k]===""||it[k]===null)&&ref[k])it[k]=ref[k];});
  return it;
}
function seriesLogoFor(name){var a=st.data.series||[];for(var i=0;i<a.length;i++)if(a[i].name===name&&a[i].logo)return a[i].logo;return "";}
function contItems(){
  return Store.history().filter(function(h){return h.type!=="live";}).map(function(h){
    if(h.type!=="episode")return h;
    var c={};for(var k in h)c[k]=h[k];
    if(h.show){c.name=h.show+"  \u00B7  S"+h.season+" E"+h.ep;if(!c.logo)c.logo=seriesLogoFor(h.show);}
    return c;});
}
/* 0.9.123: one card per title on Home too. Four episodes of one series used to
   fill four cards with the same poster; the newest one of each series stays and
   the rest are dropped. The My tab already worked this way. */
function homeCont(){
  var hist=contItems(),seen={},out=[];
  hist.forEach(function(x){
    var k=x.type==="episode"?("s|"+nameKey(x.show||x.name||"")):("i|"+String(x.id||x.name||""));
    if(seen[k])return;seen[k]=1;out.push(x);
  });
  return out;
}
var histByShow=null;
function lastEpOf(name){var best=null;Store.history().forEach(function(h){if(h.type==="episode"&&h.show===name&&(!best||h.t>best.t))best=h;});return best;}
function minsLabel(pr,pre){
  var left=Math.max(1,Math.round((pr.dur-pr.pos)/60));
  var txt=isAR()?arCount(left,"remain"):(left+I18N.t(" min left"));
  return (pre?pre+" \u00B7 ":"")+txt;
}
function rowDefs(tab){
  var defs=[],dn=function(arr){return arr.length;};
  /* 0.9.83: the My section. Only what he has actually done: titles with a
     resume position, then his list, then what he finished. */
  if(tab==="my"){
    /* 0.9.90: one card per title, in one list only. Before this the rows were
       built straight from the history, so every episode of a show made its own
       card (the same poster four times), and a show could sit in Continue
       Watching and in Recently watched at the same time. A title is now
       unfinished or finished, never both: Continue Watching holds the titles he
       has not finished, Recently watched holds what he finished or opened and
       left. */
    var ml=myLists();
    if(ml.cont.length)defs.push({title:"Continue Watching",items:ml.cont,first:true});
    var fav=Store.favItems().filter(function(h){return h.type!=="live";});
    if(fav.length)defs.push({title:"My List",items:fav,plain:true});
    if(ml.done.length)defs.push({title:"Recently watched",items:ml.done});
    return defs;
  }
  if(tab==="home"){
    var hist=homeCont();hist.forEach(function(x){x._resume=1;});
    if(hist.length)defs.push({title:"Continue watching",items:hist});
    ["movies","series"].forEach(function(t){var r=topRated(t);if(r.length)defs.push({title:"Top rated "+(t==="movies"?"movies":"series"),items:r});});
    ["movies","series"].forEach(function(t){var n=newest(t);if(n.items.length)defs.push({title:(n.dated?"Recently added ":"Start of your list \u00B7 ")+(t==="movies"?"movies":"series"),items:n.items});});
    /* 0.9.240: every Home row was built from history, favourites or films and series.
       A source that only has live channels, which is what he is watching, left Home
       with nothing to draw and the words "Nothing in this section." on the first tab.
       Favourites of any kind and the channel list are real rows, so they fill Home
       whenever the other rows are empty. The blank message is kept for an app with
       nothing at all in it. */
    if(!defs.length){
      var favAll=Store.favItems();
      if(favAll.length)defs.push({title:"\u2665 My favourites",items:favAll,plain:true});
      var lv=(st.data.live||[]);
      if(lv.length)defs.push({title:"Live TV",items:lv.slice(0,40),plain:true});
    }
  } else {
    if(tab==="movies"){
      var mix=[],seen={},add=function(arr){for(var i=0;i<arr.length;i++){var x=arr[i],k=String(x.id||x.name);if(!seen[k]){seen[k]=1;mix.push(x);}}};
      add(newest("movies").items);add(topRated("movies"));add(st.data.movies||[]);
      if(mix.length)defs.push({title:"Your Next Watch",items:mix.slice(0,60)});
      var mf=Store.favItems().filter(function(h){return h.type!=="series"&&h.type!=="live";});
      if(mf.length)defs.push({title:"\u2665 My favourites",items:mf});
      defs=defs.concat(groupByCat(st.data[tab]||[]));
    } else {
      defs=groupByCat(st.data[tab]||[]);
    }
    if(tab!=="live"){var myf=Store.favItems().filter(function(h){return tab==="series"?h.type==="series":(h.type!=="series"&&h.type!=="live");});}
    if(tab!=="live"&&tab!=="movies"){var r=topRated(tab);var n=newest(tab);
      var extra=[];if(r.length)extra.push({title:"Top rated",items:r});if(n.items.length)extra.push({title:n.dated?"Recently added":"Start of your list",items:n.items});
      if(myf.length)extra.unshift({title:"\u2665 My favourites",items:myf});
      defs=extra.concat(defs);}
  }
  return defs;
}
function myLists(){
  var hist=contItems(),by={},order=[];
  hist.forEach(function(h){
    var k=h.type==="episode"?("s|"+(h.show||h.name||"")):("i|"+(h.id||h.name||""));
    if(!by[k]){by[k]={items:[],newest:h};order.push(k);}
    by[k].items.push(h);
  });
  var cont=[],done=[];
  order.forEach(function(k){
    var g=by[k],pick=null,i;
    for(i=0;i<g.items.length;i++){if(resumable(g.items[i])){pick=g.items[i];break;}}
    if(pick){pick._resume=1;cont.push(pick);}
    else done.push(g.newest);
  });
  return {cont:cont.slice(0,20),done:done.slice(0,20)};
}
function resumable(it){var pr=Store.progressOf(it);return it&&it.type!=="live"&&pr&&pr.dur>0&&pr.pos>10&&pr.pos<pr.dur-30;}
function pickHero(tab){
  if(tab==="home"){var h=homeCont().filter(resumable)[0];if(h){h._resume=true;return h;}}
  var types=tab==="home"?["movies","series","live"]:[tab];
  for(var k=0;k<types.length;k++){
    var l=(st.data[types[k]]||[]).slice(0,40).filter(function(i){return i.logo;});
    if(l.length) return l[Math.floor(Math.random()*Math.min(l.length,12))];
  }
  for(k=0;k<types.length;k++){var a=st.data[types[k]]||[];if(a.length)return a[0];}
  return null;
}
function art(div,url){if(url)div.style.backgroundImage=cssUrl(url);}
/* 0.9.132: sets the series-page artwork and records whether it is a poster or a
   wide wordmark, so the panel can show it whole instead of stretching a logo
   across a tall column and blurring the rest. */
/* 0.9.141: the poster box keeps the size it has. The picture is drawn whole
   inside it and never cropped; the space it leaves is filled with a blurred,
   darkened copy of the same picture, so there are no bars and no cut artwork.
   Two layers inside the box: .spbg behind, .spim in front. A picture that fails
   to load takes both away and leaves the title card the box already had. */
/* 0.9.149: one place decides how big a show's picture is. The show's own page
   and the page he lands on after an episode use the same measurement, so the
   picture cannot come out twice the size on one of them. When the picture sits
   inside the words panel (the episode page) its own height is left out of the
   measurement, otherwise it would count itself and shrink to nothing. */
function fitArtBox(ar,panel,nw,nh){
    if(!nw||!nh)return;
    var asp=nw/nh,col=ar.parentNode;
    var cs=null;try{cs=getComputedStyle(col);}catch(e){}
    var padX=cs?((parseFloat(cs.paddingLeft)||0)+(parseFloat(cs.paddingRight)||0)):0;
    var padY=cs?((parseFloat(cs.paddingTop)||0)+(parseFloat(cs.paddingBottom)||0)):0;
    var colW=(col&&col.clientWidth)||620;
    var maxW=Math.max(200,colW-padX);
    /* the column itself can be as short as its own contents, so the room is
       measured on the page block that holds the column */
    var host=(col&&col.parentNode)||col;
    var inside=!!(panel&&panel.contains&&panel.contains(ar));
    var room=inside?((host&&host.clientHeight)||0):Math.max((col&&col.clientHeight)||0,(host&&host.clientHeight)||0);
    var contentH=Math.max(0,room-padY);
    /* 0.9.148: coming back from the player the page is built again while it is
       still hidden, so the column has no height and the words panel measures
       zero. Sizing the picture from that made it take the whole column and put
       the words on top of the art. When the page is not laid out yet the fit
       waits for the next frames instead of applying a wrong size. */
    var used0=(panel&&panel.offsetHeight)||0;
    if(!col||!panel||room<200||used0<40){
      ar._tries=(ar._tries||0)+1;
      /* 0.9.151: a page that is built before it is on screen measures zero.
         Instead of giving up after a second and keeping a wrong size, the fit
         keeps waiting for a real measurement for up to twenty seconds, so the
         column ends up the same size whatever route opened the page. */
      if(ar._tries<100){setTimeout(function(){if(ar.parentNode)fitArtBox(ar,panel,nw,nh);},200);return;}
    }
    ar._tries=0;
    var rail=panel?panel.querySelector(".seprail"):null;
    if(rail)rail.style.maxHeight="none";
    /* the stylesheet caps the panel to the room under the picture; while the
       page is being measured the cap must be off, or the words measure as the
       cap instead of as their real height and the picture takes the whole page */
    if(panel)panel.style.maxHeight="none";
    var railPitch=61;
    if(rail&&rail.children&&rail.children.length>1){var pt=rail.children[1].offsetTop-rail.children[0].offsetTop;if(pt>0)railPitch=pt;}
    /* 0.9.148: three whole season rows are visible at rest and the rest scroll
       under them. The picture takes what is left, the description line gives way
       before the picture or the title does, and the words can never reach the
       footer because the panel is capped to the room under the picture. */
    var rows=3;
    var plot=panel?panel.querySelector(".plot"):null;
    var hardFloor=300;
    var railH=rail?rail.offsetHeight:0;
    var railRows=Math.min(railH,rows*railPitch);
    /* when the picture lives inside the words panel, the panel is stretched to
       the page and its own box says nothing about how much the words need: the
       words are measured from the first line under the picture to the last */
    var wordsH=function(){
      if(!inside)return (panel&&panel.offsetHeight)||0;
      var kids=[],i2;
      for(i2=0;i2<panel.children.length;i2++){if(panel.children[i2]!==ar)kids.push(panel.children[i2]);}
      if(!kids.length)return 0;
      var t0=kids[0].getBoundingClientRect().top,b0=kids[kids.length-1].getBoundingClientRect().bottom;
      return Math.round(b0-t0);
    };
    var withRail=function(px){
      if(rail)rail.style.maxHeight=px+"px";
      var u=wordsH();
      return {used:u,h:Math.round(Math.min(maxW/asp,contentH-14-u)),railPx:px};
    };
    var best=withRail(railRows);
    if(best.h<hardFloor&&plot&&plot.style.display!=="none"){
      plot.style.display="none";
      best=withRail(railRows);
    }
    /* 0.9.157: the picture used to be capped at 380px however tall the column
       was, which left a small poster in a tall empty box on the series page.
       It now takes the room above the words, which is already limited. */
    var h=best.h,used=best.used;
    if(h<hardFloor){
      /* even without the description three rows do not fit under a picture at
         its floor: the picture keeps its floor and the box shows whole rows */
      h=hardFloor;
      var panelH0=Math.max(0,used-(rail?rail.offsetHeight:0));
      var n=Math.max(1,Math.floor((contentH-14-h-panelH0)/railPitch));
      var b2=withRail(Math.min(railH,n*railPitch));
      used=b2.used;
    }
    var w=Math.round(h*asp);
    if(w>maxW){w=Math.round(maxW);h=Math.round(w/asp);}
    ar.style.width=w+"px";ar.style.height=h+"px";
    ar.style.flex="0 0 auto";
    ar.style.alignSelf="center";
    try{if(col){col.style.setProperty("--serpanel",used+"px");col.style.setProperty("--serposter",(h+14)+"px");}}catch(e){}
    if(rail&&rail._bar)rail._bar();
    if(panel)panel.style.maxHeight="";
    try{window.__serfit={contentH:contentH,panelH0:Math.round(used-(rail?rail.offsetHeight:0)),railH:railH,railPitch:railPitch,railPx:rail?rail.style.maxHeight:"",used:used,h:h,w:w,plot:plot?getComputedStyle(plot).display:"-"};}catch(e){}
  };
function serSetArt(ar,u,wide,card){
  if(!u||!ar)return;
  var url='url("'+String(u).replace(/"/g,"%22")+'")';
  ar.style.backgroundImage="";
  ar.className=String(ar.className||"").replace(/\s*(wide|noart)\b/g,"").replace(/\s+$/,"")+(wide?" wide":"");
  var ini=ar.querySelector(".artini");if(ini&&ini.parentNode)ini.parentNode.removeChild(ini);
  /* 0.9.144 (his words: "put the poster without any frames as it is"): no plate,
     no frame and no blurred copy behind the picture. The picture gets a box of
     its own shape, as large as the room above the words allows, flush with the
     start of the column, and the name and buttons follow straight under it. */
  var bg0=ar.querySelector(".spbg");if(bg0&&bg0.parentNode)bg0.parentNode.removeChild(bg0);
  var im=ar.querySelector(".spim");
  if(!im){im=el("div","spim");ar.appendChild(im);}
  im.style.backgroundImage=url;
  im.setAttribute("data-u",String(u));
  /* 0.9.145: the picture has a floor of its own and the season list gives way.
     With six seasons the list used to take 366px of the column, which left the
     picture a 75px strip: it is now capped at a quarter of the column and
     scrolls, and the picture never goes below its floor however many seasons a
     series has. The picture is centred in the column, as he asked. */
  var fit=function(nw,nh){fitArtBox(ar,ar.nextElementSibling,nw,nh);};
  var probe=new Image(),done=false;
  var fail=function(){
    if(done)return;done=true;
    if(im.getAttribute("data-u")!==String(u))return;
    if(im.parentNode)im.parentNode.removeChild(im);
    ar.style.backgroundImage="";ar.style.height="";ar.style.width="";
    ar.className=String(ar.className||"").replace(/\s*(wide|noart)\b/g,"").replace(/\s+$/,"")+" noart";
    if(!ar.querySelector(".artini"))ar.appendChild(el("span","artini card",String(card||"")));
  };
  probe.onload=function(){
    if(done)return;done=true;
    if(im.getAttribute("data-u")!==String(u))return;
    fit(probe.naturalWidth,probe.naturalHeight);
    /* the words below can finish laying out a moment later: fit once more */
    setTimeout(function(){if(ar.parentNode)fit(probe.naturalWidth,probe.naturalHeight);},600);
  };
  probe.onerror=fail;
  probe.src=u;
  setTimeout(fail,15000);
}
/* 0.9.94: a still that fails to load leaves a real placeholder instead of an
   empty block. Providers often list a still URL that 404s. */
function probeArt(div,url,onFail){
  if(!/^https?:/i.test(String(url||"")))return;
  var im=new Image();
  im.onerror=function(){try{div.style.backgroundImage="";}catch(e){}if(onFail)onFail();};
  im.src=url;
}
function welcomeHome(c,needSource){
  var h=el("div","hero welcome");
  h.appendChild(el("div","bg wbg",""));h.appendChild(el("div","shade",""));
  var info=el("div","info");
  info.appendChild(el("div","tag","Mimo IPTV"));
  info.appendChild(el("h1","",needSource?"Your TV, your library":"Loading your library"));
  /* 0.9.133: while the library arrives this screen is the app's own mark and
     one honest line, not a row of coloured placeholder cards. The placeholders
     read as a demo, which is what he saw and asked about. */
  if(!needSource){
    var lw=el("div","loadwrap");
    var bar=el("div","loadbar");var fill=el("i","","");fill.id="loadfill";bar.appendChild(fill);
    lw.appendChild(bar);
    var as1=null;try{as1=activeSource();}catch(e){}
    lw.appendChild(el("div","loadsrc",as1?(as1.name||"your provider"):"your provider"));
    info.appendChild(lw);
    loadPPaint();
  }
  /* 0.9.129: after 45 seconds the loading line says what to check, instead of
     the same sentence for ever. */
  var metaTxt=needSource?"Add your own provider login or playlist to fill this screen with channels, movies and series."
    :(st.slow?"Still loading. A very large provider can take a few minutes. If this never finishes, check that the same login works on your phone, then close and open the app again.":"Fetching channels and artwork from your provider...");
  info.appendChild(el("div","meta",metaTxt));
  if(needSource){var b=el("button","btn f primary",svcOK()?I18N.t("Sign in from your phone (QR)"):"Add your source");b.onclick=function(){if(svcOK())phoneDialog("pair");else addDialog("xtream");};info.appendChild(b);
    if(svcOK()){var bt=el("button","btn f","Type the details on the TV instead");bt.onclick=function(){addDialog("xtream");};info.appendChild(bt);}/* 0.9.253: the free list is off in the Samsung package, so that button opened an
   empty Home with "0 free official channels" for anyone without an account. It is
   only offered when there is a catalogue behind it. */
    if(!STORE_BUILD&&!FREE_OFF){var fb2=el("button","btn f","Watch free channels");fb2.onclick=function(){Store.setActive("free");loadSource(FREE_SRC);};info.appendChild(fb2);}}
  h.appendChild(info);c.appendChild(h);
}
function infoReq(it){
  var src=activeSource();if(!src||src.kind!=="xtream")return null;
  if(it.type==="movies"&&it.streamId!=null)return Parse.xtreamApi(src,"get_vod_info","&vod_id="+encodeURIComponent(it.streamId));
  if(it.type==="series"&&it.seriesId!=null)return Parse.xtreamApi(src,"get_series_info","&series_id="+encodeURIComponent(it.seriesId));
  return null;
}
/* Provider details (TMDB / IMDb id, year, genre) fetched once and kept on the item. */
function ensureInfo(it){
  if(!it||it._info)return Promise.resolve(it);
  var u=infoReq(it);
  if(!u)return Promise.resolve(it);
  return fetchT(u,12000).then(function(r){return r.json();}).then(function(j){if(j&&j.info)it._info=j.info;return it;},function(){return it;});
}
function heroMeta(it,info){
  var bits=[];
  if(info){
    var r=+(info.rating||info.rating_5based*2||0),rt0=ratingTxt(r);if(rt0)bits.push(rt0);
    var y=(info.releasedate||info.releaseDate||info.year||"").toString().slice(0,4);if(y)bits.push(y);
    var du=info.duration||(info.episode_run_time?info.episode_run_time+" min":"");if(du)bits.push(fmtDur(du));
    if(info.genre)bits.push(String(info.genre).split(",").slice(0,2).map(genreName).join("، "));
  } else {var rt1=ratingTxt(it.rating);if(rt1)bits.push(rt1);}
  if(!bits.length&&it.cat)bits.push(it.cat);
  return bits.join("  \u00B7  ");
}
function heroBack(it,inf){
  var b=inf&&(inf.backdrop_path||inf.poster_path);b=Array.isArray(b)?b[0]:b;
  if(b)return b;
  if(!it)return "";
  if(it.backdrop)return it.backdrop;
  if(it.logo)return it.logo;
  if(it.thumb)return it.thumb;
  /* 0.9.74: a Continue Watching episode often has no art of its own. Reuse the
     art the same show already has elsewhere before giving up on a picture. */
  var show=it.show||"";
  if(show){
    var p2=seriesLogoFor(show);if(p2)return p2;
    var h=Store.history();
    for(var i=0;i<h.length;i++){if(h[i].show===show&&(h[i].thumb||h[i].logo))return h[i].thumb||h[i].logo;}
    var a=st.data.series||[];
    for(i=0;i<a.length;i++){if(a[i].logo&&nameKey(a[i].name)===nameKey(show))return a[i].logo;}
  }
  var m=st.data.movies||[];
  for(var j=0;j<m.length;j++){if(m[j].logo&&nameKey(m[j].name)===nameKey(it.name||""))return m[j].logo;}
  return "";
}
/* 0.9.93: one meta order on every page: type, year, length or seasons, the
   genres together in one field, then the rating with the source it came from.
   The provider splits genres across `cat` and `info.genre`, so both are read
   once, split on commas, and de-duplicated instead of printed twice. */
/* 0.9.94: counts and durations in the reader's language. English gets a real
   plural ("1 Season" / "14 Seasons"); Arabic gets its own forms instead of a
   digit glued in front of a plural noun. */
var AR_COUNT={
  season:["موسم واحد","موسمان","مواسم","موسم\u064Bا"],
  episode:["حلقة واحدة","حلقتان","حلقات","حلقة"],
  minute:["دقيقة واحدة","دقيقتان","دقائق","دقيقة"],
  hour:["ساعة واحدة","ساعتان","ساعات","ساعة"],
  movie:["فيلم واحد","فيلمان","أفلام","فيلم\u064Bا"],
  category:["قسم واحد","قسمان","أقسام","قسم\u064Bا"],
  result:["نتيجة واحدة","نتيجتان","نتائج","نتيجة"],
  remain:["دقيقة واحدة متبقية","دقيقتان متبقيتان","دقائق متبقية","دقيقة متبقية"]
};
function isAR(){try{return I18N.lang()==="ar";}catch(e){return false;}}
/* 0.9.102: one language per list. Text is only shown when it is written in the
   language the page is in. Arabic UI takes Arabic text; an English page takes
   anything that is not Arabic. Nothing is translated, so a gap is preferred to
   a paragraph in the wrong language. */
/* 0.9.114: a description is Arabic when its letters are mostly Arabic, not when
   it happens to contain one Arabic character. The old test counted any
   character in the Arabic block, punctuation included, so an English
   description with one Arabic comma in it was thrown away on the English
   page. Letters only, and a half is the line. */
function arLetters(v){return (String(v||"").match(/[\u0621-\u064A\u066E-\u06D3]/g)||[]).length;}
function laLetters(v){return (String(v||"").match(/[A-Za-z\u00C0-\u024F]/g)||[]).length;}
function hasArText(v){var a=arLetters(v),l=laLetters(v);return a>0&&a*2>=l;}
function langOk(v){
  var t=String(v||"").replace(/\s+/g," ").replace(/^ | $/g,"");
  if(!t)return false;
  return isAR()?hasArText(t):!hasArText(t);
}
function langClean(v){var t=String(v||"").replace(/\s+/g," ").replace(/^ | $/g,"");return langOk(t)?t:"";}
function arCount(n,key){
  var f=AR_COUNT[key]||["","","",""];n=Math.abs(Number(n)||0);
  if(n===0)return "0 "+f[3];
  if(n===1)return f[0];
  if(n===2)return f[1];
  var r=n%100,u=n%10;
  if(u>=3&&u<=10&&!(r>=11&&r<=99))return n+" "+f[2];
  return n+" "+f[3];
}
function countTxt(n,enOne,enMany,arKey){
  n=Number(n)||0;
  if(isAR()&&arKey)return arCount(n,arKey);
  return n+" "+I18N.t(n===1?enOne:enMany);
}
function epFallbackName(num){return isAR()?("الحلقة "+num):(I18N.t("Episode")+" "+num);}
function hintLine(keys){return keys.map(function(k){return I18N.t(k);}).join("   \u00B7   ");}
/* 0.9.99: a footer segment is a key and its action in two spans, key first, in
   that order in both languages. One rule for every segment. */
function hintsBox(pairs){
  var d=el("div","hints","");
  pairs.forEach(function(pr,i){
    if(i)d.appendChild(el("span","hsep","\u00B7"));
    var ph=document.documentElement.classList.contains("phone");
    d.appendChild(el("span","hk",ph?String(pr[0]).replace(/^OK$/,"Tap").replace(/^Hold OK$/,"Hold"):pr[0]));
    if(pr[1]){d.appendChild(el("span","hka","\u00B7"));d.appendChild(el("span","ha",pr[1]));}
  });
  return d;
}
var GENRE_AR={
 "action":"أكشن","adventure":"مغامرة","animation":"رسوم متحركة","anime":"أنيمي","biography":"سيرة",
 "comedy":"كوميديا","crime":"جريمة","documentary":"وثائقي","drama":"دراما","family":"عائلي",
 "fantasy":"فانتازيا","history":"تاريخي","horror":"رعب","kids":"أطفال","music":"موسيقى","musical":"موسيقي",
 "mystery":"غموض","news":"أخبار","reality":"واقعي","romance":"رومانسي","sci-fi":"خيال علمي",
 "science fiction":"خيال علمي","short":"قصير","soap":"دراما مستمرة","sport":"رياضة","talk":"حوار",
 "thriller":"إثارة","war":"حرب","western":"غرب أمريكي","tv movie":"فيلم تلفزيوني","documentary series":"وثائقي",
 "action & adventure":"أكشن ومغامرة","sci-fi & fantasy":"خيال علمي وفانتازيا","war & politics":"حرب وسياسة",
 "mystery & crime":"غموض وجريمة","kids & family":"أطفال وعائلي"
};
function genreName(g){
  var k=String(g||"").toLowerCase().replace(/\s+/g," ").replace(/^ | $/g,"");
  if(!k)return "";
  if(isAR()&&GENRE_AR[k])return GENRE_AR[k];
  return String(g).replace(/\s+/g," ").replace(/^ | $/g,"");
}
function isGenreName(g){
  var k=String(g||"").toLowerCase().replace(/\s+/g," ").replace(/^ | $/g,"");
  return !!GENRE_AR[k];
}
function metaGenres(it,info){
  var gl=[];
  function push(s,onlyGenres){
    String(s||"").split(/[,|/]/).forEach(function(g){
      g=String(g).replace(/\s+/g," ").replace(/^ | $/g,"");
      if(!g)return;
      /* 0.9.94: the provider's category name ("مسلسلات كلاسيك", "Movies Action")
         is a shelf, not a genre. It only belongs in the meta line when the whole
         string is a genre we know. */
      if(onlyGenres&&!isGenreName(g))return;
      g=genreName(g);
      /* 0.9.107: one genre language per screen. A panel that names its genres in
         Arabic used to put "مغامرة" in the middle of an English meta line (and a
         Latin genre in the middle of an Arabic one). Keep only the genres
         written in the language the app is showing. */
      if(/[^\x00-\x7F]/.test(g)!==isAR())return;
      for(var i=0;i<gl.length;i++){if(nameKey(gl[i])===nameKey(g))return;}
      gl.push(g);
    });
  }
  if(info&&info.genre)push(info.genre,false);
  if(it&&it.cat)push(String(it.cat).replace(/^(movies?|series|vod|film|shows?)\s*[-:|]?\s*/i,""),true);
  return gl.join(", ");
}
/* 0.9.96: one rating form everywhere: the star, the score out of ten, and the
   source only where there is room for it. Isolated so Arabic cannot move it. */
function ratingTxt(r,withSource){
  r=Number(r)||0;
  if(!(r>0.05))return "";
  return "\u200E\u2605 "+r.toFixed(1)+"/10\u200E";
}
/* 0.9.96: the bar fills from the side it starts on. In Arabic that is the right. */
function setBarPct(pc){
  pc=Math.max(0,Math.min(100,Number(pc)||0));
  var rtl=isAR(),f=$("cfill"),k=$("cknob");
  /* 0.9.102: the fill grows from the left edge; its width is set by the caller.
     This used to move its left edge to the same percentage as well, so the bar
     drew a second segment starting at the playhead - the blue mark that appeared
     on pause and play, from the playhead to twice its position. Only the knob
     follows the percentage now. */
  if(f){f.style.left=rtl?"auto":"0";f.style.right=rtl?"0":"auto";}
  if(k){k.style.left=rtl?"auto":pc+"%";k.style.right=rtl?pc+"%":"auto";}
}
function metaBits(it,info,extra){
  it=it||{};info=info||{};
  var bits=[],y=(info.releasedate||info.releaseDate||info.year||it.year||"").toString().slice(0,4);
  if(it.type)bits.push(typeLabel(it.type));
  if(y)bits.push(y);
  if(extra)bits.push(extra);
  if(info.duration)bits.push(fmtDur(info.duration));
  var g=metaGenres(it,info);if(g)bits.push(g);
  var rt=ratingTxt(Parse.ratingOf(info),true);
  if(rt)bits.push(rt);
  return bits;
}
function movieMeta(it,info){
  var bits=["Movie"],y="",du="",g="";
  if(info){
    y=(info.releasedate||info.releaseDate||info.year||"").toString().slice(0,4);
    du=info.duration||"";
    g=info.genre?String(info.genre).split(",").slice(0,2).join(", "):"";
  }
  if(!y&&it.added){var d=new Date(it.added*1000);if(d.getFullYear()>1990)y=String(d.getFullYear());}
  if(!g&&it.cat)g=String(it.cat);
  du=du?fmtDur(du):"";
  /* 0.9.84: a mixed-script line reverses itself in Arabic. Keep the genre only
     when it is Latin; an Arabic genre would drag the numbers out of order. */
  if(g&&!/[^\x00-\x7F]/.test(g))bits.push(g);
  if(y)bits.push(y);
  if(du)bits.push(du.trim().replace(/ /g,"\u00A0"));
  return bits.join("  \u00B7  ");
}
/* 0.9.123: the portrait poster on its own, for the card on the right of the
   hero. A Continue watching episode has no art of its own, so the show's
   poster stands in. */
function heroPoster(it,inf){
  var p=inf&&(inf.poster_path||inf.cover_big||inf.movie_image);p=Array.isArray(p)?p[0]:p;
  if(p)return p;
  if(!it)return "";
  if(it.logo)return it.logo;
  if(it.thumb)return it.thumb;
  var show=it.show||"";
  if(show){
    var p2=seriesLogoFor(show);if(p2)return p2;
    var h=Store.history();
    for(var i=0;i<h.length;i++){if(h[i].show===show&&(h[i].thumb||h[i].logo))return h[i].thumb||h[i].logo;}
  }
  return "";
}
function heroEl(it){
  var h=el("div","hero"),bg=el("div","bg"),sh=el("div","shade"),info=el("div","info");
  /* 0.9.123: the hero always carries a picture. The provider often sends no
     backdrop, and a Continue watching episode usually has none at all, so the
     poster stands in: dimmed and softened behind the words, sharp in the card
     on the right. The slow pan in the stylesheet then runs on a real picture
     instead of a black band. */
  var bd=(it&&it.backdrop)||"";
  var back=heroBack(it,null),poster=heroPoster(it,null),seed=back||poster,acard=null;
  var isBd=!!bd&&back===bd;   /* a real wide backdrop, not a poster standing in */
  art(bg,seed);
  if(isBd)bg.classList.add("sharp");else if(poster)bg.classList.add("poster");
  else{
    /* nothing to show at all: a drawn panel in the title's own colour, not a
       black band. The slow pan runs on it like on a picture. */
    var hh=0,nm=String(it.name||"Mimo");for(var hi=0;hi<nm.length;hi++)hh=(hh*31+nm.charCodeAt(hi))%360;
    bg.style.background="radial-gradient(120% 90% at 78% 6%,hsl("+hh+",44%,27%) 0%,hsl("+hh+",40%,15%) 46%,#0c0d12 100%)";
    bg.classList.add("artless");
  }
  h.appendChild(bg);h.appendChild(sh);
  var addArt=function(u){if(!u||acard)return;acard=el("div","art");art(acard,u);h.appendChild(acard);};
  addArt(poster);
  if(seed)probeArt(bg,seed,function(){bg.classList.remove("sharp","poster");bg.classList.add("artless");if(acard){acard.classList.add("hidden");acard=null;}});
  /* 0.9.94: no "Continue watching" tag on the hero - the row heading right under
     it already says that, and the same words twice on one screen is noise. */
  var tagTxt=it._resume?"":(it.type==="series"?"Featured series":it.type==="live"?"Live now":"Featured movie");
  if(tagTxt)info.appendChild(el("div","tag",tagTxt));
  info.appendChild(el("h1","",it.name||""));
  var meta=el("div","meta",it.type==="movies"?movieMeta(it,it._info):heroMeta(it,it._info));if(it.type==="movies"){meta.style.direction="ltr";meta.style.unicodeBidi="isolate";}var plot=el("div","plot",langClean((it._info&&(it._info.plot||it._info.description))||""));
  if(it.type==="movies"){
    var tg=[];
    var now=Date.now();
    if(it.added&&it.added*1000>now-30*86400000)tg.push("Recently Added");
    if(Store.isFav(it))tg.push("In your list");
    for(var ti=0;ti<tg.length;ti++)meta.appendChild(el("span","mtag","\u25CF "+tg[ti]));
  }
  info.appendChild(meta);info.appendChild(plot);
  var p=el("button","btn pill primary f",it._resume?"\u25B6  Resume":it.type==="series"?"\u25B6  Episodes":"\u25B6  Play");p.onclick=function(){rememberFocus();if(it.type==="series")showDetail(it);else play([it],0);};
  var m=el("button","btn pill f","\u24D8  More info");m.onclick=function(){rememberFocus();showDetail(it);};
  info.appendChild(p);
  if(it._resume){var so=el("button","btn pill f","\u21BB  Start over");so.onclick=function(){rememberFocus();Store.touch(it,0,null);play([it],0);};info.appendChild(so);if(it.type==="movies"||it.type==="series")info.appendChild(m);}
  else{info.appendChild(m);}
  /* 0.9.101: Search and Multi Screen are off every title hero. Search lives in
     the top bar, Multi Screen keeps its own tab there; neither belongs on a
     title. */
  h.appendChild(info);
  h.dataset.hero="1";
  var fill=function(inf){
    if(!inf||!h.parentNode)return;
    var b=inf.backdrop_path;b=Array.isArray(b)?b[0]:b;var post=false;
    if(!b){b=inf.poster_path;b=Array.isArray(b)?b[0]:b;post=!!b;}
    if(post&&b)addArt(b);
    if(b){var im=new Image();im.onload=function(){if(!h.parentNode)return;art(bg,b);if(post){bg.classList.add("poster");bg.classList.remove("sharp");}else{bg.classList.add("sharp");bg.classList.remove("poster");}};im.src=b;}
    meta.textContent=it.type==="movies"?movieMeta(it,inf):heroMeta(it,inf);
    plot.textContent=langClean(String(inf.plot||inf.description||"").slice(0,260));
  };
  if(it._info)fill(it._info);
  else{var u=infoReq(it);if(u)fetchT(u,15000).then(function(r){return r.json();}).then(function(j){var inf=j&&j.info;if(inf){it._info=inf;fill(inf);}}).catch(function(){});}
  return h;
}
function card(it,list,lazy,wide,first,plain){
  var b=el("button","card f"+(it.type==="live"?" land":""));b._lazy=!!lazy;
  var ph=el("div","ph",it.name||"");b.appendChild(ph);
  if(it.type!=="live"){var phh=0,phn=String(it.name||"?");for(var phi=0;phi<phn.length;phi++)phh=(phh*31+phn.charCodeAt(phi))%360;ph.style.background="linear-gradient(160deg,hsl("+phh+",46%,32%),hsl("+((phh+40)%360)+",50%,15%))";ph.setAttribute("data-i",initials(phn));ph.className+=" phart";ph.textContent="";ph.appendChild(el("span","",it.name||""));}
  if(it.logo){var img=document.createElement("img");img.alt="";img.onload=function(){img.style.display="";if(ph.parentNode)ph.parentNode.removeChild(ph);};img.onerror=function(){img.style.display="none";};img.decoding="async";b._img=img;b._src=it.logo;if(!b._lazy){IQ.pending.push(b);setTimeout(pumpImgs,0);}b.appendChild(img);}
  if(!it.logo&&(it.type==="series"||it.type==="movies")){var im2=document.createElement("img");im2.alt="";im2.style.display="none";im2.onload=function(){im2.style.display="";if(ph.parentNode)ph.parentNode.removeChild(ph);};im2.onerror=function(){im2.style.display="none";};im2.decoding="async";b._img=im2;b._src="";b._needPoster=true;b._stage=1;b.appendChild(im2);}
  b.appendChild(el("div","t",it.name||""));
  if(Store.isFav(it)) b.appendChild(el("div","heart","\u2665"));
  var rtb=ratingTxt(it.rating);
  if(rtb&&Number(it.rating)<10&&it.type!=="live")b.appendChild(el("div","badge",rtb));
  var pr=Store.progressOf(it),pre="";
  if(it.type==="series"){var le=lastEpOf(it.name);if(le){pr={pos:le.pos||0,dur:le.dur||0};pre="S"+le.season+" E"+le.ep;}}
  if(!plain&&pr&&pr.dur>0&&pr.pos>10&&pr.pos<pr.dur-30){var bar=el("div","bar"),i=document.createElement("i");i.style.width=Math.round(100*pr.pos/pr.dur)+"%";bar.appendChild(i);b.appendChild(bar);b.appendChild(el("div","mins",minsLabel(pr,pre)));if(first&&st.tab==="my"){var mn=b.querySelector(".mins");if(mn)mn.textContent=mn.textContent+"  \u00B7  "+I18N.t("Start next episode");}}
  b._item=it;
  b.onclick=function(){rememberFocus();openItem(it,list);};
  return b;
}
/* ---------- 0.9.175: channel logos ----------
   A provider's logo host is the weakest part of a playlist: icons go dead, the
   host refuses hotlinks, some are http on a page served over https, and a panel
   asked for a thousand icons at once starts refusing them. The old row code set
   img.src for every row it drew, never retried, and remembered nothing, so one
   refused icon stayed a letter box for good. This queue asks only for what is
   on screen, keeps four requests in flight, retries a failure (the other
   protocol first, then twice more), sends no referer, and remembers hits and
   misses so a redraw costs nothing. */
var LQ={q:[],active:0,max:3,gap:120,last:0,disk:null,seen:{},timer:0};
function lqDisk(){if(LQ.disk)return LQ.disk;try{LQ.disk=JSON.parse(localStorage.getItem("mimo.logos.v1")||"{}")||{};}catch(e){LQ.disk={};}return LQ.disk;}
function lqSave(){try{var d=LQ.disk||{},ks=[];for(var k in d)if(d.hasOwnProperty(k))ks.push(k);
  if(ks.length>1200){ks.sort(function(a,b){return (d[a][1]||0)-(d[b][1]||0);});for(var i=0;i<ks.length-1200;i++)delete d[ks[i]];}
  localStorage.setItem("mimo.logos.v1",JSON.stringify(d));}catch(e){}}
function lqState(u){var d=lqDisk(),e=d[u];if(!e)return "";var age=Date.now()-(e[1]||0);
  if(e[0]==="ok")return age<30*864e5?"ok":"";if(e[0]==="bad")return age<36e5?"bad":"";return "";}
function lqMark(u,st){var d=lqDisk();d[u]=[st,Date.now()];lqSave();}
function lqVariants(u){var v=[u];
  try{if(/^https:\/\//i.test(u))v.push(u.replace(/^https:/i,"http:"));else if(/^http:\/\//i.test(u))v.push(u.replace(/^http:/i,"https:"));}catch(e){}
  return v;}
function lqPaint(lg,url,cls){
  var im=document.createElement("img");im.alt="";im.decoding="async";
  try{im.referrerPolicy="no-referrer";}catch(e){}
  im.onload=function(){if(!im.naturalWidth)return;lg.textContent="";lg.style.background="#1b1e29";im.className=cls||"";lg.appendChild(im);};
  im.src=url;
}
/* The list is redrawn often, so a logo that arrives after a redraw goes into
   whichever row is on screen now, not into the row it was asked for. */
function lqPaintAll(url){
  var els=document.querySelectorAll(".lg2,.llogo");
  for(var i=0;i<els.length;i++){var e=els[i];
    if(e._logo===url&&!e.querySelector("img"))lqPaint(e,url,e._logoCls);}
}
function lqStart(job){
  var u=job.v[job.vi]||job.url,im=document.createElement("img"),settled=false;
  var timer=setTimeout(function(){finish(false);},8000);
  function finish(ok){
    if(settled)return;settled=true;clearTimeout(timer);
    if(ok){lqMark(job.url,"ok");lqPaintAll(job.url);}
    else{
      job.tries=(job.tries||0)+1;
      var wait=0;
      if(job.vi+1<job.v.length){job.vi++;wait=0;}
      else if(job.tries<3){job.vi=0;wait=job.tries===1?1000:3000;}
      else{lqMark(job.url,"bad");job.dead=1;}
      if(!job.dead)LQ.q.push(job);
      LQ.active=Math.max(0,LQ.active-1);
      setTimeout(lqPump,wait||40);
      return;
    }
    LQ.active=Math.max(0,LQ.active-1);
    setTimeout(lqPump,0);
  }
  im.alt="";im.decoding="async";
  try{im.referrerPolicy="no-referrer";}catch(e){}
  im.onload=function(){finish(im.naturalWidth>0);};
  im.onerror=function(){finish(false);};
  im.src=u;
}
function lqPump(){
  if(LQ.timer)return;
  var wait=LQ.gap-(Date.now()-LQ.last);
  if(wait>0){LQ.timer=setTimeout(function(){LQ.timer=0;lqPump();},wait);return;}
  while(LQ.active<LQ.max&&LQ.q.length){LQ.last=Date.now();LQ.active++;lqStart(LQ.q.shift());}
}
function lqWant(lg,url,cls){
  url=String(url||"").replace(/^\s+|\s+$/g,"");
  if(!url||!lg)return;
  if(LQ.seen[url]||lqState(url)==="bad")return;
  LQ.seen[url]=1;
  LQ.q.push({lg:lg,url:url,cls:cls||"",v:lqVariants(url),vi:0});
  lqPump();
}
/* Only rows near the viewport ask for a logo. Without IntersectionObserver the
   queue still paces them. */
var LQIO=null;
function lqWatch(lg,url,cls){
  if(!url||!lg)return;
  var st=lqState(url);
  if(st==="bad")return;
  lg._logo=url;lg._logoCls=cls||"";
  if(st==="ok"){lqPaint(lg,url,cls);return;}
  if(!("IntersectionObserver" in window)){lqWant(lg,url,cls);return;}
  if(!LQIO)LQIO=new IntersectionObserver(function(es){
    for(var i=0;i<es.length;i++){var e=es[i];
      if(e.isIntersecting){LQIO.unobserve(e.target);lqWant(e.target,e.target._logo,e.target._logoCls);}}
  },{root:null,rootMargin:"400px 0px"});
  LQIO.observe(lg);
}

var IQ={pending:[],active:[],max:8};
function imgPri(c){
  var row=c.closest?c.closest(".row"):null,ct=$("content"),dy=row?Math.abs(row.offsetTop-ct.scrollTop-150):Math.abs((c.offsetTop||0)-ct.scrollTop-200),st0=c.parentNode,dx=st0?Math.max(0,c.offsetLeft-(st0.scrollLeft||0)-1800):0;
  return dy+dx*0.5;
}
function imgDone(c){var i=IQ.active.indexOf(c);if(i>=0)IQ.active.splice(i,1);clearTimeout(c._qt);pumpImgs();}
function queueImg(c){if(!c._src||c._img.src)return;if(IQ.pending.indexOf(c)<0&&IQ.active.indexOf(c)<0)IQ.pending.push(c);}
/* ---------- 0.9.46: actor photos without a key ----------
   Wikipedia's public page summary gives a portrait for most known actors. Only
   the name is sent; the answer is accepted when the page is a person page whose
   one-line description names an acting or performing job, so a place or a film
   with the same name never gets used. Results (also misses) are cached here. */
var WIKIMEM={},WIKIJOB=/actor|actress|singer|filmmaker|director|comedian|presenter|performer|model|television|film|musician|rapper|voice|\u0645\u0645\u062B\u0644|\u0645\u063A\u0646|\u0645\u062E\u0631\u062C|\u0641\u0646\u0627\u0646|\u0643\u0648\u0645\u064A\u062F|\u0645\u0642\u062F\u0645|\u0645\u0630\u064A\u0639|\u0645\u0646\u062A\u062C/i;
function wikiCache(){try{return JSON.parse(localStorage.getItem("mimo.wikiph.v1")||"{}")||{};}catch(e){return {};}}
function wikiPhoto(name,cb){
  name=String(name||"").replace(/^\s+|\s+$/g,"");
  if(name.length<3||!window.fetch){cb("");return;}
  if(WIKIMEM.hasOwnProperty(name)){if(WIKIMEM[name]&&WIKIMEM[name].then)WIKIMEM[name].then(cb);else cb(WIKIMEM[name]);return;}
  var c=wikiCache();
  if(c.hasOwnProperty(name)){WIKIMEM[name]=c[name];cb(c[name]);return;}
  var lang=/[\u0600-\u06FF]/.test(name)?"ar":"en";
  var pr=fetch("https://"+lang+".wikipedia.org/api/rest_v1/page/summary/"+encodeURIComponent(name.replace(/ /g,"_"))+"?redirect=true").then(function(r){return r.ok?r.json():null;}).then(function(j){
    var u="";
    if(j&&j.type==="standard"&&j.thumbnail&&j.thumbnail.source&&WIKIJOB.test(String(j.description||"")))u=String(j.thumbnail.source).replace(/^http:/,"https:");
    return u;
  }).catch(function(){return null;}).then(function(u){
    if(u===null){delete WIKIMEM[name];return "";}
    WIKIMEM[name]=u;
    try{var cc=wikiCache(),k=0,ks=[];for(var a in cc)if(cc.hasOwnProperty(a))ks.push(a);if(ks.length>400)cc={};cc[name]=u;localStorage.setItem("mimo.wikiph.v1",JSON.stringify(cc));}catch(e){}
    return u;
  });
  WIKIMEM[name]=pr;
  pr.then(cb);
}

/* 0.9.57: harder photo search for cast without a picture. Order: TMDB person search (when a key is saved), the
   Wikipedia page of that name, then a Wikipedia search for "<name> actor". A hit must be a person with an acting job
   and a title that contains the actor's last name. Misses are cached for the session. */
var PPMEM={};
function lastWord(n){var w=String(n||"").toLowerCase().replace(/[^a-z0-9\u0600-\u06FF ]+/g," ").split(/\s+/).filter(Boolean);return w.length?w[w.length-1]:"";}
function wikiSearchPhoto(name,cb){
  var lang=/[\u0600-\u06FF]/.test(name)?"ar":"en",lw=lastWord(name);
  if(!window.fetch||!lw){cb("");return;}
  fetch("https://"+lang+".wikipedia.org/w/api.php?action=query&generator=search&gsrsearch="+encodeURIComponent(name+(lang==="en"?" actor":""))+"&gsrlimit=4&prop=pageimages%7Cdescription&piprop=thumbnail&pithumbsize=300&format=json&origin=*")
    .then(function(r){return r.ok?r.json():null;}).then(function(j){
      var ps=[],k;if(j&&j.query&&j.query.pages)for(k in j.query.pages)ps.push(j.query.pages[k]);
      ps.sort(function(a,b){return a.index-b.index;});
      for(var i=0;i<ps.length;i++){var p=ps[i];
        if(p.thumbnail&&p.thumbnail.source&&String(p.title||"").toLowerCase().indexOf(lw)>=0&&WIKIJOB.test(String(p.description||"")))return String(p.thumbnail.source).replace(/^http:/,"https:");}
      return "";
    }).catch(function(){return "";}).then(cb);
}
function personPhoto(name,cb){
  name=String(name||"").replace(/^\s+|\s+$/g,"");
  if(PPMEM.hasOwnProperty(name)){if(PPMEM[name]&&PPMEM[name].then)PPMEM[name].then(cb);else cb(PPMEM[name]);return;}
  var pr=new Promise(function(res){
    var viaWiki=function(){wikiPhoto(name,function(u){if(u){res(u);return;}wikiSearchPhoto(name,res);});};
    if(!tmdbKey()){viaWiki();return;}
    tmdbGet("/search/person",{query:name,include_adult:"false"}).then(function(j){
      var rs=(j&&j.results)||[],lw=lastWord(name),i;
      for(i=0;i<rs.length&&i<5;i++)if(rs[i].profile_path&&lastWord(rs[i].name)===lw&&rs[i].known_for_department==="Acting"){res("https://image.tmdb.org/t/p/w185"+rs[i].profile_path);return;}
      viaWiki();
    },viaWiki);
  }).then(function(u){PPMEM[name]=u||"";return u||"";});
  PPMEM[name]=pr;pr.then(cb);
}
var POSTERMEMO={};
function nextPoster(c){
  c._stage=(c._stage||0)+1;
  var it=c._item||{};
  if(c._stage===1&&c._src0){
    c._src="https://wsrv.nl/?w=360&url="+encodeURIComponent(c._src0);c._tries=0;
    setTimeout(function(){queueImg(c);pumpImgs();},50);return true;
  }
  if(c._stage===2&&!tmdbKey())c._stage=3;
  if(c._stage===2&&tmdbKey()&&(it.type==="series"||it.type==="movies")){
    var nm=String(it.name||"").replace(/\s*[\(\[]\s*(19|20)\d\d\s*[\)\]]\s*$/,"").replace(/^\s+|\s+$/g,""),tv=it.type==="series",mk=(tv?"t|":"m|")+nm;
    var done=function(u){if(!u||!document.body.contains(c)){return;}c._src="https://image.tmdb.org/t/p/w342"+u;c._tries=0;queueImg(c);pumpImgs();};
    if(POSTERMEMO[mk]!==undefined){done(POSTERMEMO[mk]);return !!POSTERMEMO[mk];}
    if(nm.length<2)return false;
    tmdbGet(tv?"/search/tv":"/search/movie",{query:nm}).then(function(j){
      var r=(j&&j.results)||[],w=titleKey(nm),pk="";
      for(var i=0;i<r.length&&!pk;i++){var q=r[i];if(!q.poster_path)continue;var ns=[q.title,q.name,q.original_title,q.original_name];for(var k=0;k<ns.length;k++)if(ns[k]&&titleKey(ns[k])===w){pk=q.poster_path;break;}}
      POSTERMEMO[mk]=pk;done(pk);
    }).catch(function(){});
    return true;
  }
  if(c._stage===3&&(it.type==="series"||it.type==="movies")&&/[A-Za-z]/.test(String(it.name||""))&&window.fetch){
    wikiFilm(it,function(u){if(!u||!document.body.contains(c))return;c._src=u;c._tries=0;queueImg(c);pumpImgs();});
    return true;
  }
  return false;
}
/* 0.9.46: last resort poster with no key: the film or series page on Wikipedia. Accepted only when the page says film/series and, if the title has a year, the year matches. */
function wikiFilm(it,cb){
  var raw=String(it.name||""),ym=/(19|20)\d\d/.exec(raw),yr=ym?ym[0]:"";
  var nm=raw.replace(/[\(\[][^\)\]]*[\)\]]/g," ").replace(/\b(4K|FHD|HD|UHD|1080p|720p|MULTI|ARABIC|AR|EN|SUB|DUB)\b/gi," ").replace(/\s+/g," ").replace(/^\s+|\s+$/g,"");
  if(nm.length<3){cb("");return;}
  var tv=it.type==="series",base=nm.replace(/ /g,"_"),tries=[base+(tv?"_(TV_series)":"_(film)"),base];
  if(yr&&!tv)tries.unshift(base+"_("+yr+"_film)");
  var ck="f|"+(tv?"t":"m")+"|"+nm+"|"+yr;
  if(POSTERMEMO[ck]!==undefined){cb(POSTERMEMO[ck]);return;}
  var disk={};try{disk=JSON.parse(localStorage.getItem("mimo.wikipf.v1")||"{}")||{};}catch(e){disk={};}
  if(disk.hasOwnProperty(ck)){POSTERMEMO[ck]=disk[ck];cb(disk[ck]);return;}
  var keep=function(u){try{var n=0,k;for(k in disk)if(disk.hasOwnProperty(k))n++;if(n>1500)disk={};disk[ck]=u;localStorage.setItem("mimo.wikipf.v1",JSON.stringify(disk));}catch(e){}};
  var step=function(i){
    if(i>=tries.length){POSTERMEMO[ck]="";keep("");cb("");return;}
    fetch("https://en.wikipedia.org/api/rest_v1/page/summary/"+encodeURIComponent(tries[i])+"?redirect=true").then(function(r){return r.ok?r.json():null;}).then(function(j){
      var d=String(j&&j.description||""),ok=j&&j.type==="standard"&&j.thumbnail&&j.thumbnail.source&&/film|series|television|miniseries|sitcom/i.test(d);
      if(ok&&yr&&/\b(19|20)\d\d\b/.test(d)&&d.indexOf(yr)<0)ok=false;
      if(ok){var u=String(j.thumbnail.source).replace(/^http:/,"https:");POSTERMEMO[ck]=u;keep(u);cb(u);}else step(i+1);
    }).catch(function(){step(i+1);});
  };
  step(0);
}
function pumpImgs(){
  /* 0.9.53: while a title is playing, poster downloads wait so the stream gets the whole connection */
  var pl0=document.getElementById("player");if(pl0&&!pl0.classList.contains("hidden"))return;
  /* drop loads whose card left the page; far-away loads keep their slot unless the queue is busy */
  IQ.pending=IQ.pending.filter(function(c){return document.body.contains(c)&&!c._img.src;});
  IQ.active.slice().forEach(function(c){
    if(!document.body.contains(c)){try{c._img.removeAttribute("src");}catch(e){}imgDone(c);return;}
    /* abort a far-away load only when closer cards are waiting, then re-queue it so it is never lost */
    if(c._img.src&&!c._img.complete&&imgPri(c)>5000&&IQ.pending.length){try{c._img.removeAttribute("src");}catch(e){}var i=IQ.active.indexOf(c);if(i>=0)IQ.active.splice(i,1);clearTimeout(c._qt);queueImg(c);}
  });
  while(IQ.active.length<IQ.max&&IQ.pending.length){
    var bi=0,bp=1e9;
    for(var i=0;i<IQ.pending.length;i++){var p=imgPri(IQ.pending[i]);if(p<bp){bp=p;bi=i;}}
    var c=IQ.pending.splice(bi,1)[0];
    if(c._img.src)continue;
    IQ.active.push(c);
    (function(c){
      var settled=false;
      var fin=function(ok){
        if(settled)return;settled=true;clearTimeout(c._qt);
        c._img.removeEventListener("load",onload);c._img.removeEventListener("error",onerr);
        var good=ok&&c._img.complete&&c._img.naturalWidth>0;
        var i=IQ.active.indexOf(c);if(i>=0)IQ.active.splice(i,1);
        if(!good){
          try{c._img.removeAttribute("src");}catch(e){}
          c._tries=(c._tries||0)+1;
          if(!c._src0)c._src0=c._src;
          /* 0.9.45: one retry, then fallbacks: an https copy of the image (pages on https block http covers), then the TMDB poster when a key is saved */
          if(c._tries<2&&document.body.contains(c)){setTimeout(function(){queueImg(c);pumpImgs();},700);return;}
          if(document.body.contains(c)&&nextPoster(c)){return;}
        }
        pumpImgs();
      };
      var onload=function(){fin(true);},onerr=function(){fin(false);};
      c._img.addEventListener("load",onload);c._img.addEventListener("error",onerr);
      c._qt=setTimeout(function(){fin(false);},12000);
      c._img.src=c._src;
    })(c);
  }
}
function sLeft(strip){var l=strip.scrollLeft;return l<0?strip.scrollWidth-strip.clientWidth+l:l;}
function sLeftSet(strip,v){
  var m=strip.scrollWidth-strip.clientWidth;
  v=Math.max(0,Math.min(m,v||0));
  /* 0.9.101: land on a card edge, never halfway through one. A row that stopped
     between two cards left its first poster sliced at the page margin. */
  var cs=strip.children,base=null,pitch=0,i;
  for(i=0;i<cs.length;i++){
    var c=cs[i];
    if(c&&c.classList&&c.classList.contains("card")){
      if(base===null)base=c.offsetLeft;
      else{pitch=c.offsetLeft-base;break;}
    }
  }
  if(pitch>0&&v>0){v=Math.round(v/pitch)*pitch;if(v>m)v=m-(m%pitch);if(v<0)v=0;}
  strip.scrollLeft=(window.I18N&&I18N.isRTL())?v-m:v;
}
function lazyLoad(strip,reach){
  var lim=Math.max(strip.clientWidth||1920,1920)+(reach||0)+sLeft(strip);
  var cs=strip.children;
  for(var i=0;i<cs.length;i++){var c=cs[i];if(c._needPoster&&!c._pDone&&c.offsetLeft<=lim){c._pDone=1;c._item=c._item||null;nextPoster(c);}if(c._img&&!c._img.src&&c._src){if(c.offsetLeft>lim&&i>8)break;if(IQ.pending.indexOf(c)<0&&IQ.active.indexOf(c)<0)IQ.pending.push(c);}}
  pumpImgs();
}
function rowEdges(s){
  var r=s.parentNode;if(!r||!r.querySelectorAll)return;
  var b=r.querySelectorAll(".sedge");if(b.length<2)return;
  var m=s.scrollWidth-s.clientWidth,sl=sLeft(s);
  b[0].classList.toggle("on",sl>8);
  b[1].classList.toggle("on",sl<m-8);
  if(window.__vmore)window.__vmore();
}
function rowPage(s,dir){
  var page=Math.max(400,s.clientWidth-140),m=Math.max(0,s.scrollWidth-s.clientWidth),sl=sLeft(s);
  sLeftSet(s,Math.max(0,Math.min(m,sl+dir*page)));
  rowEdges(s);
}
function rowArrows(r,s){
  /* 0.9.94: the side classes stay fixed; body.rtl already swaps the two sides
     and their arrows, so the way on is the left edge in Arabic. */
  var L=el("button","sedge l"),R=el("button","sedge r");
  L.appendChild(el("span","sg"));R.appendChild(el("span","sg"));
  L.tabIndex=-1;R.tabIndex=-1;
  L.setAttribute("aria-label",I18N.t("Back"));R.setAttribute("aria-label",I18N.t("More"));
  L.onclick=function(){rowPage(s,-1);};
  R.onclick=function(){rowPage(s,1);};
  r.appendChild(L);r.appendChild(R);
  s.addEventListener("scroll",function(){rowEdges(s);});
}
window.addEventListener("resize",function(){
  Array.prototype.forEach.call(document.querySelectorAll(".row .strip"),function(x){rowEdges(x);});
});
function rowEl(def){
  var r=el("section","row"),h=el("h2","",def.title);
  /* 0.9.94: Continue Watching reads as the main row: wide stills, not posters. */
  if(/^(\u2665\s*)?(Continue Watching|متابعة المشاهدة)/.test(String(def.title||"")))r.className+=" cwrow";
  r.appendChild(h);
  var s=el("div","strip"),shown=def.items.slice(0,ROW_MAX);
  var canAll=def.items.length&&!(shown[0]&&shown[0].type==="live");
  function mkMore(){var m=el("button","card f seeall",I18N.t("View all\n")+def.items.length);m._catTitle=def.title;
    m.onclick=function(){rememberFocus();openCat(def.title,def.items);};return m;}
  shown.forEach(function(it,ix){s.appendChild(card(it,shown,true,def.wide,def.first&&ix===0,def.plain));});lazyLoad(s,0);
  /* 0.9.101: a row of one used to leave a poster alone in a wide empty band.
     It now carries a short panel beside it, so the row reads as one block. */
  if(def.items.length===1&&canAll){
    r.className+=" one";
    var only=def.items[0],oi=el("div","oneInfo");
    oi.appendChild(el("div","on",only.name||""));
    var om=only.type==="movies"?movieMeta(only,only._info):heroMeta(only,only._info);
    if(om)oi.appendChild(el("div","om",om));
    var op=String((only._info&&(only._info.plot||only._info.description))||only.plot||only.description||"").slice(0,260);
    if(op)oi.appendChild(el("div","op",op));
    /* the panel stays filled when the provider sent no plot: the same info call
       the detail page makes fills it in, once, for this one title */
    if(!op&&only.type!=="live"){
      var iu=infoReq(only);
      if(iu)fetchT(iu,15000).then(function(r){return r.json();}).then(function(j){
        var inf=j&&j.info;if(!inf)return;only._info=inf;
        var m2=only.type==="movies"?movieMeta(only,inf):heroMeta(only,inf);
        var mm=oi.querySelector(".om");if(mm&&m2)mm.textContent=m2;
        var t2=String(inf.plot||inf.description||"").slice(0,260);
        if(t2&&!oi.querySelector(".op"))oi.appendChild(el("div","op",t2));
      }).catch(function(){});
    }
    s.appendChild(oi);
  }
  s.addEventListener("focusin",function(e){
    lazyLoad(s,(e.target.offsetLeft||0)+1500);
    /* 0.9.91: the row follows the focus. Without this the remote could move on
       to cards past the edge that the strip never brought into view, so a row
       looked like it stopped. */
    var t=e.target;
    if(t&&t.classList&&t.classList.contains("card")){
      var cr=t.getBoundingClientRect(),sr=s.getBoundingClientRect();
      if(cr.left<sr.left+40||cr.right>sr.right-40){try{t.scrollIntoView({inline:"nearest",block:"nearest"});}catch(err){sLeftSet(s,Math.max(0,t.offsetLeft-56));}}
    }
    rowEdges(s);
  });
  /* 0.9.99: a View all tile only when the row actually hides something. A row
     of one or two items opened a page with the same one or two items in it. */
  if(canAll&&def.items.length>shown.length){
    s.appendChild(mkMore());
  }
  r.appendChild(s);
  /* 0.9.91: the row arrows are back. 0.9.84 removed them on the assumption that
     the remote carried a row by itself; it did not, so the cards past the edge
     could not be reached. One chevron on each end, drawn only when there is more
     that way, clicked with the pointer, never in the remote's focus order. */
  rowArrows(r,s);
  setTimeout(function(){rowEdges(s);},0);
  return r;
}
/* 0.9.99: two provider categories with the same name used to draw the same
   heading twice, one under the other. Same title merges into one row. */
/* 0.9.100: one card per title. His panel lists the same film twice as "Mutiny"
   and "Mutiny HD", and the same episode twice in Continue watching. Same
   normalised title and same kind collapse; a film and a series of the same name
   stay apart, and two seasons or episodes of one series stay apart. The keeper
   is the one with artwork, then the higher quality tag, then the one in
   progress. */
function qTagScore(n){
  var t=String(n||"").toUpperCase();
  if(/\b(4K|UHD)\b/.test(t))return 4;
  if(/\bFHD\b/.test(t))return 3;
  if(/\bHD\b/.test(t))return 2;
  if(/\bSD\b/.test(t))return 1;
  return 0;
}
function collapseKey(n){
  return String(n||"").toLowerCase()
    .replace(/[\u2011\u2013\u2014]/g,"-")
    .replace(/[\(\[\{][^\)\]\}]*[\)\]\}]/g," ")
    .replace(/\b(4k|uhd|fhd|hd|sd|1080p|720p|480p|hevc|h264|x264|x265|multi|arabic|arab|subs|sub|dub|dubbed)\b/g," ")
    .replace(/[^0-9a-z\u0600-\u06ff]+/g," ")
    .replace(/\s+/g," ").replace(/^\s+|\s+$/g,"");
}
function collapseItems(items){
  var out=[],idx={};
  (items||[]).forEach(function(it){
    if(!it)return;
    var kind=(it.type==="live")?"live":String(it.type||"");
    var k=kind+"|"+collapseKey(it.name);
    if(it.season!=null&&it.ep!=null)k+="|s"+it.season+"e"+it.ep;
    var sc=function(x){var v=0;if(x.logo)v+=100;if(x.thumb)v+=20;v+=qTagScore(x.name)*2;if(x._resume||x.resume)v+=3;return v;};
    if(idx[k]===undefined){idx[k]=out.length;out.push(it);return;}
    if(sc(it)>sc(out[idx[k]]))out[idx[k]]=it;
  });
  return out;
}
function dedupeRows(defs){
  var seen={},out=[];
  (defs||[]).forEach(function(d){
    if(!d||!d.items||!d.items.length)return;
    d.items=collapseItems(d.items);
    var k=String(d.title||"").replace(/\s+/g," ").trim().toLowerCase();
    if(!k){out.push(d);return;}
    if(seen[k]!==undefined){var t=out[seen[k]];t.items=t.items.concat(d.items);return;}
    seen[k]=out.length;out.push(d);
  });
  return out;
}
function appendRows(){
  var w=document.querySelector(".rows");if(!w)return;
  var end=Math.min(rowState.n+ROW_CHUNK,rowState.defs.length);
  for(var i=rowState.n;i<end;i++){
    var r=rowEl(rowState.defs[i]);
    w.appendChild(r);
    /* 0.9.90: a row is built detached from the page, so the lazyLoad inside
       rowEl queued its posters while the cards were still outside the document
       and pumpImgs dropped every one of them as "not on the page". The queue is
       filled again here, once the row is really attached, so a poster paints
       without waiting for the remote to land on that row. */
    var sp=r.querySelector(".strip");if(sp)lazyLoad(sp,0);
  }
  rowState.n=end;
}
/* ---------- settings ---------- */
var SEC=[["accounts","Accounts"],["language","Language"],["add","Add account"],["performance","Performance"],["playback","Playback"],["phone","Phone remote"],["tmdb","TMDB API key"],["apifoot","API-Football key"],["clock","Clock and weather"],["prayer","Prayer times"],["library","Library and sorting"],["profiles","Profiles"],["parental","Parental control"],["free","Free channels"],["speed","Speed test"],["audit","Maintenance"],["backup","Backup"],["about","About"],["exit","Exit"]].filter(function(s){return !(FREE_OFF&&s[0]==="free");}).filter(function(s){
  /* 0.9.230: on a phone there is no helper service for the phone remote to talk to,
     and a web page cannot close itself, so neither entry is offered there. Both stay
     on the television, the PC and everywhere else. */
  if(!document.documentElement.classList.contains("phone"))return true;
  return !(s[0]==="phone"||s[0]==="exit");
});
var LANGS=[["","Automatic"],["ar","Arabic"],["en","English"],["fr","French"],["es","Spanish"],["tr","Turkish"],["de","German"],["it","Italian"]];
var SORTS=[["provider","Provider order"],["added","Recently added"],["rating","Top rated"],["year","Year (newest first)"],["az","A to Z"]];
var acctInfo={};
(function(){try{var m=JSON.parse(localStorage.getItem("mimo.acct")||"{}");for(var k in m)acctInfo[k]=m[k];}catch(e){}})();
function saveAcct(id,ui){acctInfo[id]={ui:ui,at:Date.now()};try{var m={};for(var k in acctInfo)if(acctInfo[k]&&acctInfo[k].ui)m[k]=acctInfo[k];localStorage.setItem("mimo.acct",JSON.stringify(m));}catch(e){}}
function acctState(ui){
  if(!ui)return {k:"unknown",label:"Not checked",cls:"unk"};
  var stt=String(ui.status||""),exp=+ui.exp_date||0,expired=exp>0&&exp*1000<Date.now();
  if(expired)return {k:"expired",label:"Expired",cls:"bad"};
  if(stt&&!/active/i.test(stt))return {k:"bad",label:stt,cls:"bad"};
  if(String(ui.auth)==="0")return {k:"bad",label:"Not valid",cls:"bad"};
  return {k:"valid",label:"Valid",cls:"ok"};
}
function fmtDate(sec){var d=new Date(+sec*1000),M=I18N.months();return d.getDate()+" "+M[d.getMonth()]+" "+d.getFullYear();}
function fmtAgo(tt){var m=Math.floor((Date.now()-tt)/60000);if(m<1)return I18N.t("Just now");if(m<60)return m+I18N.t(" min ago");var h=Math.floor(m/60);if(h<24)return h+I18N.t(" h ago");return Math.floor(h/24)+I18N.t(" d ago");}
function hostOf(sv){return String(sv||"").replace(/^https?:\/\//i,"").replace(/\/.*$/,"");}
function refreshAccount(src,done){
  if(src.kind!=="xtream"){acctInfo[src.id]={note:"Playlist link. No account details."};done();return;}
  var cd=0,lt=0;try{cd=+localStorage.getItem("mimo.cool")||0;lt=+localStorage.getItem("mimo.rlast"+src.id)||0;}catch(e){}
  if(Date.now()<cd){acctInfo[src.id]={ui:(acctInfo[src.id]||{}).ui,at:(acctInfo[src.id]||{}).at,note:"The provider asked us to slow down. Waiting "+Math.ceil((cd-Date.now())/60000)+" more minutes."};done();return;}
  if(Date.now()-lt<60000){acctInfo[src.id]={ui:(acctInfo[src.id]||{}).ui,at:(acctInfo[src.id]||{}).at,note:"Checked a moment ago. Wait a minute before refreshing again."};done();return;}
  try{localStorage.setItem("mimo.rlast"+src.id,String(Date.now()));}catch(e){}
  var old=acctInfo[src.id]||{};acctInfo[src.id]={ui:old.ui,at:old.at,note:"Checking..."};done();
  var bases=serverVariants(src.server).slice(0,2),i=0,lastErr="",lastUrl="",firstUrl="",lastStatus=0,t0=Date.now();
  /* "Could not reach the server" hid four very different problems. Say which one
     it is: no answer, wrong address, rejected login, rate limit, or the browser
     refusing an answer the server did send (no CORS headers, which happens when
     the desktop shell loads the app from a local file). */
  var withVersion=function(t){var v=(window.APP_CONFIG&&APP_CONFIG.version)||"";return t+(v?"  (app "+v+")":"");};
  var noteFor=function(){
    var host=hostOf(src.server)||String(src.server||"");
    var m=String(lastErr||"");
    if(lastStatus===401||lastStatus===403)return withVersion("The server answered HTTP "+lastStatus+" and rejected the login. Check the username (capitals matter) and the password, or the account may be expired.");
    if(lastStatus===404)return withVersion("HTTP 404 at "+host+". The address is wrong: check the host name and the port.");
    if(lastStatus===429)return withVersion("HTTP 429: the provider is limiting requests. Wait a few minutes, then press Refresh details.");
    if(lastStatus>=500)return withVersion("HTTP "+lastStatus+" from "+host+". The provider's server is failing, not this app.");
    if(lastStatus)return withVersion("The server answered HTTP "+lastStatus+" but not with a login reply. The address or port may be wrong.");
    if(/AbortError|abort|timed out|timeout/i.test(m)||Date.now()-t0>11000)return withVersion("No answer from "+host+" after 12 seconds. The host may be down, the port blocked by a firewall, or the address wrong.");
    return withVersion("Could not reach "+host+". The port is closed, the host name is wrong, or the connection is blocked.");
  };
  var probe=function(){
    var pu=firstUrl||lastUrl;
    if(!pu||!window.fetch)return Promise.reject();
    return new Promise(function(res,rej){
      var to=setTimeout(function(){rej();},6000);
      fetch(pu,{mode:"no-cors",cache:"no-store"}).then(function(){clearTimeout(to);res();},function(){clearTimeout(to);rej();});
    });
  };
  var finish=function(){
    if(lastStatus){acctInfo[src.id]={ui:old.ui,at:old.at,note:noteFor()};return done();}
    probe().then(function(){
      acctInfo[src.id]={ui:old.ui,at:old.at,note:withVersion("The server answers, but it refused this app's request (no CORS headers). The login itself may be fine. Try the browser version of Mimo IPTV, or ask the provider to allow it.")};
      done();
    },function(){
      acctInfo[src.id]={ui:old.ui,at:old.at,note:noteFor()};done();
    });
  };
  var take=function(d,u){
    var j=null;try{j=JSON.parse(d.text);}catch(e){}
    if(j&&j.user_info){
      var ui=j.user_info;saveAcct(src.id,ui);
      var refused=(String(ui.auth)==="0")||(ui.status&&!/active/i.test(String(ui.status)));
      if(refused)acctInfo[src.id]={ui:ui,at:Date.now(),note:withVersion("The server answered"+(lastStatus?" HTTP "+lastStatus:"")+" and refused the login: the account shows \""+(ui.status||"not valid")+"\". Check the username, or contact the provider.")};
      done();return true;
    }
    lastErr="HTTP "+d.status;lastStatus=+d.status||0;lastUrl=u;return false;
  };
  var next=function(){
    if(i>=bases.length)return finish();
    var u=Parse.xtreamApi({server:bases[i++],user:src.user,pass:src.pass},"");
    if(!firstUrl)firstUrl=u;
    browserDiag(u,12000).then(function(d){
      if(take(d,u))return;
      if(lastStatus>=400)return next();
      /* HTTP 200 that is not a login reply: let the helper retry with other User-Agents. */
      getDiag(u,12000,2).then(function(d2){
        if(take(d2,u))return;
        next();
      },function(e){lastErr=(e&&e.message)||"failed";var m=/(?:HTTP |Chrome |okhttp |VLC |Lavf )([45]\d\d)/.exec(lastErr);lastStatus=m?+m[1]:0;lastUrl=u;next();});
    },function(e){lastErr=(e&&e.message)||"failed";lastUrl=u;next();});
  };
  next();
}
function rerender(pane,sec){
  var fs=Array.prototype.slice.call(pane.querySelectorAll(".f")),i=fs.indexOf(document.activeElement);
  settingsPane(sec,pane);
  if(i>=0){var n=pane.querySelectorAll(".f");if(n[Math.min(i,n.length-1)])n[Math.min(i,n.length-1)].focus({preventScroll:true});}
}
/* 0.9.58: real city photos from Wikipedia (the lead image of each city page, one small request for all cities).
   The picture links are cached on the device for 30 days, a photo is loaded only when its card is on screen, and
   the drawn skyline stays underneath as the fallback. Free, no key. Licences: see the credit line. */
var CITYWIKI={"Tripoli":"Tripoli, Libya","New York":"New York City","Singapore":"Marina Bay, Singapore"};
var CITYPIC={map:null,wait:null};
function cityPicMap(){
  if(CITYPIC.map)return Promise.resolve(CITYPIC.map);
  if(CITYPIC.wait)return CITYPIC.wait;
  var c=null;try{c=JSON.parse(localStorage.getItem("mimo.citypic.v1")||"null");}catch(e){}
  if(c&&c.m&&c.t&&Date.now()-c.t<2592000000){CITYPIC.map=c.m;return Promise.resolve(c.m);}
  var cl=window.MimoClock?window.MimoClock.cities():[],titles=[],back={},i;
  for(i=0;i<cl.length;i++){var t=CITYWIKI[cl[i][0]]||cl[i][0];titles.push(t);back[t]=cl[i][0];}
  if(!window.fetch||!titles.length)return Promise.resolve({});
  CITYPIC.wait=fetch("https://en.wikipedia.org/w/api.php?action=query&prop=pageimages&piprop=thumbnail&pithumbsize=320&redirects=1&format=json&origin=*&titles="+encodeURIComponent(titles.join("|")))
    .then(function(r){return r.ok?r.json():null;}).then(function(j){
      var m={},k,rd={};
      if(!j||!j.query)return {};
      (j.query.redirects||[]).forEach(function(x){rd[x.to]=x.from;});
      for(k in j.query.pages){var p=j.query.pages[k],nm=back[p.title]||back[rd[p.title]];
        if(nm&&p.thumbnail&&p.thumbnail.source)m[nm]=String(p.thumbnail.source).replace(/^http:/,"https:");}
      if(Object.keys(m).length>10){CITYPIC.map=m;try{localStorage.setItem("mimo.citypic.v1",JSON.stringify({t:Date.now(),m:m}));}catch(e){}}
      return m;
    }).catch(function(){return {};}).then(function(m){CITYPIC.wait=null;return m;});
  return CITYPIC.wait;
}
function cityPhotos(cg){
  var busy=false,n=0;
  var visible=function(b){var r=b.getBoundingClientRect(),h=window.innerHeight||1080;return r.bottom>-150&&r.top<h+150&&r.width>0;};
  var run=function(){
    if(busy)return;
    if(!document.body.contains(cg)){document.removeEventListener("scroll",onScroll,true);document.removeEventListener("focusin",onScroll,true);return;}
    var cards=cg.querySelectorAll(".ccard[data-city]"),todo=[],i;
    for(i=0;i<cards.length;i++)if(!cards[i]._pic&&visible(cards[i]))todo.push(cards[i]);
    if(!todo.length)return;
    busy=true;
    cityPicMap().then(function(m){
      busy=false;
      todo.forEach(function(b){
        var u=m[b.getAttribute("data-city")];if(!u||b._pic)return;b._pic=1;
        /* 0.9.75: a 196x138 tile does not need the full photograph. Wikimedia
           originals are several megabytes each, which is what made the grid
           stutter while scrolling; the 220px thumbnail is the same picture. */
        var paint=function(src){var d=el("div","cphoto");d.style.backgroundImage="url("+src+")";var a=b.querySelector(".cart");if(a&&a.nextSibling)b.insertBefore(d,a.nextSibling);else b.appendChild(d);};
        var th=cityThumb(u),im=new Image();
        im.onload=function(){paint(th||u);};
        im.onerror=function(){if(!th)return;var im2=new Image();im2.onload=function(){paint(u);};im2.src=u;};
        im.src=th||u;
      });
    });
  };
  var tm=0,onScroll=function(){clearTimeout(tm);tm=setTimeout(run,150);};
  document.addEventListener("scroll",onScroll,true);document.addEventListener("focusin",onScroll,true);
  setTimeout(run,300);
}
function cityThumb(u){
  var m=/^(https?:\/\/upload\.wikimedia\.org\/wikipedia\/[^\/]+)\/([0-9a-f])\/([0-9a-f]{2})\/([^\/]+)$/.exec(String(u||""));
  if(!m)return "";
  return m[1]+"/thumb/"+m[2]+"/"+m[3]+"/"+m[4]+"/220px-"+m[4];
}
function cityArt(name,c){
  var h=12;try{var pt=c?window.MimoClock.parts(c):{h:new Date().getHours()};h=pt.h;}catch(e){}
  var hs=0,i;for(i=0;i<name.length;i++)hs=(hs*31+name.charCodeAt(i))%9973;
  var night=h<5||h>=19,dusk=(h>=5&&h<7)||(h>=17&&h<19);
  var top=night?"#0b1030":dusk?"#4a2c6b":"#2f7fd0",bot=night?"#26306b":dusk?"#f08a4b":"#8fd0f5";
  var hue=hs%360,b1="hsl("+hue+",35%,"+(night?"14%":"22%")+")",b2="hsl("+((hue+40)%360)+",30%,"+(night?"20%":"30%")+")";
  var g="<svg viewBox='0 0 200 100' preserveAspectRatio='xMidYMid slice' xmlns='http://www.w3.org/2000/svg'><defs><linearGradient id='s"+hs+"' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='"+top+"'/><stop offset='1' stop-color='"+bot+"'/></linearGradient></defs><rect width='200' height='100' fill='url(#s"+hs+")'/>";
  g+=night?"<circle cx='"+(30+hs%140)+"' cy='22' r='9' fill='#f3f0d0'/>":"<circle cx='"+(30+hs%140)+"' cy='"+(dusk?58:24)+"' r='11' fill='"+(dusk?"#ffd7a0":"#fff3b0")+"'/>";
  if(night)for(i=0;i<14;i++)g+="<circle cx='"+((hs*(i+3))%200)+"' cy='"+((hs*(i+7))%45)+"' r='0.9' fill='#fff'/>";
  var x=0,seed=hs,w,ht;
  while(x<200){seed=(seed*1103+12345)%32749;w=10+seed%14;seed=(seed*1103+12345)%32749;ht=22+seed%46;
    g+="<rect x='"+x+"' y='"+(100-ht)+"' width='"+(w-1)+"' height='"+ht+"' fill='"+((x/w|0)%2?b1:b2)+"'/>";
    if(night||dusk){for(var k=0;k<3;k++){seed=(seed*1103+12345)%32749;if(seed%3){g+="<rect x='"+(x+2+(seed%4)*2)+"' y='"+(100-ht+4+k*8)+"' width='2' height='3' fill='#ffd978'/>";}}}
    x+=w;}
  return g+"</svg>";
}
function setCard(parent,title,sub){var c=el("div","scard");if(title)c.appendChild(el("h3","",title));if(sub)c.appendChild(el("p","ssub",sub));parent.appendChild(c);return c;}
function sbtn(parent,text,fn,cls){var b=el("button","btn f sm"+(cls?" "+cls:""),text);b.onclick=fn;parent.appendChild(b);return b;}
function cycle(parent,label,opts,cur,onset){
  var idx=0;opts.forEach(function(o,i){if(o[0]===cur)idx=i;});
  var wrap=el("div","dd");parent.appendChild(wrap);
  var b=el("button","opt f ddb","");wrap.appendChild(b);
  var list=null;
  var set=function(){b.textContent="";b.appendChild(el("span","ol",label));b.appendChild(el("span","ov",opts[idx][1]+"  \u25BE"));};
  var close=function(){if(list){wrap.removeChild(list);list=null;wrap._open=null;}};
  set();
  b.onclick=function(){
    if(list){close();return;}
    list=el("div","ddl");wrap._open=close;
    opts.forEach(function(o,i){
      var x=el("button","ddo f"+(i===idx?" on":""),(i===idx?"\u2713  ":"")+o[1]);
      x.onclick=function(){idx=i;set();close();b.focus({preventScroll:true});onset(o[0]);};
      list.appendChild(x);
    });
    wrap.appendChild(list);
    var on=list.querySelector(".on")||list.firstChild;if(on)on.focus({preventScroll:true});
  };
  return b;
}

/* ---------- TMDB key page (own settings entry) ----------
   The key is optional: without it the app uses only what the provider sends.
   With it, titles the provider leaves bare get cast photos, character names,
   ratings and trailers. It is stored on this TV and sent only to TMDB. */
function tmdbStopPhone(){
  if(st.phoneTimer){clearInterval(st.phoneTimer);st.phoneTimer=0;}
  /* the phone remote uses the same helper: only stop the server here when the
     TMDB page is the one that started it */
  if(!st.tmdbPhone)return;
  st.tmdbPhone=false;
  try{luna("phoneStop",{},3000).catch(function(){});}catch(e){}
}
function tmdbPane(pane){
  tmdbStopPhone();
  pane.textContent="";
  pane.appendChild(el("h2","","TMDB API key"));
  pane.appendChild(el("p","ssub","Add, edit or remove your TMDB key. It stays on this TV."));
  var key=(Store.prefs().tmdbKey||"").replace(/^\s+|\s+$/g,"");
  var wrap=el("div","tmwrap"),left=el("div","tml"),right=el("div","tmqr");
  var c1=setCard(left,"What the key adds","Your provider sends the plot and genre only. A free TMDB key fills in cast photos, character names, ratings and trailers for the titles it leaves blank. Nothing is charged for it.");
  var c2=setCard(left,"Your key");
  var kmask=function(k){k=String(k||"");return k.length<=8?k.slice(0,2)+"\u2026"+k.slice(-2):k.slice(0,4)+"\u2026"+k.slice(-4);};
  var status=el("p","ssub",key?(I18N.t("TMDB key saved (")+kmask(key)+")"):"No key saved yet.");
  c2.appendChild(status);
  var tin=document.createElement("input");
  tin.className="f sinput";tin.id="f_tmdb";
  tin.type=key?"password":"text";
  tin.value=key;
  tin.placeholder="Paste or type the TMDB key";
  tin.autocapitalize="off";tin.autocomplete="off";
  c2.appendChild(tin);
  var res=el("p","ssub","");
  var act=el("div","tmact");
  sbtn(act,"Save key & refresh",function(){
    var k=tin.value.replace(/^\s+|\s+$/g,"");
    if(!k){setStatus("Type the key first.");return;}
    Store.setPref("tmdbKey",k);
    try{localStorage.removeItem("mimo.tmdb.v1");}catch(e){}
    settingsPane("tmdb",pane);
    var f=pane.querySelector("#f_tmdb");if(f)f.focus({preventScroll:true});
    setStatus("TMDB key saved on this TV ("+mask(k)+").");
  },"primary");
  if(key)sbtn(act,"Remove key",function(){
    Store.setPref("tmdbKey","");
    try{localStorage.removeItem("mimo.tmdb.v1");}catch(e){}
    settingsPane("tmdb",pane);
    var fb=pane.querySelector(".btn");if(fb)fb.focus({preventScroll:true});
    setStatus("TMDB key removed from this TV.");
  });
  sbtn(act,"Show / hide key",function(){
    tin.type=(tin.type==="password")?"text":"password";
    tin.focus({preventScroll:true});
  });
  if(key)sbtn(act,"Test key",function(){
    res.textContent=I18N.t("Testing...");
    testTmdb(key).then(function(m){res.textContent=m;});
  });
  c2.appendChild(act);
  c2.appendChild(res);
  c2.appendChild(el("p","ssub","Get a free key at themoviedb.org: sign up, then Settings > API > create a key. Nothing is charged."));

  var q=svcOK()?setCard(right,"From your phone","Scan with your phone. Valid for 5 minutes; keep this page open."):setCard(right,"Type the key here",(SVCDEAD?"Phone entry is not installed on this TV (its helper service is missing). Install the latest .ipk to get it. For now ":"This browser version has no phone entry. ")+"Paste or type the key in the box on the left, then press Save key & refresh. Posters and details fill in after that.");
  var box=el("div","tmqrbox");q.appendChild(box);
  var msg=el("p","ssub","Starting...");box.appendChild(msg);
  var refresh=null;
  function startPhone(){
    if(st.phoneTimer){clearInterval(st.phoneTimer);st.phoneTimer=0;}
    box.textContent="";
    var m2=el("p","ssub","Starting...");box.appendChild(m2);
    luna("phoneStart",{mode:"key",label:"TMDB key"},12000).then(function(r){
      var img=document.createElement("img");img.className="qr";
      try{var qr=qrcode(0,"M");qr.addData(r.url);qr.make();img.src=qr.createDataURL(7,14);}catch(e){}
      box.textContent="";box.appendChild(img);
      st.tmdbPhone=true;selfNote(box,r);
      var t=el("div","qrtext","");
      t.appendChild(el("p","","1. Phone on the same Wi-Fi as this TV."));
      t.appendChild(el("p","","2. Scan the code and paste the key."));
      t.appendChild(el("p","","3. Send it: it lands here and is saved on the TV."));
      t.appendChild(el("p","qrurl",r.url.replace(/\?t=.*/,"")+"  (private code in the QR)"));
      box.appendChild(t);
      var left2=Math.round(300000/1000);
      var tick=el("p","ssub","");
      box.appendChild(tick);
      var paint=function(){tick.textContent=I18N.t("Valid for ")+Math.max(0,left2)+I18N.t(" more seconds.");};
      paint();
      st.phoneTimer=setInterval(function(){
        left2-=2;
        if(left2<=0){clearInterval(st.phoneTimer);st.phoneTimer=0;tick.textContent=hintText("Expired. Press Refresh QR.");return;}
        paint();
        luna("phonePoll",{token:r.token},8000).then(function(x){
          if(x.expired){clearInterval(st.phoneTimer);st.phoneTimer=0;tick.textContent=hintText("Expired. Press Refresh QR.");return;}
          if(!x.done)return;
          clearInterval(st.phoneTimer);st.phoneTimer=0;
          var got=(x.data&&x.data.key)||"";
          if(!got){tick.textContent=I18N.t("The phone sent an empty answer. Try again.");return;}
          Store.setPref("tmdbKey",got.replace(/^\s+|\s+$/g,""));
          try{localStorage.removeItem("mimo.tmdb.v1");}catch(e){}
          settingsPane("tmdb",pane);
          var f=pane.querySelector("#f_tmdb");if(f)f.focus({preventScroll:true});
          setStatus("TMDB key received from your phone and saved on this TV ("+mask(got)+"). It stays on the TV only.");
        }).catch(function(){});
      },2000);
    },function(e){if(SVCDEAD){settingsPane("tmdb",pane);return;}box.textContent="";box.appendChild(el("p","ssub","Could not start the phone page ("+((e&&e.message)||"helper failed")+"). Type the key on the TV instead."));});
  }
  if(svcOK()){
    startPhone();
    refresh=sbtn(q,"Refresh QR",function(){startPhone();});
  }else{
    box.parentNode&&box.parentNode.removeChild(box);
  }
  wrap.appendChild(left);wrap.appendChild(right);
  pane.appendChild(wrap);
}

/* ---------- 0.9.38: the phone as a remote ----------
   The TV's own helper serves a small page on the home Wi-Fi. Every press on
   the phone is queued there and this side drains the queue and replays it as
   the same key codes the TV remote sends, so nothing about the app's
   navigation has to be duplicated. Text goes into whatever field is focused,
   or opens Search with it. Nothing leaves the home network. */
var PH={on:false,timer:0,token:"",url:"",vol:1,hits:0,status:null};
function phoneFire(code){
  var ev=document.createEvent("Event");ev.initEvent("keydown",true,true);
  ev.keyCode=code;ev.which=code;
  var t=document.activeElement||document;t.dispatchEvent(ev);
}
function phoneType(txt){
  var a=document.activeElement;
  if(a&&a.tagName==="INPUT"){
    a.value=txt;
    try{a.dispatchEvent(new Event("input",{bubbles:true}));}catch(e){}
    return;
  }
  st.query=txt;st.tab="search";st.view="rows";st.fromRows=false;render();
  var i=$("f_q");
  if(i){i.value=txt;try{i.focus({preventScroll:true});i.dispatchEvent(new Event("input",{bubbles:true}));}catch(e){}}
}
function phoneVol(d){
  var v=$("video");if(!v)return;
  PH.vol=Math.max(0,Math.min(1,Math.round((v.volume+d)*10)/10));
  try{v.volume=PH.vol;}catch(e){}
  if(!$("player").classList.contains("hidden"))osd(I18N.t("Volume ")+Math.round(PH.vol*100)+"%",true);
  phoneSay(I18N.t("Volume ")+Math.round(PH.vol*100)+"%");
}
function phoneMute(){
  var v=$("video");if(!v)return;
  v.muted=!v.muted;
  if(!$("player").classList.contains("hidden"))osd(I18N.t(v.muted?"Muted":"Sound on"),true);
  phoneSay(I18N.t(v.muted?"Muted":"Sound on"));
}
function phoneSay(txt){
  var el2=PH.status;
  if(el2&&document.body.contains(el2))el2.textContent=txt;
}
function phoneCmd(c){
  PH.hits++;
  if(c.indexOf("text:")===0){phoneType(c.slice(5));phoneSay(I18N.t("Phone connected"));return;}
  if(c==="volup"){phoneVol(0.1);return;}
  if(c==="voldn"){phoneVol(-0.1);return;}
  if(c==="mute"){phoneMute();return;}
  if(c==="home"){st.tab="home";st.view="rows";st.fromRows=false;render();return;}
  if(c==="search"){st.tab="search";st.view="rows";st.fromRows=false;render();return;}
  if(c==="ok"){
    /* a synthetic key event does not press a button the way the TV remote
       does, so OK presses it directly */
    var a=document.activeElement;
    if(a&&(a.tagName==="BUTTON"||a.tagName==="A")){try{a.click();}catch(e){}phoneSay(I18N.t("Phone connected"));return;}
  }
  var m={up:K.UP,down:K.DOWN,left:K.LEFT,right:K.RIGHT,ok:K.ENTER,back:K.BACK,play:K.PLAY};
  var code=m[c];
  if(code){phoneFire(code);phoneSay(I18N.t("Phone connected"));}
}
function phoneStopRemote(){
  if(PH.timer){clearInterval(PH.timer);PH.timer=0;}
  PH.on=false;PH.token="";
  try{luna("phoneStop",{},3000).catch(function(){});}catch(e){}
}
function phoneStartRemote(box,msg,btnWrap){
  phoneStopRemote();
  box.textContent="";
  var wait=el("p","ssub",I18N.t("Starting the phone page..."));
  box.appendChild(wait);
  luna("phoneStart",{mode:"remote",label:"Mimo remote"},12000).then(function(r){
    PH.on=true;PH.token=r.token;PH.url=r.url;PH.hits=0;st.tmdbPhone=false;
    if(st.phoneTimer){clearInterval(st.phoneTimer);st.phoneTimer=0;}
    var img=document.createElement("img");img.className="qr";
    try{var qr=qrcode(0,"M");qr.addData(r.url);qr.make();img.src=qr.createDataURL(7,14);}catch(e){}
    box.textContent="";box.appendChild(img);
    var tx=el("div","qrtext","");
    tx.appendChild(el("p","","1. Phone on the same Wi-Fi as this TV."));
    tx.appendChild(el("p","","2. Scan the code. The page stays open while you use it."));
    tx.appendChild(el("p","","3. Arrows, OK, Back, play/pause, volume and typing."));
    var u=el("p","qrurl",r.url.replace(/\?t=.*/,"")+"  (private code in the QR)");
    tx.appendChild(u);
    box.appendChild(tx);
    PH.status=el("p","ssub",I18N.t("Waiting for your phone"));
    box.appendChild(PH.status);
    if(btnWrap){
      btnWrap.textContent="";
      sbtn(btnWrap,I18N.t("New code"),function(){phoneStartRemote(box,msg,btnWrap);});
      sbtn(btnWrap,I18N.t("Stop the phone remote"),function(){phoneStopRemote();box.textContent="";box.appendChild(el("p","ssub",I18N.t("The phone remote is stopped. The code no longer works.")));btnWrap.textContent="";msg.textContent="";});
    }
    if(PH.timer)clearInterval(PH.timer);
    PH.timer=setInterval(function(){
      if(!PH.on||!PH.token)return;
      var tok=PH.token;
      luna("phonePoll",{token:tok},6000).then(function(x){
        if(!PH.on||PH.token!==tok)return;
        if(x.expired){phoneStopRemote();phoneSay(hintText("The code expired. Press New code."));return;}
        var cmds=x.cmds||[];
        for(var i=0;i<cmds.length;i++)phoneCmd(cmds[i]);
      }).catch(function(){});
    },800);
  },function(e){
    box.textContent="";
    box.appendChild(el("p","ssub","Could not start the phone page ("+((e&&e.message)||"helper failed")+")."));
  });
}
function phonePane(pane){
  pane.appendChild(el("h2","","Phone remote"));
  if(!svcOK()){
    pane.appendChild(el("p","ssub",I18N.t("The phone remote needs the Mimo helper service on the TV, which is not available in this install. Use the TV remote instead.")));
    return;
  }
  var card=setCard(pane,I18N.t("Your phone as a remote"),hintText("Scan the code once, then use your phone for arrows, OK, Back, play/pause, volume and typing. Same Wi-Fi only, and only while Mimo is open: nothing leaves your home."));
  var box=el("div","tmqrbox");card.appendChild(box);
  var msg=el("p","ssub","");
  var btnWrap=el("div","sbr");card.appendChild(btnWrap);
  card.appendChild(msg);
  phoneStartRemote(box,msg,btnWrap);
}
/* ---------- 0.9.39: family profiles ----------
   Each profile keeps its own favourites, history and continue-watching on this
   TV (the first profile keeps the keys it always had). A kids profile applies
   the parental control filter, and cannot open the sections that change
   accounts or the filters. A profile that has a PIN cannot be left without it,
   so a child cannot walk out of the kids profile. */
function profiles(){
  var l=Store.prefs().profiles;
  if(!l||!l.length){l=[{id:"main",name:"Everyone",kids:false,pin:""}];Store.setPref("profiles",l);}
  /* 0.9.46: there must always be one grown-up profile. Anyone already stuck with every profile set to Kids is healed here. */
  var anyAdult=false,hi;for(hi=0;hi<l.length;hi++)if(!l[hi].kids)anyAdult=true;
  if(!anyAdult){l[0].kids=false;l[0].pin="";Store.setPref("profiles",l);try{Store.setPref("profile",l[0].id);}catch(e){}}
  return l;
}
function saveProfiles(l){Store.setPref("profiles",l);}
function profileId(){
  var id=Store.prefs().profile||"main",l=profiles(),i;
  for(i=0;i<l.length;i++)if(l[i].id===id)return id;
  return l[0].id;
}
function profile(){
  var l=profiles(),id=profileId(),i;
  for(i=0;i<l.length;i++)if(l[i].id===id)return l[i];
  return l[0];
}
function profileName(){return profile().name||"Everyone";}
function profileKids(){return !!profile().kids;}
function setProfile(id){
  Store.setPref("profile",id);
  applyPrefs();
  st.tab="home";st.view="rows";st.fromRows=false;
  render();
  setStatus(I18N.t("Profile: ")+profileName());
}
/* a number pad that works with the remote: arrows move, OK presses, digits on
   the remote also type, Back cancels */
function pinDialog(title,expected,onOk){
  showDialog(function(d){
    var f=el("div","dform pinform");
    var h=el("h2","",title);f.appendChild(h);
    var typed="";
    var dots=el("div","pindots","");
    var paint=function(){
      dots.textContent="";
      for(var i=0;i<4;i++)dots.appendChild(el("span","pindot"+(i<typed.length?" on":""),""));
    };
    paint();f.appendChild(dots);
    var msg=el("p","ssub","");f.appendChild(msg);
    var pad=el("div","pinpad");
    var keys=["1","2","3","4","5","6","7","8","9","Clear","0","Cancel"];
    keys.forEach(function(k){
      var b=el("button","btn f pinkey"+(k==="Cancel"?" pincancel":""),I18N.t(k));
      b.onclick=function(){
        if(k==="Cancel"){closeDialog();return;}
        if(k==="Clear"){typed="";paint();msg.textContent="";return;}
        if(typed.length>=4)return;
        typed+=k;paint();
        if(typed.length===4){
          if(typed===String(expected)){
            closeDialog();
            setTimeout(function(){if(onOk)onOk();},40);
          }else{
            typed="";paint();msg.textContent=I18N.t("Wrong PIN.");
          }
        }
      };
      pad.appendChild(b);
    });
    f.appendChild(pad);
    d.appendChild(f);
    pad.addEventListener("keydown",function(e){
      var k=e.keyCode,idx=-1;
      if(k>=49&&k<=57)idx=k-49;
      else if(k===48||k===96)idx=10;
      else if(k>=97&&k<=105)idx=k-97;
      else if(k===8){e.preventDefault();typed=typed.slice(0,-1);paint();return;}
      if(idx>=0){e.preventDefault();var bs=pad.querySelectorAll(".pinkey");if(bs[idx])bs[idx].click();}
    });
  },"pincard");
}
function switchProfile(id){
  var cur=profile();
  if(cur.id===id)return;
  /* the PIN guards the profile you are leaving, not the one you enter: that is
     what keeps a child inside a kids profile */
  if(cur.pin)pinDialog(I18N.t("PIN for ")+cur.name,cur.pin,function(){setProfile(id);});
  else setProfile(id);
}
function profilePane(pane){
  pane.appendChild(el("h2","",I18N.t("Profiles")));
  var kids=profileKids(),cur=profileId();
  var head=setCard(pane,I18N.t("Who is watching"),I18N.t(kids?"This profile is a kids profile: adult content stays hidden and the sections that change accounts are locked.":"Each profile keeps its own favourites, history and continue-watching on this TV. A kids profile hides adult content the way Parental control does."));
  if(kids&&!profile().pin){
    var warn=el("p","ssub",I18N.t("This kids profile has no PIN, so the children can leave it. Set a PIN."));
    warn.id="kidswarn";head.appendChild(warn);
  }
  profiles().forEach(function(pf){
    var row=el("div","prow"+(pf.id===cur?" on":""));
    row.appendChild(el("div","pav",String(pf.name||"?").charAt(0).toUpperCase()));
    var t=el("div","pinfo");
    t.appendChild(el("div","pname",pf.name||"?"));
    t.appendChild(el("div","psub",(pf.kids?I18N.t("Kids"):I18N.t("Grown-up"))+(pf.pin?"  \u00B7  "+I18N.t("PIN set"):"")));
    row.appendChild(t);
    var acts=el("div","pacts");
    if(pf.id!==cur)sbtn(acts,I18N.t("Use"),function(){switchProfile(pf.id);},"primary");
    else acts.appendChild(el("span","pnow",I18N.t("Watching now")));
    if(!kids){
      sbtn(acts,pf.kids?I18N.t("Grown-up"):I18N.t("Kids"),function(){
        var l=profiles(),i,adults=0;
        for(i=0;i<l.length;i++)if(!l[i].kids&&l[i].id!==pf.id)adults++;
        var willKid=false;for(i=0;i<l.length;i++)if(l[i].id===pf.id)willKid=!l[i].kids;
        if(willKid&&!adults){setStatus(I18N.t("Keep at least one grown-up profile. Add another profile first."));return;}
        for(i=0;i<l.length;i++)if(l[i].id===pf.id)l[i].kids=!l[i].kids;
        saveProfiles(l);applyPrefs();settingsPane("profiles",pane);
        setStatus(pf.name+(l.filter(function(x){return x.id===pf.id;})[0].kids?" is a kids profile.":" is a grown-up profile."));
      });
      sbtn(acts,pf.pin?I18N.t("Change PIN"):I18N.t("Set PIN"),function(){
        showDialog(function(d){
          var f=el("div","dform pinform");
          f.appendChild(el("h2","",I18N.t("New 4 digit PIN")));
          var typed="",dots=el("div","pindots",""),msg=el("p","ssub","");
          var paint=function(){dots.textContent="";for(var i=0;i<4;i++)dots.appendChild(el("span","pindot"+(i<typed.length?" on":""),""));};
          paint();f.appendChild(dots);f.appendChild(msg);
          var pad=el("div","pinpad");
          ["1","2","3","4","5","6","7","8","9","Clear","0","Cancel"].forEach(function(k){
            var b=el("button","btn f pinkey"+(k==="Cancel"?" pincancel":""),I18N.t(k));
            b.onclick=function(){
              if(k==="Cancel"){closeDialog();return;}
              if(k==="Clear"){typed="";paint();return;}
              if(typed.length>=4)return;
              typed+=k;paint();
              if(typed.length===4){
                var l=profiles(),i;
                for(i=0;i<l.length;i++)if(l[i].id===pf.id)l[i].pin=typed;
                saveProfiles(l);closeDialog();
                setTimeout(function(){settingsPane("profiles",pane);setStatus(I18N.t("PIN saved for ")+pf.name+".");},40);
              }
            };
            pad.appendChild(b);
          });
          f.appendChild(pad);d.appendChild(f);
          pad.addEventListener("keydown",function(e){
            var k=e.keyCode,idx=-1;
            if(k>=49&&k<=57)idx=k-49;else if(k===48||k===96)idx=10;else if(k>=97&&k<=105)idx=k-97;
            else if(k===8){e.preventDefault();typed=typed.slice(0,-1);paint();return;}
            if(idx>=0){e.preventDefault();var bs=pad.querySelectorAll(".pinkey");if(bs[idx])bs[idx].click();}
          });
        },"pincard");
      });
      if(pf.id!=="main"&&pf.id!==cur)sbtn(acts,I18N.t("Remove"),function(){
        var l=profiles().filter(function(x){return x.id!==pf.id;});
        saveProfiles(l);settingsPane("profiles",pane);setStatus(I18N.t("Profile removed: ")+pf.name+".");
      });
    }
    row.appendChild(acts);
    head.appendChild(row);
  });
  if(!kids){
    var add=setCard(pane,I18N.t("Add a profile"),I18N.t("A second profile for the children, or one for each person. Favourites and history stay separate."));
    var inp=document.createElement("input");inp.className="f sinput";inp.type="text";inp.placeholder=I18N.t("Profile name");inp.maxLength=18;add.appendChild(inp);
    sbtn(add,I18N.t("Add"),function(){
      var nm=String(inp.value||"").replace(/^\s+|\s+$/g,"").slice(0,18);
      if(!nm){setStatus(I18N.t("Type a name first."));return;}
      var l=profiles();
      l.push({id:"p"+Date.now(),name:nm,kids:false,pin:""});
      saveProfiles(l);settingsPane("profiles",pane);setStatus(I18N.t("Profile added: ")+nm+".");
    },"primary");
    var rn=setCard(pane,I18N.t("This profile"),"");
    var rin=document.createElement("input");rin.className="f sinput";rin.type="text";rin.value=profileName();rin.maxLength=18;rn.appendChild(rin);
    sbtn(rn,I18N.t("Rename"),function(){
      var nm=String(rin.value||"").replace(/^\s+|\s+$/g,"").slice(0,18);
      if(!nm){setStatus(I18N.t("Type a name first."));return;}
      var l=profiles(),i;
      for(i=0;i<l.length;i++)if(l[i].id===cur)l[i].name=nm;
      saveProfiles(l);render();setStatus(I18N.t("Profile renamed."));
    });
  }
}
/* ---------- backup: accounts, playlists and settings in one file ----------
   Everything the app remembers lives in a handful of localStorage keys, except the
   playlist files it was handed, which live in IndexedDB because they are large. A
   backup copies those keys as they are, plus the text of every imported file, so a
   restore puts the device back exactly as it was. Values are copied raw, not through
   Store, so nothing is re-encoded or lost on the way. */
var BK_KEYS=["sources","active","prefs","favs","history","watched"];
function bkStamp(){var d=new Date(),p=function(n){return (n<10?"0":"")+n;};return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate());}
function backupCollect(withFiles,cb){
  var d={},i,k;
  for(i=0;i<BK_KEYS.length;i++){
    k=BK_KEYS[i];
    try{var v=localStorage.getItem(k);if(v!=null)d[k]=v;}catch(e){}
  }
  var files={},ids=[];
  if(withFiles){
    try{(Store.sources()||[]).forEach(function(s){if(s&&s.kind==="file"&&s.id)ids.push(s.id);});}catch(e){}
  }
  var done=function(){
    cb({app:"Mimo IPTV",kind:"mimo-backup",version:(window.APP_CONFIG&&APP_CONFIG.version)||"",exportedAt:new Date().toISOString(),files:files,data:d});
  };
  if(!ids.length)return done();
  var left=ids.length;
  ids.forEach(function(id){
    FileStore.get(id,function(text){
      if(text!=null)files[id]=text;
      if(--left===0)done();
    });
  });
}
function backupValid(d){
  var i,k,v;
  for(i=0;i<BK_KEYS.length;i++){
    k=BK_KEYS[i];v=d[k];
    if(v==null)continue;
    if(typeof v!=="string")return false;
    if(v.indexOf("e1:")===0)continue;         /* an encrypted value from a store build */
    try{JSON.parse(v);}catch(e){return false;}
  }
  return true;
}
function backupCheck(obj){
  if(!obj||typeof obj!=="object"||obj.kind!=="mimo-backup"||!obj.data||typeof obj.data!=="object")return "That is not a Mimo backup.";
  if(!backupValid(obj.data))return "The backup is damaged. Its settings could not be read.";
  return null;
}
function backupApply(obj,cb){
  if(!obj||typeof obj!=="object"||obj.kind!=="mimo-backup"||!obj.data||typeof obj.data!=="object")return cb("That is not a Mimo backup file.");
  if(!backupValid(obj.data))return cb("The backup is damaged. Its settings could not be read.");
  var i,k;
  for(i=0;i<BK_KEYS.length;i++){
    k=BK_KEYS[i];
    if(typeof obj.data[k]!=="string")continue;
    try{localStorage.setItem(k,obj.data[k]);}catch(e){return cb("This device has no room to keep the backup.");}
  }
  var files=obj.files||{},ids=[];
  try{ids=Object.keys(files);}catch(e){ids=[];}
  if(!ids.length)return cb(null);
  var left=ids.length;
  ids.forEach(function(id){
    FileStore.put(id,String(files[id]),function(){if(--left===0)cb(null);});
  });
}
function backupSave(obj){
  try{
    var blob=new Blob([JSON.stringify(obj)],{type:"application/json"});
    var url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="mimo-backup-"+bkStamp()+".json";
    a.style.display="none";document.body.appendChild(a);a.click();
    setTimeout(function(){try{URL.revokeObjectURL(url);}catch(e){}if(a.parentNode)a.parentNode.removeChild(a);},5000);
    return true;
  }catch(e){return false;}
}
function backupCopy(text,cb){
  try{
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(function(){cb(true);},function(){cb(bkCopyOld(text));});
      return;
    }
  }catch(e){}
  cb(bkCopyOld(text));
}
function bkCopyOld(text){
  try{
    var t=document.createElement("textarea");
    t.value=text;t.style.position="fixed";t.style.left="-9999px";
    document.body.appendChild(t);t.focus();t.select();
    var ok=false;try{ok=document.execCommand("copy");}catch(e){}
    if(t.parentNode)t.parentNode.removeChild(t);
    return ok;
  }catch(e){return false;}
}
function backupReadFile(f,cb){
  try{
    var fr=new FileReader();
    fr.onerror=function(){cb("That file could not be read.");};
    fr.onload=function(){backupParse(String(fr.result||""),cb);};
    fr.readAsText(f,"UTF-8");
  }catch(e){cb("That file could not be read.");}
}
function backupParse(text,cb){
  var o=null;
  try{o=JSON.parse(String(text||""));}catch(e){return cb("That is not a Mimo backup.");}
  cb(null,o);
}
function backupPane(pane){
  pane.appendChild(el("h2","","Backup"));
  var note=el("p","ssub","");
  var c=setCard(pane,"Save a copy","Your accounts, playlists, settings, favourites and what you have watched, in one file. The playlist files you imported are kept inside it too.");
  var b1=sbtn(c,"Save a backup file",function(){
    note.textContent=I18N.t("Preparing the backup...");
    backupCollect(true,function(obj){
      var ok=backupSave(obj);
      note.textContent=ok?I18N.t("Saved. If no file appeared, use the copy button below and paste it into a note or a message to yourself."):I18N.t("This device would not save a file. Use the copy button below.");
    });
  },"primary");
  var b2=sbtn(c,"Copy settings and links",function(){
    note.textContent=I18N.t("Preparing the backup...");
    backupCollect(false,function(obj){
      backupCopy(JSON.stringify(obj),function(ok){
        note.textContent=ok?I18N.t("Copied. Paste it somewhere safe. Imported playlist files are not in this copy, only the links."):I18N.t("This device would not copy. Use the save button above.");
      });
    });
  });
  c.appendChild(note);
  var r=setCard(pane,"Restore a copy","This replaces the accounts, playlists and settings on this device with the ones in the file.");
  var fin=document.createElement("input");fin.type="file";fin.accept=".json,application/json";fin.className="f sinput";
  r.appendChild(fin);
  var rn=el("p","ssub","");
  sbtn(r,"Restore from that file",function(){
    var f=fin.files&&fin.files[0];
    if(!f){rn.textContent=I18N.t("Choose a backup file first.");return;}
    backupReadFile(f,function(err,obj){
      if(err){rn.textContent=err;return;}
      var bad=backupCheck(obj);
      if(bad){rn.textContent=bad;return;}
      backupConfirm(obj,rn);
    });
  },"primary");
  var ta=document.createElement("textarea");ta.className="f sinput";ta.rows=3;ta.placeholder=I18N.t("Or paste the copied backup here");
  r.appendChild(ta);
  sbtn(r,"Restore from the pasted text",function(){
    if(!ta.value){rn.textContent=I18N.t("Paste a backup first.");return;}
    backupParse(ta.value,function(err,obj){
      if(err){rn.textContent=err;return;}
      var bad=backupCheck(obj);
      if(bad){rn.textContent=bad;return;}
      backupConfirm(obj,rn);
    });
  });
  r.appendChild(rn);
  r.appendChild(el("p","ssub","A backup made by a store build of the app only restores on the same device."));
}
function backupConfirm(obj,note){
  var n=0,files=0;
  try{var src=JSON.parse((obj.data||{}).sources||"[]");n=(src&&src.length)||0;}catch(e){n=0;}
  try{files=Object.keys(obj.files||{}).length;}catch(e){files=0;}
  var what=n?(n+(n===1?" account":" accounts")):I18N.t("no accounts");
  if(files)what+=", "+files+" imported playlist "+(files===1?"file":"files");
  showDialog(function(d){
    d.classList.add("confirm");
    var box=el("div","cbox");d.appendChild(box);
    box.appendChild(el("h2","","Restore this backup?"));
    box.appendChild(el("p","","It holds "+what+", and it replaces what is on this device now. The app restarts when it is done."));
    var row=el("div","crow");box.appendChild(row);
    var go=el("button","btn f danger","Restore");row.appendChild(go);
    var no=el("button","btn f","Cancel");no.onclick=closeDialog;row.appendChild(no);
    go.onclick=function(){
      go.disabled=true;
      backupApply(obj,function(err){
        if(err){closeDialog();if(note)note.textContent=err;return;}
        try{setStatus(I18N.t("Restored. Restarting..."));}catch(e){}
        setTimeout(function(){try{location.reload();}catch(e){}},400);
      });
    };
    setTimeout(function(){no.focus({preventScroll:true});},30);
  });
}
var KIDSLOCK=["accounts","add","parental","tmdb","phone","performance","library","free","speed","exit","backup"];
function settingsPane(sec,pane){
  settingsPane0(sec,pane);
  try{var h=pane.querySelector("h2");if(h&&window.Icons&&Icons.has(sec))Icons.prepend(h,sec);}catch(e){}
}
function settingsPane0(sec,pane){
  if(FREE_OFF&&sec==="free")sec="accounts";
  if(sec!=="tmdb")tmdbStopPhone();
  pane.textContent="";
  if(profileKids()&&KIDSLOCK.indexOf(sec)>=0){
    pane.appendChild(el("h2","",I18N.t("Locked")));
    var lk=setCard(pane,I18N.t("This profile cannot change this"),I18N.t("Switch to a grown-up profile to change accounts, filters or settings."));
    sbtn(lk,I18N.t("Profiles"),function(){st.secNow="profiles";settingsPane("profiles",pane);},"primary");
    return;
  }
  var pr=Store.prefs();
  if(sec==="accounts"){
    pane.appendChild(el("h2","","Accounts"));
    /* 0.9.204: on a phone this is the pane he lands on, and the add methods live in
       another section of the strip. One button here, at the top, so adding a
       provider is a tap away instead of a search. */
    if(document.documentElement.classList.contains("phone")){
      sbtn(pane,"Add account",function(){gotoSettings("add");},"primary");
    }
    var list=allSources(),act=Store.active();
    var wrap2=el("div","acwrap"),colA=el("div","accol"),colB=el("div","acside");wrap2.appendChild(colA);wrap2.appendChild(colB);pane.appendChild(wrap2);
    list.forEach(function(sr){
      var inf=acctInfo[sr.id]||{},ui=inf.ui,stt=acctState(ui);
      var c=el("div","acard"+(sr.id===act?" inuse":""));colA.appendChild(c);
      var hd=el("div","achead");c.appendChild(hd);
      hd.appendChild(el("div","acav",String(sr.name||"?").charAt(0).toUpperCase()));
      var ht=el("div","acht");hd.appendChild(ht);
      ht.appendChild(el("div","acname",sr.name||"Account"));
      ht.appendChild(el("div","acsub",t(sr.kind==="free"?"Built in, no login needed":sr.kind==="xtream"?"Xtream login":sr.kind==="file"?"Playlist file":sr.kind==="stalker"?"Stalker portal":"Playlist link")+(sr.kind==="xtream"?"  \u00B7  "+hostOf(sr.server):sr.kind==="file"&&sr.fileName?"  \u00B7  "+sr.fileName:sr.kind==="stalker"?"  \u00B7  "+hostOf(sr.portal)+"  \u00B7  "+String(sr.mac||"").replace(/^([0-9A-F]{2}:[0-9A-F]{2}):.*:([0-9A-F]{2})$/i,"$1:**:**:**:$2"):"")));
      if(sr.id===act)hd.appendChild(el("div","acbadge","IN USE"));
      var vr=el("div","acvalid");c.appendChild(vr);
      if(sr.kind==="xtream"){
        vr.appendChild(el("span","acpill "+stt.cls,(stt.cls==="ok"?"\u2713 ":stt.cls==="bad"?"\u2717 ":"? ")+stt.label.toUpperCase()));
        var exp=ui&&+ui.exp_date>0?+ui.exp_date:0;
        var exTxt=ui?(exp?t(stt.k==="expired"?"Expired on ":"Valid until ")+fmtDate(exp):(ui.exp_date!==undefined?I18N.t("No end date"):"")):hintText("Press Refresh to check");
        vr.appendChild(el("span","acexp",exTxt));
      } else if(sr.kind==="free")vr.appendChild(el("span","acdesc",I18N.t("{n} official free channels (news, sports, documentary, kids, culture, religion). Its own user: separate home, favourites and history. Streams can go offline.").replace("{n}",freeChans().length)));
      else if(sr.kind==="file")vr.appendChild(el("span","acexp","Imported from a file on this device. No account details."));
      else if(sr.kind==="stalker")vr.appendChild(el("span","acexp","Portal login. No channels are shipped; everything comes from your portal."));
      else vr.appendChild(el("span","acexp","Playlist links have no account details."));
      if(ui){
        var tiles=el("div","actiles");c.appendChild(tiles);
        var exp2=+ui.exp_date>0?+ui.exp_date:0,days=exp2?Math.floor((exp2*1000-Date.now())/86400000):null;
        var tl=[[I18N.t("Status"),t(String(ui.status||"Unknown"))],[I18N.t("Days left"),days===null?I18N.t("No end"):(days>=0?String(days):"0")],[I18N.t("Connections"),(ui.active_cons!=null?ui.active_cons:"?")+" / "+(ui.max_connections!=null?ui.max_connections:"?")],[I18N.t("Last checked"),inf.at?fmtAgo(inf.at):I18N.t("Not yet")]];
        tl.forEach(function(r,i){var t=el("div","actile");t.appendChild(el("div","tk",r[0]));t.appendChild(el("div","tv",r[1]));tiles.appendChild(t);});
      }
      if(inf.note)c.appendChild(el("div","acnote",inf.note));
      var br=el("div","sbr");c.appendChild(br);
      if(sr.id!==act)sbtn(br,"Use this",function(){Store.setActive(sr.id);loadSource(sr);st.tab="home";st.view="rows";render();},"primary");
      if(sr.kind==="free"){c.classList.add("fcard");
        var pls=freePlList(),curPl=Store.prefs().freePl||"all";
        if(!pls.some(function(p){return p[0]===curPl;}))curPl="all";
        c.insertBefore(el("div","acexp2","Choose a free playlist"),br);
        cycle(c,"Free playlist",pls.map(function(p){return [p[0],p[1]+"  ("+(window.FREE_CHANNELS||[]).filter(function(x){return inPl(x,p[0]);}).length+")"];}),curPl,function(v){Store.setPref("freePl",v);if(Store.active()==="free")loadSource(FREE_SRC);});
        c.appendChild(br);return;}
      sbtn(br,"Edit",function(){addDialog(sr.kind==="m3u"?"m3u":sr.kind==="file"?"file":sr.kind==="stalker"?"stalker":"xtream",sr);});
      if(sr.kind==="xtream")sbtn(br,"Refresh details",function(){refreshAccount(sr,function(){if(st.secNow==="accounts")rerender(pane,"accounts");});});
      var rm=sbtn(br,"Remove",function(){
        if(rm.dataset.sure!=="1"){rm.dataset.sure="1";rm.textContent=hintText("Press again to remove");return;}
        Store.removeSource(sr.id);fileMem[sr.id]=null;try{delete fileMem[sr.id];}catch(e){}FileStore.del(sr.id,function(){});var a=activeSource();if(a)loadSource(a);else{st.raw=null;st.data={live:[],movies:[],series:[]};st.loaded=false;}
        settingsPane("accounts",pane);
      });
    });
    var sc=setCard(pane,"Share my servers","Make a code with all your servers, to import on another TV or phone. It contains your logins.");
    sbtn(sc,"Show code",function(){shareDialog();});
    sbtn(sc,"Import code",function(){importDialog();});
  } else if(sec==="language"){
    pane.appendChild(el("h2","",I18N.t("Language")));
    var cl2=setCard(pane,I18N.t("Language"),I18N.t("Interface language. English stays the fallback for anything not yet translated."));
    cycle(cl2,I18N.t("Language"),[["en","English"],["ar","العربية"],["fr","Français"]],Store.prefs().lang||"en",function(v){Store.setPref("lang",v);I18N.apply();if(window.MimoClock)MimoClock.refresh();render();});
  } else if(sec==="add"){
    pane.appendChild(el("h2","","Add account"));
    var c=setCard(pane,"Xtream login","Server, port, username and password from your provider.");
    /* 0.9.204: "Type on the TV" is wrong wording in a browser or on a phone */
    sbtn(c,(document.documentElement.classList.contains("phone")||hasFilePicker())?"Enter details":"Type on the TV",function(){addDialog("xtream");},"primary");
    if(svcOK())sbtn(c,I18N.t("Sign in from your phone (QR)"),function(){phoneDialog("pair");},"primary");
    var c2=setCard(pane,"Playlist link","An M3U link from your provider.");
    sbtn(c2,"Add playlist link",function(){addDialog("m3u");});
    if(svcOK())sbtn(c2,"Fill from phone (QR)",function(){phoneDialog("key",function(u){st.pendingUrl=u.trim();addDialog("m3u");},"Playlist link");});
    if(window.Stalker&&Stalker.nativeOK()){
      var c3=setCard(pane,"Stalker portal","Portal address and the MAC address your provider registered.");
      sbtn(c3,"Add Stalker portal",function(){addDialog("stalker");});
    }
    var c4=setCard(pane,"Import servers from a code","Paste a code made by Share my servers on another device.");
    sbtn(c4,"Import code",function(){importDialog();});
    if(hasFilePicker()){
      var c3=setCard(pane,"Playlist file","An .m3u or .m3u8 file saved on this device. Pick it here instead of typing a link.");
      sbtn(c3,"Choose file",function(){importPlaylistFile();});
    }
  } else if(sec==="performance"){
    pane.appendChild(el("h2","","Performance"));
    var pc=setCard(pane,"Speed and looks","Changes save at once. Light turns off the glow, zoom and animations, which helps weaker TVs. Balanced uses the options below.");
    var onoff=[["on","On"],["off","Off"]];
    cycle(pc,"Mode",[["balanced","Balanced"],["light","Light (fastest)"]],pr.perfMode||"balanced",function(v){Store.setPref("perfMode",v);applyPerf();});
    cycle(pc,"Focused card glow",onoff,pr.perfGlow||"on",function(v){Store.setPref("perfGlow",v);applyPerf();});
    cycle(pc,"Focused card zoom",onoff,pr.perfZoom||"on",function(v){Store.setPref("perfZoom",v);applyPerf();});
    cycle(pc,"Smooth motion",onoff,pr.perfMotion||"on",function(v){Store.setPref("perfMotion",v);applyPerf();});
    cycle(pc,"Scrolling",[["slow","Slower"],["normal","Normal"]],pr.scrollSpeed||"slow",function(v){Store.setPref("scrollSpeed",v);});
    pc.appendChild(el("p","ssub","Cinematic backgrounds are not offered: your provider list does not include landscape artwork we can rely on."));
    if(window.MIMO_SHELL){
      var gc=setCard(pane,"Green bands or flicker (Windows)","Green strips at the top or bottom edge, flicker or black bars come from the graphics driver, not from the app. Turning hardware acceleration off fixes it on most machines and costs a little speed. The app restarts when you change this.");
      var off=window.MIMO_SHELL.gpu==="off";
      gc.appendChild(el("p","ssub","Hardware acceleration is "+(off?"off":"on")+" right now."));
      sbtn(gc,off?"Turn hardware acceleration back on (restarts)":"Turn hardware acceleration off (restarts)",function(){window.MIMO_SHELL.setGpu(off?"on":"off");},"primary");
      gc.appendChild(el("p","ssub","The same switch is in the window menu under View."));
    }
  } else if(sec==="playback"){
    pane.appendChild(el("h2","","Playback"));
    var ap=setCard(pane,"Autoplay next episode","When an episode ends, the next one starts after 5 seconds with a countdown you can cancel.");
    cycle(ap,"Autoplay next episode",[["on","On"],["off","Off"]],pr.autoplayNext==="off"?"off":"on",function(v){Store.setPref("autoplayNext",v);});
    var c=setCard(pane,"Default languages","Applied when a title has a matching track. You can still switch while playing.");
    cycle(c,"Audio language",LANGS,pr.audioLang||"",function(v){Store.setPref("audioLang",v);});
    cycle(c,"Subtitles",[["off","Off"],["","Automatic"]].concat(LANGS.slice(1)),(pr.subLang===undefined?"":pr.subLang),function(v){Store.setPref("subLang",v);});
    cycle(c,"Live TV style",[["list","Categories and list (default)"],["grid","Tile grid (old)"]],pr.liveStyle||"list",function(v){Store.setPref("liveStyle",v);});
    cycle(c,"Player for streams",[["hlsjs","Mimo player (recommended)"],["native","TV built-in player"]],pr.engine||"hlsjs",function(v){Store.setPref("engine",v);});
    c.appendChild(el("p","ssub","Subtitles on a title only show if the provider or playlist supplies them. In the player you can also search subtitles."));
    var ck=setCard(pane,"Subtitle search","MySubs works without a key. SubDL adds far more subtitles and needs your own free key from subdl.com (create it there yourself).");
    var hasKey=!!(Store.prefs().subdlKey||"").trim();
    ck.appendChild(el("p","ssub","SubDL key: "+(hasKey?"saved ("+mask(Store.prefs().subdlKey.trim())+")":"not set")));
    if(!hasKey&&String((window.APP_CONFIG&&APP_CONFIG.subdlDefaultKey)||"").trim())ck.appendChild(el("p","ssub","No key of your own saved: the built-in shared key is used. Add your own to keep subtitle search working if the shared one is limited."));
    var kin=document.createElement("input");kin.className="f sinput";kin.type="text";kin.placeholder=hasKey?"Saved. Tap Remove key to change it":"Paste or type the SubDL key";ck.appendChild(kin);
    sbtn(ck,"Save key",function(){var k=kin.value.trim();if(!k){setStatus("Type the key first.");return;}Store.setPref("subdlKey",k);settingsPane("playback",pane);savedDialog("Key saved","SubDL key saved on this TV ("+mask(k)+").",k);},"primary");
    if(hasKey){var tres=el("p","ssub","");sbtn(ck,"Test key",function(){tres.textContent=I18N.t("Testing...");testSubdl(Store.prefs().subdlKey.trim()).then(function(m){tres.textContent=m;});});ck.appendChild(tres);}
    sbtn(ck,"Send key from phone (QR)",function(){phoneDialog("key",function(k){k=String(k||"").trim();if(!k){savedDialog("Nothing received","The phone page sent an empty key. Please try again.");return;}Store.setPref("subdlKey",k);settingsPane("playback",pane);savedDialog("Key saved","SubDL key received from your phone and saved on this TV ("+mask(k)+"). It stays on the TV only.",k);},"SubDL key");});
    if(hasKey)sbtn(ck,"Remove key",function(){Store.setPref("subdlKey","");settingsPane("playback",pane);});
    var tc=setCard(pane,"Cast, ratings and trailers","A free TMDB key fills in cast photos, character names, ratings and trailers for the titles your provider leaves blank. It has its own page in this menu.");
    var tKey=(Store.prefs().tmdbKey||"").trim();
    tc.appendChild(el("p","ssub","TMDB key: "+(tKey?"saved ("+mask(tKey)+")":"not set")));
    sbtn(tc,tKey?"Open TMDB key settings":"Add a TMDB key",function(){gotoSettings("tmdb");},"primary");
  } else if(sec==="apifoot"){
    /* 0.9.113: a place for the free API-Football key, so the leagues ESPN and
       TheSportsDB do not cover can be added later without another build. The
       key stays on this device, like the TMDB one. */
    pane.appendChild(el("h2","","API-Football key"));
    pane.appendChild(el("p","ssub","Optional. A free API-Football key is kept on this TV and used only for leagues the free sources do not carry. Nothing is charged for it."));
    var afk=(Store.prefs().apiFootballKey||"").replace(/^\s+|\s+$/g,"");
    var afc=setCard(pane,"Your key");
    afc.appendChild(el("p","ssub",afk?(I18N.t("Key saved on this TV (")+mask(afk)+")"):"No key saved yet."));
    var afin=document.createElement("input");
    afin.className="f sinput";afin.id="f_apifoot";
    afin.type=afk?"password":"text";afin.value=afk;
    afin.placeholder="Paste or type the API-Football key";
    afin.autocapitalize="off";afin.autocomplete="off";
    afc.appendChild(afin);
    var afact=el("div","tmact");
    sbtn(afact,"Save key",function(){
      var k=afin.value.replace(/^\s+|\s+$/g,"");
      if(!k){setStatus("Type the key first.");return;}
      Store.setPref("apiFootballKey",k);
      settingsPane("apifoot",pane);
      setStatus("API-Football key saved on this TV ("+mask(k)+").");
    },"primary");
    if(afk)sbtn(afact,"Remove key",function(){
      Store.setPref("apiFootballKey","");
      settingsPane("apifoot",pane);
      setStatus("API-Football key removed from this TV.");
    });
    sbtn(afact,"Show / hide key",function(){afin.type=(afin.type==="password")?"text":"password";afin.focus({preventScroll:true});});
    afc.appendChild(afact);
  } else if(sec==="tmdb"){
    tmdbPane(pane);
    return;
  } else if(sec==="phone"){
    phonePane(pane);
  } else if(sec==="audit"){
    if(window.Audit)window.Audit.pane(pane);
    /* 0.9.102: what the episode metadata lookups have actually produced on this
       device, so the state of the descriptions is a number and not a guess */
    (function(){
      var seasons=0,eps=0,shows=0;
      try{
        var c=JSON.parse(localStorage.getItem("mimo.tmlang.v1")||"{}");
        Object.keys(c).forEach(function(k){
          var m=c[k]&&c[k].map;if(!m)return;seasons++;
          Object.keys(m).forEach(function(x){if(x==="__show"){if(m[x])shows++;return;}if(m[x]&&m[x].s)eps++;});
        });
      }catch(e){}
      pane.appendChild(el("p","ssub",I18N.t("Episode descriptions cached: ")+seasons+" "+I18N.t("seasons")+" / "+eps+" "+I18N.t("episodes")+" / "+shows+" "+I18N.t("show summaries")));
    })();
  } else if(sec==="clock"){
    pane.appendChild(el("h2","","Clock and weather"));
    var tf=setCard(pane,"Time format","Used for the clock, prayer times and match times.");
    cycle(tf,"Time",[["12","12-hour (AM/PM)"],["24","24-hour"]],Store.prefs().timeFmt||"12",function(v){Store.setPref("timeFmt",v);try{window.MimoClock&&window.MimoClock.refresh();}catch(e){}settingsPane("clock",pane);});
    var cc=setCard(pane,"City for the clock","The top-right clock, date and temperature follow the city you pick. Default is your device time with Cairo weather.");
    var curC=String(Store.prefs().clockCity||"");
    var pick=function(k){Store.setPref("clockCity",k);try{window.MimoClock&&window.MimoClock.refresh();}catch(e){}settingsPane("clock",pane);var fb=pane.querySelector(".ccard.on")||pane.querySelector(".ccard");if(fb)fb.focus({preventScroll:true});};
    var cg=el("div","citygrid");cc.appendChild(cg);
    var cl2=window.MimoClock?window.MimoClock.cities():[];
    var mkCard=function(key,name,sub,c){
      var b=el("button","ccard f"+(curC===key?" on":""));b.onclick=function(){pick(key);};
      if(c)b.setAttribute("data-city",c[0]);
      var art=el("div","cart");art.innerHTML=cityArt(name,c);b.appendChild(art);
      b.appendChild(el("div","cname",name));
      b.appendChild(el("div","csub",sub));
      return b;
    };
    cg.appendChild(mkCard("",I18N.t("Default"),I18N.t("Device time, Cairo weather"),null));
    cl2.forEach(function(c){
      var pt=window.MimoClock.parts(c);
      cg.appendChild(mkCard(c[0],I18N.lang()==="ar"?c[1]:c[0],I18N.fmtHM(pt.h,pt.m),c));
    });
    var crd=el("p","ssub",I18N.t("City photos: Wikipedia and Wikimedia Commons, by various photographers, under CC BY-SA or public domain licences. Credits are on each city's Wikipedia page."));crd.style.fontSize="16px";cc.appendChild(crd);
    cityPhotos(cg);
  } else if(sec==="prayer"){
    if(window.Prayer)window.Prayer.pane(pane);
    else if(window.ensureScript)window.ensureScript("js/prayer.js",function(ok){if(ok&&st.tab==="settings"){try{settingsPane("prayer",pane);}catch(e){}}});
    return;
  } else if(sec==="library"){
    pane.appendChild(el("h2","","Library and sorting"));
    var c=setCard(pane,"Sort titles","Applies to Home rows, categories and lists.");
    cycle(c,"Sort by",SORTS,pr.sortBy||"provider",function(v){Store.setPref("sortBy",v);applyPrefs();setStatus("Sorted: "+SORTS.filter(function(x){return x[0]===v;})[0][1]);});
    var d=st.data;c.appendChild(el("p","ssub",(st.loaded?d.live.length+" channels, "+d.movies.length+" movies, "+d.series.length+" series loaded.":"Nothing loaded yet.")));
    var c3=setCard(pane,"Reload","Fetch the library again from your provider.");
    sbtn(c3,"Reload now",function(){var a=activeSource();if(a){st.tab="home";st.view="rows";render();loadSource(a,true);}});
  } else if(sec==="profiles"){
    profilePane(pane);
    /* 0.9.54: the "Kids" button is an action, not a state. Put Set PIN first so focus never opens on it. */
    try{Array.prototype.forEach.call(pane.querySelectorAll(".pacts"),function(a){var bs=a.querySelectorAll("button"),kb=null,pb=null,i;for(i=0;i<bs.length;i++){var t=bs[i].textContent;if(t===I18N.t("Kids")||t===I18N.t("Grown-up"))kb=bs[i];else if(/PIN/.test(t)||t===I18N.t("Set PIN")||t===I18N.t("Change PIN"))pb=bs[i];}if(kb&&pb&&pb!==kb)a.insertBefore(pb,kb);if(kb){kb.textContent=kb.textContent===I18N.t("Kids")?I18N.t("Make kids profile"):I18N.t("Make grown-up");}});}catch(e){}
  } else if(sec==="parental"){
    pane.appendChild(el("h2","","Parental control"));
    var on=pr.parental&&pr.parental.on,c=setCard(pane,"Hide adult content",on?"On. Adult categories and titles are hidden everywhere, including search.":"Off. Hides categories and titles with adult words in the name.");
    var msg=el("p","ssub","");
    if(on){
      var pin=document.createElement("input");pin.className="f sinput";pin.type="password";pin.placeholder=I18N.t("PIN to turn off");pin.maxLength=8;c.appendChild(pin);
      sbtn(c,"Turn off",function(){if(pin.value===pr.parental.pin){Store.setPref("parental",{on:false,pin:""});applyPrefs();settingsPane("parental",pane);setStatus("Parental control is off.");}else msg.textContent=I18N.t("Wrong PIN.");},"primary");
    } else {
      var pin=document.createElement("input");pin.className="f sinput";pin.type="password";pin.placeholder=I18N.t("Choose a 4 digit PIN");pin.maxLength=8;c.appendChild(pin);
      sbtn(c,"Turn on",function(){if(!/^\d{4,8}$/.test(pin.value)){msg.textContent=I18N.t("Use 4 to 8 digits.");return;}Store.setPref("parental",{on:true,pin:pin.value});applyPrefs();settingsPane("parental",pane);setStatus("Parental control is on.");},"primary");
    }
    c.appendChild(msg);
    c.appendChild(el("p","ssub","It works by words in names, so it cannot catch everything. The PIN is stored on this TV only."));
  } else if(sec==="free"){
    pane.appendChild(el("h2","","Free channels"));
    var fc=setCard(pane,"Free channels is its own account","Official channels that broadcast free online on their own websites. Free channels works like a separate user: its own home, live list, favourites and history, nothing mixed with your provider account. Choose it in Accounts (or here) to switch. Streams can go offline; they are not satellite channels.");
    sbtn(fc,Store.active()==="free"?"In use now":"Open Free channels",function(){Store.setActive("free");loadSource(FREE_SRC);st.tab="home";st.view="rows";render();},"primary");
    (window.FREE_CHANNELS||[]).forEach(function(c){fc.appendChild(el("p","ssub",c.name+"  ("+c.src+")"));});
  } else if(sec==="exit"){
    pane.appendChild(el("h2","","Exit"));
    var ec=setCard(pane,"Close Mimo IPTV","Return to the TV home screen.");
    sbtn(ec,"Exit app",exitApp,"primary");
  } else if(sec==="speed"){
    pane.appendChild(el("h2","","Speed test"));
    var c=setCard(pane,"Internet speed on this TV","Downloads a 10 MB test file from Cloudflare (free, no account).");
    var out=el("div","speedout","Not run yet.");
    var b=sbtn(c,"Run test",function(){
      out.textContent=I18N.t("Testing...");b.disabled=true;
      var t0=Date.now(),ctl=window.AbortController?new AbortController():null,to=setTimeout(function(){if(ctl)ctl.abort();},30000);
      fetch("https://speed.cloudflare.com/__down?bytes=10000000&r="+t0,ctl?{signal:ctl.signal,cache:"no-store"}:{cache:"no-store"}).then(function(r){return r.arrayBuffer();}).then(function(buf){
        clearTimeout(to);var sec=Math.max(0.05,(Date.now()-t0)/1000),mbps=buf.byteLength*8/sec/1e6;
        var v=mbps>=25?"Fine for 4K.":mbps>=12?"Fine for Full HD.":mbps>=5?"Fine for HD, Full HD may stutter.":"Too slow for HD. Try cable or move closer to the router.";
        out.textContent=mbps.toFixed(1)+" Mbps.  "+v;b.disabled=false;
      }).catch(function(){clearTimeout(to);out.textContent=I18N.t("Test failed. The TV may be offline or the test site is blocked.");b.disabled=false;});
    },"primary");
    c.appendChild(out);
    c.appendChild(el("p","ssub","This measures your internet, not your provider. Provider servers can be slower or faster."));
  } else if(sec==="backup"){
    backupPane(pane);
  } else {
    pane.appendChild(el("h2","","About"));
    var c=setCard(pane,APP_CONFIG.name,"Bring your own playlist. This app includes no channels.");
    /* 0.9.205: the phone layout hides .ssub to save room, and every line of this
       pane is a .ssub, so the pane showed the card title and nothing else. The
       card carries a class now and the phone stylesheet shows its lines again. */
    c.classList.add("aboutcard");
    var q=(function(){try{return String(location.search||"");}catch(e){return "";}})();
    var shellNote="";
    if(/shell=windows/.test(q))shellNote=", Windows desktop build, hardware acceleration "+(/gpu=off/.test(q)?"off":"on");
    else if(/Electron/i.test(navigator.userAgent))shellNote=", desktop build";
    /* 0.9.198: the About line carries the version only. The build tag is support
     information, not something to put in front of him: it stays in the code and
     on the body element, and only a deliberate ?diag=1 in the address adds it. */
    var diag=false;try{diag=/[?&]diag=1/.test(String(location.search||""));}catch(e){}
    try{document.body.setAttribute("data-build",String(APP_CONFIG.build||""));}catch(e){}
    var buildTag=function(){return diag&&APP_CONFIG.build?"  \u00B7  "+APP_CONFIG.build:"";};
    var vl=el("p","ssub","Version "+(APP_CONFIG.version||"")+buildTag()+shellNote);
    vl.style.fontWeight="700";c.appendChild(vl);
    /* the version this package actually is, read from its own appinfo.json, so
       About can never show a stale string baked into the source */
    try{fetch("appinfo.json").then(function(r){return r.json();}).then(function(j){
      if(j&&j.version)vl.textContent="Version "+j.version+buildTag()+shellNote;
    });}catch(e){}
    c.appendChild(el("p","ssub","Developed by Mohamed A. Hassan"));
    /* 0.9.264: only iOS has anything to say here. The line told Windows users
       to open Safari, which is not a thing on Windows. */
    if(PLATFORM()==="ios"){
      var pipn=el("p","ssub","Picture in picture is not available when Mimo is opened from the home screen; open it in Safari for that.");
      pipn.style.fontSize="16px";c.appendChild(pipn);
    }
    var tv=el("p","ssub",I18N.t("Episode titles, plots and stills come from TVmaze (tvmaze.com) when your provider does not send them. TVmaze data is used under CC BY-SA and credited here."));
    tv.style.fontSize="16px";c.appendChild(tv);
    var pc=el("p","ssub",I18N.t("City photos: Wikipedia and Wikimedia Commons, by various photographers, under CC BY-SA or public domain licences. Credits are on each city's Wikipedia page."));pc.style.fontSize="18px";c.appendChild(pc);
    var ac=el("p","ssub",I18N.t("Adhan audio: \"Beautiful adhan\" by Adam-synagda, CC0, from Wikimedia Commons. \"Azan\" by Andrewler, CC BY-SA 4.0, from Wikimedia Commons, shipped unmodified. Neither recording is modified except for mono conversion and bitrate."));ac.style.fontSize="16px";c.appendChild(ac);
    /* 0.9.264: the helper is packaged in the LG build only. On every other
       platform say that plainly instead of reporting it as missing. */
    if(svcOK())c.appendChild(el("p","ssub","Helper service: "+I18N.t("available (fetches with other User-Agents, phone entry)")));
    else c.appendChild(el("p","ssub",I18N.t("The phone remote and phone pairing are part of the LG TV build only. This build does not have them.")));
  }
}
function gotoSettings(sec){
  histPush();
  try{closeTracks();}catch(e){}
  try{if($("player")&&!$("player").classList.contains("hidden"))closePlayer();}catch(e){}
  st.secNow=sec||"playback";st.tab="settings";st.view="rows";st.fromRows=false;render();
}
function settingsPage(){
  var c=$("content"),w=el("div","settings"),rail=el("div","srail"),pane=el("div","spane");
  rail.appendChild(el("h2","","Settings"));
  var cur=st.secNow||"accounts";
  SEC.forEach(function(x){
    var b=el("button","ritem f"+(x[0]===cur?" on":""),x[1]);
    if(window.Icons){var tx=b.textContent;b.textContent="";Icons.prepend(b,x[0]);b.appendChild(el("span","rlab",tx));}
    var show=function(){st.secNow=x[0];Array.prototype.forEach.call(rail.querySelectorAll(".ritem"),function(r){r.classList.toggle("on",r===b);});settingsPane(x[0],pane);setTimeout(function(){if(window.__vmore)window.__vmore();},60);setTimeout(function(){if(window.__vmore)window.__vmore();},400);};
    b.onclick=function(){show();var f=pane.querySelector(".f");if(f)f.focus({preventScroll:true});};
    rail.appendChild(b);
  });
  w.appendChild(rail);w.appendChild(pane);c.appendChild(w);
  settingsPane(cur,pane);
  /* 0.9.100: the cue is recomputed after the pane has laid out, so a short
     settings page never shows a promise of content that is not there. */
  setTimeout(function(){if(window.__vmore)window.__vmore();},60);
  setTimeout(function(){if(window.__vmore)window.__vmore();},400);
  var on=rail.querySelector(".ritem.on");if(on)on.focus({preventScroll:true});
}
function updBack(){
  var n=document.getElementById("navback");if(!n)return;
  /* 0.9.101: the same Back in the same place on every page that was drilled into,
     including the Movies and Series sections themselves. Hidden only on Home. */
  var show=(st.view==="grid")||(st.tab&&st.tab!=="home");
  /* 0.9.196: on the Quran tab the only screen with a back is the reading page,
     and it is this control, in the top bar. The cover and the surah list are
     left through the tab bar, so nothing sits over the logo there. */
  /* 0.9.196: on the Quran tab Back exists exactly while the chain has a step to
     go back to: the surah list or the page. The cover is left through the tabs. */
  if(st.tab==="quran"){try{show=!!(window.Quran&&window.Quran.canBack&&window.Quran.canBack());}catch(e){show=false;}}
  n.classList.toggle("hidden",!show);
  try{document.body.classList.toggle("qnav",st.tab==="quran"&&!!show);}catch(e){}
}
/* 0.9.120: Matches, Quran and Prayer are no longer parsed at launch. A tab
   loads its own script the first time it is opened and draws itself when the
   script arrives. Leaving the tab before then draws nothing, so the screen
   never changes under the user. */
function lazyPage(c,src,tab,then){
  var ph=el("div","empty",I18N.t("Loading..."));c.appendChild(ph);
  if(!window.ensureScript){ph.textContent=I18N.t("This page could not load.");return;}
  var fail=function(){ph.textContent=I18N.t("This page could not load.");};
  window.ensureScript(src,function(ok){
    if(!ok){fail();return;}
    if(then){window.ensureScript(then,function(ok2){if(!ok2){fail();return;}if(st.tab===tab)render();});return;}
    if(st.tab===tab)render();
  });
}
function render(){return render0();}
function render0(){
  window.__navTok=(window.__navTok||0)+1;
  I18N.apply();
  try{document.body.classList.toggle("prayerpage",st.tab==="prayer");}catch(e){}
  if(st.tab!=="settings"){try{if(window.Audit)window.Audit.stop();}catch(e){}}
  if(window.__prayTick&&st.tab!=="prayer"){clearInterval(window.__prayTick);window.__prayTick=0;}
  if(st.tab!=="settings"){try{tmdbStopPhone();}catch(e){}}
  if(window.__pvStop)window.__pvStop();
  $("brand").textContent=APP_CONFIG.name;
  var TABL={home:"Home",live:"Live TV",movies:"Movies",series:"Series",my:"My Mimo",matches:"Matches",quran:"Quran",multi:"Multi Screen",search:"Search",sources:"Settings"};
  Array.prototype.forEach.call(document.querySelectorAll(".tab"),function(b){if(!TABL[b.dataset.tab])return;var lb=I18N.t(TABL[b.dataset.tab]);if(b.dataset.ic){b.setAttribute("aria-label",lb);b.title=lb;}else{var ic=window.Icons&&Icons.svg(b.dataset.tab);b.textContent="";if(ic)b.appendChild(ic);b.appendChild(document.createTextNode(lb));}});
  var as0=activeSource(),who=$("who");who.textContent="";if(as0){who.appendChild(el("span","wn",as0.name));var pn=profileName(),np=1;try{np=profiles().length;}catch(e){}if(np>1||pn!=="Everyone"){var chip=el("span","wp",String(pn).charAt(0).toUpperCase());chip.title=pn;who.appendChild(chip);}}else who.textContent=I18N.t("No user yet");
  var fr=!!(as0&&as0.kind==="free");
  Array.prototype.forEach.call(document.querySelectorAll(".tab"),function(b){if(b.dataset.tab==="movies"||b.dataset.tab==="series"||b.dataset.tab==="my")b.style.display=fr?"none":"";});
  if(fr&&(st.tab==="movies"||st.tab==="series"||st.tab==="my"))st.tab="home";
  Array.prototype.forEach.call(document.querySelectorAll(".tab"),function(b){b.classList.toggle("on",b.dataset.tab===st.tab||(b.dataset.tab==="sources"&&st.tab==="settings"));});
  try{updBack();var nbk=document.getElementById("navback");if(nbk){var bl=document.getElementById("navbacklab");if(bl)bl.textContent=I18N.t("Back");if(!nbk._wired){nbk._wired=1;nbk.onclick=function(){backNav();};}}}catch(e){}
  var nfb=document.getElementById("navfs");if(nfb){var onfs=!!(document.fullscreenElement||document.webkitFullscreenElement);var fl=onfs?I18N.t("Exit fullscreen"):I18N.t("Fullscreen");nfb.setAttribute("aria-label",fl);nfb.title=fl;}
  var c=$("content");c.textContent="";c.scrollTop=0;c.classList.remove("nofx");
  var t=st.tab;
  if(t==="matches"){if(window.Matches)window.Matches.page(c);else lazyPage(c,"js/matches.js","matches");return;}
  if(t==="quran"){if(window.Quran)window.Quran.page(c);else lazyPage(c,"js/quran-data.js","quran","js/quran.js");return;}
  if(t==="prayer"){if(window.Prayer)window.Prayer.page(c);else lazyPage(c,"js/prayer.js","prayer");return;}
  if(t==="settings"){settingsPage();return;}
  if(t==="search"&&st.view!=="grid"){var si=searchPage();if(!st.noFocus)si.focus({preventScroll:true});return;}
  if(t==="favs"){st.tab="home";t="home";}
  if(false){return openGrid("Favourites",Store.favItems(),false,false);}
  if(st.view==="grid") return drawGrid();
  var any=st.data.live.length+st.data.movies.length+st.data.series.length;
  if(!any){
    if(!activeSource()||(!st.loaded&&!st.lastError)){welcomeHome(c,!activeSource());return;}
    /* 0.9.130: these diagnostics are English, so they are laid out left to
       right even in the Arabic interface, where the RTL paragraph direction
       put the full stops at the front of every line. */
    var em=el("div","empty",st.lastError?"Could not load: "+st.lastError:"Nothing here.");
    if(st.lastError){em.setAttribute("dir","ltr");em.style.textAlign="left";}
    c.appendChild(em);
    if(st.lastError&&st.retryNote){var rn=el("p","ssub",st.retryNote);rn.style.marginTop="10px";rn.setAttribute("dir","ltr");rn.style.textAlign="left";c.appendChild(rn);}
    if(st.lastError){var rb=el("button","btn f primary","Retry now");rb.id="retrybtn";rb.onclick=function(){var a=activeSource();if(!a)return;G.last=0;st.autoTry=0;clearTimeout(st.retryT);st.retryNote="";loadSource(a,true);};c.appendChild(rb);if(!st.noFocus)rb.focus({preventScroll:true});}
    return;
  }
  if(t==="live"){if((Store.prefs().liveStyle||"list")==="grid"){livePage(c);var lf=$("live_cat");if(lf&&!st.noFocus)lf.focus({preventScroll:true});}else{livePageC(c);var lf2=c.querySelector(".lrow2")||c.querySelector(".lcat");if(lf2&&!st.noFocus)lf2.focus({preventScroll:true});}return;}
  var defs=dedupeRows(rowDefs(t));
  if(!defs.length){c.appendChild(el("div","empty","Nothing in this section."));return;}
  /* 0.9.99: a hero is never drawn empty. If nothing was picked for it, the first
     item of the first row stands in; if there is nothing at all, no hero area is
     drawn and the rows start at the top. */
  var hi=pickHero(t);
  if(!hi){for(var hd=0;hd<defs.length&&!hi;hd++){var d0=defs[hd];if(d0&&d0.items&&d0.items.length)hi=d0.items[0];}}
  if(hi&&hi.name){st.hero=hi;c.appendChild(heroEl(hi));}
  else if(t==="my"){var mh=el("div","myhead");mh.appendChild(el("h1","",I18N.t("My Mimo")));c.appendChild(mh);}
  var rows=el("div","rows");c.appendChild(rows);
  if(t==="movies"||t==="series"){var cr0=catRow(t);if(cr0)rows.appendChild(cr0);}
  /* 0.9.36: the Tonight row answers "what now" before anything else on Home. */
  /* 0.9.94: the Tonight row is off Home. Matches keeps its data and its page;
     Home now opens with Continue Watching as the main row under the hero. */
  rowState={defs:defs,n:0};appendRows();
}
function norm(x){
  x=String(x||"").toLowerCase();
  try{x=x.normalize("NFD").replace(/[\u0300-\u036f]/g,"");}catch(e){}
  x=x.replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/[\u0623\u0625\u0622\u0671]/g,"\u0627").replace(/\u0649/g,"\u064A").replace(/\u0629/g,"\u0647");
  return x.replace(/[^a-z0-9\u0600-\u06FF\u0400-\u04FF\u00C0-\uFFFF]+/g," ").replace(/\s+/g," ").trim();
}
var normCache=null,normFor=null;
/* 0.9.30: alphabetical order for lists and search results. Arabic letters are
   ranked in their own alphabet, hamza/alef variants are folded, and the leading
   article or title word is ignored, so "القارئ عبد الباسط" files under "ع". */
var AR_SEQ="\u0627\u0628\u062A\u062B\u062C\u062D\u062E\u062F\u0630\u0631\u0632\u0633\u0634\u0635\u0636\u0637\u0638\u0639\u063A\u0641\u0642\u0643\u0644\u0645\u0646\u0647\u0648\u064A";
var TITLE_WORDS=["\u0627\u0644\u0642\u0627\u0631\u0626","\u0627\u0644\u0634\u064A\u062E","\u0627\u0644\u062F\u0643\u062A\u0648\u0631"];
function nameKey(x){
  var s=String(x||"").toLowerCase();
  try{s=s.normalize("NFD").replace(/[\u0300-\u036f]/g,"");}catch(e){}
  s=s.replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/[\u0623\u0625\u0622\u0671]/g,"\u0627")
     .replace(/\u0649/g,"\u064A").replace(/\u0629/g,"\u0647").replace(/\u0624/g,"\u0648").replace(/\u0626/g,"\u064A");
  s=s.replace(/^\s+|\s+$/g,"");
  for(var t=0;t<2;t++){
    var hit=false;
    for(var w=0;w<TITLE_WORDS.length;w++){
      var tw=TITLE_WORDS[w];
      if(s.length>tw.length&&s.indexOf(tw)===0&&/^\s/.test(s.charAt(tw.length))){s=s.slice(tw.length).replace(/^\s+/,"");hit=true;break;}
    }
    if(!hit&&s.length>3&&s.indexOf("\u0627\u0644")===0)s=s.slice(2),hit=true;
    if(!hit)break;
  }
  var out="";
  for(var i=0;i<s.length;i++){
    var ch=s.charAt(i),k=AR_SEQ.indexOf(ch);
    out+=(k>=0?String.fromCharCode(1+k):ch);
  }
  return out;
}
function byName(a,b){var x=nameKey(a&&a.name),y=nameKey(b&&b.name);return x<y?-1:x>y?1:0;}

function normIndex(){
  var key=st.data.live.length+"|"+st.data.movies.length+"|"+st.data.series.length+"|"+(st.data.live[0]&&st.data.live[0].id);if(normFor===key&&normCache)return normCache;
  normCache={};["movies","series","live"].forEach(function(t){normCache[t]=st.data[t].map(function(i){return norm(i.name);});});
  normFor=key;return normCache;
}
function searchGroups(q){
  var nq=norm(q),toks=nq.split(" ").filter(Boolean),idx=normIndex(),out=[];
  if(nq.replace(/ /g,"").length<2)return out;
  [["movies","Movies"],["series","Series"],["live","Live TV"]].forEach(function(g){
    var list=st.data[g[0]],ni=idx[g[0]],hits=[];
    for(var i=0;i<list.length;i++){
      var n=ni[i],ok=true;
      for(var k=0;k<toks.length;k++){if(n.indexOf(toks[k])<0){ok=false;break;}}
      if(ok){var sc=n.indexOf(nq)===0?0:(n.indexOf(" "+nq)>=0?1:2);hits.push({it:list[i],sc:sc,i:i});}
    }
    /* 0.9.30: each result group is listed alphabetically, not by match score. */
    hits.sort(function(a,b){return byName(a.it,b.it)||a.sc-b.sc||a.i-b.i;});
    if(hits.length)out.push({title:g[1],items:hits.map(function(h){return h.it;})});
  });
  return out;
}
function searchResults(){var g=searchGroups(st.query),a=[];g.forEach(function(x){a=a.concat(x.items);});return a.slice(0,400);}
function searchPage(){
  var c=$("content"),w=el("div","searchpage");
  var sbar=el("div","sbar");w.appendChild(sbar);
  sbar.appendChild(el("h2","","Search"));
  var i=document.createElement("input");i.className="f searchbox";i.id="f_q";i.type="text";i.autocomplete="off";i.autocapitalize="off";
  i.placeholder=I18N.t("Search channels, movies and series");i.value=st.query||"";sbar.appendChild(i);
  var nb=el("button","btn f sm snew","New search");nb.onclick=function(){i.value="";st.query="";sf.cat="";run();i.focus();};sbar.appendChild(nb);
  var hint=el("div","shint",hintText("Type at least 2 letters. Press OK on the box to open the keyboard."));sbar.appendChild(hint);
  var fbar=el("div","sfbar");sbar.appendChild(fbar);
  w.appendChild(el("div","sgap",""));
  var res=el("div","sres");w.appendChild(res);c.appendChild(w);
  var sf=st.sflt||(st.sflt={type:"all",rate:0,cat:""});
  var tm=0;
  var chip=function(label,on,key,fn){
    var b=el("button","btn f sm schip"+(on?" primary":""),label);
    b._chipKey=key;b.onclick=fn;return b;
  };
  var chipKey=function(){
    var cur=document.activeElement;
    return (cur&&cur._chipKey)||"";
  };
  var keepFocus=function(key){
    if(!key)return;
    var all=fbar.querySelectorAll(".schip");
    for(var n=0;n<all.length;n++){if(all[n]._chipKey===key){try{all[n].focus({preventScroll:true});}catch(e){}return;}}
  };
  var paintChips=function(cats){
    var key=chipKey();
    fbar.textContent="";
    var g1=el("div","sfgroup");
    [["all","All"],["movies","Movies"],["series","Series"],["live","Live TV"]].forEach(function(t){
      g1.appendChild(chip(I18N.t(t[1]),sf.type===t[0],"t:"+t[0],function(){sf.type=t[0];sf.cat="";run();}));
    });
    fbar.appendChild(g1);
    if(sf.type!=="live"){
      var g2=el("div","sfgroup");
      [[0,"Any rating"],[6,"6+"],[7,"7+"],[8,"8+"]].forEach(function(r){
        g2.appendChild(chip(I18N.t(r[1]),sf.rate===r[0],"r:"+r[0],function(){sf.rate=r[0];run();}));
      });
      fbar.appendChild(g2);
    }
    if(cats&&cats.length>1){
      var g3=el("div","sfgroup");
      g3.appendChild(chip(I18N.t("All categories"),!sf.cat,"c:",function(){sf.cat="";run();}));
      cats.forEach(function(cn){g3.appendChild(chip(cn,sf.cat===cn,"c:"+cn,function(){sf.cat=cn;run();}));});
      fbar.appendChild(g3);
    }
    if(sf.type!=="all"||sf.rate||sf.cat){
      var g4=el("div","sfgroup");
      g4.appendChild(chip(I18N.t("Clear filters"),false,"x:",function(){sf.type="all";sf.rate=0;sf.cat="";run();}));
      fbar.appendChild(g4);
    }
    keepFocus(key);
  };
  var typeOk=function(it){return sf.type==="all"||it.type===sf.type;};
  var rateOk=function(it){return !sf.rate||(it.rating>=sf.rate);};
  var run=function(){
    st.query=i.value.trim();res.textContent="";
    var n=norm(st.query).replace(/ /g,"").length;
    if(n<2){hint.textContent=hintText("Type at least 2 letters. Press OK on the box to open the keyboard.");fbar.textContent="";return;}
    var g=searchGroups(st.query),gg=[],tot=0;
    g.forEach(function(x){
      var items=x.items.filter(function(it){return typeOk(it)&&rateOk(it)&&(!sf.cat||it.cat===sf.cat);});
      tot+=items.length;
      if(items.length)gg.push({title:x.title,items:items});
    });
    var cats=[],cm={};
    if(sf.type!=="live"){
      g.forEach(function(x){x.items.forEach(function(it){
        if(!typeOk(it)||!rateOk(it))return;
        var cn=it.cat||"";if(!cn)return;
        if(!(cn in cm))cm[cn]=0;cm[cn]++;
      });});
      cats=Object.keys(cm).filter(function(k){return cm[k]>=2;}).sort(function(a,b){return cm[b]-cm[a];}).slice(0,6);
      if(sf.cat&&cats.indexOf(sf.cat)<0)cats.unshift(sf.cat);
    }
    paintChips(cats);
    gg.forEach(function(x){res.appendChild(rowEl(x));});
    hint.textContent=tot?tot+hintText(" results. Press Down to browse."):I18N.t("Nothing matches these filters.");
  };
  i.oninput=function(){clearTimeout(tm);tm=setTimeout(run,250);};
  i.onkeydown=function(e){if(e.keyCode===K.ENTER){clearTimeout(tm);setTimeout(run,30);}};
  run();
  return i;
}
/* ---------- Live TV page: category drop-down, favourites, recently watched, logo grid, info card ---------- */
function normTxt(s){
  s=String(s||"").toLowerCase();
  s=s.replace(/[\u064B-\u0652\u0670\u0653-\u0655\u0640]/g,"");
  s=s.replace(/[\u0623\u0625\u0622\u0671]/g,"\u0627");
  s=s.replace(/\u0649/g,"\u064A");
  s=s.replace(/\u0629/g,"\u0647");
  return s;
}
var live={cat:"all",q:"",shown:60,mode:"ch"};
var epgC={},epgT=0,epgLast=0,epgBusy=false;
function b64txt(s){try{return decodeURIComponent(escape(atob(s)));}catch(e){try{return atob(s);}catch(x){return String(s||"");}}}
function hhmm(ts){var d=new Date(ts*1000);return I18N.fmtHM(d.getHours(),d.getMinutes());}
function tileColor(name){var h=0,n=String(name||"?");for(var i=0;i<n.length;i++)h=(h*31+n.charCodeAt(i))%360;return "hsl("+h+",42%,30%)";}
function initials(name){var w=String(name||"?").replace(/[^A-Za-z0-9\u0600-\u06FF ]/g," ").trim().split(/\s+/);var a=(w[0]||"?").charAt(0),b=w.length>1?w[1].charAt(0):"";return (a+b).toUpperCase();}
function liveCats(){var m={},o=[];(st.data.live||[]).forEach(function(i){var c=i.cat||"Other";if(!(c in m)){m[c]=0;o.push(c);}m[c]++;});return o.map(function(c){return {k:"c:"+c,name:c,n:m[c]};});}
function liveHist(){return Store.history().filter(function(h){return h.type==="live";});}
function liveFavs(){return Store.favItems().filter(function(h){return h.type==="live";});}
function liveItems(){
  var all=st.data.live||[],k=live.cat,l;
  if(k==="fav")l=liveFavs();else if(k==="hist")l=liveHist();else if(k.indexOf("c:")===0){var cn=k.slice(2);l=all.filter(function(i){return (i.cat||"Other")===cn;});}else l=all;
  if(live.q){var q=normTxt(live.q);l=l.filter(function(i){return normTxt(i.name).indexOf(q)>=0;}).sort(byName);}
  return l;
}
function catLabel(){var k=live.cat;if(k==="all")return "All channels";if(k==="fav")return "Favourites";if(k==="hist")return "Recently watched";return k.slice(2);}
function liveTile(it,list){
  var b=el("button","card ltile f");
  var lg=el("div","llogo",initials(it.name));lg.style.background=tileColor(it.name);b.appendChild(lg);
  b.appendChild(el("div","lname",it.name||""));
  if(Store.isFav(it))b.appendChild(el("div","heart","\u2665"));
  b._item=it;b._src=it.logo||"";
  b._load=function(){
    if(b._done||!b._src)return;b._done=1;
    lqWant(lg,b._src,"llimg");
  };
  b.onclick=function(){rememberFocus();openItem(it,list);};
  return b;
}
function epgFor(it,cb){
  var src=activeSource();
  if(!src||src.kind!=="xtream"||!/^l\d+$/.test(String(it.id||"")))return;
  if(epgC.hasOwnProperty(it.id)){cb(epgC[it.id]);return;}
  var cd=0;try{cd=+localStorage.getItem("mimo.cool")||0;}catch(e){}
  if(Date.now()<cd)return;
  var wait=Math.max(0,1500-(Date.now()-epgLast));
  clearTimeout(epgT);
  epgT=setTimeout(function(){
    if(epgBusy)return;epgBusy=true;epgLast=Date.now();
    fetchT(Parse.xtreamApi(src,"get_short_epg","&stream_id="+it.id.slice(1)+"&limit=2"),8000).then(function(r){return r.json();}).then(function(j){
      var arr=(j&&j.epg_listings)||[],now=Math.floor(Date.now()/1000),out=[];
      arr.forEach(function(e){var s=+e.start_timestamp||0,t=+e.stop_timestamp||0;if(t&&t<now)return;out.push({title:b64txt(e.title),s:s,e:t});});
      out.sort(function(a,b){return a.s-b.s;});
      epgC[it.id]=out.length?out:null;epgBusy=false;cb(epgC[it.id]);
    }).catch(function(){epgC[it.id]=null;epgBusy=false;cb(null);});
  },wait+500);
}


/* ---------- Multi Screen: up to 4 live channels at once, one audio ---------- */
var MS={tiles:[],audio:0};
function msFree(){var a=activeSource();return !!(a&&a.kind==="free");}
function msMax(){var a=activeSource();if(!a||a.kind==="free")return 4;
  if(a.kind==="xtream"){var ui=(acctInfo[a.id]||{}).ui,n=ui&&+ui.max_connections;if(n>0)return Math.min(4,n);}
  return 4;}
function msNote(){var a=activeSource(),n=msMax();
  if(!a||a.kind==="free")return "4 channels at once. One audio at a time.";
  if(a.kind==="xtream"){var ui=(acctInfo[a.id]||{}).ui,m=ui&&+ui.max_connections;
    if(m>0)return n<4?"Your plan allows "+m+" connection"+(m>1?"s":"")+", so "+n+" screen"+(n>1?"s":"")+".":"Your plan allows "+m+" connections. 4 screens.";
    return "Connection limit unknown (press Refresh details in Accounts). Some providers cut extra streams.";}
  return "Some providers cut extra streams, so a tile may stop.";}
function msStop(t){if(t.hls){try{t.hls.destroy();}catch(e){}t.hls=null;}if(t.v){try{t.v.pause();t.v.removeAttribute("src");t.v.load();}catch(e){}}}
function msPlay(t,it){
  msStop(t);t.it=it;t.name.textContent=it?it.name:"Empty";t.msg.textContent=it?"Loading...":"Choose a channel";
  if(!it)return;
  var v=t.v;v.muted=true;
  var url=it.url;
  if(/\.m3u8(\?|$)/i.test(url)&&window.Hls&&Hls.isSupported()){
    t.hls=new Hls({capLevelToPlayerSize:true,startLevel:0,maxBufferLength:8,maxMaxBufferLength:12,autoStartLoad:true});
    t.hls.loadSource(url);t.hls.attachMedia(v);
    t.hls.on(Hls.Events.ERROR,function(_,d){if(d&&d.fatal)t.msg.textContent=I18N.t("Could not play this channel here");});
  }else{v.src=url;}
  v.onplaying=function(){t.msg.textContent="";};
  try{var pr=v.play();if(pr&&pr.catch)pr.catch(function(){});}catch(e){}
  msApplyAudio();
}
function msApplyAudio(){MS.tiles.forEach(function(t,i){t.v.muted=(i!==MS.audio);t.box.className="mstile"+(i===MS.audio?" aud":"");t.ab.textContent=i===MS.audio?"Audio on":"Audio";});}
function msPick(i){
  var t=MS.tiles[i];
  if(i>=msMax()){t.msg.textContent=msNote();return;}
  var all=(st.data.live||[]),src=liveFavs().concat(liveHist()),seen={},items=[];
  src.concat(all).forEach(function(c){if(!seen[c.id]&&items.length<150){seen[c.id]=1;items.push(c);}});
  var d=$("dialog");d.className="";d.textContent="";d.classList.add("compact");
  d.appendChild(el("h2","","Choose channel for tile "+(i+1)));
  var box=el("div","catlist");d.appendChild(box);
  items.forEach(function(c){var b=el("button","row2 f",c.name);b.onclick=function(){closeDialog();msPlay(t,c);if(MS.tiles.every(function(x,j){return j===i||!x.it;}))MS.audio=i;msApplyAudio();t.pick.focus({preventScroll:true});};box.appendChild(b);});
  var bk=el("button","row2 f","Cancel");bk.onclick=closeDialog;d.appendChild(bk);
  d.classList.remove("hidden");
  var f=box.querySelector(".f");if(f)f.focus({preventScroll:true});
}
function closeMulti(){
  var m=document.getElementById("multi");if(!m)return;
  MS.tiles.forEach(msStop);MS.tiles=[];m.parentNode.removeChild(m);restoreFocus();setStatus(st.hint||"");render();
}
function openMulti(){
  rememberFocus();
  var m=el("div","");m.id="multi";
  /* 0.9.265: the multi screen goes inside the canvas, not beside it. Since
     0.9.258 the canvas carries the stage scale and the body does not, so a
     fixed 1920x1080 layer on the body overflowed any window smaller than that
     and the bottom row of panes was cut off. Inside the canvas it is scaled
     with everything else and two rows always fit. */
  (document.getElementById("app")||document.body).appendChild(m);
  var hd=el("div","mshd");hd.appendChild(el("span","mst","Multi Screen"));
  hd.appendChild(el("span","msn",msNote()));
  var back=el("button","btn f sm","Back");back.onclick=closeMulti;hd.appendChild(back);m.appendChild(hd);
  var g=el("div","msgrid");m.appendChild(g);
  MS.tiles=[];MS.audio=0;
  for(var i=0;i<4;i++)(function(i){
    var box=el("div","mstile"),v=document.createElement("video");v.setAttribute("playsinline","");v.muted=true;v.className="msv";
    var msg=el("div","msmsg","Choose a channel"),name=el("div","msname","Empty");
    var bar=el("div","msbar");
    var t={box:box,v:v,msg:msg,name:name,it:null,hls:null};
    t.pick=el("button","btn f sm","Choose channel");t.pick.onclick=function(){msPick(i);};
    t.ab=el("button","btn f sm","Audio");t.ab.onclick=function(){if(t.it){MS.audio=i;msApplyAudio();}};
    var fs=el("button","btn f sm","Full");fs.onclick=function(){if(!t.it)return;var it=t.it;closeMulti();play([it],0);};
    var rm=el("button","btn f sm","Remove");rm.onclick=function(){msPlay(t,null);if(MS.audio===i){for(var j=0;j<4;j++)if(MS.tiles[j].it){MS.audio=j;break;}}msApplyAudio();};
    [t.pick,t.ab,fs,rm].forEach(function(b){bar.appendChild(b);});
    box.appendChild(v);box.appendChild(msg);box.appendChild(name);box.appendChild(bar);g.appendChild(box);MS.tiles.push(t);
  })(i);
  MS.tiles[0].pick.focus({preventScroll:true});
}
function livePageC(c){
  if(!live._init){live._init=1;var lk=Store.prefs()["liveLast_"+Store.active()];if(lk&&live.cat==="all"&&!live.q)live.cat=lk;}
  var w=el("div","lcw");c.appendChild(w);
  /* 0.9.163: the page jump came from the page itself being the nearest
     scrollable ancestor of a row. 0.9.158 pinned the page back to 0 after the
     fact, which on his set stopped the columns from moving as well. This page is
     laid out inside the stage and never needs the page to scroll, so the page
     container simply cannot scroll while it is shown: the columns are the only
     things that move. The class is cleared on every other render. */
  var cc0=$("content");if(cc0)cc0.classList.add("nofx");
  /* top tabs: Favourites / Channels / Guide / Events */
  var tabs=el("div","ltabs"),tabBtns=[];
  var tabMode=function(){return live.mode==="ch"?(live.cat==="fav"?"fav":"ch"):live.mode;};
  [["fav","Favourites"],["ch","Channels"],["guide","Guide"],["events","Events"]].forEach(function(td){
    var b=el("button","ltab f"+(tabMode()===td[0]?" on":""),td[1]);
    b.onclick=function(){
      if(td[0]==="fav"){live.mode="ch";live.cat="fav";}
      else if(td[0]==="ch"){live.mode="ch";if(live.cat==="fav")live.cat="all";}
      else live.mode=td[0];
      live.shown=60;live.top=0;
      tabBtns.forEach(function(y){y.classList.remove("on");});b.classList.add("on");
      fillList();var f=colB.querySelector(".lrow2");if(f)f.focus({preventScroll:true});
    };
    tabs.appendChild(b);tabBtns.push(b);
  });
  w.appendChild(tabs);
  var colA=el("div","lcA"),colB=el("div","lcB"),pv=el("div","lcP");
  /* 0.9.262: on a phone the categories are the same left sidebar as on a
     television, collapsed behind a button that opens it over the list. The list
     keeps the whole screen height whether the sidebar is open or not. */
  var catToggle=el("button","btn f lcatbtn");
  var catBack=el("div","lcback");
  var setToggle=function(){var n="All channels";cats.forEach(function(x){if(x.k===live.cat)n=x.name;});catToggle.textContent=n;};
  catToggle.onclick=function(){w.classList.add("cats-open");setToggle();};
  catBack.onclick=function(){w.classList.remove("cats-open");};
  /* live preview as the full-screen background; panes overlay a dark gradient */
  var pvV=document.createElement("video");pvV.className="pvv";pvV.setAttribute("playsinline","");
  w.insertBefore(pvV,tabs);
  var shade=el("div","lcshade");w.insertBefore(shade,tabs);
  w.appendChild(colA);w.appendChild(colB);w.appendChild(pv);
  /* channel meta over the video, bottom right */
  var pvRow=el("div","pvrow"),pvLogo=el("div","pvlogo"),pvT=el("div","pvtt"),pvName=el("div","pvname",""),pvCat=el("div","pvcat","");
  pvT.appendChild(pvName);pvT.appendChild(pvCat);pvRow.appendChild(pvLogo);pvRow.appendChild(pvT);pv.appendChild(pvRow);
  var pvNow=el("div","pvnow",""),pvNext=el("div","pvnext",""),pvHint=hintsBox([["OK","Watch"],["Hold OK","Options"]]);pvHint.className="pvhint hints";
  pv.appendChild(pvNow);pv.appendChild(pvNext);
  var favB=el("button","btn f sm lcfav","");favB.style.marginTop="14px";pv.appendChild(favB);pv.appendChild(pvHint);
  /* preview player: uses the one connection while browsing; OK switches to fullscreen cleanly */
  var pvP={hls:null,it:null,t:0,fb:false};
  var markPlaying=function(it){if(!list)return;Array.prototype.forEach.call(list.querySelectorAll(".lrow2"),function(r){r.classList.toggle("on2",!!it&&r._item===it);});};
  var pvStop=function(){clearTimeout(pvP.t);if(pvP.hls){try{pvP.hls.destroy();}catch(e){}pvP.hls=null;}try{pvV.pause();}catch(e){}pvV.removeAttribute("src");try{pvV.load();}catch(e){}pvP.it=null;markPlaying(null);};
  window.__pvStop=pvStop;
  var pvGo=function(){var q=null;try{q=pvV.play();}catch(e){}if(q&&q.catch)q.catch(function(){try{pvV.muted=true;}catch(e){}var q2=null;try{q2=pvV.play();}catch(e){}if(q2&&q2.catch)q2.catch(function(){});});};
  var pvStart=function(it){
    if(pvP.it===it)return;
    pvStop();pvP.it=it;pvP.fb=false;markPlaying(it);
    var url=it.url;if(!url)return;
    if(/\.m3u8(\?|$)/i.test(url)&&window.Hls&&Hls.isSupported()){
      pvP.hls=new Hls({capLevelToPlayerSize:true,startLevel:0,maxBufferLength:8,maxMaxBufferLength:12,autoStartLoad:true});
      pvP.hls.loadSource(url);pvP.hls.attachMedia(pvV);
      pvP.hls.on(Hls.Events.ERROR,function(_,d){
        if(d&&d.fatal&&pvP.it===it&&!pvP.fb){pvP.fb=true;try{pvP.hls.destroy();}catch(e){}pvP.hls=null;pvV.src=url;pvGo();}
      });
    } else pvV.src=url;
    pvGo();
  };
  var hearts=[];
  var favTxt=function(it){return Store.isFav(it)?hintText("\u2665  In favourites (OK to remove)"):I18N.t("\u2661  Add to favourites");};
  var syncFav=function(){
    hearts.forEach(function(h){var f=Store.isFav(h._it);h.textContent=f?"\u2665":"\u2661";h.className="lfav f"+(f?" on":"");});
    var fc=colA.querySelectorAll(".lcc");if(fc&&fc[1])fc[1].textContent=String(liveFavs().length);
    if(curIt)favB.textContent=favTxt(curIt);
  };
  var toggleF=function(it){var on=Store.toggleFav(it);setStatus((on?"Added to":"Removed from")+" favourites: "+it.name);syncFav();if(!on&&live.cat==="fav"){var keep=curIt;fillList();var f=list.querySelector(".lrow2");if(f)f.focus({preventScroll:true});}};
  favB.onclick=function(){if(curIt)toggleF(curIt);};
  var curIt=null;
  var showPv=function(it){
    curIt=it;favB.textContent=favTxt(it);pvName.textContent=it.name||"";pvCat.textContent=it.cat||"";
    pvLogo.textContent=initials(it.name);pvLogo.style.background="#232838";pvNow.textContent="";pvNext.textContent="";
    if(it.logo){var im=document.createElement("img");im.onload=function(){if(curIt===it){pvLogo.textContent="";pvLogo.appendChild(im);}};im.src=it.logo;}
    var src=activeSource();
    if(src&&src.kind==="free")pvNow.textContent=I18N.t("Official free stream");
    epgFor(it,function(e){
      if(curIt!==it)return;
      if(!e){if(src&&src.kind==="xtream")pvNow.textContent=I18N.t("No programme guide for this channel");return;}
      pvNow.textContent=I18N.t("Now: ")+e[0].title+(e[0].s?"   "+hhmm(e[0].s)+" - "+hhmm(e[0].e):"");
      if(e[1])pvNext.textContent=I18N.t("Next: ")+e[1].title+(e[1].s?"   "+hhmm(e[1].s):"");
    });
    clearTimeout(pvP.t);pvP.t=setTimeout(function(){pvStart(it);},700);
  };
  var cats=[{k:"all",name:"All channels",n:(st.data.live||[]).length},{k:"fav",name:"Favourites",n:liveFavs().length},{k:"hist",name:"Recently watched",n:liveHist().length}].concat(liveCats().map(function(x){return {k:x.k,name:x.name,n:x.n};}));
  var hid=liveHidden();cats=cats.filter(function(x){return x.k.indexOf("c:")!==0||hid.indexOf(x.k.slice(2))<0;});
  /* Search sits in the list itself and filters as you type, so results always
     appear in the pane the user is looking at, whatever tab or category was on. */
  var sWrap=el("div","lsearch");
  var si=document.createElement("input");
  si.className="f lq";si.id="live_q";si.type="text";
  si.setAttribute("placeholder",I18N.t("Search channels"));
  si.value=live.q||"";
  var sClear=el("button","btn f sm lqclear","");sClear.appendChild(arw("x"));
  sWrap.appendChild(si);sWrap.appendChild(sClear);colA.appendChild(sWrap);
  var applyQ=function(){
    var v=si.value;
    live.q=v;
    if(normTxt(v).replace(/\s+/g,"")){
      live.mode="ch";
      if(live.cat==="fav"||live.cat==="hist")live.cat="all";
      tabBtns.forEach(function(y,i){y.classList.toggle("on",i===1);});
      catBtns.forEach(function(y){y.classList.remove("on");});
      if(catBtns[0])catBtns[0].classList.add("on");
    }
    live.shown=60;live.top=0;fillList();
  };
  si.oninput=function(){applyQ();};
  si.onkeydown=function(e){if(e.keyCode===K.ENTER){e.preventDefault();applyQ();}}
  sClear.onclick=function(){si.value="";live.q="";live.shown=60;fillList();si.focus({preventScroll:true});};
  var mng=el("button","btn f lcs","Manage / find categories");mng.onclick=function(){rememberFocus();liveCatDialog();};colA.appendChild(mng);
  var catBtns=[];
  /* 0.9.261: the categories live in their own strip. On a television that is
     the same vertical list as before; on a phone it is one scrolling row, so
     forty categories no longer wrap into four rows and push the channel list
     off the bottom of the screen. */
  var catStrip=el("div","lcstrip");colA.appendChild(catStrip);
  /* 0.9.163: both columns are ordinary scroll containers again and are drawn
     whole. The moving-window rows of 0.9.160/161 passed in emulation and failed
     on his set, where nothing moved at all, so the list is no longer rebuilt to
     follow the focus: the container itself scrolls, moved by setting scrollTop
     straight from the row's rectangle. No scrollIntoView anywhere. */
  var scrollInto=function(box,t){
    if(!box||!t)return;
    var r,b;
    try{r=t.getBoundingClientRect();b=box.getBoundingClientRect();}catch(e){return;}
    if(!r.height||!b.height)return;
    var pad=8;
    if(r.top<b.top+pad)box.scrollTop=Math.max(0,box.scrollTop-(b.top+pad-r.top));
    else if(r.bottom>b.bottom-pad)box.scrollTop=box.scrollTop+(r.bottom-b.bottom+pad);
    /* 0.9.261: the category strip scrolls sideways on a phone, so a focused chip
       has to be brought into view on that axis too. */
    if(r.left<b.left+pad)box.scrollLeft=Math.max(0,box.scrollLeft-(b.left+pad-r.left));
    else if(r.right>b.right-pad)box.scrollLeft=box.scrollLeft+(r.right-b.right+pad);
  };
  var drawCats=function(){
    catBtns.forEach(function(b){if(b.parentNode)b.parentNode.removeChild(b);});catBtns=[];
    cats.forEach(function(x){
      var b=el("button","lcat f"+(x.k===live.cat?" on":""));b.appendChild(el("span","lcn",x.name));b.appendChild(el("span","lcc",String(x.n)));
      b.onclick=function(){live.cat=x.k;live.mode="ch";live.shown=60;w.classList.remove("cats-open");setToggle();Store.setPref("liveLast_"+Store.active(),x.k);catBtns.forEach(function(y){y.classList.remove("on");});b.classList.add("on");tabBtns.forEach(function(y,i2){y.classList.toggle("on",i2===1);});fillList();var f=colB.querySelector(".lrow2");if(f)f.focus({preventScroll:true});};
      catStrip.appendChild(b);catBtns.push(b);
    });
  };
  drawCats();setToggle();
  var jump=function(n){
    var i=catBtns.indexOf(document.activeElement);if(i<0)return;
    var j=Math.max(0,Math.min(catBtns.length-1,i+n));
    if(catBtns[j])catBtns[j].focus({preventScroll:true});
  };
  colA.addEventListener("focusin",function(e){var t=e.target;if(t&&t.classList&&t.classList.contains("lcat")){scrollInto(catStrip,t);scrollInto(colA,t);}});
  colA.addEventListener("keydown",function(e){
    var k=e.keyCode;
    if(k===33||k===427){e.preventDefault();e.stopPropagation();jump(-8);}else if(k===34||k===428){e.preventDefault();e.stopPropagation();jump(8);}
  },true);
  var wl=0;colA.addEventListener("wheel",function(e){e.preventDefault();e.stopPropagation();var n=Date.now();if(n-wl<50)return;wl=n;jump(e.deltaY>0?3:-3);},{passive:false,capture:true});
  colB.appendChild(catToggle);
  w.appendChild(catBack);
  var title=el("div","lctitle","");
  var list=el("div","lclist");
  colB.appendChild(title);colB.appendChild(list);
  var rowsOf=function(){return [].slice.call(list.querySelectorAll(".lrow2"));};
  colB.addEventListener("focusin",function(e){
    var t=e.target;
    if(t._item||t._it){showPv(t._item||t._it);scrollInto(list,t);}
    if(t._item)growNear(t);
  });
  /* 0.9.163: the list is drawn in pages of 60 rows so a 5,000 channel provider
     does not build 5,000 buttons, but walking down to the end of what is drawn
     brings the next page in without touching the row that has the focus. */
  var growNear=function(t){
    var rows=rowsOf(),i=rows.indexOf(t);
    if(i<0||i<rows.length-6)return;
    growList();
  };
  var growList=function(){
    var items=liveItems(),have=rowsOf().length;
    if(have>=items.length)return;
    var to=Math.min(items.length,have+60);
    live.shown=to;
    drawRows(items,have,to);
    syncMore(items);
    /* 0.9.163: the key movement caches the focusable list per screen. Rows added
       after it was built were not in it, so the focus stopped at the last row of
       the first page and the rest of a long list could not be reached. */
    window.__navTok=(window.__navTok||0)+1;
  };
  var guideChain=function(rows){
    var src=activeSource();if(!src||src.kind!=="xtream")return;
    var g0=live._g,gi=0;
    var step=function(){
      if(live._g!==g0||live.mode!=="guide"||gi>=rows.length||gi>=15)return;
      var it=rows[gi++],called=false;
      var wd=setTimeout(function(){if(!called){called=true;step();}},12000);
      epgFor(it,function(e){
        if(called)return;called=true;clearTimeout(wd);
        if(live._g===g0&&it._gsub&&e&&e[0])it._gsub.textContent=(it.cat?it.cat+"  \u00B7  ":"")+"Now: "+e[0].title;
        step();
      });
    };
    step();
  };
  var drawRows=function(items,a,to){
    for(var i=a;i<to;i++)(function(it,idx){
      var rb=el("button","lrow2 f"+(pvP.it===it?" on2":""));
      rb.appendChild(el("div","lnum",String(idx+1)));
      var lg=el("div","lg2",initials(it.name));rb.appendChild(lg);
      var tx=el("div","lt2");tx.appendChild(el("div","ln2",it.name||""));var sub=el("div","lc2",it.cat||"");tx.appendChild(sub);rb.appendChild(tx);
      var bars=el("div","lbars");bars.appendChild(el("i"));bars.appendChild(el("i"));bars.appendChild(el("i"));rb.appendChild(bars);
      rb._item=it;
      if(it.logo)lqWatch(lg,it.logo,"");
      rb.onclick=function(){rememberFocus();openItem(it,liveItems());};
      list.appendChild(rb);
      var hb=el("button","lfav f"+(Store.isFav(it)?" on":""),Store.isFav(it)?"\u2665":"\u2661");hb._it=it;hb.onclick=function(){toggleF(it);};hearts.push(hb);list.appendChild(hb);
      if(live.mode==="guide")it._gsub=sub;
    })(items[i],i);
  };
  var moreBtn=null;
  var syncMore=function(items){
    if(moreBtn&&moreBtn.parentNode)moreBtn.parentNode.removeChild(moreBtn);moreBtn=null;
    var have=rowsOf().length;
    if(have>=items.length)return;
    moreBtn=el("button","card ltile lmore f",I18N.t("Show more\n")+(items.length-have)+I18N.t(" left"));
    moreBtn.onclick=function(){growList();var nx=rowsOf()[have];if(nx){nx.focus({preventScroll:true});scrollInto(list,nx);}};
    list.appendChild(moreBtn);
  };
  list.addEventListener("scroll",function(){if(list.scrollTop+list.clientHeight>list.scrollHeight-260)growList();});
  var fillList=function(){
    var keepIt=null;
    try{var ae=document.activeElement;if(ae&&ae._item&&list.contains(ae))keepIt=ae._item;}catch(e){}
    list.textContent="";list.scrollTop=0;hearts=[];moreBtn=null;
    live._g=(live._g||0)+1;
    if(live.mode==="events"){
      title.textContent=I18N.t("Events");
      list.appendChild(el("div","empty","No live events from this source. Events show here when a provider supplies them."));
      return;
    }
    var items=liveItems(),to=Math.min(items.length,Math.max(30,live.shown||60));
    title.textContent=(live.mode==="guide"?I18N.t("Guide")+"  \u00B7  ":"")+I18N.t(catLabel())+"  \u00B7  "+items.length+I18N.t(" channels");
    if(!items.length){list.appendChild(el("div","empty",live.cat==="fav"?hintText("No favourite channels yet. Hold OK on a channel to add one."):live.cat==="hist"?"Nothing watched yet.":"No channels match."));return;}
    drawRows(items,0,to);
    syncMore(items);
    if(live.mode==="guide")guideChain(items.slice(0,to));
    /* a rebuild must not leave the column with no focus, nor leave the row that
       had it outside the visible part of the column */
    if(keepIt){
      var rows=rowsOf(),tgt=null;
      for(var z=0;z<rows.length;z++){if(rows[z]._item===keepIt){tgt=rows[z];break;}}
      if(tgt){try{tgt.focus({preventScroll:true});}catch(e){}scrollInto(list,tgt);}
    }
    window.__navTok=(window.__navTok||0)+1;
  };
  fillList();
  return w;
}
function livePage(c){
  var w=el("div","livewrap");c.appendChild(w);
  var bar=el("div","livebar");w.appendChild(bar);
  var db=el("button","btn f lbtn primary","Category: "+catLabel()+"   \u25BE");db.id="live_cat";db.onclick=function(){rememberFocus();liveCatDialog();};bar.appendChild(db);
  var sbi=document.createElement("input");
  sbi.className="f lbtn lq";sbi.id="live_q";sbi.type="text";sbi.setAttribute("placeholder",I18N.t("Search channels"));sbi.value=live.q||"";
  sbi.oninput=function(){live.q=sbi.value;if(normTxt(live.q).replace(/\s+/g,"")){live.mode="ch";if(live.cat==="fav")live.cat="all";}live.shown=60;render();var f2=$("live_q");if(f2){f2.focus({preventScroll:true});}};
  bar.appendChild(sbi);
  if(live.q){var cl=el("button","btn f lbtn","Clear search");cl.onclick=function(){live.q="";live.shown=60;render();var f=$("live_cat");if(f)f.focus({preventScroll:true});};bar.appendChild(cl);}
  var left=el("div","liveleft");w.appendChild(left);
  var pv=el("div","livepv");w.appendChild(pv);
  var pvLogo=el("div","pvlogo"),pvName=el("div","pvname",""),pvCat=el("div","pvcat",""),pvNow=el("div","pvnow",""),pvNext=el("div","pvnext",""),pvHint=hintsBox([["OK","Watch"],["Hold OK","Favourite"]]);pvHint.className="pvhint hints";
  [pvLogo,pvName,pvCat,pvNow,pvNext,pvHint].forEach(function(x){pv.appendChild(x);});
  var curIt=null;
  var showPv=function(it){
    curIt=it;pvName.textContent=it.name||"";pvCat.textContent=it.cat||"";
    pvLogo.textContent=initials(it.name);pvLogo.style.background=tileColor(it.name);pvNow.textContent="";pvNext.textContent="";
    if(it.logo){var im=document.createElement("img");im.onload=function(){if(curIt===it){pvLogo.textContent="";pvLogo.style.background="#1b1e29";pvLogo.appendChild(im);}};im.src=it.logo;}
    var src=activeSource();
    if(src&&src.kind==="free")pvNow.textContent=I18N.t("Official free stream");
    epgFor(it,function(e){
      if(curIt!==it)return;
      if(!e){pvNow.textContent=src&&src.kind==="xtream"?"No programme guide for this channel":pvNow.textContent;return;}
      pvNow.textContent=I18N.t("Now: ")+e[0].title+(e[0].s?"   "+hhmm(e[0].s)+" - "+hhmm(e[0].e):"");
      if(e[1])pvNext.textContent=I18N.t("Next: ")+e[1].title+(e[1].s?"   "+hhmm(e[1].s):"");
    });
  };
  var tiles=[];
  var loadNear=function(i){for(var j=Math.max(0,i-12);j<Math.min(tiles.length,i+30);j++)tiles[j]._load();};
  var onFocus=function(e){var t=e.target;if(!t._item)return;showPv(t._item);var i=tiles.indexOf(t);if(i>=0)loadNear(i);};
  left.addEventListener("focusin",onFocus);
  var strip=function(title,items){
    if(!items.length)return;
    var h=el("h3","lh",title);left.appendChild(h);var r=el("div","lrow");left.appendChild(r);
    var l=items.slice(0,5);l.forEach(function(it){var t=liveTile(it,items);t._load();r.appendChild(t);});
  };
  var items=liveItems();
  if(live.cat==="all"&&!live.q){strip("Favourites",liveFavs());strip("Recently watched",liveHist());}
  var hd=el("h3","lh",catLabel()+"  \u00B7  "+items.length+" channels");left.appendChild(hd);
  if(!items.length){left.appendChild(el("div","empty",live.cat==="fav"?hintText("No favourite channels yet. Hold OK on a channel to add one."):live.cat==="hist"?"Nothing watched yet.":"No channels match."));}
  var grid=el("div","livegrid");left.appendChild(grid);
  var draw=function(){
    var to=Math.min(items.length,live.shown);
    for(var i=tiles.length;i<to;i++){var t=liveTile(items[i],items);tiles.push(t);grid.appendChild(t);}
    var old=grid.querySelector(".lmore");if(old)grid.removeChild(old);
    if(to<items.length){var m=el("button","card ltile lmore f",I18N.t("Show more\n")+(items.length-to)+I18N.t(" left"));m.onclick=function(){live.shown+=60;var fi=tiles.length;draw();loadNear(fi);if(tiles[fi])tiles[fi].focus({preventScroll:true});};grid.appendChild(m);}
    loadNear(0);
  };
  draw();
  if(items[0]&&!pvName.textContent)showPv(items[0]);
}
var CAT_GROUPS=[["arabic","Arabic","\u0639",/arab|\u0639\u0631\u0628|egypt|\u0645\u0635\u0631|saudi|ksa|gulf|khaleej|emirat|\buae\b|mbc|iraq|syria|leban|jordan|kuwait|qatar|maghreb|algeria|morocco|tunis|libya|sudan|yemen|oman|palestin/i],
 ["sports","Sports","\u26BD",/sport|bein|football|soccer|match|nba|nfl|ufc|wwe|racing|cricket|tennis|golf/i],
 ["movies","Movies and series","\u25B6",/movie|film|cinema|vod|series|\u0641\u064A\u0644\u0645|\u0623\u0641\u0644\u0627\u0645|\u0645\u0633\u0644\u0633\u0644/i],
 ["kids","Kids","\u263A",/kid|cartoon|child|anim|junior|baby|\u0623\u0637\u0641\u0627\u0644/i],
 ["news","News","N",/news|\u0623\u062E\u0628\u0627\u0631|jazeera|weather/i]];
var CAT_COL=["#6a4cff","#2c8ec9","#1f9e86","#c2563f","#a63f8b","#5d7a2b","#b8862a","#3f5fc0"];
function catHash(n){var h=0;for(var i=0;i<n.length;i++)h=(h*31+n.charCodeAt(i))>>>0;return h;}
function catGroupOf(name){for(var i=0;i<CAT_GROUPS.length;i++)if(CAT_GROUPS[i][3].test(name))return CAT_GROUPS[i][0];return "other";}
function liveHidden(){var a=Store.prefs()["liveHide_"+Store.active()];return a&&a.length?a:[];}
function setLiveHidden(a){Store.setPref("liveHide_"+Store.active(),a);}
function liveCatGroups(cats,q){
  var hid=liveHidden(),out={},small=[],vis=[];
  cats.forEach(function(c){
    if(q&&c.name.toLowerCase().indexOf(q)<0)return;
    c.hidden=hid.indexOf(c.name)>=0;vis.push(c);
  });
  var res=[];
  CAT_GROUPS.concat([["other","Countries and more","\u25CF",null]]).forEach(function(g){
    var l=vis.filter(function(c){return catGroupOf(c.name)===g[0];}).sort(function(a,b){return a.name.toLowerCase()<b.name.toLowerCase()?-1:1;});
    if(l.length)res.push({key:g[0],title:g[1],icon:g[2],cats:l});
  });
  return res;
}
function liveCatDialog(pst0){
  var cats=liveCats(),pst=pst0||{q:"",hideMode:false,openSmall:false};
  showDialog(function(d){
    d.className="catpick";
    var draw=function(keepKey){
      d.textContent="";
      var hd=el("div","cphead");hd.appendChild(el("h2","","Choose a category"));d.appendChild(hd);
      var bar=el("div","cpbar");d.appendChild(bar);
      var bq=el("button","btn f","Find category"+(pst.q?": "+pst.q:""));bq.onclick=function(){
        showDialog(function(d2){d2.classList.add("compact");d2.appendChild(el("h2","","Find category"));var i=field(d2,"Part of the name","f_cq","text",pst.q);
          var go=function(){pst.q=i.value.trim().toLowerCase();d2.classList.remove("compact");closeDialog();liveCatDialog(pst);};
          i.onkeydown=function(e){if(e.keyCode===K.ENTER){e.preventDefault();setTimeout(go,50);}};btn(d2,"Search",go,true);btn(d2,"Clear",function(){pst.q="";go();});});};
      bar.appendChild(bq);
      var bh=el("button","btn f",pst.hideMode?"Done hiding":"Hide categories");bh.onclick=function(){pst.hideMode=!pst.hideMode;draw("hide");};bar.appendChild(bh);
      var bc=el("button","btn f","Close");bc.onclick=closeDialog;bar.appendChild(bc);
      if(pst.hideMode)d.appendChild(el("p","cphint","Press OK on a category to hide or show it. Hidden ones are kept under Hidden at the bottom."));
      var scroll=el("div","cpscroll");d.appendChild(scroll);
      var choose=function(k){live.cat=k;live.shown=60;closeDialog();render();var f=$("live_cat");if(f)f.focus({preventScroll:true});};
      var tile=function(name,n,k,col,glyph,extra){
        var b=el("button","ctile f"+(k===live.cat?" on":"")+(extra||""));
        var t=el("div","cart",glyph||name.replace(/[^A-Za-z0-9\u0600-\u06FF]/g,"").slice(0,2).toUpperCase());t.style.background="linear-gradient(135deg,"+col+",#14151d)";b.appendChild(t);
        b.appendChild(el("div","cname",name));b.appendChild(el("div","ccount",n+" channels"));return b;
      };
      var sect=function(title){scroll.appendChild(el("h3","cpsec",title));var g=el("div","cpgrid");scroll.appendChild(g);return g;};
      if(!pst.q){
        var g0=sect("Quick access");
        [["All channels",(st.data.live||[]).length,"all","#6a4cff","\u25A6"],["Favourites",liveFavs().length,"fav","#c2563f","\u2665"],["Recently watched",liveHist().length,"hist","#1f9e86","\u21BB"]].forEach(function(r){
          var b=tile(r[0],r[1],r[2],r[3],r[4]);b.onclick=function(){choose(r[2]);};g0.appendChild(b);});
      }
      var groups=liveCatGroups(cats,pst.q),smalls=[],hiddens=[];
      groups.forEach(function(gr){
        var g=null;
        gr.cats.forEach(function(c){
          if(c.hidden&&!pst.hideMode){hiddens.push(c);return;}
          if(c.n<5&&gr.key==="other"&&!pst.openSmall&&!pst.hideMode&&!pst.q){smalls.push(c);return;}
          if(!g)g=sect(gr.title+"  \u00B7  "+gr.cats.length);
          var b=tile(c.name,c.n,c.k,CAT_COL[catHash(c.name)%CAT_COL.length],gr.key==="other"?null:gr.icon,c.hidden?" dim":"");
          if(c.hidden){var bd=el("div","chid","Hidden");b.appendChild(bd);}
          b.onclick=function(){
            if(pst.hideMode){var h=liveHidden().slice(),ix=h.indexOf(c.name);if(ix>=0)h.splice(ix,1);else h.push(c.name);setLiveHidden(h);draw("c:"+c.name);}
            else choose(c.k);};
          g.appendChild(b);b._k=c.k;
        });
      });
      var gx=null;
      if(smalls.length){gx=sect("Small groups");var b=tile("Small groups",smalls.length,"_s","#555a6e","+");b.querySelector(".ccount").textContent=smalls.length+" groups with fewer than 5 channels";b.onclick=function(){pst.openSmall=true;draw("_s");};gx.appendChild(b);}
      if(hiddens.length){var gh=sect("Hidden");var b2=tile("Hidden",hiddens.length,"_h","#555a6e","\u2715");b2.querySelector(".ccount").textContent=hiddens.length+" hidden categories. OK to manage";b2.onclick=function(){pst.hideMode=true;draw("hide");};gh.appendChild(b2);}
      if(!scroll.querySelector(".ctile"))scroll.appendChild(el("div","empty","No category matches."));
      scroll.addEventListener("focusin",function(e){var t=e.target;if(!t||!t.offsetParent)return;var top=t.offsetTop,pt=t.offsetParent===scroll?0:t.offsetParent.offsetTop;top+=pt;
        if(top<scroll.scrollTop+10)scroll.scrollTop=Math.max(0,top-80);else if(top+t.offsetHeight>scroll.scrollTop+scroll.clientHeight-10)scroll.scrollTop=top+t.offsetHeight-scroll.clientHeight+80;});
      setTimeout(function(){var f=null;if(keepKey==="hide")f=bh;else if(keepKey)Array.prototype.forEach.call(scroll.querySelectorAll(".ctile"),function(x){if(x._k===keepKey)f=x;});
        if(!f)f=scroll.querySelector(".ctile.on")||scroll.querySelector(".ctile");if(f)f.focus({preventScroll:true});},30);
    };
    pst.draw=draw;d._pst=pst;draw(live.cat);
  });
}
function liveSearchDialog(){
  showDialog(function(d){
    d.classList.add("compact");d.appendChild(el("h2","","Search channels"));
    var i=field(d,"Channel name","f_lq","text",live.q);
    var go=function(){live.q=i.value.trim();live.shown=60;closeDialog();render();var f=$("live_cat");if(f)f.focus({preventScroll:true});};
    i.onkeydown=function(e){if(e.keyCode===K.ENTER){e.preventDefault();setTimeout(go,50);}};
    btn(d,"Search",go,true);btn(d,"Cancel",closeDialog);
  });
}
var CATSORTS=[["orig","Original order"],["az","A to Z"],["new","Newest"],["old","Oldest"],["rating","Top rated"]];
/* ---------- 0.9.68: every category the provider lists ----------
   The flat movie/series list a panel returns can leave categories out, and
   then the only way to reach them was search. The category list from the
   provider is kept, and a category is asked for on its own when it is opened. */
function catsOf(tab){
  var out=[],seen={},counts={},prov=(st.cats&&st.cats[tab])||null;
  (st.data[tab]||[]).forEach(function(i){var c=i.cat||"Other";counts[c]=(counts[c]||0)+1;});
  var add=function(id,name){name=String(name||"").replace(/^\s+|\s+$/g,"");if(!name||seen[name])return;seen[name]=1;out.push({id:id,name:name,n:counts[name]||0});};
  if(prov)prov.forEach(function(c){if(c&&c.category_name)add(String(c.category_id),c.category_name);});
  Object.keys(counts).forEach(function(nm){add(null,nm);});
  return out;
}
/* 0.9.90: category names come from the provider and some of them are machine
   Arabic ("... \u064A\u0631\u0636\u0627\u0646 \u0627\u0644\u0622\u0646" for "airing now", no hamza in
   \u0627\u062C\u0646\u0628\u064A). The label is cleaned for reading only: the raw name stays the
   key the items are matched and fetched with. A leading or trailing number in
   the provider's own name is dropped too, and the count is never glued to the
   name, so nothing reads as "19 - name". */
var CATFIX=[["\u0645\u0633\u0644\u0633\u0644\u0627\u062A \u0627\u062C\u0646\u0628\u064A \u062A\u0639\u0631\u0636 \u0627\u0644\u0622\u0646","\u0645\u0633\u0644\u0633\u0644\u0627\u062A \u0623\u062C\u0646\u0628\u064A\u0629 \u062A\u064F\u0639\u0631\u0636 \u0627\u0644\u0622\u0646"],
  ["\u064A\u0631\u0636\u0627\u0646 \u0627\u0644\u0622\u0646","\u062A\u064F\u0639\u0631\u0636 \u0627\u0644\u0622\u0646"],["\u062A\u0639\u0631\u0636 \u0627\u0644\u0622\u0646","\u062A\u064F\u0639\u0631\u0636 \u0627\u0644\u0622\u0646"],
  ["\u0627\u062C\u0646\u0628\u064A","\u0623\u062C\u0646\u0628\u064A"],["\u0627\u0641\u0644\u0627\u0645","\u0623\u0641\u0644\u0627\u0645"],["\u0627\u0646\u0645\u064A","\u0623\u0646\u0645\u064A"],["\u0627\u0643\u0634\u0646","\u0623\u0643\u0634\u0646"],
  ["\u0627\u063A\u0627\u0646\u064A","\u0623\u063A\u0627\u0646\u064A"],["\u0627\u0633\u064A\u0648\u064A","\u0622\u0633\u064A\u0648\u064A"],["\u0627\u0648\u0631\u0628\u064A","\u0623\u0648\u0631\u0628\u064A"],["\u0627\u064A\u0637\u0627\u0644\u064A","\u0625\u064A\u0637\u0627\u0644\u064A"]];
function cleanCat(name){
  var raw=String(name||""),s=raw.replace(/\s+/g," ").replace(/^\s+|\s+$/g,"");
  s=s.replace(/^[\[\(]?\s*\d{1,4}\s*[\]\)]?\s*[-\u2013\u2014:|.]\s*/,"");
  s=s.replace(/\s*[-\u2013\u2014:|]\s*\d{1,4}$/,"");
  for(var i=0;i<CATFIX.length;i++)s=s.split(CATFIX[i][0]).join(CATFIX[i][1]);
  return s||raw;
}
function catCountLabel(tab,n){return n?n+" "+I18N.t(tab==="movies"?"movies":"series"):"";}
/* the five biggest categories, so the row answers the usual question without
   a strip that runs off the screen; everything else is one press away */
function mainCats(tab){
  var list=catsOf(tab),i=0;
  var withN=list.map(function(c){return {c:c,i:i++};}).filter(function(x){return x.c.n>0;});
  withN.sort(function(a,b){return (b.c.n-a.c.n)||(a.i-b.i);});
  var main=withN.slice(0,5).map(function(x){return x.c;});
  return {all:list,main:main.length?main:list.slice(0,5)};
}
function catRow(tab){
  var mc=mainCats(tab),list=mc.all;if(!list.length)return null;
  var r=el("section","row catrow"),h=el("h2","",I18N.t(tab==="movies"?"Movie categories":"Series categories"));
  h.appendChild(el("span","",String(list.length)));r.appendChild(h);
  var s=el("div","strip catstrip");
  mc.main.forEach(function(c){
    var b=el("button","cattile f"),nm=el("div","cn",cleanCat(c.name));
    b.appendChild(nm);b.appendChild(el("div","cc",catCountLabel(tab,c.n)));
    b.title=c.name;b.onclick=function(){rememberFocus();openProviderCat(tab,c);};
    s.appendChild(b);
  });
  var all=el("button","cattile f catall");
  all.appendChild(el("div","cn",I18N.t("All categories")));
  all.appendChild(el("div","cc",list.length+" "+I18N.t("categories")));
  all.onclick=function(){rememberFocus();allCatsDlg(tab);};
  s.appendChild(all);
  var allB=el("button","cattile f alltile"),an=el("div","cn",I18N.t("All"));
  allB.appendChild(an);allB.appendChild(el("div","cc",catCountLabel(tab,(st.data[tab]||[]).length)));
  allB.title=I18N.t("Everything in this library");
  allB.onclick=function(){openAll(tab);};
  s.insertBefore(allB,s.firstChild);
  r.appendChild(s);
  return r;
}
function allCatsDlg(tab){
  var list=catsOf(tab);
  showDialog(function(d){
    d.classList.add("catpick");
    d.appendChild(el("h2","",I18N.t("All categories")));
    /* 0.9.101: the same Back, in the same corner, inside the grid dialog */
    var dbk=el("button","dlgback f",null);
    dbk.setAttribute("aria-label","Back");dbk.title="Back";
    dbk.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
    dbk.onclick=function(){closeDialog();};
    d.appendChild(dbk);
    var sc=el("div","catgrid");
    /* 0.9.101: the All tile, first in the grid, same size and style as the rest */
    (function(){
      var n=(st.data[tab]||[]).length;
      var b=el("button","cattile f alltile"),nm=el("div","cn",I18N.t("All"));
      b.appendChild(nm);b.appendChild(el("div","cc",catCountLabel(tab,n)));
      b.title=I18N.t("Everything in this library");
      b.onclick=function(){closeDialog();openAll(tab);};
      sc.appendChild(b);
    })();
    list.forEach(function(c){
      var b=el("button","cattile f"),nm=el("div","cn",cleanCat(c.name));
      b.appendChild(nm);b.appendChild(el("div","cc",catCountLabel(tab,c.n)));
      b.title=c.name;
      b.onclick=function(){closeDialog();openProviderCat(tab,c);};
      sc.appendChild(b);
    });
    d.appendChild(sc);
    sc.addEventListener("focusin",function(e){var t=e.target;if(!t||!t.offsetParent)return;
      var top=t.offsetTop;if(top<d.scrollTop+20)d.scrollTop=Math.max(0,top-120);
      else if(top+t.offsetHeight>d.scrollTop+d.clientHeight-20)d.scrollTop=top+t.offsetHeight-d.clientHeight+140;});
  },"compact");
}
function openProviderCat(tab,c){
  var src=activeSource();
  var local=(st.data[tab]||[]).filter(function(i){return (i.cat||"Other")===c.name;});
  var go=function(items){openCat(c.name,items);};
  if(src&&src.kind==="xtream"&&c.id!=null&&c.id!=="null"){
    setStatus(I18N.t("Loading..."));
    var act=tab==="movies"?"get_vod_streams":"get_series",kind=tab==="movies"?"movies":"series";
    fetchT(Parse.xtreamApi(src,act,"&category_id="+encodeURIComponent(c.id)),25000).then(function(r){return r.json();}).then(function(j){
      setStatus(st.hint);
      if(j&&j.length)go(Parse.mapXtream(src,kind,[{category_id:String(c.id),category_name:c.name}],j));
      else go(local);
    }).catch(function(){setStatus(st.hint);go(local);});
  } else go(local);
}
/* 0.9.101: the whole catalogue in one grid. Same grid, same sort control, same
   cards as a category; the only new thing is the list it is handed. */
function allItems(tab){
  return collapseItems((st.data[tab]||[]).slice());
}
function openAll(tab){
  var items=allItems(tab);
  var sort="new";try{sort=Store.prefs().allSort||"new";}catch(e){}
  rememberFocus();
  openCat(I18N.t(tab==="movies"?"All movies":"All series"),items);
  if(st.cat&&st.cat.sort!==sort){st.cat.sort=sort;drawCat();}
}
function allSortSet(v){
  try{Store.setPref("allSort",v);}catch(e){}
}
function openCat(title,items){
  histPush();
  items=collapseItems(items||[]);
  st.view="grid";updBack();st.fromRows=true;st.cat={title:title,items:items,sort:"orig",shown:60};st.gridTitle=title;st.gridList=items;
  drawCat();var f=$("cat_sort");if(f)f.focus({preventScroll:true});
}
function catSorted(){
  var c=st.cat,l=c.items.slice(),yr=function(i){var m=/\b(19|20)\d\d\b/.exec(i.name||"");return m?+m[0]:0;};
  if(c.sort==="az")l.sort(function(a,b){return String(a.name||"").toLowerCase()<String(b.name||"").toLowerCase()?-1:1;});
  else if(c.sort==="new")l.sort(function(a,b){return ((b.added||0)-(a.added||0))||(yr(b)-yr(a));});
  else if(c.sort==="old")l.sort(function(a,b){var x=a.added||0,y=b.added||0;if(!x&&y)return 1;if(x&&!y)return -1;return (x-y)||(yr(a)-yr(b));});
  else if(c.sort==="rating")l.sort(function(a,b){return (b.rating||0)-(a.rating||0);});
  return l;
}
function drawCat(){
  var c=$("content"),cs=st.cat;c.textContent="";c.scrollTop=0;
  var w=el("div","gridwrap");var h=el("h2","",cs.title);h.appendChild(el("span","",String(cs.items.length)));w.appendChild(h);
  var lab=CATSORTS.filter(function(x){return x[0]===cs.sort;})[0][1];
  var sb=el("button","btn f","Sort: "+lab+"   \u25BE");sb.id="cat_sort";
  sb.onclick=function(){showDialog(function(d){d.classList.add("compact");d.appendChild(el("h2","","Sort by"));
    CATSORTS.forEach(function(x){var b=el("button","opt f"+(x[0]===cs.sort?" on":""),(x[0]===cs.sort?"\u2713  ":"")+x[1]);b.onclick=function(){cs.sort=x[0];cs.shown=60;allSortSet(x[0]);closeDialog();drawCat();var f=$("cat_sort");if(f)f.focus({preventScroll:true});};d.appendChild(b);});
    btn(d,"Close",closeDialog);setTimeout(function(){var f=d.querySelector(".on");if(f)f.focus({preventScroll:true});},30);});};
  w.appendChild(sb);
  var list=catSorted(),g=el("div","gridin");w.appendChild(g);c.appendChild(w);
  var draw=function(focusNew){
    var to=Math.min(list.length,cs.shown),have=g.querySelectorAll(".card:not(.lmore)").length;
    var old=g.querySelector(".lmore");if(old)g.removeChild(old);
    for(var i=have;i<to;i++)g.appendChild(card(list[i],list,false));
    if(to<list.length){var m=el("button","card f lmore seeall",I18N.t("Show more\n")+(list.length-to)+I18N.t(" left"));m.onclick=function(){cs.shown+=60;draw(true);};g.appendChild(m);}
    if(focusNew){var cards=g.querySelectorAll(".card");if(cards[have])cards[have].focus({preventScroll:true});}
  };
  draw();
}
function backFromCat(){
  var t=st.cat&&st.cat.title;st.cat=null;st.view="rows";st.fromRows=false;render();
  if(!t)return;
  var guard=0;
  while(guard++<40){
    var all=document.querySelectorAll("#content .seeall"),f=null;
    for(var i=0;i<all.length;i++)if(all[i]._catTitle===t)f=all[i];
    if(f){f.focus({preventScroll:true});var r=f.closest(".row");if(r)$("content").scrollTop=Math.max(0,r.offsetTop-140);var sp=f.parentNode;if(sp)sp.scrollLeft=Math.max(0,f.offsetLeft-sp.clientWidth+200);return;}
    if(rowState.n>=rowState.defs.length)break;appendRows();
  }
  restoreFocus();
}
function openGrid(title,items,fromRows,isSearch){
  histPush();
  st.gridBack=null;
  items=collapseItems(items||[]);
  st.cat=null;st.view="grid";st.gridTitle=title;st.gridList=items;st.fromRows=!!fromRows;
  drawGrid(isSearch);
  if(fromRows){var f=document.querySelector("#content .card");if(f)f.focus({preventScroll:true});}
}
function drawGrid(isSearch){
  updBack();
  if(st.cat)return drawCat();
  var c=$("content");c.textContent="";c.scrollTop=0;c.classList.remove("nofx");
  var w=el("div","gridwrap");w.appendChild(el("h2","",st.gridTitle));
  
  if(!st.gridList.length){w.appendChild(el("div","empty",st.tab==="favs"?hintText("No favourites yet. Hold OK on a title to add one."):st.tab==="search"?"Nothing to show.":"Nothing here."));c.appendChild(w);return;}
  var g=el("div","gridin");
  var chunk=st.gridList.slice(0,300);chunk.forEach(function(it){g.appendChild(card(it,chunk));});
  w.appendChild(g);c.appendChild(w);
  /* 0.9.99: the grid scrolls like a page. The wheel used to be turned into arrow
     keys, which moved the focus and never scrolled, so a trackpad did nothing
     here. Wheel and two-finger scroll now scroll this container directly, and a
     tile that takes the focus is pulled fully into view. */
  if(!w._wheel){
    w._wheel=1;
    w.addEventListener("wheel",function(e){
      var dy=e.deltaY||0,dx=e.deltaX||0;
      if(!dy&&!dx)return;
      e.preventDefault();e.stopPropagation();
      c.scrollTop+=dy;c.scrollLeft+=dx;
    },{passive:false});
    g.addEventListener("focusin",function(e){
      var t=e.target;if(!t||!t.getBoundingClientRect)return;
      var tr=t.getBoundingClientRect(),cr=c.getBoundingClientRect();
      var pad=24;
      if(tr.bottom>cr.bottom-pad)c.scrollTop+=Math.round(tr.bottom-(cr.bottom-pad));
      else if(tr.top<cr.top+pad)c.scrollTop-=Math.round((cr.top+pad)-tr.top);
    });
  }
}
function focusHero(){var b=document.querySelector("#content .hero .btn")||document.querySelector("#content .card");if(b)b.focus({preventScroll:true});else{var t=document.querySelector(".tab.on");if(t)t.focus();}}
function refreshFavMarks(){
  Array.prototype.forEach.call(document.querySelectorAll(".card"),function(c){
    if(!c._item)return;var h=c.querySelector(".heart"),f=Store.isFav(c._item);
    if(f&&!h)c.appendChild(el("div","heart","\u2665"));if(!f&&h)c.removeChild(h);
  });
}
/* 0.9.31: a click focuses the item it lands on, and the focus handler used to
   scroll the page to that row, which moved the page out from under the pointer
   so the click missed. Only keyboard/remote focus carries the page with it. */
document.addEventListener("mousedown",function(){window.__ptrNavAt=Date.now();},true);
document.addEventListener("pointerdown",function(){window.__ptrNavAt=Date.now();},true);
document.addEventListener("touchstart",function(){window.__ptrNavAt=Date.now();},true);
/* keep focused element in view: vertical on #content, horizontal on its row strip */
document.addEventListener("focusin",function(e){
  if(window.__ptrNavAt&&Date.now()-window.__ptrNavAt<600)return;
  var t=e.target,c=$("content");if(!t||!c.contains(t))return;
  /* 0.9.157: the Live TV page scrolls its own columns. This handler still ran on
     its channel rows and scrolled the whole page up as the focus went down, so
     the rows he was heading for slid out of view. */
  /* 0.9.164: the player menus are one centred panel that can be taller than the
     screen; the focused row is brought into it the same way, by moving the panel. */
  var tp0=t.closest&&t.closest("#tracks");
  if(tp0){
    var tr0=t.getBoundingClientRect(),pr0=tp0.getBoundingClientRect(),pad0=10;
    if(tr0.top<pr0.top+pad0)tp0.scrollTop=Math.max(0,tp0.scrollTop-(pr0.top+pad0-tr0.top));
    else if(tr0.bottom>pr0.bottom-pad0)tp0.scrollTop=tp0.scrollTop+(tr0.bottom-pr0.bottom+pad0);
    return;
  }
  if(t.closest(".lcw"))return;
  /* 0.9.164: the Matches page is locked and scrolls its own list, so the page
     must not be moved when a match row takes the focus. */
  if(t.closest(".mtc"))return;
  if(t.closest(".hero")){c.scrollTop=0;return;}
  var row=t.closest(".row"),strip=t.closest(".strip");
  if(IQ.pending.length)setTimeout(pumpImgs,0);
  if(strip){
    var l=t.offsetLeft,r=l+t.offsetWidth,w=strip.clientWidth,sl=sLeft(strip);
    if(l<sl+56)sLeftSet(strip,Math.max(0,l-56));
    else if(r>sl+w-56)sLeftSet(strip,r-w+56);
  }
  var node=row||t.closest(".gridin")&&t,top;
  if(row){top=row.offsetTop-(row.closest(".sres")?250:140);c.scrollTop=Math.max(0,top);
    var idx=Array.prototype.indexOf.call(row.parentNode.children,row);if(idx>=rowState.n-3)appendRows();}
  else{top=t.offsetTop;var ptop=t.offsetParent&&t.offsetParent!==c?t.offsetParent.offsetTop:0;top+=ptop;
    if(top<c.scrollTop+100||top+t.offsetHeight>c.scrollTop+c.clientHeight-60)c.scrollTop=Math.max(0,top-200);}
});

/* solid top bar once scrolled, so posters never show through the floating menu; also re-queue posters that became visible */
(function(){
  var sweepT=0;
  $("content").addEventListener("scroll",function(){
    var ct=this,tp=$("top");
    if(tp)tp.classList.toggle("solid",ct.scrollTop>40);
    /* 0.9.132: the poster sweep waits for the scroll to settle. Running it
       inside the scroll measured every card's offset while the remote was still
       moving, which is the second half of the stall on a TV. */
    clearTimeout(sweepT);
    sweepT=setTimeout(function(){
      var lim=ct.scrollTop+ct.clientHeight+500,cs=ct.querySelectorAll(".card"),n=0;
      for(var i=0;i<cs.length;i++){var cd=cs[i];if(!cd._src||!cd._img||cd._img.src)continue;
        var top=0,nd=cd;while(nd&&nd!==ct){top+=nd.offsetTop||0;nd=nd.offsetParent;}
        if(top<lim&&top+340>ct.scrollTop-500){cd._tries=0;queueImg(cd);if(++n>30)break;}}
      if(n)pumpImgs();
    },220);
  });
})();

/* ---------- dialogs ---------- */
function showDialog(build,cls){
  window.__navTok=(window.__navTok||0)+1;
  var d=$("dialog");d.textContent="";d.className=cls||"";document.body.classList.add("dlgopen");build(d);d.classList.remove("hidden");
  var f=Nav.focusables()[0];if(f)f.focus({preventScroll:true});
}
function exitApp(){if(window.webOS&&webOS.platformBack)webOS.platformBack();else if(window.tizen&&tizen.application){try{tizen.application.getCurrentApplication().exit();}catch(e){window.close();}}else if(andOK())window.MimoNative.exit();else window.close();}
window.__noPicker=function(){setStatus("This device has no file picker. Add a playlist link instead.");};
function confirmExit(){
  showDialog(function(d){
    d.classList.add("confirm");
    var box=el("div","cbox");d.appendChild(box);
    box.appendChild(el("h2","","Exit Mimo IPTV?"));
    box.appendChild(el("p","","You can come back any time from the TV home screen."));
    var row=el("div","crow");box.appendChild(row);
    var ex=el("button","btn f danger","Exit");ex.onclick=exitApp;row.appendChild(ex);
    var stay=el("button","btn f","Stay");stay.onclick=closeDialog;row.appendChild(stay);
    setTimeout(function(){ex.focus({preventScroll:true});},30);
  });
}
function closeDialog(){window.__navTok=(window.__navTok||0)+1;var d0=$("dialog");document.body.classList.remove("dlgopen");if(st.phoneTimer){clearInterval(st.phoneTimer);st.phoneTimer=0;try{luna("phoneStop",{},3000).catch(function(){});}catch(e){}}
  /* 0.9.78: a dialog can name where Back should go. The episode list uses it to
     return to the series page it was opened from, instead of dropping the viewer
     all the way out to the grid. */
  var hk=d0._onBack;if(hk&&!d0.classList.contains("hidden")){d0._onBack=null;hk();return;}
  var d=d0;d.classList.add("hidden");d.textContent="";restoreFocus();}
function field(d,label,id,type,val){d.appendChild(el("label","",label));var i=document.createElement("input");i.className="f";i.id=id;i.type=type||"text";i.value=val||"";i.autocapitalize="off";i.autocomplete="off";d.appendChild(i);return i;}
function passSync(){var i=$("f_pass");if(!i)return;var on=i.type==="text",els=document.querySelectorAll("[data-passtog]");for(var k=0;k<els.length;k++){els[k].textContent=els[k].getAttribute("data-passtog")==="long"?(on?"Hide password":"Show password"):(on?"Hide":"Show");}}
function passToggle(){var i=$("f_pass");if(!i)return;i.type=i.type==="password"?"text":"password";passSync();}
function passField(d,label,id,val){
  d.appendChild(el("label","",label));
  var wrap=el("div","passwrap");
  var i=document.createElement("input");i.className="f";i.id=id;i.type="password";i.value=val||"";i.autocapitalize="off";i.autocomplete="off";
  var t=el("button","btn f sm passbtn","Show");t.setAttribute("data-passtog","short");t.onclick=passToggle;
  wrap.appendChild(i);wrap.appendChild(t);d.appendChild(wrap);return i;
}
function btn(d,text,fn,primary){var b=el("button","btn f"+(primary?" primary":""),text);b.onclick=fn;d.appendChild(b);return b;}
function rowBtn(d,text,fn){var b=el("button","row2 f",text);b.onclick=fn;d.appendChild(b);return b;}

function sourcesDialog(){
  showDialog(function(d){
    d.appendChild(el("h2","","Sources"));
    var list=allSources();
    list.forEach(function(s){rowBtn(d,(s.id===Store.active()?"\u25B6 ":"")+s.name+"  ("+(s.kind==="m3u"?"M3U":s.kind==="free"?"Free":s.kind==="file"?"File":"Xtream")+")",function(){if(s.kind==="free"){Store.setActive("free");closeDialog();loadSource(FREE_SRC);}else sourceActions(s);});});
    btn(d,"Add source (playlist link, Xtream login or portal)",function(){addDialog("xtream");},true);
    btn(d,"Close",closeDialog);
    d.appendChild(el("p","note","Add only playlists and logins you are entitled to use. This app does not include or supply any channels. Poster art comes from your provider's data."));
  });
}
function sourceActions(s){
  showDialog(function(d){
    d.appendChild(el("h2","",s.name));
    btn(d,"Use this source",function(){Store.setActive(s.id);closeDialog();loadSource(s);},true);
    btn(d,"Remove",function(){Store.removeSource(s.id);closeDialog();var a=activeSource();if(a)loadSource(a);else{st.data={live:[],movies:[],series:[]};st.loaded=false;render();setStatus("No source");}});
    btn(d,"Back",sourcesDialog);
  });
}
function joinServer(server,port){
  server=(server||"").trim().replace(/\/+$/,"");port=(port||"").replace(/\D/g,"");
  if(!port)return server;
  var m=/^(https?:\/\/)?([^\/:]+)(:\d+)?(\/.*)?$/i.exec(server);
  if(!m||m[3])return server;
  return (m[1]||"")+m[2]+":"+port+(m[4]||"");
}
function testSubdl(key){
  var env=subEnv();env.key=key;
  return env.text("https://api.subdl.com/api/v1/subtitles?api_key="+encodeURIComponent(key)+"&film_name=Inception&type=movie&subs_per_page=1").then(function(t){
    var j;try{j=JSON.parse(t);}catch(e){return "SubDL answered, but not in the expected format: "+String(t).slice(0,80);}
    if(j.status===false)return "SubDL rejected the key: "+String(j.error||"unknown reason");
    return "Key works. SubDL answered normally.";
  },function(e){return "Could not reach SubDL: "+((e&&e.message)||"failed");});
}
function testTmdb(key){
  key=String(key||"").trim();
  if(!key)return Promise.resolve("No key saved yet.");
  return fetchT("https://api.themoviedb.org/3/movie/550?api_key="+encodeURIComponent(key)+"&language=en-US",12000).then(function(r){return r.json();}).then(function(j){
    if(j&&j.status_code)return "TMDB rejected the key: "+String(j.status_message||j.status_code);
    if(!j||!j.id)return "TMDB answered, but not in the expected format.";
    return "Key works. TMDB answered normally.";
  },function(e){return "Could not reach TMDB: "+((e&&e.message)||"failed");});
}
function savedDialog(title,line,key,tester){
  showDialog(function(d){
    d.classList.add("compact");d.appendChild(el("h2","",title));d.appendChild(el("p","note",line));
    var res=el("p","note","");
    if(key){var tb=btn(d,"Test the key now",function(){res.textContent=I18N.t("Testing...");(tester||testSubdl)(key).then(function(m){res.textContent=m;});},true);}
    btn(d,"OK",function(){closeDialog();var a=$("content");var f=document.querySelector("#content .f");if(f)f.focus({preventScroll:true});});
    d.appendChild(res);
  });
}
/* 0.9.65: server list as a text code. MIMO1. + base64 of a small JSON list. It carries logins, so the screens warn. */
function b64e(s){return btoa(unescape(encodeURIComponent(s))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
function b64d(s){s=String(s).replace(/-/g,"+").replace(/_/g,"/");while(s.length%4)s+="=";return decodeURIComponent(escape(atob(s)));}
function exportList(){return Store.sources().filter(function(s){return s.kind==="xtream"||s.kind==="m3u"||s.kind==="stalker";});}
function makeCode(){
  var out=exportList().map(function(s){var o={n:s.name||"",k:s.kind};if(s.kind==="m3u")o.u=s.url;else if(s.kind==="stalker"){o.p=s.portal;o.m=s.mac;}else{o.s=s.server;o.a=s.user;o.w=s.pass;}return o;});
  return out.length?"MIMO1."+b64e(JSON.stringify(out)):"";
}
function parseCode(txt){
  var t=String(txt||"").replace(/\s+/g,"");var i=t.indexOf("MIMO1.");if(i<0)throw new Error("That is not a Mimo server code. It starts with MIMO1.");
  var arr;try{arr=JSON.parse(b64d(t.slice(i+6)));}catch(e){throw new Error("The code is damaged or cut short. Copy it again, all of it.");}
  if(!arr||!arr.length)throw new Error("The code has no servers in it.");
  var res=[];
  arr.slice(0,30).forEach(function(o){
    if(!o||typeof o!=="object")return;var s={name:String(o.n||"Imported").slice(0,60),kind:o.k};
    if(o.k==="m3u"){if(!/^https?:\/\//i.test(o.u||""))return;s.url=String(o.u).slice(0,2000);}
    else if(o.k==="stalker"){if(!o.p||!o.m)return;s.portal=String(o.p).slice(0,500);s.mac=String(o.m).slice(0,40);}
    else if(o.k==="xtream"){if(!o.s||!o.a||!o.w)return;s.server=String(o.s).slice(0,500);s.user=String(o.a).slice(0,200);s.pass=String(o.w).slice(0,200);}
    else return;
    res.push(s);});
  if(!res.length)throw new Error("The code has no usable servers in it.");
  return res;
}
function sameSrc(a,b){return a.kind===b.kind&&(a.kind==="m3u"?a.url===b.url:a.kind==="stalker"?(a.portal===b.portal&&a.mac===b.mac):(a.server===b.server&&a.user===b.user));}
function importCode(txt){
  var list=parseCode(txt),all=Store.sources(),added=0,skipped=0,keep=Store.active(),n=0;
  list.forEach(function(s){
    if(all.some(function(x){return sameSrc(x,s);})){skipped++;return;}
    s.id="src"+Date.now()+"x"+(n++);all.push(s);added++;});
  Store.saveSources(all);
  if(keep&&all.some(function(x){return x.id===keep;}))Store.setActive(keep);else if(all.length)Store.setActive(all[0].id);
  return {added:added,skipped:skipped};
}
function shareDialog(){
  var code=makeCode();
  showDialog(function(d){
    d.classList.add("compact");
    d.appendChild(el("h2","","Share my servers"));
    if(!code){d.appendChild(el("p","note","There are no servers to share yet. Add an Xtream, playlist or Stalker account first."));btn(d,"Close",closeDialog,true);return;}
    d.appendChild(el("p","note","This code contains your logins. Anyone who has it can use your accounts. Share it only with people you trust, and remember most providers allow one stream per account."));
    var box=el("div","codebox",code);box.setAttribute("dir","ltr");d.appendChild(box);
    var qb=el("div","codeqr","");d.appendChild(qb);
    try{var q=qrcode(0,"L");q.addData(code);q.make();var img=document.createElement("img");img.className="qr";img.src=q.createDataURL(code.length>900?3:code.length>450?4:5,8);qb.appendChild(img);d.appendChild(el("p","ssub","Scan the picture with a phone to read the code, then copy it. On another device use Add account > Import servers from a code."));}catch(e){d.appendChild(el("p","ssub","The code is too long for a picture. Read it from the box above."));}
    btn(d,"Close",closeDialog,true);
  });
}
function importDialog(pre){
  showDialog(function(d){
    d.classList.add("compact");
    d.appendChild(el("h2","","Import servers from a code"));
    d.appendChild(el("p","note","Paste a code that starts with MIMO1. It adds the servers in it. Servers you already have are skipped."));
    field(d,"Server code","f_code","text",pre||"");
    var msg=el("p","note","");d.appendChild(msg);
    var row=el("div","acts");d.appendChild(row);
    btn(row,"Import",function(){
      try{var r=importCode(($("f_code")||{}).value);
        closeDialog();var a=activeSource();
        savedDialog("Servers imported",r.added+" added"+(r.skipped?", "+r.skipped+" already there":"")+". Open Settings > Accounts and press Use this on the one you want.");
        if(!a&&Store.sources()[0]){loadSource(Store.sources()[0]);}
        if(st.secNow==="accounts"||st.secNow==="add"){try{settingsPane(st.secNow,document.querySelector(".spane")||document.body);}catch(e){}}
      }catch(e){msg.textContent=I18N.t(e.message||"Could not read that code.");}
    },true);
    if(svcOK())btn(row,"Fill from phone (QR)",function(){phoneDialog("key",function(k){importDialog(String(k||"").trim());},"Server code");});
    btn(row,"Cancel",closeDialog);
  });
}
function selfNote(parent,r){if(r&&r.selfTest===false){parent.appendChild(el("p","note",I18N.t("Warning: the TV could not reach its own helper page (")+(r.selfWhy||"blocked")+I18N.t("). The phone will not reach it either. Type the details on the TV instead.")));}}
/* 0.9.142: the QR sign-in. The TV shows a four digit code beside the QR and the
   phone has to type it, so a photographed code is not enough: whoever pairs is
   looking at this TV. The phone pastes the provider login, the TV tests it
   against the provider, saves it and loads the library with no remote press. */
function tvLabel(){
  var p=Store.prefs(),l=p.tvLabel;
  if(!l){var a="23456789ABCDEFGHJKLMNPQRSTUVWXYZ",t="";for(var i=0;i<4;i++)t+=a.charAt(Math.floor(Math.random()*a.length));l=t;Store.setPref("tvLabel",t);}
  return "Mimo IPTV "+l;
}
function pairSignIn(d,pr,state){
  var s;
  if(d&&d.kind==="m3u")s={name:d.name||"My playlist",kind:"m3u",url:d.url};
  else s={name:(d&&d.name)||"My provider",kind:"xtream",server:joinServer((d&&d.server)||"",""),user:(d&&d.user)||"",pass:(d&&d.pass)||""};
  var report=function(ok,detail){
    luna("phoneReport",{token:pr.token,code:pr.code,ok:ok?1:0,detail:String(detail||"").slice(0,280),channels:""},8000).catch(function(){});
  };
  var finish=function(ok,detail){
    report(ok,detail);
    if(!ok){if(state)state.textContent=detail||I18N.t("The provider did not accept that login.");return;}
    Store.addSource(s);closeDialog();loadSource(s);
  };
  if(s.kind==="m3u"){finish(true,I18N.t("Playlist saved on the TV."));return;}
  if(state)state.textContent=I18N.t("Testing the login with your provider...");
  loadXtream(s,true).then(function(r){
    if(r&&r.info){
      var ui=r.info.user_info||{},bits=[];
      if(ui.status)bits.push(I18N.t("Account status")+": "+ui.status);
      if(ui.exp_date&&+ui.exp_date>0)bits.push(I18N.t("expires")+" "+fmtDate(ui.exp_date));
      finish(true,bits.join(", ")||I18N.t("Signed in."));
    }else finish(false,I18N.t("The provider did not accept that login."));
  },function(e){finish(false,String((e&&e.message)||I18N.t("Login failed")).slice(0,200));});
}
/* 0.9.257: a Stalker portal arrives from the phone the same way a login does.
   The TV is the only side that can test it, because only the TV reaches the
   portal, so it tests first and only then saves, and tells the phone what
   happened either way. */
function pairStalker(d,pr,state){
  var mac=String((d&&d.mac)||"").toUpperCase().replace(/[^0-9A-F]/g,"");
  if(mac.length===12)mac=mac.replace(/(..)(?!$)/g,"$1:");
  var s={name:(d&&d.name)||"My portal",kind:"stalker",portal:Stalker.withScheme((d&&d.portal)||""),mac:mac};
  var report=function(ok,detail){
    luna("phoneReport",{token:pr.token,code:pr.code,ok:ok?1:0,detail:String(detail||"").slice(0,280),channels:""},8000).catch(function(){});
  };
  if(!s.portal||!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(s.mac)){
    var bad=I18N.t("That portal address or MAC is not valid. Check both and send again.");
    report(false,bad);if(state)state.textContent=bad;return;
  }
  if(state)state.textContent=I18N.t("Testing the portal from this TV...");
  Stalker.load(s).then(function(r){
    var n=(r&&r.items&&r.items.length)||0;
    report(true,I18N.t("Portal added")+(n?("  \u00b7  "+n+" "+(n===1?I18N.t("channel"):I18N.t("channels"))):""));
    Store.addSource(s);closeDialog();loadSource(s);
  },function(e){
    var m=String((e&&e.message)||I18N.t("The portal did not answer.")).slice(0,200);
    report(false,m);if(state)state.textContent=m;
  });
}
function phoneDialog(mode,onkey,label,startTab){
  showDialog(function(d){
    d.classList.add("compact");
    /* 0.9.257: "pair" is the sign-in and the portal in one page, so one scan
       can do either; "login" stays for the callers that only sign in. */
    var login=(mode==="login"||mode==="pair");
    if(login)d.classList.add("pairmode");
    var wrap=d;
    if(login){wrap=el("div","pairwrap","");d.appendChild(wrap);}
    wrap.appendChild(el("h2","",login?I18N.t("Sign in from your phone"):(mode==="key"?"Send "+(label||"text")+" from your phone":"Type from your phone")));
    var msg=el("p","note","Starting...");wrap.appendChild(msg);
    var acts=el("div","pairacts","");
    var cancel=btn(acts,"Cancel",function(){closeDialog();});
    if(!svcOK()){msg.textContent=I18N.t("This needs the Mimo helper service, which is not available in this install. Type the details here instead.");return;}
    luna("phoneStart",{mode:mode,label:login?tvLabel():(label||""),start:startTab||""},12000).then(function(r){
      msg.textContent="";
      var box=el("div","phonebox","");wrap.appendChild(box);wrap.appendChild(acts);
      var img=document.createElement("img");img.className="qr";
      try{var q=qrcode(0,"M");q.addData(r.url);q.make();img.src=q.createDataURL(8,16);}catch(e){}
      box.appendChild(img);
      var right=el("div",login?"pairright":"qrtext","");box.appendChild(right);
      var state=null;
      if(login){
        right.appendChild(el("p","pairtv",I18N.t("This TV")+": "+(r.tv||tvLabel())));
        var cd=el("div","paircode",String(r.code||"").split("").join(" "));cd.setAttribute("dir","ltr");right.appendChild(cd);
        [I18N.t("Scan the code with your phone camera."),I18N.t("Type the 4 digits shown here on your phone."),I18N.t("Paste the login your provider sent you. The TV signs in by itself.")].forEach(function(sx,i){
          var p=el("p","pairstep","");p.appendChild(el("b","pnum",String(i+1)));p.appendChild(document.createTextNode(sx));right.appendChild(p);
        });
        var uu=el("p","pairurl",r.url.replace(/\?t=.*/,""));uu.setAttribute("dir","ltr");right.appendChild(uu);
        right.appendChild(el("p","pairhint",I18N.t("(private code in the QR)")));
        state=el("p","pairwait",I18N.t("Waiting for your phone..."));
        right.appendChild(state);
      }else{
        right.appendChild(el("p","","1. Connect your phone to the same Wi-Fi as this TV."));
        right.appendChild(el("p","","2. Scan the code (or open the address below)."));
        right.appendChild(el("p","",mode==="key"?"3. Paste it and press Send to TV.":"3. Fill in the form and press Send to TV."));
        right.appendChild(el("p","qrurl",r.url.replace(/\?t=.*/,"")+"  "+I18N.t("(private code in the QR)")));
      }
      selfNote(wrap,r);
      /* 0.9.257: a phone on another network never reaches this page, and the
         screen would sit on "Waiting" for ever. After 45 seconds say what to
         check, without closing anything: the code stays good for 10 minutes. */
      var idle=setTimeout(function(){
        if(!st.phoneTimer)return;
        var l2=document.getElementById("pairidle");
        if(!l2&&state&&state.parentNode){l2=el("p","note","");l2.id="pairidle";state.parentNode.insertBefore(l2,state.nextSibling);}
        if(l2)l2.textContent=I18N.t("Nothing has arrived yet. The phone has to be on the same Wi-Fi as this TV, and the code above has to be typed on it.");
      },45000);
      st.phoneTimer=setInterval(function(){
        luna("phonePoll",{token:r.token},8000).then(function(x){
          if(x.locked){clearInterval(st.phoneTimer);st.phoneTimer=0;if(state)state.textContent=I18N.t("Pairing closed after five wrong codes. Open it again on the TV.");return;}
          if(x.expired){clearInterval(st.phoneTimer);st.phoneTimer=0;msg.textContent=I18N.t("Expired. Close and try again.");return;}
          if(!x.done)return;
          clearInterval(st.phoneTimer);st.phoneTimer=0;clearTimeout(idle);
          if(login){
            if(x.data&&x.data.kind==="stalker")pairStalker(x.data,r,state);
            else pairSignIn(x.data,r,state);
            return;
          }
          if(mode==="key"){var got=(x.data&&x.data.key)||"";if(!got){msg.textContent=I18N.t("The phone sent an empty answer. Close this and try again.");return;}closeDialog();if(onkey)onkey(got);return;}
          var dd=x.data,src={name:dd.name||I18N.t("My provider"),kind:"xtream",server:joinServer(dd.server,dd.port),user:dd.user,pass:dd.pass};
          closeDialog();st.pendingX=src;addDialog("xtream");
        st.pollFail=0;}).catch(function(e){st.pollFail=(st.pollFail||0)+1;if(st.pollFail>=3){var pe=document.getElementById("phoneerr");if(!pe){pe=el("p","note","");pe.id="phoneerr";wrap.appendChild(pe);}pe.textContent=I18N.t("The helper on the TV is not answering (")+((e&&e.message)||"error")+"). Close this and try again.";}});
      },2000);
    },function(e){msg.textContent=SVCDEAD?I18N.t("Phone entry is not installed on this TV (its helper service is missing). Install the latest .ipk, or type the details on the TV."):I18N.t("Could not start: ")+((e&&e.message)||"helper failed")+". Type the details on the TV instead.";});
  });
}
function addDialog(kind,edit){
  if(kind==="file")return fileDialog(edit);
  showDialog(function(d){
    d.classList.add("compact");
    d.appendChild(el("h2","",edit?"Edit account":"Add source"));
    var sw=el("div","switch");
    var bm=el("button","btn f"+(kind==="m3u"?" primary":""),"Playlist link (M3U)");bm.onclick=function(){addDialog("m3u",edit&&edit.kind==="m3u"?edit:null);};
    var bx=el("button","btn f"+(kind==="xtream"?" primary":""),"Xtream login (server, username, password)");bx.onclick=function(){addDialog("xtream",edit&&edit.kind==="xtream"?edit:null);};
    var bs=el("button","btn f"+(kind==="stalker"?" primary":""),"Stalker portal (portal URL + MAC)");bs.onclick=function(){addDialog("stalker",edit&&edit.kind==="stalker"?edit:null);};
    sw.appendChild(bm);sw.appendChild(bx);sw.appendChild(bs);d.appendChild(sw);
    var ev=edit||(kind==="xtream"&&st.pendingX)||{},sv=ev.server||"",pt="",mm=/^((?:https?:\/\/)?[^\/:]+)(?::(\d+))?(\/.*)?$/i.exec(sv);
    if(mm){sv=mm[1]+(mm[3]||"");pt=mm[2]||"";}
    field(d,"Name","f_name","text",ev.name||(kind==="m3u"?"My playlist":"My provider"));
    if(!edit)st.pendingX=null;
    if(kind==="m3u"){field(d,"Playlist link (http...)","f_url","url",ev.url||st.pendingUrl||"");st.pendingUrl="";}
    else if(kind==="stalker"){field(d,"Portal address (http://host:port/c)","f_portal","url",ev.portal||"");field(d,"MAC address (as registered with your provider)","f_mac","text",ev.mac||"");}
    else{field(d,"Server (host or http://host)","f_server","url",sv);field(d,"Port (optional, e.g. 8080)","f_port","text",pt);field(d,"Username","f_user","text",ev.user||"");passField(d,"Password","f_pass",ev.pass||"");}
    var row=el("div","acts");
    btn(row,edit?"Save changes":"Save and load",function(){
      var g=function(i){return ($(i)&&$(i).value||"").trim();};
      var s={name:g("f_name")||"Source",kind:kind};
      if(kind==="m3u"){s.url=g("f_url");if(!/^https?:\/\//i.test(s.url)){setStatus("Enter a link starting with http:// or https://");return;}}
      else if(kind==="stalker"){s.portal=Stalker.withScheme(g("f_portal"));s.mac=g("f_mac").toUpperCase();if(!s.portal){setStatus("Enter the portal address first.");return;}if(!/^([0-9A-F]{2}[:-]){5}[0-9A-F]{2}$/.test(s.mac)){setStatus("That MAC address does not look right. It looks like 00:1A:79:12:34:56.");return;}}
      else{s.server=joinServer(g("f_server"),g("f_port"));s.user=g("f_user");s.pass=g("f_pass");if(!s.server||!s.user||!s.pass){setStatus("Server, username and password are all needed.");return;}}
      if(edit){var all=Store.sources();all.forEach(function(x){if(x.id===edit.id){for(var k in s)x[k]=s[k];s=x;}});Store.saveSources(all);Store.setActive(edit.id);}
      else Store.addSource(s);
      closeDialog();loadSource(s);
    },true);
    if(kind==="stalker"&&!edit&&svcOK()){
      btn(row,"Add from phone (QR)",function(){phoneDialog("pair",null,null,"stalker");});
    }
    if(kind==="xtream"){
      var pb=btn(row,"Show password",passToggle);pb.setAttribute("data-passtog","long");
      btn(row,"Test connection",function(){
        var g=function(i){return ($(i)&&$(i).value||"").trim();},t={server:joinServer(g("f_server"),g("f_port")),user:g("f_user"),pass:g("f_pass")};
        if(!t.server||!t.user||!t.pass){tmsg.textContent=I18N.t("Fill in server, username and password first.");return;}
        /* 0.9.252: on an https page an http address is refused by the browser
           before it leaves. Say that instead of waiting for a reply that cannot
           come, and say it for the whole app, because the same rule blocks the
           player and the provider's logos. */
        if(location.protocol==="https:"&&/^http:\/\//i.test(t.server)){
          tmsg.textContent=I18N.t("This page is served over https and your provider answers only over http, so the browser refuses the request before it leaves. It is not a wrong address and not a rejected login: the same rule also blocks the player and the channel logos. Use the TV, Windows or Android app, or open a copy of this page over http.");
          return;
        }
        tmsg.textContent=I18N.t("Testing... (about 10 to 30 seconds)");
        loadXtream(t,true).then(function(r){
          if(r&&r.info){var ui=r.info.user_info,x="Login OK at "+r.base+".  Status "+(ui.status||"?")+(ui.exp_date&&+ui.exp_date>0?", expires "+fmtDate(ui.exp_date):"")+", connections "+(ui.active_cons!=null?ui.active_cons:"?")+"/"+(ui.max_connections!=null?ui.max_connections:"?")+".";tmsg.textContent=x;}
          else tmsg.textContent=I18N.t("No login reply. User \"")+t.user+"\" (upper/lower case matters), password "+t.pass.length+" chars. Press Save and load for the full list of what was tried.";
        },function(e){tmsg.textContent=String((e&&e.message)||"failed").slice(0,420);});
      });
      if(svcOK())btn(row,I18N.t("Sign in from your phone (QR)"),function(){phoneDialog("pair");});
    } else if(kind==="m3u"&&svcOK())btn(row,"Type link from phone (QR)",function(){phoneDialog("key",function(u){st.pendingUrl=u.trim();addDialog("m3u",edit);},"Playlist link");});
    btn(row,"Cancel",closeDialog);
    d.appendChild(row);
    if(kind==="m3u"&&hasFilePicker()){
      var frow=el("div","acts");
      btn(frow,"Choose a playlist file from this device",function(){
        var nm=((($("f_name")&&$("f_name").value)||"")).replace(/^\s+|\s+$/g,"");
        if(nm==="My playlist")nm="";
        importPlaylistFile(nm);
      });
      d.appendChild(frow);
    }
    var tmsg=el("p","note","");d.appendChild(tmsg);
    /* Everything above is appended straight into the overlay. Wrapping it in one
       column keeps the form centred, stops the fields overflowing to the right
       and lets the tab row wrap, without touching any of the handlers. */
    var wrapEl=el("div","dform");
    while(d.firstChild)wrapEl.appendChild(d.firstChild);
    d.appendChild(wrapEl);
    var first=d.querySelector("input");if(first)first.focus({preventScroll:true});
  });
}
function fileDialog(src){
  src=src||{};
  showDialog(function(d){
    d.classList.add("compact");
    d.appendChild(el("h2","","Playlist file"));
    var nm=field(d,"Name","f_name","text",src.name||"My playlist");
    d.appendChild(el("p","note","File: "+(src.fileName||"playlist.m3u")+(src.fileSize?"  ("+Math.max(1,Math.round(src.fileSize/1024))+" KB)":"")));
    var row=el("div","acts");
    btn(row,"Choose a different file",function(){
      var v=((($("f_name")&&$("f_name").value)||"")).replace(/^\s+|\s+$/g,"");
      closeDialog();importPlaylistFile(v,src);
    });
    btn(row,"Save name",function(){
      var v=((($("f_name")&&$("f_name").value)||"")).replace(/^\s+|\s+$/g,"")||src.name||"My playlist";
      var all=Store.sources();all.forEach(function(x){if(x.id===src.id)x.name=v;});Store.saveSources(all);
      closeDialog();render();setStatus("Name saved.");
    },true);
    btn(row,"Cancel",closeDialog);
    d.appendChild(row);
    var first=d.querySelector("input");if(first)first.focus({preventScroll:true});
  });
}
function searchDialog(){
  showDialog(function(d){
    d.appendChild(el("h2","","Search"));
    var i=field(d,"Title or channel name","f_q","text",st.query);
    var go=function(){st.query=i.value.trim();st.tab="search";closeDialog();render();var f=document.querySelector("#content .card");if(f)f.focus({preventScroll:true});};
    i.onkeydown=function(e){if(e.keyCode===K.ENTER){e.preventDefault();setTimeout(go,50);}};
    btn(d,"Search",go,true);btn(d,"Cancel",closeDialog);
  });
}
function fmtDur(x){
  x=String(x||"").trim();
  var sec=null,m=/^(\d+):(\d+)(?::(\d+))?$/.exec(x);
  if(m){sec=(m[3]!==undefined)?(+m[1]*3600+(+m[2])*60+(+m[3])):(+m[1]*60+(+m[2]));}
  else if(/^\d+$/.test(x)){var n=+x;sec=(n>300?n:n*60);}
  else return x;
  var h=Math.floor(sec/3600),mi=Math.round(sec%3600/60);
  if(isAR()){
    if(h>0&&mi>0)return arCount(h,"hour")+" و"+arCount(mi,"minute");
    if(h>0)return arCount(h,"hour");
    return arCount(mi,"minute");
  }
  return h>0?h+"h "+mi+"m":mi+" min";
}
/* 0.9.32: many providers only send "Episode 1" style names. When that happens
   we look up the real episode titles once per series from TVMaze (free, no
   key) and cache them on the TV; with no confident match the row falls back
   to "<Series name> - S1 E01". */
function normShowName(s){s=String(s||"").toLowerCase();try{s=s.normalize("NFD").replace(/[\u0300-\u036f]/g,"");}catch(e){}return s.replace(/\([^)]*\)/g," ").replace(/[^\w\u0600-\u06FF]+/g," ").replace(/\s+/g," ").replace(/^ | $/g,"");}
function cleanSummary(h){
  var s=String(h||"").replace(/<[^>]*>/g," ").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#0?39;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/\s+/g," ").replace(/^ | $/g,"");
  if(s.length>260)s=s.slice(0,257).replace(/[ ,;:.\-]*$/,"")+"\u2026";
  return s;
}
function tvmazeBase(){return window.__tvmazeBase||"https://api.tvmaze.com";}
/* 0.9.78: one free lookup per series fills the three things the provider leaves
   empty: the real episode name, a plot line and a still for each episode. TVMaze
   needs no key and no account. The answer is cached on the TV for a week, so a
   series is asked once and the list opens instantly after that. */
/* 0.9.121: many panels send no series cover at all, and then the poster frame
   was empty. TVMaze already answers the same free lookup that fills the episode
   titles and stills, and it carries the show's own poster, so the series page
   asks it for one instead of leaving the column blank. */
function seriesPoster(it,cb){
  if(!it)return cb("");
  if(it.logo)return cb(it.logo);
  if(typeof lookupEpData!=="function")return cb("");
  try{lookupEpData(it.name,function(map){cb((map&&map.__show)||"");});}catch(e){cb("");}
}
function lookupEpData(showName,done){
  /* 0.9.113: a miss used to be kept for a whole day, so one failed lookup (a
     rate limit, a dropped connection) left a series without titles, plots and
     stills until the next day, and the same series looked different the second
     time it was opened. A miss is now kept for ten minutes only, and the key is
     bumped so the old day-long misses on his device are dropped. */
  var KEY="mimo.epttl.v3",cache={};try{cache=JSON.parse(localStorage.getItem(KEY)||"{}")||{};}catch(e){}
  var q=normShowName(showName),hit=q&&cache[q],now=Date.now();
  if(hit&&(now-hit.ts<(hit.map?7*864e5:6e5))){done(hit.map||null);return;}
  if(!q){done(null);return;}
  var save=function(map){cache[q]={ts:now,map:map};try{var ks=Object.keys(cache);if(ks.length>40){ks.sort(function(a,b){return (cache[a].ts||0)-(cache[b].ts||0);});for(var i=0;i<ks.length-40;i++)delete cache[ks[i]];}localStorage.setItem(KEY,JSON.stringify(cache));}catch(e){}};
  fetchT(tvmazeBase()+"/search/shows?q="+encodeURIComponent(showName),12000).then(function(r){return r.json();}).then(function(list){
    var show=null;
    if(list&&list.length){
      for(var i=0;i<list.length;i++){var nm=normShowName(list[i]&&list[i].show&&list[i].show.name);if(nm&&(nm===q||nm.indexOf(q)>=0||q.indexOf(nm)>=0)){show=list[i].show;break;}}
      if(!show&&list.length===1)show=list[0].show;
    }
    if(!show||!show.id){save(null);done(null);return;}
    return fetchT(tvmazeBase()+"/shows/"+show.id+"/episodes",12000).then(function(r){return r.json();}).then(function(eps){
      var map={};(eps||[]).forEach(function(x){
        if(!x||x.season==null||x.number==null)return;
        var o={};
        if(x.name&&!/^\s*(episode|ep)\s*\d+\s*$/i.test(x.name))o.n=x.name;
        var sm=cleanSummary(x.summary);if(sm)o.s=sm;
        if(x.image&&(x.image.medium||x.image.original))o.i=x.image.original||x.image.medium;
        if(o.n||o.s||o.i)map[x.season+"x"+x.number]=o;
      });
      var sh=(show.image&&(show.image.original||show.image.medium))||"";
      if(sh)map.__show=sh;
      var has=Object.keys(map).length>0;save(has?map:null);done(has?map:null);
    });
  }).catch(function(){done(null);});
}
/* 0.9.102: the other half of the episode metadata. TVMaze only has English, so
   when the page is in Arabic the same lookup goes to TMDB with language=ar and
   is cached per show, season and language for a week. A miss is remembered too,
   so a series with no Arabic entry is not asked again on every open. */
function tmdbSeasonLang(showName,season,cb){
  if(!tmdbKey()){cb(null);return;}
  var lang=isAR()?"ar-SA":"en-US";
  /* 0.9.113: same rule as the English cache - a miss is kept for half an hour,
     not a week, so a failed lookup does not leave a season empty. */
  var KEY="mimo.tmlang.v2",cache={};try{cache=JSON.parse(localStorage.getItem(KEY)||"{}")||{};}catch(e){}
  var ck=lang+"|"+normShowName(showName)+"|s"+season,hit=cache[ck],now=Date.now();
  if(hit&&(now-hit.ts<(hit.map?7*864e5:18e5))){cb(hit.map||null);return;}
  var save=function(map){cache[ck]={ts:now,map:map};try{var ks=Object.keys(cache);if(ks.length>60){ks.sort(function(a,b){return (cache[a].ts||0)-(cache[b].ts||0);});for(var i=0;i<ks.length-60;i++)delete cache[ks[i]];}localStorage.setItem(KEY,JSON.stringify(cache));}catch(e){}};
  var flat=function(v){return String(v||"").replace(/\s+/g," ").replace(/^ | $/g,"");};
  tmdbGet("/search/tv",{query:showName,language:lang}).then(function(j){
    var r=(j&&j.results)||[],show=null,q=normShowName(showName),i;
    for(i=0;i<r.length;i++){if(normShowName(r[i]&&r[i].name)===q){show=r[i];break;}}
    if(!show&&r.length)show=r[0];
    if(!show||!show.id){save(null);cb(null);return;}
    return tmdbGet("/tv/"+show.id+"/season/"+season,{language:lang}).then(function(sj){
      var map={};((sj&&sj.episodes)||[]).forEach(function(x){
        if(!x||x.episode_number==null)return;
        var o={},ov=flat(x.overview);
        if(ov)o.s=ov.slice(0,260);
        if(x.runtime)o.r=x.runtime;
        if(o.s||o.r)map[x.episode_number]=o;
      });
      return tmdbGet("/tv/"+show.id,{language:lang}).then(function(dj){
        var sv=flat(dj&&dj.overview);if(sv)map.__show=sv.slice(0,300);
        var has=Object.keys(map).length>0;save(has?map:null);cb(has?map:null);
      },function(){var has=Object.keys(map).length>0;save(has?map:null);cb(has?map:null);});
    });
  }).catch(function(){cb(null);});
}
function epFallbackTitle(seriesName,e){var t=seriesName+" - S"+e.season+" E"+(e.ep<10?"0":"")+e.ep;return t;}
/* 0.9.82: the page a series opens on, the one in the second photo he sent: the
   title and one line of facts at the left, the current episode under it with
   three actions, and the episode's still filling the right of the frame.
   More Episodes opens the season rail; Play starts the episode right here. */
/* 0.9.107: the series page carries the whole show on one screen - backdrop,
   title, facts, description, Resume, then the season chips and the episode
   list itself, the way the reference app he pointed at does it. Mimo's own
   look and colours, nothing borrowed but the shape. */
/* a provider sends an episode length as seconds, as mm:ss, or as hh:mm:ss */
function epDurTxt(e){
  var d=String((e&&e.dur)||"").replace(/\s+/g,"");
  if(!d)return "";
  var hh=0,mm=0;
  if(/^\d+$/.test(d)){var sec=+d;if(sec<60)return "";mm=Math.round(sec/60);}
  else{
    var m=/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/.exec(d);
    if(!m)return d;
    if(m[3]){hh=+m[1];mm=+m[2];}else{mm=+m[1];}
  }
  if(hh>0)return hh+"h "+(mm<10?"0":"")+mm+"m";
  if(mm>=60){return Math.floor(mm/60)+"h "+(mm%60<10?"0":"")+(mm%60)+"m";}
  return mm+"m";
}
/* 0.9.167: the same series was asked for twice on the way in - once for its page
   and again for the episode list - so a slow provider made him wait for the same
   answer twice. One request per series is shared, and kept for two minutes. */
var SINFO={};
/* 0.9.236: a support line for a series page that comes back with nothing. It says
   what the panel actually sent, in structure only, never the values: which keys the
   answer has, whether episodes is missing, an array or an object and how many
   seasons it claims. Behind ?epsdebug=1, so nothing shows on a normal screen. */
function epsDebugOn(){try{return /[?&]epsdebug=1(&|$)/.test(String(location.search||""));}catch(e){return false;}}
function epsDebugText(info,err){
  try{
    if(err)return "epsdebug: request failed: "+String(err.message||err).slice(0,120);
    var keys=[];if(info&&typeof info==="object")keys=Object.keys(info);
    var e=info&&info.episodes,es="missing";
    if(e)es=Object.prototype.toString.call(e)==="[object Array]"?("array["+e.length+"]"):("object{"+Object.keys(e).join(",")+"}");
    var sc="missing";
    if(info&&info.seasons)sc=Object.prototype.toString.call(info.seasons)==="[object Array]"?("array["+info.seasons.length+"]"):"object";
    var auth="";
    if(info&&info.user_info&&info.user_info.auth!==undefined)auth=" auth="+info.user_info.auth;
    return "epsdebug: keys="+(keys.join(",")||"none")+"  episodes="+es+"  seasons="+sc+auth;
  }catch(e){return "epsdebug: the answer could not be read";}
}
window.__epsDebug=epsDebugText;window.__epsDebugOn=epsDebugOn;
function seriesInfoP(src,sid){
  var k=String(sid),e=SINFO[k],now=Date.now();
  if(e&&(e.p||now-e.t<120000))return e.p||Promise.resolve(e.v);
  var p=fetchT(Parse.xtreamApi(src,"get_series_info","&series_id="+encodeURIComponent(sid))).then(function(r){return r.json();}).then(function(info){
    SINFO[k]={t:Date.now(),v:info};return info;});
  SINFO[k]={t:now,p:p};
  p.catch(function(){delete SINFO[k];});
  return p;
}
function seriesPage(it,restore){
  hydrate(it);
  var src=activeSource();setStatus("Loading episodes...");
  seriesInfoP(src,it.seriesId).then(function(info){
    var eps=Parse.mapEpisodes(src,info,it.seriesId);setStatus(st.hint);
    var ii=(info&&info.info)||{};
    eps.forEach(function(e){e.show=it.name;if(!e.logo)e.logo=it.logo||"";e.seriesArt=it.logo||it.backdrop||"";e.tmdb=ii.tmdb||ii.tmdb_id||it.tmdb||"";e.imdb=ii.imdb_id||it.imdb||"";});
    var seasons=[];eps.forEach(function(e){if(seasons.indexOf(e.season)<0)seasons.push(e.season);});
    var contIdx=0;
    (function(){var best=-1,bt=0;eps.forEach(function(e,i){var t=Store.lastSeen(e),pr=Store.progressOf(e),f=(pr&&pr.dur>0)?pr.pos/pr.dur:0;if(t&&(Store.watched(e)===true||f>0.01)&&t>bt){bt=t;best=i;}});
      if(best>=0){var pr2=Store.progressOf(eps[best]),f2=(pr2&&pr2.dur>0)?pr2.pos/pr2.dur:0;contIdx=(Store.watched(eps[best])===true||f2>0.99)?Math.min(best+1,eps.length-1):best;}})();
    var e0=eps[contIdx]||eps[0]||{};
    var started=!!(Store.progressOf(e0)&&Store.progressOf(e0).pos>10);
    var ini=(String(it.name||"").replace(/[^0-9A-Za-z\u0600-\u06FF]+/g," ").replace(/^\s+/,"").charAt(0)||"").toUpperCase();
    var curSeason=(seasons.indexOf(e0.season)>=0)?e0.season:(seasons[0]||1);
    /* 0.9.152: coming back from an episode returns to this page, on the season
       and at the offset he left it, instead of guessing another screen */
    if(restore&&restore.season!=null&&seasons.indexOf(restore.season)>=0)curSeason=restore.season;
    var rowEls={},chipEls={},listBox=null,scap=null,moreS=null,paintMoreS=null;
    /* 0.9.110: rows without a still ask TMDB one at a time, in order, so a
       24-episode season does not fire 24 lookups at once. The series poster
       already fills the box while the still loads. */
    var stillQ=[],stillBusy=false;
    function pumpStills(){
      if(stillBusy||!stillQ.length)return;
      stillBusy=true;
      var j=stillQ.shift();
      tmdbEpStill(j.it,j.sn,j.ep,function(u){
        stillBusy=false;
        if(u&&j.th.parentNode)artChain(j.th,[u,j.it.logo,j.it.backdrop],{initial:"S"+j.sn});
        pumpStills();
      });
    }
    function drawList(season){
      if(!listBox)return;
      listBox.textContent="";
      if(!eps.length){
        /* a panel can return a series with no episodes at all: say so instead of
           leaving an empty black column under the season chips */
        /* 0.9.237: the panel can answer a series page in three ways that all used to
           read "no episodes on this provider": it has no episode data for the series,
           it refused the request outright (an expired account or a connection limit
           comes back as user_info auth 0), or the series really is empty. The first
           and the third are the provider's business; the refusal is not, and saying
           "no episodes" there sends him looking in the wrong place. */
        var refused=!!(info&&info.user_info&&(info.user_info.auth===0||info.user_info.auth==="0"));
        listBox.appendChild(el("div","sepdur",I18N.t(refused
          ?"The provider refused this series. The account may be expired or at its connection limit."
          :"This series has no episodes on this provider.")));
        if(epsDebugOn())listBox.appendChild(el("div","sepdur",epsDebugText(info)));
        return;
      }
      var cntSeason=0;eps.forEach(function(e){if(e.season===season)cntSeason++;});
      if(scap){
        scap.textContent="";
        scap.appendChild(el("span","sepcapS",I18N.t("Season")+" "+season));
        scap.appendChild(el("span","sepcapD"," \u00B7 "));
        scap.appendChild(el("span","sepcapN",countTxt(cntSeason,"episode","episodes","episode")));
        var descN=0;eps.forEach(function(e){if(e.season===season&&langClean(e.plot))descN++;});
        if(descN<cntSeason){
          var dline=el("div","sepdesccap","");
          dline.appendChild(el("span","sepdescL",I18N.t("With a description")));
          var dn=el("span","sepdescN","  "+descN+" / "+cntSeason);dn.setAttribute("dir","ltr");dline.appendChild(dn);
          scap.appendChild(dline);
        }
      }
      eps.forEach(function(e,i){
        if(e.season!==season)return;
        var pl0=langClean(e.plot);
        /* 0.9.150: the row says how far into the episode he is, the same way the
           list after Back does. The row keeps its fixed height: the bar sits on
           the picture and the words share the line the length already uses. */
        var pr0=Store.progressOf(e),w0=Store.watched(e)===true;
        var f0=(pr0&&pr0.dur>0&&pr0.pos>0)?pr0.pos/pr0.dur:0;
        var pct0=(f0>0.001)?Math.max(1,Math.min(100,Math.round(f0*100))):0;
        var row=el("button","seprow f"+(i===contIdx?" nextup":"")+(pl0?"":" compact")+(w0?" seen":""));
        var th=el("div","septh");
        /* 0.9.110: a panel often sends no still for an episode. Showing the
           series poster beats a grey box with the season number in it, and the
           placeholder stays for the case where the series has no art either. */
        artChain(th,[e.thumb,it.logo,it.backdrop],{initial:"S"+e.season});
        if(!e.thumb&&tmdbKey())stillQ.push({it:it,sn:e.season,ep:e.ep,th:th});
        /* 0.9.113: the number sits on the picture, as in the reference */
        th.appendChild(el("span","epbadge","S"+e.season+": E"+(e.ep<10?"0":"")+e.ep));
        if(w0)th.appendChild(el("span","septick","\u2713"));
        else if(pct0){var pb0=el("div","epbar2"),pi0=el("div","");pi0.style.width=pct0+"%";pb0.appendChild(pi0);th.appendChild(pb0);}
        row.appendChild(th);
        var tx=el("div","septx");
        var line=el("div","sepline");
        var stt=el("span","septtl",e.epName||(I18N.t("Episode")+" "+(e.ep||1)));stt.setAttribute("dir","auto");line.appendChild(stt);
        if(i===contIdx)line.appendChild(el("span","sepnext",I18N.t("Next up")));
        tx.appendChild(line);
        /* 0.9.113: the reference gives an episode with a description a bigger
           picture and a longer text, and keeps the ones without one compact
           under a plain "No description" line. */
        var durTxt=epDurTxt(e);
        if(w0)durTxt=(durTxt?durTxt+" \u00B7 ":"")+I18N.t("Watched");
        else if(pct0&&pr0)durTxt=(durTxt?durTxt+" \u00B7 ":"")+minsLabel({pos:pr0.pos,dur:pr0.dur},"");
        if(pl0){
          var pd=el("div","sepplot",pl0);pd.setAttribute("dir","auto");tx.appendChild(pd);
          if(durTxt)tx.appendChild(el("div","sepdl",durTxt));
        }else{
          /* 0.9.113: a row with no description keeps one tidy line instead of
             three loose ones, in both languages */
          var nl=el("div","sepnone","");
          nl.appendChild(el("span","sepnoneL",I18N.t("No description")));
          if(durTxt){nl.appendChild(el("span","sepnoneD"," \u00B7 "));nl.appendChild(el("span","sepnoneD",durTxt));}
          tx.appendChild(nl);
        }
        row.appendChild(tx);
        row.onclick=function(){player.ret={series:it,fromSeries:true,season:curSeason,listTop:listBox?listBox.scrollTop:0,epId:e.id,eps:eps};closeDialog();play(eps,i);};
        /* hold OK marks the episode watched or unwatched, here as well */
        row._toggle=function(){
          Store.setWatched(e,Store.watched(e)!==true);
          var keep=e.season;
          drawList(keep);
          var again=rowEls[keep+"x"+e.ep];
          if(again&&again.focus)try{again.focus({preventScroll:true});}catch(x){}
        };
        rowEls[e.season+"x"+e.ep]=row;
        listBox.appendChild(row);
      });
      if(paintMoreS)setTimeout(paintMoreS,0);
      pumpStills();
    }
    function drawChips(){
      for(var k in chipEls){if(chipEls.hasOwnProperty(k))chipEls[k].className="sepchip f"+(+k===curSeason?" on":"");}
    }
    var d0=null;
    showDialog(function(d){
      d0=d;
      d.classList.add("serpage");
      d._onBack=function(){closeDialog();};
      /* 0.9.113: the poster moves into the left column above the name, the
         seasons run under it, and the season's cards fill the right, the way he
         asked for after the reference photo. */
      var bg=el("div","bg"),sh=el("div","shade"),tx=el("div","txt");
      /* 0.9.121: no letter on the page background. It floated in the middle of
         the screen, under the episode list, and read as a stray character. */
      artChain(bg,[e0.thumb,it.logo],{initial:""});
      var wrap=el("div","det nobd serwrap");wrap.appendChild(bg);wrap.appendChild(sh);wrap.appendChild(tx);d.appendChild(wrap);
      var left=el("div","serleft"),right=el("div","serright");
      tx.appendChild(left);tx.appendChild(right);
      var ar=el("div","serposter");
      /* 0.9.121: the poster is the left column now, so the fallback is a styled
         title card, never a letter in a box */
      /* 0.9.127: when every picture in the chain is missing or fails to load (a
         provider poster URL that 404s), the same TMDB then TVMaze lookup runs
         that already ran for a title with no poster at all. */
      var serFb=function(){
        /* 0.9.141: when the last lookup finds nothing either, the box gets the
         title card instead of standing there empty. */
      var tvmTry=function(){seriesPoster({name:it.name},function(u){
        if(!ar.parentNode)return;
        if(u)artChain(ar,[u],{initial:"",card:it.name,onArt:function(x){serSetArt(ar,x,false,it.name);}});
        else artChain(ar,[],{initial:"",card:it.name});});};
        if(tmdbKey())tmdbLookup(it,function(m){
          if(m&&m.poster&&ar.parentNode)artChain(ar,["https://image.tmdb.org/t/p/w500"+m.poster],{initial:"",card:it.name,onFail:tvmTry,onArt:function(x){serSetArt(ar,x,false,it.name);}});
          else tvmTry();
          if(m&&m.back&&!it.backdrop&&bg.parentNode)artChain(bg,["https://image.tmdb.org/t/p/w1280"+m.back],{initial:""});
        });
        else tvmTry();
      };
      /* 0.9.132: measure the picture the panel actually got. A poster fills the
         column; a wide wordmark (many panels send the logo as the cover) is
         drawn whole and sharp near the top, and a real TMDB poster replaces it
         when there is one. */
      (function(){
        var list=[];[it.logo,it.backdrop,e0.thumb].forEach(function(u){u=String(u||"").replace(/^\s+|\s+$/g,"");if(u&&list.indexOf(u)<0)list.push(u);});
        var i=0;
        var next=function(){
          if(i>=list.length){serFb();return;}
          var u=list[i++],im=new Image(),done=false;
          var ok=function(){
            if(done)return;done=true;
            var wide=((im.naturalWidth||1)/(im.naturalHeight||1))>1.25;
            var small=(im.naturalWidth||0)<420;
            serSetArt(ar,u,wide,it.name);
            left.className="serleft"+(wide?" wide":"");
            /* 0.9.134: a cover that is small is blown up to fill the column and
               reads as a blur whatever the styling does. When TMDB has the show,
               its poster replaces it. */
            if(small&&!wide&&tmdbKey())tmdbLookup(it,function(m){
              if(!m||!m.poster||!ar.parentNode)return;
              var pu2="https://image.tmdb.org/t/p/w500"+m.poster,im3=new Image();
              im3.onload=function(){if(ar.parentNode&&(im3.naturalWidth||0)>=(im.naturalWidth||0))serSetArt(ar,pu2,false,it.name);};
              im3.src=pu2;
            });
            if(wide&&tmdbKey())tmdbLookup(it,function(m){
              if(!m||!m.poster||!ar.parentNode)return;
              var pu="https://image.tmdb.org/t/p/w500"+m.poster,im2=new Image();
              im2.onload=function(){if(ar.parentNode){serSetArt(ar,pu,false,it.name);left.className="serleft";}};
              im2.src=pu;
            });
          };
          var bad=function(){if(done)return;done=true;next();};
          im.onload=ok;im.onerror=bad;im.src=u;
          if(im.complete&&im.naturalWidth>0)ok();
          setTimeout(bad,9000);
        };
        next();
      })();
      /* 0.9.124: the poster and the title block sit side by side in the left
         column, so the poster can be a true portrait (2:3) and the buttons and
         every season still fit under them. */
      /* 0.9.124 (his request): the poster is the background of the whole left
         column, shaded dark toward the bottom; the title, facts, buttons and
         seasons sit on top of it, so nothing has to share space with it. */
      var stx=el("div","sertx");
      /* 0.9.134: the words, the buttons and the season list sit in one panel of
         their own at the bottom of the column, so the picture above them is left
         whole. Before this they sat straight on a darkened copy of the poster,
         and that is the fade he kept seeing. */
      var panel=el("div","serpanel");
      /* 0.9.134: the poster keeps the whole left column to itself, the way the
         movie page already draws it, and the words, the buttons and the seasons
         stand beside it instead of on top of it. Nothing is drawn over the
         picture now. */
      left.appendChild(ar);left.appendChild(panel);panel.appendChild(stx);
      /* 0.9.110: panels often carry no series logo, which left a bare
         placeholder in the poster frame. TMDB fills it, as the movie page does. */
      if(!it.logo&&!it.backdrop&&!e0.thumb)serFb();
      stx.appendChild(el("h1","",it.name||""));
      stx.appendChild(el("div","meta",metaBits(it,ii,(seasons.length?countTxt(seasons.length,"Season","Seasons","season"):"")).join(" \u00B7 ")));
      var pl0=langClean(e0.plot||ii.plot||"");
      if(pl0){var plot=el("div","plot",pl0);plot.setAttribute("dir","auto");stx.appendChild(plot);}
      var btns=el("div","serbtns");
      /* 0.9.107: a panel can return a series with no episodes at all. There is
         nothing to play then, so the page shows no Play button instead of one
         reading "Sundefined:Eundefined". */
      var playB=null;
      if(eps.length){
        /* 0.9.151: "Resume  S1:E01" was long enough to push More Like This onto a
           second row and cost the column a row of height. Resume keeps the word
           and drops the episode tag, so the three buttons stay on one row. */
        playB=el("button","sbtn f primary","\u25B6  "+(started?I18N.t("Resume"):I18N.t("Play")+"  S"+e0.season+":E"+(e0.ep<10?"0":"")+e0.ep));
        playB.onclick=function(){player.ret={series:it,fromSeries:true,season:curSeason,listTop:listBox?listBox.scrollTop:0,epId:(eps[contIdx]||{}).id,eps:eps};closeDialog();play(eps,contIdx);};
        btns.appendChild(playB);
      }
      var favB=el("button","sbtn f",Store.isFav(it)?"\u2665  "+I18N.t("In favourites"):"\u2661  "+I18N.t("My List"));
      favB.onclick=function(){Store.toggleFav(it);favB.textContent=Store.isFav(it)?"\u2665  "+I18N.t("In favourites"):"\u2661  "+I18N.t("My List");};
      btns.appendChild(favB);
      var likeB=el("button","sbtn f","\u25A6  "+I18N.t("More Like This"));
      likeB.onclick=function(){var sims=similarTo(it,"");closeDialog();openGrid(I18N.t("More Like This"),sims,true,false);};
      btns.appendChild(likeB);
      /* 0.9.110: a page you can only leave with the remote's Back key is a page
         a mouse or a finger cannot leave. The button does the same thing. */
      var backB=el("button","serbacktop f");
      /* the chevron points the way the page leaves: left in English, right in
         Arabic, where the whole layout is mirrored */
      backB.appendChild(el("span","bchev",isAR()?"\u203A":"\u2039"));
      backB.appendChild(document.createTextNode(I18N.t("Back")));
      backB.onclick=function(){closeDialog();};
      wrap.appendChild(backB);
      panel.appendChild(btns);
      /* 0.9.113: the seasons and their counts stand in a column on the left, the
         season picked fills the wide cards beside it, and the cards carry the
         episode number on the picture the way the reference he sent does. */
      var rail=el("div","seprail");
      /* 0.9.146: he scrolled the season list by accident and found four more
         seasons nobody told him about. The list now shows a slice of the next
         season and a "more seasons below" band, and the same band at the top
         once it is scrolled. */
      var railWrap=el("div","srailwrap"),railBar=el("div","srailbar",""),railThumb=el("i","","");
      railBar.appendChild(railThumb);
      var sbox=el("div","sepbox");
      scap=el("div","sepcap","");
      seasons.forEach(function(sn){
        var cnt=0;eps.forEach(function(e){if(e.season===sn)cnt++;});
        var c=el("button","sepchip f"+(sn===curSeason?" on":""));
        c.appendChild(el("span","sepchipL",I18N.t("Season")+" "+sn));
        c.appendChild(el("span","sepchipN",countTxt(cnt,"episode","episodes","episode")));
        c.onclick=function(){curSeason=sn;drawChips();drawList(sn);};
        chipEls[sn]=c;rail.appendChild(c);
      });
      /* 0.9.145: the rail is capped and scrolls, so a season reached with the
         remote is scrolled into view instead of being focused out of sight. */
      rail.addEventListener("focusin",function(e){
        var t=e.target;if(!t||!t.scrollIntoView)return;
        try{t.scrollIntoView({block:"nearest"});}catch(x){}
      });
      /* 0.9.147: he did not want a band across the list. The list carries a slim
         scrollbar beside it instead, so it is obvious there is more and how far
         down he is. The bar is only drawn when the seasons do not all fit. */
      rail._bar=function(){
        var ch=rail.clientHeight,total=rail.scrollHeight,over=total-ch;
        if(over<=4){railBar.style.display="none";return;}
        railBar.style.display="block";
        var trackH=ch-4;
        var th=Math.max(28,Math.round(trackH*(ch/total)));
        var top=Math.round((trackH-th)*(rail.scrollTop/over));
        railThumb.style.height=th+"px";
        railThumb.style.top=top+"px";
      };
      rail.onscroll=function(){if(rail._bar)rail._bar();};
      railWrap.appendChild(rail);railWrap.appendChild(railBar);
      panel.appendChild(railWrap);
      sbox.appendChild(scap);
      listBox=el("div","seplist");sbox.appendChild(listBox);
      /* 0.9.113: a season longer than the frame says there is more below, the
         way the reference does, instead of ending on a half card */
      moreS=el("div","sepmore","");sbox.appendChild(moreS);
      paintMoreS=function(){
        var left=listBox.scrollHeight-listBox.clientHeight-listBox.scrollTop;
        if(left>8){moreS.textContent="";moreS.appendChild(document.createTextNode(I18N.t("More episodes below")));moreS.appendChild(el("span","epchev",""));}
        else moreS.textContent="";
        moreS.className="sepmore"+(left>8?" on":"");
      };
      listBox.onscroll=function(){paintMoreS();};
      right.appendChild(sbox);
      drawList(curSeason);
      if(restore&&restore.top&&listBox){listBox.scrollTop=restore.top;setTimeout(function(){if(listBox)listBox.scrollTop=restore.top;},60);}
      d.appendChild(hintsBox([["OK","Play"],["Hold OK","Watched on/off"],["Back",""]]));
      setTimeout(function(){(playB||favB).focus({preventScroll:true});},30);
      d._fill=function(map){
        if(!map)return;
        var ch=false;
        eps.forEach(function(e){var x=map[e.season+"x"+e.ep];if(!x)return;if(!e.epName&&x.n){e.epName=x.n;ch=true;}if(!e.plot&&langOk(x.s)){e.plot=x.s;ch=true;}if(!e.thumb&&x.i){e.thumb=x.i;ch=true;}});
        if(ch)drawList(curSeason);
        var u=map[e0.season+"x"+e0.ep]&&map[e0.season+"x"+e0.ep].i;
        if(u)artChain(bg,[u,e0.thumb,it.logo],{initial:ini});
      };
    });
    if(eps.some(function(e){return !e.epName||!e.plot||!e.thumb;})){
      lookupEpData(it.name,function(map){
        var dlg=$("dialog");if(!dlg||dlg.classList.contains("hidden")||!dlg._fill)return;
        dlg._fill(map);
      });
    }
  }).catch(function(e){try{console.error("epsfail",(e&&e.stack)||String(e));}catch(_){ }setStatus("Could not load episodes.");
    if(epsDebugOn()){try{var db=$("content");if(db)db.insertBefore(el("div","sepdur",epsDebugText(null,e)),db.firstChild);}catch(_){}}});
}
function episodesDialog(it,focusEp,fromDetail,season,restoreTop){
  hydrate(it);
  var src=activeSource();setStatus("Loading episodes...");
  seriesInfoP(src,it.seriesId).then(function(info){
    var eps=Parse.mapEpisodes(src,info,it.seriesId);setStatus(st.hint);var ii=(info&&info.info)||{};eps.forEach(function(e){e.show=it.name;if(!e.logo)e.logo=it.logo||"";e.tmdb=ii.tmdb||ii.tmdb_id||it.tmdb||"";e.imdb=ii.imdb_id||it.imdb||"";});
    var seasons=[];eps.forEach(function(e){if(seasons.indexOf(e.season)<0)seasons.push(e.season);});
    var cur=(season&&seasons.indexOf(season)>=0)?season:(seasons.length?seasons[0]:0), redraw=null, focusIdx=-1;
    /* 0.9.63: watched marks, resume point and "Continue" cue */
    var epState=function(e){var w=Store.watched(e),pr=Store.progressOf(e),f=(pr&&pr.dur>0)?pr.pos/pr.dur:0,ps=pr?pr.pos:0,du=pr?pr.dur:0;
      if(w===true)return {w:true,f:1,pos:ps,dur:du};if(w===false)return {w:false,f:0,pos:0,dur:0};return {w:false,f:f,pos:ps,dur:du};};
    var contIdx=-1,contWhy="";
    (function(){var best=-1,bt=0;eps.forEach(function(e,i){var t=Store.lastSeen(e),s2=epState(e);if(t&&(s2.w||s2.f>0.01||Store.watched(e)===true)&&t>bt){bt=t;best=i;}});
      if(best<0){contIdx=0;contWhy="Start";}
      else{var sb=epState(eps[best]);if(!sb.w&&sb.f>0.01){contIdx=best;contWhy="Resume";}else if(best+1<eps.length){contIdx=best+1;contWhy="Continue";}else{contIdx=best;contWhy="Watched all";}}
      if(contIdx>=0&&eps[contIdx]){cur=eps[contIdx].season;focusIdx=contIdx;}})();
    if(focusEp!=null){for(var fe=0;fe<eps.length;fe++){if(eps[fe].id===focusEp){cur=eps[fe].season;focusIdx=fe;break;}}}
    showDialog(function(d){
      d.classList.add("eps");
      if(fromDetail)d._onBack=function(){seriesPage(it);};
      /* 0.9.82: the show's own page, the way the reference he sent works. Left
         rail: the title, one line of facts, a few actions, then every season as
         a plain row with its episode count. Right: the season line and wide
         episode rows, a still with its badge and progress, title, plot, length. */
      var wrap=el("div","epwrap");d.appendChild(wrap);
      /* 0.9.121: this screen had no poster at all. It gets the same left column:
         the show's art behind the title and the seasons. */
      var artP=el("div","epsart");
      /* 0.9.127: the provider poster, then the backdrop, then the first still;
         when all fail, TMDB then TVMaze. It used to try only it.logo, which a
         saved or opened-from-Home title often lacks, so the column was empty. */
      var epsFb=function(){
        var tv=function(){seriesPoster({name:it.name},function(u){if(u&&artP.parentNode)artChain(artP,[u],{initial:"",card:it.name,onArt:epsFit});});};
        if(tmdbKey())tmdbLookup(it,function(m){if(m&&m.poster&&artP.parentNode)artChain(artP,["https://image.tmdb.org/t/p/w500"+m.poster],{initial:"",card:it.name,onFail:tv,onArt:epsFit});else tv();});
        else tv();
      };
      /* 0.9.149: the picture is a box of its own on this page too, measured the
         same way as on the show's page, instead of a plate stretched down the
         whole column with the words over it. */
      var epsFit=function(u){var im=new Image();im.onload=function(){fitArtBox(artP,rail,im.naturalWidth||1,im.naturalHeight||1);};im.onerror=function(){};im.src=u;};
      var bk2=el("button","serback f",(document.documentElement.dir==="rtl"||document.body.classList.contains("rtl")?"\u203A":"\u2039")+"  "+I18N.t("Back"));
      bk2.onclick=function(){var ev=document.createEvent("Event");ev.initEvent("keydown",true,true);ev.keyCode=Nav.KEY.BACK;ev.which=Nav.KEY.BACK;document.dispatchEvent(ev);};
      d.appendChild(bk2);
      var rail=el("div","eprail serpanel"),mainC=el("div","epmain");
      wrap.appendChild(rail);wrap.appendChild(mainC);
      rail.appendChild(artP);
      artChain(artP,[it.logo,it.backdrop,eps[0]&&eps[0].thumb],{initial:"",card:it.name,onFail:epsFb,onArt:epsFit});
      var showBox=el("div","epshow");
      showBox.appendChild(el("div","eptitle2",it.name||""));
      rail.appendChild(showBox);
      var railMeta=el("div","epshowmeta","");
      rail.appendChild(railMeta);
      /* 0.9.99: no unlabelled circles. Favourite and trailer are words, and Back
         is the same top-right control as every other page. */
      var acts=el("div","epacts");
      var favB=el("button","epact2 f",Store.isFav(it)?"\u2665  "+I18N.t("In favourites"):"\u2661  "+I18N.t("Add to favourites"));
      favB.onclick=function(){Store.toggleFav(it);favB.textContent=Store.isFav(it)?"\u2665  "+I18N.t("In favourites"):"\u2661  "+I18N.t("Add to favourites");};
      acts.appendChild(favB);
      if(it._trailer){var trB=el("button","epact2 f","\u25B6  "+I18N.t("Trailer"));trB.onclick=function(){openTrailer(it);};acts.appendChild(trB);}
      rail.appendChild(acts);
      /* 0.9.149: three whole seasons visible, the rest scroll under them, with
         the same bright scrollbar as the show's own page beside the list */
      var srows=el("div","epseasons seprail");
      var sWrap=el("div","srailwrap"),sBar=el("div","srailbar",""),sThumb=el("i","","");
      sBar.appendChild(sThumb);sWrap.appendChild(srows);sWrap.appendChild(sBar);rail.appendChild(sWrap);
      srows._bar=function(){
        var ch=srows.clientHeight,total=srows.scrollHeight,over=total-ch;
        if(over<=4){sBar.style.display="none";return;}
        sBar.style.display="block";
        var trackH=ch-4;
        var th=Math.max(28,Math.round(trackH*(ch/total)));
        var top=Math.round((trackH-th)*(srows.scrollTop/over));
        sThumb.style.height=th+"px";sThumb.style.top=top+"px";
      };
      srows.onscroll=function(){if(srows._bar)srows._bar();};
      var cap=el("div","epcap","");mainC.appendChild(cap);
      /* 0.9.102: a quiet line that says how much of this season really carries a
         description in the page's language, so a half-filled list is visible
         rather than guessed at */
      var dcap=el("div","epdcap","");mainC.appendChild(dcap);
      var box=el("div","eplist");mainC.appendChild(box);
      /* 0.9.93: the list is cut at the bottom when a season is longer than the
         panel. A chevron under it says there is more, and it disappears at the end. */
      var moreL=el("div","epmore","");mainC.appendChild(moreL);
      var paintMore=function(){
        if(!moreL)return;
        var left=box.scrollHeight-box.clientHeight-box.scrollTop;
        if(left>8){moreL.textContent="";moreL.appendChild(document.createTextNode(I18N.t("More episodes below")));moreL.appendChild(el("span","epchev",""));}
        else moreL.textContent="";
        moreL.className="epmore"+(left>8?" on":"");
      };
      var draw=function(){
        srows.textContent="";box.textContent="";box.scrollTop=0;
        var focusEl=null,cnt=0;
        eps.forEach(function(e){if(e.season===cur)cnt++;});
        railMeta.textContent=metaBits(it,ii,(seasons.length?countTxt(seasons.length,"Season","Seasons","season"):"")).join(" \u00B7 ");
        cap.textContent=I18N.t("Season")+" "+cur+"  \u00B7  "+countTxt(cnt,"episode","episodes","episode");
        (function(){
          var have=0;eps.forEach(function(e){if(e.season===cur&&langClean(e.plot))have++;});
          dcap.textContent=I18N.t("With a description: ")+have+" / "+cnt;
          dcap.style.display=have===cnt?"none":"";
        })();
        seasons.forEach(function(sn){
          var n2=0;eps.forEach(function(e){if(e.season===sn)n2++;});
          var b=el("button","srow f"+(sn===cur?" on":""));
          b.appendChild(el("span","srowl",I18N.t("Season")+" "+sn));
          b.appendChild(el("span","srown",countTxt(n2,"episode","episodes","episode")));
          b.onclick=function(){cur=sn;draw();var f=box.querySelector(".ep");if(f)f.focus({preventScroll:true});};
          srows.appendChild(b);
        });
        var n=0;
        eps.forEach(function(e,i){
          if(e.season!==cur)return;n++;
          var num=e.ep||n;
          var c=el("button","ep f");
          var th=el("div","epth");
          /* 0.9.99: no grey box. A real still if the provider sends one, then the
             series poster cropped to the same box with the episode number over
             it, then a drawn placeholder. A TMDB still replaces it when found. */
          artChain(th,[e.thumb,it.logo||e.logo],{initial:String(num)});
          if(!e.thumb){th.className+=" posth";th.appendChild(el("span","epthn",String(num)));}
          var badge=el("span","epbadge","S"+e.season+": E"+num);
          th.appendChild(badge);
          c.appendChild(th);
          c._epObj=e;c._th=th;
          var mid=el("div","epm");
          /* 0.9.94: every row always carries a name. A provider title that is
             blank, spaces, or nothing but the episode number is replaced by a
             generated one in the reader's language. */
          var nm=String(e.epName||"").replace(/\s+/g," ").replace(/^ | $/g,"");
          if(!nm||/^(S\d+\s*E\d+|E\d+|EP\d+|Episode\s*\d+|الحلقة\s*\d+|حلقة\s*\d+)$/i.test(nm))nm=epFallbackName(num);
          var ttl=el("div","ept",nm);ttl.setAttribute("dir","auto");ttl.style.textAlign=isAR()?"right":"left";mid.appendChild(ttl);
          var eplot=langClean(e.plot);
          if(eplot){var pl=el("div","epp",eplot);pl.setAttribute("dir","auto");
            pl.style.display="-webkit-box";pl.style.webkitBoxOrient="vertical";pl.style.webkitLineClamp="2";pl.style.overflow="hidden";
            pl.style.textAlign=isAR()?"right":"left";mid.appendChild(pl);}
          else{
            /* 0.9.102: no description in this page's language. The row keeps its
               shape with a quiet line instead of a paragraph in the other one. */
            c.className+=" nopp";
            var rawPlot=String(e.plot||"").replace(/\s+/g," ").replace(/^ | $/g,"");
            var ph=el("div","epp epph",I18N.t(rawPlot?"No description in this language":"No description"));
            ph.style.textAlign=isAR()?"right":"left";mid.appendChild(ph);
          }
          if(e.dur)mid.appendChild(el("div","epd","("+fmtDur(e.dur)+")"));
          c.appendChild(mid);
          var es=epState(e);
          if(es.w){c.className+=" seen";mid.appendChild(el("span","epw",I18N.t("Watched")));}
          else if(es.f>0.01){
            var pc0=Math.min(100,Math.round(es.f*100));
            var pb=el("div","epbar2");var pi=el("div","");pi.style.width=pc0+"%";pb.appendChild(pi);th.appendChild(pb);
            mid.appendChild(el("div","epleft",minsLabel(es,"")));
          }
          if(i===contIdx&&contWhy!=="Watched all"){c.className+=" next";mid.insertBefore(el("div","epnext",contWhy==="Resume"?"Resume here":"Next up"),mid.firstChild);}
          if(i===focusIdx)focusEl=c;
          c._toggle=function(){Store.setWatched(e,!epState(e).w);var y=box.scrollTop,fi=i;focusIdx=fi;draw();box.scrollTop=y;var nb=box.querySelectorAll(".ep");for(var q=0;q<nb.length;q++){if(nb[q]._idx===fi){nb[q].focus({preventScroll:true});break;}}};
          c._idx=i;
          c.onclick=function(){d._onBack=null;player.ret={series:it,epId:e.id,eps:eps,listTop:box.scrollTop,listSeason:cur};closeDialog();play(eps,i);};
          c.onfocus=function(){var q=box;while(q){if(q.scrollLeft)q.scrollLeft=0;q=q.parentNode;}var t=c.offsetTop,h=c.offsetHeight;if(t<box.scrollTop)box.scrollTop=t-6;else if(t+h>box.scrollTop+box.clientHeight)box.scrollTop=t+h-box.clientHeight+6;setTimeout(paintMore,80);};
          box.appendChild(c);
        });
        /* 0.9.151: coming back from an episode used to park the list on the
           episode he played, so the row above it showed as a clipped sliver and
           the list was no longer where he left it. The list goes back to the
           offset he had, and when there is no such offset the row he is on is
           shown whole with a whole row above it. */
        if(focusEl){
          var tt;
          if(restoreTop!=null){tt=restoreTop;restoreTop=null;}
          else{var pv=focusEl.previousElementSibling;tt=focusEl.offsetTop-(pv?(pv.offsetHeight+10):0);}
          box.scrollTop=Math.max(0,tt);
          if(focusEl.offsetTop<box.scrollTop||focusEl.offsetTop+focusEl.offsetHeight>box.scrollTop+box.clientHeight){
            var vis=null,k2=box.children;
            for(var vi=0;vi<k2.length;vi++){var vv=k2[vi];
              if(vv.offsetTop>=box.scrollTop&&vv.offsetTop+vv.offsetHeight<=box.scrollTop+box.clientHeight){vis=vv;break;}}
            if(vis&&vis.focus)try{vis.focus({preventScroll:true});}catch(x){}
          }
        }
        /* TVMaze needs no key and already has the show's episode images on most
           devices; it fills the rows the provider left blank, before the poster. */
        lookupEpData(it.name,function(map){
          if(!map)return;
          var r3=box.querySelectorAll(".ep");
          for(var qi=0;qi<r3.length;qi++){
            var c3=r3[qi],e3=c3._epObj;if(!e3)continue;
            var x3=map[e3.season+"x"+e3.ep];if(!x3||!x3.i)continue;
            var t3=c3._th;if(!t3)continue;
            t3.className=String(t3.className).replace(/\s*(noart|posth)\b/g,"");
            var n3=t3.querySelector(".epthn");if(n3&&n3.parentNode)n3.parentNode.removeChild(n3);
            t3.style.backgroundSize="cover";t3.style.backgroundImage='url("'+x3.i+'")';
          }
        });
        if(tmdbKey()){
          var rows2=box.querySelectorAll(".ep");
          for(var ri=0;ri<rows2.length;ri++)(function(c2){
            var eo=c2._epObj;if(!eo)return;
            tmdbEpStill(it,eo.season,eo.ep,function(u){
              if(!u||!c2.parentNode)return;
              var t2=c2._th;if(!t2)return;
              t2.className=String(t2.className).replace(/\s*(noart|posth)\b/g,"");
              var nn=t2.querySelector(".epthn");if(nn&&nn.parentNode)nn.parentNode.removeChild(nn);
              t2.style.backgroundSize="cover";t2.style.backgroundImage='url("'+u+'")';
            });
          })(rows2[ri]);
        }
        paintMore();setTimeout(paintMore,60);
      };
      redraw=draw;
      /* 0.9.93: no row snapping. It pulled the list back by up to half a row after
         the remote scrolled to a focused episode, which left that row half off the
         bottom. Focus decides where the list sits; the wheel can sit anywhere. */
      box.addEventListener("scroll",function(){paintMore();if(box.scrollLeft)box.scrollLeft=0;});
      draw();
      d.appendChild(hintsBox(fromDetail?[["OK","Play"],["Hold OK","Watched on/off"],["Back","to the series"]]:[["OK","Play"],["Hold OK","Watched on/off"],["Back",""]]));
      setTimeout(function(){var f0=null,al=box.querySelectorAll(".ep");for(var z=0;z<al.length;z++){if(al[z]._idx===focusIdx)f0=al[z];}if(!f0)f0=al[0];if(f0)f0.focus({preventScroll:true});},30);
    });
    /* Real names, plot lines and stills: only asked for when the provider left
       one of them empty, and only repainted if this list is still on screen. */
    if(eps.some(function(e){return !e.epName||!e.plot||!e.thumb;})){
      lookupEpData(it.name,function(map){
        if(!map)return;
        var changed=false;
        eps.forEach(function(e){
          var x=map[e.season+"x"+e.ep];
          if(!x)return;
          if(!e.epName&&x.n){e.epName=x.n;e.title=x.n;var epn=e.ep?(" E"+e.ep):"";e.name=("S"+e.season+epn+"  "+x.n).replace(/\s+/g," ");changed=true;}
          if(!e.plot&&langOk(x.s)){e.plot=x.s;changed=true;}
          if(!e.thumb&&x.i){e.thumb=x.i;changed=true;}
        });
        var dlg=$("dialog");
        if(changed&&dlg&&!dlg.classList.contains("hidden")&&dlg.classList.contains("eps")&&redraw)redraw();
      });
    }
    /* and the same for the page's own language, when that is Arabic: the
       provider and TVMaze both came back empty or in the wrong language */
    if(eps.some(function(e){return !langClean(e.plot);})&&tmdbKey()){
      var se0=eps[0]?eps[0].season:1;
      tmdbSeasonLang(it.name,se0,function(map){
        if(!map)return;
        var changed2=false;
        eps.forEach(function(e){
          if(e.season!==se0)return;
          var x=map[e.ep];if(!x)return;
          if(!langClean(e.plot)&&x.s){e.plot=x.s;changed2=true;}
          if(!e.dur&&x.r){e.dur=Math.round(x.r*60);changed2=true;}
        });
        var dlg2=$("dialog");
        if(changed2&&dlg2&&!dlg2.classList.contains("hidden")&&dlg2.classList.contains("eps")&&redraw)redraw();
      });
    }
  }).catch(function(e){try{console.error("epsfail",(e&&e.stack)||String(e));}catch(_){ }setStatus("Could not load episodes.");});
}
function similarTo(it,genre,poolIn){
  var pool=poolIn||(st.data[it.type==="series"?"series":"movies"]||[]);
  var tok=function(x){return norm(x).split(" ").filter(function(w){return w.length>2;});};
  var gt=tok(genre),ct=tok(it.cat),nt=tok(it.name),y=(/\b(19|20)\d\d\b/.exec(it.name||"")||[""])[0];
  var out=[];
  pool.forEach(function(x){
    if(x.id===it.id)return;
    var sc=0,xc=tok(x.cat),xn=tok(x.name);
    if(x.cat&&x.cat===it.cat)sc+=4;
    gt.forEach(function(w){if(xc.indexOf(w)>=0)sc+=3;});
    ct.forEach(function(w){if(xc.indexOf(w)>=0)sc+=1;});
    nt.forEach(function(w){if(xn.indexOf(w)>=0)sc+=2;});
    if(y&&(x.name||"").indexOf(y)>=0)sc+=1;
    if(it.rating&&x.rating&&Math.abs(it.rating-x.rating)<=1)sc+=1;
    if(x.logo)sc+=0.5;
    if(sc>=3)out.push({x:x,sc:sc});
  });
  out.sort(function(a,b){return b.sc-a.sc;});
  return out.slice(0,14).map(function(o){return o.x;});
}
/* 0.9.119: the same scoring over both pools, so the screen behind the new
   button can offer films and series together, each title once. */
function similarMix(it){
  var a=similarTo(it,"",st.data.movies||[]),b=similarTo(it,"",st.data.series||[]),seen={},out=[];
  a.concat(b).forEach(function(x){
    var k=(x.type||"")+"|"+x.id;
    if(seen[k])return;
    seen[k]=1;out.push(x);
  });
  return out.slice(0,120);
}
/* ---------- 0.9.33: cast, rating and trailer ----------
   The provider is asked first (get_vod_info / get_series_info carry cast,
   rating and youtube_trailer on most panels). TMDB fills the gaps, and only
   when the user saved a free TMDB key in Settings. */
function tmdbKey(){return String(Store.prefs().tmdbKey||"").replace(/^\s+|\s+$/g,"");}
function tmdbGet(path,params){
  var k=tmdbKey();
  if(!k)return Promise.reject(new Error("no key"));
  var q="api_key="+encodeURIComponent(k);
  for(var p in params)if(params[p]!=null&&params[p]!=="")q+="&"+p+"="+encodeURIComponent(params[p]);
  return fetchT("https://api.themoviedb.org/3"+path+"?"+q,12000).then(function(r){return r.json();});
}
function tmdbCacheGet(k){
  try{var m=JSON.parse(localStorage.getItem("mimo.tmdb.v1")||"{}")||{},e=m[k];
    if(!e)return null;
    if(Date.now()-e.t>(e.v&&e.v.none?3:30)*86400000)return null;
    return e.v;
  }catch(x){return null;}
}
function tmdbCachePut(k,v){
  try{
    var m={};try{m=JSON.parse(localStorage.getItem("mimo.tmdb.v1")||"{}")||{};}catch(e){m={};}
    m[k]={t:Date.now(),v:v};
    var ks=Object.keys(m);
    if(ks.length>60){ks.sort(function(a,b){return m[a].t-m[b].t;});ks.slice(0,ks.length-60).forEach(function(x){delete m[x];});}
    localStorage.setItem("mimo.tmdb.v1",JSON.stringify(m));
  }catch(e){}
}
/* 0.9.99: one artwork chain for every surface. Each URL is probed in order and
   the first one that actually loads is used; when none loads the box keeps a
   drawn placeholder with the item's initial, never an empty rectangle. */
function artChain(node,urls,opts){
  opts=opts||{};
  var list=[];
  (urls||[]).forEach(function(u){u=String(u||"").replace(/^\s+|\s+$/g,"");if(u&&list.indexOf(u)<0)list.push(u);});
  var apply=function(u){
    var keep=String(node.className||"").replace(/\s*(noart|contain|posth)\b/g,"");
    if(!u){
      node.className=keep+" noart";
      if(!node.querySelector(".artini"))node.appendChild(el("span","artini"+(opts.card?" card":""),String(opts.card||opts.initial||"")));
      node.style.backgroundImage="";return;
    }
    var sz=(opts.sizeOf&&opts.sizeOf(u))||opts.size||"cover";
    node.className=keep+(sz==="contain"?" contain":"");
    node.style.backgroundSize=sz;
    node.style.backgroundImage='url("'+u.replace(/"/g,"%22")+'")';
    var ini=node.querySelector(".artini");if(ini&&ini.parentNode)ini.parentNode.removeChild(ini);
    /* 0.9.141: a caller that draws its own layers can take the picture here */
    if(opts.onArt){try{opts.onArt(u);}catch(e){}}
  };
  var i=0,next=function(){
    if(i>=list.length){apply("");if(opts&&opts.onFail){try{opts.onFail();}catch(e){}}return;}
    var u=list[i++],im=new Image(),done=false;
    var go=function(ok){if(done)return;done=true;if(ok)apply(u);else next();};
    im.onload=function(){go(true);};im.onerror=function(){go(false);};
    im.src=u;
    if(im.complete&&im.naturalWidth>0)go(true);
    setTimeout(function(){if(!done)go(false);},9000);
  };
  next();
}
/* The still for one episode from TMDB, by season and episode number, cached on
   this device. A miss is remembered as a miss so the poster fallback is stable. */
function tmdbEpStill(it,sn,epn,cb){
  if(!tmdbKey()||sn==null||epn==null){cb(null);return;}
  tmdbLookup(it,function(m){
    if(!m||!m.id){cb(null);return;}
    var ck="ep|"+m.id+"|"+sn+"|"+epn,hit=tmdbCacheGet(ck);
    if(hit){cb(hit.none?null:(hit.still||null));return;}
    tmdbGet("/tv/"+m.id+"/season/"+sn+"/episode/"+epn,{language:"en-US"}).then(function(j){
      var sp=j&&j.still_path;
      var v=sp?{still:"https://image.tmdb.org/t/p/w300"+sp}:{none:1};
      tmdbCachePut(ck,v);cb(v.still||null);
    }).catch(function(){cb(null);});
  });
}
/* Same idea as the episode-name lookup: a match must be the same title, not a
   near one. Anything less confident is treated as no match. */
function titleKey(s){return String(s||"").toLowerCase().replace(/[\(\[]\s*(19|20)\d\d\s*[\)\]]/g," ").replace(/[^0-9a-z\u0600-\u06ff]+/g," ").replace(/(^|\s)(the|a|an|el|al)(\s|$)/g," ").replace(/\s+/g," ").replace(/^\s+|\s+$/g,"");}
function tmdbLookup(it,cb){
  if(!tmdbKey()){cb(null);return;}
  var nm=String(it.name||"").replace(/\s*[\(\[]\s*(19|20)\d\d\s*[\)\]]\s*$/,"").replace(/\s+/g," ").replace(/^\s+|\s+$/g,"");
  if(!nm||nm.length<2){cb(null);return;}
  var isTv=it.type==="series",yr=String(it.year||"");
  if(!/^(19|20)\d\d$/.test(yr)){var ym=/[\(\[]((19|20)\d\d)[\)\]]/.exec(it.name||"");yr=ym?ym[1]:"";}
  var ck=(isTv?"tv|":"mv|")+titleKey(nm)+"|"+yr,hit=tmdbCacheGet(ck);
  if(hit){cb(hit.none?null:hit);return;}
  var sp={query:nm,language:"en-US"};
  if(yr){if(isTv)sp.first_air_date_year=yr;else sp.year=yr;}
  tmdbGet(isTv?"/search/tv":"/search/movie",sp).then(function(j){
    var res=(j&&j.results)||[],want=titleKey(nm),pick=null;
    for(var i=0;i<res.length&&!pick;i++){
      var r=res[i],names=[r.title,r.name,r.original_title,r.original_name];
      for(var k=0;k<names.length;k++)if(names[k]&&titleKey(names[k])===want){pick=r;break;}
    }
    if(!pick){tmdbCachePut(ck,{none:1});cb(null);return;}
    return tmdbGet((isTv?"/tv/":"/movie/")+pick.id,{append_to_response:"credits,videos",language:"en-US"}).then(function(x){
      var out={cast:[],rating:0,trailer:"",id:pick.id||0,poster:(x&&x.poster_path)||"",back:(x&&x.backdrop_path)||""},cr=(x&&x.credits&&x.credits.cast)||[];
      for(var i2=0;i2<cr.length&&out.cast.length<16;i2++){
        var c=cr[i2];if(!c||!c.name)continue;
        out.cast.push({name:String(c.name),role:String(c.character||""),photo:c.profile_path?"https://image.tmdb.org/t/p/w185"+c.profile_path:""});
      }
      var va=parseFloat(x&&x.vote_average);if(va>0&&va<=10)out.rating=Math.round(va*10)/10;
      /* 0.9.256: keep every candidate, not just the first. YouTube refuses to
         embed some videos and there is no way to ask in advance (the oEmbed
         check has no CORS headers and TMDB has no embeddable flag), so the app
         keeps the list and tries the next one when one is refused. */
      var vids=(x&&x.videos&&x.videos.results)||[],cand=[];
      for(var i3=0;i3<vids.length;i3++){
        var v=vids[i3];
        if(!v||v.site!=="YouTube"||!/trailer|teaser/i.test(String(v.type||"")))continue;
        var vid=Parse.ytId(v.key);if(!vid)continue;
        var dup=false;for(var i4=0;i4<cand.length;i4++)if(cand[i4].id===vid){dup=true;break;}
        if(dup)continue;
        cand.push({id:vid,score:(/trailer/i.test(String(v.type||""))?0:2)+(v.official?0:1)});
      }
      cand.sort(function(a,b){return a.score-b.score;});
      out.trailers=cand.map(function(c){return c.id;}).slice(0,4);
      out.trailer=out.trailers[0]||"";
      tmdbCachePut(ck,out);cb(out);
    });
  }).catch(function(){cb(null);});
}
/* Provider names first (they are the panel's own cast), with the TMDB photo
   and character name attached where the same actor is found. */
function mergeCast(base,tm){
  var by={},out=[];
  (tm||[]).forEach(function(p){by[titleKey(p.name)]=p;});
  base.forEach(function(p){
    var m=by[titleKey(p.name)];
    out.push({name:p.name,role:p.role||(m?m.role:""),photo:p.photo||(m?m.photo:"")});
  });
  (tm||[]).forEach(function(p){
    if(out.length>=16)return;
    for(var i=0;i<out.length;i++)if(titleKey(out[i].name)===titleKey(p.name))return;
    out.push(p);
  });
  return out;
}
function extrasFor(it,info,cb){
  var base={cast:Parse.castOf(info),rating:Parse.ratingOf(info),trailer:Parse.trailerOf(info),trailers:[]};
  var noPh=base.cast.some(function(p){return !p.photo;});
  if(!tmdbKey()||(base.cast.length>0&&!noPh&&base.rating>0&&base.trailer)){cb(base);return;}
  tmdbLookup(it,function(t){
    if(t){
      if(!base.cast.length)base.cast=t.cast;
      else if(t.cast&&t.cast.length)base.cast=mergeCast(base.cast,t.cast);
      if(!(base.rating>0)&&t.rating>0)base.rating=t.rating;
      if(!base.trailer&&t.trailer)base.trailer=t.trailer;
      if(t.trailers&&t.trailers.length)base.trailers=t.trailers;
    }
    cb(base);
  });
}
/* 0.9.256: the phone code is drawn inside the trailer overlay, over the video.
   It used to be a dialog, and #dialog is z-index 20 while #trailerov is 60, so
   the code was painted underneath the overlay and only came into view once the
   overlay was closed: pressing "Watch on phone (QR)" looked like a dead button. */
function trailerQRLayer(o,url,onBack){
  var old=o.querySelector(".qrlayer");if(old&&old.parentNode)old.parentNode.removeChild(old);
  var lay=el("div","qrlayer");
  lay.appendChild(el("h2","","Trailer"));
  lay.appendChild(el("p","","Scan this code with your phone to watch the trailer on YouTube."));
  var img=document.createElement("img");img.className="qr";img.alt="";
  try{var q=qrcode(0,"M");q.addData(url);q.make();img.src=q.createDataURL(8,16);}catch(e){}
  lay.appendChild(img);
  var ul=el("p","qrurl",url);ul.setAttribute("dir","ltr");lay.appendChild(ul);
  var b=el("button","btn f primary","Back");
  b.onclick=function(){
    if(lay.parentNode)lay.parentNode.removeChild(lay);
    o._qr=null;
    if(onBack)onBack();
  };
  lay.appendChild(b);
  o.appendChild(lay);o._qr=lay;
  setTimeout(function(){try{b.focus({preventScroll:true});}catch(e){}},30);
  return lay;
}
/* A trailer is a YouTube video, played in an overlay inside the app. Nothing is
   handed to another app: on webOS and Tizen that can leave no way back. */
/* 0.9.60: the trailer plays in an overlay inside the app, on top of the detail page, with its own Close button.
   Back, Esc and Backspace (and the Tizen Back key, mapped in the key handler) always close it, so nobody is stranded
   on a YouTube page. Every platform uses it, including LG webOS, because handing the video to another app can leave no way back. */
function closeTrailer(){
  var o=document.getElementById("trailerov");if(!o)return;
  if(o._msg)window.removeEventListener("message",o._msg);
  if(o._blur)window.removeEventListener("blur",o._blur);
  clearTimeout(o._tm);
  var f=o.querySelector("iframe");if(f)f.src="about:blank";
  o.parentNode.removeChild(o);
  var tb=document.querySelector("#dialog .btn.trailer");if(tb)tb.focus({preventScroll:true});else restoreFocus();
}
/* Back inside the trailer overlay: the phone code first, then the overlay. */
function trailerBack(){
  var o=document.getElementById("trailerov");if(!o)return false;
  var q=o.querySelector(".qrlayer");
  if(q){var b=q.querySelector(".btn");if(b){b.click();return true;}}
  closeTrailer();return true;
}
function trailerOverlay(it,ids){
  if(document.getElementById("trailerov"))return;
  if(typeof ids==="string")ids=[ids];
  ids=(ids||[]).filter(function(x){return !!x;});
  if(!ids.length)return;
  var o=el("div","");o.id="trailerov";
  var host=$("dialog").parentNode||document.body;host.appendChild(o);
  var h=el("h2","",(it.name||"")+"  \u00b7  "+I18N.t("Trailer"));h.setAttribute("dir","auto");o.appendChild(h);
  var stage=el("div","tstage");o.appendChild(stage);
  var fr=document.createElement("iframe");
  var org="";try{if(/^https?:/.test(location.protocol))org="&origin="+encodeURIComponent(location.origin);}catch(e){}
  fr.setAttribute("allow","autoplay; encrypted-media; fullscreen");fr.setAttribute("allowfullscreen","");fr.setAttribute("tabindex","-1");fr.setAttribute("frameborder","0");
  stage.appendChild(fr);
  var msg=el("p","tmsg",I18N.t("Loading the trailer..."));o.appendChild(msg);
  var row=el("div","trow");o.appendChild(row);
  var cl=el("button","btn f primary",I18N.t("Close"));cl.onclick=closeTrailer;row.appendChild(cl);
  var qb=el("button","btn f",I18N.t("Watch on phone (QR)"));
  qb.onclick=function(){trailerQRLayer(o,o._cur||("https://www.youtube.com/watch?v="+ids[0]),function(){try{cl.focus({preventScroll:true});}catch(e){}});};
  row.appendChild(qb);
  var show=function(t){msg.textContent=t;};
  var urlOf=function(id){return "https://www.youtube.com/watch?v="+id;};
  var load=function(n,keepMsg){
    o._idx=n;o._cur=urlOf(ids[n]);o._started=false;
    clearTimeout(o._tm);
    if(!keepMsg)show(I18N.t("Loading the trailer..."));
    fr.src="https://www.youtube-nocookie.com/embed/"+encodeURIComponent(ids[n])+"?autoplay=1&rel=0&playsinline=1&enablejsapi=1"+org;
    o._tm=setTimeout(function(){
      if(!o._started&&!o._qr)show(I18N.t("If the picture stays black, this device does not let the app play YouTube here. Press Close, or use the QR code to watch on your phone."));
    },9000);
  };
  /* one refusal is not the end: try the next candidate, and only when every one
     of them is refused fall back to the phone code, which is now on screen. */
  var fail=function(){
    var n=o._idx||0;
    if(n+1<ids.length){show(I18N.t("This trailer cannot be played inside the app. Trying another one..."));load(n+1,true);return;}
    show(I18N.t("This trailer cannot be played inside the app. Scan the code to watch it on your phone, or press Close."));
    if(!o._qr)trailerQRLayer(o,urlOf(ids[n]),function(){try{cl.focus({preventScroll:true});}catch(e){}});
  };
  o._msg=function(e){
    if(!/youtube/.test(String(e.origin||"")))return;
    var d=e.data;try{if(typeof d==="string")d=JSON.parse(d);}catch(x){return;}
    if(!d)return;
    if(d.event==="onError"||(d.event==="infoDelivery"&&d.info&&d.info.errorCode)){fail();return;}
    if((d.event==="onStateChange"&&d.info===1)||(d.event==="infoDelivery"&&d.info&&d.info.playerState===1)){clearTimeout(o._tm);o._started=true;show("");}
  };
  window.addEventListener("message",o._msg);
  fr.onload=function(){try{fr.contentWindow.postMessage(JSON.stringify({event:"listening",id:1}),"*");}catch(e){}};
  /* a click inside the video moves keyboard focus into it; take it back so the remote's Back key keeps working */
  o._blur=function(){setTimeout(function(){var a=document.activeElement;if(a&&a.tagName==="IFRAME"&&!o._qr)cl.focus({preventScroll:true});},0);};
  window.addEventListener("blur",o._blur);
  load(0);
  cl.focus({preventScroll:true});
}
function openTrailer(it){
  var ids=(it._trailers||[]).slice(0);
  if(it._trailer&&ids.indexOf(it._trailer)<0)ids.unshift(it._trailer);
  if(!ids.length)return;
  trailerOverlay(it,ids);
}
function showDetail(it){
  hydrate(it);
  var src=activeSource(),playBtn,trailerBtn,castBox,meta,plot;
  showDialog(function(d){
    var bg=el("div","bg"),sh=el("div","shade"),ar=el("div","art"),tx=el("div","txt");
    var iniD=(String(it.name||"").replace(/[^0-9A-Za-z\u0600-\u06FF]+/g," ").replace(/^\s+/,"").charAt(0)||"").toUpperCase();
    artChain(bg,[it.backdrop,it.logo],{initial:""});
    /* 0.9.167: the poster was drawn with contain inside a box of a different shape,
     so the picture stopped short of the box edge and the leftover strip was
     filled with the top of the same poster again. It covers its box now, once,
     whatever shape the provider sent. */
    artChain(ar,[it.logo,it.backdrop],{initial:iniD,size:"cover"});
    if(tmdbKey())tmdbLookup(it,function(m){
      if(!m)return;
      if(!it.logo&&m.poster)artChain(ar,["https://image.tmdb.org/t/p/w500"+m.poster],{initial:iniD,size:"contain"});
      if(!it.backdrop&&m.back)artChain(bg,["https://image.tmdb.org/t/p/w1280"+m.back],{initial:iniD});
    });
    var wrap=el("div","det nobd");wrap.appendChild(bg);wrap.appendChild(sh);wrap.appendChild(ar);wrap.appendChild(tx);d.appendChild(wrap);
    tx.appendChild(el("h1","",it.name||""));
    meta=el("div","meta",typeLabel(it.type)+(it.cat?" \u00B7 "+it.cat:""));tx.appendChild(meta);
    plot=el("div","plot","");plot.setAttribute("dir","auto");tx.appendChild(plot);
    var prg=Store.progressOf(it),canRes=it.type!=="series"&&prg&&prg.dur>0&&prg.pos>10&&prg.pos<prg.dur-30;
    playBtn=btn(tx,it.type==="series"?"Episodes":(canRes?"Resume":"Play"),function(){if(it.type==="series"){episodesDialog(it,null,true);}else{player.ret={movie:it};closeDialog();playWithCtx(it);}},true);
    /* Trailer sits next to Play and only appears when a trailer id is known,
       so no title ever shows a button that does nothing. */
    trailerBtn=el("button","btn f trailer","\u25B6  "+I18N.t("Trailer"));
    trailerBtn.style.display="none";
    trailerBtn.onclick=function(){openTrailer(it);};
    tx.appendChild(trailerBtn);
    var fav=btn(tx,Store.isFav(it)?I18N.t("\u2665 In favourites"):I18N.t("\u2661 Add to favourites"),function(){Store.toggleFav(it);fav.textContent=Store.isFav(it)?I18N.t("\u2665 In favourites"):I18N.t("\u2661 Add to favourites");});
    /* 0.9.119: More like this as its own screen, third in the row after Play and
       the favourites button. It only exists when there is something to show, so
       no title ever opens an empty screen. Back comes here again. */
    var likeList=similarMix(it);
    if(likeList.length){
      btn(tx,"\u25A6  "+I18N.t("More Like This"),function(){
        closeDialog();
        openGrid(I18N.t("More Like This"),likeList,true,false);
        st.gridBack=function(){showDetail(it);};
      });
    }
    btn(tx,"Back",function(){backNav();});
    castBox=el("div","castwrap");castBox.style.display="none";tx.appendChild(castBox);
    d.appendChild(hintsBox([["OK","Play"],["Back",""]]));
    var more=el("div","more");more.appendChild(el("h3","","More like this"));var mstrip=el("div","mstrip");more.appendChild(mstrip);
    /* 0.9.119: the row is gone from both detail pages; the button in the row
       above is the only way in. The strip is still built because the placing
       code below works on it, but it is never attached to the page. */
    var placeMore=function(){
      try{
        var bs=tx.querySelectorAll(".btn"),last=bs[bs.length-1];
        if(!last)return;
        var bottom=tx.offsetTop+last.offsetTop+last.offsetHeight+26;
        /* the cast row sits under the buttons and grows the column, so the
           strip is placed below whichever of the two ends lower */
        if(castBox.style.display!=="none"&&castBox.offsetHeight>0){
          var cb=tx.offsetTop+castBox.offsetTop+castBox.offsetHeight+22;
          if(cb>bottom)bottom=cb;
        }
        /* 0.9.107: the strip is 1150 wide and ends left of the poster, so it may
           sit straight under the buttons; waiting for the poster's bottom left a
           tall empty band on movies with no cast row. */
        var room=1080-bottom-18;
        /* 0.9.118: this ran thirty milliseconds after the page opened, then
           again whenever the text column changed height, and it hid the strip
           as soon as the plot and the cast row pushed it below 200 pixels of
           room. That is the row that appeared and then vanished. The cast row
           is the one that gives way now: it is capped so the strip keeps its
           place, and the strip only hides when there is no room for it at all. */
        if(room<200&&castBox.style.display!=="none"&&castBox.offsetHeight>0&&!placeMore.capped){
          placeMore.capped=true;
          var cut=Math.max(0,castBox.offsetHeight-(200-room));
          castBox.style.maxHeight=Math.round(cut)+"px";
          castBox.style.overflow="hidden";
          placeMore();
          return;
        }
        if(room<130){more.style.display="none";return;}
        more.style.display="block";
        more.style.top=Math.round(bottom)+"px";more.style.bottom="auto";
        /* 0.9.107: the OK/Back hint line sits at the bottom of the dialog. On a
           movie with a cast row the strip used to grow over it and hide the only
           remote guidance on the page, so it now stops above the hint line. */
        var h3=more.querySelector("h3");
        var headH=h3?(h3.offsetHeight+10):40;
        var avail=1026-Math.round(bottom)-headH;
        if(avail<200){more.style.display="none";return;}
        mstrip.style.height=Math.min(296,avail)+"px";
      }catch(e){}
    };
    setTimeout(placeMore,30);setTimeout(placeMore,300);setTimeout(placeMore,900);setTimeout(placeMore,1500);
    /* The plot arrives from the provider after the buttons are laid out and
       pushes them down, so the strip is re-placed whenever the text column
       changes height instead of only once. */
    try{
      if(window.ResizeObserver){new ResizeObserver(placeMore).observe(tx);}
    }catch(e){}
    /* 0.9.92: the same two chevrons and the same focus-follow as a row, so this
       strip is never clipped at the edge with no way to reach the rest. */
    rowArrows(more,mstrip);
    mstrip.addEventListener("focusin",function(e){
      var t=e.target;
      if(t&&t.classList&&t.classList.contains("card")){
        var cr=t.getBoundingClientRect(),sr=mstrip.getBoundingClientRect();
        if(cr.left<sr.left+30||cr.right>sr.right-30){try{t.scrollIntoView({inline:"nearest",block:"nearest"});}catch(err){}}
      }
      rowEdges(mstrip);
    });
    mstrip.addEventListener("scroll",function(){rowEdges(mstrip);});
    d._more=function(genre){
      /* 0.9.118: the row is painted once when the page opens, then repainted
         when the provider's genre arrives. The genre pass scores against the
         categories, and a genre word that no category carries scores nothing,
         so the second pass came back empty and hid a row that was already on
         screen. A genre pass may add to the row but never empty it. */
      var sims=similarTo(it,genre);
      if(!sims.length&&genre)sims=similarTo(it,"");
      mstrip.textContent="";
      if(!sims.length){more.style.display="none";return;}
      more.style.display="block";
      sims.forEach(function(x){mstrip.appendChild(card(x,sims));});
      setTimeout(function(){rowEdges(mstrip);},40);
    };
    d._more("");
    d._state={info:null,tmdbRating:0};
    var paintMeta=function(){
      var info=d._state.info||{},bits=metaBits(it,info);
      if(!(Parse.ratingOf(info)>0)&&d._state.tmdbRating>0)bits.push("\u2605 "+d._state.tmdbRating.toFixed(1)+"/10 "+I18N.t("TMDB"));
      meta.textContent=bits.join(" \u00B7 ");
    };
    d._extras=function(x){
      if(!x||!tx.parentNode)return;
      if(!(Parse.ratingOf(d._state.info)>0)&&x.rating>0)d._state.tmdbRating=x.rating;
      paintMeta();
      if(x.trailer){it._trailer=x.trailer;it._trailers=x.trailers||[];trailerBtn.style.display="";}
      if(x.cast&&x.cast.length){
        castBox.textContent="";
        castBox.appendChild(el("div","casth","Cast"));
        var strip=el("div","cast");castBox.appendChild(strip);
        x.cast.slice(0,16).forEach(function(p){
          var m=el("div","castm"),av=el("div","cav");
          var noPhoto=function(){av.textContent=initials(p.name);av.style.background="#262b39";};
          /* 0.9.46: no photo from the provider or TMDB? Ask Wikipedia (free, no key) and keep the initials until it answers. */
          var wiki=function(){noPhoto();personPhoto(p.name,function(u){if(!u||!av.parentNode)return;var wi=document.createElement("img");wi.alt="";wi.onload=function(){av.textContent="";av.style.background="";av.style.color="";av.appendChild(wi);};wi.src=u;});};
          if(p.photo){
            var pim=document.createElement("img");pim.alt="";pim.onerror=function(){if(pim.parentNode)pim.parentNode.removeChild(pim);wiki();};pim.src=p.photo;av.appendChild(pim);
          }else wiki();
          m.appendChild(av);
          var cnEl=el("div","cn");cnEl.appendChild(el("span","",p.name));m.appendChild(cnEl);
          var cr=el("div","cr",p.role||"\u00A0");if(p.role)cr.title=p.role;m.appendChild(cr);
          strip.appendChild(m);
        });
        castBox.style.display="block";
      }
      placeMore();setTimeout(placeMore,80);setTimeout(placeMore,400);
    };
    d._fill=function(info){
      if(!info)return;
      d._state.info=info;
      paintMeta();
      plot.textContent=langClean(String(info.plot||info.description||"").slice(0,400));
      placeMore();setTimeout(placeMore,60);setTimeout(placeMore,400);
      if(d._more&&info.genre)d._more(String(info.genre));
      var b=info.backdrop_path;b=Array.isArray(b)?b[0]:b;if(b){art(bg,b);wrap.classList.remove("nobd");wrap.classList.add("sharp");}
      it.tmdb=it.tmdb||info.tmdb_id||info.tmdb||"";it.imdb=it.imdb||info.imdb_id||"";
      var y=(info.releasedate||info.releaseDate||info.year||"").toString().slice(0,4);if(y)it.year=y;
      var sl=info.subtitles||info.subtitle;if(sl&&!Array.isArray(sl))sl=[sl];
      if(sl&&sl.length&&!it.subs){it.subs=[];sl.forEach(function(x){var u=typeof x==="string"?x:(x&&(x.url||x.file||x.link));if(u&&/^https?:/i.test(u))it.subs.push({url:u,lang:x&&(x.lang||x.language),label:x&&x.label});});}
      var cover=info.movie_image||info.cover;if(cover&&!it.logo){art(ar,cover);if(!b)art(bg,cover);}
      extrasFor(it,info,function(x){var dl=$("dialog");if(dl&&!dl.classList.contains("hidden")&&dl._extras)dl._extras(x);});
    };
  },"detail");
  if(playBtn)playBtn.focus({preventScroll:true});
  if(src&&src.kind==="xtream"){
    ensureInfo(it).then(function(){var d=$("dialog");if(d&&!d.classList.contains("hidden")&&d._fill)d._fill(it._info);});
  }else{
    extrasFor(it,null,function(x){var d=$("dialog");if(d&&!d.classList.contains("hidden")&&d._extras)d._extras(x);});
  }
}

function openItem(it,list){
  if(it.type==="episode"){play([it],0);return;}
  if(it.type==="live"){var l=(list||[it]).filter(function(x){return x.type==="live";});play(l,l.indexOf(it));}
  else{player.ctx=(list&&list.length>1)?list.slice(0,400):null;if(it.type==="series")seriesPage(it);else showDetail(it);}
}
/* Play a movie inside the list it was opened from, so the bar can step to the
   previous or next title in that list. A lone item plays on its own. */
function playWithCtx(it){
  var l=player.ctx;
  if(l&&l.length>1){
    for(var i=0;i<l.length;i++){if(l[i]===it||(l[i]&&it&&l[i].id===it.id)){play(l,i);return;}}
  }
  play([it],0);
}

/* ---------- audio-only playback (Quran radio) ---------- */
function audioEl(){var a=$("audio");return a;}
function audioScreen(it,msg){
  var sc=$("audioscr");if(!sc)return;
  sc.classList.remove("hidden");
  var n=sc.querySelector(".aname");if(n)n.textContent=it?cleanName(it.name):"";
  var sub=sc.querySelector(".asub");if(sub)sub.textContent=msg||"Live recitation";
}
function hideAudioScreen(){var sc=$("audioscr");if(sc)sc.classList.add("hidden");}
function stopAudio(){var a=audioEl();if(!a)return;try{a.pause();}catch(e){}a.onerror=null;a.onended=null;a.removeAttribute("src");try{a.load();}catch(e){}}
function altRadioUrl(u){
  if(!u)return "";
  if(u.indexOf("backup.qurango.net")>=0)return u.replace("backup.qurango.net","qurango.net");
  if(u.indexOf("qurango.net")>=0)return u.replace("qurango.net","backup.qurango.net");
  return "";
}
function playAudio(it){
  var a=audioEl();
  if(!a){osd("This install has no audio element.",true);return;}
  stopAudio();
  player.audio=true;player.hls=null;player.triedAlt=false;
  hideAudioScreen();
  audioScreen(it,"Connecting to the live stream...");
  var tryUrl=function(u){
    a.onerror=function(){
      if(!player.triedAlt){
        var alt=altRadioUrl(u);
        if(alt){player.triedAlt=true;audioScreen(it,"Trying the other server...");tryUrl(alt);return;}
      }
      audioScreen(it,"This stream is not answering right now");
      osd("The radio server did not answer. Try another station, or this one again later.",true);
    };
    a.src=u;try{a.load();}catch(e){}
    var pr=a.play();if(pr&&pr.catch)pr.catch(function(){});
  };
  tryUrl(it.url);
  /* 0.9.31: a surah is a recording, not a live station. It ends, and the next
     surah of the same reciter starts on its own. The sleep timer still wins:
     "end of episode" stops here instead of continuing. */
  var surah=(it.type!=="live");
  if(surah){
    a.onended=function(){
      if(player.sleepM==="ep"){sleepNow();return;}
      if(canNext()){play(player.items,player.idx+1);return;}
      osd(I18N.t("End of the surah list. Back to stop."),true);
    };
  }
  a.onplaying=function(){
    if(surah){audioScreen(it,I18N.t("Surah")+"  \u00B7  "+(player.idx+1)+" / "+player.items.length);osd(cleanName(it.name)+"   (Up/Down: surah, Back: stop)");}
    else{audioScreen(it,"Live recitation");osd(cleanName(it.name)+"   (Up/Down: station, Back: stop)");}
  };
  Store.touch(it);
  showCtl("c_pp");
}
/* ---------- play ---------- */
/* 0.9.67: live channels try several ways to start, one after another, and say so when none works.
   Order: hls.js on the .m3u8, the TV's own player on the .m3u8, then the same Xtream channel as .ts.
   The way that worked is remembered per server. A silent black screen is never the end state. */
function hostOf(u){var m=/^https?:\/\/([^\/]+)/i.exec(u||"");return m?m[1].toLowerCase():"";}
function liveStages(url,eng){
  var st2=[],isH=/\.m3u8(\?|$)/i.test(url),hlsOK=window.Hls&&Hls.isSupported()&&eng!=="native";
  var nat=(player.pin&&player.pin.base===url&&player.pin.url)?player.pin.url:url;
  if(isH){
    if(hlsOK)st2.push({k:"hls",url:url,mode:"hls"});
    st2.push({k:"native",url:nat,mode:"native"});
    if(/\/live\/[^\/]+\/[^\/]+\/\d+\.m3u8(\?.*)?$/i.test(url))st2.push({k:"ts",url:url.replace(/\.m3u8(\?.*)?$/i,".ts"),mode:"native"});
    var pref=(Store.prefs()["fmt:"+hostOf(url)]||"");
    if(pref){st2.sort(function(a,b){return (a.k===pref?0:1)-(b.k===pref?0:1);});}
  } else st2.push({k:"native",url:url,mode:"native"});
  return st2;
}
function stageTeardown(v){
  if(player.hls){try{player.hls.destroy();}catch(e){}player.hls=null;}
  try{Tracks.end();}catch(e){}
  try{v.pause();v.removeAttribute("src");v.load();}catch(e){}
}
function runStages(it,v){
  var tok=(player.stTok=(player.stTok||0)+1),stages=player.stages,i=-1,t0=0,lastT=0,okT=0;
  var host=hostOf(it.url);
  var stop=function(){clearInterval(player.wd);player.wd=0;};
  var fail=function(){
    stop();player.stageNext=null;player.failed=true;stageTeardown(v);
    var msg=hintText("This channel did not start. The server may not support this stream, or the account is in use on another device. Press OK to try again, or Back.");
    try{var as=activeSource(),ui=as&&as.kind==="xtream"&&(acctInfo[as.id]||{}).ui;
      if(ui&&ui.max_connections!=null)msg+="  ("+I18N.t("Connections")+": "+(ui.active_cons!=null?ui.active_cons:"?")+" / "+ui.max_connections+")";}catch(e){}
    msg+="  "+hintText("If this is a 4K or HEVC channel, your TV may not be able to play it. Try an HD channel.");
    osd(msg,true);
  };
  var next=function(){
    if(tok!==player.stTok)return;
    stop();i++;
    if(i>=stages.length){fail();return;}
    var s=stages[i];
    if(i>0){stageTeardown(v);osd(cleanName(it.name)+"   ("+I18N.t("Trying another way to open this channel...")+")",true);}
    if(s.mode==="hls"){
      var h=new Hls();player.hls=h;player.qFix=-1;
      h.on(Hls.Events.ERROR,function(_,d){if(d&&d.fatal&&tok===player.stTok&&player.hls===h)next();});
      h.loadSource(s.url);h.attachMedia(v);
    } else if(player.__reopening){
      /* 0.9.160: a set can ignore a new address that lands in the same breath as
         the old one was dropped. Give the pipeline a moment, then load and play. */
      setTimeout(function(){
        if(tok!==player.stTok)return;
        v.src=s.url;try{v.load();}catch(e){}
        var qn=v.play();if(qn&&qn.catch)qn.catch(function(){});
      },300);
    } else {v.src=s.url;}
    Tracks.begin(v,player.hls,it,function(){if(!$("tracks").classList.contains("hidden"))renderTracks(true);});
    var q=v.play();if(q&&q.catch)q.catch(function(){});
    t0=Date.now();lastT=v.currentTime||0;okT=0;
    player.wd=setInterval(function(){
      if(tok!==player.stTok){stop();return;}
      var ct=v.currentTime||0;
      if(ct>lastT+0.3&&!v.paused){okT++;lastT=ct;}
      if(okT>=2){stop();if(i>0||Store.prefs()["fmt:"+host]){try{Store.setPref("fmt:"+host,s.k);}catch(e){}}return;}
      if(Date.now()-t0>13000){next();}
    },1000);
  };
  player.stageNext=next;
  next();
}
function seriesCtx(it){
  var s=activeSource();
  if(!s||s.kind!=="xtream"||!it||!it.seriesId)return;
  var sid=it.seriesId,curId=it.id,curSeason=it.season,curEp=it.episode;
  seriesInfoP(s,sid).then(function(info){
    if(!info)return;
    var cur=player.items[player.idx];
    if(!cur||cur.type!=="episode"||String(cur.seriesId)!==String(sid))return;
    var eps=Parse.mapEpisodes(s,info,sid);if(eps.length<2)return;
    var ii=(info&&info.info)||{};
    var show=it.show||it.showName||ii.name||"";
    eps.forEach(function(e){e.show=show;if(!e.logo)e.logo=it.logo||"";e.seriesArt=it.logo||it.backdrop||ii.cover||ii.movie_image||"";});
    var k=-1,i;
    if(curId)for(i=0;i<eps.length;i++){if(eps[i].id===curId){k=i;break;}}
    if(k<0)for(i=0;i<eps.length;i++){if(eps[i].season===curSeason&&eps[i].episode===curEp){k=i;break;}}
    if(k<0)return;
    player.items=eps;player.idx=k;
    var ctl=$("ctl");if(ctl&&!ctl.classList.contains("hidden"))updateCtl();
  }).catch(function(){});
}
/* 0.9.134: how long a title is allowed to stay silent before it is treated as
   dead. A provider whose mp4 is not built for streaming sends nothing for a long
   time while the browser hunts for the index at the end of the file, and the app
   used to call that a stall after twelve seconds. It now waits, and only a real
   failure (the element raised an error, or the source is gone) counts at once. */
/* 0.9.136: Xtream panels often report a container extension that does not match
   the file they actually serve, so the address the app builds is a 404 or a file
   the set will not decode, while the same title is fine under another extension.
   Before a title is called unplayable, the other common extension is tried. */
function altExtTry(){
  var it=player.items&&player.items[player.idx];
  if(!it||!it.url)return false;
  var m=/^(.*)\.([A-Za-z0-9]{2,4})(\?.*)?$/.exec(it.url);
  if(!m)return false;
  var cur=m[2].toLowerCase();
  player.triedExt=player.triedExt||[];
  var cand=["mp4","mkv","avi"].filter(function(x){return x!==cur&&player.triedExt.indexOf(x)<0;});
  if(!cand.length)return false;
  var nx=cand[0];
  player.triedExt.push(nx);
  it.url=m[1]+"."+nx+(m[3]||"");
  reopenNow();
  return true;
}
function reopenNow(){
  var its=player.items,ix=player.idx;
  if(!its||!its[ix])return false;
  player.__reopenAt=Date.now();
  player.__reopening=1;
  try{play(its,ix);}finally{player.__reopening=0;}
  return true;
}
function vodLoadCheck(){
  var v=$("video");
  if(!v||v.readyState>=2||!player.loading)return;
  var hard=!!v.error||v.networkState===3;
  /* 0.9.135: is the element fetching anything at all? A slow provider still
     reports metadata, buffered data or an open connection. An element with none
     of those is stuck, and waiting longer does not help it. */
  var moving=v.readyState>=1||v.networkState===2||(v.buffered&&v.buffered.length>0);
  if(!hard&&!moving&&!player.started&&altExtTry())return;
  if(!hard&&!moving&&!player.started&&(player.reopens||0)<2){
    player.reopens=(player.reopens||0)+1;
    if(reopenNow())return;
  }
  if(!hard&&(player.loadWait||0)<2){
    player.loadWait=(player.loadWait||0)+1;
    osd(I18N.t("Still loading from your provider..."),true);
    player.loadT=setTimeout(vodLoadCheck,30000);
    return;
  }
  if(player.vodReloads<3)vodReload(player.pendingSeek||player.lastPos||0,I18N.t("The stream stopped answering. Reconnecting..."));
  else osd(hintText("This episode is not answering yet. Press Back and open it again."),true);
}
/* 0.9.159: a set can ignore the play() issued in the same breath as an address
   change, so a channel picked from the quality list came back paused with the
   big play button on screen. While the app wants the picture running, ask the
   element again until it is: after a quality change, and if opening a panel
   left it paused. A pause the viewer asked for sets wantPlay off, so this never
   fights the remote. */
function wantKick(){
  var v=$("video");
  if(!v||!player.wantPlay||player.audio)return;
  if(document.hidden)return;
  var pl=$("player");if(!pl||pl.classList.contains("hidden"))return;
  if(!v.paused)return;
  try{var q=v.play();if(q&&q.catch)q.catch(function(){});}catch(e){}
}
function kickOn(){
  clearInterval(player.kickT);
  player.kickT=setInterval(wantKick,600);
}
function play(items,idx){
  if(idx<0||!items[idx])return;
  /* 0.9.89: a row the provider gave no stream id for used to be handed to the
     player as an empty url, which asked the server for "/undefined". Say so
     instead of opening a stream that cannot exist. */
  if(!items[idx].url){osd(I18N.t("This row has no stream from your provider."),true);return;}
  /* 0.9.120: hls.js is not part of the launch any more. If a stream needs it
     and it is not here yet, fetch it once and start the stream when it lands. */
  if(!window.Hls&&window.ensureScript&&!window.__hlsTry&&/\.m3u8(\?|$)/i.test(items[idx].url||"")){
    window.__hlsTry=1;
    setStatus(I18N.t("Starting..."));
    window.ensureScript("js/hls.min.js",function(ok){
      window.__hlsTry=0;
      if(!ok){osd(I18N.t("Could not play this channel here"),true);return;}
      play(items,idx);
    });
    return;
  }
  if(window.__pvStop)window.__pvStop();
  /* 0.9.74: stop the old item while the player still points at it, so its own
     position is saved to it and not carried into the episode being opened. */
  stopMedia();
  player.wantPlay=true;kickOn();
  closeEpPanel();closeMore();
  player.items=items;player.idx=idx;stopNextUp();
  /* 0.9.110: an episode opened on its own - from Continue watching, history or a
     search result - had no list behind it, so the bar had no Episodes button and
     no next episode. The series is fetched in the background and attached. */
  if(items.length===1&&items[idx].type==="episode"&&items[idx].seriesId)seriesCtx(items[idx]);
  var it=items[idx],v=$("video");
  /* 0.9.154: a channel or title started from a list (Live TV, a category, search
     results, favourites, a Home row) used to leave no record of where it was
     started, so Back fell through to Home. The page he is on is remembered here
     unless the caller already named a page to come back to. */
  if(!player.ret)player.ret={page:histSnap()};
  $("player").classList.remove("hidden");
  markPlaying();
  applyAspect();try{v.playbackRate=1;v.preload="auto";}catch(e){}
  player.live=(it.type==="live");
  osd(cleanName(it.name)+(player.live?(items.length>1?"   (Up/Down: channel, Info: audio and subtitles)":"   (Info: audio and subtitles)"):"   (Up: audio and subtitles)"));
  var url=it.url,isHls=/\.m3u8(\?|$)/i.test(url),eng=Store.prefs().engine||"hlsjs";
  player.isHls=isHls;player.fellBack=false;
  /* 0.9.163: he asked for no quality choice at all: the picture is whatever the
     stream provides, so the app no longer reads or offers qualities here. */
  /* 0.9.135: a new title has not started yet. This stayed true from the previous
     film, so the checks that decide whether to open it again never ran. */
  player.started=false;player.loadWait=0;
  if(!player.__reopening)player.triedExt=[];
  /* 0.9.27: Quran radio is a plain Shoutcast MP3 stream, not video. It plays in
     its own audio element and gets a simple listening screen, so the video
     player's "cannot play" path never runs for it. */
  if(it.quran){playAudio(it);return;}
  player.stages=null;player.failed=false;clearInterval(player.wd);
  player.vodReloads=0;player.pendingSeek=null;player.pauseAt=0;player.lastPos=0;clearInterval(player.stallT);
  if(!player.__reopening)player.reopens=0;
  if(player.live&&!it.quran&&/^https?:/i.test(url))player.stages=liveStages(url,eng);
  if(player.stages){runStages(it,v);}
  else if(isHls&&eng!=="native"&&window.Hls&&Hls.isSupported()){
    player.hls=new Hls();player.qFix=-1;player.hls.loadSource(url);player.hls.attachMedia(v);
    player.hls.on(Hls.Events.ERROR,function(_,d){
      if(!d.fatal)return;
      if(!player.fellBack&&player.hls){ // hls.js could not play it: try the TV's built-in player once
        player.fellBack=true;try{player.hls.destroy();}catch(e){}player.hls=null;Tracks.end();
        v.src=url;Tracks.begin(v,null,it,function(){if(!$("tracks").classList.contains("hidden"))renderTracks(true);});
        var q=v.play();if(q&&q.catch)q.catch(function(){});osd(it.name+"   (using the TV's built-in player)");
      } else if(!player.live&&!player.audio){player.fellBack=false;vodReload(player.lastPos||v.currentTime,I18N.t("The stream stopped answering. Reconnecting..."));}
      else osd("Cannot play this stream ("+d.type+")",true);
    });
  } else v.src=url;
  if(!player.stages)Tracks.begin(v,player.hls,it,function(){if(!$("tracks").classList.contains("hidden"))renderTracks(true);});
  Store.touch(it);
  player.startAt0=false;
  if(!player.live){
    var pr=Store.progressOf(it);
    if(pr&&pr.pos>20&&pr.dur>0&&pr.pos<pr.dur-60){player.pendingSeek=pr.pos;osd(it.name+"   ("+I18N.t("Resumed at")+" "+fmt(pr.pos)+")",true);}
    else player.startAt0=true;
    player.progT=setInterval(saveProgress,5000);
    startVodWatch(v);
  }
  player.loading=!player.live;
  var p=v.play();if(p&&p.catch)p.catch(function(){});
  showCtl(player.live?"c_pp":"c_seek");
  /* 0.9.31: while a title is opening the screen is black; say what is happening
     and say so again if the stream never starts, instead of leaving it silent. */
  clearTimeout(player.loadT);
  if(!player.live){
    osd(I18N.t("Loading..."),true);
    player.loadWait=0;
    var clearLoad=function(){player.loading=false;player.started=true;player.loadWait=0;player.reopens=0;clearTimeout(player.loadT);fadeOsd();};
    v.onplaying=clearLoad;v.onloadeddata=clearLoad;v.addEventListener("timeupdate",function tu(){if(v.currentTime>0.3&&!v.paused){v.removeEventListener("timeupdate",tu);clearLoad();}});
    player.loadT=setTimeout(vodLoadCheck,15000);
  }
  /* 0.9.79: a stream that goes quiet mid-episode used to freeze the picture with
     no word at all. Say it is buffering, and take the word back when frames move. */
  v.onwaiting=function(){if(player.live||player.audio||player.loading)return;osd(I18N.t("Buffering..."),true);};
  v.onplaying=function(){player.loading=false;fadeOsd();};
  v.onerror=function(){clearTimeout(player.loadT);if(player.stages&&player.stageNext){player.stageNext();return;}
    /* 0.9.134: a title that fails on the very first ask is retried by itself,
       quietly, before anything is said on screen. This is the leaving and
       re-entering he was doing by hand: the same URL, asked again a moment
       later, usually plays. */
    if(!player.live&&!player.audio&&!player.started&&altExtTry()){clearTimeout(player.loadT);return;}
    if(!player.live&&!player.audio&&!player.started&&(player.reopens||0)<2){clearTimeout(player.loadT);player.reopens=(player.reopens||0)+1;setTimeout(function(){if(!player.started)reopenNow();},700);return;}
    if(!player.live&&!player.audio&&(player.lastPos>1||v.currentTime>1)){vodReload(player.lastPos||v.currentTime,I18N.t("The stream stopped answering. Reconnecting..."));return;}
    osd(I18N.t("Cannot play this stream."),true);};
}
function saveProgress(){
  var it=player.items[player.idx],v=$("video");
  if(v){v.onended=function(){
    if(player.sleepM==="ep"){sleepNow();return;}
    if(autoplayOn()&&hasNext())showNextUp();
  };}
  paintTitle();sleepTick();
  if(v&&!player.live)player.lastPos=v.currentTime||0;
  if(player.vodReloads&&v&&v.currentTime>60)player.vodReloads=0;
  if(!it||player.live||!isFinite(v.duration)||v.duration<=0||v.currentTime<1)return;
  var pos=v.currentTime>v.duration-30?0:v.currentTime;
  Store.touch(it,pos,v.duration);
  if(it.type==="series"||it.season||it.ep){
    if(v.currentTime>=v.duration*0.9||v.currentTime>v.duration-30){if(Store.watched(it)!==true)Store.setWatched(it,true);}
    /* 0.9.150: watching a finished episode again takes its mark off once he is
       a minute in, so a replay is not still sitting there as finished */
    else if(Store.watched(it)===true&&v.currentTime>60)Store.setWatched(it,false);
  }
}
function stopMedia(){clearInterval(player.wd);player.wd=0;clearInterval(player.kickT);player.kickT=0;player.wantPlay=false;clearInterval(player.stallT);player.stallT=0;player.stTok=(player.stTok||0)+1;player.stageNext=null;scrubEnd();stopAudio();hideAudioScreen();if(player)player.audio=false;var v=$("video");clearInterval(player.progT);try{saveProgress();}catch(e){}Tracks.end();closeTracks();if(player.hls){try{player.hls.destroy();}catch(e){}player.hls=null;}try{v.pause();}catch(e){}v.removeAttribute("src");try{v.load();}catch(e){}}
/* ---------- 0.9.68: the stream picks itself up ----------
   A provider closes an idle session, so coming back from a long pause left a
   dead picture and the only way out was to restart the app. The stream is now
   asked for again by itself and the picture returns at the same second. */
function vodReload(at,why){
  var v=$("video"),it=player.items[player.idx];
  if(!v||!it||player.live||player.audio)return;
  if(player.vodReloads>=3){osd(I18N.t("Cannot play this stream."),true);return;}
  player.vodReloads++;
  var pos=Math.max(0,at||0);
  player.pendingSeek=pos;player.lastPos=pos;
  if(why)osd(why,true);
  clearTimeout(player.loadT);
  if(player.hls){try{player.hls.destroy();}catch(e){}player.hls=null;}
  try{Tracks.end();}catch(e){}
  try{v.pause();v.removeAttribute("src");v.load();}catch(e){}
  var url=it.url,isHls=/\.m3u8(\?|$)/i.test(url),eng=Store.prefs().engine||"hlsjs";
  if(isHls&&eng!=="native"&&window.Hls&&Hls.isSupported()){
    var h=new Hls();player.hls=h;player.qFix=-1;h.loadSource(url);h.attachMedia(v);
    h.on(Hls.Events.ERROR,function(_,d){if(d&&d.fatal&&player.hls===h){player.hls=null;try{v.src=url;var q2=v.play();if(q2&&q2.catch)q2.catch(function(){});}catch(e){}}});
  } else v.src=url;
  Tracks.begin(v,player.hls,it,function(){if(!$("tracks").classList.contains("hidden"))renderTracks(true);});
  var q=v.play();if(q&&q.catch)q.catch(function(){});
  /* 0.9.134: the reload gets the same deadline as an opening. Before this a
     reload that hung left "Reconnecting to the stream..." on the screen with
     nothing behind it, because the only watchdog had been cleared. */
  player.loading=true;player.loadWait=0;
  clearTimeout(player.loadT);player.loadT=setTimeout(vodLoadCheck,20000);
  updateCtl();
}
function startVodWatch(v){
  clearInterval(player.stallT);var lastT=-1,still=0;
  player.stallT=setInterval(function(){
    if(player.live||player.audio||!v)return;
    if($("player").classList.contains("hidden"))return;
    /* 0.9.134: opening a title is not a stall. This watcher counted the first
       buffer as a dead stream and reloaded after twelve seconds, which is the
       "Reconnecting to the stream..." line he saw on so many movies. It watches
       only once the picture has actually started. */
    if(player.loading||!player.started){still=0;lastT=v.currentTime||0;return;}
    if(v.paused||v.seeking||scrub.on){still=0;lastT=v.currentTime||0;return;}
    var ct=v.currentTime||0;
    if(Math.abs(ct-lastT)>0.25){lastT=ct;still=0;return;}
    if(++still<6)return;
    still=0;vodReload(ct,I18N.t("Reconnecting to the stream..."));
  },2000);
}
function wireVideoA(){
  var v=document.getElementById("video");if(!v)return;
  v.addEventListener("webkitendfullscreen",function(){setTimeout(function(){try{rearmPageScroll();}catch(e){}},60);});
  v.addEventListener("loadedmetadata",function(){
    if(player.pendingSeek==null){
      /* 0.9.74: a new item with no saved progress of its own starts at 00:00. The
         element kept the old position when the next episode reused it. */
      if(player.startAt0&&!player.live){player.startAt0=false;try{v.currentTime=0;}catch(e){}}
      return;
    }
    var t=player.pendingSeek;player.pendingSeek=null;player.startAt0=false;
    try{v.currentTime=t;}catch(e){}
  });
  v.addEventListener("pause",function(){player.pauseAt=Date.now();});
  v.addEventListener("play",function(){
    var p0=player.pauseAt;player.pauseAt=0;
    if(!p0||player.live||player.audio)return;
    if(Date.now()-p0<=60000)return;
    /* 0.9.167: a long pause is not a dead stream. A paused element keeps its
       buffer, and reloading it threw that buffer away and re-asked the provider
       for the same second, which he saw as buffering every time he came back to
       a film after a minute. The stream is only reopened when the element really
       has nothing to resume from. */
    if(!v.error&&v.readyState>=2)return;
    vodReload(v.currentTime||player.lastPos||0,I18N.t("Reconnecting to the stream..."));
  });
}
wireVideoA();
/* 0.9.167: leaving the player used to blank the picture first and build the page
   afterwards, so the screen was black for as long as the page behind it took to
   exist - a flash on a movie, the whole provider round trip on a series. The
   last frame is held now: the element is only paused, everything that could
   reopen the stream is stopped, and the media is released once the player is
   hidden and the page behind it is on screen. */
function freezeForReturn(){
  clearInterval(player.wd);player.wd=0;clearInterval(player.kickT);player.kickT=0;
  clearInterval(player.stallT);player.stallT=0;clearInterval(player.progT);player.progT=0;
  clearTimeout(player.loadT);clearTimeout(player.osdTimer);
  player.wantPlay=false;player.stTok=(player.stTok||0)+1;player.stageNext=null;player.loading=false;
  try{scrubEnd();}catch(e){}
  try{saveProgress();}catch(e){}
  try{$("video").pause();}catch(e){}
}

function releaseMedia(){setTimeout(function(){try{stopMedia();}catch(e){}try{rearmPageScroll();}catch(e){}},40);}
/* 0.9.205: a phone has no Back key. The picture used to sit under the app bar and
   the browser's own back gesture walked out of the app instead of closing the
   channel. While a title is open the page carries a playing class, which the
   phone stylesheet uses to take the bar and the status line out of the layout,
   and it holds one history entry, so the back gesture closes the channel and
   lands back on the list it was opened from. The on-picture arrow closes the
   same way and pops that entry, so the history does not grow while he hops
   between channels. */
function phoneUI(){return document.documentElement.classList.contains("phone");}
/* 0.9.216: the phone bar is as tall as the tabs it holds, and the tabs now wrap.
   The content area starts under the bar whatever height that is, so a wrapped row
   never covers the page and a single row never leaves a gap. */
/* 0.9.246: a home screen bookmark opens in Safari with the toolbar collapsed, and the
   viewport unit resolves taller there than the area that is actually visible, so
   anything sized with 100dvh ran past the bottom and was cut. The visible height is
   published once as --vhh and the phone layout sizes itself from that instead. */
function phoneVisibleHeight(){
  try{
    var h=(window.visualViewport&&window.visualViewport.height)||window.innerHeight||0;
    if(h>0)document.documentElement.style.setProperty("--vhh",Math.round(h)+"px");
  }catch(e){}
}
window.__vhh=phoneVisibleHeight;
phoneVisibleHeight();
try{
  if(window.visualViewport){visualViewport.addEventListener("resize",phoneVisibleHeight);visualViewport.addEventListener("scroll",phoneVisibleHeight);}
  window.addEventListener("resize",phoneVisibleHeight);
  window.addEventListener("orientationchange",phoneVisibleHeight);
}catch(e){}
function phoneHeaderFit(){
  if(!phoneUI())return;
  /* 0.9.232: the page must start at the top, or a sticky header is already shifted
     up before anything is touched. 0.9.234: never while a title is open. The bar is
     measured again on every resize, and a resize is exactly what iOS sends when the
     system player or a picture in picture window opens, so this was moving the page
     under a playing video. */
  if(!document.body.classList.contains("playing")){
    try{if(window.scrollY)window.scrollTo(0,0);}catch(e){}
  }
  var t=$("top");if(!t)return;
  var h=Math.round(t.getBoundingClientRect().height);
  if(h>0)document.documentElement.style.setProperty("--hh",h+"px");
}
/* 0.9.238: a home screen bookmark opens in Safari with the toolbar collapsed, and
   the page sat too high there while a normal tab and the app icon were fine. That is
   a third viewport mode, and the numbers that decide the header's place differ in it:
   the visual viewport height and offset, the safe area inset, and how far the page has
   scrolled under the toolbar. Rather than guess at which one moves, ?vvdebug=1 puts
   those numbers on one line at the top of the screen. Nothing changes without it. */
function vvDebugOn(){try{return /[?&]vvdebug=1(&|$)/.test(String(location.search||""));}catch(e){return false;}}
function vvDebugStrip(){
  if(!vvDebugOn())return;
  var d=document.createElement("div");
  d.id="vvdbg";
  d.style.cssText="position:fixed;left:0;right:0;top:0;z-index:99999;background:#000;color:#5f5;font:11px/1.35 monospace;padding:4px 6px;white-space:pre-wrap;direction:ltr;text-align:left";
  function upd(){
    var vv=window.visualViewport,inset=0;
    try{
      var pr=document.createElement("div");
      pr.style.cssText="position:absolute;top:0;left:0;width:1px;height:env(safe-area-inset-top,0px);visibility:hidden";
      document.body.appendChild(pr);inset=pr.getBoundingClientRect().height;
      if(pr.parentNode)pr.parentNode.removeChild(pr);
    }catch(e){}
    var hh="";try{hh=getComputedStyle(document.documentElement).getPropertyValue("--hh");}catch(e){}
    d.textContent="innerH "+window.innerHeight+"  vvH "+(vv?Math.round(vv.height):"none")+"  vvTop "+(vv?Math.round(vv.offsetTop):"none")+
      "  insetTop "+Math.round(inset)+"  scrollY "+Math.round(window.scrollY)+"  standalone "+(window.navigator.standalone?"yes":"no")+
      "  screen "+screen.width+"x"+screen.height+"  hh "+String(hh||"?").replace(/\s/g,"");
  }
  try{
    upd();document.body.appendChild(d);
    if(window.visualViewport){visualViewport.addEventListener("resize",upd);visualViewport.addEventListener("scroll",upd);}
    window.addEventListener("resize",upd);
    window.addEventListener("orientationchange",upd);
  }catch(e){}
}
window.__vvDebug=vvDebugStrip;
vvDebugStrip();
if(phoneUI()){
  window.addEventListener("resize",phoneHeaderFit);
  window.addEventListener("orientationchange",phoneHeaderFit);
  setTimeout(phoneHeaderFit,0);
  try{new MutationObserver(phoneHeaderFit).observe($("tabs"),{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});}catch(e){}
}
/* 0.9.215: on iOS the system player only takes the picture the first time a video
   element plays. The second channel opened on the same element stayed in the page,
   with no full screen and no picture in picture, which is what he saw after closing
   a channel and picking another one. Every open asks the system player again, in
   the same tap that starts the stream. */
/* 0.9.215: coming back from the system player left the list locked. The element
   the list scrolls in is the same one the player covers, and the system player
   hands it back with its scrolling stopped. The container is re-armed after every
   close, so the grid scrolls again on the first tap after a channel. */
/* 0.9.218: after the system player exits, the page comes back frozen: the list
   does not move and the next tap is not a gesture from a live page, which is why
   iOS never hands the second channel over. The scroll container is checked, not
   assumed: a probe scrolls it by two pixels and reads the value back. If it did
   not move, the node is rebuilt, and if that fails the page around it is. */
function scrollAlive(c){
  if(!c)return true;
  if(c.scrollHeight<=c.clientHeight+2)return true;
  var y=c.scrollTop;
  try{c.scrollTop=y+2;}catch(e){return false;}
  var ok=c.scrollTop!==y;
  try{c.scrollTop=y;}catch(e){}
  return ok;
}
function rearmPageScroll(){
  document.body.classList.remove("playing");
  try{
    document.documentElement.style.overflow="";
    document.body.style.overflow="";
    document.body.style.position="";
    document.documentElement.style.position="";
  }catch(e){}
  var c=$("content");
  if(!c){player.scrollAlive=null;return null;}
  var y=c.scrollTop||0;
  try{c.style.webkitOverflowScrolling="touch";}catch(e){}
  if(scrollAlive(c)){player.scrollAlive=true;return true;}
  /* the scroll node is dead: rebuild it */
  try{
    c.style.display="none";void c.offsetHeight;
    c.style.display="";void c.offsetHeight;
    c.style.webkitOverflowScrolling="auto";void c.offsetHeight;
    c.style.webkitOverflowScrolling="touch";
    c.scrollTop=y;
  }catch(e){}
  if(scrollAlive(c)){player.scrollAlive=true;return true;}
  /* still dead: take the page apart for one frame */
  try{
    ["app","main"].forEach(function(id){
      var e=$(id);if(!e)return;
      var d=e.style.display;
      e.style.display="none";void e.offsetHeight;
      e.style.display=d||"";
    });
    c.scrollTop=y;
    void c.offsetHeight;
  }catch(e){}
  player.scrollAlive=scrollAlive(c);
  return player.scrollAlive;
}
/* the page has been through a fullscreen or visibility cycle: every way back in
   re-arms it, whether the player is closed by our arrow, by Safari's X, or by the
   app being brought back to the front */
function wakePage(){
  var pl=$("player");
  if(pl&&!pl.classList.contains("hidden"))return;
  try{rearmPageScroll();}catch(e){}
}
window.addEventListener("pageshow",function(){setTimeout(wakePage,0);});
window.addEventListener("focus",function(){setTimeout(wakePage,0);});
document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible")setTimeout(wakePage,60);});
document.addEventListener("fullscreenchange",function(){setTimeout(wakePage,60);});
document.addEventListener("webkitfullscreenchange",function(){setTimeout(wakePage,60);});


function markPlaying(){
  document.body.classList.add("playing");
  if(!phoneUI())return;
  try{if(!(history.state&&history.state.mimoPlayer)){player.histOn=true;history.pushState({mimoPlayer:1},"",location.href);}}catch(e){}
}
function unmarkPlaying(){
  document.body.classList.remove("playing");
  if(!player.histOn)return;
  player.histOn=false;
  try{if(history.state&&history.state.mimoPlayer)history.back();}catch(e){}
}
/* the system player tells the page when it has finished with the screen */
window.addEventListener("popstate",function(){
  if(!player.histOn)return;
  player.histOn=false;
  if(!$("player").classList.contains("hidden"))closePlayer();
});
function closePlayer(){
  unmarkPlaying();
  clearTimeout(player.sleepT);player.sleepAt=0;player.sleepM=0;hideCtl();freezeForReturn();
  /* 0.9.123: Back goes straight back to the screen the title came from. Home
     used to be redrawn first (refreshProgress) and the player was hidden at
     once, so the picture flashed Home and then jumped to the episode list. */
  var r=player.ret;player.ret=null,it0=player.items[player.idx]||{};
  /* 0.9.152: an episode started from the show page goes back to the show page,
     with the same season and the same list offset. It used to fall through to
     the episode list page, which has its own row size, so the screen came back
     looking like a different one. */
  if(r&&r.fromSeries){
    player.returning=true;
    var done2=false;
    var fin2=function(){if(done2)return;done2=true;clearInterval(iv2);clearTimeout(g2);$("player").classList.add("hidden");try{pumpImgs();}catch(e){}releaseMedia();
      /* a remote can send Back twice for one press; keep swallowing for a moment */
      setTimeout(function(){player.returning=false;},700);};
    var g2=setTimeout(function(){fin2();restoreFocus();},3000);
    var iv2=setInterval(function(){var dl=$("dialog");if(dl&&!dl.classList.contains("hidden"))fin2();},25);
    try{seriesPage(r.series,{season:r.season,top:r.listTop});}catch(e){fin2();restoreFocus();}
    return;
  }
  /* 0.9.154: a movie played from its own page hid the player first and built the
     page on the next tick, so Home showed in between and the movie page arrived
     after it. The page is built under the last frame of the stream now and the
     player is only hidden once that page is up. */
  if(r&&r.movie){
    player.returning=true;
    var done3=false;
    var fin3=function(){if(done3)return;done3=true;clearInterval(iv3);clearTimeout(g3);$("player").classList.add("hidden");try{pumpImgs();}catch(e){}releaseMedia();
      setTimeout(function(){player.returning=false;},700);};
    var g3=setTimeout(function(){fin3();restoreFocus();},3000);
    var iv3=setInterval(function(){var dl=$("dialog");if(dl&&!dl.classList.contains("hidden"))fin3();},20);
    try{showDetail(r.movie);}catch(e){fin3();restoreFocus();}
    return;
  }
  /* 0.9.154: a channel or title started from a list goes back to that list, at
     the same section and the same position, with the page drawn under the last
     frame so Home is never seen in between. */
  if(r&&r.page){
    player.returning=true;
    try{refreshProgress();}catch(e){}
    try{histRestore(r.page);}catch(e){restoreFocus();}
    $("player").classList.add("hidden");try{pumpImgs();}catch(e){}releaseMedia();
    setTimeout(function(){player.returning=false;},700);
    return;
  }
  var epsRet=null;
  if(r&&r.series&&r.eps){
    var cur=player.items[player.idx];
    epsRet={series:r.series,epId:(cur&&cur.id)||r.epId,season:(cur&&cur.season)||0,listTop:r.listTop};
  }else{
    var as0=activeSource();
    if(it0&&it0.type==="episode"&&it0.seriesId&&as0&&as0.kind==="xtream"){
      epsRet={series:{type:"series",id:"s"+it0.seriesId,seriesId:it0.seriesId,name:it0.show||it0.showName||it0.name,logo:it0.logo||""},epId:it0.id,season:it0.season||0};
    }
  }
  if(epsRet){
    /* the last frame of the episode stays on screen until the episode list is
       ready, so Home is never seen in between */
    player.returning=true;
    var done=false;
    var fin=function(){if(done)return;done=true;clearInterval(iv);clearTimeout(guard);$("player").classList.add("hidden");try{pumpImgs();}catch(e){}releaseMedia();
      setTimeout(function(){player.returning=false;},700);};
    var guard=setTimeout(function(){fin();restoreFocus();},3000);
    var iv=setInterval(function(){var dl=$("dialog");if(dl&&!dl.classList.contains("hidden"))fin();},25);
    try{episodesDialog(epsRet.series,epsRet.epId,false,epsRet.season,epsRet.listTop);}catch(e){fin();restoreFocus();}
    return;
  }
  refreshProgress();$("player").classList.add("hidden");try{pumpImgs();}catch(e){}releaseMedia();
  restoreFocus();
}
/* 0.9.79: an information line that is asked to stay used to stay for ever if
   the call that was supposed to clear it never matched its exact words, and the
   leftovers sat at the top of the picture like a ghost title. Anything that is
   not an error now clears as soon as frames are moving. */
function fadeOsd(){
  var o=$("osd");if(!o)return;
  var tx=o.textContent||"";
  if(/Cannot|not answering|Reconnecting|wrong|expired/i.test(tx))return;
  o.classList.add("fade");var c=$("ccbtn");if(c)c.classList.add("fade");
}
function osd(t,keep){var o=$("osd"),c=$("ccbtn");o.textContent=t;o.classList.remove("fade");c.classList.remove("fade");clearTimeout(player.osdTimer);if(!keep)player.osdTimer=setTimeout(function(){o.classList.add("fade");c.classList.add("fade");},3500);}
function refreshProgress(){if(st.view==="rows"&&st.tab==="home"){var y=$("content").scrollTop;render();$("content").scrollTop=y;}}
/* ---- audio and subtitle panel ---- */
function trackText(r,i,kind){
  var n=Tracks.langName(r.lang),l=(r.label||"").trim(),parts=[];
  if(n)parts.push(n);if(l&&l.toLowerCase()!==n.toLowerCase())parts.push(l);
  return parts.join(" \u00B7 ")||(kind+" "+(i+1));
}
/* ---- player settings pages (inside the side panel) ---- */
(function(){var tp=document.getElementById("tracks");if(tp)tp.addEventListener("focusin",function(e){var f=e.target;if(!f||f.tagName==="INPUT")return;var tt=f.offsetTop,h=f.offsetHeight;if(tt<tp.scrollTop+40)tp.scrollTop=Math.max(0,tt-60);else if(tt+h>tp.scrollTop+tp.clientHeight-40)tp.scrollTop=tt+h-tp.clientHeight+60;});})();
var pickS=null,tpage="tracks",tstack=[],FIND_LANGS=["ar","en","fr","es","tr","de","it","pt","ru","fa","he","ur","hi","id","ms","nl","pl","sv","el","ro","zh","ja","ko","th","vi","cs","hu","bg","sr","hr","da","fi","no","uk","ku","bn"];
var ASPECTS=[["fit","Fit (original shape)"],["fill","Fill screen (crop the edges)"],["stretch","Stretch to screen"],["zoom","Zoom 125%"],["4:3","Force 4:3"]];
/* 0.9.164: short names for the "same as ..." reasons, and one helper that says
   which options cannot change the picture for the stream that is playing. */
var ASPECT_SHORT={fit:"Fit",fill:"Fill",stretch:"Stretch",zoom:"Zoom 125%"};ASPECT_SHORT["4:3"]="Force 4:3";
function aspectSame(k){
  var cur=aspectBox(aspectKey()),bx=aspectBox(k);
  return bx.w===cur.w&&bx.h===cur.h;
}
function aspectCurName(){return ASPECT_SHORT[aspectKey()]||"";}
var SPEEDS=[0.5,0.75,1,1.25,1.5,2],SLEEPS=[0,15,30,45,60,90,120,"ep"];
var findS={lang:"",q:"",results:null,msg:"",busy:false,key:""};
function subEnv(){
  var key=(Store.prefs().subdlKey||"").trim();
  /* 0.9.48: optional default key from the app owner (js/config.js), used only when the user saved none */
  if(!key)key=String((window.APP_CONFIG&&APP_CONFIG.subdlDefaultKey)||"").trim();
  return {key:key,
    text:function(u){return svcOK()?svcFetch(u,"Mimo-IPTV/0.7",15000).then(function(r){if(r.status>=400)throw new Error("HTTP "+r.status);return r.text;}):fetch(u).then(function(r){if(!r.ok)throw new Error("HTTP "+r.status);return r.text();});},
    bin:function(u){
      if(andOK())return andFetch(u,"Mimo-IPTV/0.7",20000).then(function(r){if(r.status>=400)throw new Error("Subtitle server answered "+r.status);return r._buf;});
      if(!svcOK())return fetch(u).then(function(r){if(!r.ok)throw new Error("Subtitle server answered "+r.status);return r.arrayBuffer();});
      return luna("subfetch",{url:u,timeout:20000},26000).then(function(m){
        var parts=[],off=0,chunk=m.chunk||200000;
        var next=function(){if(off>=m.len)return Promise.resolve();return luna("read",{id:m.id,offset:off},15000).then(function(r){parts.push(r.text||"");off+=chunk;return next();});};
        return next().then(function(){return Subs.b64ToBuf(parts.join(""));});
      });
    }};
}
function curItem(){return player.items[player.idx]||{};}
/* Title and, for episodes, S1 E4 plus the episode name, shown with the controls. */
function playerTitle(){
  var it=curItem()||{},t=it.name||"";
  if(it.type==="episode"){
    var sn=(it.season!=null?it.season:""),ep=(it.episode!=null?it.episode:"");
    /* 0.9.31: a provider that sends a season but no episode number used to print
       a dangling "S1 E". Only the parts that exist are shown. */
    var tag=(sn!==""&&ep!=="")?("S"+sn+" E"+ep):(sn!==""?("S"+sn):(ep!==""?("E"+ep):""));
    var nm=it.epName||it.episodeName||"";
    var show=it.showName||it.seriesName||it.show||"";
    var line=(show?show+"  ":"")+(tag?tag:"")+(nm?"  "+nm:"");
    return line||t;
  }
  return t;
}
function paintTitle(){var e=$("ptitle");if(!e)return;var t=playerTitle();e.textContent=t;e.style.display=(t&&ctl.vis)?"block":"none";paintSleep();}
function autoplayOn(){return (Store.prefs().autoplayNext||"on")!=="off";}
function stopNextUp(){var box=$("nextup");if(box){clearInterval(box._t);box.classList.add("hidden");}}
function showNextUp(){
  var box=$("nextup");if(!box||!hasNext())return;
  var nx=player.items[player.idx+1]||{};
  var lab=box.querySelector(".nlabel");
  var t=(nx.type==="episode")?("Next: S"+(nx.season!=null?nx.season:"")+" E"+(nx.episode!=null?nx.episode:"")+(nx.epName||nx.episodeName?"  "+(nx.epName||nx.episodeName):"")):("Next: "+(nx.name||""));
  var n=5;
  box.classList.remove("hidden");
  var tick=function(){
    if(!box||box.classList.contains("hidden"))return;
    if(n<=0){clearInterval(box._t);box.classList.add("hidden");if(hasNext())play(player.items,player.idx+1);return;}
    lab.textContent=t+"  ("+n+")";n--;
  };
  clearInterval(box._t);tick();box._t=setInterval(tick,1000);
}

function findDefaults(){
  var it=curItem();
  if(findS.itemId!==it.id){
    findS.itemId=it.id;findS.results=null;findS.msg="";
    findS.q=Subs.cleanTitle(it.type==="episode"?(it.show||""):(it.name||""));
  }
  if(!findS.lang){var p=Store.prefs().subLang;findS.lang=(p&&p!=="off"&&p!=="on")?p:"ar";}
}
function sleepTick(){paintSleep();if(player.sleepAt||player.sleepM==="ep")setTimeout(sleepTick,30000);}
function sleepLeft(){return player.sleepAt?Math.max(0,Math.round((player.sleepAt-Date.now())/60000)):0;}
function setSleep(m){
  clearTimeout(player.sleepT);clearTimeout(player.sleepWarnT);hideSleepWarn();player.sleepAt=0;player.sleepM=m;player.sleepWarned=false;
  if(m==="ep"){osd("Sleep timer: stop at the end of this episode",true);paintSleep();return;}
  if(m){player.sleepAt=Date.now()+m*60000;
    var left=m*60000;
    if(left>60000)player.sleepWarnT=setTimeout(function(){sleepWarn();},left-60000);
    player.sleepT=setTimeout(function(){sleepNow();},left);
  }
  paintSleep();
}
/* One minute before the timer fires: a visible countdown with Keep watching. */
function sleepWarn(){
  var box=$("sleepwarn");if(!box)return;
  var lab=box.querySelector(".nlabel"),n=60;
  box.classList.remove("hidden");
  var tick=function(){
    if(!box||box.classList.contains("hidden"))return;
    if(n<=0){clearInterval(box._t);box.classList.add("hidden");sleepNow();return;}
    lab.textContent="Sleep timer: stopping in "+n+" s";n--;
  };
  clearInterval(box._t);tick();box._t=setInterval(tick,1000);
}
function hideSleepWarn(){var box=$("sleepwarn");if(box){clearInterval(box._t);box.classList.add("hidden");}}
function sleepNow(){
  var v=$("video");clearTimeout(player.sleepT);clearTimeout(player.sleepWarnT);hideSleepWarn();
  player.sleepAt=0;player.sleepM=0;
  player.wantPlay=false;
  try{if(v){v.pause();}}catch(e){}
  closePlayer();
  st.tab="home";st.view="rows";try{render();}catch(e){}
  setStatus("Sleep timer ended. Playback stopped.");
}
function sleepLabel(){
  if(player.sleepM==="ep")return "Sleep: end of episode";
  if(!player.sleepAt)return "";
  var ms=player.sleepAt-Date.now();
  if(ms<=0)return "";
  var mm=Math.ceil(ms/60000);
  return "Sleep: "+mm+" min";
}
function paintSleep(){
  var t=sleepLabel(),e=$("psleep");
  if(!e)return;
  e.textContent=t;e.style.display=t?"block":"none";
  var mb=$("m_sleep");
  if(mb)mb.textContent=t?t:"Sleep";
  /* 0.9.73: the clock button shows the timer that is running */
  var sl1=sleepLeft(),lab1=player.sleepM==="ep"?"end":(sl1?sl1+"m":"");
  var cs=$("c_sl");if(cs)cs.innerHTML=CLOCK_SVG+(lab1?'<span class="slv">'+lab1+"</span>":"");
  var ms=document.getElementById("m_sleep");if(ms)ms.innerHTML=CLOCK_SVG.replace('width="24" height="24"','width="18" height="18"')+(lab1?'<span class="slv">'+lab1+"</span>":'<span class="slv">Sleep</span>');
}
function aspectKey(){var a=Store.prefs().aspect||"fit";return {contain:"fit",cover:"fill",fill:"stretch"}[a]||a;}
/* 0.9.74: the sheet shows the applied key, the saved value keeps the older names */
function aspectPref(k){return {fit:"contain",fill:"cover",stretch:"fill"}[k]||k;}
/* Sizes the video box itself (the TV draws its video plane from the element's box; object-fit alone is not reliable on webOS) */
/* 0.9.114 diagnostic: the numbers the picture depends on, over the picture for
   twenty seconds after playback starts, so one photo settles the sizing. */
function planeDiag(w,h,ps){
  try{
    var d=document.getElementById("pdiag");if(!d)return;
    var v=document.getElementById("video");
    var r=v.getBoundingClientRect();
    d.textContent="window "+window.innerWidth+"x"+window.innerHeight+"  screen "+((window.screen&&window.screen.width)||0)+"x"+((window.screen&&window.screen.height)||0)+"  dpr "+(window.devicePixelRatio||1)+"  plane scale "+ps+"  video box "+Math.round(r.width)+"x"+Math.round(r.height)+" at "+Math.round(r.left)+","+Math.round(r.top)+"  player "+(document.getElementById("player").style.transform||"none");
    d.style.display="block";
    clearTimeout(planeDiag.t);planeDiag.t=setTimeout(function(){d.style.display="none";},20000);
  }catch(e){}
}
/* 0.9.164: the box a picture option produces, in one place, so the menu can say
   which options would give the same box as the one in use and the sizing itself
   cannot drift from that answer. */
var stageW=1920,stageH=1080;
function aspectBox(k){
  var v=$("video"),W=stageW,H=stageH;
  /* 0.9.115: a stream that reports the same width and height, or none at all,
     is not square: it has not told us its shape yet, and believing it made the
     picture a square box in the middle of the screen. Those reports take the
     screen shape instead. */
  var r=16/9;
  if(v&&v.videoWidth&&v.videoHeight&&v.videoWidth!==v.videoHeight)r=v.videoWidth/v.videoHeight;
  var w=W,h=H;
  if(k==="fit"){if(r>W/H){h=W/r;}else{w=H*r;}}
  else if(k==="fill"){if(r>W/H){w=H*r;}else{h=W/r;}}
  else if(k==="zoom"){if(r>W/H){h=W/r;}else{w=H*r;}w*=1.25;h*=1.25;}
  else if(k==="4:3"){w=Math.round(H*4/3);}
  return {w:Math.round(w),h:Math.round(h)};
}
function applyAspect(){
  var v=$("video"),a=aspectKey(),W=1920,H=1080;
  /* 0.9.258: in the Android layer the box is the real viewport in CSS pixels,
     not the 1920x1080 canvas, because nothing scales that layer. */
  var al=andVidLayer();
  if(al){var vb=andVidBox();W=vb.w;H=vb.h;}
  stageW=W;stageH=H;
  var bx=aspectBox(a),w=bx.w,h=bx.h;
  v.style.objectFit="fill";v.style.position=al?"fixed":"absolute";
  /* Two pixels of overscan on every side. A hardware video surface whose edge
     lands exactly on the canvas edge can show a sliver of unpainted texture
     (the green strip seen on Windows in fullscreen); overscanning puts the edge
     outside the visible area and costs nothing you can see. */
  /* 0.9.114: on a television the page is not scaled (pointer.js leaves the
     canvas at 1920 by 1080 and the set fits it), but the hardware video plane
     can be measured in physical pixels. A 4K panel that reports a 1920 wide
     viewport then draws a 1924 pixel box across half the screen, which is the
     split picture he photographed. Scale the box by the panel to viewport
     ratio so the plane lands on the screen whatever the set reports. */
  /* 0.9.115: his set reports a 1920 by 1080 window with a pixel ratio of 2, so
     the panel is 3840 by 2160 and the plane was drawn from the element box at
     one CSS pixel to one panel pixel, putting a 1924 pixel box across half the
     panel. The box, and the player view that carries the controls, take the
     pixel ratio on a set that reports one above 1. */
  /* 0.9.116: the pixel ratio scaling of 0.9.114 and 0.9.115 is taken out. His
     set reported a 1920 by 1080 window at a ratio of 2, but the diagnostic
     line also said the video box was already 1924 by 1084 at the screen size,
     so the box was never the problem: the episode panel was lying over the
     right of the picture (see #eppanel.hidden in app.css). The plane is left
     alone, and the line still prints the ratio it sees. */
  var ps=1;
  try{var plEl=document.getElementById("player");if(plEl){plEl.style.transformOrigin="0 0";plEl.style.transform="none";}}catch(e){}
  v.style.width=(Math.round(w)+4)+"px";v.style.height=(Math.round(h)+4)+"px";
  v.style.left=(Math.round((W-w)/2)-2)+"px";v.style.top=(Math.round((H-h)/2)-2)+"px";
  /* 0.9.117: the diagnostic line has done its job; it is out of the build. */
}
function wireVideoB(){var v=document.getElementById("video");if(v){
  v.addEventListener("loadedmetadata",function(){applyAspect();repaintAspect();});
  v.addEventListener("resize",function(){applyAspect();repaintAspect();});
}}
wireVideoB();
/* 0.9.258: the Android video layer is set up once, before the first picture, and
   follows the viewport when the window changes. */
try{
  if(andVidSetup())applyAspect();
  window.addEventListener("resize",function(){if(andVidLayer())applyAspect();});
  window.addEventListener("orientationchange",function(){if(andVidLayer())setTimeout(applyAspect,60);});
}catch(e){}
/* 0.9.164: a different stream makes a different set of options identical, so the
   open picture menu is redrawn when the stream's shape changes. */
function repaintAspect(){
  try{
    if(tpage!=="aspect")return;
    var t=document.getElementById("tracks");
    if(t&&!t.classList.contains("hidden"))renderTracks(true);
  }catch(e){}
}
/* 0.9.118: what the player is actually showing. The resolution comes from the
   level the stream is on when the player knows its levels, and from the picture
   itself otherwise; the bitrate only when the level reports one. Both bars show
   the same text, so the set and the computer say the same thing. */
function qualNow(){
  var v=document.getElementById("video"),h=(player&&player.hls)?player.hls:null,lv=null;
  try{
    if(h&&h.levels&&h.levels.length){
      var i=(h.currentLevel>=0)?h.currentLevel:h.loadLevel;
      lv=h.levels[i]||null;
    }
  }catch(e){}
  var hh=(lv&&lv.height)?+lv.height:((v&&v.videoHeight)?v.videoHeight:0);
  var br=(lv&&lv.bitrate)?+lv.bitrate:0;
  if(!hh&&!br)return "";
  var t=hh?(hh+"p"):"";
  if(br){
    var b=(br>=1e6)?((br/1e6).toFixed(1)+" Mbps"):(Math.round(br/1000)+" kbps");
    t=t?(t+" \u00B7 "+b):b;
  }
  return t;
}
function qualPaint(){
  var t="";
  try{t=qualNow();}catch(e){}
  var a=document.getElementById("qbadge"),b=document.getElementById("m_qual");
  if(a){if(a.textContent!==t)a.textContent=t;a.style.display=t?"":"none";}
  if(b){if(b.textContent!==t)b.textContent=t;b.style.display=t?"":"none";}
}
function wireVideoC(){
  var v=document.getElementById("video");
  if(v){
    v.addEventListener("loadedmetadata",qualPaint);
    v.addEventListener("playing",qualPaint);
    v.addEventListener("resize",qualPaint);
  }
  setInterval(function(){
    try{if(!document.getElementById("player").classList.contains("hidden"))qualPaint();}catch(e){}
  },2000);
}
wireVideoC();
function stopPhonePoll(){clearInterval(player.phoneT);player.phoneT=0;try{if(svcOK())luna("phoneStop",{},3000).catch(function(){});}catch(e){}}
/* 0.9.156: the picture quality of an hls.js stream, chosen by hand from the
   same menu that holds audio and subtitles. Auto is the default and what the
   player did before. The entry only exists when the stream really carries more
   than one quality, so a single-quality movie shows nothing new. */
function qualityLevels(){try{if(player.hls&&player.hls.levels&&player.hls.levels.length)return player.hls.levels;}catch(e){}return qualityVariants();}
/* 0.9.157: a set that plays the stream with its own built-in player has no level
   list to ask, so the app reads the stream's master playlist itself and offers
   the qualities it names. Picking one reopens the stream on that quality. */
function qualityVariants(){var q=player.qv;return (q&&q.list&&q.list.length>1)?q.list:[];}
function qualityProbing(){return !!player.qvBusy;}
function qualityName(lv,i){
  lv=lv||{};var h=lv.height?Math.round(lv.height):0;
  var nm=h?(h+"p"):("Level "+(i+1));
  if(lv.bitrate)nm+="  ("+(lv.bitrate/1e6).toFixed(1)+" Mbps)";
  return nm;
}
/* The choice is remembered on the player as well as handed to hls.js, because
   hls.js reports the new currentLevel only after it has switched: the menu would
   otherwise keep the tick on the old quality for a few seconds. */
function qualityFixed(){return (typeof player.qFix==="number")?player.qFix:-1;}
function qualityNow(){
  var l=qualityLevels();if(l.length<2)return "";
  var f=qualityFixed();
  if(f>=0&&l[f])return qualityName(l[f],f);
  return I18N.t("Automatic");
}
/* 0.9.160: on the set the only engine is the TV's own player, and swapping the
   address of a live stream can leave it paused with nothing playing. So the
   variant is opened first on a separate hidden element: if that does not play,
   the picture is never touched and the menu says the channel has no such
   quality. If it does play, the address is swapped and watched; a swap that
   does not come back restores the quality that was playing. */
function qualitySwitch(i){
  var q=player.qv;
  if(!q||!q.list||!q.list.length)return false;
  var label=(i<0)?I18N.t("Automatic"):qualityName(q.list[i]||{},i);
  var prev={pin:player.pin,qFix:player.qFix};
  var prevLabel=qualityNow()||I18N.t("Automatic");
  if(i<0){
    player.pin=null;player.qFix=-1;
    setStatus(I18N.t("Picture quality")+": "+I18N.t("Automatic")+"   \u00B7  "+I18N.t("Reopening the stream..."));
    try{reopenNow();}catch(e){}
    return true;
  }
  var pick=(q.list[i]&&q.list[i].url)||"";
  if(!pick)return false;
  setStatus(I18N.t("Picture quality")+": "+label+"   \u00B7  "+I18N.t("Checking this quality..."));
  var probe=document.createElement("video");
  probe.muted=true;probe.setAttribute("playsinline","");
  probe.style.position="absolute";probe.style.left="-9999px";probe.style.top="0";probe.style.width="4px";probe.style.height="4px";
  document.body.appendChild(probe);
  var done=false,t0=Date.now(),tv=0;
  var fin=function(good){
    if(done)return;done=true;clearInterval(tv);
    try{probe.pause();probe.removeAttribute("src");probe.load();}catch(e){}
    if(probe.parentNode)probe.parentNode.removeChild(probe);
    if(!good){
      var no=I18N.t("This channel does not open at {c}.  Kept {p}.").replace("{c}",label).replace("{p}",prevLabel);
      setStatus(no,true);osd(no,true);
      return;
    }
    player.qFix=i;player.pin={base:q.url,url:pick};
    setStatus(I18N.t("Picture quality")+": "+label+"   \u00B7  "+I18N.t("Reopening the stream..."));
    try{reopenNow();}catch(e){}
    var qt0=Date.now(),wantH=(q.list[i]&&q.list[i].height)||0;
    clearInterval(player.qCheck);
    player.qCheck=setInterval(function(){
      var v=$("video");
      if(!v){clearInterval(player.qCheck);return;}
      /* the picture counts only when it is running at the height that was asked
         for: a set that fell back to another address is still the old quality. */
      if(v.readyState>=2&&!v.paused&&v.currentTime>0.3&&(!wantH||Math.abs((v.videoHeight||0)-wantH)<=48)){
        clearInterval(player.qCheck);
        setStatus(I18N.t("Picture quality")+": "+label);
        return;
      }
      if(Date.now()-qt0>8000){
        clearInterval(player.qCheck);
        player.pin=prev.pin;player.qFix=prev.qFix;
        try{reopenNow();}catch(e){}
        var bad=I18N.t("Could not switch to {c}.  Back to {p}.").replace("{c}",label).replace("{p}",prevLabel);
        setStatus(bad,true);osd(bad,true);
      }
    },400);
  };
  probe.onerror=function(){fin(false);};
  probe.src=pick;
  try{var qq=probe.play();if(qq&&qq.catch)qq.catch(function(){});}catch(e){}
  tv=setInterval(function(){
    if(probe.readyState>=2&&probe.currentTime>0.4&&!probe.paused)fin(true);
    else if(Date.now()-t0>8000)fin(false);
  },300);
  return true;
}
function setQuality(i){
  var h=player.hls;
  if(h&&h.levels&&h.levels.length){
    player.qFix=i;
    try{
      if(i<0){h.nextLevel=-1;h.loadLevel=-1;}
      else{h.nextLevel=i;h.loadLevel=i;h.currentLevel=i;}
    }catch(e){}
    setStatus(I18N.t("Picture quality")+": "+(i<0?I18N.t("Automatic"):qualityName(h.levels[i]||{},i)));
    return;
  }
  var q=player.qv;
  if(!q||!q.list||!q.list.length){
    setStatus(I18N.t("This stream does not offer a choice of quality."),true);
    return;
  }
  try{qualitySwitch(i);}catch(e){}
}
function qAbs(u,base){
  u=String(u||"");
  if(/^https?:\/\//i.test(u))return u;
  if(u.indexOf("//")===0)return (String(base).split(":")[0])+":"+u;
  var b=String(base||"").replace(/[?#].*$/,"");
  if(u.charAt(0)==="/"){var m=/^(https?:\/\/[^\/]+)/i.exec(b);return m?(m[1]+u):u;}
  return b.replace(/[^\/]*$/,"")+u;
}
function qualityProbe(url){
  if(!player.live||!/\.m3u8(\?|$)/i.test(url||""))return;
  if(player.qv&&player.qv.url===url)return;
  if(player.qvBusy===url)return;
  player.qvBusy=url;
  var done=function(){if(player.qvBusy===url)player.qvBusy="";};
  var t=setTimeout(done,9000);
  try{
    fetchT(url,8000,"keep").then(function(r){return r.text();}).then(function(txt){
      clearTimeout(t);done();
      if(!txt||!/#EXT-X-STREAM-INF/i.test(txt))return;
      var lines=String(txt).split(/\r?\n/),out=[],pend=null,i,L;
      for(i=0;i<lines.length;i++){
        L=lines[i].replace(/\s+$/,"");if(!L)continue;
        if(/^#EXT-X-STREAM-INF:/i.test(L)){
          var bw=/(?:^|[:,])BANDWIDTH=(\d+)/i.exec(L),rs=/RESOLUTION=(\d+)x(\d+)/i.exec(L);
          pend={bitrate:bw?+bw[1]:0,width:rs?+rs[1]:0,height:rs?+rs[2]:0};
        }else if(pend&&L.charAt(0)!=="#"){
          pend.url=qAbs(L,url);out.push(pend);pend=null;
        }
      }
      out=out.filter(function(x){return x.url&&x.url!==url;});
      if(out.length<2)return;
      out.sort(function(a,b){return (b.height-a.height)||(b.bitrate-a.bitrate);});
      var cur=player.items&&player.items[player.idx];
      if(!cur||cur.url!==url)return;
      player.qv={url:url,list:out};
    }).catch(function(){clearTimeout(t);done();});
  }catch(e){clearTimeout(t);done();}
}
function renderPage(t,keep){
  window.__navTok=(window.__navTok||0)+1;
  if(tpage!=="phone"&&player.phoneT)stopPhonePoll();
  var a=document.activeElement,idx=keep?Array.prototype.indexOf.call(t.querySelectorAll(".f"),a):1;
  t.textContent="";
  var v=$("video"),it=curItem();
  var head=function(x,icon){tracksHead(t,x,icon);};
  var note=function(x){t.appendChild(el("div","note",x));};
  var opt=function(x,fn,on,dim){var b=el("button","opt f"+(on?" on":"")+(dim?" dim":""),x);b.onclick=fn;t.appendChild(b);return b;};
  var go=function(p){return function(){tstack.push(tpage);tpage=p;renderTracks(false);};};
  var navTo=function(p){tstack.push(tpage);tpage=p;renderTracks(false);};
  var cyc=function(label,list,cur,set,head){
    var i=0;for(var k=0;k<list.length;k++)if(String(list[k][0])===String(cur))i=k;
    var back=tpage;
    opt(label+":   "+list[i][1]+"   \u25BE",function(){pickS={title:label,list:list,cur:cur,set:set,back:back,head:head};tstack.push(tpage);tpage="pick";renderTracks(false);});
  };
  if(tpage==="pick"){
    head(pickS.title);
    var L0=pickS.list,showAll=pickS.all||L0.length<=8,vis=[];
    if(showAll)vis=L0.slice();
    else{vis=L0.slice(0,pickS.head||5);var ci=-1;for(var q1=0;q1<L0.length;q1++)if(String(L0[q1][0])===String(pickS.cur))ci=q1;if(ci>=(pickS.head||5))vis.push(L0[ci]);}
    var fsel=null;
    vis.forEach(function(r){
      var on=String(r[0])===String(pickS.cur);
      var bb=opt((on?"\u2713  ":"")+r[1],function(){pickS.set(r[0]);if(tstack.length)tstack.pop();tpage=pickS.back;renderTracks(false);},on);
      if(on)fsel=bb;
    });
    if(!showAll){var mb=opt("More ("+(L0.length-vis.length)+" more)  \u25BE",function(){pickS.all=true;renderTracks(false);});mb.id="pick_more";}
    var fs0=t.querySelectorAll(".f");
    var tf=fsel||fs0[0];if(tf)tf.focus({preventScroll:true});
    return;
  }
  if(tpage==="menu"){
    head("Player settings");
    opt("Audio and subtitles",go("tracks"));
    opt("Find subtitles",go("find"));
    opt("Subtitle style",go("style"));
    opt("Subtitle delay:   "+(Tracks.getDelay()>0?"+":"")+Tracks.getDelay().toFixed(1)+" s",go("delay"));
    cyc("Aspect ratio",ASPECTS,aspectKey(),function(x){Store.setPref("aspect",aspectPref(x));applyAspect();});
    if(player.live)note("Playback speed is for movies and episodes.");
    else cyc("Playback speed",SPEEDS.map(function(x){return [x,x+"x"];}),v.playbackRate||1,function(x){v.playbackRate=+x;});
    var sm=sleepLeft();
    cyc("Sleep timer",SLEEPS.map(function(x){return [x,x==="ep"?"End of episode":(x?x+" minutes":"Off")];}),player.sleepM||0,function(x){setSleep(x==="ep"?"ep":+x);});
    if(sm)note("Playback stops in about "+sm+" min.");
    /* 0.9.251: one plain sentence, where he asked for it: the picture-in-picture
       limit is the browser's, not a fault, and he wants it said before someone
       reports it as one. */
    note("Picture in picture is not available when Mimo is opened from the home screen; open it in Safari for that.");
    opt("Stream information",go("info"));
  } else if(tpage==="sleep"){
    head("Sleep timer",CLOCK_SVG);
    note("The picture stops when the timer runs out.");
    SLEEPS.forEach(function(x){
      var lab=x==="ep"?"End of episode":(x?x+" minutes":"Off");
      var on=String(player.sleepM||0)===String(x);
      opt((on?"\u2713  ":"     ")+lab,function(){setSleep(x==="ep"?"ep":+x);renderTracks(false);});
    });
    var sl0=sleepLeft();if(sl0)note("Playback stops in about "+sl0+" min.");
  } else if(tpage==="aspect"){
    head("Aspect ratio");
    note("Pick how the picture fills the screen. It applies the moment you choose.");
    var ak=aspectKey(),cur=aspectBox(ak),curName=aspectCurName();
    ASPECTS.forEach(function(r){
      var on=String(r[0])===String(ak);
      /* 0.9.164: an option that would produce exactly the box already on screen
         cannot change anything for this stream, so it says so instead of looking
         broken. The option in use is never greyed, and every row still takes the
         focus, so nothing is skipped or stuck. */
      var same=!on&&aspectSame(r[0]);
      var label=(on?"\u2713  ":"     ")+r[1]+(same?("   \u2014  "+I18N.t("same as {n} for this stream").replace("{n}",curName)):"");
      opt(label,function(){Store.setPref("aspect",aspectPref(r[0]));applyAspect();osd(I18N.t("Aspect ratio")+": "+r[1]);renderTracks(false);},on,same);
    });
    note("Fit keeps the whole picture. Fill and Zoom crop the edges to remove black bars.");
  } else if(tpage==="cc"){
    head("Subtitles");
    var l2=Tracks.list(),any2=l2.subs.some(function(r){return r.on;});
    /* 0.9.128: the audio state in plain words, one tap from the Audio chip. */
    var la2=l2.audio,onA2=null;
    for(var ai=0;ai<la2.length;ai++){if(la2[ai].on){onA2=la2[ai];break;}}
    if(la2.length)note(I18N.t("Audio")+": "+((onA2&&(onA2.label||Tracks.langName(onA2.lang)))||I18N.t("On"))+"  \u00B7 "+la2.length+" "+I18N.t(la2.length>1?"audio tracks":"audio track"));
    else note(I18N.t("Audio")+": "+I18N.t("this stream reports no separate audio track"));
    opt((any2?"     ":"\u2713  ")+"Off",function(){Tracks.choose("sub",null);renderTracks(false);},!any2);
    l2.subs.forEach(function(r,i){opt((r.on?"\u2713  ":"     ")+trackText(r,i,"Subtitles"),function(){Tracks.choose("sub",r);renderTracks(false);},r.on);});
    if(!l2.subs.length)note("This stream has no subtitle tracks of its own. If text still shows at the bottom of the picture, it is burned into the video and cannot be turned off here. Open the full list to load one from a link.");
    opt("More audio and subtitle options  \u25B8",function(){navTo("tracks");});
  } else if(tpage==="style"){
    head("Subtitle style");
    var S2=Tracks.STYLE,cur=Tracks.styleOf();
    cyc("Size",S2.SIZES,cur.size[0],function(x){Store.setPref("subSize",x);Tracks.applyStyle();});
    cyc("Colour",S2.COLORS,cur.color[0],function(x){Store.setPref("subColor",x);Tracks.applyStyle();});
    cyc("Position",S2.POSS,cur.pos[0],function(x){Store.setPref("subPos",x);Tracks.applyStyle();});
    cyc("Background",S2.BGS,cur.bg[0],function(x){Store.setPref("subBg",x);Tracks.applyStyle();});
    var sm2=Tracks.styleMode();
    note(sm2==="own"?"Style is applied: Mimo draws the subtitle itself.":sm2==="native"?"This track is drawn by the TV's own player, which ignores size, colour, position, background and delay. Pick another subtitle, or load one with Find subtitles, to use these options.":"Pick a subtitle first (Audio and subtitles). Style and delay apply to subtitles Mimo draws: loaded, searched and embedded tracks.");
  } else if(tpage==="delay"){
    head("Subtitle delay");
    var dl=Tracks.getDelay();
    note("Now: "+(dl>0?"+":"")+dl.toFixed(1)+" s.  Later makes subtitles appear later, Earlier makes them appear sooner.");
    opt("Earlier  (-0.5 s)",function(){Tracks.setDelay(Tracks.getDelay()-0.5);renderTracks(true);});
    opt("Later  (+0.5 s)",function(){Tracks.setDelay(Tracks.getDelay()+0.5);renderTracks(true);});
    opt("Reset to 0",function(){Tracks.setDelay(0);renderTracks(true);});
    note("Works on subtitles you loaded or searched here.");
  } else if(tpage==="info"){
    head("Stream information");
    var rows=[],ext=(/\.([a-z0-9]{2,5})(?:\?|$)/i.exec(it.url||"")||[])[1]||"";
    rows.push("Type: "+(player.live?"Live channel":(it.type==="episode"?"Episode":"Movie")));
    if(v.videoWidth)rows.push("Picture: "+v.videoWidth+" x "+v.videoHeight);else rows.push("Picture: not reported yet");
    if(ext)rows.push("Container: "+ext.toUpperCase());
    rows.push("Player: "+(player.hls?"Mimo player (hls.js)":"TV built-in player"));
    try{if(player.hls&&player.hls.levels&&player.hls.currentLevel>=0){var lv=player.hls.levels[player.hls.currentLevel];if(lv&&lv.bitrate)rows.push("Bitrate: "+(lv.bitrate/1e6).toFixed(1)+" Mbps");}}catch(e){}
    if(isFinite(v.duration)&&v.duration>0)rows.push("Length: "+fmt(v.duration));
    try{if(v.buffered&&v.buffered.length){rows.push("Buffered ahead: "+Math.max(0,Math.round(v.buffered.end(v.buffered.length-1)-v.currentTime))+" s");}}catch(e){}
    try{var q=v.getVideoPlaybackQuality&&v.getVideoPlaybackQuality();if(q)rows.push("Dropped frames: "+q.droppedVideoFrames+" of "+q.totalVideoFrames);}catch(e){}
    var tl=Tracks.list();rows.push("Audio tracks: "+tl.audio.length+"   Subtitle tracks: "+tl.subs.length);
    rows.forEach(function(r){note(r);});
    opt("Refresh",function(){renderTracks(true);});
  } else if(tpage==="find"){
    findDefaults();
    head("Find subtitles");
    if(player.live){note("Subtitle search is for movies and series.");}
    else{
      var isEp=it.type==="episode";
      var tt=el("div","note",(isEp?(findS.q+"  \u00B7  Season "+it.season+", episode "+it.ep):(findS.q+(it.year?"  ("+it.year+")":""))));tt.style.fontSize="30px";tt.style.color="#fff";tt.style.fontWeight="700";t.appendChild(tt);
      cyc("Language",[["__none","None (subtitles off)"]].concat(FIND_LANGS.map(function(c){return [c,Tracks.langName(c)];})),findS.lang,function(x){
        if(x==="__none"){Tracks.choose("sub",null);Store.setPref("subLang","off");findS.msg="Subtitles are off. Pick a language to search again.";return;}
        findS.lang=x;findS.results=null;findS.msg="";findS.auto=false;},6);
      var doSearch=function(){
        if(findS.busy)return;
        findS.busy=true;findS.msg="";findS.results=null;findS.alt=null;findS.log=[];
        ensureInfo(it).then(function(){
          var inf=it._info||{};
          var q={title:findS.q.trim(),year:isEp?"":(it.year||inf.year||Subs.yearOf(it.name)),season:isEp?it.season:0,episode:isEp?it.ep:0,
            imdb:String(inf.imdb_id||inf.imdb||it.imdb||""),tmdb:String(inf.tmdb_id||it.tmdb||""),lang:findS.lang};
          return Subs.search(q,subEnv());
        }).then(function(r){
          findS.busy=false;findS.results=r.items;findS.alt=r.alt||[];findS.log=r.log||[];findS.ids=r.ids||{};
          findS.msg=r.items.length?(r.items.length+" found. Press OK on one to load it."):("No "+Tracks.langName(findS.lang)+" subtitle found for this title.");
          if(r.items.length&&r.errors.length)findS.msg+="  "+r.errors.join("; ");
          if(tpage==="find")renderTracks(true);
        }).catch(function(e){findS.busy=false;findS.msg="Search failed: "+((e&&e.message)||"error");if(tpage==="find")renderTracks(true);});
      };
      if(!findS.auto&&!findS.busy&&findS.results===null&&findS.q){findS.auto=true;setTimeout(function(){if(tpage==="find"&&!findS.busy&&findS.results===null){doSearch();renderTracks(true);}},0);}
      if(findS.busy)note("Searching MySubs"+(subEnv().key?" and SubDL":"")+"...");
      if(findS.msg)note(findS.msg);
      /* 0.9.57: a result that fails (bad file, empty zip) is skipped and the next results of the same language are tried, up to 4 in all */
      var loadSub=function(r,tries,tried){
        tried=tried||[r];tries=tries||1;
        findS.msg="Loading..."+(tries>1?" (result "+tries+")":"");renderTracks(true);
        r.get().then(function(buf){return Tracks.addBuffer(buf,r.src+"  \u00B7  "+String(r.label||"subtitle").slice(0,48),r.lang);}).then(function(){
          var rows=Tracks.list().subs,last=rows[rows.length-1];if(last)Tracks.choose("sub",last);
          findS.msg="Loaded and switched on. Use Subtitle delay if the timing is off.";if(tpage==="find")renderTracks(true);
        }).catch(function(e){
          var nx=null,all=findS.results||[],i;
          if(tries<4)for(i=0;i<all.length&&!nx;i++)if(all[i].lang===r.lang&&tried.indexOf(all[i])<0)nx=all[i];
          if(nx){tried.push(nx);loadSub(nx,tries+1,tried);return;}
          findS.msg="Could not load: "+((e&&e.message)||"failed")+(tries>1?" (tried "+tries+" results)":"");if(tpage==="find")renderTracks(true);
        });
      };
      var subRow=function(r,extra){
        opt(Tracks.langName(r.lang)+"  \u00B7  "+(extra?extra+"  \u00B7  ":"")+(r.label||"subtitle")+(r.votes?"  \u00B7  \u2605 "+r.votes:"")+(r.dl?"  \u00B7  "+r.dl+" downloads":""),function(){loadSub(r);});
      };
      if(!findS.busy&&findS.log&&findS.log.length){
        head("Sources checked");
        findS.log.forEach(function(l){var n=el("div","note",l.src+": "+l.note);n.style.fontSize="21px";n.style.opacity="0.82";t.appendChild(n);});
      }
      var lastSrc="";
      var rs=(findS.results||[]).slice(0,60).sort(function(x,y){return x.src===y.src?(y.votes||0)-(x.votes||0):(x.src<y.src?-1:1);});
      rs.forEach(function(r){
        if(r.src!==lastSrc){lastSrc=r.src;var n=0;rs.forEach(function(z){if(z.src===r.src)n++;});head(r.src+"  ("+n+")");}
        subRow(r);
      });
      var alt=(findS.alt||[]);
      if(!findS.busy&&alt.length){
        head("English only  ("+alt.length+")");
        note("There is no "+Tracks.langName(findS.lang)+" subtitle in the sources checked. These English ones were found. Mimo cannot translate them on the TV, so they stay English.");
        alt.slice(0,30).forEach(function(r){subRow(r,"English");});
      }
      if(!subEnv().key)opt("Add a SubDL key (Settings > Playback)",function(){gotoSettings("playback");});
      opt("Search another title (optional)",function(){navTo("findq");});
    }
    opt("Back to player settings",go("menu"));
  }
  else if(tpage==="findq"){
    head("Search another title");
    note("Only for odd cases, for example when the provider's title is spelled differently.");
    var inq=document.createElement("input");inq.className="f";inq.type="text";inq.value=findS.q;inq.id="find_q";inq.placeholder=I18N.t("Title");inq.oninput=function(){findS.q=inq.value;};t.appendChild(inq);
    opt("Search",function(){findS.q=($("find_q")&&$("find_q").value)||findS.q;findS.results=null;findS.auto=false;findS.msg="";tpage="find";renderTracks(false);});
    opt("Back",function(){tracksBack();});
  }
  else if(tpage==="phone"){
    head("Send a subtitle link from your phone");
    var pm=el("div","note","Starting...");t.appendChild(pm);
    var pb2=opt("Back",function(){stopPhonePoll();tracksBack();});
    if(!svcOK()){pm.textContent=I18N.t("This needs the Mimo helper service on the TV, which is not available in this install.");}
    else luna("phoneStart",{mode:"key",label:"Subtitle link (.srt or .vtt)"},12000).then(function(r){
      if(tpage!=="phone")return;
      pm.textContent=I18N.t("1. Phone on the same Wi-Fi.  2. Scan the code or open ")+r.url.replace(/\?t=.*/,"")+"  3. Paste the link and press Send to TV.";
      var img=document.createElement("img");img.className="qr";try{var q=qrcode(0,"M");q.addData(r.url);q.make();img.src=q.createDataURL(6,12);}catch(e){}
      t.insertBefore(img,pb2);
      clearInterval(player.phoneT);
      player.phoneT=setInterval(function(){luna("phonePoll",{token:r.token},8000).then(function(x){
        if(x.expired){stopPhonePoll();pm.textContent=I18N.t("Expired. Go back and try again.");return;}
        if(!x.done)return;
        stopPhonePoll();var u=(x.data.key||"").trim();tpage="tracks";
        if(!/^https?:\/\//i.test(u)){player.tmsg="The phone sent something that is not a link starting with http:// or https://.";renderTracks(false);return;}
        player.tmsg="Link received. Loading...";renderTracks(false);
        Tracks.addSidecar(u,"",Tracks.guessLang(u)).then(function(){var rows=Tracks.list().subs,last=rows[rows.length-1];if(last)Tracks.choose("sub",last);renderTracks(false);}).then(function(){player.tmsg="Subtitles loaded from your phone link and switched on.";if(tpage==="tracks")renderTracks(false);}).catch(function(e){player.tmsg="Could not load that link: "+((e&&e.message)||"failed");if(tpage==="tracks")renderTracks(false);});
      }).catch(function(){});},2000);
    },function(e){pm.textContent=I18N.t("Could not start: ")+((e&&e.message)||"helper failed");});
  }
  /* 0.9.30: every page of this panel ends with a Back button. */
  opt("Back",function(){tracksBack();});
  var fs=t.querySelectorAll(".f"),f=fs[Math.max(0,Math.min(idx,fs.length-1))];if(f)f.focus({preventScroll:true});
}
/* 0.9.74: one drawn clock, used by the Sleep sheet header and the bar button */
var CLOCK_SVG='<svg class="clk" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.4V12l3.2 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function tracksHead(t,x,icon){
  var hd=el("div","thead");
  var bk=el("button","opt f theadback",(I18N.isRTL()?"\u203A":"\u2039")+"  "+I18N.t("Back"));
  bk.onclick=function(){tracksBack();};
  hd.appendChild(bk);
  var ti=el("div","theadtitle");
  if(icon)ti.innerHTML=icon;
  var h3=el("h3","",x);
  ti.appendChild(h3);
  hd.appendChild(ti);
  t.appendChild(hd);
}
/* 0.9.74: one Back rule for the whole panel. It goes up one level and only
   closes the panel at the top level, so Back and Esc never stop the film. */
function tracksBack(){
  var b=tstack.length?tstack.pop():null;
  if(b){tpage=b;renderTracks(false);return;}
  if(tpage==="pick"&&pickS){tpage=pickS.back||"menu";renderTracks(false);return;}
  closeTracks();
}
function closeTracks(){tpage="tracks";tstack=[];if(player.phoneT)stopPhonePoll();var t=$("tracks");if(t&&!t.classList.contains("hidden")){t.classList.add("hidden");t.textContent="";}}
/* 0.9.164: the player menus are placed from their own measured height instead of
   a CSS transform, so a set that ignores transforms still gets them centred. */
function centrePanel(el0){
  if(!el0)return;
  var h=el0.offsetHeight||0;
  if(!h)return;
  el0.style.top=Math.max(0,Math.round((1080-h)/2))+"px";
}
function openTracks(page){var t=$("tracks");tstack=[];tpage=(typeof page==="string")?page:"tracks";t.classList.remove("hidden");renderTracks(false);}
function renderTracks(keep){return renderTracks0(keep);}
function renderTracks0(keep){
  window.__navTok=(window.__navTok||0)+1;
  var t=$("tracks"),a=document.activeElement;
  if(keep&&a&&a.tagName==="INPUT")return;
  if(tpage!=="tracks"){renderPage(t,keep);centrePanel(t);return;}
  var idx=keep?Array.prototype.indexOf.call(t.querySelectorAll(".f"),a):1;
  t.textContent="";
  tracksHead(t,"Audio and subtitles");
  var l=Tracks.list();
  var opt=function(text,on,fn){var b=el("button","opt f"+(on?" on":""),(on?"\u2713  ":"")+text);b.onclick=fn;t.appendChild(b);return b;};
  t.appendChild(el("h3","","Audio"));
  if(!l.audio.length)t.appendChild(el("div","note","No audio choice reported: the stream has one audio track, or this TV's player does not expose track switching."));
  l.audio.forEach(function(r,i){opt((l.audio.length>1?((i+1)+".  "):"")+trackText(r,i,"Audio"),r.on,function(){Tracks.choose("audio",r);renderTracks(true);});});
  /* 0.9.128: plain statements about what the stream really offers, so a label
     that does not match the sound is visible rather than mysterious. */
  if(l.audio.length===1)t.appendChild(el("div","note",I18N.t("This stream has one audio track only, so there is nothing to switch. If the sound is not the language named above, that name comes from the file itself.")));
  if(Tracks.audioNote&&Tracks.audioNote()==="noswitch")t.appendChild(el("div","note",I18N.t("The TV did not switch audio: it is still playing the track it started with.")));
  t.appendChild(el("h3","","Subtitles"));
  var any=l.subs.some(function(r){return r.on;});
  opt("Off",!any,function(){Tracks.choose("sub",null);renderTracks(true);});
  l.subs.forEach(function(r,i){opt(trackText(r,i,"Subtitles"),r.on,function(){Tracks.choose("sub",r);renderTracks(true);});});
  if(!l.subs.length)t.appendChild(el("div","note","This stream has no subtitle tracks. If text still shows at the bottom of the picture, it is burned into the video and cannot be turned off here. You can load a .srt or .vtt file from a link below."));
  t.appendChild(el("h3","","Subtitles from a link (.srt or .vtt)"));
  var inp=document.createElement("input");inp.className="f";inp.type="url";inp.placeholder=I18N.t("http://...");inp.id="sub_url";t.appendChild(inp);
  var msg=el("div","note",player.tmsg||"");player.tmsg="";
  var add=el("button","opt f","Load subtitles");
  add.onclick=function(){var u=inp.value.trim();if(!/^https?:\/\//i.test(u)){msg.textContent=I18N.t("Enter a link starting with http:// or https://");return;}
    msg.textContent=I18N.t("Loading...");
    Tracks.addSidecar(u,"",Tracks.guessLang(u)).then(function(tr){msg.textContent=I18N.t("Added.");if(tr){var rows=Tracks.list().subs,m=rows.filter(function(x){return x.on===false;}).pop();var last=rows[rows.length-1];if(last)Tracks.choose("sub",last);}renderTracks(true);}).catch(function(e){msg.textContent=I18N.t("Could not load: ")+((e&&e.message)||"failed")+". The subtitle server may block this app.";});};
  t.appendChild(add);
  var ph=el("button","opt f","Send link from phone (QR)");ph.onclick=function(){tstack.push(tpage);tpage="phone";renderTracks(false);};t.appendChild(ph);
  t.appendChild(msg);
  if(player.isHls){
    var eng=Store.prefs().engine||"hlsjs",usingHls=!!player.hls||(eng!=="native"&&!player.fellBack);
    t.appendChild(el("h3","","Player"));
    var eb=el("button","opt f","Player engine:   "+(player.hls?"Mimo player (hls.js)":"TV built-in player")+"   \u25BE");
    eb.onclick=function(){pickS={title:"Player engine",list:[["hlsjs","Mimo player (hls.js, switches tracks)"],["native","TV built-in player"]],cur:player.hls?"hlsjs":"native",back:"tracks",set:function(v){if(v!==(player.hls?"hlsjs":"native")){Store.setPref("engine",v);play(player.items,player.idx);}}};tstack.push(tpage);tpage="pick";renderTracks(false);};t.appendChild(eb);
  }
  var more=el("button","opt f","Find subtitles / player settings");more.onclick=function(){tstack.push(tpage);tpage="find";renderTracks(false);};t.appendChild(more);
  var bk=el("button","opt f","Back");bk.onclick=function(){closeTracks();};t.appendChild(bk);
  t.appendChild(el("div","note","Your audio and subtitle language choice is remembered for next time. Back closes this panel."));
  var fs=t.querySelectorAll(".f"),f=fs[Math.max(0,Math.min(idx,fs.length-1))];if(f)f.focus({preventScroll:true});
  centrePanel(t);
}
/* ---- seeking with the remote: the bar takes focus, Left/Right move a seek cursor in growing steps, digits type an exact time, OK jumps, Back or leaving the bar cancels without seeking ---- */
var scrub={on:false,t:0,streak:0,last:0,dir:0,step:10,typed:""};
(function(){var cs=document.getElementById("cscrub"),c=document.getElementById("ctl");if(cs&&c&&cs.parentNode!==c)c.appendChild(cs);})();
function typedDigits(b){return String(b||"").replace(/[^0-9]/g,"").slice(-6);}
function typedSecs(b){
  b=typedDigits(b);if(!b)return null;
  var s=parseInt(b.slice(-2),10),m=b.length>2?parseInt(b.slice(-4,-2),10):0,h=b.length>4?parseInt(b.slice(-6,-4),10):0;
  return h*3600+m*60+s;
}
function scrubShow(){
  var v=$("video"),d=v.duration||0,cs=$("cscrub"),pc=d?Math.min(100,100*scrub.t/d):0,delta=scrub.t-(v.currentTime||0);
  /* 0.9.94: the left label is the position you are at, not the target. The
     target lives in the preview only, so the two never contradict each other. */
  $("cfill").style.width=pc+"%";setBarPct(pc);$("ccur").textContent=fmt(v.currentTime||0);
  /* 0.9.95: the preview gets its own lane above the chips, never on top of them,
     and it is positioned in pixels so it cannot run past either panel margin. */
  cs.style.display="block";cs.style.transform="none";
  /* 0.9.99: back inside the bar, in the 0.9.94 place. Position is measured
     against the bar itself, so it cannot drift out of the panel. */
  var bar=$("cbar").getBoundingClientRect(),op=cs.offsetParent||$("ctl"),opR=op.getBoundingClientRect();
  var w=cs.offsetWidth||320,h=cs.offsetHeight||96;
  var cx=isAR()?(bar.right-(pc/100)*bar.width):(bar.left+(pc/100)*bar.width);
  var left=Math.max(opR.left+8,Math.min(opR.right-8-w,cx-w/2));
  cs.style.left=Math.round(left-opR.left)+"px";
  var chR=$("cchips")?$("cchips").getBoundingClientRect():null;
  var topY=bar.top;if(chR&&chR.height>0&&chR.bottom>0&&chR.top<bar.top)topY=Math.min(topY,chR.top);
  cs.style.top=Math.round(topY-14-h-opR.top)+"px";
  cs.style.bottom="auto";
  var head=fmt(scrub.t),tail,sep="   \u00B7   ";
  /* 0.9.95: the preview speaks the reader's language, and the delta is isolated
     so Arabic cannot move its sign to the other end. */
  if(scrub.typed)tail=I18N.t("typed {v}").replace("{v}",scrub.typed)+sep+hintText("OK to jump");
  else tail="\u200E"+(delta>=0?"+":"-")+fmt(Math.abs(delta))+"\u200E"+sep+(scrub.step>=60?I18N.t("step {n} min").replace("{n}",scrub.step/60):I18N.t("step {n} s").replace("{n}",scrub.step))+sep+hintText("OK to jump");
  cs.innerHTML='<span class="cs1">'+head+'</span><span class="cs2">'+tail+'</span>';
}
function scrubStep(dir){
  var v=$("video");if(player.live||player.audio||!isFinite(v.duration)||!v.duration)return;
  var now=Date.now();
  if(scrub.on&&scrub.dir===dir&&(now-scrub.last)<800)scrub.streak++;else scrub.streak=0;
  scrub.last=now;scrub.dir=dir;
  scrub.step=scrub.streak<4?10:(scrub.streak<9?30:(scrub.streak<15?60:300));
  if(!scrub.on){scrub.on=true;scrub.t=v.currentTime||0;}
  scrub.typed="";
  scrub.t=Math.max(0,Math.min(v.duration-1,scrub.t+dir*scrub.step));
  scrubShow();scrubArm();
}
function scrubType(ch){
  var v=$("video");if(player.live||player.audio||!isFinite(v.duration)||!v.duration)return false;
  if(!scrub.on){scrub.on=true;scrub.t=v.currentTime||0;}
  scrub.typed=typedDigits(scrub.typed+ch);
  var t=typedSecs(scrub.typed);
  if(t!=null)scrub.t=Math.max(0,Math.min(v.duration-1,t));
  scrubShow();scrubArm();return true;
}
function scrubBackspace(){
  if(!scrub.typed)return false;
  scrub.typed=scrub.typed.slice(0,-1);
  var v=$("video"),t=typedSecs(scrub.typed);
  scrub.t=(t==null)?(v.currentTime||0):Math.max(0,Math.min(v.duration-1,t));
  scrubShow();scrubArm();return true;
}
function scrubEnd(){scrub.on=false;scrub.streak=0;scrub.typed="";clearTimeout(scrub.idleT);var cs=$("cscrub");if(cs)cs.style.display="none";}
/* 0.9.102: the cursor used to live for ever. Left on the bar it kept drawing the
   fill at its own position while the timecode kept counting from the playhead, so
   the bar showed two places at once and OK jumped to the old one. It now clears
   itself after four seconds without a key. */
function scrubArm(){
  clearTimeout(scrub.idleT);
  scrub.idleT=setTimeout(function(){if(scrub.on)scrubCancel();},4000);
}
function scrubCommit(){
  if(!scrub.on)return;var v=$("video"),t=scrub.t;scrubEnd();
  try{v.currentTime=t;}catch(e){}
  osd(fmt(t)+" / "+fmt(v.duration));updateCtl();ctlArm();
}
function scrubCancel(){if(!scrub.on)return false;scrubEnd();updateCtl();ctlArm();return true;}
var ctl={vis:false,t:0,tick:0};
function cleanName(n){
  var s=String(n||"").replace(/^(S\d+\s*E\d+)\s+S0*\d+\s*E0*\d+\b[\s\-:.]*/i,"$1  ").replace(/\s+/g," ").replace(/^ | $/g,"");
  if(/^S\d+\s*E?$/i.test(s)||/^E\d*$/i.test(s))return "";
  return s;
}
function hasNext(){var it=player.items[player.idx];return !!(it&&it.type==="episode"&&player.items[player.idx+1]);}
/* 0.9.27: step through whatever list the player was opened from - episodes,
   movies from a row, or channels from the Live TV list. */
function canPrev(){return player.idx>0&&!!player.items[player.idx-1];}
function canNext(){return !!player.items[player.idx+1];}
function playPrev(){if(canPrev())play(player.items,player.idx-1);}
function playNextItem(){if(canNext())play(player.items,player.idx+1);}
/* 0.9.31: step through the list the player was opened from, for the Quran surahs too. */
function listStep(d){var n=player.idx+d;if(n>=0&&n<player.items.length)play(player.items,n);}
function seekBy(sec){var v=$("video");if(player.live||!isFinite(v.duration))return;v.currentTime=Math.max(0,Math.min(v.duration-1,v.currentTime+sec));updateCtl();}
/* 0.9.80: the three chips above the bar say what the stream actually offers.
   Nothing is invented: a chip with nothing behind it is not drawn. */
function paintChips(){
  var l={audio:[],subs:[]};try{l=Tracks.list();}catch(e){}
  var a=null,s=null,i;
  for(i=0;i<l.audio.length;i++){if(l.audio[i].on){a=l.audio[i];break;}}
  for(i=0;i<l.subs.length;i++){if(l.subs[i].on){s=l.subs[i];break;}}
  var aLab=a?(a.label||Tracks.langName(a.lang)||""):"";
  var extra=l.audio.length>1?(l.audio.length-1):0;
  var chA=$("ch_audio"),chS=$("ch_subs"),chN=$("ch_next");
  if(chA){
    var k=chA.querySelector(".chk"),v1=chA.querySelector(".chv");
    if(k)k.textContent=I18N.t("Audio");
    /* 0.9.128: say how many audio tracks the stream has, so a single track is
       never mistaken for a choice the app is making. */
    var aCnt=l.audio.length===1?("  \u00B7 1 "+I18N.t("audio track")):"";
    if(v1)v1.textContent=(aLab||I18N.t("On"))+(extra?"  \u00B7 +"+extra:aCnt);
    chA.className="chip"+((aLab||extra)?" on":"");
  }
  if(chS){
    var k2=chS.querySelector(".chk"),v2=chS.querySelector(".chv");
    if(k2)k2.textContent=I18N.t("Subtitles");
    if(v2)v2.textContent=s?(s.label||Tracks.langName(s.lang)||I18N.t("On")):I18N.t("Off");
    /* the subtitle chip is always there: Off is a real state, and the panel behind it is also where a file gets loaded */
    chS.className="chip on";
  }
  if(chN){
    var it=player.items[player.idx]||{},v3=chN.querySelector(".chv");
    if(v3)v3.textContent=I18N.t("Next episode");
    var hasNx=!!(hasNext()||(it.quran&&canNext()));
    chN.className="chip"+(hasNx?" on":"");
    /* 0.9.102: a film has no next episode, so the chip is not drawn at all */
    chN.style.display=hasNx?"":"none";
  }
}
function firstChip(){
  var ids=["ch_audio","ch_subs","ch_next"];
  for(var i=0;i<ids.length;i++){var e=$(ids[i]);if(e&&getComputedStyle(e).display!=="none")return e;}
  return null;
}
/* 0.9.208: a hint that names a remote key has to read as touch on a phone. The
   translation is looked up by its English key first, so the wording change runs
   on the translated line and the Arabic moves with it (its "press" reads as tap
   once the OK is gone). Television builds are untouched. */
function hintText(s){
  var t=I18N.t(s);
  if(!document.documentElement.classList.contains("phone"))return t;
  t=t.replace(/\u0627\u0636\u063a\u0637 OK/g,"\u0627\u0636\u063a\u0637").replace(/ OK /g," ").replace(/OK to /g,"tap to ");
  t=t.replace(/Press OK/g,"Tap").replace(/press OK/g,"tap");
  t=t.replace(/Press /g,"Tap ").replace(/press /g,"tap ");
  /* a phone is not a television, and it has no Back key */
  t=t.replace(/your TV/g,"this phone").replace(/Your TV/g,"This phone");
  t=t.replace(/ or Back/g," or close").replace(/or Back /g,"or close ");
  return t;
}
try{window.hintText=hintText;}catch(e){}
function updateCtl(){
  var v=$("video"),it=player.items[player.idx]||{};
  var ct=cleanName(it.name||"");
  if(!ct&&it.type==="episode")ct=playerTitle()||I18N.t("Episode");
  $("ctitle").textContent=ct;
  $("cmeta").textContent=player.live?"Live":(it.cat&&it.type!=="episode"?it.cat:"");
  var d=isFinite(v.duration)?v.duration:0,c=v.currentTime||0;
  if(scrub.on){$("cdur").textContent=d?fmt(d):"";return;}
  $("ccur").textContent=player.live?"":fmt(c);
  $("cdur").textContent=player.live?"":(d?fmt(d):"");
  var rs=$("c_rs");if(rs){rs.title=I18N.t("Start over");}
  var epB=$("c_ep");if(epB)epB.style.display=(it.type==="episode"&&epItems().length>1)?"":"none";
  var nx0=$("c_nx");if(nx0&&hasNext()){var n1=player.items[player.idx+1]||{};nx0.title=n1.epName||n1.name||I18N.t("Next");}
  $("cfill").style.width=(d&&!player.live?Math.min(100,100*c/d):0)+"%";
  setBarPct(d&&!player.live?100*c/d:0);
  setPIco($("c_pp"),v.paused?"play":"pause");
  paintChips();
  setPIco($("c_big"),v.paused?"play":"pause");
  /* 0.9.79: before the first frame arrives the player is loading, not paused.
     Drawing the pause glyph over a black screen said "paused" when it was not. */
  var loading=!!player.loading;
  $("c_pp").style.visibility=loading?"hidden":"";
  var bg0=$("c_big");if(bg0)bg0.style.visibility=loading?"hidden":"";
  var vod=!player.live;
  $("c_seek").style.display=vod?"block":"none";$("ctime").style.display=vod?"block":"none";
  $("c_nx").style.display=(hasNext()||(it.quran&&canNext()))?"inline-block":"none";
  /* 0.9.93: Previous is only drawn when there is something before this one. On a
     single movie it used to sit at the right end doing nothing, which read as a
     mirrored Next. */
  var pv0=$("c_pv");if(pv0)pv0.style.display=canPrev()?"inline-block":"none";
}
function showCtl(focusId){
  /* one bar only: the mouse bar steps aside whenever the remote bar opens */
  if(window.MouseBar&&MouseBar.active()){MouseBar.show();return;}
  if(window.__mbarHide)window.__mbarHide();
  var was=ctl.vis;ctl.vis=true;$("ctl").classList.remove("hidden");paintTitle();var pl0=$("player");if(pl0)pl0.classList.add("ctl-on");updateCtl();
  clearInterval(ctl.tick);ctl.tick=setInterval(updateCtl,500);
  clearTimeout(ctl.t);ctl.t=setTimeout(hideCtl,5000);
  if(!was||focusId){var f=$(focusId||"c_pp");if(f)f.focus({preventScroll:true});}
}
/* 0.9.139: the five second hide is armed again after a seek. A seek cleared the
   timer on purpose (a seek cursor must not vanish under your hand) and nothing
   put it back, so the bar stayed on screen until another key came. */
function ctlArm(){if(!ctl.vis)return;clearTimeout(ctl.t);var va=$("video");if(va.paused||scrub.on)return;ctl.t=setTimeout(hideCtl,5000);}
function hideCtl(){if(scrub.on)scrubCancel();if(!$("video").paused)fadeOsd();ctl.vis=false;clearInterval(ctl.tick);clearTimeout(ctl.t);$("ctl").classList.add("hidden");var pt0=$("ptitle");if(pt0)pt0.style.display="none";var pl1=$("player");if(pl1)pl1.classList.remove("ctl-on");if(document.activeElement&&document.activeElement.blur&&$("ctl").contains(document.activeElement))document.activeElement.blur();}
function togglePlay(){
  var v=$("video"),now=Date.now();
  /* 0.9.167: the magic remote sends one press twice, a click on the picture and
     an Enter key. With the control bar on screen both of them toggled, so the
     press he made to pause paused and then played again a quarter of a second
     later, and the stream had to refill. One press is one toggle now. */
  if(player.togAt&&now-player.togAt<350)return;
  player.togAt=now;
  if(v.paused){player.wantPlay=true;v.play();}else{player.wantPlay=false;v.pause();}updateCtl();
}
(function(){var b=document.getElementById("c_big");if(b)b.onclick=function(){togglePlay();showCtl();};})();
function ctlKey(k){
  var v=$("video"),cur=document.activeElement,ids=["c_back","ch_audio","ch_subs","ch_next","c_pp","c_seek","c_st","c_pv","c_nx"].filter(function(i){var e=$(i);return e&&getComputedStyle(e).display!=="none";});
  clearTimeout(ctl.t);if(!v.paused&&!scrub.on)ctl.t=setTimeout(hideCtl,5000);
  /* 0.9.159: a stream that was just reopened must not be paused by the same
     press that closed the quality list. */
  if(k===K.ENTER&&player.__reopenAt&&Date.now()-player.__reopenAt<900)return true;
  if(k===K.PLAY||k===K.PAUSE){togglePlay();return true;}
  if(k===K.RW){seekBy(-10);osd(fmt($("video").currentTime)+" / "+fmt($("video").duration));return true;}if(k===K.FF){seekBy(10);osd(fmt($("video").currentTime)+" / "+fmt($("video").duration));return true;}
  var onSeek=cur&&cur.id==="c_seek";
  if(onSeek&&!player.live&&!player.audio&&k>=48&&k<=57){scrubType(String.fromCharCode(k));return true;}
  if(onSeek&&k===K.BKSP&&scrub.typed){scrubBackspace();return true;}
  if(k===K.LEFT||k===K.RIGHT){
    if(onSeek){scrubStep(k===K.LEFT?-1:1);return true;}
    if(!cur||!$("ctl").contains(cur)){seekBy(k===K.LEFT?-10:10);osd(fmt($("video").currentTime)+" / "+fmt($("video").duration));return true;}
    var i=ids.indexOf(cur.id);i=Math.max(0,Math.min(ids.length-1,i+(k===K.LEFT?-1:1)));$(ids[i]).focus({preventScroll:true});return true;
  }
  if((k===K.UP||k===K.DOWN)&&scrub.on)scrubCancel();
  var onChip=!!(cur&&cur.className&&/(^| )chip( |$)/.test(cur.className));
  /* 0.9.123: on live TV Up opens the Mimo menu even while the bar is showing,
     so the key does the same thing whether the bar is up or not. Down keeps the
     bar where it is. The channel changes on the remote's CH keys and on the
     bar's prev/next buttons. Radio keeps Up/Down for the stations. */
  if(k===K.UP){if(player.audio){listStep(-1);}else if(player.live){openMore();}else if(onSeek){var fc=firstChip();if(fc)fc.focus({preventScroll:true});}return true;}
  if(k===K.DOWN){if(player.audio){listStep(1);}else if(player.live){showCtl();}else if(onChip){$("c_seek").focus({preventScroll:true});}return true;}
  if(k===K.ENTER){if(scrub.on&&onSeek){scrubCommit();return true;}if(scrub.on)scrubCancel();if(onSeek||!cur||!$("ctl").contains(cur))togglePlay();else cur.click();return true;}
  return false;
}
/* 0.9.108: the episodes panel over the picture. It lists the season the
   episode playing belongs to, marks the one playing, and plays any row picked
   with the remote.
   0.9.113: the panel lists one season at a time. The seasons sit down the side
   with how many episodes each one holds, so a series with four seasons is one
   column instead of one endless list, and the panel opens on the season of the
   episode that is playing. */
var epP={on:false,season:null};
function epPanelEl(){return $("eppanel");}
function epItems(){
  var out=[];(player.items||[]).forEach(function(it,i){if(it&&it.type==="episode")out.push(i);});
  return out;
}
function epSeasonOf(it){return (it&&it.season!=null)?+it.season:0;}
function epSeasons(){
  var map={},order=[];
  epItems().forEach(function(i){
    var s=epSeasonOf(player.items[i]);
    if(!map[s]){map[s]={s:s,n:0};order.push(s);}
    map[s].n++;
  });
  order.sort(function(a,b){return a-b;});
  return order.map(function(s){return map[s];});
}
function epSeasonRows(season){
  return epItems().filter(function(i){return epSeasonOf(player.items[i])===season;});
}
function epSeasonBtn(){
  var p=epPanelEl();if(!p)return null;
  return p.querySelector(".epseabtn.on")||p.querySelector(".epseabtn");
}
function closeEpPanel(){
  epP.on=false;var p=epPanelEl();if(!p)return;
  p.classList.add("hidden");p.textContent="";
}
/* the list half of the panel: only the rows of the season picked */
function epFillList(){
  var p=epPanelEl();if(!p)return null;
  var list=p.querySelector(".eplist");if(!list)return null;
  var rows=epSeasonRows(epP.season),cur=null;
  list.textContent="";
  var hd=el("div","eplisthd","");
  hd.appendChild(el("span","eplistsea",I18N.t("Season")+" "+epP.season));
  hd.appendChild(el("span","eplistdot"," \u00B7 "));
  hd.appendChild(el("span","eplistcnt",countTxt(rows.length,"episode","episodes","episode")));
  list.appendChild(hd);
  rows.forEach(function(i){
    var it=player.items[i];
    var b=el("button","eprow f"+(i===player.idx?" on":""));
    /* 0.9.110: a picture per row, the way the reference player shows its episode
       list, so a row is recognisable without reading its number.
       0.9.113: the number is drawn on the picture, then the title, the plot and
       the length, the same card shape the series page uses. */
    var thm=el("div","epthumb");
    artChain(thm,[it.thumb,it.seriesArt,it.logo,it.backdrop],{initial:"S"+(it.season!=null?it.season:"")});
    var en=(it.episode!=null?String(it.episode):"");
    if(en&&en.length<2)en="0"+en;
    thm.appendChild(el("span","epbadge","S"+(it.season!=null?it.season:"")+": E"+en));
    b.appendChild(thm);
    var tx=el("div","eptx");
    var line=el("div","epline");
    /* 0.9.114: the panel names a row the way the episode dialog does, so a provider
       that sends no title gives "Episode 4" instead of a blank line. */
    var nm0=String(it.epName||it.name||"").replace(/\s+/g," ").replace(/^ | $/g,"");
    if(!nm0||/^(S\d+\s*E\d+|E\d+|EP\d+|Episode\s*\d+|\u0627\u0644\u062D\u0644\u0642\u0629\s*\d+)$/i.test(nm0))nm0=epFallbackName(it.episode!=null?it.episode:(i+1));
    var tt=el("span","epttl",nm0);tt.setAttribute("dir","auto");line.appendChild(tt);
    var dtxt=epDurTxt(it);
    if(dtxt)line.appendChild(el("span","epdur",dtxt));
    if(i===player.idx)line.appendChild(el("span","epplay","\u25B6"));
    tx.appendChild(line);
    var pl=langClean(it.plot);
    if(pl){var pd=el("div","epplot",pl);pd.setAttribute("dir","auto");tx.appendChild(pd);}
    else{tx.appendChild(el("div","epnone",I18N.t("No description")));b.classList.add("compact");}
    b.appendChild(tx);
    b.onclick=function(){closeEpPanel();play(player.items,i);};
    list.appendChild(b);
    if(i===player.idx)cur=b;
  });
  return cur;
}
function epMarkSeasons(){
  var p=epPanelEl();if(!p)return;
  [].slice.call(p.querySelectorAll(".epseabtn")).forEach(function(b){
    if((+b.getAttribute("data-s"))===epP.season)b.classList.add("on");else b.classList.remove("on");
  });
}
/* pick a season: redraw the list and put focus either in the list (after OK on
   a season) or back on the season the remote is standing on */
function epPickSeason(s,toList){
  if(!epP.on)return;
  epP.season=+s;
  epMarkSeasons();
  var cur=epFillList();
  var p=epPanelEl();if(!p)return;
  var target=null;
  if(toList){target=cur||p.querySelector(".eplist .eprow");}
  else{
    var want=null;
    [].slice.call(p.querySelectorAll(".epseabtn")).forEach(function(b){if((+b.getAttribute("data-s"))===epP.season)want=b;});
    target=want;
  }
  if(target){try{target.focus({preventScroll:true});target.scrollIntoView({block:toList?"center":"nearest"});}catch(e){target.focus();}}
}
function openEpPanel(){
  var p=epPanelEl();if(!p)return;
  var idxs=epItems();if(!idxs.length)return;
  var seasons=epSeasons();if(!seasons.length)return;
  var cur0=curItem();
  var want=(cur0&&cur0.season!=null)?+cur0.season:seasons[0].s;
  var ok=false;
  seasons.forEach(function(x){if(x.s===want)ok=true;});
  epP.season=ok?want:seasons[0].s;
  p.textContent="";
  var h=el("h3","",cur0.show||I18N.t("Episodes"));p.appendChild(h);
  var body=el("div","epbody");
  var col=el("div","epseas");
  seasons.forEach(function(sn){
    var b=el("button","epseabtn f");
    b.setAttribute("data-s",sn.s);
    b.appendChild(el("span","epslab",I18N.t("Season")+" "+sn.s));
    b.appendChild(el("span","epsc",countTxt(sn.n,"episode","episodes","episode")));
    b.onclick=function(){epPickSeason(sn.s,true);};
    col.appendChild(b);
  });
  var list=el("div","eplist");
  body.appendChild(col);body.appendChild(list);
  p.appendChild(body);
  p.classList.remove("hidden");epP.on=true;
  epMarkSeasons();
  var cur=epFillList();
  var first=cur||list.querySelector(".eprow")||col.querySelector(".epseabtn");
  if(first){try{first.focus({preventScroll:true});first.scrollIntoView({block:"center"});}catch(e){first.focus();}}
  hideCtl();
}
function epPanelKey(e){
  var p=epPanelEl();if(!p)return false;
  var k=e.keyCode,a=document.activeElement;
  var rows=[].slice.call(p.querySelectorAll(".eprow")),seas=[].slice.call(p.querySelectorAll(".epseabtn"));
  var ix=rows.indexOf(a),sx=seas.indexOf(a);
  if(k===K.BACK||k===K.ESC||k===K.BKSP||k===K.STOP){closeEpPanel();return true;}
  /* the season column: up and down walk the seasons and the list follows, OK
     drops into the episodes, and either side arrow does the same for anyone who
     expects to move towards the list */
  if(sx>=0){
    if(k===K.UP||k===K.DOWN){
      var n=sx+(k===K.DOWN?1:-1);if(n<0)n=0;if(n>seas.length-1)n=seas.length-1;
      epPickSeason(+seas[n].getAttribute("data-s"),false);
      return true;
    }
    if(k===K.ENTER){epPickSeason(+seas[sx].getAttribute("data-s"),true);return true;}
    if(k===K.LEFT||k===K.RIGHT){epPickSeason(epP.season,true);return true;}
    return false;
  }
  if(ix>=0){
    if(k===K.UP&&ix===0){var on=epSeasonBtn();if(on){try{on.focus({preventScroll:true});}catch(e2){on.focus();}return true;}}
    if(k===K.UP||k===K.DOWN){
      var m=ix+(k===K.DOWN?1:-1);if(m<0)m=0;if(m>rows.length-1)m=rows.length-1;
      if(rows[m]){try{rows[m].focus({preventScroll:true});rows[m].scrollIntoView({block:"nearest"});}catch(e3){rows[m].focus();}}
      return true;
    }
    if(k===K.ENTER){if(rows[ix])rows[ix].click();return true;}
    if(k===K.LEFT||k===K.RIGHT){var on2=epSeasonBtn();if(on2){try{on2.focus({preventScroll:true});}catch(e4){on2.focus();}return true;}}
    return false;
  }
  return false;
}
/* 0.9.109: the player's More menu. It gathers what used to sit behind three
   separate buttons - the picture shape, the subtitle style, the sleep timer,
   start over, all episodes and the next episode - into one card, and adds a
   re-align for sound that drifted away from the picture. */
var mmP={on:false,page:"main"};
function mmEl(){return $("moremenu");}
function closeMore(){
  mmP.on=false;mmP.page="main";
  var m=mmEl();if(!m)return;
  m.classList.add("hidden");m.textContent="";
}
function mmHead(box,txt){box.appendChild(el("div","mh",txt));}
function mmNote(box,txt){box.appendChild(el("div","mnote",txt));}
function mmRow(box,label,value,fn,checked){
  var b=el("button","mrow f");
  b.appendChild(el("span","mlab",label));
  if(value)b.appendChild(el("span","mval",value));
  if(checked)b.appendChild(el("span","mchk","\u2713"));
  b.onclick=fn;box.appendChild(b);return b;
}
function subStyleTxt(){
  try{var c=Tracks.styleOf();return c.color[1]+" \u00B7 "+c.size[1];}catch(e){return "";}
}
function sleepTxt(){
  if(player.sleepM==="ep")return I18N.t("End of episode");
  if(player.sleepAt){
    var m2=Math.ceil((player.sleepAt-Date.now())/60000);
    if(m2>0)return I18N.t("{n} min").replace("{n}",m2);
  }
  return I18N.t("Off");
}
/* The picture and the sound come out of one element, so the only way to bring
   them back together is to make the decoder start the pair again at the spot
   you are on. That fixes drift; it cannot add a fixed offset. */
function resyncNow(){
  var v=$("video");if(!v)return;
  try{
    var t=v.currentTime;
    if(isFinite(t)&&t>=0)v.currentTime=t+0.04;
    var q=v.play();if(q&&q.catch)q.catch(function(){});
  }catch(e){}
  osd(I18N.t("Picture and sound re-aligned"),true);
}
function renderMore(){
  var m=mmEl();if(!m)return;
  m.textContent="";
  var box=el("div","mbox");m.appendChild(box);
  var it=curItem(),yr=(it.year?(" ("+it.year+")"):"");
  box.appendChild(el("div","mtitle",(it.show||cleanName(it.name)||"")+yr));
  if(mmP.page==="main"){
    mmHead(box,I18N.t("Picture"));
    var ak=aspectKey(),cn=aspectCurName();
    ASPECTS.forEach(function(r){
      var on=String(r[0])===String(ak);
      var same=!on&&aspectSame(r[0]);
      var row=mmRow(box,I18N.t(r[1]),same?(I18N.t("same as {n} for this stream").replace("{n}",cn)):"",function(){Store.setPref("aspect",aspectPref(r[0]));applyAspect();renderMore();},on);
      if(same)row.className+=" dim";
    });
    mmHead(box,I18N.t("More"));
    mmRow(box,I18N.t("Subtitle style"),subStyleTxt(),function(){closeMore();openTracks("style");});
    mmRow(box,I18N.t("Fix audio / picture sync"),"",function(){mmP.page="sync";renderMore();});
    mmRow(box,I18N.t("Sleep timer"),sleepTxt(),function(){mmP.page="sleep";renderMore();});
    mmRow(box,I18N.t("Restart from beginning"),"",function(){
      closeMore();
      var v=$("video");
      if(v&&!player.live&&isFinite(v.duration)){
        try{v.currentTime=0;var q=v.play();if(q&&q.catch)q.catch(function(){});}catch(e){}
        updateCtl();osd(I18N.t("Start over"),true);
      }
    });
    if(epItems().length>1)mmRow(box,I18N.t("All episodes"),"",function(){closeMore();openEpPanel();});
    if(hasNext())mmRow(box,I18N.t("Next episode"),"",function(){closeMore();playNextItem();});
  } else if(mmP.page==="sync"){
    mmHead(box,I18N.t("Fix audio / picture sync"));
    mmRow(box,I18N.t("Re-align now"),"",function(){resyncNow();closeMore();});
    mmNote(box,I18N.t("This starts the picture and the sound again together at the spot you are on, which fixes sound that drifted away after a seek or after a long time playing. Mimo cannot move the sound ahead of the picture or behind it by a fixed amount: the TV plays both from one stream, so they move together."));
    mmRow(box,I18N.t("Back"),"",function(){mmP.page="main";renderMore();});
  } else if(mmP.page==="sleep"){
    mmHead(box,I18N.t("Sleep timer"));
    mmRow(box,I18N.t("Off"),"",function(){setSleep(0);closeMore();},!player.sleepAt&&player.sleepM!=="ep");
    [15,30,45,60,90,120].forEach(function(v2){
      mmRow(box,I18N.t("{n} min").replace("{n}",v2),"",function(){setSleep(v2);closeMore();});
    });
    mmRow(box,I18N.t("End of episode"),"",function(){setSleep("ep");closeMore();},player.sleepM==="ep");
    mmRow(box,I18N.t("Back"),"",function(){mmP.page="main";renderMore();});
  }
  var f=box.querySelector(".mrow");
  if(f){try{f.focus({preventScroll:true});}catch(e){f.focus();}}
}
function openMore(){
  var m=mmEl();if(!m)return;
  mmP.on=true;mmP.page="main";
  m.classList.remove("hidden");
  renderMore();
  hideCtl();
}
function moreKey(e){
  var m=mmEl();if(!m)return false;
  var k=e.keyCode,rows=[].slice.call(m.querySelectorAll(".mrow")),a=document.activeElement,ix=rows.indexOf(a);
  if(k===K.BACK||k===K.ESC||k===K.BKSP||k===K.STOP){
    if(mmP.page!=="main"){mmP.page="main";renderMore();}else closeMore();
    return true;
  }
  if(k===K.UP||k===K.DOWN){
    var n=ix+(k===K.DOWN?1:-1);
    if(ix<0)n=0;
    if(n<0)n=0;if(n>rows.length-1)n=rows.length-1;
    if(rows[n]){try{rows[n].focus({preventScroll:true});rows[n].scrollIntoView({block:"nearest"});}catch(e){rows[n].focus();}}
    return true;
  }
  if(k===K.ENTER){if(ix>=0&&rows[ix])rows[ix].click();return true;}
  if(k===K.LEFT||k===K.RIGHT)return true;
  return false;
}
function playerKey(e){
  var v=$("video"),k=e.keyCode,tp=$("tracks"),ai=document.activeElement&&document.activeElement.tagName==="INPUT";
  if(mmP.on&&moreKey(e))return true;
  if(epP.on&&epPanelKey(e))return true;
  if(!tp.classList.contains("hidden")){
    if(k===K.BACK||k===K.ESC||(k===K.BKSP&&!ai)){tracksBack();return true;}
    if(k===K.LEFT||k===K.RIGHT){if(ai)return false;Nav.move(k===K.LEFT?"left":"right");return true;}
    if(k===K.UP||k===K.DOWN){Nav.move(k===K.UP?"up":"down");return true;}
    /* 0.9.157: OK on a row of this panel used to be left to the browser's own
       button activation, which some sets never fire, so a press did nothing.
       The row is pressed here instead. */
    if(k===K.ENTER){
      var fa=document.activeElement;
      if(!ai&&fa&&tp.contains(fa)&&fa.classList&&fa.classList.contains("f")){e.preventDefault();if(!e.repeat)fa.click();return true;}
      return false;
    }
    return false;
  }
  /* 0.9.123: the remote's CH+ / CH- keys change the live channel, now that Up
     opens the menu. PageUp/PageDown arrive as 33/34 on most sets, 427/428 on
     the LG magic remote. */
  if((k===33||k===427||k===34||k===428)&&player.live){listStep((k===33||k===427)?-1:1);return true;}
  if(k===K.INFO||k===K.YELLOW){openTracks();return true;}
  if(k>=48&&k<=57&&!player.live&&!(document.activeElement&&document.activeElement.id==="c_seek")&&isFinite(v.duration)&&v.duration>0){var pct=(k-48)*10;try{v.currentTime=v.duration*pct/100;}catch(e){}showCtl();osd("Jumped to "+pct+"%  ("+fmt(v.duration*pct/100)+")");return true;}
  if(k===K.RED){openTracks("menu");return true;}
  if(scrub.on&&(k===K.BACK||k===K.ESC||k===K.BKSP)){scrubCancel();return true;}
  /* 0.9.136: Back always goes back. It used to only hide the control bar when the
     bar was up, and since moving the magic remote now raises the bar, picking the
     remote up was enough to make Back hide the bar and go nowhere. */
  if(k===K.BACK||k===K.ESC||k===K.BKSP||k===K.STOP){hideCtl();closePlayer();return true;}
  if(ctl.vis){if(ctlKey(k))return true;}
  else{
    if(k===K.PLAY||k===K.PAUSE){togglePlay();showCtl("c_pp");return true;}
    if(k===K.RW||k===K.FF||k===K.LEFT||k===K.RIGHT){if(!player.live){seekBy((k===K.LEFT||k===K.RW)?-10:10);osd(fmt(v.currentTime)+" / "+fmt(v.duration));}showCtl();return true;}
    if(k===K.UP||k===K.DOWN){
      /* 0.9.123: on live TV Up opens the menu like the More button and Down
         brings the bar back; channel changing moves to the remote's CH keys,
         which are handled a few lines above, and to the bar's prev/next. */
      if(player.audio){listStep(k===K.UP?-1:1);showCtl();return true;}
      /* 0.9.122: Up opens the whole menu again, the way it did before the
         picture shape, the subtitle style and the sleep timer were moved behind
         the More button: one press of Up on the remote and the card is open with
         everything in it. Down only brings the bar back, so nothing is lost. */
      if(k===K.UP){showCtl();openMore();return true;}
      showCtl();return true;
    }
    if(k===K.ENTER){if(player.failed){player.failed=false;play(player.items,player.idx);return true;}showCtl();return true;}
  }
  if(k===K.UP||k===K.DOWN){
    if(player.live||player.audio)listStep(k===K.UP?-1:1);
    return true;
  }
  if(k===K.LEFT||k===K.RIGHT||k===K.RW||k===K.FF){
    if(!player.live&&isFinite(v.duration)){v.currentTime=Math.max(0,v.currentTime+((k===K.LEFT||k===K.RW)?-10:10));osd(fmt(v.currentTime)+" / "+fmt(v.duration));}
    return true;
  }
  return false;
}
function fmt(s){s=Math.floor(s||0);var h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;return (h?h+":":"")+(h&&m<10?"0":"")+m+":"+(x<10?"0":"")+x;}


/* ---------- keys ---------- */
var holdT=0,held=false;
function toggleFavOn(c){if(!c||!c._item)return;var on=Store.toggleFav(c._item);refreshFavMarks();setStatus((on?"Added to":"Removed from")+" favourites: "+c._item.name);if(st.tab==="favs"&&!on){render();var f=document.querySelector("#content .card");if(f)f.focus({preventScroll:true});}}
function liveRowOptions(it){
  if(!it)return;rememberFocus();
  showDialog(function(d){
    d.classList.add("compact");d.appendChild(el("h2","",it.name||"Channel"));
    btn(d,"Watch fullscreen",function(){closeDialog();openItem(it,[it]);},true);
    btn(d,Store.isFav(it)?I18N.t("Remove from favourites"):I18N.t("Add to favourites"),function(){var on=Store.toggleFav(it);closeDialog();setStatus((on?I18N.t("Added to favourites: "):I18N.t("Removed from favourites: "))+it.name);render();restoreFocus();});
    btn(d,"Close",closeDialog);
  });
}
/* rows pages: Up/Down must move one row, keeping the column */
function rowsNav(d){
  var a=document.activeElement;
  if(!a||!a.closest||st.view!=="rows")return false;
  var row=a.closest(".row"),inHero=a.closest(".hero");
  if(!row||!row.closest(".rows")){
    if(inHero&&d>0){var r0=document.querySelector("#content .rows .row");var c0=r0&&r0.querySelector(".strip .card");if(c0){c0.focus({preventScroll:true});return true;}}
    return false;
  }
  var rows=[].slice.call(document.querySelectorAll("#content .rows .row"));
  var i=rows.indexOf(row);if(i<0)return false;
  var j=i+d;
  if(j<0){var hb=document.querySelector("#content .hero .btn");if(hb){hb.focus({preventScroll:true});return true;}return false;}
  while(j>=rows.length&&rowState&&rowState.n<rowState.defs.length){appendRows();rows=[].slice.call(document.querySelectorAll("#content .rows .row"));}
  if(j>=rows.length)return true; /* bottom row: stay */
  var cs=[].slice.call((row.querySelector(".strip")||{children:[]}).children);
  var ci=cs.indexOf(a);if(ci<0){var h=a.closest(".card");ci=h?cs.indexOf(h):-1;}if(ci<0)ci=0;
  var ts=[].slice.call((rows[j].querySelector(".strip")||{children:[]}).children);
  var t=ts[Math.min(ci,ts.length-1)];
  if(t)t.focus({preventScroll:true});
  return true;
}
/* 0.9.132: Back retraces the pages he actually walked through. Every move to a
   new page or list records the one it left, so Back returns there, with the same
   scroll position and the same card focused, instead of falling through to Home.
   Dialogs keep their own Back (an episode list returns to its series page). */
var HIST=[],HISTMAX=20;
function histSnap(){
  var c=$("content"),a=document.activeElement,fi=-1;
  try{var fl=[].slice.call(document.querySelectorAll("#content .f"));fi=fl.indexOf(a);}catch(e){}
  return {tab:st.tab,view:st.view,fromRows:!!st.fromRows,secNow:st.secNow,
    cat:st.cat?{title:st.cat.title,items:st.cat.items,sort:st.cat.sort,shown:st.cat.shown}:null,
    gridTitle:st.gridTitle,gridList:st.gridList,
    scroll:c?c.scrollTop:0,fi:fi,tabBtn:(a&&a.dataset&&a.dataset.tab)||""};
}
function histPush(){
  var h=histSnap(),p=HIST[HIST.length-1];
  if(p&&p.tab===h.tab&&p.view===h.view&&String(p.gridTitle||"")===String(h.gridTitle||"")&&String((p.cat&&p.cat.title)||"")===String((h.cat&&h.cat.title)||""))return;
  HIST.push(h);if(HIST.length>HISTMAX)HIST.shift();
}
function histRestore(h){
  st.tab=h.tab;st.view=h.view;st.fromRows=h.fromRows;st.secNow=h.secNow;
  st.cat=h.cat||null;st.gridTitle=h.gridTitle;st.gridList=h.gridList;
  st.noFocus=true;
  try{render();}finally{st.noFocus=false;}
  var c=$("content"),fl=[];
  try{fl=[].slice.call(document.querySelectorAll("#content .f"));}catch(e){}
  var t=(h.fi>=0&&fl[h.fi])?fl[h.fi]:null;
  if(!t&&h.tabBtn)t=document.querySelector('.tab[data-tab="'+h.tabBtn+'"]');
  if(t){try{t.focus({preventScroll:true});}catch(e){}}
  if(c)c.scrollTop=h.scroll||0;
}
function backNav(){
  if(document.getElementById("trailerov")){return trailerBack();}
  /* 0.9.153: the on-screen Back arrow in the player called this straight away,
     so it walked the page stack while the stream was still open and landed on
     Home. Whatever brings Back here with a stream running now closes the player
     first, which puts back the page he started the episode from. */
  if(!$("player").classList.contains("hidden")){closePlayer();return true;}
  /* 0.9.196: inside the Quran tab this control walks the Quran chain (page, then
     list, then cover) before anything else. Without it the app history walked
     him out to another screen entirely, which is the fault he reported. */
  if(st.tab==="quran"&&window.Quran&&window.Quran.back&&window.Quran.back())return true;
  var od=document.querySelector(".dd .ddl");if(od&&od.parentNode&&od.parentNode._open){var bb0=od.parentNode.querySelector(".ddb");od.parentNode._open();if(bb0)bb0.focus({preventScroll:true});return true;}
  if(!$("dialog").classList.contains("hidden")){closeDialog();return true;}
  if(document.getElementById("multi")){closeMulti();return true;}
  if(HIST.length){histRestore(HIST.pop());return true;}
  if(st.view==="grid"&&st.cat){backFromCat();return true;}
  if(st.view==="grid"&&st.gridBack){var gb=st.gridBack;st.gridBack=null;st.view="rows";st.fromRows=false;gb();return true;}
  if(st.view==="grid"&&st.fromRows){st.view="rows";st.fromRows=false;render();restoreFocus();return true;}
  if(st.tab==="prayer"){st.tab="quran";st.view="rows";st.fromRows=false;render();restoreFocus();return true;}
  if(st.tab!=="home"){st.tab="home";st.view="rows";st.fromRows=false;render();restoreFocus();return true;}
  confirmExit();return true;
}
document.addEventListener("keydown",function(e){
  showBar();
  var k=e.keyCode;
  /* 0.9.153: while a page is being rebuilt behind the last frame of the stream,
     a second Back press or a held key must not walk on to Home */
  if(player.returning&&(k===K.BACK||k===K.ESC||k===K.BKSP)){e.preventDefault();return;}
  if(document.getElementById("trailerov")){
    var tov=document.getElementById("trailerov");
    if(k===K.BACK||k===K.ESC||k===K.BKSP||k===K.STOP){e.preventDefault();trailerBack();return;}
    if(k===K.LEFT||k===K.RIGHT||k===K.UP||k===K.DOWN){e.preventDefault();var bs=[].slice.call(tov.querySelectorAll(".btn")),ix=bs.indexOf(document.activeElement);if(k===K.RIGHT||k===K.DOWN)ix=Math.min(bs.length-1,ix+1);else ix=Math.max(0,ix-1);if(bs[ix])bs[ix].focus({preventScroll:true});return;}
    if(k===K.ENTER){var fa=document.activeElement;if(!fa||fa.tagName==="IFRAME"||!tov.contains(fa)){e.preventDefault();var b0=tov.querySelector(".btn");if(b0)b0.focus({preventScroll:true});}return;}
    return;
  }
  if(!$("player").classList.contains("hidden")){if(playerKey(e))e.preventDefault();return;}
  var a=document.activeElement,inInput=a&&a.tagName==="INPUT";
  if(k===K.LEFT||k===K.RIGHT){if(inInput)return;e.preventDefault();Nav.move(k===K.LEFT?"left":"right");return;}
  if(k===K.UP||k===K.DOWN){e.preventDefault();if(!rowsNav(k===K.UP?-1:1))Nav.move(k===K.UP?"up":"down");return;}
  if(k===K.ENTER){
    if(inInput)return;
    if(a&&(a.classList.contains("ep")||a.classList.contains("seprow"))&&a._toggle){e.preventDefault();if(e.repeat)return;held=false;holdT=setTimeout(function(){held=true;var x=document.activeElement;if(x&&x._toggle)x._toggle();},600);return;}
    if(a&&(a.classList.contains("card")||a.classList.contains("lrow2"))&&a._item){e.preventDefault();if(e.repeat)return;held=false;holdT=setTimeout(function(){held=true;var x=document.activeElement;if(x&&x.classList.contains("lrow2")&&x._item)liveRowOptions(x._item);else toggleFavOn(x);},600);return;}
    return;
  }
  if(k===K.YELLOW||k===K.RED){toggleFavOn(a);e.preventDefault();return;}
  if(k===K.BACK||k===K.ESC){e.preventDefault();backNav();}
});
document.addEventListener("keyup",function(e){
  if(e.keyCode!==K.ENTER)return;
  var a=document.activeElement;
  if(holdT){clearTimeout(holdT);holdT=0;if(!held&&a&&(a.classList.contains("card")||a.classList.contains("lrow2")||a.classList.contains("ep"))&&$("player").classList.contains("hidden"))a.click();}
  held=false;
});
/* Fullscreen from the top bar, at any time, with or without a stream playing. */
(function(){
  /* 0.9.94: a TV is always fullscreen and its browser has no fullscreen API, so
     the button did nothing there. It is removed when the capability is absent,
     and kept on the phone, desktop and browser builds that do have it. */
  /* 0.9.99: gate on the capability, not on a platform name. A TV browser
     reports the API and does nothing with it, so the two known TV systems are
     the only names that lose the button; a desktop or phone browser keeps it. */
  var fb=document.getElementById("navfs");if(!fb)return;
  var ua=navigator.userAgent||"";
  var tv=/web0s|webos|netcast|tizen|smart-tv|smarttv|hbbtv/i.test(ua);
  var can=!!(document.fullscreenEnabled||document.webkitFullscreenEnabled||document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen);
  if(can&&!tv){fb.style.display="";}else{fb.parentNode&&fb.parentNode.removeChild(fb);}
})();
function toggleFullscreen(){
  /* 0.9.220: on a phone the element is the thing that can go full screen, not the
     document, and the button reflects what the element is actually doing */
  var vv=$("video");
  if(phoneUI()&&vv&&typeof vv.webkitEnterFullscreen==="function"){
    try{
      if(vv.webkitDisplayingFullscreen)vv.webkitExitFullscreen();
      else vv.webkitEnterFullscreen();
    }catch(e){}
    return;
  }
  try{
    if(document.fullscreenElement||document.webkitFullscreenElement){
      (document.exitFullscreen||document.webkitExitFullscreen||function(){}).call(document);
    }else{
      var d=document.documentElement;
      (d.requestFullscreen||d.webkitRequestFullscreen||function(){}).call(d);
    }
  }catch(e){}
}
(function(){
  var fb=document.getElementById("navfs");
  if(!fb)return;
  var label=function(){var on=!!(document.fullscreenElement||document.webkitFullscreenElement);var lb=on?I18N.t("Exit fullscreen"):I18N.t("Fullscreen");fb.setAttribute("aria-label",lb);fb.title=lb;};
  fb.onclick=toggleFullscreen;
  document.addEventListener("fullscreenchange",label);
  document.addEventListener("webkitfullscreenchange",label);
  label();
})();
Array.prototype.forEach.call(document.querySelectorAll(".tab"),function(b){
  b.onclick=function(){
    var t=b.dataset.tab;
    if(t==="multi"){openMulti();return;}
    histPush();
    if(t==="sources"){st.tab="settings";st.view="rows";st.fromRows=false;render();return;}
    st.tab=t;st.view="rows";st.fromRows=false;render();
  };
});

/* ---------- clock and weather ---------- */
/* 0.9.46: optional city. Default (nothing picked) is the old behaviour: device time, Cairo weather. */
(function(){
  var cl=$("clock"),wx="",D,M;
  var CC=[["Cairo","القاهرة","Africa/Cairo",30.04,31.24],["Alexandria","الإسكندرية","Africa/Cairo",31.2,29.92],["Mecca","مكة المكرمة","Asia/Riyadh",21.42,39.83],["Medina","المدينة المنورة","Asia/Riyadh",24.47,39.61],["Riyadh","الرياض","Asia/Riyadh",24.71,46.68],["Jeddah","جدة","Asia/Riyadh",21.54,39.17],["Dubai","دبي","Asia/Dubai",25.2,55.27],["Abu Dhabi","أبوظبي","Asia/Dubai",24.45,54.38],["Doha","الدوحة","Asia/Qatar",25.29,51.53],["Kuwait City","الكويت","Asia/Kuwait",29.38,47.99],["Manama","المنامة","Asia/Bahrain",26.23,50.59],["Muscat","مسقط","Asia/Muscat",23.59,58.41],["Baghdad","بغداد","Asia/Baghdad",33.31,44.37],["Amman","عمّان","Asia/Amman",31.95,35.93],["Beirut","بيروت","Asia/Beirut",33.89,35.5],["Damascus","دمشق","Asia/Damascus",33.51,36.29],["Jerusalem","القدس","Asia/Jerusalem",31.77,35.21],["Istanbul","إسطنبول","Europe/Istanbul",41.01,28.98],["Tripoli","طرابلس","Africa/Tripoli",32.89,13.19],["Tunis","تونس","Africa/Tunis",36.81,10.18],["Algiers","الجزائر","Africa/Algiers",36.75,3.06],["Casablanca","الدار البيضاء","Africa/Casablanca",33.57,-7.59],["Khartoum","الخرطوم","Africa/Khartoum",15.5,32.56],["London","لندن","Europe/London",51.51,-0.13],["Paris","باريس","Europe/Paris",48.86,2.35],["Berlin","برلين","Europe/Berlin",52.52,13.4],["Madrid","مدريد","Europe/Madrid",40.42,-3.7],["Rome","روما","Europe/Rome",41.9,12.5],["Moscow","موسكو","Europe/Moscow",55.76,37.62],["New York","نيويورك","America/New_York",40.71,-74.01],["Chicago","شيكاغو","America/Chicago",41.88,-87.63],["Los Angeles","لوس أنجلوس","America/Los_Angeles",34.05,-118.24],["Toronto","تورونتو","America/Toronto",43.65,-79.38],["Karachi","كراتشي","Asia/Karachi",24.86,67.0],["Delhi","دلهي","Asia/Kolkata",28.61,77.21],["Singapore","سنغافورة","Asia/Singapore",1.35,103.82],["Tokyo","طوكيو","Asia/Tokyo",35.68,139.69],["Sydney","سيدني","Australia/Sydney",-33.87,151.21]];
  function sel(){var k="";try{k=String(Store.prefs().clockCity||"");}catch(e){}if(!k)return null;for(var i=0;i<CC.length;i++)if(CC[i][0]===k)return CC[i];return null;}
  function parts(c){
    var d=new Date(),h=d.getHours(),m=d.getMinutes(),dw=d.getDay(),dd=d.getDate(),mo=d.getMonth();
    if(c){try{
      var o=new Intl.DateTimeFormat("en-GB",{timeZone:c[2],hour12:false,year:"numeric",month:"numeric",day:"numeric",hour:"numeric",minute:"numeric"}).format(d);
      var x=/(\d+)\/(\d+)\/(\d+),?\s+(\d+):(\d+)/.exec(o);
      if(x){dd=+x[1];mo=+x[2]-1;h=+x[4]%24;m=+x[5];dw=new Date(Date.UTC(+x[3],mo,dd)).getUTCDay();}
    }catch(e){}}
    return {h:h,m:m,dw:dw,dd:dd,mo:mo};
  }
  function tick(){D=I18N.days();M=I18N.months();var c=sel(),p=parts(c),h=p.h,m=p.m;
    cl.textContent="";var t=el("div","ct",I18N.fmtHM(h,m)),dt=el("div","cd",(wx?wx+"  \u00B7  ":"")+(I18N.isRTL()?D[p.dw]+"\u060C "+p.dd+" "+M[p.mo]:D[p.dw]+", "+M[p.mo]+" "+p.dd));cl.appendChild(t);cl.appendChild(dt);}
  function weather(){var c=sel(),w=c?{lat:c[3],lon:c[4],label:(I18N.lang()==="ar"?c[1]:c[0])}:(window.APP_CONFIG&&APP_CONFIG.weather);if(!w||!window.fetch)return;
    fetch("https://api.open-meteo.com/v1/forecast?latitude="+w.lat+"&longitude="+w.lon+"&current=temperature_2m").then(function(r){return r.json();}).then(function(j){var t=j&&j.current&&j.current.temperature_2m;if(typeof t==="number"){wx=Math.round(t)+"\u00B0 "+(w.label||"");tick();}}).catch(function(){});}
  window.MimoClock={parts:function(c){return parts(c);},cities:function(){return CC;},refresh:function(){wx="";tick();weather();}};
  tick();setInterval(tick,20000);setTimeout(weather,3000);setInterval(weather,1800000);
})();

/* ---------- 0.9.90: one canvas rule for every screen ----------
   The whole app is drawn on a fixed 1920x1080 canvas: every page, the player,
   the dialogs and the detail page's placement maths assume it. On a TV the
   browser fits that canvas to the screen by itself. A desktop window is not a
   phone, so nothing fits it there: the canvas was either cropped at the window
   edge or drawn at its own size inside a smaller window, and the posters came
   out at the wrong size for the window while the layout kept its 1920 gaps.
   Measure the canvas against the window once and scale it to fit, so the same
   window size gives the same picture on every platform. */
/* 0.9.90: the desktop fit lives in js/pointer.js, which scales the canvas
   with one transform and centres it. A second fit here (a zoom on the root)
   scaled the layout twice on a desktop window, so it is gone. */

/* ---------- start ---------- */
var splashAt=Date.now();
/* 0.9.161: the launch line must always be seen to run and to finish, so the
   cover stays for a moment even when the library is already on the disk. */
function splashFillEnd(){var sp=document.querySelector("#splash .sp-line i");if(sp){try{loadPSet(sp,100);}catch(e){}}}
function splashWaitBar(cb){
  var n=0;
  var iv=setInterval(function(){
    n++;
    var sp=document.querySelector("#splash .sp-line i");
    if(!sp||LOADP.shown>=99.5||n>18){clearInterval(iv);if(sp)loadPSet(sp,100);setTimeout(cb,140);}
  },100);
}
function hideSplash(){var sp=$("splash");if(!sp||sp.classList.contains("out"))return;var w=Math.max(0,300-(Date.now()-splashAt));setTimeout(function(){sp.classList.add("out");sp.style.display="none";if(sp.parentNode)sp.parentNode.removeChild(sp);},w);}
setTimeout(hideSplash,45000);
function start(){
  render();
  try{loadPStart(7);}catch(e){}
  var s=activeSource()||Store.sources()[0];
  if(s){Store.setActive(s.id);var lp=loadSource(s);
    /* 0.9.132: the splash is the app's own cover, not a waiting room for the
       provider. It lifts as soon as the first screen is drawn, so opening the
       app no longer waits for the library to arrive; the skeleton fills in
       behind it and the rows appear as the data lands. */
    /* 0.9.133: the branded splash covers the wait and hands over straight to
       the library. It only lifts early (at six seconds) when the provider is
       still answering, and then the loading page takes over. */
    var shown=false,go=function(){if(shown)return;shown=true;splashWaitBar(hideSplash);};
    if(lp&&lp.then)lp.then(go,go);
    setTimeout(go,6000);
    var t=document.querySelector(".tab.on");if(t)t.focus({preventScroll:true});}
  else{splashFillEnd();hideSplash();setStatus(document.documentElement.classList.contains("phone")?"Welcome. Tap Add your source to start.":"Welcome. Press OK on Add your source.");setTimeout(function(){var b=document.querySelector("#content .hero .btn");if(b)b.focus({preventScroll:true});},50);}
}
$("ccbtn").onclick=function(){openTracks();};
$("c_rw").onclick=function(){seekBy(-10);};$("c_ff").onclick=function(){seekBy(10);};$("c_pp").onclick=togglePlay;
$("c_nx").onclick=function(){playNextItem();};
var epBtn=$("c_ep");if(epBtn)epBtn.onclick=function(){if(epP.on)closeEpPanel();else openEpPanel();};
var mmBtn=$("c_more");if(mmBtn)mmBtn.onclick=function(){if(mmP.on)closeMore();else openMore();};
if($("c_pv"))$("c_pv").onclick=function(){playPrev();};
if($("c_rs"))$("c_rs").onclick=function(){var v=$("video");if(player.live||!isFinite(v.duration))return;try{v.currentTime=0;var q=v.play();if(q&&q.catch)q.catch(function(){});}catch(e){}updateCtl();osd(I18N.t("Start over"),true);};
var swk=$("sw_keep");if(swk)swk.onclick=function(){hideSleepWarn();setSleep(60);osd("Sleep timer snoozed: 1 hour more",true);};
var sw15=$("sw_15");if(sw15)sw15.onclick=function(){hideSleepWarn();setSleep(15);osd("Sleep timer: 15 more minutes",true);};
var ngo=$("n_go");if(ngo)ngo.onclick=function(){stopNextUp();if(hasNext())play(player.items,player.idx+1);};
var nno=$("n_no");if(nno)nno.onclick=function(){stopNextUp();};$("c_cc").onclick=function(){openTracks("cc");};
var cback=$("c_back");if(cback)cback.onclick=function(){hideCtl();backNav();};
var cha=$("ch_audio");if(cha)cha.onclick=function(){openTracks("cc");};
var chs=$("ch_subs");if(chs)chs.onclick=function(){openTracks("cc");};
var chn=$("ch_next");if(chn)chn.onclick=function(){playNextItem();};
var cas=$("c_as");if(cas)cas.onclick=function(){openTracks("aspect");};$("c_st").onclick=function(){openTracks("menu");};
var csl=$("c_sl");if(csl)csl.onclick=function(){openTracks("sleep");};

/* 0.9.93: the bar takes remote focus. Focus alone never seeks; the cursor starts on the first Left/Right and only OK jumps. */
(function(){var s=$("c_seek");if(!s)return;
  s.addEventListener("focus",function(){scrub.typed="";scrub.streak=0;scrub.dir=0;scrub.step=10;});
  s.addEventListener("blur",function(){if(scrub.on)scrubCancel();});
  function pctAt(e){var r=$("cbar").getBoundingClientRect();if(!r.width)return 0;
    return Math.max(0,Math.min(1,isAR()?((r.right-e.clientX)/r.width):((e.clientX-r.left)/r.width)));}
  var drag=false;
  function setAt(e){var v=$("video");if(!isFinite(v.duration)||!v.duration)return;clearTimeout(ctl.t);v.currentTime=v.duration*pctAt(e);updateCtl();}
  s.addEventListener("mousedown",function(e){var v=$("video");if(player.live||!isFinite(v.duration)||!v.duration)return;e.preventDefault();scrubEnd();drag=true;setAt(e);});
  document.addEventListener("mousemove",function(e){if(drag)setAt(e);});
  document.addEventListener("mouseup",function(){if(!drag)return;drag=false;ctlArm();});
})();
document.addEventListener("focusin",function(e){var t=e.target;if(t&&t.tagName==="INPUT"&&$("dialog").contains(t)){$("dialog").scrollTop=0;}});
/* 0.9.64: click / tap / pointer-OK on the picture pauses or resumes, like Netflix. Controls, the close button and the mouse bar are not the picture, so clicking them does nothing extra. Double click goes fullscreen where the browser allows it. */
(function(){var pl=$("player"),ct=0;if(!pl)return;
  pl.addEventListener("click",function(e){
    var t=e.target;if(t!==pl&&t!==$("video")&&t.id!=="osd"&&t.id!=="ptitle"&&t.id!=="audioscr")return;
    if(player.audio)return;
    if(e.detail>=2){clearTimeout(ct);ct=0;var fs=$("m_fs");if(fs)fs.click();return;}
    clearTimeout(ct);ct=setTimeout(function(){ct=0;togglePlay();showCtl(player.live?"c_pp":"c_seek");},230);
  });})();
/* 0.9.94: pages that scroll further down say so, with a fade and a chevron at the
   bottom of the scrolling area. Rows are no longer cut by the panel edge with
   nothing to say there is more. */
(function(){
  /* 0.9.100: he asked for the overflow chevron to come off every page, so the
     element is not created at all. __vmore stays as a no-op because the row and
     settings code calls it after layout. */
  window.__vmore=function(){};
  return;
  var el=document.createElement("div");el.id="vmore";el.className="vmore";
  var ch=document.createElement("span");ch.className="vmchev";el.appendChild(ch);
  document.body.appendChild(el);
  function upd(sc){
    var t=sc||document.querySelector(".spane")||document.getElementById("content")||document.querySelector("main");
    if(!t||!t.scrollHeight){el.className="vmore";return;}
    var r=t.getBoundingClientRect();
    el.style.left=Math.round(r.left)+"px";el.style.width=Math.round(r.width)+"px";
    /* 0.9.100: real overflow only. A page that ends inside the viewport shows no
       cue even when padding makes scrollHeight larger than clientHeight. */
    var kids=t.children,lastB=0;
    for(var i=kids.length-1;i>=0;i--){var kr=kids[i].getBoundingClientRect();if(kr.height>1){lastB=kr.bottom;break;}}
    var realMore=lastB?((lastB-r.bottom)>8):false;
    if(!realMore||t.scrollHeight-t.clientHeight-t.scrollTop<=12){el.className="vmore";return;}
    el.style.top=Math.round(r.bottom-74)+"px";
    el.className="vmore on";
  }
  window.__vmore=function(){upd(null);};
  document.addEventListener("scroll",function(e){var t=e.target;upd(t&&t.scrollHeight&&t!==document?t:null);},true);
  document.addEventListener("focusin",function(){setTimeout(function(){upd(null);},150);});
  window.addEventListener("resize",function(){upd(null);});
})();
window.__app={qualPaint:qualPaint,openSleep:function(){openTracks("sleep");},openAspect:function(){openTracks("aspect");},openCC:function(){openTracks("cc");},closePanel:closeTracks,seekBy:seekBy,st:st,byName:byName,nameKey:nameKey,loadSource:loadSource,norm:norm,render:render,openCat:openCat,el:el,play:play,player:player,closePlayer:closePlayer,osd:osd,aspects:function(){return ASPECTS;},addDialog:addDialog,closeDialog:closeDialog,canPrev:canPrev,canNext:canNext,prevItem:playPrev,nextItem:playNextItem,contItems:contItems,saveProgress:saveProgress,openItem:openItem,applyPrefs:applyPrefs,episodesDialog:episodesDialog,showDetail:showDetail,vodReload:vodReload,catsOf:catsOf,catRow:catRow,openProviderCat:openProviderCat,showCtl:showCtl,hideCtl:hideCtl,collapseItems:collapseItems,collapseKey:collapseKey,openAll:openAll,allItems:allItems,openEpPanel:openEpPanel,epCount:function(){return epItems().length;}};
start();
})();

/* ---------- Magic Remote wheel: same as Up/Down (Shift or sideways = Left/Right) ---------- */
(function(){
  var K=Nav.KEY,last=0,acc=0,lastWheel=0,lx=-1,ly=-1;
  function fire(code){
    var ev=document.createEvent("Event");ev.initEvent("keydown",true,true);
    ev.keyCode=code;ev.which=code;
    var t=document.activeElement||document;t.dispatchEvent(ev);
  }
  function onWheel(e){
    wheelAt=Date.now();
    /* 0.9.135: inside the player a wheel notch raises the bar and does nothing
       else. It used to be turned into an Up or Down key press, and a Down with
       the player open walked the app out to another section, which is what he
       saw when he scrolled while a film was opening. An open panel keeps the
       wheel for its own scrolling. */
    var pl0=document.getElementById("player");
    if(pl0&&!pl0.classList.contains("hidden")){
      var open0=false;
      ["tracks","eppanel","dialog"].forEach(function(id){var el0=document.getElementById(id);if(el0&&!el0.classList.contains("hidden"))open0=true;});
      if(open0)return;
      var ae=document.activeElement;
      if(ae&&ae.tagName==="INPUT")return;
      e.preventDefault();e.stopPropagation();
      if(window.__app&&window.__app.showCtl)window.__app.showCtl();
      return;
    }
    var a=document.activeElement;if(a&&a.tagName==="INPUT")return;
    var dy=e.deltaY||0,dx=e.deltaX||0;
    if(e.wheelDelta&&!dy&&!dx)dy=-e.wheelDelta;
    var horiz=e.shiftKey||Math.abs(dx)>Math.abs(dy),d=horiz?(dx||dy):dy;
    if(!d)return;
    e.preventDefault();
    var now=Date.now();lastWheel=now;acc+=d;
    if(Math.abs(acc)<40)return;
    if(now-last<170)return;
    last=now;
    var code=horiz?(acc>0?K.RIGHT:K.LEFT):(acc>0?K.DOWN:K.UP);acc=0;
    fire(code);
  }
  document.addEventListener("wheel",onWheel,{passive:false});
  /* 0.9.31: the pointer never selects. Hovering a card used to focus it, and the
     focus handler then scrolled the page to that row, so simply moving the mouse
     down the Home screen threw the page down. Pointer movement may highlight an
     item (CSS :hover) and nothing more: no focus, no scroll. Selection is the
     remote's arrow keys and OK, or a click. */
  /* Scrolling is only ever the user's own scroll: wheel, scrollbar, touch or the
     arrow keys. Mouse position near an edge never scrolls anything. */
  /* safety net: if the TV delivers press and release but no click, open the item */
  var clickSeen=0,downEl=null,wheelAt=0;
  document.addEventListener("click",function(){clickSeen=Date.now();},true);
  document.addEventListener("mousedown",function(e){downEl=e.target&&e.target.closest?e.target.closest(".f"):null;},true);
  document.addEventListener("mouseup",function(e){
    var f=e.target&&e.target.closest?e.target.closest(".f"):null;
    if(!f||f!==downEl||f.tagName==="INPUT")return;var t0=Date.now();
    /* 0.9.139: a magic remote wheel notch reaches the page as a scroll and a
       press-release that carries no click. The fallback below took that for a
       real press and pressed whatever was focused, so a wheel over the Play
       button after Back started the same film again. A release that has a
       scroll either side of it is the scroll, not a press. */
    setTimeout(function(){
      if(clickSeen>=t0)return;
      if(Date.now()-wheelAt<700)return;
      if(document.body.contains(f))f.click();
    },200);
  },true);
  document.addEventListener("mousewheel",function(e){if(!("onwheel" in document))onWheel(e);},false);
})();
