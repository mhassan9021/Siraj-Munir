/* سراج منير — التفسير في القارئ.
 *
 * Two editions ship inside the package, so tafsir opens with the network off:
 * المختصر في تفسير القرآن الكريم (مركز تفسير) and تفسير السعدي. Both are built
 * by scripts/build-tafsir.py into tafsir/<id>/<surah>.js, one shard per surah,
 * each entry a passage [firstAyah, lastAyah, text].
 *
 * The shard is loaded with a script tag rather than fetch: inside a TV package
 * the pages are local files, and a local fetch is not dependable there. The
 * script assigns window.SIRAJ_TF[id][surah] and the panel reads it.
 *
 * 0.1.23: the five heavy editions (ابن كثير، القرطبي، الطبري، البغوي، الجلالين)
 * are not in the package. They are 110 MB of text, which would triple the ipk,
 * so they are fetched one surah at a time from the data published beside the
 * install page and kept in memory for the session. An edition that cannot be
 * reached says so and can be picked again; the two bundled ones never need the
 * network, so tafsir always opens with something.
 *
 * The panel opens on the ayah he is reading, and steps ayah by ayah from there.
 * An edition with nothing for an ayah says «لا يوجد تفسير لهذه الآية» instead of
 * showing an empty sheet; الجلالين has 226 such ayahs.
 */
