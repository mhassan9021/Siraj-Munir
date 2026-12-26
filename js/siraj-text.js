/* سراج منير — the text mushaf, as 604 pages.
 *
 * The scanned page view is the app's original reader. This is the text one: the
 * Uthmani text of Tanzil, unmodified, credited in SOURCES.md and in About.
 *
 * 0.1.6: a mushaf of 604 pages, not a surah scroll. On the TV the scroll model
 * left al-Fatiha as three small lines on an empty sheet and ran al-Ma'idah off
 * the bottom edge mid-line. Now the page breaks come from the printed Madani
 * mushaf (a page index of the 604 pages), the text of one page is set to fill
 * the frame, and reading is page turns. That also makes "where I stopped" a
 * page number, 1 to 604.
 *
 * The ornament is ours: the surah band, the verse rosette, the page frame and
 * the rules are drawn here in CSS and SVG, not taken from anywhere.
 */
(function(){
var T=window.SIRAJ_TEXT||{};
var PG=window.SIRAJ_PAGES||[];
var NAMES=(window.SURAHS||[]).map(function(x){return x[1]});
var META=(window.SURAH_META||[]);
var BASMALA=(T["1"]||[])[0]||"بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";
var TOTAL=PG.length||604;

var st={open:0,page:1,day:1,el:null,fs:0,lines:0};
var BASE_FS=58, MAX_UP=1.55, MIN_FS=26;

function ar(n){var d="٠١٢٣٤٥٦٧٨٩";return String(n).replace(/[0-9]/g,function(c){return d[+c]});}
function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;}
function juzOf(surah,ayah){
  var J=[[1,1],[2,22],[2,42],[3,93],[4,24],[4,148],[5,82],[6,111],[7,88],[8,41],[9,93],[11,6],[12,53],[15,1],[17,1],[18,75],[21,1],[23,1],[25,21],[27,56],[29,46],[33,31],[36,28],[39,32],[41,47],[46,1],[51,31],[58,1],[67,1],[78,1]];
  var j=1;
  for(var i=0;i<J.length;i++){
    if(surah>J[i][0]||(surah===J[i][0]&&ayah>=J[i][1]))j=i+1;
  }
  return j;
}
/* the ayahs on one printed page: from this page's start to the next page's */
function pageVerses(p){
  var s0=PG[p-1], s1=PG[p]||[115,1];
  var out=[], s=s0[0], a=s0[1];
  while(s<s1[0]||(s===s1[0]&&a<s1[1])){
    var list=T[String(s)];
    if(!list||!list[a-1])break;
    out.push([s,a,list[a-1]]);
    a++;
    if(list&&a>list.length){s++;a=1;}
  }
  return out;
}
function band(surah,small){
  var b=el("div","stband"+(small?" small":""));
  var top=el("div","stband-in");
  top.appendChild(el("span","stband-orn left"));
  top.appendChild(el("span","stband-name",NAMES[surah-1]||("سورة "+surah)));
  top.appendChild(el("span","stband-orn right"));
  b.appendChild(top);
  var m=META[surah-1]||[];
  var cnt=(window.SirajAr&&SirajAr.ayahCount)?SirajAr.ayahCount(m[0]||0):(ar(m[0]||0)+" آية");
  b.appendChild(el("div","stband-meta",(m[1]==="M"?"مكية":"مدنية")+" · "+cnt));
  return b;
}
function ayahSpan(s,a,text){
  var sp=el("span","stayah");
  sp.setAttribute("data-ayah",s+":"+a);
  /* the marker belongs to the last word of its ayah: they are wrapped in one
   * unbreakable unit, so a full line moves the last word down with the marker
   * instead of leaving the rosette alone on the next line */
  var cut=text.lastIndexOf(" ");
  var head=cut>0?text.slice(0,cut+1):"";
  var tail=cut>0?text.slice(cut+1):text;
  var m=el("span","stmark");
  m.setAttribute("aria-label","آية "+a);
  m.setAttribute("data-digits",String(a).length);
  m.appendChild(el("i","stmark-n",ar(a)));
  var glue=el("span","stglue");
  glue.appendChild(document.createTextNode(tail));
  glue.appendChild(m);
  if(head)sp.appendChild(document.createTextNode(head));
  sp.appendChild(glue);
  return sp;
}
/* how far the text sticks out of the frame, in pixels, measured from the last
 * line itself: the verse rosette sits low, and the block's own height does not
 * count what a low inline box adds, so a whole line could be clipped */
function overflowPx(flow,inner){
  var fr=flow.getBoundingClientRect();
  var last=inner.lastElementChild;
  var br=last?last.getBoundingClientRect().bottom:inner.getBoundingClientRect().bottom;
  var over=br-(fr.bottom-18);
  var hOver=inner.getBoundingClientRect().height-(flow.clientHeight-18);
  return Math.max(over,hOver);
}
function render(){
  if(!st.el)return;
  var body=st.el.querySelector(".stbody");
  body.textContent="";
  var page=el("div","stpage cur");
  var flow=el("div","stflow");
  var inner=el("div","stinner");
  flow.appendChild(inner);
  var verses=pageVerses(st.page);
  var first=verses[0]||[1,1];
  var foot=el("div","stfoot");
  var head=null;
  /* the band belongs at the top of the page when a surah begins here */
  if(verses.length&&first[1]===1){
    head=band(first[0],false);
    page.appendChild(head);
    if(first[0]!==1&&first[0]!==9)inner.appendChild(el("div","stbasmala",BASMALA));
  }
  page.appendChild(flow);
  page.appendChild(foot);
  for(var i=0;i<verses.length;i++){
    var s=verses[i][0], a=verses[i][1];
    /* a surah that starts part-way down the page: a small band, then the basmala */
    if(a===1&&i>0){
      inner.appendChild(band(s,true));
      if(s!==1&&s!==9)inner.appendChild(el("div","stbasmala",BASMALA));
    }
    var vtext=verses[i][2];
    /* the basmala is carried at the head of ayah 1 in the text itself; the page
     * sets it on its own line above, so take it out of the ayah or it shows twice */
    if(a===1&&s!==1&&s!==9&&vtext.indexOf(BASMALA)===0)vtext=vtext.slice(BASMALA.length).replace(/^\s+/,"");
    inner.appendChild(ayahSpan(s,a,vtext));
  }
  body.appendChild(page);
  /* the page fills the frame: the largest type this page's text fits in.
   * Growing proportionally oscillates (one more word wraps to a new line, the
   * type shrinks, the line goes away, it grows again), so search for the size
   * instead of chasing it. */
  var lo=16, hi=BASE_FS*MAX_UP, best=16;
  flow.style.fontSize=hi+"px";
  if(inner.getBoundingClientRect().height<=flow.clientHeight){
    best=hi;
  }else{
    for(var g=0;g<8;g++){
      var mid=(lo+hi)/2;
      flow.style.fontSize=mid+"px";
      if(inner.getBoundingClientRect().height<=flow.clientHeight){best=mid;lo=mid;}
      else{hi=mid;}
    }
  }
  var fs=Math.floor(best*10)/10;
  flow.style.fontSize=fs+"px";
  /* the search stops at the last size that fits, but a rounded size can still
   * leave a line hanging over the edge: walk it down until nothing is clipped */
  var guard=0;
  while(guard++<12 && overflowPx(flow,inner)>0 && fs>16){
    var over=overflowPx(flow,inner), avail=Math.max(40,flow.clientHeight-6);
    var kk=(avail-over)/avail;
    var nf=Math.floor(fs*Math.min(0.985,Math.max(0.85,kk))*10)/10;
    if(nf>=fs-0.2)nf=Math.floor(fs*0.96*10)/10;
    fs=Math.max(16,nf);
    flow.style.fontSize=fs+"px";
  }
  st.fs=Math.round(fs*10)/10;
  var lh=parseFloat(getComputedStyle(flow).lineHeight)||0;
  st.lines=Math.round(flow.clientHeight/lh*10)/10;
  st.contentH=Math.round(inner.getBoundingClientRect().height);
  /* the foot of the page: surah, juz, page */
  var last=verses[verses.length-1]||first;
  var nm=NAMES[last[0]-1]||("سورة "+last[0]);
  foot.appendChild(el("span","stfoot-l","الجزء "+ar(juzOf(last[0],last[1]))));
  foot.appendChild(el("span","stfoot-c",nm));
  foot.appendChild(el("span","stfoot-r","صفحة "+ar(st.page)+" من "+ar(TOTAL)));
  /* header line and the khatma bar */
  var title=st.el.querySelector(".sttitle");
  var names={};
  verses.forEach(function(v){names[NAMES[v[0]-1]||v[0]]=1;});
  title.textContent=(head?NAMES[first[0]-1]:nm)+(verses.length?"  ·  "+ar(st.page)+" / "+ar(TOTAL):"");
  var bar=st.el.querySelector(".stbar i");
  if(bar)bar.style.width=(st.page/TOTAL*100).toFixed(2)+"%";
  try{localStorage.setItem("siraj_text_page",String(st.page));}catch(e){}
}
/* the switch button lives outside this overlay, so the palette is announced on
 * the body as well */
function applyDay(){
  if(!st.el)return;
  st.el.classList.toggle("night",!st.day);
  try{document.body.classList.toggle("night-reader",!st.day);}catch(e){}
}
function build(){
  if(st.el)return st.el;
  var w=el("div","stwrap");
  w.id="stwrap";
  var top=el("div","sttop");
  var title=el("div","sttitle","");
  var prev=el("button","stbtn","السابقة"), next=el("button","stbtn","التالية"), day=el("button","stbtn stbtn-day","ليلي"), close=el("button","stbtn","رجوع");
  /* 0.1.24: the reader's own look, in a sheet of its own */
  var lookBtn=el("button","stbtn stbtn-look","شكل");
  lookBtn.onclick=function(){openLook();};
  /* the same 604 pages, the other rendering: the printed page of this page */
  var page=el("button","stbtn","الصفحة");
  /* 0.1.21: the tafsir of the ayah on this page, in the panel of its own */
  var tafsir=el("button","stbtn","تفسير");
  tafsir.onclick=function(){try{if(window.SirajTafsir)SirajTafsir.openAt(st.page);}catch(e){}};
  page.onclick=function(){
    var p=st.page;hide();
    setTimeout(function(){try{if(window.Quran&&Quran.openMushaf)Quran.openMushaf(p);}catch(e){}},60);
  };
  prev.onclick=function(){turn(-1)};next.onclick=function(){turn(1)};
  day.onclick=function(){st.day=st.day?0:1;look.mode=st.day?"light":"night";lookSave();applyDay();day.textContent=st.day?"ليلي":"نهاري";if(lookOpen)syncLook();};
  close.onclick=function(){hide()};
  top.appendChild(title);top.appendChild(prev);top.appendChild(next);top.appendChild(page);top.appendChild(tafsir);top.appendChild(day);top.appendChild(lookBtn);top.appendChild(close);
  /* 0.1.22: the app's name is the middle of the bar, with the surah name and the
   * page counter at one end and the controls at the other */
  var brand=el("div","stbrand");
  brand.appendChild(el("div","stbrand-n","\u0633\u0631\u0627\u062c \u0645\u0646\u064a\u0631"));
  brand.appendChild(el("div","stbrand-w","\u0627\u0644\u0642\u0631\u0622\u0646 \u0627\u0644\u0643\u0631\u064a\u0645"));
  top.appendChild(brand);
  var bar=el("div","stbar");bar.appendChild(el("i"));
  var body=el("div","stbody");
  w.appendChild(top);w.appendChild(bar);w.appendChild(body);
  document.body.appendChild(w);
  st.el=w;
  return w;
}
function turn(d){
  if(!st.open)return;
  var p=Math.min(TOTAL,Math.max(1,st.page+d));
  if(p!==st.page){st.page=p;render();}
}
function goPage(p){
  p=Math.min(TOTAL,Math.max(1,p|0));
  st.page=p;render();
}
/* the overlay covers the canvas, not the app's inset box: the app insets its
 * stage by 56 px on one side, which is what pushed the page off centre and ran
 * the header's surah name off the right edge of the glass */
function place(){
  if(!st.el)return;
  var app=document.getElementById("app");
  if(!app)return;
  var r=app.getBoundingClientRect();
  var k=r.width/1920||1;
  var op=st.el.offsetParent;
  var pr=op?op.getBoundingClientRect():{left:0,top:0};
  st.el.style.left=Math.round((r.left-pr.left)/k)+"px";
  st.el.style.top=Math.round((r.top-pr.top)/k)+"px";
  st.el.style.width="1920px";
  st.el.style.height="1080px";
}
window.addEventListener("resize",function(){if(st.open)place();});
function show(p){
  build();
  st.open=1;
  if(p)st.page=Math.min(TOTAL,Math.max(1,p|0));
  else{try{var v=parseInt(localStorage.getItem("siraj_text_page")||"1",10);if(v>=1&&v<=TOTAL)st.page=v;}catch(e){}}
  st.el.classList.add("on");
  applyLook();
  daySync();
  place();
  render();
  /* the first layout can happen before Amiri Quran is ready, and then the real
   * font is wider than the fallback: measure again once it is loaded */
  try{if(document.fonts&&document.fonts.ready)document.fonts.ready.then(function(){if(st.open)render();});}catch(e){}
}
function hide(){if(lookOpen)closeLook();if(st.el)st.el.classList.remove("on");try{document.body.classList.remove("night-reader");}catch(e){}st.open=0;}
/* the bar is reachable with the remote: up from the page enters it, the arrows
 * walk its buttons, down returns to the page. Without this the reader's own
 * buttons, the settings included, could only be pressed with a mouse. */
function barButtons(){
  if(!st.el)return [];
  return Array.prototype.slice.call(st.el.querySelectorAll(".sttop .stbtn"));
}
function inBar(){
  var a=document.activeElement;
  return !!(a&&a.classList&&a.classList.contains("stbtn")&&a.closest&&a.closest(".sttop"));
}
function barEnter(fromEnd){
  var bs=barButtons();
  if(!bs.length)return;
  var b=fromEnd?bs[bs.length-1]:bs[0];
  try{b.focus({preventScroll:true});}catch(e){b.focus();}
}
function barLeave(){
  var b=st.el&&st.el.querySelector(".stbody");
  if(b){b.setAttribute("tabindex","-1");try{b.focus({preventScroll:true});}catch(e){b.focus();}}
  else if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();
}
document.addEventListener("keydown",function(e){
  if(!st.open)return;
  if(lookOpen&&lookKey(e))return;
  var k=e.keyCode||0;
  if(k===27||k===461||k===8){e.preventDefault();e.stopPropagation();hide();return;}
  if(k===38&&!inBar()){e.preventDefault();e.stopPropagation();barEnter(false);return;}
  if(k===40&&inBar()){e.preventDefault();e.stopPropagation();barLeave();return;}
  if(inBar()&&(k===37||k===39)){
    e.preventDefault();e.stopPropagation();
    var bs=barButtons(),i=bs.indexOf(document.activeElement),n=bs.length;
    var j=k===37?(i+1)%n:(i-1+n)%n;
    try{bs[j].focus({preventScroll:true});}catch(err){bs[j].focus();}
    return;
  }
  if(k===37||k===40||k===34){e.preventDefault();turn(1);return;}   /* left / down / page down */
  if(k===39||k===38||k===33){e.preventDefault();turn(-1);return;}  /* right / up / page up */
},true);
/* ---- شكل المصحف: the reader's own settings ----
 * Paper, the surah band, the page's size, the light and the page itself, in one
 * sheet over the reader, with a live sample of the page above them. Everything
 * is stored on the device; nothing here needs the network.
 */
var LOOKKEY="siraj_look_v1";
var look={paper:"cream",band:"gold",size:"m",mode:"light"};
try{
  var rawLook=localStorage.getItem(LOOKKEY);
  if(rawLook){
    var oL=JSON.parse(rawLook);
    ["paper","band","size","mode"].forEach(function(k){if(oL&&oL[k])look[k]=oL[k];});
  }
}catch(e){}
var PAPERS=[["cream","كريمي","#f6eeda"],["white","أبيض","#fffdf8"],["light","فاتح","#fdf8ec"],["sand","رملي","#eee0c2"]];
var BANDS=[["gold","بني","#a8813a"],["navy","كحلي","#2b3a67"],["char","فحمي","#3b3b3b"],["green","أخضر","#1d6b4a"]];
var SIZES=[["s","صغير"],["m","متوسط"],["l","كبير"]];
var MODES=[["light","فاتح"],["night","ليلي"],["auto","تلقائي"]];
var lookEl=null,lookOpen=0,lookCells=[],lookPage=null,lookPrev=null;

function lookSave(){try{localStorage.setItem(LOOKKEY,JSON.stringify(look));}catch(e){}}
/* the night is the night the sky already knows: after Maghrib and before Fajr */
function isNightNow(){
  try{
    var nx=window.SirajPrayer&&SirajPrayer.next(Date.now());
    if(nx&&nx.name)return nx.name.indexOf("الفجر")>=0||nx.name.indexOf("العشاء")>=0;
  }catch(e){}
  var h=new Date().getHours();return h>=18||h<6;
}
function applyLook(){
  if(!st.el)return;
  st.el.setAttribute("data-paper",look.paper);
  st.el.setAttribute("data-band",look.band);
  st.el.setAttribute("data-size",look.size);
  st.day=look.mode==="light"?1:(look.mode==="night"?0:(isNightNow()?0:1));
  applyDay();
}
function lookChip(label,dot,onPick){
  var b=el("button","stlook-c f","");
  if(dot){var d=el("span","stlook-dot","");d.style.background=dot;b.appendChild(d);}
  b.appendChild(el("span","stlook-cn",label));
  b.onclick=function(){onPick();lookSave();applyLook();afterLook();};
  return b;
}
function lookRow(label,chips){
  var r=el("div","stlook-row");
  r.appendChild(el("div","stlook-lab",label));
  var g=el("div","stlook-opts","");
  chips.forEach(function(c){g.appendChild(c);});
  r.appendChild(g);
  return r;
}
function pick(key,val){return function(){look[key]=val;};}
function syncLook(){
  if(!lookEl)return;
  lookCells.forEach(function(c){c.el.classList.toggle("on",look[c.key]===c.val);});
  if(lookPage)lookPage.textContent="صفحة "+ar(st.page)+" من "+ar(TOTAL);
}
/* the sample: the page as it stands, shrunk into the sheet's own frame */
function lookPreview(){
  if(!lookEl||!lookPrev)return;
  lookPrev.textContent="";
  var page=st.el.querySelector(".stbody .stpage.cur");
  if(!page)return;
  var z=el("div","stlook-zoom");
  var c=page.cloneNode(true);
  c.classList.remove("cur");
  z.appendChild(c);
  lookPrev.appendChild(z);
}
function afterLook(){
  /* the page's size is part of the box the text is fitted to */
  render();
  lookPreview();
  syncLook();
}
function buildLook(){
  if(lookEl)return lookEl;
  var w=el("div","stlook");
  w.id="stlook";
  var card=el("div","stlook-card");
  var top=el("div","stlook-top");
  top.appendChild(el("div","stlook-title","شكل المصحف"));
  var close=el("button","stbtn f stlook-close","رجوع");
  close.onclick=function(){closeLook();};
  top.appendChild(close);
  var body=el("div","stlook-body");
  var side=el("div","stlook-side");
  lookPrev=el("div","stlook-prev");
  side.appendChild(lookPrev);
  side.appendChild(el("div","stlook-cap","عينة من الصفحة: بعد الإغلاق يظهر المصحف كله بهذا الشكل"));
  var col=el("div","stlook-col");
  lookCells=[];
  function addRow(label,items,key,dot){
    var chips=items.map(function(it){
      var b=lookChip(it[1],dot?it[2]:null,pick(key,it[0]));
      lookCells.push({el:b,key:key,val:it[0]});
      return b;
    });
    col.appendChild(lookRow(label,chips));
  }
  addRow("وضع العرض",MODES,"mode",false);
  addRow("لون الورق",PAPERS,"paper",true);
  addRow("لون الإطار",BANDS,"band",true);
  addRow("حجم الصفحة",SIZES,"size",false);
  /* the page itself: ten back, one back, the page, one on, ten on */
  var prow=el("div","stlook-row");
  prow.appendChild(el("div","stlook-lab","رقم الصفحة"));
  var pg=el("div","stlook-opts stlook-pg","");
  function step(d){
    var b=el("button","stlook-c stlook-st f",(d>0?"+":"−")+ar(Math.abs(d)));
    b.onclick=function(){goPage(st.page+d);lookPreview();syncLook();};
    return b;
  }
  pg.appendChild(step(-10));
  pg.appendChild(step(-1));
  lookPage=el("div","stlook-page","");
  pg.appendChild(lookPage);
  pg.appendChild(step(1));
  pg.appendChild(step(10));
  prow.appendChild(pg);
  col.appendChild(prow);
  body.appendChild(side);
  body.appendChild(col);
  card.appendChild(top);
  card.appendChild(body);
  w.appendChild(card);
  st.el.appendChild(w);
  lookEl=w;
  return w;
}
function openLook(){
  if(!st.el)return;
  buildLook();
  lookOpen=1;
  lookEl.classList.add("on");
  syncLook();
  lookPreview();
  var first=lookEl.querySelector(".stlook-c");
  if(first){try{first.focus({preventScroll:true});}catch(e){first.focus();}}
}
function closeLook(){
  if(!lookEl)return;
  lookOpen=0;
  lookEl.classList.remove("on");
  var b=st.el.querySelector(".stbtn-look");
  if(b){try{b.focus({preventScroll:true});}catch(e){b.focus();}}
}
/* the sheet owns its keys before anything else sees them: the app's own back
 * key closes the whole reader, and a press that closes the settings should not
 * also close the mushaf behind them */
window.addEventListener("keydown",function(e){
  if(!st.open||!lookOpen)return;
  if(lookKey(e))e.stopImmediatePropagation();
},true);
/* the same geometric move the cover uses, over this sheet's own cells */
function lookMove(dir){
  if(!lookEl)return;
  var list=Array.prototype.slice.call(lookEl.querySelectorAll(".f")).filter(function(x){
    var r=x.getBoundingClientRect();return r.width>0&&r.height>0;
  });
  var cur=document.activeElement;
  if(!cur||list.indexOf(cur)<0){if(list[0])list[0].focus({preventScroll:true});return;}
  var a=cur.getBoundingClientRect(),ax=a.left+a.width/2,ay=a.top+a.height/2,best=null,bs=1e9;
  list.forEach(function(x){
    if(x===cur)return;
    var b=x.getBoundingClientRect(),bx=b.left+b.width/2,by=b.top+b.height/2,dx=bx-ax,dy=by-ay,prim,sec;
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
    if(sc<bs){bs=sc;best=x;}
  });
  if(best){try{best.focus({preventScroll:true});}catch(e){best.focus();}}
}
function lookKey(e){
  var k=e.keyCode||0;
  if(k===27||k===461||k===8){e.preventDefault();e.stopPropagation();closeLook();return true;}
  if(k===13||k===23||k===66){
    var a=document.activeElement;
    if(a&&a.classList&&a.classList.contains("f")){e.preventDefault();e.stopPropagation();a.click();}
    return true;
  }
  if(k>=37&&k<=40){
    e.preventDefault();e.stopPropagation();
    lookMove(k===37?"left":k===39?"right":k===38?"up":"down");
    return true;
  }
  return false;
}
function daySync(){var b=st.el&&st.el.querySelector(".stbtn-day");if(b)b.textContent=st.day?"ليلي":"نهاري";}
window.SirajText={show:show,hide:hide,turn:turn,go:turn,goPage:goPage,
  pageAyahs:function(){return pageVerses(st.page);},
  ayahCount:function(s){var m=META[s-1]||[];return m[0]||0;},
  state:function(){return {open:st.open,page:st.page,total:TOTAL,day:st.day,fs:st.fs,lines:st.lines,look:look,lookOpen:lookOpen};}};
})();
