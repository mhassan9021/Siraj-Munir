// Audio and subtitle track handling. Works with what the stream and the TV's player expose.
(function(){
var L3={eng:"en",ara:"ar",fra:"fr",fre:"fr",deu:"de",ger:"de",spa:"es",ita:"it",por:"pt",rus:"ru",tur:"tr",hin:"hi",zho:"zh",chi:"zh",jpn:"ja",kor:"ko",nld:"nl",dut:"nl",pol:"pl",swe:"sv",nor:"no",dan:"da",fin:"fi",ell:"el",gre:"el",heb:"he",fas:"fa",per:"fa",urd:"ur",ben:"bn",tha:"th",vie:"vi",ind:"id",msa:"ms",may:"ms",ukr:"uk",ces:"cs",cze:"cs",hun:"hu",ron:"ro",rum:"ro",bul:"bg",srp:"sr",hrv:"hr",slk:"sk",slo:"sk",cat:"ca",kur:"ku",amh:"am",swa:"sw",tam:"ta",tel:"te",pan:"pa",fil:"tl",tgl:"tl",und:"",zxx:""};
var NAMES={en:"English",ar:"Arabic",fr:"French",de:"German",es:"Spanish",it:"Italian",pt:"Portuguese",ru:"Russian",tr:"Turkish",hi:"Hindi",zh:"Chinese",ja:"Japanese",ko:"Korean",nl:"Dutch",pl:"Polish",sv:"Swedish",no:"Norwegian",da:"Danish",fi:"Finnish",el:"Greek",he:"Hebrew",fa:"Persian",ur:"Urdu",bn:"Bengali",th:"Thai",vi:"Vietnamese",id:"Indonesian",ms:"Malay",uk:"Ukrainian",cs:"Czech",hu:"Hungarian",ro:"Romanian",bg:"Bulgarian",sr:"Serbian",hr:"Croatian",sk:"Slovak",ca:"Catalan",ku:"Kurdish",am:"Amharic",sw:"Swahili",ta:"Tamil",te:"Telugu",pa:"Punjabi",tl:"Filipino"};
function norm(l){
  l=String(l||"").toLowerCase().replace(/_/g,"-").split("-")[0].trim();
  if(l.length===3&&L3.hasOwnProperty(l))return L3[l];
  return l;
}
var dn=null;try{if(window.Intl&&Intl.DisplayNames)dn=new Intl.DisplayNames(["en"],{type:"language"});}catch(e){dn=null;}
function langName(code){
  var n=norm(code);if(!n)return "";
  if(NAMES[n])return NAMES[n];
  try{if(dn){var x=dn.of(n);if(x&&x!==n)return x;}}catch(e){}
  return n.toUpperCase();
}
function guessLang(url){var m=/[._-]([a-z]{2,3})(?:[._-][a-z0-9]+)?\.(?:srt|vtt)(?:\?|$)/i.exec(String(url||""));return m?norm(m[1]):"";}

/* ---- subtitle text -> WebVTT ---- */
function decode(buf){
  var u8=new Uint8Array(buf);
  if(u8.length>2&&((u8[0]===0xFF&&u8[1]===0xFE)||(u8[0]===0xFE&&u8[1]===0xFF))){try{return new TextDecoder(u8[0]===0xFF?"utf-16le":"utf-16be").decode(buf);}catch(e){}}
  try{return new TextDecoder("utf-8",{fatal:true}).decode(buf);}catch(e){}
  var tries=["windows-1256","windows-1252"],best="";
  for(var i=0;i<tries.length;i++){
    try{
      var t=new TextDecoder(tries[i]).decode(buf);
      var ar=(t.match(/[\u0600-\u06FF]/g)||[]).length;
      if(i===0){if(ar>t.length*0.2)return t;best=best||"";}
      else return t;
    }catch(e){}
  }
  return new TextDecoder("utf-8").decode(buf);
}
function assToVtt(text){
  var lines=text.split("\n"),fmt=null,out="WEBVTT\n\n",n=0,i;
  for(i=0;i<lines.length;i++){
    var l=lines[i].replace(/^\s+|\s+$/g,"");
    if(/^Format:/i.test(l)&&!fmt&&/Start/i.test(l)&&/Text/i.test(l)){fmt=l.slice(7).split(",").map(function(x){return x.replace(/^\s+|\s+$/g,"").toLowerCase();});continue;}
    if(!/^Dialogue:/i.test(l)||!fmt)continue;
    var parts=l.slice(9).split(","),nf=fmt.length;
    var si=fmt.indexOf("start"),ei=fmt.indexOf("end"),ti=fmt.indexOf("text");
    if(si<0||ei<0||ti<0)continue;
    var body=parts.slice(ti).join(",").replace(/\{[^}]*\}/g,"").replace(/\\N/gi,"\n").replace(/\\h/g," ").replace(/^\s+|\s+$/g,"");
    if(!body)continue;
    n++;out+=n+"\n"+parts[si].replace(/^\s+|\s+$/g,"")+" --> "+parts[ei].replace(/^\s+|\s+$/g,"")+"\n"+body+"\n\n";
  }
  return out;
}
function toVtt(text){
  text=String(text).replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
  if(/^WEBVTT/.test(text))return text;
  if(/\[Events\]/i.test(text)&&/^Dialogue:/im.test(text))return assToVtt(text);
  var out="WEBVTT\n\n",blocks=text.split(/\n{2,}/),n=0;
  blocks.forEach(function(b){
    var lines=b.split("\n").filter(function(x){return x.trim()!=="";});if(!lines.length)return;
    var ti=-1;for(var i=0;i<lines.length;i++){if(/-->/.test(lines[i])){ti=i;break;}}
    if(ti<0)return;
    var time=lines[ti].replace(/(\d+:\d+:\d+),(\d+)/g,"$1.$2").replace(/(\d+:\d+),(\d+)/g,"$1.$2");
    var body=lines.slice(ti+1).join("\n").replace(/\{\\[^}]*\}/g,"");
    if(!body.trim())return;
    n++;out+=n+"\n"+time+"\n"+body+"\n\n";
  });
  return out;
}

