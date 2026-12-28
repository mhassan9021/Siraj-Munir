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
function fmt(s){
  s=Math.max(0,Math.floor(s||0));var m=Math.floor(s/60),x=s%60;
  var time=m+":"+(x<10?"0":"")+x;
  return window.SirajAr?SirajAr.arNum(time):time;
}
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
  if(st.tab==="prayer"&&window.SirajPrayer){window.SirajPrayer.render(c,back);return;}
  if(window.Quran&&window.Quran.page)window.Quran.page(c);
  else {setTimeout(render,80);return;}
  /* 0.1.6: one door. The mushaf opens as the printed page, and the switch
   * between the text and the page lives inside the reader, because it is one
   * book seen two ways, not two features. The extra home-screen door is gone. */
  if(window.SirajAr&&SirajAr.sweep)SirajAr.sweep(c);
  wireRadio(c);
  continueBar(c);
  /* 0.1.15: the next prayer with its countdown sits on the cover as well as on
     the prayer screen. It is a card, not a badge: pressing it opens the screen */
  if(window.SirajPrayer&&SirajPrayer.homeCard)SirajPrayer.homeCard(c);
  coverNav(c);
  watchSwitch();
}

/* ---- the four doors on the cover ----
 * One row, for a remote: the prayer times, the surah list, the tafsir and the
 * radio. The two shared buttons stay in the page but out of sight, and this row
 * presses them, so the surah list and the radio open exactly as they always did
 * and no shared file is edited. A phone keeps its own cover: no row there.
 */
