/* سراج منير — 0.1.25: the cover paints first, the mushaf loads behind it.
 *
 * The cover used to wait for 1.35 MB of Quran text and four reader modules to
 * parse before it drew anything: on the set that was twenty seconds of blank
 * cream. None of that is needed to draw the cover, so it is loaded here, after
 * the cover's first paint. Anything that asks for the reader before it has
 * arrived waits for it and shows a line, instead of opening on an empty page.
 *
 * The same file asks for the plate as a baseline JPEG, because the set's
 * decoder gave our PNG no size at all and the plate collapsed to a strip. The
 * PNG stays as the fallback if the JPEG cannot be read.
 */
(function(){
var V="0.1.29";
var files=["js/siraj-text-data.js","js/siraj-pages.js","js/siraj-text.js",
           "js/siraj-pagefix.js","js/siraj-tafsir.js",
           "js/siraj-trans.js"];
var state=0;              /* 0 idle, 1 loading, 2 ready */
var queue=[],lineEl=null,lineTimer=0;

function waitLine(on){
  if(on){
    if(lineEl||lineTimer)return;
    lineTimer=setTimeout(function(){
      lineTimer=0;
      if(state===2)return;
      lineEl=document.createElement("div");
      lineEl.id="siraj-wait";
      lineEl.textContent="جارٍ فتح المصحف…";
      document.body.appendChild(lineEl);
    },350);
    return;
  }
  if(lineTimer){clearTimeout(lineTimer);lineTimer=0;}
  if(lineEl&&lineEl.parentNode)lineEl.parentNode.removeChild(lineEl);
  lineEl=null;
}
function flush(){
  waitLine(false);
  var a=queue;
  queue=[];
  for(var i=0;i<a.length;i++){try{a[i]();}catch(e){}}
}
function load(i){
  if(i>=files.length){state=2;flush();return;}
  var s=document.createElement("script");
  s.src=files[i]+"?v="+V;
  s.onload=function(){load(i+1);};
  s.onerror=function(){load(i+1);};
  document.head.appendChild(s);
}
function start(){if(state)return;state=1;load(0);}
function when(fn){
  if(state===2){try{fn();}catch(e){}return;}
  queue.push(fn);
  if(!state)start();
  waitLine(true);
}
function afterPaint(fn){
  if(window.requestAnimationFrame){
    requestAnimationFrame(function(){requestAnimationFrame(function(){setTimeout(fn,120);});});
  }else setTimeout(fn,600);
}
/* the document paints the cover itself until the app has drawn its own header;
   the boot class carries only the static header layout, so it goes at once */
function dropBoot(){
  try{if(document.body)document.body.className=document.body.className.replace(/\s*boot\b/,"");}catch(e){}
}
if(document.readyState==="complete")afterPaint(function(){dropBoot();start();});
else window.addEventListener("load",function(){afterPaint(function(){dropBoot();start();});});

window.SirajLazy={start:start,when:when,ready:function(){return state===2;}};

/* the reader's entry points exist from the first frame, so a press that lands
   before the data does waits for it instead of doing nothing */
var stubShow=function(p){when(function(){var t=window.SirajText;if(t&&t.show&&t.show!==stubShow)t.show(p);});};
window.SirajText={show:stubShow,hide:function(){},turn:function(){},go:function(){},
  goPage:function(p){stubShow(p);},
  state:function(){return {open:0,page:1,total:604,day:1,fs:0,lines:0};}};
var stubOpen=function(p){when(function(){var t=window.SirajTafsir;if(t&&t.openAt&&t.openAt!==stubOpen)t.openAt(p);});};
window.SirajTafsir={openAt:stubOpen};

/* the plate: the cover asks for quran/cover.png; every image this app creates
   has that request rewritten to the baseline JPEG the set can decode, before a
   byte is fetched, so there is no second request and no race with a re-render.
   If the JPEG cannot be read, the downscaled PNG is the fallback. */
(function(){
  try{
    var ce=document.createElement.bind(document);
    var proto=window.HTMLImageElement&&HTMLImageElement.prototype;
    var d=proto&&Object.getOwnPropertyDescriptor(proto,"src");
    if(!d||!d.set)return;
    document.createElement=function(t,o){
      var e=ce(t,o);
      if(t!=="img")return e;
      try{
        Object.defineProperty(e,"src",{configurable:true,
          get:function(){return d.get.call(e);},
          set:function(v){
            var s=String(v);
            if(s.length>=15&&s.slice(-15)==="quran/cover.png")s="quran/cover-tv.jpg";
            d.set.call(e,s);
          }});
        e.addEventListener("error",function(){
          try{
            var cur=e.getAttribute("src")||"";
            if(cur.slice(-12)==="cover-tv.jpg")d.set.call(e,"quran/cover-fallback.png");
          }catch(x){}
        });
      }catch(x){}
      return e;
    };
  }catch(e){}
})();
})();