/* ---- state ---- */
var S={selHls:null,native:false,ck:0,cur:null,delay:0,shown:"",dt:0,want:{},wd:0,audioNote:"",v:null,hls:null,item:null,side:[],urls:[],applied:{audio:false,sub:false},onchange:null};
function prefs(){return window.Store?Store.prefs():{};}
function setPref(k,v){if(window.Store)Store.setPref(k,v);}

function begin(video,hls,item,onchange){
  end();S.delay=0;S.selHls=null;S.native=false;S.v=video;S.hls=hls;S.item=item;S.onchange=onchange||null;S.applied={audio:false,sub:false};S.audioNote="";
  var re=function(){apply();if(S.onchange)S.onchange();};
  if(hls&&window.Hls){
    ["AUDIO_TRACKS_UPDATED","SUBTITLE_TRACKS_UPDATED","MANIFEST_PARSED","LEVEL_LOADED","SUBTITLE_TRACK_LOADED"].forEach(function(n){if(Hls.Events[n])hls.on(Hls.Events[n],re);});
  }
  S.h=re;
  ["loadedmetadata","playing","loadeddata"].forEach(function(n){video.addEventListener(n,re);});
  try{if(video.audioTracks&&video.audioTracks.addEventListener)video.audioTracks.addEventListener("addtrack",re);}catch(e){}
  try{if(video.textTracks&&video.textTracks.addEventListener)video.textTracks.addEventListener("addtrack",re);}catch(e){}
  applyStyle();clearInterval(S.dt);S.dt=setInterval(drawSub,150);
  /* 0.9.128: some TVs switch a subtitle track on by themselves and keep drawing
     it, so text shows while the chip says Off. Turn every embedded track off at
     start and again while the player settles, unless a subtitle is selected. */
  [400,1500,4000,9000].forEach(function(ms){setTimeout(forceSubsOff,ms);});
  var n=0;S.wd=setInterval(function(){apply();if(++n>16)clearInterval(S.wd);},500);
  (item&&item.subs||[]).forEach(function(s){addSidecar(s.url,s.label,s.lang||guessLang(s.url)).catch(function(){});});
}
function end(){
  clearInterval(S.wd);clearTimeout(S.ck);clearInterval(S.dt);S.cur=null;S.shown="";var so=document.getElementById("subtxt");if(so){if(so.firstChild)so.firstChild.textContent="";so.style.display="none";}S.want={};
  var v=S.v;
  if(v&&S.h){["loadedmetadata","playing","loadeddata"].forEach(function(n){v.removeEventListener(n,S.h);});
    try{if(v.audioTracks&&v.audioTracks.removeEventListener)v.audioTracks.removeEventListener("addtrack",S.h);}catch(e){}
    try{if(v.textTracks&&v.textTracks.removeEventListener)v.textTracks.removeEventListener("addtrack",S.h);}catch(e){}}
  S.side.forEach(function(t){if(t.parentNode)t.parentNode.removeChild(t);});S.side=[];
  S.urls.forEach(function(u){try{URL.revokeObjectURL(u);}catch(e){}});S.urls=[];
  S.v=null;S.hls=null;S.item=null;S.h=null;
}
function addSidecar(url,label,lang){
  if(!S.v)return Promise.reject(new Error("no video"));
  return fetch(url).then(function(r){if(!r.ok)throw new Error("Subtitle server answered "+r.status);return r.arrayBuffer();}).then(function(buf){return addBuffer(buf,label,lang);});
}
function tsec(x){var m=/^(?:(\d+):)?(\d+):(\d+)[.,](\d+)$/.exec(x.trim());if(!m)return NaN;return (+m[1]||0)*3600+(+m[2])*60+(+m[3])+(+("0."+m[4]));}
function parseVtt(vtt){
  var out=[],blocks=vtt.replace(/\r/g,"").split(/\n\s*\n/);
  for(var i=0;i<blocks.length;i++){
    var ln=blocks[i].split("\n"),k=-1;
    for(var j=0;j<ln.length;j++)if(ln[j].indexOf("-->")>=0){k=j;break;}
    if(k<0)continue;
    var p=ln[k].split("-->"),st=tsec(p[0]),en=tsec(p[1].trim().split(/\s+/)[0]);
    if(isNaN(st)||isNaN(en))continue;
    out.push({startTime:st,endTime:en,text:ln.slice(k+1).join("\n")});
  }
  out.sort(function(a,b){return a.startTime-b.startTime;});
  return out;
}
/* A loaded subtitle is kept as plain cues and drawn only by our overlay. It is never given to the TV's player,
   so the TV cannot draw a second copy on top. Loading the same subtitle again reuses the one entry. */
