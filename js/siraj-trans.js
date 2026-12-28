/* سراج منير — الترجمة تحت الآية.
 *
 * Six translations ship inside the package, all from QuranEnc: Rowwad and
 * Noor in English, Rachid Maach and Noor in French, Isa Garcia and Noor in
 * Spanish. scripts/build-translations.py cuts each edition into one shard per
 * surah, translations/<key>/<surah>.js, one entry per ayah.
 *
 * The sheet opens on the ayah he is reading, the ayah set in the mushaf's own
 * text and the translation under it, and steps ayah by ayah. The chips pick the
 * edition; the choice is kept for next time. QuranEnc's terms require the
 * version number when republishing, so the footer prints it.
 */
(function(){
var EDITIONS=[
  {id:"english_rwwad",lang:"English",short:"Rowwad"},
  {id:"english_saheeh",lang:"English",short:"Noor"},
  {id:"french_rashid",lang:"Français",short:"Rachid Maach"},
  {id:"french_montada",lang:"Français",short:"Noor"},
  {id:"spanish_garcia",lang:"Español",short:"Isa García"},
  {id:"spanish_montada_eu",lang:"Español",short:"Noor"}
];
var META={
  "english_rwwad":{name:"Rowwad Translation Center",ver:"1.0.22",lic:"QuranEnc terms"},
  "english_saheeh":{name:"Noor International Center",ver:"1.1.2",lic:"QuranEnc terms"},
  "french_rashid":{name:"Rachid Maach",ver:"1.0.6",lic:"QuranEnc terms"},
  "french_montada":{name:"Noor International Center",ver:"1.0.0",lic:"QuranEnc terms"},
  "spanish_garcia":{name:"Isa Garcia",ver:"1.0.3",lic:"QuranEnc terms"},
  "spanish_montada_eu":{name:"Noor International Center",ver:"1.0.1",lic:"QuranEnc terms"}
};
var DIR={english_rwwad:"ltr",english_saheeh:"ltr",french_rashid:"ltr",
  french_montada:"ltr",spanish_garcia:"ltr",spanish_montada_eu:"ltr"};
var PREF="siraj.tr.edition";
var loaded={},loading={},ed=0,cur=null,el=null;
function ar(n){var d="٠١٢٣٤٥٦٧٨٩";return String(n).replace(/[0-9]/g,function(c){return d[+c]});}
function e(tag,cls,txt){var x=document.createElement(tag);if(cls)x.className=cls;if(txt!=null)x.textContent=txt;return x;}
function names(){return window.SURAH_NAMES||((window.SURAHS||[]).map(function(x){return x[1]}));}
function surahName(s){var n=names();return n[s-1]||("سورة "+s);}
function pref(v){
  try{
    if(v===undefined)return localStorage.getItem(PREF);
    localStorage.setItem(PREF,v);
  }catch(e){}
}
function startEdition(){
  var id=pref();
  for(var i=0;i<EDITIONS.length;i++)if(EDITIONS[i].id===id)return i;
  return 0;
}
/* the shard for a surah, loaded once and kept: a script tag from the package */
function shard(x,surah,cb){
  var k=x.id+"/"+surah;
  if(loaded[k])return cb(loaded[k]);
  if(loading[k]){loading[k].push(cb);return;}
  loading[k]=[cb];
  function done(d){loaded[k]=d;var q=loading[k];loading[k]=null;for(var i=0;i<q.length;i++)q[i](d);}
  var sc=document.createElement("script");
  sc.src="translations/"+x.id+"/"+surah+".js";
  sc.onload=function(){
    done((window.SIRAJ_TR&&window.SIRAJ_TR[x.id]&&window.SIRAJ_TR[x.id][surah])||null);
  };
  sc.onerror=function(){done(null);};
  document.head.appendChild(sc);
}
function ayahEntry(d,ayah){
  if(!d||!d.e||!d.e.length)return null;
  var lo=0,hi=d.e.length-1;
  while(lo<=hi){
    var m=(lo+hi)>>1;
    if(ayah<d.e[m][0])hi=m-1;
    else if(ayah>d.e[m][0])lo=m+1;
    else return d.e[m];
  }
  return null;
}
function arabic(s,a){
  try{var t=window.SIRAJ_TEXT&&SIRAJ_TEXT[s];if(t&&t[a-1])return t[a-1];}catch(e){}
  return "";
}
function build(){
  if(el)return el;
  var root=e("div","tfwrap trwrap");
  root.id="trwrap";
  var top=e("div","tftop");
  var title=e("div","tftitle","");
  var prev=e("button","stbtn","السابقة"),next=e("button","stbtn","التالية"),close=e("button","stbtn","رجوع");
  prev.onclick=function(){step(-1)};
  next.onclick=function(){step(1)};
  close.onclick=function(){hide()};
  top.appendChild(title);top.appendChild(prev);top.appendChild(next);top.appendChild(close);
  /* six editions do not fit in the top bar, so they get their own row, each
     chip carrying its language first so the row reads as three pairs */
  var eds=e("div","tfeds treds");
  EDITIONS.forEach(function(x,i){
    var b=e("button","tfed tre",x.lang+" · "+x.short);
    b.onclick=function(){ed=i;pref(x.id);render();focusEd();};
    eds.appendChild(b);
  });
  var body=e("div","tfbody trbody");
  var txt=e("div","tftxt trtxt");
  var artxt=e("div","trar","");
  var trtxt=e("div","trtx","");
  var fn=e("div","trfn","");
  txt.appendChild(artxt);txt.appendChild(trtxt);txt.appendChild(fn);
  body.appendChild(txt);
  var moreEl=e("div","tfmore","\u0627\u0644\u0645\u0632\u064a\u062f \u25BC");
  body.appendChild(moreEl);
  var foot=e("div","tffoot","");
  root.appendChild(top);root.appendChild(eds);root.appendChild(body);root.appendChild(foot);
  document.body.appendChild(root);
  el=root;
  return root;
}
function focusEd(){
  if(!el)return;
  var bs=el.querySelectorAll(".tre");
  for(var i=0;i<bs.length;i++)bs[i].classList.toggle("on",i===ed);
}
function place(){
  if(!el)return;
  var app=document.getElementById("app");
  if(!app)return;
  var r=app.getBoundingClientRect(),k=r.width/1920||1,op=el.offsetParent;
  var pr=op?op.getBoundingClientRect():{left:0,top:0};
  el.style.left=Math.round((r.left-pr.left)/k)+"px";
  el.style.top=Math.round((r.top-pr.top)/k)+"px";
  el.style.width="1920px";el.style.height="1080px";
}
function render(){
  if(!el||!cur)return;
  var s=cur[0],a=cur[1],x=EDITIONS[ed],m=META[x.id];
  el.querySelector(".tftitle").textContent="الترجمة · "+surahName(s)+" · الآية "+ar(a);
  focusEd();
  var artxt=el.querySelector(".trar"),trtxt=el.querySelector(".trtx"),
      fn=el.querySelector(".trfn"),foot=el.querySelector(".tffoot");
  artxt.textContent=arabic(s,a);
  artxt.dir="rtl";
  trtxt.setAttribute("dir",DIR[x.id]||"ltr");
  trtxt.textContent="…";
  trtxt.classList.remove("empty");
  fn.textContent="";
  foot.textContent=x.lang+" · "+m.name+" "+m.ver+" · "+m.lic;
  shard(x,s,function(d){
    if(!el||!cur||cur[0]!==s||cur[1]!==a||EDITIONS[ed].id!==x.id)return;
    var it=ayahEntry(d,a);
    if(!it){
      trtxt.textContent="لا توجد ترجمة لهذه الآية";
      trtxt.classList.add("empty");
      return;
    }
    trtxt.classList.remove("empty");
    trtxt.textContent=it[1];
    fn.textContent=it[2]||"";
    var t=el.querySelector(".trtxt");
    if(t)t.scrollTop=0;
    setTimeout(more,0);
    foot.textContent="الآية "+ar(a)+" · "+x.lang+" · "+m.name+" "+m.ver+" · "+m.lic;
  });
}
function step(d){
  if(!cur)return;
  var a=cur[1]+d;
  if(a<1)return;
  var max=(window.SURAH_AYAHS&&SURAH_AYAHS[cur[0]-1])||0;
  if(max&&a>max)return;
  cur=[cur[0],a];
  render();
}
function open(surah,ayah){
  build();
  ed=startEdition();
  cur=[surah,ayah||1];
  el.classList.add("on");
  document.body.classList.add("tr-on");
  place();
  render();
}
function hide(){
  if(!el)return;
  el.classList.remove("on");
  document.body.classList.remove("tr-on");
}
function scrollBy(d){
  if(!el)return;
  var t=el.querySelector(".trtxt");
  if(!t)return;
  t.scrollTop=Math.max(0,t.scrollTop+d);
  more();
}
function more(){
  if(!el)return;
  var t=el.querySelector(".trtxt"),h=el.querySelector(".tfmore");
  if(!t||!h)return;
  var left=t.scrollHeight-t.clientHeight-t.scrollTop;
  h.classList.toggle("on",left>8);
}
document.addEventListener("keydown",function(ev){
  if(!el||!el.classList.contains("on"))return;
  var k=ev.keyCode||0;
  if(k===27||k===461||k===8){ev.preventDefault();ev.stopPropagation();hide();return;}
  if(k===38){ev.preventDefault();scrollBy(-140);return;}
  if(k===40){ev.preventDefault();scrollBy(140);return;}
  if(k===39||k===33){ev.preventDefault();step(1);return;}
  if(k===37||k===34){ev.preventDefault();step(-1);return;}
},true);
window.addEventListener("resize",function(){if(el&&el.classList.contains("on"))place();});
window.SirajTrans={
  open:open,close:hide,
  editions:function(){return EDITIONS.map(function(x){return x.id});},
  openAt:function(page){
    try{
      var list=(window.SirajText&&SirajText.pageAyahs)?SirajText.pageAyahs():null;
      if(list&&list.length)return open(list[0][0],list[0][1]);
    }catch(e){}
    open(1,1);
  },
  state:function(){return {open:!!(el&&el.classList.contains("on")),at:cur,ed:EDITIONS[ed].id};}
};
})();
