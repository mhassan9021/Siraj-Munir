/* سراج منير — the Arabic the Quran screens need on top of js/i18n.js.
 *
 * js/i18n.js already carries Arabic for most of the app, but the Quran section
 * builds some of its labels by joining pieces ("Al-Faatiha · 7 verses · Makki")
 * and those never pass through the dictionary. t() here fills the gaps, and
 * sweep() catches the joined labels after the screen is built. Loaded after
 * js/i18n.js.
 */
(function(){
var D={
  "QURAN":"القرآن",
  "114 surahs. Open one to see its page, and pick up where you stopped.":"١١٤ سورة. افتح سورةً لتقرأ صفحتها، وأكمل من حيث توقفت.",
  "Continue reading":"متابعة القراءة",
  "verses":"آيات","verse":"آية","Makki":"مكية","Madani":"مدنية",
  "Next":"التالي","Previous":"السابق","Stop":"إيقاف","Pause":"إيقاف مؤقت","Play":"تشغيل",
  "Reciters":"القرّاء","Quran radio":"إذاعة القرآن","Search":"بحث",
  "Live Quran radio by country. Press OK to listen, Back to stop.":"إذاعة القرآن حسب الدولة. اضغط OK للاستماع، ورجوع للخروج من الشاشة.",
  "Live recitation streams from mp3quran.net. Press OK to listen, Back to stop.":"تلاوات مباشرة من mp3quran.net. اضغط OK للاستماع، ورجوع للخروج من الشاشة.",
  "Reciters and radio streams from the mp3quran.net public API. Nothing here is recorded or re-hosted by Mimo.":"القرّاء والإذاعات من واجهة mp3quran.net العامة.",
  "the last page":"الصفحة الأخيرة"
};
/* Arabic counts its nouns: one آية, two آيتان, three to ten آيات, and from
 * eleven up the singular again (٢٨٦ آية, not ٢٨٦ آيات) */
function ayahCount(n){
  var v=parseInt(n,10)||0,a=arNum(v);
  if(v===1)return "آية واحدة";
  if(v===2)return "آيتان";
  if(v>=3&&v<=10)return a+" آيات";
  return a+" آية";
}
function arNum(n){
  var d="٠١٢٣٤٥٦٧٨٩";
  return String(n).replace(/[0-9]/g,function(c){return d[+c]});
}
var orig=(window.I18N&&window.I18N.t)?window.I18N.t:function(s){return s;};
function t(s){
  if(s==null)return s;
  var k=String(s);
  if(D[k]!=null)return D[k];
  var m=/^(.+?) \u00b7 (\d+) verses \u00b7 (Makki|Madani)$/.exec(k);
  if(m)return ayahCount(m[2])+" · "+(m[3]==="Makki"?"مكية":"مدنية");
  m=/^Continue \u00b7 (.+) \u00b7 verse (\d+)$/.exec(k);
  if(m)return "متابعة · "+m[1]+" · الآية "+arNum(m[2]);
  m=/^Page (\d+) could not be drawn on this device\./.exec(k);
  if(m)return "تعذّر عرض الصفحة "+arNum(m[1])+" على هذا الجهاز.";
  return orig(s);
}
if(window.I18N)window.I18N.t=t;
window.t=t;
/* Only format known numeric display fields. Station names, web addresses,
 * typed input, IDs, CSS values and the Quran data are not changed. */
var numberObservers=[];
function numberText(e){
  var before=e.textContent, after=arNum(before);
  if(after!==before)e.textContent=after;
}
function digits(root){
  for(var i=0;i<numberObservers.length;i++)numberObservers[i].disconnect();
  numberObservers=[];
  var index=root.querySelectorAll(".qgrid2 .qsc .num");
  for(var j=0;j<index.length;j++)numberText(index[j]);
  var changing=root.querySelectorAll(".qcount,.mshctime .cur,.mshctime .dur");
  for(var k=0;k<changing.length;k++)(function(e){
    numberText(e);
    if(!window.MutationObserver)return;
    var o=new MutationObserver(function(){numberText(e);});
    o.observe(e,{childList:true,characterData:true,subtree:true});numberObservers.push(o);
  })(changing[k]);
}
/* the labels quran.js writes straight into an element never meet t(): this walks
 * the built screen once and rewrites the ones we know */
function sweep(root){
  if(!root||!document.createTreeWalker)return 0;
  digits(root);
  var w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,null,false),n,list=[],n2=0;
  while(n=w.nextNode())list.push(n);
  for(var i=0;i<list.length;i++){
    var node=list[i],s=node.nodeValue;
    if(!s||!/[A-Za-z]/.test(s))continue;
    var tr=s.trim(),r=t(tr);
    if(r!==tr){node.nodeValue=s.replace(tr,r);n2++;}
  }
  return n2;
}
window.SirajAr={t:t,arNum:arNum,ayahCount:ayahCount,sweep:sweep};
})();