/* 0.9.57: providers such as SubDL send a .zip. Unpack it here and use the first .srt/.vtt/.ass/.ssa inside that
   holds real cues. */
function candidates(buf){
  var u=new Uint8Array(buf);
  if(u.length>4&&u[0]===0x50&&u[1]===0x4B){
    var ents=Zip.entries(buf).filter(function(e){return /\.(srt|vtt|ass|ssa)$/i.test(e.name)&&!/\/$/.test(e.name)&&!/__MACOSX/.test(e.name);});
    if(!ents.length)throw new Error("The zip has no .srt, .vtt or .ass file");
    var rank=function(e){return /\.(srt|vtt)$/i.test(e.name)?0:1;};
    ents.sort(function(a,b){return rank(a)-rank(b)||b.size-a.size;});
    return ents.map(function(e){return function(){var d=e.get();return d.buffer.slice(d.byteOffset,d.byteOffset+d.byteLength);};});
  }
  if(u.length>4&&u[0]===0x52&&u[1]===0x61&&u[2]===0x72&&u[3]===0x21)throw new Error("This download is a RAR archive, which cannot be opened here. Try another result");
  return [function(){return buf;}];
}
function addBuffer(buf,label,lang){
  if(!S.v)return Promise.reject(new Error("no video"));
  var cands,cues=null,ci,err=null;
  try{cands=candidates(buf);}catch(e){return Promise.reject(e);}
  for(ci=0;ci<cands.length&&!cues;ci++){
    try{var vtt=toVtt(decode(cands[ci]()));if(vtt.indexOf("-->")>=0){var cc=parseVtt(vtt);if(cc.length)cues=cc;}}catch(e){err=e;}
  }
  if(!cues)return Promise.reject(new Error("Not a subtitle file"));
  var key=cues.length+"|"+cues[0].startTime+"|"+cues[cues.length-1].endTime+"|"+(cues[Math.floor(cues.length/2)].text||"").slice(0,40)+"|"+norm(lang);
  for(var i=0;i<S.side.length;i++)if(S.side[i].key===key){var ex=S.side.splice(i,1)[0];S.side.push(ex);if(S.onchange)S.onchange();return Promise.resolve(ex.track);}
  var tr={label:label||langName(lang)||"External subtitles",srclang:norm(lang)||"und",key:key,track:{__sidecar:true,cues:cues,kind:"subtitles"}};
  S.side.push(tr);
  if(S.onchange)S.onchange();apply();
  return Promise.resolve(tr.track);
}

