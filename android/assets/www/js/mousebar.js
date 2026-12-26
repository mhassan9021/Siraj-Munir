/* Mimo IPTV - mouse control bar.
   A desktop-only convenience: on any platform, moving a mouse over the picture
   brings up a control bar with play/pause, seek, volume, quality, audio and
   subtitles, aspect and fullscreen. It never takes keyboard focus, so remote
   and keyboard navigation on a TV behave exactly as before. */
(function(){
var bar=null,seek=null,vol=null,qsel=null,timeEl=null,liveEl=null,hideT=0,lastFocus=null,active=false;
var hasMouse=false;

function A(){return window.__app||{};}
function vid(){
  var a=A();
  if(a.player&&a.player.audio){var au=document.getElementById("audio");if(au)return au;}
  return document.getElementById("video");
}
function playerOpen(){var p=document.getElementById("player");return p&&!p.classList.contains("hidden");}
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e;}
/* 0.9.74: the bar draws its own icons. The unicode media glyphs were still
   being taken over by the Windows emoji font and came out blue, so nothing in
   this bar depends on a font any more. */
var SVG='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">';
var ICONS={
  prev:SVG+'<path d="M7 5v14M19 5.6L9.5 12 19 18.4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  next:SVG+'<path d="M17 5v14M5 5.6L14.5 12 5 18.4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  play:'<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M7 4.5L20 12 7 19.5z" fill="currentColor"/></svg>',
  pause:SVG+'<path d="M8 5v14M16 5v14" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg>',
  close:'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  full:'<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
function click(id){var b=document.getElementById(id);if(b)b.click();}
function fmt(s){s=Math.max(0,Math.floor(s||0));var m=Math.floor(s/60),r=s%60;return m+":"+(r<10?"0":"")+r;}

function build(){
  if(bar)return bar;
  var p=document.getElementById("player");if(!p)return null;
  bar=el("div");bar.id="mbar";bar.setAttribute("tabindex","-1");
  /* 0.9.113: the bar is the same bar in both languages. He asked for it: the
     controls keep their order and the progress line fills from the left in
     Arabic too, so the whole bar is pinned to left-to-right. */
  bar.setAttribute("dir","ltr");
  seek=document.createElement("input");seek.type="range";seek.className="mseek";seek.min=0;seek.max=1000;seek.value=0;seek.tabIndex=-1;
  bar.appendChild(seek);
  var row=el("div","mrow");
  var pv=el("button","mnav","");pv.innerHTML=ICONS.prev;pv.id="m_pv";pv.title="Previous";pv.tabIndex=-1;row.appendChild(pv);
  var pp=el("button",null,"");pp.innerHTML=ICONS.pause;pp.id="m_pp";pp.tabIndex=-1;row.appendChild(pp);
  var nx=el("button","mnav","");nx.innerHTML=ICONS.next;nx.id="m_nx";nx.title="Next";nx.tabIndex=-1;row.appendChild(nx);
  var rw=el("button",null,"\u21BA10");rw.id="m_rw";rw.title="Back 10 seconds";rw.tabIndex=-1;row.appendChild(rw);
  var ff=el("button",null,"\u21BB10");ff.id="m_ff";ff.title="Forward 10 seconds";ff.tabIndex=-1;row.appendChild(ff);
  liveEl=el("span","mlive","LIVE");liveEl.style.display="none";row.appendChild(liveEl);
  timeEl=el("span","mtime","0:00 / 0:00");row.appendChild(timeEl);
  /* 0.9.118: what quality is actually playing, next to the clock. */
  var qel=el("span","mqual","");qel.id="m_qual";qel.setAttribute("dir","ltr");row.appendChild(qel);
  var mute=el("button",null,"Mute");mute.id="m_mute";mute.tabIndex=-1;row.appendChild(mute);
  vol=document.createElement("input");vol.type="range";vol.className="mvol";vol.id="mvol";vol.min=0;vol.max=100;vol.value=100;vol.tabIndex=-1;row.appendChild(vol);
  qsel=document.createElement("select");qsel.id="m_q";qsel.tabIndex=-1;row.appendChild(qsel);
  var sl=el("button",null,"Sleep");sl.id="m_sleep";sl.tabIndex=-1;row.appendChild(sl);
  var cc=el("button",null,"CC");cc.id="m_cc";cc.tabIndex=-1;row.appendChild(cc);
  var asp=el("button",null,"Aspect");asp.id="m_asp";asp.tabIndex=-1;row.appendChild(asp);
  /* 0.9.111: the bar he actually uses on the laptop. He asked for one thing on
     it and nothing else changed: a button that opens the whole episode list of
     the series playing, so an episode can be picked without leaving the film. */
  var epb=el("button",null,"All episodes");epb.id="m_ep";epb.tabIndex=-1;epb.title="All episodes";row.appendChild(epb);
  var fs=el("button",null,"");fs.innerHTML=ICONS.full;fs.id="m_fs";fs.tabIndex=-1;row.appendChild(fs);
  row.appendChild(el("span","msp"));
  var cl=el("button",null,"");cl.innerHTML=ICONS.close;cl.id="m_close";cl.tabIndex=-1;
  bar.appendChild(row);
  p.appendChild(bar);
  p.appendChild(cl);

  pp.onclick=function(){click("c_pp");sync();};
  pv.onclick=function(){var a=A();if(a.prevItem)a.prevItem();sync();};
  nx.onclick=function(){var a=A();if(a.nextItem)a.nextItem();sync();};
  rw.onclick=function(){var a=A();if(a.seekBy)a.seekBy(-10);sync();};
  ff.onclick=function(){var a=A();if(a.seekBy)a.seekBy(10);sync();};
  mute.onclick=function(){var v=vid();if(!v)return;v.muted=!v.muted;sync();};
  /* 0.9.74: the X closes the open panel first and only then the player, so a
     click on it never stops the film while a sheet is showing. */
  cl.onclick=function(){var a=A(),tp=document.getElementById("tracks");
    if(tp&&!tp.classList.contains("hidden")){if(a.closePanel)a.closePanel();return;}
    if(a.closePlayer)a.closePlayer();};
  sl.onclick=function(){var a=A();if(a.openSleep)a.openSleep();};
  cc.onclick=function(){click("c_cc");};
  asp.onclick=function(){var a=A();if(a.openAspect)a.openAspect();};
  epb.onclick=function(){var a=A();if(a.openEpPanel)a.openEpPanel();if(window.__mbarHide)window.__mbarHide();};
  fs.onclick=function(){
    try{
      if(document.fullscreenElement||document.webkitFullscreenElement){
        (document.exitFullscreen||document.webkitExitFullscreen||function(){}).call(document);
      }else{
        var d=document.documentElement;
        (d.requestFullscreen||d.webkitRequestFullscreen||function(){}).call(d);
      }
    }catch(e){}
  };
  seek.oninput=function(){var v=vid();if(!v||!isFinite(v.duration)||v.duration<=0)return;v.currentTime=seek.value/1000*v.duration;sync();};
  vol.oninput=function(){var v=vid();if(!v)return;v.volume=vol.value/100;v.muted=vol.value==0;sync();};
  qsel.onchange=function(){
    var a=A(),pl=a.player;
    if(pl&&pl.hls&&pl.hls.levels){pl.hls.currentLevel=parseInt(qsel.value,10);}
  };
  /* 0.9.102: entering the bar used to clear the timer and never re-arm it, so a
     pointer that came to rest on the bar kept the whole overlay up for ever.
     Entering now restarts the same idle timer as everything else. */
  bar.addEventListener("mouseenter",function(){schedule();});
  /* moving over the bar is real input, so it keeps the bar up; resting does not */
  bar.addEventListener("mousemove",function(){if(bar&&bar.classList.contains("on"))schedule();});
  bar.addEventListener("mouseleave",function(){schedule();});
  return bar;
}

function levels(){
  var a=A(),pl=a.player;
  if(pl&&pl.hls&&pl.hls.levels&&pl.hls.levels.length)return pl.hls.levels;
  return null;
}
function buildQuality(){
  if(!qsel)return;
  var L=levels(),v=vid();
  qsel.textContent="";
  var o=document.createElement("option");
  if(L&&L.length>1){
    o.value="-1";o.textContent="Auto";qsel.appendChild(o);
    for(var i=0;i<L.length;i++){
      var op=document.createElement("option");
      op.value=String(i);
      /* Live streams often report no height and no bitrate; never print "0k". */
      var h=+L[i].height||0,b=+L[i].bitrate||0;
      op.textContent=h?h+"p":(b?Math.round(b/1000)+"k":"Level "+(i+1));
      qsel.appendChild(op);
    }
    var a=A();if(a.player&&a.player.hls)qsel.value=String(a.player.hls.currentLevel);
    qsel.style.display="";
  }else if(L&&L.length===1&&(+L[0].height||+L[0].bitrate)){
    var h1=+L[0].height||0,b1=+L[0].bitrate||0;
    o.value="-1";o.textContent=h1?h1+"p":Math.round(b1/1000)+"k";
    qsel.appendChild(o);qsel.disabled=true;qsel.style.display="";return;
  }else if(L){
    qsel.style.display="none";return;
  }else{
    o.value="-1";o.textContent=(v&&v.videoHeight)?("Source "+v.videoHeight+"p"):"Source";
    qsel.appendChild(o);qsel.disabled=true;return;
  }
  qsel.disabled=false;
}
function sync(){
  if(!bar)return;
  var v=vid(),a=A(),pl=a.player;
  if(!v)return;
  var live=!!(pl&&pl.live);
  liveEl.style.display=live?"":"none";
  timeEl.style.display=live?"none":"";
  seek.className="mseek"+(live||!isFinite(v.duration)||v.duration<=0?" off":"");
  if(!live&&isFinite(v.duration)&&v.duration>0){
    seek.value=Math.round(v.currentTime/v.duration*1000);
    timeEl.textContent=fmt(v.currentTime)+" / "+fmt(v.duration);
  }
  var pp=document.getElementById("m_pp");if(pp)pp.innerHTML=v.paused?ICONS.play:ICONS.pause;
  var mu=document.getElementById("m_mute");if(mu)mu.textContent=(v.muted||v.volume===0)?"Unmute":"Mute";
  if(vol)vol.value=Math.round((v.muted?0:v.volume)*100);
  var pvb=document.getElementById("m_pv"),nxb=document.getElementById("m_nx");
  /* 0.9.74: an episode opened from Continue Watching is a one-item list, so
     these two had nothing to do and looked dead. Hide them when there is no
     other item, instead of showing a button that does nothing. */
  var hp=!!(a.canPrev&&a.canPrev()),hn=!!(a.canNext&&a.canNext());
  if(pvb){pvb.disabled=!hp;pvb.style.display=hp?"":"none";}
  if(nxb){nxb.disabled=!hn;nxb.style.display=hn?"":"none";}
  buildQuality();
  /* the button only exists when there is a list to open */
  var epb2=document.getElementById("m_ep");
  if(epb2)epb2.style.display=((A().epCount&&A().epCount())>1)?"":"none";
}
function pl0(){return document.getElementById("player")||document.body;}
function schedule(){
  clearTimeout(hideT);
  hideT=setTimeout(function(){
    if(!bar)return;
    /* 0.9.102: a pointer that merely rests over the bar used to keep it up for
       ever - the hover check re-armed the timer each time it fired, so the bar
       never went away unless the mouse was moved off it. Only real movement
       keeps it now; a still pointer lets it go like any other idle input. */
    bar.classList.remove("on");pl0().classList.remove("mb-on");
    if(A().hideCtl)A().hideCtl();
  },3500);
}
function show(){
  if(!playerOpen()){if(bar)bar.classList.remove("on");return;}
  if(!build())return;
  if(!bar.classList.contains("on")){
    bar.classList.add("on");pl0().classList.add("mb-on");
    if(A().hideCtl)A().hideCtl();
    var f=document.activeElement;
    if(f&&f!==document.body)lastFocus=f;
  }
  sync();schedule();
}
/* 0.9.79: a TV has no mouse, but an LG magic remote does move a pointer, and
   that used to raise this bar on top of the remote's own bar: the same controls
   drawn twice, one over the other. On the TV platforms the remote bar is the
   only one, and this one never appears. */
function onTV(){
  try{
    /* 0.9.259: the shared television test (app.html, #tvtest) instead of a
       private copy of the pattern. The copy missed a set that names itself
       MiTV rather than "Android TV", so an Android television never got this
       bar. The one switch for that platform is tvbarAndroidTV in js/config.js:
       set it to false and Android sets go back to how they were. */
    var tv=(window.__mimoIsTV&&window.__mimoIsTV())||false;
    if(!tv){
      try{
        if(/web0S|webOS|SMART-TV|Tizen|BRAVIA|Android TV|AFT[A-Z]/i.test(navigator.userAgent||""))tv=true;
      }catch(e2){}
    }
    if(tv&&/android/i.test(navigator.userAgent||"")){
      var cfg=window.APP_CONFIG||{};
      if(cfg.tvbarAndroidTV===false)return false;
    }
    return tv;
  }catch(e){}
  return false;
}
var TV=onTV();
/* Only a real mouse turns this on. A TV remote sends keys, never mousemove. */
function onMouse(e){
  if(TV)return;
  if(e&&e.pointerType&&e.pointerType!=="mouse")return;
  hasMouse=true;
  if(playerOpen())show();
}
/* the remote bar is the one that owns the screen on a TV */
function hide(){hasMouse=false;if(bar)bar.classList.remove("on");pl0().classList.remove("mb-on");}
window.__mbarHide=hide;
document.addEventListener("mousemove",onMouse,true);
document.addEventListener("pointerdown",function(e){
  if(TV||!hasMouse)return;
  if(playerOpen()&&!bar)build();
},true);
/* Keep the bar in step with the player without touching the remote path. */
setInterval(function(){
  if(TV||!hasMouse)return;
  if(playerOpen()){if(!bar)build();else sync();}
},900);
/* 0.9.127: one bar per input. Once a mouse has been used on a computer, the
   mouse bar is the only bar: a key press or a click on the picture raises it
   too, instead of switching to the remote bar. That switch was the two
   different bars he kept seeing. Before any mouse use, keys get the remote bar. */
document.addEventListener("keydown",function(){
  if(hasMouse)return;
  if(bar){bar.classList.remove("on");pl0().classList.remove("mb-on");}
  var c=document.getElementById("ctl");if(c)c.style.display="";
},true);
/* 0.9.134: he asked for this on the TV. A magic remote moves a pointer and turns
   a wheel, and neither used to do anything over a playing film. Moving the
   pointer or turning the wheel now brings up the remote bar, which is the bar a
   TV already uses. It still goes away on its own after five seconds without
   input, and it never shows over an open panel. */
function overlayOpen(){
  var ids=["tracks","eppanel","dialog"];
  for(var i=0;i<ids.length;i++){var e=document.getElementById(ids[i]);if(e&&!e.classList.contains("hidden"))return true;}
  return false;
}
var tvMoveT=0,tvX=-1,tvY=-1;
function tvReveal(e){
  if(!playerOpen()||overlayOpen())return;
  var a=A();if(!a.showCtl)return;
  /* 0.9.136: a resting pointer must not keep the bar up. Only a real movement
     counts, so a remote left on the table cannot swallow the Back button. */
  if(e&&e.clientX!=null){
    if(tvX>=0&&Math.abs(e.clientX-tvX)<8&&Math.abs(e.clientY-tvY)<8)return;
    tvX=e.clientX;tvY=e.clientY;
  }
  var now=Date.now();if(now-tvMoveT<220)return;tvMoveT=now;
  a.showCtl();
}
if(TV){
  document.addEventListener("mousemove",tvReveal,true);
  document.addEventListener("pointermove",tvReveal,true);
  document.addEventListener("wheel",tvReveal,{capture:true,passive:true});
}
window.MouseBar={show:show,sync:sync,hide:hide,active:function(){return !TV&&hasMouse;}};
})();
