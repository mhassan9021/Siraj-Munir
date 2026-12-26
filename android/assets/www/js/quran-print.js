/* 0.9.184: the page is the print's own scan, fetched when the page opens.
   The pages are JPEG, the format every webOS WebView decodes; 0.9.183 asked for
   WebP and pages 1 and 2 had no WebP file in the data tag, so the two pages
   everyone opens first came up white.
   Nothing is drawn with a font: no page font is loaded, no letter is placed and
   no text layer exists. The only thing over the image is our own layer of plain
   rectangles, which is what the ayah band and the highlight are.
   The rectangles come from quran/data/boxes/<page>.json, measured once from the
   scan itself: [x0,x1,y,h,"surah:ayah"] for every word on the page.
   0.9.184 also makes a page that does not arrive say so on screen, with the URL
   and the HTTP status, instead of leaving a white rectangle. */
(function(){
var W=1280,H=1830;
/* 0.9.196: the app's own copy of a page comes first and the data tag is only
   the fallback, so a build that carries the scans opens them with the network
   off. The scans inside a package are WebP while the tag serves JPEG, so the
   local step tries both names before it goes out to the network. */
var D=(window.APP_CONFIG&&APP_CONFIG.quranBase)||"";
var LOCAL="quran/";
function pageSources(p){
  var out=[LOCAL+"pages/"+p+".webp",LOCAL+"pages/"+p+".jpg"];
  if(D)out.push(D+"pages/"+p+".jpg");
  return out;
}
function boxSources(p){
  var out=[LOCAL+"data/boxes/"+p+".json"];
  if(D)out.push(D+"data/boxes/"+p+".json");
  return out;
}
/* tries each source in turn and only gives up when the last one fails */
function fetchFirst(list){
  var i=0;
  function next(){
    if(i>=list.length)return Promise.reject(new Error("no source left"));
    var u=list[i++];
    return fetch(u).then(function(r){
      if(!r.ok)throw new Error("HTTP "+r.status+" "+u);
      return r;
    }).catch(function(e){
      if(i<list.length)return next();
      throw e;
    });
  }
  return next();
}
var boxes={},wait={},styleOn=0;
function style(){
  if(styleOn)return;styleOn=1;
  var s=document.createElement("style");s.id="qpstyle";
  s.textContent=
   ".mshpg{position:relative;background:#fff;transform-origin:0 0;overflow:hidden}"+
   ".mshpg img.mshscan{position:absolute;left:0;top:0;width:1280px;height:1830px;display:block}"+
   ".mshpg .mshhl{position:absolute;left:0;top:0;width:1280px;height:1830px;pointer-events:none}"+
   ".mshpg .mshhl i{position:absolute;background:rgba(214,168,60,.30);border-radius:6px}"+
   ".mshpg .mshmsg{position:absolute;left:0;top:0;width:1280px;height:1830px;box-sizing:border-box;padding:180px 90px;background:#fff;color:#111;font-family:sans-serif;font-size:34px;line-height:1.55;direction:rtl;text-align:center;white-space:pre-wrap;word-break:break-all;z-index:4}";
  document.head.appendChild(s);
}
function loadBoxes(p,cb){
  if(boxes[p])return cb(boxes[p]);
  if(wait[p]){wait[p].push(cb);return;}
  wait[p]=[cb];
  fetchFirst(boxSources(p)).then(function(r){return r.json();})
   .then(function(j){boxes[p]=j||[];var q=wait[p];wait[p]=null;for(var i=0;i<q.length;i++)q[i](boxes[p]);})
   .catch(function(){boxes[p]=[];var q=wait[p];wait[p]=null;for(var i=0;i<q.length;i++)q[i]([]);});
}
function pageEl(p){
  style();
  var out=document.createElement("div");
  out.className="mshim";out.setAttribute("data-w",W);out.setAttribute("data-h",H);
  out.style.position="relative";out.style.overflow="hidden";
  var inner=document.createElement("div");
  inner.className="mshpg";inner.setAttribute("data-page",p);
  inner.style.width=W+"px";inner.style.height=H+"px";
  var sources=pageSources(p),si=0,url=sources[0];
  var im=document.createElement("img");
  im.className="mshscan";im.alt="";im.draggable=false;
  /* the message layer: text only, drawn with the device's own default font, so
     a page that does not arrive is a diagnosis and not a white rectangle */
  var msg=document.createElement("div");msg.className="mshmsg";msg.style.display="none";
  var done=0,timer=0,tries=0;
  function say(t){if(done)return;msg.textContent=t;msg.style.display="block";}
  function clear(){done=1;if(timer){clearTimeout(timer);timer=0;}msg.style.display="none";}
  im.onload=function(){clear();inner.setAttribute("data-ready","1");try{window.dispatchEvent(new Event("resize"));}catch(e){}};
  im.onerror=function(){
    /* 0.9.196: a page missing from the package is not an error yet, the next
       source is tried; the screen only speaks when every source has failed. */
    if(si<sources.length){url=sources[si++];im.src=url;return;}
    inner.setAttribute("data-error","1");
    if(tries<1){tries=1;setTimeout(function(){if(!done)im.src=url+"?r="+tries;},1200);return;}
    inner.setAttribute("data-ready","1");
    say("\u0635\u0641\u062d\u0629 "+p+": \u0627\u0644\u0635\u0648\u0631\u0629 \u0644\u0645 \u062a\u064f\u062d\u0645\u0651\u0644\n"+url+"\n\u062c\u0627\u0631\u064d \u0627\u0644\u062a\u062d\u0642\u0642 \u0645\u0646 \u0627\u0644\u062d\u0627\u0644\u0629\u2026");
    fetch(url).then(function(r){
      if(r.ok){
        /* the bytes arrived and the element still could not draw them: that is
           a decode failure on this engine, not a missing file */
        say("\u0635\u0641\u062d\u0629 "+p+": \u0648\u0635\u0644\u062a \u0627\u0644\u0635\u0648\u0631\u0629 \u0644\u0643\u0646 \u0627\u0644\u0645\u062a\u0635\u0641\u062d \u0644\u0645 \u064a\u0633\u062a\u0637\u0639 \u0641\u0643\u0651\u0647\u0627 (HTTP 200)\n"+url+"\n(naturalWidth "+im.naturalWidth+")");
      }else{
        say("\u0635\u0641\u062d\u0629 "+p+": \u0627\u0644\u0635\u0648\u0631\u0629 \u0644\u0645 \u062a\u064f\u062d\u0645\u0651\u0644 (HTTP "+r.status+")\n"+url);
      }
    }).catch(function(e){
      say("\u0635\u0641\u062d\u0629 "+p+": \u062a\u0639\u0630\u0651\u0631 \u062a\u062d\u0645\u064a\u0644 \u0627\u0644\u0635\u0648\u0631\u0629\n"+url+"\n"+((e&&e.message)||"network error"));
    });
  };
  url=sources[si++];im.src=url;
  timer=setTimeout(function(){
    /* the watchdog only speaks if the page has not already said why it is blank */
    if(done||msg.style.display==="block")return;
    say("\u0635\u0641\u062d\u0629 "+p+": \u0644\u0645 \u062a\u0635\u0644 \u0627\u0644\u0635\u0648\u0631\u0629 \u0628\u0639\u062f (7 \u062b)\n"+url);
  },7000);
  inner.appendChild(im);
  inner.appendChild(msg);
  var hl=document.createElement("div");hl.className="mshhl";inner.appendChild(hl);
  out.appendChild(inner);
  loadBoxes(p,function(){});
  if(window.ResizeObserver){
    var ro=new ResizeObserver(function(){
      var w=out.clientWidth;if(!(w>0))return;
      var k=w/W;
      inner.style.transform="scale("+k+")";
      /* a transform does not grow the box around it, so the wrapper takes the
         scaled height; the pan limits are read from that box */
      out.style.height=Math.round(H*k)+"px";
    });
    ro.observe(out);
  }
  return out;
}
/* the band and the highlight: rectangles only, one per row the ayah covers */
function mark(host,v){
  var el=host&&host.querySelector?host.querySelector(".mshpg"):null;
  if(!el)return 0;
  var layer=el.querySelector(".mshhl");
  if(!layer)return 0;
  while(layer.firstChild)layer.removeChild(layer.firstChild);
  if(!v)return 0;
  var p=+el.getAttribute("data-page"),list=boxes[p]||[],rows={},order=[],i,b,k,r;
  for(i=0;i<list.length;i++){
    b=list[i];
    if(!b||b[4]!==v)continue;
    k=b[2]+":"+b[3];
    if(!rows[k]){rows[k]=[b[0],b[1],b[2],b[3]];order.push(k);}
    else{if(b[0]<rows[k][0])rows[k][0]=b[0];if(b[1]>rows[k][1])rows[k][1]=b[1];}
  }
  for(i=0;i<order.length;i++){
    r=rows[order[i]];
    var d=document.createElement("i");
    /* 0.9.191: a thin box still has to read as a band, so the inset shrinks with
       the box and the height never drops below a legible sliver */
    var ins=Math.min(6,Math.round(r[3]*0.15)),hh=Math.max(12,r[3]-2*ins);
    d.style.left=r[0]+"px";d.style.top=(r[2]+ins)+"px";
    d.style.width=(r[1]-r[0])+"px";d.style.height=hh+"px";
    layer.appendChild(d);
  }
  return order.length;
}
/* kept for callers that ask the page to load its data first */
function load(p,cb){loadBoxes(p,function(){cb(1);});}
window.QPrint={pageEl:pageEl,mark:mark,load:load};
})();