/* ---- own subtitle drawing for loaded (sidecar) subtitles: size, colour, position, background and delay ---- */
var SIZES=[["s","Small",34],["m","Medium",44],["l","Large",56],["xl","Extra large",68]];
var COLORS=[["white","White","#ffffff"],["yellow","Yellow","#ffe600"],["cyan","Cyan","#00e5ff"],["green","Green","#7cff6b"]];
var POSS=[["bottom","Bottom",70],["raised","Raised",190],["high","High",330]];
var BGS=[["off","Off","transparent"],["dark","Dark","rgba(0,0,0,0.55)"],["black","Black","#000000"]];
function pick(list,key,def){for(var i=0;i<list.length;i++)if(list[i][0]===key)return list[i];return list[def];}
function styleOf(){var p=prefs();return{size:pick(SIZES,p.subSize,1),color:pick(COLORS,p.subColor,0),pos:pick(POSS,p.subPos,0),bg:pick(BGS,p.subBg,1)};}
function applyStyle(){
  var st=styleOf(),o=document.getElementById("subtxt");
  if(o){o.style.fontSize=st.size[2]+"px";o.style.lineHeight=Math.round(st.size[2]*1.25)+"px";o.style.color=st.color[2];o.style.bottom=st.pos[2]+"px";
    var si=o.firstChild;if(si){si.style.background=st.bg[2];si.style.textShadow=st.bg[0]==="off"?"0 0 6px #000, 0 2px 4px #000, 0 0 2px #000":"none";}}
  var c=document.getElementById("cuecss");
  if(!c){c=document.createElement("style");c.id="cuecss";document.head.appendChild(c);}
  c.textContent="video::cue{font-size:"+st.size[2]+"px;color:"+st.color[2]+";background:"+(st.bg[0]==="off"?"transparent":st.bg[2])+"}";
}
function drawSub(){
  var o=document.getElementById("subtxt");if(!o)return;
  var txt="";
  if(S.v&&S.cur&&S.cur.cues){
    var t=(S.v.currentTime||0)-S.delay,cs=S.cur.cues,parts=[];
    for(var i=0;i<cs.length;i++){var c=cs[i];if(c.startTime<=t&&t<c.endTime)parts.push(c.text);else if(c.startTime>t+1)break;}
    txt=parts.join("\n").replace(/<[^>]*>/g,"").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">");
  }
  if(txt!==S.shown){S.shown=txt;if(o.firstChild)o.firstChild.textContent=txt;o.style.display=txt?"block":"none";}
}
function setDelay(d){S.delay=Math.round(d*10)/10;drawSub();return S.delay;}
function getDelay(){return S.delay;}

