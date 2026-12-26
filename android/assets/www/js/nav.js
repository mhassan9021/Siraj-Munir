(function(){
var KEY={LEFT:37,UP:38,RIGHT:39,DOWN:40,ENTER:13,BACK:461,ESC:27,BKSP:8,YELLOW:405,RED:403,PLAY:415,PAUSE:19,STOP:413,FF:417,RW:412,INFO:457};
function scope(){
  var tp=document.getElementById("tracks");
  if(tp&&!tp.classList.contains("hidden"))return tp;
  var d=document.getElementById("dialog");
  if(d.classList.contains("hidden")){var mu=document.getElementById("multi");return mu||document;}
  return d;
}
function visible(el){var r=el.getBoundingClientRect();return r.width>0&&r.height>0;}
/* 0.9.133: every press used to walk the whole screen and measure every
   focusable element, which on a big page is the cost that made the cursor feel
   late on the TV. The list is built once per screen and reused until the screen
   changes (render, a dialog opening or closing, more rows arriving). */
var fcache={tok:-1,list:null};
function ftok(){return window.__navTok||0;}
function focusables(){
  if(fcache.tok===ftok()&&fcache.list){
    var keep=[];
    for(var i=0;i<fcache.list.length;i++){var e=fcache.list[i];if(e.isConnected!==false)keep.push(e);}
    return keep;
  }
  var l=Array.prototype.slice.call(scope().querySelectorAll(".f")).filter(visible);
  fcache.tok=ftok();fcache.list=l;return l.slice();
}
function move(dir){
  var cur=document.activeElement, list=focusables();
  if(!cur||!cur.classList||!cur.classList.contains("f")||list.indexOf(cur)<0){ if(list[0]) list[0].focus({preventScroll:true}); return; }
  var a=cur.getBoundingClientRect(), best=null, bs=1e9;
  var ax=a.left+a.width/2, ay=a.top+a.height/2;
  list.forEach(function(el){
    if(el===cur) return;
    var b=el.getBoundingClientRect(), bx=b.left+b.width/2, by=b.top+b.height/2, dx=bx-ax, dy=by-ay, prim, sec;
    if(dir==="left"){ if(dx>=-2) return; prim=-dx; sec=Math.abs(dy); }
    else if(dir==="right"){ if(dx<=2) return; prim=dx; sec=Math.abs(dy); }
    else if(dir==="up"||dir==="down"){
      if(dir==="up"?dy>=-2:dy<=2) return; prim=Math.abs(dy);
      var ov=Math.min(a.right,b.right)-Math.max(a.left,b.left);
      if(ov<=0) return;
      sec=Math.abs(a.left-b.left)*0.3;
    }
    var s=prim+sec*3;
    if(s<bs){bs=s;best=el;}
  });
  if(best){ try{best.focus({preventScroll:true});}catch(e){best.focus();} }
}
window.Nav={KEY:KEY,move:move,focusables:focusables};
})();

/* 0.9.60: the Back key of other platforms is turned into the one key code the app handles (461). Tizen sends 10009,
   some browsers send GoBack, BrowserBack or XF86Back. Runs first (capture), so every screen sees a normal Back. */
(function(){
  var again=false;
  document.addEventListener("keydown",function(e){
    if(again)return;
    var k=e.keyCode,n=String(e.key||"");
    if(k===10009||n==="GoBack"||n==="BrowserBack"||n==="XF86Back"){
      e.preventDefault();e.stopImmediatePropagation();
      var ev=document.createEvent("Event");ev.initEvent("keydown",true,true);ev.keyCode=461;ev.which=461;
      again=true;try{(document.activeElement||document).dispatchEvent(ev);}finally{again=false;}
    }
  },true);
})();