var NAV_ICONS={
  prayer:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 20.5h17"/><path d="M5.5 20.5v-7a6.5 6.5 0 0 1 13 0v7"/><path d="M12 6.2V3.6"/><path d="M9.8 20.5v-2.6a2.2 2.2 0 0 1 4.4 0v2.6"/></svg>',
  surahs:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6.6C10.4 5.2 8.5 4.5 6 4.5v13.2c2.5 0 4.4.7 6 2.1 1.6-1.4 3.5-2.1 6-2.1V4.5c-2.5 0-4.4.7-6 2.1z"/><path d="M12 6.6v13.2"/></svg>',
  tafsir:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 4.5h10.5a2.5 2.5 0 0 1 2.5 2.5v13H8a2.5 2.5 0 0 1-2.5-2.5z"/><path d="M8.8 8.6h6.4M8.8 12h6.4M8.8 15.4h4"/></svg>',
  radio:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2.3"/><path d="M8.3 15.7a5.3 5.3 0 0 1 0-7.4M15.7 8.3a5.3 5.3 0 0 1 0 7.4M5.5 18.5a9.3 9.3 0 0 1 0-13M18.5 5.5a9.3 9.3 0 0 1 0 13"/></svg>'
};
function coverNav(c){
  if(!c)return;
  var wrap=c.querySelector(".qbookwrap");
  if(!wrap||wrap.querySelector(".qnav"))return;
  if(document.documentElement.classList.contains("phone"))return;
  var surahs=null,radio=null,bs=c.querySelectorAll(".qbook2"),i;
  for(i=0;i<bs.length;i++){
    if(bs[i].classList.contains("qbook3"))radio=bs[i];else surahs=bs[i];
  }
  /* out of sight is not enough: a hidden box still measures, so the D-pad would
     land on it. They leave the focus list here and stay pressable by the tiles. */
  if(surahs)surahs.classList.remove("f");
  if(radio)radio.classList.remove("f");
  var row=el("div","qnav");
  function tile(id,label,icon,fn){
    var b=el("button","qnav-t f","");
    b.type="button";b.id=id;
    var sp=el("span","qnav-i","");
    sp.innerHTML=NAV_ICONS[icon]||"";
    b.appendChild(sp);
    b.appendChild(el("span","qnav-n",label));
    b.onclick=fn;
    row.appendChild(b);
    return b;
  }
  tile("siraj-nav-prayer","مواقيت الصلاة","prayer",function(){
    try{st.tab="prayer";st.view="rows";render();}catch(e){}
  });
  tile("siraj-nav-surahs","سور القرآن","surahs",function(){if(surahs)surahs.click();});
  tile("siraj-nav-tafsir","التفسير","tafsir",function(){
    var p=1;
    try{p=parseInt(localStorage.getItem("siraj_text_page")||"1",10)||1;}catch(e){}
    if(!(p>=1&&p<=604))p=1;
    try{if(window.SirajText)SirajText.show(p);}catch(e){return;}
    setTimeout(function(){try{if(window.SirajTafsir)SirajTafsir.openAt(p);}catch(e){}},700);
  });
  tile("siraj-nav-radio","إذاعة القرآن","radio",function(){if(radio)radio.click();});
  wrap.appendChild(row);
  wrap.classList.add("qnav-on");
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
/* 0.1.14: نص is the fourth control of the reader's row, beside the spread, the
 * zoom and the reciter, drawn as a text mark. It used to be a loose box at the
 * top-left corner of the glass, outside every other control. The row is rebuilt
 * by the app on every render, so the chip is put back the moment the row is
 * there without it. */
function ensureTextChip(){
  var chips=document.querySelector(".mshctop .mshchips");
  if(!chips||document.getElementById("st-to-text"))return;
  var c=el("button","cb ic f stxt","");
  c.id="st-to-text";c.type="button";c.title="نص";
  var g=document.createElement("span");g.className="tk txt";c.appendChild(g);
  c.onclick=function(ev){
    if(ev)ev.stopPropagation();
    /* in place: the printed page stays open under the text, so Back and رجوع
       both put him back on the page he was reading, not on the cover */
    var p=1;try{p=(Quran.state().page|0)||1;}catch(e){}
    try{SirajText.show(p);}catch(e){}
    try{c.blur();}catch(e){}
  };
  chips.appendChild(c);
}
var chipWatch=0;
function watchChips(){
  if(chipWatch||!window.MutationObserver)return;
  var soon=0;
  var obs=new MutationObserver(function(){
    if(soon)return;
    soon=setTimeout(function(){soon=0;try{ensureTextChip();}catch(e){}},40);
  });
  obs.observe(document.body,{childList:true,subtree:true});
}
var switchT=0;
function watchSwitch(){
  if(switchT)return;
  watchChips();
  switchT=setInterval(function(){
    var open=!!(window.Quran&&Quran.mshafOpen&&Quran.mshafOpen());
    var textOpen=!!(window.SirajText&&SirajText.state().open);
    /* 0.1.14: نص is one control of the reader, in the same row as the spread,
       the zoom and the reciter, and it is drawn as a text mark. It used to be a
       loose box at the top-left corner of the glass, outside every other
       control. The row is rebuilt by the app on every render, so the chip is
       put back whenever the row is there without it. */
    if(open)ensureTextChip();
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
/* Standalone navigation. The shared Quran renderer owns its subview state;
 * Siraj owns the hardware key bridge and the radio/prayer screen controls. */
function radioOpen(){return !!document.querySelector("#content .qregions");}
function focusControl(e){if(e&&e.focus){try{e.focus({preventScroll:true});}catch(err){e.focus();}}}
function wireRadio(c){
  if(!radioOpen())return;
  var rail=c.querySelector(".srail");
  if(!rail)return;
  var prayer=rail.querySelector("button.ritem");
  if(prayer)prayer.id="siraj-radio-prayer";
  var b=el("button","ritem f","رجوع");
  b.type="button";b.id="siraj-radio-back";b.onclick=back;
  rail.insertBefore(b,prayer);
}
function back(){
  /* inside the prayer screen, the month's table comes back to today first */
  if(st.tab==="prayer"&&window.SirajPrayer&&SirajPrayer.back&&SirajPrayer.back())return true;
  if(st.tab==="prayer"){
    st.tab="quran";st.view="rows";render();
    focusControl(document.getElementById("siraj-radio-prayer"));
    return true;
  }
  if(window.SirajText&&SirajText.state().open){SirajText.hide();return true;}
  if(radioOpen()&&window.Quran&&Quran.back){
    // Coming from the surah grid, the shared first step clears the grid's
    // saved open flag. Finish leaving radio on the same press, not the next.
    var moved=Quran.back();
    if(moved&&radioOpen())Quran.back();
    if(!radioOpen())focusControl(document.getElementById("siraj-nav-radio")||document.querySelector("#content .qbook3"));
    return moved;
  }
  if(items.length)stop();
  return !!(window.Quran&&Quran.back&&Quran.back());
}
function radioMove(k){
  var buttons=document.querySelectorAll("#content .srail button,#content .spane button,#qplayer:not(.hidden) button");
  var current=document.activeElement,box=current&&current.getBoundingClientRect(),best=null,score=Infinity;
  if(!box||!box.width||Array.prototype.indexOf.call(buttons,current)<0){focusControl(buttons[0]);return;}
  var x=(box.left+box.right)/2,y=(box.top+box.bottom)/2,h=k===37||k===39,sign=(k===39||k===40)?1:-1;
  for(var i=0;i<buttons.length;i++){
    var r=buttons[i].getBoundingClientRect();if(!r.width||!r.height)continue;
    var dx=(r.left+r.right)/2-x,dy=(r.top+r.bottom)/2-y;
    var along=(h?dx:dy)*sign,across=Math.abs(h?dy:dx);
    if(along<1)continue;
    var dist=along+across*3;
    if(dist<score){score=dist;best=buttons[i];}
  }
  if(best){focusControl(best);try{best.scrollIntoView({block:"nearest",inline:"nearest"});}catch(err){}}
}
function isBack(e,k){
  return k===27||k===461||k===8||k===166||k===10009||
    e.key==="Escape"||e.key==="GoBack"||e.key==="BrowserBack"||e.key==="Back";
}
document.addEventListener("keydown",function(e){
  var k=e.keyCode||0;
  if(isBack(e,k)){
    var tag=e.target&&e.target.tagName;
    if(k===8&&(tag==="INPUT"||tag==="TEXTAREA"||e.target.isContentEditable))return;
    if(back()){e.preventDefault();e.stopImmediatePropagation();}
    return;
  }
  if(radioOpen()&&k>=37&&k<=40){e.preventDefault();e.stopImmediatePropagation();radioMove(k);return;}
  if(k===32){if(items.length&&!(e.target&&e.target.tagName==="BUTTON")){e.preventDefault();toggle();}}
  else if(k===39){if(items.length){e.preventDefault();step(1);}}
  else if(k===37){if(items.length){e.preventDefault();step(-1);}}
},true);
window.SirajNav={back:back};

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
  var stage=document.querySelector(".mshstage");
  /* 0.1.14: zoom set its class but nothing changed on screen, because the fit
     below writes an inline width and height on every page and an inline size
     beats the zoom rules in the stylesheet. Zoomed, the page is sized here
     instead: one screen wide at the first step, wider than the screen at the
     second, with the app's own panning moving it. */
  var wrapEl=document.querySelector(".mshwrap");
  var z=wrapEl?(wrapEl.classList.contains("z1")?1:(wrapEl.classList.contains("z2")?2:0)):0;
  if(z){
    var ZW=z===2?3072:CANVAS_W;
    if(stage){
      stage.style.setProperty("top","0","important");
      stage.style.setProperty("height",CANVAS_H+"px","important");
      stage.style.setProperty("left","0","important");
      stage.style.setProperty("width",CANVAS_W+"px","important");
      stage.style.setProperty("overflow","hidden","important");
    }
    for(var zi=0;zi<wraps.length;zi++){
      var zw=wraps[zi],zim=zw.querySelector(".mshim");
      if(!zim)continue;
      var znw=+(zim.getAttribute("data-w")||0),znh=+(zim.getAttribute("data-h")||0);
      if(!znw||!znh)continue;
      var zk=ZW/znw,zh=Math.round(znh*zk);
      zim.style.maxWidth="none";zim.style.maxHeight="none";
      zw.style.maxWidth="none";zw.style.maxHeight="none";
      zim.style.width=ZW+"px";zim.style.height=zh+"px";
      zw.style.width=ZW+"px";zw.style.height=zh+"px";
      zw.style.position="static";zw.style.setProperty("margin","0 12px","important");
      zw.style.setProperty("left","auto","important");zw.style.setProperty("top","auto","important");
      var zpg=zw.firstElementChild;
      if(zpg&&zpg.style&&zpg.getAttribute("data-page")){zpg.style.transform="scale("+zk+")";zpg.style.transformOrigin="0 0";}
    }
    return;
  }
  /* the box the pair may use: between the mushaf's own top bar and the player,
   * in canvas pixels. The app measures its own box inside a scaled canvas and
   * moves it, so we pin it here and let the app centre the pages inside it. */
  var TOP=140, BOT=CANVAS_H-88;
  if(stage){
    stage.style.setProperty("top",TOP+"px","important");
    stage.style.setProperty("height",(BOT-TOP)+"px","important");
    stage.style.setProperty("left","0","important");
    stage.style.setProperty("width",CANVAS_W+"px","important");
    stage.style.setProperty("overflow","visible","important");
  }
  var bw=CANVAS_W-24, bh=BOT-TOP;
  var placed=[];
  var spread=document.querySelector(".mshwrap")&&document.querySelector(".mshwrap").classList.contains("sp");
  if(spread)bw=Math.floor((bw-24)/2);
  for(var i=0;i<wraps.length;i++){
    var iw=wraps[i],im=iw.querySelector(".mshim");
    if(!im)continue;
    var nw=+(im.getAttribute("data-w")||0),nh=+(im.getAttribute("data-h")||0);
    if(!nw||!nh)continue;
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
  /* centre the pair ourselves, in canvas pixels, measured against whatever box
   * the element is actually positioned in: the app's stage moves and is inset,
   * and that inset is what pushed the page off centre on one side */
  var real=placed.filter(Boolean);
  if(real.length){
    var k=1,app=document.getElementById("app");
    if(app){var ar0=app.getBoundingClientRect();if(ar0.width)k=ar0.width/CANVAS_W||1;}
    var total=0,j;
    for(j=0;j<real.length;j++)total+=real[j].w;
    total+=24*(real.length-1);
    var start=Math.round((CANVAS_W-total)/2);
    var top=TOP+Math.round(Math.max(0,(bh-real[0].h)/2));
    for(j=0;j<real.length;j++){
      var x=start;
      for(var q=0;q<j;q++)x+=real[q].w+24;
      if(real.length>1)x=start+(total-real[j].w)-(x-start); /* the earlier page on the right */
      var op=real[j].el.offsetParent;
      var pr=op?op.getBoundingClientRect():{left:0,top:0};
      real[j].el.style.position="absolute";
      real[j].el.style.setProperty("left",Math.round(x-pr.left/k)+"px","important");
      real[j].el.style.setProperty("top",Math.round(top-pr.top/k)+"px","important");
      real[j].el.style.setProperty("margin","0","important");
    }
  }
}
function wantSpread(){
  var w=window.innerWidth||CANVAS_W,h=window.innerHeight||CANVAS_H;
  return (w/h)>=1.2;
}
/* 0.1.14: the spread used to be re-decided from the screen shape on every click
   and every render, so pressing the spread chip set it and the same press put it
   straight back: the control looked dead. The shape only picks the starting
   state now; once he chooses, his choice is kept and survives the app's own
   re-render. */
var spreadPref=(function(){
  try{var v=localStorage.getItem("siraj_spread");if(v==="0"||v==="1")return +v;}catch(e){}
  return wantSpread()?1:0;
})();
function saveSpread(){
  try{localStorage.setItem("siraj_spread",String(spreadPref));}catch(e){}
}
function applySpread(){
  try{
    if(!window.Quran||!Quran.setSpread||!Quran.state)return;
    var st=Quran.state();
    if(!st||!st.open)return;
    if(!!st.spread!==!!spreadPref)Quran.setSpread(!!spreadPref);
  }catch(e){}
}
/* a press on any chip of the row is his choice; the spread chip is the only one
   that changes it, so reading it back after the press is enough */
document.addEventListener("click",function(e){
  var t=e.target;
  if(!t||!t.closest||!t.closest(".mshchips"))return;
  setTimeout(function(){
    try{var st=Quran.state&&Quran.state();if(st&&st.open){spreadPref=st.spread?1:0;saveSpread();}}catch(err){}
  },0);
},true);
/* 0.1.30: the printed mushaf is gone. He reads the text mushaf, so every door
 * that used to open the printed page — the cover plate, the continue bar, a
 * surah card — opens the text reader at the page that used to be printed.
 *
 * The printed view is also the largest thing this app ever allocated: two
 * 1280x1830 scans is 18.7 MB of bitmap for a page shown about 700 px wide, and
 * on his set that was enough to make the TV restart the app. It is not drawn
 * any more, so nothing can start that decode.
 *
 * The click is taken in the capture phase, before the button's own handler, and
 * stopped there; the redirect runs in a timeout so the reader opens outside the
 * press that caused it. The observer below is the belt: if any other route ever
 * opens the printed view, it is closed again in the same moment. */
function openText(p){
  try{if(window.SirajText&&SirajText.show)SirajText.show(p);}catch(e){}
}
/* the page a surah starts on, from our own 604-page index: the app's page
 * lookup draws rather than answers, so it is not usable for this */
function pageOfSurah(n){
  var PG=window.SIRAJ_PAGES||[];
  for(var i=0;i<PG.length;i++)if(PG[i][0]===n)return i+1;
  return 1;
}
function savedPage(){
  var p=1;
  try{p=parseInt(localStorage.getItem("siraj_text_page")||"1",10)||1;}catch(e){}
  if(!(p>=1&&p<=604))p=1;
  return p;
}
document.addEventListener("click",function(e){
  var t=e.target;
  if(!t||!t.closest)return;
  var card=t.closest(".qsc"),book=t.closest(".qbook"),cont=t.closest(".qcont,.qgo2");
  if(!card&&!book&&!cont)return;
  var p=savedPage();
  if(card&&card._s)p=pageOfSurah(card._s)||p;
  e.preventDefault();e.stopPropagation();
  setTimeout(function(){openText(p);},0);
},true);
var killN=0;
function killPrinted(){
  var w=document.querySelector(".mshwrap");
  if(!w)return;
  if(killN>20)return;
  killN++;setTimeout(function(){killN=Math.max(0,killN-1);},400);
  var p=savedPage();
  try{var st=window.Quran&&Quran.state&&Quran.state();if(st&&st.page)p=st.page;}catch(e){}
  try{if(window.Quran&&Quran.mshafExit)Quran.mshafExit();}catch(e){}
  try{document.body.classList.remove("dsurface","msh-on");}catch(e){}
  try{if(w.parentNode)w.parentNode.removeChild(w);}catch(e){}
  openText(p);
}
try{
  new MutationObserver(function(){
    if(document.querySelector(".mshwrap"))setTimeout(killPrinted,0);
  }).observe(document.body,{childList:true,subtree:true});
}catch(e){}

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
/* ---- arrows on the cover and the surah grid ----
 * This app ships without Mimo's nav.js: the key table was provided here but not
 * the movement, so on a TV a remote could focus the cover's one button and
 * nothing else. With four doors on the cover that is a hole, not a nuisance.
 * This is the same geometric move the other app uses, kept small and scoped: it
 * acts only on the Quran rows (the cover and the surah grid), never in the
 * reader, where quran.js already owns the arrows.
 */
(function(){
  function visible(el){var r=el.getBoundingClientRect();return r.width>0&&r.height>0;}
  function focusables(){
    var root=document.getElementById("content")||document;
    return Array.prototype.slice.call(root.querySelectorAll(".f")).filter(visible);
  }
  function move(dir){
    var cur=document.activeElement,list=focusables();
    if(!cur||!cur.classList||!cur.classList.contains("f")||list.indexOf(cur)<0){if(list[0])list[0].focus({preventScroll:true});return;}
    var a=cur.getBoundingClientRect(),best=null,bs=1e9;
    var ax=a.left+a.width/2,ay=a.top+a.height/2;
    list.forEach(function(el){
      if(el===cur)return;
      var b=el.getBoundingClientRect(),bx=b.left+b.width/2,by=b.top+b.height/2,dx=bx-ax,dy=by-ay,prim,sec;
      if(dir==="left"){if(dx>=-2)return;prim=-dx;sec=Math.abs(dy);}
      else if(dir==="right"){if(dx<=2)return;prim=dx;sec=Math.abs(dy);}
      else{
        if(dir==="up"?dy>=-2:dy<=2)return;
        prim=Math.abs(dy);
        var ov=Math.min(a.right,b.right)-Math.max(a.left,b.left);
        if(ov<=0)return;
        sec=Math.abs(a.left-b.left)*0.3;
      }
      var sc=prim+sec*3;
      if(sc<bs){bs=sc;best=el;}
    });
    if(best){try{best.focus({preventScroll:true});}catch(e){best.focus();}}
  }
  window.Nav=window.Nav||{KEY:{}};
  if(!window.Nav.move){window.Nav.move=move;window.Nav.focusables=focusables;}
  document.addEventListener("keydown",function(e){
    var k=e.keyCode||0;
    if(k<37||k>40)return;
    if(st.tab!=="quran")return;
    if(document.querySelector(".tftop"))return;
    if(window.SirajText&&SirajText.state().open)return;
    if(window.Quran&&Quran.mshafOpen&&Quran.mshafOpen())return;
    if(radioOpen())return;
    var tg=e.target&&e.target.tagName;
    if(tg==="INPUT"||tg==="TEXTAREA")return;
    if(!document.querySelector("#content .f"))return;
    e.preventDefault();
    move(k===37?"left":k===39?"right":k===38?"up":"down");
  });
})();
window.__app={el:el,play:play,render:render,st:st,byName:byName};
window.Rattel={play:play,stop:stop,render:render,fit:fitPage,state:function(){return {items:items.length,idx:idx,playing:!!(audio&&!audio.paused)};}};
if(document.readyState!=="loading")render();else document.addEventListener("DOMContentLoaded",render);
})();