/* ---- listing ---- */
function setTextModes(chosen){
  var v=S.v;if(!v)return;
  for(var i=0;i<v.textTracks.length;i++){var t=v.textTracks[i];
    try{t.mode=(t===chosen)?"hidden":(t.__sidecar||!S.hls?"disabled":"hidden");}catch(e){}}
  S.cur=chosen||null;S.native=false;S.shown="\u0000";drawSub();
  clearTimeout(S.ck);
  if(chosen&&!chosen.__sidecar)S.ck=setTimeout(fallbackCheck,12000);
}
/* an embedded track is drawn by Mimo (so style and delay work). If the TV never hands over its cues, let the TV draw it. */
function fallbackCheck(){
  var t=S.cur;
  if(t&&!t.__sidecar&&(!t.cues||!t.cues.length)){try{t.mode="showing";}catch(e){}S.cur=null;S.native=true;S.nat=t;}
}
function adoptHls(i,info){
  if(S.selHls!==i||!S.v)return;
  var v=S.v,c=null,n=0;
  for(var k=0;k<v.textTracks.length;k++){var tt=v.textTracks[k];
    if(tt.__sidecar||(tt.kind!=="subtitles"&&tt.kind!=="captions"))continue;
    if(info&&info.name&&tt.label===info.name&&!c)c=tt;
    if(n===i&&!c)c=tt;n++;}
  if(c)setTextModes(c);
}
function styleMode(){return S.cur?"own":(S.native?"native":"none");}
function list(){
  var v=S.v,audio=[],subs=[];
  if(!v)return{audio:audio,subs:subs};
  // audio
  if(S.hls&&S.hls.audioTracks&&S.hls.audioTracks.length){
    S.hls.audioTracks.forEach(function(t,i){audio.push({idx:i+1,label:t.name||"",lang:norm(t.lang||t.language),on:S.hls.audioTrack===i,pick:function(){S.hls.audioTrack=i;}});});
  } else if(v.audioTracks&&v.audioTracks.length){
    for(var i=0;i<v.audioTracks.length;i++){(function(t,i){
      audio.push({idx:i+1,label:t.label||"",lang:norm(t.language),on:!!t.enabled,pick:function(){for(var j=0;j<v.audioTracks.length;j++)v.audioTracks[j].enabled=(v.audioTracks[j]===t);}});
    })(v.audioTracks[i],i);}
  }
  // subtitles
  if(S.hls&&S.hls.subtitleTracks&&S.hls.subtitleTracks.length){
    S.hls.subtitleTracks.forEach(function(t,i){subs.push({label:t.name||"",lang:norm(t.lang||t.language),on:(S.selHls==null?(S.hls.subtitleTrack===i&&S.hls.subtitleDisplay!==false):S.selHls===i),pick:function(){setTextModes(null);S.selHls=i;S.hls.subtitleDisplay=false;S.hls.subtitleTrack=i;setTimeout(function(){adoptHls(i,t);},500);setTimeout(function(){adoptHls(i,t);},2500);}});});
    S.side.forEach(function(tr){var t=tr.track;subs.push({label:tr.label,lang:norm(tr.srclang),on:S.cur===t,pick:function(){S.selHls=-1;try{S.hls.subtitleTrack=-1;}catch(e){}setTextModes(t);}});});
  } else {
    for(var k=0;k<v.textTracks.length;k++){(function(t){
      if(t.__sidecar||(t.kind!=="subtitles"&&t.kind!=="captions"))return;
      subs.push({label:t.label||"",lang:norm(t.language),on:S.cur?S.cur===t:t.mode==="showing",pick:function(){setTextModes(t);}});
    })(v.textTracks[k]);}
    S.side.forEach(function(tr){var t=tr.track;subs.push({label:tr.label,lang:norm(tr.srclang),on:S.cur===t,pick:function(){setTextModes(t);}});});
  }
  return{audio:audio,subs:subs};
}
function forceSubsOff(){
  var v=S.v;if(!v||S.cur)return;
  /* never undo a subtitle the viewer chose, or one that is still being applied */
  if(S.selHls!=null&&S.selHls>=0)return;
  if(S.want&&S.want.sub&&S.want.sub!=="off")return;
  try{if(v.textTracks)for(var i=0;i<v.textTracks.length;i++){var t=v.textTracks[i];if(t.__sidecar)continue;try{if(t.mode!=="disabled")t.mode="disabled";}catch(e){}}}catch(e){}
  if(S.hls){try{if(S.hls.subtitleDisplay!==false)S.hls.subtitleDisplay=false;if(S.hls.subtitleTrack!==-1)S.hls.subtitleTrack=-1;}catch(e){}}
}
function subsOff(){var v=S.v;if(!v)return;S.selHls=-1;if(S.hls){try{S.hls.subtitleTrack=-1;}catch(e){}}setTextModes(null);}

