/* سراج منير — 0.1.20: a mushaf page never sits blank.
 *
 * The shared renderer (js/quran-print.js, pinned from Mimo in shared.lock) builds
 * a fresh <img> for every page it draws. Until that scan arrives it leaves a
 * white rectangle, which on a printed page is the same colour as the paper, so
 * the spread read as broken rather than as loading. On his set a spread turn
 * fetched two scans over the network and sat white for a second or more.
 *
 * This file does not touch the shared one. It wraps QPrint.pageEl:
 *
 *   - every page it draws says "جارٍ فتح الصفحة <n>" with a moving line until
 *     the scan is on screen, so the wait is visible;
 *   - a decoded page is kept, element and all, and reused on the next render,
 *     so a page that has been seen draws in the frame of the turn with no wait
 *     at all;
 *   - the pages either side of the ones on screen are decoded ahead, so an
 *     ordinary turn lands on a page that is already drawn.
 *
 * A page that is already decoded is swapped in for the fresh element the shared
 * renderer made, which is why the fix costs one DOM replace and not a rewrite.
 */
(function(){
var BASE=(window.APP_CONFIG&&APP_CONFIG.quranBase)||"";
var leaveTimer=0;
var LOCAL="quran/";
/* 0.1.29: the pages are published at the size they are drawn, 760 px wide, and
 * every page request is rewritten to that file before it is made. The renderer
 * still asks for the 1280 px scan; a 1280 px page is 9.37 MB decoded for a page
 * shown about 700 px wide, and two of them at open is the largest allocation the
 * app makes. At 760 px a page decodes to 3.3 MB, arrives at about a third of the
 * bytes, and needs no canvas step at all, so the page paints as it arrives.
 *
 * The package carries the first four pages, so the first open draws with the
 * network off. A local name is asked for once: after the first local miss the
 * rest of the run goes straight to the published page instead of two 404s per
 * page before every fetch. */
var SMALL=(window.APP_CONFIG&&APP_CONFIG.quranSmall)||
  "https://mhassan9021.github.io/Siraj-Munir/data/pages-small/";
var LOCAL_PAGES=4;
var cache={},pre={},localOk=1;
function ar(n){var d="\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669";return String(n).replace(/[0-9]/g,function(c){return d[+c];});}
function sources(p){
  var out=[];
  if(localOk&&p>=1&&p<=LOCAL_PAGES)out.push(LOCAL+"pages/"+p+".jpg");
  out.push(smallUrl(p));
  return out;
}
function smallUrl(p){return SMALL+p+".jpg";}
/* the renderer makes an <img> with the 1280 px scan; the request is rewritten
   before it leaves, so the big file is never fetched and never decoded.
   It has to be done per element: js/siraj-lazy.js already gives every <img> its
   own src accessor (for the cover plate), and an own property shadows anything
   set on the prototype, so the hook composes over whatever the element has. */
(function(){
  try{
    var ce=document.createElement.bind(document);
    document.createElement=function(t,o){
      var el=ce(t,o);
      if(t!=="img")return el;
      try{
        var d=Object.getOwnPropertyDescriptor(el,"src")||
              Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,"src");
        if(!d||!d.set)return el;
        Object.defineProperty(el,"src",{configurable:true,
          get:function(){return d.get.call(el);},
          set:function(v){
            var s=String(v),m=/\/pages\/(\d+)\.(?:jpg|webp)$/.exec(s);
            if(m&&s.indexOf("pages-small")<0){
              var p=+m[1];
              s=(s.indexOf(LOCAL)===0)?
                ((localOk&&p>=1&&p<=LOCAL_PAGES)?(LOCAL+"pages/"+p+".jpg"):smallUrl(p)):
                smallUrl(p);
            }
            d.set.call(el,s);
          }});
      }catch(e){}
      return el;
    };
  }catch(e){}
})();
/* a local page that is not in the package is not tried again this run */
document.addEventListener("error",function(ev){
  try{
    var t=ev.target;
    if(!t||t.tagName!=="IMG")return;
    var src=t.getAttribute("src")||"";
    if(src.indexOf(LOCAL)===0&&src.indexOf("/pages/")>0)localOk=0;
  }catch(e){}
},true);

function style(){
  if(document.getElementById("siraj-pagefix-style"))return;
  var s=document.createElement("style");s.id="siraj-pagefix-style";
  s.textContent=
    ".mshpg .mshload{position:absolute;left:0;top:0;width:1280px;height:1830px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:40px;color:#8d8168;font-family:sans-serif;font-size:84px;z-index:3}"+
    ".mshpg .mshload i{display:block;width:420px;height:8px;border-radius:4px;background:rgba(141,129,104,.20);overflow:hidden;position:relative}"+
    ".mshpg .mshload i b{position:absolute;top:0;right:0;height:100%;width:40%;border-radius:4px;background:rgba(141,129,104,.85);animation:mshloadrun 1.15s ease-in-out infinite}"+
    "@keyframes mshloadrun{0%{right:-40%}100%{right:100%}}";
  document.head.appendChild(s);
}
/* decode a page before it is needed, and keep the element: an element that has
   finished decoding paints at once, a fresh one with the same URL does not */
/* 0.1.26: a scan is 1280x1830, which is 9.37 MB of bitmap for a page shown about
 * 700 px wide. Every page kept its full size in the cache, and four of them was
 * 37 MB on a set that restarts the app when it runs short. A page is drawn into a
 * canvas at the size it is actually shown and the full image is dropped, so a
 * kept page costs 2.9 MB instead of 9.4. */
var SCANW=760;
function shrink(im){
  try{
    var w=im.naturalWidth,h=im.naturalHeight;
    if(!w||!h)return null;
    var s=SCANW/w;
    if(s>=1)return null;
    var c=document.createElement("canvas");
    c.width=Math.max(1,Math.round(w*s));
    c.height=Math.max(1,Math.round(h*s));
    var g=c.getContext("2d");
    if(!g)return null;
    g.drawImage(im,0,0,c.width,c.height);
    return c;
  }catch(e){return null;}
}
/* a page that is on screen and waiting: put the drawn copy in as soon as it is
 * ready, so the page never has to wait for another render */
var slots={};
function place(p){
  var s=slots[p],c=cache[p];
  if(!s||!c)return;
  slots[p]=null;
  try{
    if(s.img&&s.img.parentNode){c.className="mshscan";s.img.parentNode.replaceChild(c,s.img);}
    else if(s.host&&s.host.appendChild){c.className="mshscan";s.host.appendChild(c);}
    if(s.load&&s.load.parentNode)s.load.parentNode.removeChild(s.load);
    /* 0.1.30: the page is drawn, so the renderer's own give-up line must go.
       Its timer belongs to the image we just replaced, so that image will never
       fire load and the line would print over a page that is already there -
       which is what he saw: the message first, the page a moment later, with
       the message left on top of it. */
    var host=s.host||(s.img&&s.img.parentNode);
    if(host){
      var msg=host.querySelector?host.querySelector(".mshmsg"):null;
      if(msg&&msg.parentNode)msg.parentNode.removeChild(msg);
      try{host.setAttribute("data-ready","1");}catch(e){}
    }
  }catch(e){}
}
function preload(p){
  p=+p;
  if(!(p>=1&&p<=604)||cache[p]||pre[p])return;
  pre[p]=1;
  var list=sources(p),k=0,im=new Image();
  im.alt="";im.draggable=false;
  function ok(sh){cache[p]=sh||im;pre[p]=0;place(p);}
  function fail(){
    /* a local name that failed once is not tried again for the rest of the run,
       but the page keeps walking its own list: the remote scan is still ahead */
    if(k<list.length){im.src=list[k++];return;}
    pre[p]=0;
  }
  im.onload=function(){
    /* a 760 px page is already the size it is drawn, so shrink() returns null
       and the image itself is kept: 3.3 MB, the same as the canvas cost, with
       no second decode and no draw step between the fetch and the screen */
    try{im.decode().then(function(){ok(shrink(im));},function(){ok(shrink(im));});}catch(e){ok(shrink(im));}
  };
  im.onerror=function(){
    if(list[k]&&list[k].indexOf(LOCAL)===0)localOk=0;
    fail();
  };
  im.src=list[k++];
}
/* quran.js loads the shared renderer with a script tag of its own, so QPrint
   does not exist yet when this file runs. Wait for it, then wrap it once. */
style();
function wrap(){
  if(!window.QPrint||!QPrint.pageEl||QPrint.pageEl.__siraj)return !!window.QPrint;
  var orig=QPrint.pageEl;
  var patched=function(p){
    var el=orig(p);
    var inner=el&&el.querySelector?el.querySelector(".mshpg"):null;
    var img=inner?inner.querySelector(".mshscan"):null;
    if(!inner||!img)return el;
    var hit=cache[p];
    if(hit&&(hit.tagName==="CANVAS"||hit.naturalWidth)){
      hit.className="mshscan";
      try{img.removeAttribute("src");}catch(e){}
      if(img.parentNode)img.parentNode.replaceChild(hit,img);
      inner.setAttribute("data-ready","1");
      try{window.dispatchEvent(new Event("resize"));}catch(e){}
      return el;
    }
    /* 0.1.29: the <img> keeps its source and paints as the page arrives. The
       source has already been rewritten to the 760 px file by the hook above,
       so what it decodes is 3.3 MB and not 9.37 MB. Nothing is removed here:
       removing it in 0.1.28 is what left the page an empty frame until the
       fetch, the decode and the canvas draw had all finished. */
    slots[p]={host:inner,img:img,load:null};
    var load=document.createElement("div");load.className="mshload";
    if(slots[p])slots[p].load=load;
    load.appendChild(document.createTextNode("\u062c\u0627\u0631\u064d \u0641\u062a\u062d \u0627\u0644\u0635\u0641\u062d\u0629 "+ar(p)));
    var bar=document.createElement("i");bar.appendChild(document.createElement("b"));load.appendChild(bar);
    inner.appendChild(load);
    /* the renderer tries several sources in turn, so a failed local name is
       not the page failing: the line stays until the page is ready or the
       renderer has said it could not draw it */
    function done(){
      if(!load.parentNode)return;
      if(inner.getAttribute("data-ready")==="1"||inner.getAttribute("data-error")==="1"){
        load.parentNode.removeChild(load);return;
      }
      setTimeout(done,150);
    }
      img.addEventListener("load",done);
      img.addEventListener("error",done);
      setTimeout(done,150);
      preload(p);
      return el;
    };
  patched.__siraj=1;
  QPrint.pageEl=patched;
  QPrint.preload=preload;
  return true;
}
if(!wrap()){
  var tries=0;
  var timer=setInterval(function(){
    tries++;
    if(wrap()||tries>250)clearInterval(timer);
  },80);
}
/* 0.1.24: the cache is bounded.
 *
 * A scan is 1280x1830, which is 9.37 MB once decoded, and the cache used to keep
 * every page read for the whole run: ten pages was 94 MB held on a set that
 * restarts the app when it runs short of memory. Now only the pages on screen
 * and the one either side are kept, the rest is released the moment it leaves,
 * and the whole cache is dropped when the printed view is not up -- nothing the
 * cover or the prayer screen can see should still be holding a page bitmap. */
/* 0.1.25: a page is only released when it is safe to release it.
 *
 * 0.1.24 evicted on a timer without asking whether the element was on screen,
 * which on a slow set threw away the spread a moment before it painted and left
 * two blank sheets with the alt text showing. Now:
 *   - an element still in the document is never touched, so nothing on screen
 *     can be emptied;
 *   - only a page that has finished decoding is ever released, so nothing still
 *     loading is thrown away;
 *   - the cache is trimmed only where a page is actually being drawn, never from
 *     a timer, and the whole cache is dropped only when the printed view has
 *     really gone and stayed gone.
 */
function inUse(im){
  try{if(im.isConnected)return true;}catch(e){}
  try{if(document.body&&document.body.contains(im))return true;}catch(e){}
  return false;
}
function release(k){
  var im=cache[k];
  if(!im)return;
  if(inUse(im))return;
  if(im.tagName==="CANVAS"){
    delete cache[k];
    try{im.width=0;im.height=0;}catch(e){}
    return;
  }
  if(!im.complete||!im.naturalWidth)return;
  delete cache[k];
  try{im.onload=null;im.onerror=null;im.removeAttribute("src");}catch(e){}
}
function prune(keep){
  for(var k in cache){if(cache.hasOwnProperty(k)&&!keep[k])release(k);}
}
/* the pages around the ones on screen, decoded as soon as a page is drawn */
/* the app puts the header back after the printed view has drawn, so it is pushed
   aside for as long as the view is up rather than once */
var topTimer=0;
function hideTop(){
  var put=function(){try{var t=document.querySelector("#top");if(t&&t.style.display!=="none")t.style.display="none";}catch(e){}};
  put();
  if(!topTimer)topTimer=setInterval(put,400);
}
function showTop(){
  if(topTimer){clearInterval(topTimer);topTimer=0;}
  try{var t=document.querySelector("#top");if(t)t.style.display="";}catch(e){}
}
function around(){
  var w=document.querySelector(".mshwrap");
  if(!w){prune({});return;}
  /* 0.1.27: the app's header is drawn over the top of the printed view, which
     left the reader's own row hidden behind it. This class moves it aside for as
     long as the printed view is up. */
  try{document.body.classList.add("siraj-msh");}catch(e){}
  hideTop();
  var list=[].slice.call(w.querySelectorAll(".mshimgwrap")).map(function(i){return +i.getAttribute("data-page")||0;});
  if(!list.length)return;
  var keep={};
  for(var i=0;i<list.length;i++){keep[list[i]]=1;keep[list[i]+1]=1;keep[list[i]-1]=1;}
  prune(keep);
  for(var j=0;j<list.length;j++){preload(list[j]);preload(list[j]+1);preload(list[j]-1);}
}
try{
  new MutationObserver(function(ms){
    for(var i=0;i<ms.length;i++){
      var n=ms[i].addedNodes;
      for(var j=0;j<n.length;j++){
        var e=n[j];
        if(e.nodeType===1&&(e.classList&&e.classList.contains("mshwrap")||e.querySelector&&e.querySelector(".mshwrap"))){around();fixPages();return;}
      }
    }
    /* the printed view left the screen: hold no page bitmap at all. Only when
       the view is really gone and has stayed gone - a slow set can take longer
       than a moment to put the next spread up, and 0.1.24 mistook that gap for
       leaving and emptied the pages it was about to draw. */
    if(leaveTimer)return;
    leaveTimer=setTimeout(function(){
      leaveTimer=0;
      if(document.querySelector(".mshwrap,.mshpg,.mshcol"))return;
      try{document.body.classList.remove("siraj-msh");}catch(e){}
      showTop();
      prune({});
    },1500);
  }).observe(document.body,{childList:true,subtree:true});
}catch(e){}
/* 0.1.29: the reciter's name, in the bottom bar beside the time.
 *
 * The name is on the third chip's title, set by the shared renderer, so it is
 * read from there rather than kept in a second place that could disagree. The
 * chips themselves are the way to change the reciter; this only says who is
 * chosen, because a chip that says القارئ tells him nothing about which one. */
function recName(){
  var b=document.querySelector(".mshcbot");
  if(!b)return;
  var chips=document.querySelectorAll(".mshchips .cb");
  var c=chips[2];
  var t=c&&(c.title||"");
  if(!t||/اختر/.test(t))t="لم يُختر قارئ";
  var el=b.querySelector(".siraj-rec");
  if(!el){
    el=document.createElement("div");
    el.className="siraj-rec";
    var tm=b.querySelector(".mshctime");
    if(tm&&tm.parentNode)tm.parentNode.insertBefore(el,tm.nextSibling);
    else b.insertBefore(el,b.firstChild?b.firstChild.nextSibling:null);
  }
  if(el.textContent!==t)el.textContent=t;
}
/* 0.1.29: the reader can already be open when this file arrives. The cover
 * loads the mushaf before the reader modules are asked for, and a
 * MutationObserver only sees nodes added after it is installed, so on a set
 * where the mushaf was up first nothing ever added the body class that moves
 * the app header aside, and the header sat over the reader's own bar: the bar
 * was drawn, the chips behind it were not visible, and there was nothing up
 * there to press. The state is taken once at load as well, and once more when
 * the set has settled. */
/* 0.1.29: a page drawn before this file arrived still carries the 1280 px name
 * it was born with, and the hook above cannot reach back to it. On a set that
 * restores the last page, that is the page he is looking at: it asks for a file
 * the package does not have, waits, and the renderer prints its own "لم تصل
 * الصورة بعد" over the sheet. Every such page is pointed at the small file here,
 * and the message the renderer put up is taken down when the page arrives. */
function fixPages(){
  try{
    var imgs=document.querySelectorAll(".mshpg img");
    for(var i=0;i<imgs.length;i++){
      var im=imgs[i],src=im.getAttribute("src")||"";
      var m=/\/pages\/(\d+)\.(?:jpg|webp)(?:\?.*)?$/.exec(src);
      if(!m||src.indexOf("pages-small")>=0)continue;
      var p=+m[1];
      im.src=(localOk&&p>=1&&p<=LOCAL_PAGES)?(LOCAL+"pages/"+p+".jpg"):smallUrl(p);
      preload(p);
    }
  }catch(e){}
}
function sync(){
  try{around();}catch(e){}
  try{fixPages();}catch(e){}
  try{recName();}catch(e){}
}
sync();
setTimeout(sync,250);
setTimeout(sync,900);
setTimeout(sync,2500);
try{window.addEventListener("load",sync);}catch(e){}

window.SirajPageFix={preload:preload,cached:function(){return Object.keys(cache).length;},
  /* what the kept pages actually cost, in bytes of bitmap */
  bytes:function(){var t=0;for(var k in cache){if(!cache.hasOwnProperty(k))continue;var e=cache[k];
    if(!e)continue;
    if(e.tagName==="CANVAS")t+=e.width*e.height*4;
    else if(e.naturalWidth)t+=e.naturalWidth*e.naturalHeight*4;}
    return t;}};
})();
