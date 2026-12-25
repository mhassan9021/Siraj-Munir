/* سراج منير — the text mushaf.
 *
 * The scanned page view is the app's original reader; this is the one that can
 * be highlighted, searched, translated and read at any size. The text is
 * Tanzil's Uthmani text, unmodified, credited in About/Sources.
 *
 * The ornament is ours: the surah band, the verse-end rosette and the rule are
 * drawn here in CSS and SVG, not taken from anywhere.
 */
(function(){
var T=window.SIRAJ_TEXT||{};
var st={open:0,surah:1,day:1,el:null};
var NAMES=(window.SURAHS||[]).map(function(x){return x[1]});
var META=(window.SURAH_META||[]);
var JUZ=(window.QURAN_MAP||{});
function ar(n){var d="٠١٢٣٤٥٦٧٨٩";return String(n).replace(/[0-9]/g,function(c){return d[+c]});}
function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;}
function juzOf(surah){
  /* the juz a surah starts in, from the page map the app already carries */
  var p=(JUZ[String(surah)]||[1])[0]||1;
  var J=[[1,1],[2,22],[2,42],[3,93],[4,24],[4,148],[5,82],[6,111],[7,88],[8,41],[9,93],[11,6],[12,53],[15,1],[17,1],[18,75],[21,1],[23,1],[25,21],[27,56],[29,46],[33,31],[36,28],[39,32],[41,47],[46,1],[51,31],[58,1],[67,1],[78,1]];
  var j=1;
  for(var i=0;i<J.length;i++){var s=J[i][0],a=J[i][1];if(surah>s||(surah===s))j=i+1;}
  return j;
}
function band(surah){
  var b=el("div","stband");
  var top=el("div","stband-in");
  top.appendChild(el("span","stband-orn left"));
  top.appendChild(el("span","stband-name",NAMES[surah-1]||("سورة "+surah)));
  top.appendChild(el("span","stband-orn right"));
  b.appendChild(top);
  var m=META[surah-1]||[];
  b.appendChild(el("div","stband-meta",(m[1]==="M"?"مكية":"مدنية")+" · "+ar(m[0]||0)+" آية · الجزء "+ar(juzOf(surah))));
  return b;
}
function ayahSpan(n,text){
  var s=el("span","stayah");
  s.setAttribute("data-ayah",n);
  s.appendChild(document.createTextNode(text+" "));
  var m=el("span","stmark");
  m.setAttribute("aria-label","آية "+n);
  m.appendChild(el("i","stmark-n",ar(n)));
  s.appendChild(m);
  return s;
}
function render(){
  if(!st.el)return;
  var body=st.el.querySelector(".stbody");
  body.textContent="";
  var surah=st.surah, list=T[String(surah)]||[];
  body.appendChild(band(surah));
  var flow=el("div","stflow");
  for(var i=0;i<list.length;i++)flow.appendChild(ayahSpan(i+1,list[i]));
  body.appendChild(flow);
  st.el.querySelector(".sttitle").textContent=NAMES[surah-1]||("سورة "+surah);
  body.scrollTop=0;
  try{localStorage.setItem("siraj_text_pos",JSON.stringify({s:surah}));}catch(e){}
}
function build(){
  if(st.el)return st.el;
  var w=el("div","stwrap");
  w.id="stwrap";
  var top=el("div","sttop");
  var title=el("div","sttitle","");
  var prev=el("button","stbtn","السابقة"), next=el("button","stbtn","التالية"), day=el("button","stbtn","ليلي"), close=el("button","stbtn","رجوع");
  prev.onclick=function(){go(-1)};next.onclick=function(){go(1)};
  day.onclick=function(){st.day=st.day?0:1;w.classList.toggle("night",!st.day);day.textContent=st.day?"ليلي":"نهاري"};
  close.onclick=function(){hide()};
  top.appendChild(title);top.appendChild(prev);top.appendChild(next);top.appendChild(day);top.appendChild(close);
  var body=el("div","stbody");
  w.appendChild(top);w.appendChild(body);
  document.body.appendChild(w);
  st.el=w;
  return w;
}
function go(d){
  var s=Math.min(114,Math.max(1,st.surah+d));
  if(s!==st.surah){st.surah=s;render();}
}
function show(surah){
  build();
  st.open=1;st.surah=surah||st.surah||1;
  st.el.classList.add("on");
  render();
}
function hide(){if(st.el){st.el.classList.remove("on");}st.open=0;}
document.addEventListener("keydown",function(e){
  if(!st.open)return;
  var k=e.keyCode||0;
  if(k===27||k===461||k===8){e.preventDefault();e.stopPropagation();hide();return;}
  if(k===37){e.preventDefault();go(-1);return;}
  if(k===39){e.preventDefault();go(1);return;}
  var b=st.el.querySelector(".stbody");
  if(k===38){e.preventDefault();b.scrollTop-=240;return;}
  if(k===40){e.preventDefault();b.scrollTop+=240;return;}
},true);
window.SirajText={show:show,hide:hide,state:function(){return {open:st.open,surah:st.surah,day:st.day}},go:go};
})();
