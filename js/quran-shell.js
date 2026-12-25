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
  bar.classList.toggle("hidden",!on||!(audio&&!audio.paused&&audio.src));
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
  if(st.tab==="prayer"&&window.SirajPrayer){window.SirajPrayer.render(c);return;}
  if(window.Quran&&window.Quran.page)window.Quran.page(c);
  else {setTimeout(render,80);return;}
  /* 0.1.6: one door. The mushaf opens as the printed page, and the switch
   * between the text and the page lives inside the reader, because it is one
   * book seen two ways, not two features. The extra home-screen door is gone. */
  if(window.SirajAr&&SirajAr.sweep)SirajAr.sweep(c);
  continueBar(c);
  watchSwitch();
}
/* the bar that carries him back to where he stopped: a page number now, because
 * the reader is 604 pages and "the last page" was never a value */
function continueBar(c){
  if(!c||!window.SirajText)return;
  var p=1;
  try{p=parseInt(localStorage.getItem("siraj_text_page")||"1",10)||1;}catch(e){}
  if(p<1||p>604)p=1;
  var cont=c.querySelector(".qcont");
  /* quran.js only draws its bar once a page has been opened; ours is the page
   * number itself, so it is always there */
  if(!cont){
    var head=c.querySelector(".qhead2"), grid=c.querySelector(".qgrid2");
    if(!head||!grid)return;
    cont=el("button","qcont qgo2 f","");
    head.parentNode.insertBefore(cont,grid);
  }
  cont.textContent="";
  cont.appendChild(el("div","","\u25B6"));
  var box=el("div","");
  box.appendChild(el("b","","متابعة القراءة"));
  box.appendChild(el("small","","صفحة "+(window.SirajAr?SirajAr.arNum(p):p)+" من ٦٠٤"));
  cont.appendChild(box);
  cont.onclick=function(){SirajText.show(p);};
}
/* the switch inside the reader: the printed page and the text are the same 604
 * pages, so the number carries across without a lookup */
var switchT=0;
function watchSwitch(){
  if(switchT)return;
  switchT=setInterval(function(){
    var b=document.getElementById("st-to-text");
    var open=!!(window.Quran&&Quran.mshafOpen&&Quran.mshafOpen());
    var textOpen=!!(window.SirajText&&SirajText.state().open);
    if(open&&!b&&document.getElementById("app")){
      b=el("button","stswap","نص");
      b.id="st-to-text";
      b.onclick=function(){
        var p=1;
        try{p=(Quran.state().page|0)||1;}catch(e){}
        try{Quran.mshafExit();}catch(e){}
        setTimeout(function(){SirajText.show(p);},60);
      };
      document.getElementById("app").appendChild(b);
    }
    if(b)b.classList.toggle("on",open&&!textOpen);
    document.body.classList.toggle("msh-on",!!open);
    /* the bar is his: it is where the reciter and the playback options live, so
     * it stays on a mushaf page. Only the text view, which has no player, hides it. */
    if(bar&&textOpen)bar.classList.add("hidden");
    if(bar&&open&&!textOpen&&items.length)bar.classList.remove("hidden");
    /* the app refits the page on every image load with a box measured in the
     * scaled canvas; ours has to be the last word, so keep it running while the
     * mushaf is open */
    if(open)fitPage();
  },400);
}
document.addEventListener("keydown",function(e){
  var k=e.keyCode||0;
  /* 0.1.2: Back first closes the player, and only the player. Once nothing is
   * playing it falls through to quran.js, which closes the reciter sheet, then
   * the mushaf, then the open surah, then the sub-view. */
  if(k===27||k===461||k===8||k===166||k===10009){
    /* 0.1.9: Back used to stop the audio and swallow the key, so on the radio
     * screen the first press only silenced the station and never left. It now
     * stops the audio and lets the key through, so one press does both. */
    if(items.length)stop();
    if(st.tab==="prayer"){e.preventDefault();e.stopPropagation();st.tab="quran";st.view="rows";render();return;}
    return;
  }
  else if(k===32){if(items.length){e.preventDefault();toggle();}}
  else if(k===39){if(items.length){e.preventDefault();step(1);}}
  else if(k===37){if(items.length){e.preventDefault();step(-1);}}
},true);

/* 0.1.3: fit the mushaf page ourselves.
 *
 * js/quran.js sizes the page from .mshstage, and that box is measured inside
 * #app, which the app scales with a transform. At 1920x1080 that is correct; in
 * any other window the box it reads is wrong and the page collapsed to 40x57 px
 * at 1280x800 and 15x22 px on a 390 px phone. The app is TV-only, so it never
 * met this. Here the box is the canvas itself, which is always 1920x1080, so the
 * page keeps the same proportion of the screen at every window size and a page
 * of any proportions is shown whole.
 */
