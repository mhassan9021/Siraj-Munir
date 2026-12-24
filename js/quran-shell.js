/* Rattel: the Quran section as its own app, out of the same files.
 *
 * js/quran.js was written against a small surface of the Mimo app object:
 * A().el, A().play, A().render, A().st (tab, view, noFocus) and A().byName.
 * This file provides exactly that surface, with a plain audio player instead of
 * the video player, so quran.js and quran-data.js load here unchanged and a fix
 * to the Quran lands in both apps at once.
 */
(function(){
/* quran.js asks Nav.KEY for every key it understands, including Back (461).
 * In Mimo, js/nav.js provides it. This app does not load nav.js, so Nav was
 * undefined and the first thing isBackKey() touched threw a ReferenceError:
 * the back handler died before it could close anything, which is why Back did
 * nothing on the TV, Esc nothing on Windows and the Android back gesture just
 * left the app. Only the key table is needed here, so only the key table is
 * provided. Mimo keeps its own nav.js untouched. */
window.Nav=window.Nav||{KEY:{LEFT:37,UP:38,RIGHT:39,DOWN:40,ENTER:13,BACK:461,ESC:27,BKSP:8,
  YELLOW:405,RED:403,PLAY:415,PAUSE:19,STOP:413,FF:417,RW:412,INFO:457}};
var st={tab:"quran",view:"rows",noFocus:false};
var audio=null,items=[],idx=0,bar=null,title=null,pbtn=null,label=null;

/* the same element helper the app uses: class, translated text, and the arrow
   glyphs turned into the arrow span the stylesheet draws */
var ARW=/[\u25BE\u25BC\u25B8\u25B6\u203A\u2039\u2190\u2192\u2304\u275A]/;
function arw(){var s=document.createElement("span");s.className="arw down";s.setAttribute("aria-hidden","true");return s;}
function el(tag,cls,text){
  var e=document.createElement(tag);
  if(cls)e.className=cls;
  if(text!=null){
    e.textContent=window.I18N?I18N.t(text):text;
    var t=String(e.textContent);
    if(ARW.test(t)){e.textContent=t.replace(/[\u25BE\u25BC\u25B8\u25B6\u203A\u2039\u2190\u2192\u2304\u275A]/g,"").replace(/\s+$/,"");e.appendChild(arw());}
  }
  return e;
}
function nameKey(s){return String(s||"").replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g,"").replace(/^(ال|ٱل)/,"").replace(/\s+/g," ").trim().toLowerCase();}
function byName(a,b){var x=nameKey(a&&a.name),y=nameKey(b&&b.name);return x<y?-1:x>y?1:0;}

function playerBar(){
  if(bar)return bar;
  bar=el("div","qplayer hidden");bar.id="qplayer";
  label=el("div","qptitle","");title=el("div","qpsub","");
  pbtn=el("button","btn f sm","Pause");pbtn.onclick=function(){toggle();};
  var nx=el("button","btn f sm","Next");nx.onclick=function(){step(1);};
  var pv=el("button","btn f sm","Previous");pv.onclick=function(){step(-1);};
  var stp=el("button","btn f sm","Stop");stp.onclick=function(){stop();};
  bar.appendChild(label);bar.appendChild(title);bar.appendChild(pv);bar.appendChild(pbtn);bar.appendChild(nx);bar.appendChild(stp);
  document.body.appendChild(bar);
  return bar;
}
function showBar(on){
  playerBar();
  bar.classList.toggle("hidden",!on);
}
function setNow(){
  var it=items[idx]||{};
  if(label)label.textContent=it.name||"";
  if(title)title.textContent=(it.quran?"":"")+(audio&&audio.duration?fmt(audio.currentTime)+" / "+fmt(audio.duration):"");
}
function fmt(s){s=Math.max(0,Math.floor(s||0));var m=Math.floor(s/60),x=s%60;return m+":"+(x<10?"0":"")+x;}
function play(list,i){
  if(!list||!list.length)return;
  items=list.slice();idx=Math.max(0,Math.min(list.length-1,i|0));
  if(!audio){audio=new Audio();audio.preload="auto";
    audio.onended=function(){step(1);};
    audio.onpause=function(){if(pbtn)pbtn.textContent="Play";};
    audio.onplay=function(){if(pbtn)pbtn.textContent="Pause";};
    audio.ontimeupdate=setNow;
  }
  var it=items[idx];
  audio.src=it.url;audio.play().catch(function(){});
  showBar(true);setNow();
}
function toggle(){if(!audio)return;if(audio.paused)audio.play().catch(function(){});else audio.pause();}
function step(n){
  var j=idx+n;
  if(j<0||j>=items.length){stop();return;}
  play(items,j);
}
function stop(){
  if(audio){try{audio.pause();}catch(e){}audio.removeAttribute("src");try{audio.load();}catch(e){}}
  items=[];idx=0;showBar(false);
}
function render(){
  var c=document.getElementById("content");
  if(!c)return;
  c.textContent="";
  try{if(window.I18N&&I18N.apply)I18N.apply();}catch(e){}
  if(window.Quran&&window.Quran.page)window.Quran.page(c);
  else setTimeout(render,80);
}
document.addEventListener("keydown",function(e){
  var k=e.keyCode||0;
  /* 0.1.2: Back first closes the player, and only the player. Once nothing is
   * playing it falls through to quran.js, which closes the reciter sheet, then
   * the mushaf, then the open surah, then the sub-view. */
  if(k===27||k===461||k===8||k===166||k===10009){
    if(items.length){e.preventDefault();e.stopPropagation();stop();}
    return;
  }
  else if(k===32){if(items.length){e.preventDefault();toggle();}}
  else if(k===39){if(items.length){e.preventDefault();step(1);}}
  else if(k===37){if(items.length){e.preventDefault();step(-1);}}
},true);

window.__app={el:el,play:play,render:render,st:st,byName:byName};
window.Rattel={play:play,stop:stop,render:render,state:function(){return {items:items.length,idx:idx,playing:!!(audio&&!audio.paused)};}};
if(document.readyState!=="loading")render();else document.addEventListener("DOMContentLoaded",render);
})();