/* ---- remembered preference ---- */
function choose(kind,row){
  if(kind==="audio")S.want.audio="";else S.want.sub="";
  if(kind==="audio"){if(row)row.pick();setPref("audioLang",row?row.lang:"");}
  else{if(row)row.pick();else subsOff();setPref("subLang",row?(row.lang||"on"):"off");}
  S.applied[kind==="audio"?"audio":"sub"]=true;
  if(S.onchange)S.onchange();
  /* 0.9.128: read back what the player really has on after an audio switch. A TV
     can accept the call and keep the track it started with; the panel then says
     so instead of showing a name that does not match the sound. */
  if(kind==="audio"&&row){
    var want=row;
    setTimeout(function(){
      var l2=list(),hit=null;
      for(var i=0;i<l2.audio.length;i++)if(l2.audio[i].on){hit=l2.audio[i];break;}
      S.audioNote=(hit&&hit.idx===want.idx)?"":"noswitch";
      if(S.onchange)S.onchange();
    },1500);
  }
}
function apply(){
  if(!S.v)return;var p=prefs(),l=list();
  /* 0.9.102: a title that is Arabic plays its Arabic track first. Without this
     the player took whatever the stream marked default, which is how an Arabic
     film opened on "Audio English". A saved choice still wins over this. */
  if(!S.applied.audio&&!p.audioLang&&l.audio.length>1){
    try{
      var it0=(window.player&&window.player.items&&window.player.items[window.player.idx])||null;
      var nm0=String((it0&&it0.name)||"");
      if(/[\u0600-\u06FF]/.test(nm0)){
        var ar0=l.audio.filter(function(r){return r.lang==="ar";})[0];
        if(ar0){S.applied.audio=true;S.want.audio="ar";}
      }
    }catch(e){}
  }
  if(!S.applied.audio&&p.audioLang&&l.audio.length){
    var a=l.audio.filter(function(r){return r.lang===p.audioLang;})[0];
    if(a){S.applied.audio=true;S.want.audio=p.audioLang;}
  }
  if(!S.applied.sub&&p.subLang&&l.subs.length){
    if(p.subLang==="off"){S.applied.sub=true;S.want.sub="off";}
    else{var s=l.subs.filter(function(r){return r.lang===p.subLang;})[0];if(s){S.applied.sub=true;S.want.sub=p.subLang;}}
  }
  // keep re-asserting the remembered choice for a few seconds: players may reset tracks while starting up
  if(S.want.audio){var ar=l.audio.filter(function(r){return r.lang===S.want.audio;})[0];if(ar&&!ar.on)ar.pick();}
  if(S.want.sub==="off"){if(l.subs.some(function(r){return r.on;}))subsOff();}
  else if(S.want.sub){var sr=l.subs.filter(function(r){return r.lang===S.want.sub;})[0];if(sr&&!sr.on)sr.pick();}
}
window.Tracks={firstCue:function(){return S.cur&&S.cur.cues&&S.cur.cues.length?String(S.cur.cues[0].text):"";},begin:begin,end:end,list:list,choose:choose,addSidecar:addSidecar,addBuffer:addBuffer,styleOf:styleOf,applyStyle:applyStyle,setDelay:setDelay,styleMode:styleMode,getDelay:getDelay,STYLE:{SIZES:SIZES,COLORS:COLORS,POSS:POSS,BGS:BGS},langName:langName,audioNote:function(){return S.audioNote;},forceSubsOff:forceSubsOff,norm:norm,guessLang:guessLang,toVtt:toVtt,decode:decode};
if(typeof module!=="undefined")module.exports=window.Tracks;
})();
