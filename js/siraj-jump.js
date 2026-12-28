/* سراج منير — الانتقال داخل القارئ.
 *
 * 0.1.30 took the printed page away, and with it the only way to move from the
 * reader to somewhere else: a page number, a surah or a juz had to be reached
 * from the cover. This is the door back, inside the reader.
 *
 * Three tabs: a page number, the 114 surahs, the 30 juz. Everything lands in the
 * text reader at a page, because that is the only reading view now. The page of
 * a surah or a juz comes from the same 604-page index the reader draws from, so
 * the two can never disagree about where a surah starts.
 *
 * A remote has no keyboard, so the page tab is a number with four buttons around
 * it (-١٠, -١, +١, +١٠) and the lists are grids moved with the arrows.
 */
(function(){
var TOTAL=604;
function ar(n){var d="٠١٢٣٤٥٦٧٨٩";return String(n).replace(/[0-9]/g,function(c){return d[+c]});}
function e(tag,cls,txt){var x=document.createElement(tag);if(cls)x.className=cls;if(txt!=null)x.textContent=txt;return x;}
function names(){return window.SURAH_NAMES||((window.SURAHS||[]).map(function(x){return x[1]}));}
function pages(){return window.SIRAJ_PAGES||[];}
/* the page a (surah, ayah) starts on: the last page whose first ayah is at or
   before it, which is how the reader splits the mushaf too */
function pageOf(s,a){
  var PG=pages(),lo=1,hi=PG.length,best=1;
  for(var i=0;i<PG.length;i++){
    var p=PG[i];
    if(p[0]<s||(p[0]===s&&p[1]<=a))best=i+1;
    else break;
  }
  return best;
}
function pageOfSurah(n){return pageOf(n,1);}
var JUZ=[[1,1],[2,22],[2,42],[3,93],[4,24],[4,148],[5,82],[6,111],[7,88],[8,41],
  [9,93],[11,6],[12,53],[15,1],[17,1],[18,75],[21,1],[23,1],[25,21],[27,56],
  [29,46],[33,31],[36,28],[39,32],[41,47],[46,1],[51,31],[58,1],[67,1],[78,1]];
var st={tab:"page",page:1,sel:0,el:null,cols:6};
function target(){
  if(st.tab==="surah")return pageOfSurah(st.sel+1);
  if(st.tab==="juz"){var j=JUZ[st.sel]||[1,1];return pageOf(j[0],j[1]);}
  return st.page;
}
function build(){
  if(st.el)return st.el;
  var root=e("div","tfwrap jwrap");
  root.id="jwrap";
  var top=e("div","tftop");
  var title=e("div","tftitle","الانتقال");
  var close=e("button","stbtn","رجوع");
  close.onclick=function(){hide()};
  top.appendChild(title);top.appendChild(close);
  var tabs=e("div","tfeds jtabs");
  [["page","صفحة"],["surah","سورة"],["juz","جزء"]].forEach(function(x,i){
    var b=e("button","tfed jtab",x[1]);
    b.onclick=function(){st.tab=x[0];st.sel=0;render();focusTab();};
    tabs.appendChild(b);
  });
  var body=e("div","tfbody jbody");
  var pane=e("div","jpane");
  body.appendChild(pane);
  var foot=e("div","tffoot","");
  root.appendChild(top);root.appendChild(tabs);root.appendChild(body);root.appendChild(foot);
  document.body.appendChild(root);
  st.el=root;
  return root;
}
function focusTab(){
  if(!st.el)return;
  var bs=st.el.querySelectorAll(".jtab");
  for(var i=0;i<bs.length;i++)bs[i].classList.toggle("on",bs[i].textContent===({page:"صفحة",surah:"سورة",juz:"جزء"})[st.tab]);
}
function place(){
  if(!st.el)return;
  var app=document.getElementById("app");
  if(!app)return;
  var r=app.getBoundingClientRect(),k=r.width/1920||1,op=st.el.offsetParent;
  var pr=op?op.getBoundingClientRect():{left:0,top:0};
  st.el.style.left=Math.round((r.left-pr.left)/k)+"px";
  st.el.style.top=Math.round((r.top-pr.top)/k)+"px";
  st.el.style.width="1920px";st.el.style.height="1080px";
}
function render(){
  if(!st.el)return;
  var pane=st.el.querySelector(".jpane"),foot=st.el.querySelector(".tffoot");
  while(pane.firstChild)pane.removeChild(pane.firstChild);
  focusTab();
  if(st.tab==="page"){
    var box=e("div","jnum");
    var minus10=e("button","jbtn","−١٠"),minus1=e("button","jbtn","−١");
    var val=e("div","jval",ar(st.page));
    var plus1=e("button","jbtn","+١"),plus10=e("button","jbtn","+١٠");
    var ok=e("button","jbtn jok","انتقل");
    function set(v){st.page=Math.max(1,Math.min(TOTAL,v));val.textContent=ar(st.page);foot.textContent="صفحة "+ar(st.page)+" من ٦٠٤";}
    minus10.onclick=function(){set(st.page-10)};
    minus1.onclick=function(){set(st.page-1)};
    plus1.onclick=function(){set(st.page+1)};
    plus10.onclick=function(){set(st.page+10)};
    ok.onclick=function(){go()};
    box.appendChild(minus10);box.appendChild(minus1);box.appendChild(val);box.appendChild(plus1);box.appendChild(plus10);box.appendChild(ok);
    pane.appendChild(box);
    foot.textContent="صفحة "+ar(st.page)+" من ٦٠٤";
  }else if(st.tab==="surah"){
    var g=e("div","jgrid jsurah");
    var nm=names();
    for(var i=0;i<114;i++){
      (function(i){
        var b=e("button","jcell"+(i===st.sel?" on":""),"");
        b.appendChild(e("b","",(nm[i]||("سورة "+(i+1)))));
        b.appendChild(e("i","","صفحة "+ar(pageOfSurah(i+1))));
        b.onclick=function(){st.sel=i;go();};
        g.appendChild(b);
      })(i);
    }
    pane.appendChild(g);
    foot.textContent="السورة "+(nm[st.sel]||"")+" تبدأ في صفحة "+ar(pageOfSurah(st.sel+1));
  }else{
    var g2=e("div","jgrid jjuz");
    for(var j=0;j<30;j++){
      (function(j){
        var b=e("button","jcell"+(j===st.sel?" on":""),"");
        b.appendChild(e("b","","الجزء "+ar(j+1)));
        b.appendChild(e("i","","صفحة "+ar(pageOf(JUZ[j][0],JUZ[j][1]))));
        b.onclick=function(){st.sel=j;go();};
        g2.appendChild(b);
      })(j);
    }
    pane.appendChild(g2);
    foot.textContent="الجزء "+ar(st.sel+1)+" يبدأ في صفحة "+ar(pageOf(JUZ[st.sel][0],JUZ[st.sel][1]));
  }
}
function go(){
  var p=target();
  hide();
  try{if(window.SirajText&&SirajText.show)SirajText.show(p);}catch(e){}
}
function open(){
  build();
  try{st.page=(window.SirajText&&SirajText.state().page)||1;}catch(e){}
  st.el.classList.add("on");
  document.body.classList.add("j-on");
  place();
  render();
}
function hide(){
  if(!st.el)return;
  st.el.classList.remove("on");
  document.body.classList.remove("j-on");
}
function move(d){
  if(st.tab==="page"){st.page=Math.max(1,Math.min(TOTAL,st.page+d*10));render();return;}
  var max=(st.tab==="surah")?114:30;
  st.sel=Math.max(0,Math.min(max-1,st.sel+d));render();
  var on=st.el.querySelector(".jcell.on");
  if(on&&on.scrollIntoView)try{on.scrollIntoView({block:"nearest"});}catch(e){}
}
document.addEventListener("keydown",function(ev){
  if(!st.el||!st.el.classList.contains("on"))return;
  var k=ev.keyCode||0;
  if(k===27||k===461||k===8){ev.preventDefault();ev.stopPropagation();hide();return;}
  if(k===13){ev.preventDefault();ev.stopPropagation();go();return;}
  if(k===38){ev.preventDefault();move(-1);return;}
  if(k===40){ev.preventDefault();move(1);return;}
  if(k===37){ev.preventDefault();move(-1);return;}
  if(k===39){ev.preventDefault();move(1);return;}
},true);
window.addEventListener("resize",function(){if(st.el&&st.el.classList.contains("on"))place();});
window.SirajJump={open:open,close:hide,state:function(){return {open:!!(st.el&&st.el.classList.contains("on")),tab:st.tab,page:target()};}};
})();