var CANVAS_W=1920,CANVAS_H=1080,HEADER=88,SIDE=40,BOTTOM=40,PLAYER_H=64; /* kept for fitPage() as a backstop */
function fitPage(){
  var wraps=document.querySelectorAll(".mshimgwrap");
  var full=document.body.classList.contains("msh-on");
  var stage=document.querySelector(".mshstage");
  /* the box the pages may use: between the mushaf's own top bar and the player
   * bar at the bottom, with a margin. Anything outside it is cropped, which is
   * exactly what happened: the stage ran from under the header to under the bar. */
  var k=1,app=document.getElementById("app");
  if(app){var ar2=app.getBoundingClientRect();if(ar2.width)k=ar2.width/CANVAS_W||1;}
  /* the two bars are fixed furniture of the mushaf view: the chips bar sits at
   * the top of the canvas, the player at the bottom. Measuring them per frame
   * gave a moving box (they fade and slide), so the box is these constants:
   * 140 px down to 992 px, the whole page pair inside it, nothing cut. */
  var topPx=140,botPx=CANVAS_H-88;
  if(full&&stage){
    stage.style.setProperty("top",topPx+"px","important");
    stage.style.setProperty("height",Math.max(200,botPx-topPx)+"px","important");
  }
  var bw=full?CANVAS_W-24:CANVAS_W-SIDE*2,bh=full?Math.max(200,botPx-topPx):CANVAS_H-HEADER-BOTTOM;
  var spread=document.querySelector(".mshwrap")&&document.querySelector(".mshwrap").classList.contains("sp");
  if(spread)bw=Math.floor((bw-24)/2);
  /* the pages are placed by us, in canvas pixels, inside the box between the two
   * bars: the app's stage is measured inside a scaled canvas and moves under us,
   * which is how the pair ended up cropped at both ends */
  var n=wraps.length, box=document.querySelector(".mshstage");
  if(box){box.style.setProperty("overflow","visible","important");
    box.style.setProperty("top","0","important");box.style.setProperty("height",CANVAS_H+"px","important");
    box.style.setProperty("left","0","important");box.style.setProperty("width",CANVAS_W+"px","important");}
  var placed=[];
  for(var i=0;i<n;i++){
    var iw=wraps[i],im=iw.querySelector(".mshim");
    if(!im)continue;
    var nw=+(im.getAttribute("data-w")||0),nh=+(im.getAttribute("data-h")||0);
    if(!nw||!nh){placed.push(null);continue;}
    var ar=nw/nh,w=Math.min(bw,bh*ar),h=w/ar;
    im.style.maxWidth="none";im.style.maxHeight="none";
    iw.style.maxWidth="none";iw.style.maxHeight="none";
    im.style.width=w+"px";im.style.height=h+"px";
    iw.style.width=w+"px";iw.style.height=h+"px";
    var pg=iw.firstElementChild;
    if(pg&&pg.style&&pg.getAttribute("data-page")){
      pg.style.transform="scale("+(w/nw)+")";pg.style.transformOrigin="0 0";
    }
    placed.push({el:iw,w:w,h:h});
  }
  var real=placed.filter(Boolean);
  if(real.length){
    var total=0,j;
    for(j=0;j<real.length;j++)total+=real[j].w;
    total+=24*(real.length-1);
    var start=Math.round((CANVAS_W-total)/2),top=Math.round(topPx+Math.max(0,(bh-real[0].h)/2));
    for(j=0;j<real.length;j++){
      var x=start;
      for(var q=0;q<j;q++)x+=real[q].w+24;
      /* an Arabic book opens with the earlier page on the right */
      if(real.length>1)x=start+(total-real[j].w)-(x-start);
      /* our top is in canvas pixels, the element's box starts lower than the
       * canvas top, so take that offset out or the page hangs into the bar */
      var parTop=real[j].el.parentElement?real[j].el.parentElement.getBoundingClientRect().top/k:0;
      real[j].el.style.position="absolute";
      real[j].el.style.setProperty("top",Math.round(top-parTop)+"px","important");
      real[j].el.style.setProperty("left",x+"px","important");
      real[j].el.style.setProperty("margin","0","important");
    }
  }
}
function wantSpread(){
  var w=window.innerWidth||CANVAS_W,h=window.innerHeight||CANVAS_H;
  return (w/h)>=1.2;
}
function applySpread(){
  try{
    if(!window.Quran||!Quran.setSpread||!Quran.state)return;
    var st=Quran.state();
    if(!st||!st.open)return;
    if(!!st.spread!==wantSpread())Quran.setSpread(wantSpread());
  }catch(e){}
}
function fitSoon(){
  applySpread();
  /* the app fits the page again on every image load and on resize, and its box
   * is the wrong one in a scaled window, so ours has to be the last word: it
   * runs for a few seconds after every render and on every image load. */
  var n=0,t=setInterval(function(){fitPage();if(++n>70)clearInterval(t);},120);
  fitPage();
}
document.addEventListener("load",function(e){
  var t=e.target;
  if(t&&t.classList&&(t.classList.contains("mshscan")||t.classList.contains("mshim")))fitSoon();
},true);
document.addEventListener("keydown",function(e){
  var k=e.keyCode||0;
  if(k===27||k===461||k===8){setTimeout(fitSoon,60);}
},true);
window.addEventListener("resize",fitSoon);
document.addEventListener("click",function(){setTimeout(fitSoon,60);},true);
window.__app={el:el,play:play,render:render,st:st,byName:byName};
window.Rattel={play:play,stop:stop,render:render,fit:fitPage,state:function(){return {items:items.length,idx:idx,playing:!!(audio&&!audio.paused)};}};
if(document.readyState!=="loading")render();else document.addEventListener("DOMContentLoaded",render);
})();