(function(){
var BASE=window.SIRAJ_TF_BASE||"https://mhassan9021.github.io/Siraj-Munir/data/tafsir/";
var EDITIONS=[
  {id:"ar-tafsir-al-mukhtasar",short:"المختصر"},
  {id:"ar-tafsir-as-saadi",short:"السعدي"},
  {id:"ar-tafsir-ibn-kathir",short:"ابن كثير",host:1},
  {id:"ar-tafseer-al-qurtubi",short:"القرطبي",host:1},
  {id:"ar-tafsir-al-tabari",short:"الطبري",host:1},
  {id:"ar-tafsir-al-baghawi",short:"البغوي",host:1},
  {id:"ar-tafsir-al-jalalayn",short:"الجلالين",host:1}
];
var META={
  "ar-tafsir-al-mukhtasar":{name:"المختصر في تفسير القرآن الكريم",by:"مركز تفسير للدراسات القرآنية",lic:"QuranEnc terms"},
  "ar-tafsir-as-saadi":{name:"تفسير السعدي",by:"عبد الرحمن بن ناصر السعدي (ت ١٣٧٦هـ)",lic:"QuranEnc terms"},
  "ar-tafsir-ibn-kathir":{name:"تفسير ابن كثير",by:"إسماعيل بن عمر بن كثير (ت ٧٧٤هـ)",lic:"Public domain"},
  "ar-tafseer-al-qurtubi":{name:"تفسير القرطبي",by:"أبو عبد الله القرطبي (ت ٦٧١هـ)",lic:"Public domain"},
  "ar-tafsir-al-tabari":{name:"تفسير الطبري",by:"محمد بن جرير الطبري (ت ٣١٠هـ)",lic:"Public domain"},
  "ar-tafsir-al-baghawi":{name:"تفسير البغوي",by:"الحسين بن مسعود البغوي (ت ٥١٦هـ)",lic:"Public domain"},
  "ar-tafsir-al-jalalayn":{name:"تفسير الجلالين",by:"جلال الدين المحلي وجلال الدين السيوطي",lic:"Public domain"}
};
var PREF="siraj.tf.edition";
var loaded={},loading={},ed=0,cur=null,el=null,root=null;
function ar(n){var d="٠١٢٣٤٥٦٧٨٩";return String(n).replace(/[0-9]/g,function(c){return d[+c]});}
function e(tag,cls,txt){var x=document.createElement(tag);if(cls)x.className=cls;if(txt!=null)x.textContent=txt;return x;}
function names(){return window.SURAH_NAMES||((window.SURAHS||[]).map(function(x){return x[1]}));}
function surahName(s){var n=names();return n[s-1]||("سورة "+s);}
/* the edition he picked last time, so the sheet opens where he left it */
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

/* the shard for a surah, loaded once and kept: a script tag from the package,
   or one small file over HTTPS for the editions that are too heavy to bundle */
function shard(x,surah,cb){
  var k=x.id+"/"+surah;
  if(loaded[k])return cb(loaded[k]);
  if(loading[k]){loading[k].push(cb);return;}
  loading[k]=[cb];
  function done(d){loaded[k]=d;var q=loading[k];loading[k]=null;for(var i=0;i<q.length;i++)q[i](d);}
  if(x.host)return remote(x,surah,done);
  var sc=document.createElement("script");
  sc.src="tafsir/"+x.id+"/"+surah+".js";
  sc.onload=function(){
    done((window.SIRAJ_TF&&window.SIRAJ_TF[x.id]&&window.SIRAJ_TF[x.id][surah])||null);
  };
  sc.onerror=function(){done(null);};
  document.head.appendChild(sc);
}
function remote(x,surah,done){
  var url=BASE+x.id+"/"+surah+".json";
  var fin=false,to=setTimeout(function(){if(fin)return;fin=true;done(null);},20000);
  function end(d){if(fin)return;fin=true;clearTimeout(to);done(d||null);}
  try{
    fetch(url,{credentials:"omit"}).then(function(r){
      if(!r.ok)throw new Error("http "+r.status);
      return r.json();
    }).then(function(d){end(d);})["catch"](function(){end(null);});
  }catch(err){end(null);}
}
/* the passage that covers this ayah, from the shard's sorted ranges */
function passage(d,ayah){
  if(!d||!d.e||!d.e.length)return null;
  var lo=0,hi=d.e.length-1;
  while(lo<=hi){
    var m=(lo+hi)>>1,r=d.e[m];
    if(ayah<r[0])hi=m-1;
    else if(ayah>r[1])lo=m+1;
    else return r;
  }
  return null;
}
function build(){
  if(el)return el;
  root=e("div","tfwrap");
  root.id="tfwrap";
  var top=e("div","tftop");
  var title=e("div","tftitle","");
  var prev=e("button","stbtn","السابقة"),next=e("button","stbtn","التالية"),close=e("button","stbtn","رجوع");
  prev.onclick=function(){step(-1)};
  next.onclick=function(){step(1)};
  close.onclick=function(){hide()};
  top.appendChild(title);top.appendChild(prev);top.appendChild(next);top.appendChild(close);
  /* seven editions do not fit in the top bar, so they get their own row */
  var eds=e("div","tfeds");
  EDITIONS.forEach(function(x,i){
    var b=e("button","tfed",x.short);
    b.onclick=function(){ed=i;pref(x.id);render();focusEd();};
    eds.appendChild(b);
  });
  var body=e("div","tfbody");
  var txt=e("div","tftxt","");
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
  var bs=el.querySelectorAll(".tfed");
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
  el.querySelector(".tftitle").textContent="التفسير · "+surahName(s)+" · الآية "+ar(a);
  focusEd();
  var txt=el.querySelector(".tftxt"),foot=el.querySelector(".tffoot");
  txt.textContent="جارٍ تحميل التفسير…";
  txt.classList.remove("empty");
  foot.textContent=m.name+" — "+m.by+" · "+m.lic;
  shard(x,s,function(d){
    if(!el||!cur||cur[0]!==s||cur[1]!==a||EDITIONS[ed].id!==x.id)return;
    if(!d){
      txt.textContent="تعذر تحميل هذا التفسير. تحقق من اتصال الإنترنت، ثم اختر التفسير مرة أخرى.";
      txt.classList.add("empty");
      return;
    }
    var p=passage(d,a);
    if(!p){
      txt.textContent="لا يوجد تفسير لهذه الآية";
      txt.classList.add("empty");
      return;
    }
    txt.classList.remove("empty");
    txt.textContent=p[2];
    txt.scrollTop=0;
    setTimeout(more,0);
    var range=(p[0]===p[1])?("الآية "+ar(p[0])):("الآيات "+ar(p[0])+"–"+ar(p[1]));
    foot.textContent=range+" · "+m.name+" — "+m.by+" · "+m.lic;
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
  document.body.classList.add("tf-on");
  place();
  render();
}
function hide(){
  if(!el)return;
  el.classList.remove("on");
  document.body.classList.remove("tf-on");
}
/* a passage can be longer than the sheet and a remote has no scrollbar: up and
   down move through the text, left and right move ayah by ayah, and the sheet
   says "المزيد" while there is text below the fold */
function scrollBy(d){
  if(!el)return;
  var t=el.querySelector(".tftxt");
  if(!t)return;
  t.scrollTop=Math.max(0,t.scrollTop+d);
  more();
}
function more(){
  if(!el)return;
  var t=el.querySelector(".tftxt"),h=el.querySelector(".tfmore");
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
window.SirajTafsir={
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
