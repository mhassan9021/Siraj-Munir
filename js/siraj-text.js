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
  var prev=el("button","stbtn","السابقة"), next=el("button","stbtn","التالية"), day=el("button","stbtn","ليلي"), close=el("button","stbtn","رجوع");
  /* 0.1.31: a page, a surah or a juz from inside the reader */
  var jump=el("button","stbtn","انتقال");
  jump.onclick=function(){try{if(window.SirajJump)SirajJump.open();}catch(e){}};
  /* 0.1.21: the tafsir of the ayah on this page, in the panel of its own */
  var tafsir=el("button","stbtn","تفسير");
  tafsir.onclick=function(){try{if(window.SirajTafsir)SirajTafsir.openAt(st.page);}catch(e){}};
  /* the translation of the ayah on this page, under the ayah itself */
  var trans=el("button","stbtn","ترجمة");
  trans.onclick=function(){try{if(window.SirajTrans)SirajTrans.openAt(st.page);}catch(e){}};
  prev.onclick=function(){turn(-1)};next.onclick=function(){turn(1)};
  day.onclick=function(){st.day=st.day?0:1;applyDay();day.textContent=st.day?"ليلي":"نهاري"};
  close.onclick=function(){hide()};
  top.appendChild(title);top.appendChild(prev);top.appendChild(next);top.appendChild(jump);top.appendChild(tafsir);top.appendChild(trans);top.appendChild(day);top.appendChild(close);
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
  applyDay();
  /* 0.1.30: the page is not laid out until the mushaf face is ready. It used to
   * draw in the fallback and re-draw when Amiri Quran arrived, so every line
   * changed shape under him. The face is inside the package, so this is a file
   * read; the timer means a face that somehow cannot load still leaves a page. */
  var drew=0;
  function once(){if(drew)return;drew=1;try{place();render();}catch(e){}}
  try{
    if(document.fonts&&document.fonts.load){
      document.fonts.load('58px "Siraj Quran"').then(function(){if(st.open)once();},function(){once();});
      setTimeout(once,1200);
    }else once();
  }catch(e){once();}
}
function hide(){if(st.el)st.el.classList.remove("on");try{document.body.classList.remove("night-reader");}catch(e){}st.open=0;}
document.addEventListener("keydown",function(e){
  if(!st.open)return;
  var k=e.keyCode||0;
  if(k===27||k===461||k===8){e.preventDefault();e.stopPropagation();hide();return;}
  if(k===37||k===40||k===34){e.preventDefault();turn(1);return;}   /* left / down / page down */
  if(k===39||k===38||k===33){e.preventDefault();turn(-1);return;}  /* right / up / page up */
},true);
window.SirajText={show:show,hide:hide,turn:turn,go:turn,goPage:goPage,
  pageAyahs:function(){return pageVerses(st.page);},
  ayahCount:function(s){var m=META[s-1]||[];return m[0]||0;},
  state:function(){return {open:st.open,page:st.page,total:TOTAL,day:st.day,fs:st.fs,lines:st.lines};}};
})();
