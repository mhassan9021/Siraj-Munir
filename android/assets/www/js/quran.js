/* Mimo IPTV - Quran section.
   Reciters with surah playback, and live Quran radio streams.
   Audio comes from the mp3quran.net public API (no key, no account).
   Every moshaf carries its own server and its own surah list, so we never
   assume a reciter has all 114: some recordings list fewer. */
(function(){
var REC_URL="https://mp3quran.net/api/v3/reciters?language=ar";
var RAD_URL="https://mp3quran.net/api/v3/radios?language=ar";
var CKEY="mimo_quran_v1", TTL=7*24*3600*1000;
function A(){return window.__app||{};}
function el(){var a=A();return a.el?a.el.apply(null,arguments):document.createElement("div");}
function play(){var a=A();if(a.play)a.play.apply(null,arguments);}
/* Curated reciter portraits from Wikimedia Commons. Only reciters whose Commons
   file names the same person are listed; everyone else keeps the initials
   avatar. Licences are credited at the bottom of the Reciters pane. */
var PHOTO_BASE="https://commons.wikimedia.org/wiki/Special:FilePath/";
var PHOTOS={
  51:{f:"Abdul_Basit_Abd_us-Samad_in_South_Africa_in_1966_04.jpg",l:"Public domain",n:"Abdul Basit"},
  118:{f:"Hussary.jpg",l:"Public domain",n:"Al-Husary"},
  112:{f:"Al-Minshawi_1954.jpg",l:"Public domain",n:"Al-Minshawi"},
  54:{f:"Abdul-Rahman_Al-Sudais_(Cropped,_2011).jpg",l:"GODL-India",n:"Al-Sudais"},
  31:{f:"Saud_Shuraim.png",l:"CC0",n:"Al-Shuraim"},
  102:{f:"Mahir_Al-Muaiqly.png",l:"CC0",n:"Al-Muaiqly"},
  30:{f:"Saad_al_Ghamdi.jpg",l:"CC BY-SA 4.0",n:"Al-Ghamdi"},
  74:{f:"Ali_al-Hudhayfi.jpg",l:"CC BY 3.0",n:"Al-Hudhaify"},
  5:{f:"Ahmad_bin_Ali_Al-Ajmi.png",l:"CC BY-SA 3.0",n:"Al-Ajmi"}
};
function qInitials(name){
  var w=String(name||"?").replace(/[^A-Za-z0-9\u0600-\u06FF ]/g," ").trim().split(/\s+/);
  var a=(w[0]||"?").charAt(0);
  if(/[\u0600-\u06FF]/.test(a))return a;            /* Arabic: one clean letter */
  var b=w.length>1?w[1].charAt(0):"";
  return (a+b).toUpperCase();
}
function photoUrl(r){var p=PHOTOS[r&&r.id];return p?(PHOTO_BASE+encodeURIComponent(p.f)+"?width=300"):"";}
function photoCredit(r){var p=PHOTOS[r&&r.id];return p?(p.n+" \u2014 "+p.l):"";}
var Q={reciters:null,radios:null,err:"",busy:false,sub:"",rec:null,recA:null,loaded:false,open:0};

function readCache(){
  try{
    var raw=localStorage.getItem(CKEY);if(!raw)return null;
    var o=JSON.parse(raw);if(!o||!o.t||(Date.now()-o.t)>TTL)return null;
    if(!o.reciters||!o.reciters.length)return null;
    return o;
  }catch(e){return null;}
}
function writeCache(){
  try{localStorage.setItem(CKEY,JSON.stringify({t:Date.now(),reciters:Q.reciters,radios:Q.radios}));}catch(e){}
}
function load(cb){
  if(Q.loaded){cb();return;}
  var c=readCache();
  if(c){Q.reciters=c.reciters;Q.radios=c.radios||[];Q.loaded=true;cb();return;}
  if(Q.busy){Q.wait=cb;return;}
  Q.busy=true;Q.err="";
  var need=2,done=function(){if(--need>0)return;Q.busy=false;Q.loaded=!!(Q.reciters&&Q.reciters.length);writeCache();var w=Q.wait;Q.wait=null;(w||cb)();};
  var fail=function(m){Q.err=m||"Could not load the Quran lists.";done();};
  fetch(REC_URL).then(function(r){return r.json();}).then(function(j){Q.reciters=(j&&j.reciters)||[];done();}).catch(function(){fail();});
  fetch(RAD_URL).then(function(r){return r.json();}).then(function(j){Q.radios=(j&&j.radios)||[];done();}).catch(function(){done();});
}
function pad3(n){n=String(n);while(n.length<3)n="0"+n;return n;}
function surahName(n){
  var L=window.SURAHS||[];
  for(var i=0;i<L.length;i++)if(L[i][0]===n)return I18N.lang()==="ar"?L[i][1]:L[i][2];
  return String(n);
}
function moshafOf(r){
  var m=(r&&r.moshaf)||[];
  for(var i=0;i<m.length;i++)if(m[i].server)return m[i];
  return null;
}
function surahItems(r){
  var m=moshafOf(r);if(!m)return [];
  var list=(m.surah_list?String(m.surah_list).split(","):[]),out=[];
  for(var i=0;i<list.length;i++){
    var n=parseInt(list[i],10);if(!n)continue;
    out.push({id:"quran:"+r.id+":"+n,name:n+" \u00b7 "+surahName(n),url:m.server+pad3(n)+".mp3",type:"vod",quran:true});
  }
  return out;
}
function radioItems(){
  var out=[],rs=Q.radios||[];
  for(var i=0;i<rs.length;i++)if(rs[i].url)out.push({id:"qradio:"+rs[i].id,name:rs[i].name,url:rs[i].url,type:"live",quran:true});
  return out;
}
function grid(parent,items,cls){
  var g=el("div",cls||"qgrid");
  for(var i=0;i<items.length;i++)parent.appendChild(items[i]);
  return g;
}
function msg(pane,text,btn){
  var d=el("div","empty",text);pane.appendChild(d);
  if(btn){var b=el("button","btn f primary",btn[0]);b.onclick=btn[1];pane.appendChild(b);if(!A().st.noFocus)b.focus({preventScroll:true});}
}
/* Arabic-aware matching: tashkeel, tatweel and the common letter variants are
   folded so a plain keyboard finds a name written with diacritics. */
function normAr(s){
  s=String(s||"");
  s=s.replace(/[\u064B-\u0652\u0670\u0653-\u0655\u0640]/g,"");
  s=s.replace(/[\u0623\u0625\u0622\u0671]/g,"\u0627");
  s=s.replace(/\u0649/g,"\u064A");
  s=s.replace(/\u0629/g,"\u0647");
  s=s.replace(/[\u0624\u0626]/g,"\u0621");
  s=s.replace(/\s+/g," ");
  return s.replace(/^\s+|\s+$/g,"");
}
var QF={q:"",riwaya:"",focusId:null};
function riwayas(){
  var out=[],seen={},rs=Q.reciters||[];
  for(var i=0;i<rs.length;i++){
    var m=rs[i].moshaf||[];
    for(var j=0;j<m.length;j++){
      var n=String(m[j].name||"").replace(/^\s*\u0631\u0648\u0627\u064A\u0629\s*/,"").trim();
      if(n&&!seen[n]){seen[n]=1;out.push(n);}
    }
  }
  out.sort();return out;
}
/* Only the riwayas that many reciters actually have, so the row stays short. */
function commonRiwayas(limit){
  var counts={},rs=Q.reciters||[];
  for(var i=0;i<rs.length;i++){
    var m=rs[i].moshaf||[];
    for(var j=0;j<m.length;j++){
      var n=String(m[j].name||"").replace(/^\s*\u0631\u0648\u0627\u064A\u0629\s*/,"").trim();
      if(n)counts[n]=(counts[n]||0)+1;
    }
  }
  var arr=[];
  for(var k in counts)if(counts[k]>=3)arr.push([k,counts[k]]);
  arr.sort(function(a,b){return b[1]-a[1];});
  var out=[];
  for(var x=0;x<arr.length&&out.length<(limit||8);x++)out.push(arr[x][0]);
  return out;
}
function hasRiwaya(r,ri){
  if(!ri)return true;
  var m=r.moshaf||[];
  for(var j=0;j<m.length;j++){
    var n=String(m[j].name||"").replace(/^\s*\u0631\u0648\u0627\u064A\u0629\s*/,"").trim();
    if(n===ri)return true;
  }
  return false;
}
function reciterMatches(r){
  if(!hasRiwaya(r,QF.riwaya))return false;
  var q=normAr(QF.q);
  if(!q)return true;
  if(normAr(r.name).indexOf(q)>=0)return true;
  var m=r.moshaf||[];
  for(var j=0;j<m.length;j++)if(normAr(m[j].name).indexOf(q)>=0)return true;
  return false;
}
function renderReciters(pane){
  pane.textContent="";
  if(!Q.loaded&&!Q.err){msg(pane,"Loading the Quran lists...");return;}
  if(Q.err&&!(Q.reciters||[]).length){
    msg(pane,Q.err,["Try again",function(){Q.err="";Q.busy=false;Q.loaded=false;A().render();}]);
    return;
  }
  pane.appendChild(el("h2","","Reciters"));
  var box=el("div","qfind");
  var inp=document.createElement("input");
  inp.className="f qsearch";inp.type="text";inp.id="q_search";
  inp.setAttribute("placeholder","Search reciters by name");
  inp.value=QF.q;
  box.appendChild(inp);
  var chipRow=el("div","qchips");
  var chips=[["","All"]],rw=commonRiwayas(8);
  for(var i=0;i<rw.length;i++)chips.push([rw[i],rw[i]]);
  for(var c=0;c<chips.length;c++){
    (function(val,label){
      var b=el("button","btn f sm qchip"+(QF.riwaya===val?" primary":""),label);
      b.onclick=function(){QF.riwaya=val;paint();};
      chipRow.appendChild(b);
    })(chips[c][0],chips[c][1]);
  }
  box.appendChild(chipRow);
  pane.appendChild(box);
  var count=el("p","ssub qcount","");
  pane.appendChild(count);
  var g=el("div","qgrid");
  pane.appendChild(g);
  function paint(){
    g.textContent="";
    var rs=(Q.reciters||[]).slice().sort(A().byName||function(){return 0;}),shown=0;
    for(var i=0;i<rs.length;i++){
      (function(r){
        if(!reciterMatches(r))return;
        shown++;
        var b=el("button","qcard f"+(photoUrl(r)?" hasph":""),"");
        var pu=photoUrl(r);
        if(pu){
          var im=document.createElement("img");
          im.className="qph";im.loading="lazy";im.decoding="async";im.alt="";
          im.onerror=function(){im.style.display="none";if(b.firstChild&&b.firstChild.classList&&b.firstChild.classList.contains("qini"))b.firstChild.style.display="";};
          im.src=pu;b.appendChild(im);
          var ini=el("span","qini",qInitials(r.name));ini.style.display="none";b.appendChild(ini);
        }else{
          b.appendChild(el("span","qini",qInitials(r.name)));
        }
        b.appendChild(el("span","qnm",r.name));
        if(r.id!=null)b.setAttribute("data-rid",String(r.id));
        b.onclick=function(){Q.rec=r;Q.sub="surahs";A().render();};
        g.appendChild(b);
      })(rs[i]);
    }
    var total=(Q.reciters||[]).length;
    count.textContent=(shown===total?String(total):(shown+" / "+total))+" \u2014 "+(I18N.lang()==="ar"?"\u0642\u0627\u0631\u0626":"reciters");
    if(!shown)g.appendChild(el("div","empty","No reciter matches that name. Try fewer letters."));
    if(shown){
      var cr=[];(Q.reciters||[]).forEach(function(r){if(reciterMatches(r)&&photoUrl(r))cr.push(photoCredit(r));});
      if(cr.length)pane.appendChild(el("p","ssub qcred","Photos: Wikimedia Commons \u2014 "+cr.join("  \u00B7  ")));
    }
  }
  inp.oninput=function(){QF.q=inp.value;paint();};
  paint();
  /* 0.9.30: coming Back from a reciter's surah list puts the focus back on the
     card that was opened, scrolled into view, with the search and filter kept. */
  var fid=QF.focusId;QF.focusId=null;
  var fb=fid!=null?g.querySelector('[data-rid="'+fid+'"]'):null;
  if(fb&&!A().st.noFocus){focusCard(fb);return;}
  /* 0.9.166: the search field took the focus as the page opened, which put the
     on-screen keyboard up before he asked for it. The page opens on its first
     reciter instead, and the search field is only focused when he moves to it. */
  if(!A().st.noFocus){
    var q0=g.querySelector(".qcard")||pane.querySelector(".qgrid .qcard")||pane.querySelector(".f");
    if(q0)focusCard(q0);else inp.focus({preventScroll:true});
  }
}
function focusCard(b){
  try{b.focus({preventScroll:true});}catch(e){b.focus();}
  var c=document.getElementById("content");if(!c)return;
  var pr=b.getBoundingClientRect(),cr=c.getBoundingClientRect();
  if(pr.top<cr.top+150)c.scrollTop-=(cr.top+150-pr.top);
  else if(pr.bottom>cr.bottom-60)c.scrollTop+=(pr.bottom-(cr.bottom-60));
}
function backToReciters(){
  if(Q.rec&&Q.rec.id!=null)QF.focusId=String(Q.rec.id);
  Q.sub="reciters";Q.rec=null;A().render();
}
function renderSurahs(pane){
  var r=Q.rec;pane.textContent="";
  var head=el("div","qhead");
  var bk=el("button","btn f sm","\u2190 Back");
  bk.onclick=backToReciters;
  head.appendChild(bk);head.appendChild(el("h2","",r.name));
  pane.appendChild(head);
  var m=moshafOf(r);
  if(m)pane.appendChild(el("p","ssub",m.name||""));
  var items=surahItems(r);
  if(!items.length){msg(pane,"This reciter has no surah list on the server.",["Back",backToReciters]);return;}
  var list=[];
  for(var i=0;i<items.length;i++){
    (function(it,idx){
      var b=el("button","qsurah f",it.name);
      b.onclick=function(){play(items,idx);};
      list.push(b);
    })(items[i],i);
  }
  var g=el("div","qgrid qsurahs");
  for(var k=0;k<list.length;k++)g.appendChild(list[k]);
  pane.appendChild(g);
  var f=pane.querySelector(".f");if(f&&!A().st.noFocus)f.focus({preventScroll:true});
}
/* 0.9.255: Quran radio by region. The mp3quran list is reciter streams; what people
   look for first is their own country's station, so the page opens on a region row and
   lists the stations of that region by country. The reciter streams are still one chip
   away, unchanged. */
/* Quran radio by region: live streams that were reachable and sending audio when this
   list was built. Each entry is region, country code, country name, station name, stream.
   Generated from the public radio-browser directory; nothing is re-hosted by Mimo. */
window.QURAN_RADIOS=[
  {r:"af",c:"MW",cn:"Malawi",n:"Radio Islam Malawi",u:"https://s5.radio.co/s7b138c0fa/listen"},
  {r:"af",c:"SD",cn:"Sudan",n:"۞ إذاعة القرآن ۞",u:"https://tijaniyyah.asuscomm.com:8000/stream/2/"},
  {r:"af",c:"ZA",cn:"South Africa",n:"Al Husnaa Quran Radio",u:"https://stream.zeno.fm/pyc8kax6f2zuv"},
  {r:"af",c:"ZA",cn:"South Africa",n:"Radio Inspirers",u:"https://a5.asurahosting.com:6760/radio.mp3"},
  {r:"am",c:"US",cn:"United States",n:"Allahu Akbar Radio",u:"http://66.45.232.132:9996/;"},
  {r:"am",c:"US",cn:"United States",n:"Quran for the Soul",u:"https://islamicbulletin.site:8102/stream"},
  {r:"am",c:"US",cn:"United States",n:"Radio Izlam 4 Your Spiritual Thirst",u:"http://66.45.232.133:9998/"},
  {r:"as",c:"AF",cn:"Afghanistan",n:"Taleemul Islam Radio",u:"https://radio.hewadict.com/proxy/tislamradio?mp=/stream"},
  {r:"as",c:"BD",cn:"Bangladesh",n:"AL-QURAN BANGLA",u:"http://66.45.232.131:9994/;stream/1/;"},
  {r:"as",c:"BD",cn:"Bangladesh",n:"AL-QURAN BANGLA",u:"http://66.45.232.131:9994/"},
  {r:"as",c:"IN",cn:"India",n:"PeaceRadio Quran",u:"http://stream.peaceradio.com:8000/quran/high"},
  {r:"as",c:"PK",cn:"Pakistan",n:"SOUTUL QURAN PBC FM 93.4 ISLAMABAD",u:"https://whmsonic.radio.gov.pk:7002/stream?type=http&nocache=12"},
  {r:"as",c:"SG",cn:"Singapore",n:"Bisme Islamic Radio",u:"https://stream.rcs.revma.com/pcr8x50uty8uv"},
  {r:"as",c:"TR",cn:"Turkey",n:"Radyo Fıtrat",u:"http://radyofitrat.radyotvonline.net/"},
  {r:"as",c:"TR",cn:"Turkey",n:"Radyo Yakaza",u:"https://a10.asurahosting.com:8180/radio.mp3"},
  {r:"as",c:"TR",cn:"Turkey",n:"SadaQuran",u:"http://icy.aweradio.app/sadaquran/music"},
  {r:"eu",c:"BE",cn:"Belgium",n:"Islam en français",u:"http://104.7.66.64:8099/stream/1/"},
  {r:"eu",c:"GB",cn:"United Kingdom",n:"Masjid Quba London",u:"http://livemasjid.net/masjidequba.mp3"},
  {r:"me",c:"AE",cn:"United Arab Emirates",n:".Quran Radio",u:"https://n09.radiojar.com/0tpy1h0kxtzuv?rj-ttl=5&rj-tok=AAABjKoABHgAdULpynjQ7EwB6A"},
  {r:"me",c:"AE",cn:"United Arab Emirates",n:"Quran Radio From Sharjah",u:"https://l3.itworkscdn.net/smcquranlive/quranradiolive/icecast.audio"},
  {r:"me",c:"IQ",cn:"Iraq",n:"Alseraj Radio Quran",u:"http://192.99.170.8:5550/stream"},
  {r:"me",c:"JO",cn:"Jordan",n:"Hayat FM",u:"https://dc1.serverse.com/proxy/kjxwtpdt/stream"},
  {r:"me",c:"KW",cn:"Kuwait",n:"Quran Radio راديو القرآن - Abdulbasit Abdulsamad - عبدالباسط عبدالصمد",u:"https://radio.mp3islam.com/listen/abdulbasit/radio.mp3"},
  {r:"me",c:"KW",cn:"Kuwait",n:"Quran Radio راديو القرآن - Abdulrahman Alsudais - عبدالرحمن السديس",u:"https://radio.mp3islam.com/listen/sudais/radio.mp3"},
  {r:"me",c:"KW",cn:"Kuwait",n:"Quran Radio راديو القرآن - Kuwait الكويت",u:"https://radio.mp3islam.com/listen/quran_radio/radio.mp3"},
  {r:"me",c:"KW",cn:"Kuwait",n:"Quran Radio راديو القرآن - Muhammad Al-Minshawi محمد صديق المنشاوي",u:"https://radio.mp3islam.com/listen/minshawi/radio.mp3"},
  {r:"me",c:"LB",cn:"Lebanon",n:"Ayat Al Quran Radio",u:"https://stream.zeno.fm/1fatuk10fkhvv"},
  {r:"me",c:"LB",cn:"Lebanon",n:"Irtiqaa Way Radio - Quran",u:"https://streaming.radio.co/s596b42805/listen"},
  {r:"me",c:"LB",cn:"Lebanon",n:"Irtiqaa Way Radio 87.5 FM",u:"https://streams.radio.co/s8c9468a81/listen"},
  {r:"me",c:"LB",cn:"Lebanon",n:"Quran Radio 93.3 FM Lebanon",u:"https://audio.osina.cloud:7987/stream"},
  {r:"me",c:"PS",cn:"Palestine",n:"Quran Radio Station-Nablus",u:"http://www.quran-radio.org:8002/"},
  {r:"me",c:"PS",cn:"Palestine",n:"إذاعة القرآن الكريم",u:"https://live.atyaf.co/listen/shabab/stream"},
  {r:"me",c:"SA",cn:"Saudi Arabia",n:"Saudi Quran1",u:"http://n01.radiojar.com/0tpy1h0kxtzuv?rj-ttl=5&rj-tok=AAABjrUiYUAAxwNU2wDdcOap9w"},
  {r:"me",c:"SA",cn:"Saudi Arabia",n:"إذاعة القرآن الكريم (مكة المكرمة)",u:"https://n05.radiojar.com/4wqre23fytzuv?rj-ttl=5&rj-tok=AAABlo7vOaoAkavc0CM0frQ6zQ"},
  {r:"me",c:"SA",cn:"Saudi Arabia",n:"إذاعة ترتيل - ترتيل القرآن الكريم",u:"https://usa3.fastcast4u.com/proxy/trtelalquran/stream"},
  {r:"me",c:"SA",cn:"Saudi Arabia",n:"ترتيل القرآن الكريم",u:"http://usa3.fastcast4u.com:3826/stream"},
  {r:"me",c:"YE",cn:"Yemen",n:"إذاعة القرآن الكريم (صنعاء)",u:"https://halo.streamerr.co/listen/quran_kareem/radio.mp3"},
  {r:"na",c:"DZ",cn:"Algeria",n:"Coran القرآن الكريم",u:"https://webradio1.tda.dz:8001/Coran_64K.mp3"},
  {r:"na",c:"DZ",cn:"Algeria",n:"اذاعة القرآن الكريم",u:"http://stream.radiojar.com/0tpy1h0kxtzuv"},
  {r:"na",c:"EG",cn:"Egypt",n:"Radio Quran",u:"https://stream.radiojar.com/8s5u5tpdtwzuv"},
  {r:"na",c:"EG",cn:"Egypt",n:"إذاعة القرآن الكريم",u:"https://n0a.radiojar.com/0tpy1h0kxtzuv?rj-ttl=5&rj-tok=AAABhdgGORQA-2acfyF3_4WY2g"},
  {r:"na",c:"EG",cn:"Egypt",n:"إذاعة القرآن الكريم من القاهرة",u:"http://n12.radiojar.com/8s5u5tpdtwzuv?listening-from-radio-garden=1620219571863&rj-tok=AAABeTyl2zYARSWbLVnrEOlqGw&rj-ttl=5"},
  {r:"na",c:"EG",cn:"Egypt",n:"محمود خليل الحصري - حفص عن عاصم مرتل - mp3quran",u:"https://qurango.net/radio/mahmoud_khalil_alhussary"},
  {r:"na",c:"LY",cn:"Libya",n:"Almunir Radio – Benghazi",u:"https://live.munir.ly/proxy/almunir/stream"},
  {r:"na",c:"LY",cn:"Libya",n:"Almunir Radio – Tripoli",u:"https://live.munir.ly/proxy/almunirtip/stream"},
  {r:"na",c:"MA",cn:"Morocco",n:"Aziz Mustaphi",u:"https://d3ctxlq1ktw2nl.cloudfront.net/production/2022-0-3/240607172-44100-2-afb2485b0c30e.mp3"}
];
/* 0.9.255: the country headings in the two translated languages. The station
   names stay as the station writes them; only the country line is translated. */
var QCN={AE:["الإمارات العربية المتحدة","Émirats arabes unis"],AF:["أفغانستان","Afghanistan"],
BD:["بنغلاديش","Bangladesh"],BE:["بلجيكا","Belgique"],DZ:["الجزائر","Algérie"],EG:["مصر","Égypte"],
GB:["المملكة المتحدة","Royaume-Uni"],IN:["الهند","Inde"],IQ:["العراق","Irak"],JO:["الأردن","Jordanie"],
KW:["الكويت","Koweït"],LB:["لبنان","Liban"],LY:["ليبيا","Libye"],MA:["المغرب","Maroc"],
MW:["مالاوي","Malawi"],PK:["باكستان","Pakistan"],PS:["فلسطين","Palestine"],SA:["السعودية","Arabie saoudite"],
SD:["السودان","Soudan"],SG:["سنغافورة","Singapour"],TR:["تركيا","Turquie"],US:["الولايات المتحدة","États-Unis"],
YE:["اليمن","Yémen"],ZA:["جنوب أفريقيا","Afrique du Sud"]};
function qCN(cc,en){
  var l=I18N.lang(),t=QCN[cc];
  if(!t)return en;
  return l==="ar"?t[0]:(l==="fr"?t[1]:en);
}
var QREG=[["all","All regions"],["me","Middle East"],["na","North Africa"],["af","Africa"],["as","Asia"],["eu","Europe"],["am","Americas"],["rec","Reciters"]];
function qRegionStations(){
  var all=window.QURAN_RADIOS||[],sel=Q.rsel||"all",out=[];
  for(var i=0;i<all.length;i++)if(sel==="all"||all[i].r===sel)out.push(all[i]);
  return out;
}
function renderRadio(pane){
  pane.textContent="";
  var chips=el("div","qchips qregions");
  QREG.forEach(function(rg){
    var on=(Q.rsel||"all")===rg[0];
    var b=el("button","qchip f"+(on?" on":""),rg[1]);
    b.onclick=function(){Q.rsel=rg[0];A().render();};
    chips.appendChild(b);
  });
  pane.appendChild(chips);
  if((Q.rsel||"all")==="rec"){
    if(!Q.loaded&&!Q.err){msg(pane,"Loading the Quran lists...");return;}
    pane.appendChild(el("p","ssub","Live recitation streams from mp3quran.net. Press OK to listen, Back to stop."));
    var items=radioItems().sort(A().byName||function(){return 0;});
    if(!items.length){msg(pane,"No radio streams came back from the server.",["Try again",function(){Q.loaded=false;Q.busy=false;A().render();}]);return;}
    var list=[];
    for(var i=0;i<items.length;i++){
      (function(idx){
        var b=el("button","qcard qradio f",items[idx].name);
        b.onclick=function(){play(items,idx);};
        list.push(b);
      })(i);
    }
    var g=el("div","qgrid qradios");
    for(var k=0;k<list.length;k++)g.appendChild(list[k]);
    pane.appendChild(g);
    var f=pane.querySelector(".f");if(f&&!A().st.noFocus)f.focus({preventScroll:true});
    return;
  }
  var st=qRegionStations();
  if(!st.length){
    msg(pane,"No stations in this region yet.",["Show all regions",function(){Q.rsel="all";A().render();}]);
    return;
  }
  var ph0=document.documentElement.classList.contains("phone");
  pane.appendChild(el("p","ssub",ph0?"Live Quran radio by country. Tap a station to listen.":"Live Quran radio by country. Press OK to listen, Back to stop."));
  var byCountry={},order=[];
  st.forEach(function(x){if(!byCountry[x.c]){byCountry[x.c]=[];order.push(x.c);}byCountry[x.c].push(x);});
  var items2=[],flat=[];
  order.forEach(function(cc){
    var arr=byCountry[cc];
    pane.appendChild(el("h3","qcountry",qCN(arr[0].c,arr[0].cn)));
    var g2=el("div","qgrid qradios");
    arr.forEach(function(x){
      var it={id:"qreg:"+x.c+":"+x.n,name:x.n,url:x.u,type:"live",quran:true};
      var b=el("button","qcard qradio f",x.n);
      var idx=flat.length;flat.push(it);
      b.onclick=function(){play(flat,idx);};
      g2.appendChild(b);
    });
    pane.appendChild(g2);
  });
  var f2=pane.querySelector(".f");if(f2&&!A().st.noFocus)f2.focus({preventScroll:true});
}

/* ---------- 0.9.168: surahs are the page, and a surah opens to read ---------- */
function mshPageOfSurah(n){
  var A2=window.QURAN_AYAHS||{};
  for(var p=1;p<=604;p++){
    var segs=A2[String(p)]||[];
    for(var i=0;i<segs.length;i++)if(+segs[i][0]===+n&&+segs[i][1]<=1)return p;
  }
  return 1;
}
function qPos(){try{return JSON.parse(localStorage.getItem("mimo_quran_pos")||"{}")||{};}catch(e){return {};}}
function qSavePos(n,v){try{var o=qPos();o[n]=v;localStorage.setItem("mimo_quran_pos",JSON.stringify(o));}catch(e){}}
function qSurahMeta(n){
  var m=(window.SURAH_META||[])[n-1]||[0,"M"];
  var s=(window.SURAHS||[])[n-1]||[n,"",""];
  return {n:n,ar:s[1],en:s[2],verses:m[0],where:(m[1]==="D"?"Madani":"Makki")};
}
function vnSvg(n){
  var d='<svg viewBox="0 0 40 40"><g fill="none" stroke="#e8c872" stroke-width="1.6"><path d="M20 2 L30 8 L38 20 L30 32 L20 38 L10 32 L2 20 L10 8 Z"/></g><text x="20" y="26" text-anchor="middle" font-size="15" fill="#e8c872">'+n+'</text></svg>';
  var w=document.createElement("span");w.className="vn";w.innerHTML=d;return w;
}
function renderHome(pane){
  var w=el("div","qwrap");pane.appendChild(w);
  var head=el("div","qhead2 qhead-g");
  var ctl=el("div","qctrls");
  /* 0.9.178: this chip opens the same reciter list the reading page uses, and
     the pick is what plays. It used to switch to the old reciter page, which
     the surah grid replaced in 0.9.168, so pressing it opened nothing. */
  if(!Q.recA)Q.recA=savedRec();
  var rec=el("button","qrec f",(Q.recA&&Q.recA.name)||"\u0627\u062e\u062a\u0627\u0631 \u0642\u0627\u0631\u0626\u0627");
  rec.onclick=function(){openRecMenu(function(r){mshPickReciter(r);A().render();},1);};
  var fbox=el("div","qfindbox"),frow=el("div","qfindrow");
  frow.appendChild(rec);
  /* 0.9.255: the way into the radio section from the list itself. Until now the
     rail item existed but nothing on this page opened it. */
  var rad=el("button","qrec f",I18N.t("Quran radio"));
  rad.onclick=function(){Q.sub="radio";Q.rsel="all";A().render();};
  frow.appendChild(rad);
  ctl.appendChild(fbox);fbox.appendChild(frow);
  /* 0.9.192: the field in this list now works. It takes a surah number, a surah
     name in Arabic, or an ayah reference (16:1, 16 1, 2:255) and opens the book
     at exactly that ayah. Nothing of this exists on the reading page. */
  var inp=document.createElement("input");
  inp.className="qsearch";inp.type="text";inp.id="q_ayah";
  inp.placeholder="\u0633\u0648\u0631\u0629 \u0623\u0648 \u0622\u064a\u0629: \u0661\u0666:\u0661";
  inp.setAttribute("autocomplete","off");inp.setAttribute("autocapitalize","off");
  inp.value=Q.qref||"";
  frow.appendChild(inp);
  var go=el("button","qrec f","\u0627\u0630\u0647\u0628");
  go.onclick=function(ev){if(ev)ev.stopPropagation();mshSearchGo(inp.value);};
  frow.appendChild(go);
  var msg=el("div","qsearchmsg",Q.qmsg||"");
  if(!Q.qmsg)msg.style.display="none";
  fbox.appendChild(msg);
  /* 0.9.193: the text is taken from the field as it is typed, not read back at
     submit, so a set whose keyboard commits late can never hand over a stale
     or empty string. The commit event submits on its own, and the field's own
     Enter still works. */
  inp.oninput=function(){Q.qref=inp.value;};
  inp.onchange=function(){var v=String(inp.value||"");if(v.trim()&&mshClean(v)!==Q.qdone)mshSearchGo(v);};
  inp.onkeydown=function(ev){
    var k=ev.keyCode||ev.which;
    if(k===13||k===461||k===Nav.KEY.ENTER){ev.stopPropagation();ev.preventDefault();mshSearchGo(inp.value);}
  };
  head.appendChild(ctl);
  var mid=el("div","qh-t");
  mid.appendChild(el("div","qeye","QURAN"));
  mid.appendChild(el("div","qtitle","القرآن الكريم"));
  mid.appendChild(el("div","qsub2","114 surahs. Open one to see its page, and pick up where you stopped."));
  head.appendChild(mid);
  head.appendChild(el("div","qh-sp",""));
  w.appendChild(head);
  /* 0.9.178: the way back into the book. The list is a side door, so the door
     carries the page he left: one press and he is on it again. */
  var hasMsh=false;
  try{hasMsh=!!localStorage.getItem("mimo_mushaf_page");}catch(e){}
  if(hasMsh){
    var lastP=mshSaved();
    var go=el("button","qcont qgo2 f","");
    go.appendChild(el("div","","\u25B6"));
    var gt=el("div","");gt.appendChild(el("b","",I18N.t("Continue reading")));
    gt.appendChild(el("small","",mshLabel(lastP)));
    go.appendChild(gt);
    go.onclick=function(){mshOpen(lastP);};

    w.appendChild(go);
  }
  var pos=qPos(),last=0,lastV=0;
  for(var k in pos){if(pos.hasOwnProperty(k)&&pos[k]&&pos[k].t>lastV){lastV=pos[k].t;last=+k;}}
  if(last&&!hasMsh){
    var m=qSurahMeta(last),v=(pos[last]&&pos[last].v)||1;
    var c=el("button","qcont f","");
    c.appendChild(el("div","","\u25B6"));
    var ct=el("div","");ct.appendChild(el("b","","Continue \u00B7 "+m.ar+" \u00B7 verse "+v));
    ct.appendChild(el("small","",(Q.rec&&Q.rec.name)||""));
    c.appendChild(ct);
    c.onclick=function(){openSurah(last);};
    w.appendChild(c);
  }
  qMobileFrame(w);
  var g=el("div","qgrid2");w.appendChild(g);
  var cards=[];
  for(var n=1;n<=114;n++){
    (function(n){
      var m=qSurahMeta(n),b=el("button","qsc f","");
      b.appendChild(el("div","t","")).appendChild(el("b","",m.ar));
      b.querySelector(".t").appendChild(el("i","",m.en+" \u00B7 "+m.verses+" verses \u00B7 "+m.where));
      b.appendChild(el("div","num",String(n)));
      b.onclick=function(){openSurah(n);};
      b._s=n;cards.push(b);g.appendChild(b);
    })(n);
  }
  inp.oninput=function(){
    var q=inp.value.trim().toLowerCase();
    cards.forEach(function(c){var m=qSurahMeta(c._s);
      var hit=!q||m.ar.indexOf(q)>=0||m.en.toLowerCase().indexOf(q)>=0||String(m.n)===q;
      c.style.display=hit?"":"none";});
  };
  /* 0.9.196: the list always opens on the first surah. A set that keeps a scroll
     offset on its own (RTL scrollers are not all alike) cannot land him in the
     middle of a row. */
  try{g.scrollTop=0;g.scrollLeft=0;}catch(e){}
  if(!A().st.noFocus)cards[0].focus({preventScroll:true});
}
function openSurah(n){
  /* the page is typeset now, so a surah opens the typeset view at the page
     where that surah starts. */
  mshOpen(mshPageOfSurah(n),n);
}

/* ---------- 0.9.169: the section is the book ---------- */
function renderBook(c){
  var w=el("div","qbookwrap"),bk=el("button","qbook f","");
  /* 0.9.174: the real printed cover of the Madinah mushaf, as it is. Nothing of
     ours is drawn on it: the image is the cover, letterboxed on black. */
  var im=document.createElement("img");
  im.className="qbk-cover";im.alt="";im.draggable=false;im.src="quran/cover.png";
  bk.appendChild(im);
  bk.onclick=function(){mshOpen(mshSaved());};
  w.appendChild(bk);
  /* 0.9.208: a phone has no OK key, so the line asks for a tap instead */
  var ph0=document.documentElement.classList.contains("phone");
  w.appendChild(el("div","qbk-line",I18N.lang()==="ar"
    ?(ph0?"\u0661\u0661\u0664 \u0633\u0648\u0631\u0629 \u00b7 \u0627\u0636\u063a\u0637 \u0644\u0644\u0641\u062a\u062d":"\u0661\u0661\u0664 \u0633\u0648\u0631\u0629 \u00b7 \u0627\u0636\u063a\u0637 OK \u0644\u0644\u0641\u062a\u062d")
    :(ph0?"114 surahs \u00b7 tap to open":"114 surahs \u00b7 press OK to open")));
  /* the surah-by-surah reading page stays reachable from here */
  var mb=el("button","qbook2 f","\u0633\u0648\u0631 \u0627\u0644\u0642\u0631\u0622\u0646");
  mb.onclick=function(){Q.open=1;A().render();};
  w.appendChild(mb);
  /* 0.9.255: the radio sits beside the list on the first screen too */
  var rb=el("button","qbook2 qbook3 f","\u0625\u0630\u0627\u0639\u0629 \u0627\u0644\u0642\u0631\u0622\u0646");
  rb.onclick=function(){Q.sub="radio";Q.rsel="all";A().render();};
  w.appendChild(rb);
  c.appendChild(w);
  if(!A().st.noFocus)bk.focus({preventScroll:true});
}
function savedRec(){
  try{var id=localStorage.getItem("mimo_quran_rec");if(!id)return null;
    var m=findMushafRec(String(id));if(m)return m;
    var rs=Q.reciters||[];for(var i=0;i<rs.length;i++)if(String(rs[i].id)===String(id))return rs[i];}catch(e){}
  return null;
}
/* The canvas is transformed as a whole. To put something exactly over the
   visible window we need the canvas transform undone: place it at the window's
   corner in canvas space, then scale it back by 1/k so it draws at 1:1. */
function qCanvasK(){
  var m="";try{m=getComputedStyle(document.body).transform||"";}catch(e){}
  var k=1,ox=0,oy=0;
  if(m.indexOf("matrix(")===0){
    var p=m.slice(7,m.length-1).split(",").map(Number);
    if(p.length===6){k=p[0]||1;ox=p[4]||0;oy=p[5]||0;}
  }
  return {k:k,ox:ox,oy:oy};
}
function qPinOver(w,pad){
  if(!qNarrow())return false;
  var t=qCanvasK(),k=t.k||1,W=window.innerWidth,H=window.innerHeight;
  pad=pad||0;
  w.style.position="fixed";
  w.style.left=Math.round(-t.ox/k+pad)+"px";
  w.style.top=Math.round(-t.oy/k+pad)+"px";
  w.style.right="auto";w.style.bottom="auto";
  w.style.width=Math.round(W-pad*2)+"px";
  w.style.height=Math.round(H-pad*2)+"px";
  w.style.transform="scale("+(1/k)+")";
  w.style.transformOrigin="0 0";
  return true;
}
/* 0.9.178: on a window narrower than the canvas the Quran section lays itself
   out in the window instead of on the 1920 stage: one column, the banner in the
   flow under its own header, and the app bar left uncovered. Nothing outside
   this section is touched, so a TV and a desktop keep the stage layout. */
function qMobileFrame(w){
  if(!qNarrow()||!w)return false;
  var t=qCanvasK(),k=t.k||1,W=window.innerWidth,H=window.innerHeight;
  var bar=96; /* the app bar's height on the stage */
  w.classList.add("qmobile");
  w.style.position="fixed";
  w.style.left=Math.round(-t.ox/k)+"px";
  w.style.top=Math.round(-t.oy/k+bar)+"px";
  w.style.width=Math.round(W)+"px";
  w.style.height=Math.round(H-bar*k)+"px";
  w.style.transform="scale("+(1/k)+")";
  w.style.transformOrigin="0 0";
  return true;
}
function qNarrow(){
  /* the app draws a 1920x1080 canvas. When the window is narrower and the page
     does not shrink it, the canvas is clipped, not scrollable, so a control at
     its start edge cannot be reached. Only then do the two controls the grid
     owns pin themselves to the window. */
  try{var d=document.documentElement;return document.body.getBoundingClientRect().width>(d.clientWidth||window.innerWidth)+1;}catch(e){return false;}
}
/* 0.9.193: on a set the Enter that closes the keyboard can land on the page
   instead of in the field. While the surah list is on screen and the field
   holds text that has not been searched yet, that Enter runs the search and
   goes no further, so it can never activate a surah card instead. */
(function(){
  if(window.__qSearchEnter)return;window.__qSearchEnter=1;
  document.addEventListener("keydown",function(e){
    var k=e.keyCode||e.which;
    if(k!==13&&k!==461)return;
    var i=document.getElementById("q_ayah");
    if(!i)return;
    var v=String(i.value||"");
    if(!v.trim()||mshClean(v)===Q.qdone)return;
    e.preventDefault();e.stopPropagation();
    if(e.stopImmediatePropagation)e.stopImmediatePropagation();
    mshSearchGo(v);
  },true);
})();
function openRecMenu(cb,perAyah){
  var w=el("div","qrecwrap");
  var box=el("div","qrecbox");
  /* 0.9.178: the sheet opens from the Arabic grid too, so its title follows the app language */
  box.appendChild(el("h3","",I18N.t("Reciters")));
  /* 0.9.175: in the mushaf player only reciters that really have per-ayah audio
     are offered, so the name on screen always matches the voice. The others are
     left out rather than silently played as Alafasy. */
  if(perAyah)box.appendChild(el("p","qrecnote",I18N.t("Only reciters with per-ayah audio are listed here.")));
  (perAyah?mushafReciters():(Q.reciters||[])).forEach(function(r){
    var cur=perAyah?Q.recA:Q.rec;
    var b=el("button","qrecrow f"+(cur&&cur.id===r.id?" on":""),r.name||"");
    /* a remote or a keyboard moves the focus, not the scroll: keep the row he
       landed on inside the sheet */
    b.addEventListener("focus",function(){try{b.scrollIntoView({block:"nearest"});}catch(e){}});
    b.onclick=function(){w.parentNode.removeChild(w);cb(r);};
    box.appendChild(b);
  });
  openRecMenu._op=document.activeElement;
  if(qPinOver(w,0)){
    box.className+=" qmob";
    box.style.width=Math.min(760,Math.round((window.innerWidth||390)*0.94))+"px";
    box.style.maxHeight=Math.round((window.innerHeight||640)*0.94)+"px";
  }
  /* the sheet is its own focus ring: up and down walk its rows and go no
     further, so a remote or a keyboard cannot slip out into the page behind */
  w.addEventListener("keydown",function(e){
    var k=e.keyCode,dir=(k===40||e.key==="ArrowDown")?1:((k===38||e.key==="ArrowUp")?-1:0);
    if(!dir)return;
    var rs=[].slice.call(box.querySelectorAll(".qrecrow")),i=rs.indexOf(document.activeElement);
    if(i<0)return;
    e.stopPropagation();e.preventDefault();
    var nx=rs[Math.max(0,Math.min(rs.length-1,i+dir))];
    if(nx){try{nx.focus({preventScroll:true});}catch(err){nx.focus();}}
  },true);
  w.appendChild(box);document.body.appendChild(w);
  /* 0.9.178: on a phone the page is 1920 CSS px wide and the visible area is a
     fraction of it, so a sheet centred on the page can land off the glass. Pin
     it to what is actually on screen, and keep it there when the view turns. */
  /* 0.9.181: the row that is already chosen takes the focus, so the row under
     the outline and the row with the fill are the same row. Before this the
     focus sat on the first row, two rows looked chosen, and OK picked the first. */
  var f=box.querySelector(".qrecrow.on")||box.querySelector(".f");if(f)f.focus({preventScroll:true});
}
/* 0.9.181: a page that fails to build used to leave an empty screen with no
   way to tell what happened. The message, and the line it came from, go on the
   screen so the next report carries the cause instead of a blank frame. */
function quranErr(c,err){
  try{
    var b=el("div","qerr");
    var m=(err&&(err.message||err.name))||String(err||"unknown error");
    var st=String((err&&err.stack)||"").split("\n")[1]||"";
    b.appendChild(el("b","",I18N.t("The page could not be drawn on this device.")));
    b.appendChild(el("div","","\u2022 "+m));
    if(st)b.appendChild(el("div","","\u2022 "+st.trim().slice(0,160)));
    c.appendChild(b);
  }catch(e){}
}
function quranPage(c){
  if(!MSH.open){mshChrome(0);mshStop();}
  /* 0.9.196: no back control on the Quran screens. He asked for a back only to
     leave the page he is reading, and that one lives in the mushaf's own player
     row. On the lists the tab bar is the way out, so the corner belongs to the
     logo again instead of a pill drawn over it. */
  /* 0.9.168: the surah page and the reading page fill the screen on their own;
     the rail stays only for the reciter list and the radio list */
  if(Q.sub!=="radio"&&Q.sub!=="reciters"){
    if(!Q.recA)Q.recA=savedRec();
    if(MSH.open){try{renderMushaf(c);}catch(err){quranErr(c,err);}}
    else if(!Q.open)renderBook(c);
    else renderHome(c);
    if(!Q.loaded&&!Q.err&&!Q.busy)load(function(){if(A().st.tab==="quran")A().render();});
    return;
  }
  var w=el("div","settings quran"),rail=el("div","srail"),pane=el("div","spane");
  rail.appendChild(el("h2","","Quran"));
  /* 0.9.85: the prayer screen opens from here, so the bar keeps seven items. */
  var pb=el("button","ritem f",I18N.t("Prayer times"));
  pb.onclick=function(){A().st.tab="prayer";A().st.view="rows";A().render();};
  rail.appendChild(pb);
  var secs=[["reciters","Reciters"],["radio","Quran radio"]];
  if(Q.sub==="surahs")secs=[["reciters","Reciters"],["radio","Quran radio"]];
  var railBtns=[];
  secs.forEach(function(x){
    var b=el("button","ritem f"+((Q.sub===x[0]||(Q.sub==="surahs"&&x[0]==="reciters"))?" on":""),x[1]);
    b._sec=x[0];
    /* 0.9.30: the pane changes only when this item is chosen (OK or click),
       never because the pointer or the arrow keys passed over it. */
    b.onclick=function(){Q.sub=x[0];Q.rec=null;A().render();};
    railBtns.push(b);rail.appendChild(b);
  });
  rail.appendChild(el("p","ssub","Reciters and radio streams from the mp3quran.net public API. Nothing here is recorded or re-hosted by Mimo."));
  w.appendChild(rail);w.appendChild(pane);c.appendChild(w);
  /* 0.9.178: these two pages are untouched by the grid work. They were never
     removed, only left with a branch that drew the grid instead of them. The
     grid has no entry to them, which is reported, not fixed here. */
  if(Q.sub==="radio")renderRadio(pane);
  else if(Q.sub==="reciters")renderReciters(pane);
  else renderHome(pane);
  if(Q.railFocus){
    for(var ri=0;ri<railBtns.length;ri++){if(railBtns[ri]._sec===Q.railFocus){railBtns[ri].focus({preventScroll:true});break;}}
    Q.railFocus="";
  }
  if(!Q.loaded&&!Q.err&&!Q.busy)load(function(){if(A().st.tab==="quran")A().render();});
}
/* 0.9.176: one back ladder, shared by the remote's back key and by the visible
   back button, so the two can never drift apart. A TV remote that sends 166 or
   the string keys is accepted too. */
function quranBack(){
  if(!A().st||A().st.tab!=="quran")return false;
  /* 0.9.178: an open sheet is the first thing Back closes, and the control that
     opened it takes the focus again. */
  var sheet=document.querySelector(".qrecwrap");
  if(sheet){
    sheet.parentNode.removeChild(sheet);
    var op=openRecMenu._op;openRecMenu._op=null;
    if(op&&op.focus){try{op.focus({preventScroll:true});}catch(e){}}
    return true;
  }
  if(MSH.open){
    if(MSH.zoom){MSH.zoom=0;MSH.pan=0;MSH.panx=0;A().render();return true;}
    return mshafExit();
  }
  /* 0.9.181: Back out of the surah grid goes to the page he was reading, not to
     the cover. A reader who opens the grid to jump and changes his mind expects
     to be back where he was. */
  /* 0.9.196: from the surah list, Back is the cover. It used to jump back into
     the page he was reading, which made the list a dead end of its own. */
  if(Q.open){Q.open=0;A().render();return true;}
  if(Q.sub==="surahs"){backToReciters();return true;}
  if(Q.sub==="radio"||Q.sub==="reciters"){Q.sub="";A().render();return true;}
  return false;
}
function isBackKey(e){
  var k=e.keyCode,key=String(e.key||"");
  return k===Nav.KEY.BACK||k===Nav.KEY.ESC||k===Nav.KEY.BKSP||k===166||k===10009||key==="GoBack"||key==="BrowserBack"||key==="Back";
}
document.addEventListener("keydown",function(e){
  if(!A().st||A().st.tab!=="quran")return;
  if(!isBackKey(e))return;
  if(quranBack()){e.stopPropagation();e.preventDefault();}
},true);
window.Quran={page:quranPage,load:load,openMushaf:mshOpen,mshafOpen:function(){return !!MSH.open;},mshafExit:mshafExit,canBack:quranCanBack,back:quranBack,setSpread:function(v){MSH.spread=v?1:0;MSH.pan=0;MSH.panx=0;A().render();},play:function(s,a){mshPlayAt(s,a);},stop:function(){mshStop();mshLabelRefresh();},state:function(){return {page:MSH.page,spread:MSH.spread,zoom:MSH.zoom,playing:MSH.playing,open:MSH.open};}};
/* 0.9.170: the mushaf view. The printed pages ship with the app as images, so
   nothing here draws a page: the app puts the printed page on the screen and
   gets out of the way. One page fills the height by default, the spread is a
   toggle, and OK zooms to the full width for a closer look. Everything of ours
   (bar, chips, footer) is hidden while the mushaf is open, and the controls
   only appear on a key press, then fade. */
var MSH={open:0,page:0,spread:0,zoom:0,pan:0,t:0,playing:0,audio:null,el:null,blob:null,adv:0,cur:null,notice:"",prev:0,rowI:0};
/* 0.9.181: the page is built from the print itself. The renderer loads with the
   section; if it is not there yet the printed page image is still shown. */
(function(){try{var s=document.createElement("script");s.src="js/quran-print.js";document.head.appendChild(s);}catch(e){}})();
function mshOpen(p,s,a){
  /* 0.9.196: what Back must put back: the surah list if it was on screen,
     the cover if he came straight in (Continue reading, a deep call). */
  MSH.prev=Q.open?1:0;
  MSH.open=1;MSH.page=mshPage(p||mshSaved());MSH.pan=0;MSH.panx=0;Q.open=0;
  /* 0.9.190: a surah that starts partway down a page starts there, not at the
     page's first ayah, which belongs to the surah before it. */
  MSH.start=null;
  if(s){
    var list=mshAyahs(MSH.page),want=+a||0,found=null;
    for(var i=0;i<list.length;i++)if(+list[i][0]===+s){
      if(!found)found=[list[i][0],list[i][1]];
      if(want&&+list[i][1]===want){found=[list[i][0],list[i][1]];break;}
    }
    MSH.start=found;
  }
  A().render();
  if(MSH.start)setTimeout(function(){
    var iw=document.querySelector(".mshimgwrap");
    if(iw&&mshIsPrint(iw)){try{QPrint.mark(iw,MSH.start[0]+":"+MSH.start[1]);}catch(e){}}
  },60);
}
function mshIsPrint(iw){try{return !!(window.QPrint&&iw&&iw.querySelector&&iw.querySelector(".mshpg"));}catch(e){return false;}}
function mshChrome(on){try{document.body.classList[on?"add":"remove"]("msh-on");}catch(e){}}
/* 0.9.196: the one way out of the reading page. Every route in lands here - a
   surah card, Continue reading, a page jump, the reciter sheet, the player -
   and it always puts him on the Quran cover, not on the list he came through. */
function mshafExit(){
  if(!MSH.open)return false;
  var wasList=!!MSH.prev;
  MSH.open=0;MSH.zoom=0;MSH.pan=0;MSH.panx=0;MSH.notice="";
  mshStop();mshChrome(0);Q.open=wasList?1:0;
  A().render();
  return true;
}
/* 0.9.196: the three steps are the cover, the surah list and the page. Back
   walks them down in that order from whatever route he came in by. */
function quranCanBack(){
  if(!A().st||A().st.tab!=="quran")return false;
  if(document.querySelector(".qrecwrap"))return true;
  return !!(MSH.open||Q.open);
}
function mshSaved(){
  try{var v=+localStorage.getItem("mimo_mushaf_page");return (v>=1&&v<=604)?v:1;}catch(e){return 1;}
}
function mshSave(p){try{localStorage.setItem("mimo_mushaf_page",String(p));}catch(e){}}
function mshPage(p){if(p<1)p=1;if(p>604)p=604;return p;}
function mshAr(n){var d="\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669";return String(n).replace(/[0-9]/g,function(c){return d[+c];});}
function mshLabel(n){
  var m=(window.QURAN_MAP||{})[String(n)]||[],s="";
  /* the printed surah name in Arabic, whatever the app language is, so the
     label is one script and one direction */
  if(m[0]){var L=window.SURAHS||[];for(var i=0;i<L.length;i++)if(L[i][0]===m[0]){s=L[i][1];break;}}
  var t=s?s+" \u00b7 ":"";
  return t+mshAr(n);
}
/* 0.9.177: size the page to the box in both directions. Fitted by height alone
   the page was wider than a phone screen and both edges were cut off; sized by
   CSS alone the wrap and the image could differ, which would put the ayah
   marker in the wrong place. The wrap is kept exactly the size of the image. */
function mshFit(iw,im){
  if(!iw||!im||MSH.zoom)return;
  var nw=im.naturalWidth||+(im.getAttribute&&im.getAttribute("data-w"))||0;
  var nh=im.naturalHeight||+(im.getAttribute&&im.getAttribute("data-h"))||0;
  if(!nw||!nh)return;
  /* 0.9.184: the page fits the area above the control strip, not the whole
     screen, so the strip never covers the paper */
  var box=document.querySelector(".mshstage")||document.querySelector(".mshwrap");
  var bw=box?box.clientWidth:0,bh=box?box.clientHeight:0;
  if(MSH.spread)bw=Math.floor(bw/2);
  if(!bw||!bh)return;
  var ar=nw/nh;
  var w=Math.min(bw,bh*ar),h=w/ar;
  im.style.maxWidth="none";im.style.maxHeight="none";
  iw.style.maxWidth="none";iw.style.maxHeight="none";
  im.style.width=w+"px";im.style.height=h+"px";
  iw.style.width=w+"px";iw.style.height=h+"px";
  var pg=iw.parentNode;if(pg&&pg.classList&&pg.classList.contains("mshpage")){pg.style.width=w+"px";pg.style.height=h+"px";}
}
function mshImg(n,cls){
  if(window.QPrint){try{var d=QPrint.pageEl(n);d.className=cls;return d;}catch(e){}}
  var i=document.createElement("img");
  i.className=cls;
  i.alt="";
  i.draggable=false;
  i.onload=function(){try{mshFit(i.parentNode,i);}catch(e){}};
  /* 0.9.196: the package's own scans first (WebP, then JPEG), the data tag
     only as the fallback, so a page that is bundled opens without the network */
  var srcs=["quran/pages/"+n+".webp","quran/pages/"+n+".jpg"];
  var rem=(window.APP_CONFIG&&APP_CONFIG.quranBase)||"";
  if(rem)srcs.push(rem+"pages/"+n+".jpg");
  var k=0;
  i.onerror=function(){if(k<srcs.length){i.src=srcs[k++];return;}mshFail(n);};
  i.src=srcs[k++];
  return i;
}
function mshFail(n){
  var sp=document.querySelector(".mshcol");
  if(!sp||sp.getAttribute("data-failed"))return;
  sp.setAttribute("data-failed","1");
  sp.innerHTML="";
  var b=el("div","msherr");
  b.appendChild(el("div","msherrh","\u062a\u0639\u0630\u0651\u0631 \u0639\u0631\u0636 \u0627\u0644\u0635\u0641\u062d\u0629"));
  b.appendChild(el("div","msherrp","Page "+n+" could not be drawn on this device. The page image did not decode, so the screen says so instead of showing a blank page."));
  sp.appendChild(b);
}
function mshChips(){return [].slice.call(document.querySelectorAll(".mshctop .cb"));}
function mshChipFocus(i){
  var c=mshChips();if(!c.length)return;
  var x=c[Math.max(0,Math.min(c.length-1,i))];
  try{x.focus({preventScroll:true});}catch(e){try{x.focus();}catch(e2){}}
  MSH.rowI=c.indexOf(x);mshCtlShow();
}
function mshCtl(){
  MSH.ctlT=Date.now();
  var b=document.querySelector(".mshctl"),w=document.querySelector(".mshwrap");
  if(!b)return;
  b.classList.add("on");if(w)w.classList.add("ctl-on");
  clearTimeout(MSH.t);
  MSH.t=setTimeout(function(){
    var x=document.querySelector(".mshctl"),y=document.querySelector(".mshwrap");
    if(x)x.classList.remove("on");if(y)y.classList.remove("ctl-on");
  },3500);
}
/* 0.9.176: pan in both directions, clamped to the page, with a position bar.
   Before this the page could only move down, and only from the centre. */
function mshBounds(){
  var c=document.querySelector(".mshcol"),w=document.querySelector(".mshwrap");
  if(!c||!w)return null;
  /* the page is scaled by a transform, so its box is read from the rendered
     rect as well as the layout size, and the larger wins on each axis */
  var im=c.querySelector(".mshim")||document.querySelector(".mshim"),r=im?im.getBoundingClientRect():null;
  var cw=Math.max(c.offsetWidth,r?r.width:0),ch=Math.max(c.offsetHeight,r?r.height:0);
  return {c:c,w:w,cw:cw,ch:ch,mx:Math.max(0,Math.round(cw-w.clientWidth)),my:Math.max(0,Math.round(ch-w.clientHeight))};
}
/* 0.9.188: the bar behaves like the movie player's: it comes up on input, takes
   focus on play, and goes away five seconds later while the recitation runs. */
var MSH_CTL={t:0,vis:0,scrub:0,frac:0};
window.MSH_CTL=MSH_CTL;
function mshCtlShow(){
  var g=document.querySelector(".mshcgrad"),t=document.querySelector(".mshctop"),b=document.querySelector(".mshcbot");
  if(!g)return;
  MSH_CTL.vis=1;g.classList.add("on");if(t)t.classList.add("on");if(b)b.style.opacity="1";
  clearTimeout(MSH_CTL.t);
  MSH_CTL.t=setTimeout(mshCtlHide,5000);
}
function mshCtlHide(){
  /* the bar stays only while the seek cursor has focus, as in the movie player */
  var onSeek=document.activeElement&&document.activeElement.classList&&document.activeElement.classList.contains("mshcseek");
  if(MSH_CTL.scrub&&onSeek)return;
  /* 0.9.198: and it stays while the focus is in the row of controls, or the ring
     would fade out from under the finger that just put it there */
  var fa=document.activeElement;
  if(fa&&fa.closest&&fa.closest(".mshctop"))return;
  MSH_CTL.scrub=0;
  MSH_CTL.vis=0;
  var g=document.querySelector(".mshcgrad"),t=document.querySelector(".mshctop"),b=document.querySelector(".mshcbot");
  if(g)g.classList.remove("on");if(t)t.classList.remove("on");if(b)b.style.opacity="0";
}
function mshSeekBy(sec){
  var a=MSH.audio;if(!a)return;
  try{a.currentTime=Math.max(0,Math.min((a.duration||0)-0.3,(a.currentTime||0)+sec));}catch(e){}
  mshProg();
}
/* the seek bar walks the surah: a fraction of the surah picks the ayah and the
   offset inside it, exactly what the progress line already shows */
function mshSeekCommit(){
  /* the line is the ayah, so a seek moves inside the ayah that is playing */
  var a=MSH.audio;
  if(!a||!a.duration||!isFinite(a.duration))return;
  try{a.currentTime=Math.max(0,Math.min(a.duration-0.2,MSH_CTL.frac*a.duration));}catch(e){}
  MSH_CTL.scrub=0;
  mshProg();
}
function mshSeekStep(dir){
  MSH_CTL.scrub=1;
  MSH_CTL.frac=Math.max(0,Math.min(1,(MSH_CTL.frac||0)+dir*0.02));
  var fl=document.querySelector(".mshcfill"),kn=document.querySelector(".mshcknob");
  if(fl)fl.style.width=(MSH_CTL.frac*100).toFixed(1)+"%";
  if(kn)kn.style.left=(MSH_CTL.frac*100).toFixed(1)+"%";
  mshCtlShow();
}
function mshPageOfAyah(s,a){
  var A2=window.QURAN_AYAHS||{};
  for(var p=1;p<=604;p++){
    var segs=A2[String(p)]||[];
    for(var i=0;i<segs.length;i++)if(+segs[i][0]===+s&&+a>=+segs[i][1]&&+a<=+segs[i][2])return p;
  }
  return 0;
}
/* 0.9.190: every mark is an inline SVG path, the same construction the movie
   player uses for its own skip buttons. Border-only and pseudo-element shapes
   came out blank on his engine; SVG paths draw there. */
function mshSvg(inner,size){
  var ns="http://www.w3.org/2000/svg";
  var sv=document.createElementNS(ns,"svg");
  sv.setAttribute("viewBox","0 0 24 24");
  sv.setAttribute("width",String(size||26));
  sv.setAttribute("height",String(size||26));
  sv.setAttribute("fill","currentColor");
  sv.setAttribute("aria-hidden","true");
  sv.innerHTML=inner;
  return sv;
}
var MK={
  back:'<path d="M15 4.6L7.6 12 15 19.4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  play:'<path d="M8 4.8l12 7.2-12 7.2z"/>',
  pause:'<path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z"/>',
  book:'<path d="M3 6.4l8-2.2v13.6l-8 2.2zM21 6.4l-8-2.2v13.6l8 2.2z"/>',
  page:'<path d="M6.5 3.5h11v17h-11z"/>',
  zoom:'<path d="M4 9V4h5v2.2H6.2V9zM20 9V4h-5v2.2h2.8V9zM4 15v5h5v-2.2H6.2V15zM20 15v5h-5v-2.2h2.8V15zM8.5 10.9h7v2.2h-7z"/>',
  reciter:'<path d="M12 4.2a3.6 3.6 0 110 7.2 3.6 3.6 0 010-7.2zM4.6 20c1.4-3.6 4-5.4 7.4-5.4s6 1.8 7.4 5.4z"/>',
  prevAyah:'<path d="M6.5 5h2.2v14H6.5zM18.5 5.2L9.4 12l9.1 6.8z"/>',
  nextAyah:'<path d="M15.3 5h2.2v14h-2.2zM5.5 5.2L14.6 12l-9.1 6.8z"/>',
  rw:'<path d="M12 5.2V2.4L7.2 6.6 12 10.8V8a6 6 0 11-6 6H3.8A8.2 8.2 0 1012 5.2z"/>',
  ff:'<path d="M12 5.2V2.4l4.8 4.2L12 10.8V8a6 6 0 106 6h2.2A8.2 8.2 0 1112 5.2z"/>'
};
/* 0.9.193: one field, and it refuses anything it cannot read exactly. Every
   silent fallback is gone: a name that matches two surahs is refused and both
   are named, a page that does not hold the ayah is refused, and nothing ever
   opens the last-read page as a guess. The raw string, what it became, and the
   page chosen go to the console as one line, so a wrong landing can be traced
   from a set that is not in front of me. */
function mshClean(t){
  return String(t==null?"":t)
    /* bidi and zero-width marks a TV keyboard can leave inside the string */
    .replace(/[\u200B-\u200F\u061C\u202A-\u202E\u2066-\u2069\uFEFF]/g,"")
    /* every kind of space, including the non-breaking one */
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g," ")
    .replace(/[\u0660-\u0669]/g,function(c){return String(c.charCodeAt(0)-0x0660);})
    .replace(/[\u06F0-\u06F9]/g,function(c){return String(c.charCodeAt(0)-0x06F0);})
    .replace(/\s+/g," ").trim();
}
function mshBare(t){
  return mshClean(t).replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g,"")
    .replace(/[\u0623\u0625\u0622\u0671]/g,"\u0627")
    .replace(/\u0649/g,"\u064A").replace(/\u0629/g,"\u0647")
    .replace(/[\u0621\u0651]/g,"").replace(/[^\u0600-\u06FFA-Za-z0-9]/g,"");
}
/* every surah whose Arabic or English name is this text, or begins with it */
function mshSuraMatches(t){
  var want=mshBare(t),out={exact:[],pre:[]};
  if(!want)return out;
  var L=window.SURAHS||[];
  for(var i=0;i<L.length;i++){
    var nm=mshBare(L[i][1]||""),en=mshBare(L[i][2]||"");
    if(nm===want||en===want){out.exact.push(+L[i][0]);continue;}
    if(want.length>=3&&((nm&&nm.indexOf(want)===0)||(en&&en.indexOf(want)===0)))out.pre.push(+L[i][0]);
  }
  return out;
}
function mshSuraAyahCount(s){
  var A2=window.QURAN_AYAHS||{},mx=0;
  for(var p=1;p<=604;p++){
    var segs=A2[String(p)]||[];
    for(var i=0;i<segs.length;i++)if(+segs[i][0]===+s&&+segs[i][2]>mx)mx=+segs[i][2];
  }
  return mx;
}
function mshPageHas(p,s,a){
  var segs=((window.QURAN_AYAHS||{})[String(p)]||[]);
  for(var i=0;i<segs.length;i++)if(+segs[i][0]===+s&&+a>=+segs[i][1]&&+a<=+segs[i][2])return true;
  return false;
}
function mshTrace(o){try{console.log("[quran-search] "+JSON.stringify(o));}catch(e){}}
function mshSearchGo(raw){
  var orig=String(raw==null?"":raw);
  var t=mshClean(orig);
  var tr={raw:orig,norm:t,s:0,a:0,page:0,act:""};
  var say=function(m,act){
    tr.act=act||"refuse";mshTrace(tr);
    Q.qref=orig;Q.qmsg=m;A().render();
  };
  if(!t){say("\u0627\u0643\u062a\u0628 \u0631\u0642\u0645 \u0627\u0644\u0633\u0648\u0631\u0629 \u0623\u0648 \u0627\u0644\u0622\u064a\u0629\u060c \u0645\u062b\u0644 \u0661\u0666:\u0661","empty");return;}
  if(!(window.QURAN_AYAHS&&window.SURAHS)){say("\u0628\u064a\u0627\u0646\u0627\u062a \u0627\u0644\u0642\u0631\u0622\u0646 \u0644\u0645 \u062a\u062d\u0645\u0644 \u0628\u0639\u062f\u061b \u0623\u0639\u062f \u0641\u062a\u062d \u0627\u0644\u0642\u0631\u0622\u0646","nodata");return;}
  /* the separator between surah and ayah, whatever the keyboard sent */
  var SEP="[:\\uFF1A\\u2236\\u061B\\u060C\\u066C\\uFF0C\\uFF0E.\\/\\u2013\\u2014]";
  var s=0,a=0;
  var SEPN="[\\s:\\uFF1A\\u2236\\u061B\\u060C\\u066C\\uFF0C\\uFF0E.\\/\\u2013\\u2014]";
  var m=new RegExp("^(\\d{1,3})\\s*"+SEPN+"\\s*(\\d{1,3})$").exec(t);
  if(m){s=+m[1];a=+m[2];}
  else if(/^\d{1,3}$/.test(t)){s=+t;}
  else {
    /* a name, or a name followed by an ayah: "\u0627\u0644\u062d\u062c" or "\u0627\u0644\u062d\u062c:5" */
    var nm=t,ay=0;
    var m2=new RegExp("^(.*\\S)\\s*"+SEP+"\\s*(\\d{1,3})$").exec(t);
    if(m2){nm=m2[1];ay=+m2[2];}
    var hit=mshSuraMatches(nm);
    if(hit.exact.length===1){s=hit.exact[0];a=ay;}
    else if(!hit.exact.length&&hit.pre.length===1){s=hit.pre[0];a=ay;}
    else if(hit.exact.length>1||hit.pre.length>1){
      var many=(hit.exact.length>1?hit.exact:hit.pre);
      var names=many.slice(0,3).map(function(n){return mshSuraName(n)+" ("+mshAr(n)+")";}).join("\u060C ");
      say("\u0627\u0644\u0627\u0633\u0645 "+nm+" \u064a\u0637\u0627\u0628\u0642 \u0623\u0643\u062b\u0631 \u0645\u0646 \u0633\u0648\u0631\u0629: "+names,"ambiguous");
      return;
    }
    else {say("\u0644\u0645 \u0623\u062c\u062f \u0633\u0648\u0631\u0629 \u0628\u0647\u0630\u0627 \u0627\u0644\u0627\u0633\u0645: "+orig,"noname");return;}
  }
  tr.s=s;tr.a=a;
  if(s<1||s>114){say("\u0627\u0644\u0633\u0648\u0631\u0629 "+mshAr(s)+" \u063a\u064a\u0631 \u0645\u0648\u062c\u0648\u062f\u0629\u061b \u0627\u0644\u0642\u0631\u0622\u0646 \u0661\u0661\u0664 \u0633\u0648\u0631\u0629","bad-surah");return;}
  var cnt=mshSuraAyahCount(s);
  if(a&&(a<1||a>cnt)){
    say("\u0627\u0644\u0622\u064a\u0629 "+mshAr(a)+" \u063a\u064a\u0631 \u0645\u0648\u062c\u0648\u062f\u0629 \u0641\u064a "+mshSuraName(s)+"\u061b \u0639\u062f\u062f \u0622\u064a\u0627\u062a\u0647\u0627 "+mshAr(cnt),"bad-ayah");
    return;
  }
  var page=a?mshPageOfAyah(s,a):mshPageOfSurah(s);
  tr.page=page;
  /* the page must hold this ayah, or the search refuses instead of opening
     something that happens to be nearby */
  var ok=page&&(a?mshPageHas(page,s,a):mshPageHas(page,s,1));
  if(!ok){say("\u0644\u0645 \u0623\u062c\u062f \u0635\u0641\u062d\u0629 \u062a\u062d\u0645\u0644 \u0647\u0630\u0647 \u0627\u0644\u0622\u064a\u0629","no-page");return;}
  tr.act="open";mshTrace(tr);
  Q.qref="";Q.qmsg="";Q.qdone=t;
  mshOpen(page,s,a||1);
}
function mshFmt(v){v=Math.max(0,Math.round(v||0));return Math.floor(v/60)+":"+("0"+(v%60)).slice(-2);}
/* 0.9.184: while the page is zoomed the strip says what the app thinks it is
   doing, so a photograph of the screen answers whether the zoom happened and
   whether there is room to move on each axis. */
/* 0.9.249: this used to draw a line of numbers over the page while the mushaf was
   zoomed. He asked for it out: nothing is drawn, and an element an older render left
   behind is removed. This is the only change kept from the spread work that broke the
   two-page view; the rest of that work is withdrawn. */
function mshDbg(){
  try{
    var w=document.querySelector(".mshwrap");if(!w)return;
    var d=w.querySelector(".mshdbg");
    if(d&&d.parentNode)d.parentNode.removeChild(d);
  }catch(e){}
}
/* 0.9.184: a held arrow moves the page continuously instead of jumping once per
   press; the clamp is still the rendered edge on each axis. */
var MSH_PAN={raf:0,dx:0,dy:0,t:0};
function mshPanStart(dx,dy){
  MSH_PAN.dx=dx;MSH_PAN.dy=dy;MSH_PAN.t=Date.now();
  if(MSH_PAN.raf)return;
  var last=0;
  function step(ts){
    if(!MSH_PAN.dx&&!MSH_PAN.dy){MSH_PAN.raf=0;return;}
    /* a held key repeats keydown, which refreshes the clock; if the repeats stop
       and no keyup ever arrives, the movement stops by itself */
    if(Date.now()-MSH_PAN.t>1200){MSH_PAN.dx=0;MSH_PAN.dy=0;MSH_PAN.raf=0;return;}
    var dt=last?Math.min(0.05,(ts-last)/1000):0.016;last=ts;
    mshPanTo(MSH.panx+MSH_PAN.dx*dt,MSH.pan+MSH_PAN.dy*dt);
    MSH_PAN.raf=requestAnimationFrame(step);
  }
  MSH_PAN.raf=requestAnimationFrame(step);
}
function mshPanStop(){
  MSH_PAN.dx=0;MSH_PAN.dy=0;
  if(MSH_PAN.raf){cancelAnimationFrame(MSH_PAN.raf);MSH_PAN.raf=0;}
}
function mshPanTo(x,y){
  var b=mshBounds();if(!b)return;
  MSH.panx=Math.max(0,Math.min(b.mx,Math.round(x||0)));
  MSH.pan=Math.max(0,Math.min(b.my,Math.round(y||0)));
  b.c.style.transform="translate("+(-MSH.panx)+"px,"+(-MSH.pan)+"px)";
  var ind=document.querySelector(".mshind");
  if(ind){
    ind.classList.toggle("on",!!MSH.zoom);
    var th=ind.querySelector("i");
    if(th){
      var hh=Math.max(0,ind.clientHeight),frac=b.my?Math.min(1,(b.w.clientHeight)/(b.c.offsetHeight)):1;
      th.style.height=Math.max(28,Math.round(hh*frac))+"px";
      th.style.top=Math.round((hh-th.offsetHeight)*(b.my?MSH.pan/b.my:0))+"px";
    }
  }
  mshDbg();
}
function mshPan(v){mshPanTo(MSH.panx||0,v);}
function mshSet(kind,v){
  if(kind==="zoom"){MSH.zoom=(v||0)%3;MSH.pan=0;MSH.panx=0;}
  else if(kind==="spread"){MSH.spread=v?1:0;MSH.pan=0;MSH.panx=0;}
  A().render();
}
/* 0.9.170: per-ayah recitation. The audio is streamed from Quran Foundation
   (verses.quran.com), one file per ayah. Nothing is downloaded into the app and
   nothing is drawn on the page.
   0.9.175: the url is no longer built from one hardcoded name. Every recitation
   has its own per-ayah path; it is resolved once from the recitations API,
   cached, and the url is still built locally after that. A reciter with no
   per-ayah audio falls back to Alafasy and says so. */
var MSH_TPL_DEFAULT="https://verses.quran.com/Alafasy/mp3/%s.mp3";
var MSH_TPL=MSH_TPL_DEFAULT,MSH_TPLFOR="";
/* 0.9.177: every entry needs ALL of its words to match, so three different men
   called الرفاعي cannot all play هاني, and الشريمي is not الشريم. */
var RECPAIRS=[
  {all:["\u0647\u0627\u0646\u064A","\u0627\u0644\u0631\u0641\u0627\u0639\u064A"],id:5},
  {all:["\u0627\u0644\u0639\u0641\u0627\u0633\u064A"],id:7},
  {all:["\u0639\u0628\u062F\u0627\u0644\u0628\u0627\u0633\u0637"],id:2},
  {all:["\u0627\u0644\u062D\u0635\u0631\u064A"],id:6},
  {all:["\u0627\u0644\u0645\u0646\u0634\u0627\u0648\u064A"],id:8},
  {all:["\u0627\u0644\u0634\u0631\u064A\u0645"],id:10},
  {all:["\u0627\u0644\u0637\u0628\u0644\u0627\u0648\u064A"],id:11},
  {all:["\u0627\u0644\u0634\u0627\u0637\u0631\u064A"],id:4},
  {all:["\u0627\u0644\u0633\u062F\u064A\u0633"],id:3}
];
/* 0.9.196: everyayah.com as a second per-ayah source. Quran Foundation carries
   ten reciters; everyayah carries far more, at one fixed path per folder:
   https://everyayah.com/data/<folder>/<surah 3><ayah 3>.mp3. These are the
   reciters that exist there, one row per recording, with the styles that a
   reciter actually has as their own rows. qf is the Quran Foundation id when
   one exists, so that source is tried first and gives the exact path it knows.
   Nothing here is a guess about a voice: every folder was matched to a reciter
   by name, and a row that stops answering says so instead of playing someone
   else. */
var EARECS=[
  {ea:"Abdul_Basit_Murattal_192kbps",n:"عبد الباسط عبد الصمد — مرتل",s:"مرتل",qf:2},
  {ea:"Abdul_Basit_Mujawwad_128kbps",n:"عبد الباسط عبد الصمد — مجوّد",s:"مجوّد",qf:2},
  {ea:"Abdullaah_3awwaad_Al-Juhaynee_128kbps",n:"عبد الله عواد الجهني",s:"",qf:0},
  {ea:"Abdullah_Basfar_192kbps",n:"عبد الله بصفر",s:"",qf:0},
  {ea:"Abdullah_Matroud_128kbps",n:"عبد الله المطرود",s:"",qf:0},
  {ea:"Abdurrahmaan_As-Sudais_192kbps",n:"عبد الرحمن السديس",s:"",qf:3},
  {ea:"Abu_Bakr_Ash-Shaatree_128kbps",n:"أبو بكر الشاطري",s:"",qf:4},
  {ea:"Ahmed_Neana_128kbps",n:"أحمد نعينع",s:"",qf:0},
  {ea:"Ahmed_ibn_Ali_al-Ajamy_128kbps_ketaballah.net",n:"أحمد بن علي العجمي",s:"",qf:0},
  {ea:"Akram_AlAlaqimy_128kbps",n:"أكرم العلاقمي",s:"",qf:0},
  {ea:"Alafasy_128kbps",n:"مشاري العفاسي",s:"",qf:7},
  {ea:"Ali_Hajjaj_AlSuesy_128kbps",n:"علي حجاج السويسي",s:"",qf:0},
  {ea:"Ali_Jaber_64kbps",n:"علي جابر",s:"",qf:0},
  {ea:"Ayman_Sowaid_64kbps",n:"أيمن سويد",s:"",qf:0},
  {ea:"Fares_Abbad_64kbps",n:"فارس عباد",s:"",qf:0},
  {ea:"Ghamadi_40kbps",n:"سعد الغامدي",s:"",qf:0},
  {ea:"Hani_Rifai_192kbps",n:"هاني الرفاعي",s:"",qf:5},
  {ea:"Hudhaify_128kbps",n:"علي الحذيفي",s:"",qf:0},
  {ea:"Husary_128kbps",n:"محمود خليل الحصري — مرتل",s:"مرتل",qf:6},
  {ea:"Husary_Mujawwad_64kbps",n:"محمود خليل الحصري — مجوّد",s:"مجوّد",qf:6},
  {ea:"Husary_Muallim_128kbps",n:"محمود خليل الحصري — معلّم",s:"معلّم",qf:6},
  {ea:"Ibrahim_Akhdar_32kbps",n:"إبراهيم الأخضر",s:"",qf:0},
  {ea:"Karim_Mansoori_40kbps",n:"كريم منصوري",s:"",qf:0},
  {ea:"Khaalid_Abdullaah_al-Qahtaanee_192kbps",n:"خالد القحطاني",s:"",qf:0},
  {ea:"Maher_AlMuaiqly_64kbps",n:"ماهر المعيقلي",s:"",qf:0},
  {ea:"Minshawy_Murattal_128kbps",n:"محمد صديق المنشاوي — مرتل",s:"مرتل",qf:9},
  {ea:"Minshawy_Mujawwad_192kbps",n:"محمد صديق المنشاوي — مجوّد",s:"مجوّد",qf:9},
  {ea:"Minshawy_Teacher_128kbps",n:"محمد صديق المنشاوي — معلّم",s:"معلّم",qf:9},
  {ea:"Mohammad_al_Tablaway_128kbps",n:"محمد الطبلاوي",s:"",qf:11},
  {ea:"Muhammad_AbdulKareem_128kbps",n:"محمد عبد الكريم",s:"",qf:0},
  {ea:"Muhammad_Ayyoub_128kbps",n:"محمد أيوب",s:"",qf:0},
  {ea:"Muhammad_Jibreel_128kbps",n:"محمد جبريل",s:"",qf:0},
  {ea:"Muhsin_Al_Qasim_192kbps",n:"محسن القاسم",s:"",qf:0},
  {ea:"Mustafa_Ismail_48kbps",n:"مصطفى إسماعيل",s:"",qf:0},
  {ea:"Nabil_Rifa3i_48kbps",n:"نبيل الرفاعي",s:"",qf:0},
  {ea:"Nasser_Alqatami_128kbps",n:"ناصر القطامي",s:"",qf:0},
  {ea:"Parhizgar_48kbps",n:"پرهیزگار",s:"",qf:0},
  {ea:"Sahl_Yassin_128kbps",n:"سهل ياسين",s:"",qf:0},
  {ea:"Salaah_AbdulRahman_Bukhatir_128kbps",n:"صلاح بوخاطر",s:"",qf:0},
  {ea:"Salah_Al_Budair_128kbps",n:"صلاح البدير",s:"",qf:0},
  {ea:"Saood_ash-Shuraym_128kbps",n:"سعود الشريم",s:"",qf:10},
  {ea:"Yaser_Salamah_128kbps",n:"ياسر سلامة",s:"",qf:0},
  {ea:"Yasser_Ad-Dussary_128kbps",n:"ياسر الدوسري",s:"",qf:97},
  {ea:"aziz_alili_128kbps",n:"عزيز العليلي",s:"",qf:0},
  {ea:"khalefa_al_tunaiji_64kbps",n:"خليفة الطنيجي",s:"",qf:161},
  {ea:"mahmoud_ali_al_banna_32kbps",n:"محمود علي البنا",s:"",qf:0}
];
function mushafReciters(){
  var out=[],i,x;
  for(i=0;i<EARECS.length;i++){
    x=EARECS[i];
    out.push({id:"ea:"+x.ea,name:x.n,ea:x.ea,qf:x.qf,style:x.s,kind:"ea"});
  }
  return out;
}
function findMushafRec(id){
  var l=mushafReciters(),i;
  for(i=0;i<l.length;i++)if(l[i].id===id)return l[i];
  return null;
}
/* which per-ayah source a reciter has, in the order they are tried */
function recSource(r){
  if(!r)return null;
  if(r.ea)return {ea:r.ea,qf:r.qf||0};
  var id=mshRecId(r.name);
  if(id)return {qf:id};
  return null;
}
function mshNorm(s){return String(s||"").replace(/[\u064B-\u0652\u0670\u0640]/g,"").replace(/[\u0623\u0625\u0622]/g,"\u0627").replace(/\u0649/g,"\u064A").replace(/\u0629/g,"\u0647").replace(/[^\u0621-\u064A0-9a-zA-Z]/g,"");}
/* 0.9.177: match whole words, not substrings. Substring matching turned
   "خالد الشريمي" into "سعود الشريم" and played the wrong reader. */
function mshRecId(name){
  var toks=String(name||"").replace(/[\u064B-\u0652\u0670\u0640]/g,"").split(/[^\u0621-\u064A0-9a-zA-Z]+/),seen={};
  for(var t=0;t<toks.length;t++){var w=mshNorm(toks[t]);if(w)seen[w]=1;}
  for(var i=0;i<RECPAIRS.length;i++){
    var all=RECPAIRS[i].all,ok=1;
    for(var k=0;k<all.length;k++)if(!seen[mshNorm(all[k])]){ok=0;break;}
    if(ok)return RECPAIRS[i].id;
  }
  return 0;
}
function mshTplCache(){try{return JSON.parse(localStorage.getItem("mimo.rec.tpl.v1")||"{}")||{};}catch(e){return {};}}
function mshTplSave(k,t){try{var c=mshTplCache();c[k]=t;localStorage.setItem("mimo.rec.tpl.v1",JSON.stringify(c));}catch(e){}}
function mshTplFromUrl(u){
  u=String(u||"");if(!u)return "";
  if(u.indexOf("//")===0)u="https:"+u;else if(!/^https?:/i.test(u))u="https://verses.quran.com/"+u.replace(/^\/+/,"");
  return u.replace(/\d{6}\.mp3(\?.*)?$/i,"%s.mp3");
}
/* 0.9.196: the order is Quran Foundation id, then everyayah folder, then
   nothing at all. Nothing is ever played as another reciter: an empty template
   means the player says it cannot follow the page for this voice. */
function mshTplFor(r,cb){
  var key=String((r&&r.id!=null)?("i"+r.id):("n"+mshNorm(r&&r.name)));
  if(MSH_TPLFOR===key){cb(MSH_TPL);return;}
  var c=mshTplCache();
  if(c.hasOwnProperty(key)){MSH_TPL=c[key]||"";MSH_TPLFOR=key;cb(MSH_TPL);return;}
  var src=recSource(r);
  if(!src){MSH_TPL="";MSH_TPLFOR=key;cb("");return;}
  var eaTpl=src.ea?("https://everyayah.com/data/"+src.ea+"/%s.mp3"):"";
  if(!src.qf){
    if(!eaTpl){MSH_TPL="";MSH_TPLFOR=key;cb("");return;}
    mshTplSave(key,eaTpl);MSH_TPL=eaTpl;MSH_TPLFOR=key;cb(eaTpl);return;
  }
  fetch("https://api.quran.com/api/v4/recitations/"+src.qf+"/by_ayah/1:1").then(function(x){return x.json();}).then(function(j){
    var u=(j&&j.audio_files&&j.audio_files[0]&&j.audio_files[0].url)||"",t=mshTplFromUrl(u);
    if(!t)t=eaTpl;
    if(!t){MSH_TPL="";MSH_TPLFOR=key;cb("");return;}
    mshTplSave(key,t);MSH_TPL=t;MSH_TPLFOR=key;cb(t);
  }).catch(function(){
    if(eaTpl){mshTplSave(key,eaTpl);MSH_TPL=eaTpl;MSH_TPLFOR=key;cb(eaTpl);return;}
    MSH_TPL="";MSH_TPLFOR=key;cb("");
  });
}
/* Picking a reciter in the mushaf viewer switches the ayah already playing, not
   only the next one. */
function mshPickReciter(r){
  /* 0.9.185: the bytes of the previous reciter are dropped, so the next ayah is
     fetched from the new reciter's own path */
  mshBlobDrop();
  Q.recA=r;
  try{localStorage.setItem("mimo_quran_rec",String(r&&r.id));}catch(e){}
  mshTplFor(r,function(t){
    if(MSH.playing&&MSH.cur)mshPlayAt(MSH.cur[0],MSH.cur[1]);
    else A().render();
    if(!t)setTimeout(function(){mshSay("\u0644\u0627 \u062A\u0644\u0627\u0648\u0629 \u0645\u0642\u0637\u0639\u0627\u062A \u0644\u0647\u0630\u0627 \u0627\u0644\u0642\u0627\u0631\u0626");},500);
  });
}
function mshAyahs(n){
  var segs=(window.QURAN_AYAHS||{})[String(n)]||[],out=[];
  for(var i=0;i<segs.length;i++)for(var a=segs[i][1];a<=segs[i][2];a++)out.push([segs[i][0],a]);
  return out;
}
function mshPad3(v){v=String(v);while(v.length<3)v="0"+v;return v;}
function mshUrl(s,a){
  /* an empty template means this reciter has no per-ayah audio at all: no url,
     so the player says so rather than playing a different voice */
  if(!MSH_TPL)return "";
  return MSH_TPL.replace("%s",mshPad3(s)+mshPad3(a));
}
function mshSay(t){
  var lab=document.querySelector(".mshlab");
  if(lab)lab.textContent=t;
}
function mshAyahSaved(){
  try{var v=localStorage.getItem("mimo_quran_ayah")||"";var m=/^(\d+):(\d+)$/.exec(v);
    return m?[+m[1],+m[2]]:null;}catch(e){return null;}
}
function mshAyahSave(s,a){try{localStorage.setItem("mimo_quran_ayah",s+":"+a);}catch(e){}}
function mshPlayFail(msg){
  MSH.playing=0;MSH.paused=0;MSH.notice=msg||"";
  if(MSH.audio){try{MSH.audio.onended=null;MSH.audio.pause();}catch(e){}MSH.audio=null;}
  mshSay(msg);mshPlayLabel();mshProg();
}
function mshPlayLabel(){
  var b=document.querySelector(".mshcbot .qplay");
  if(!b)return;
  /* the player's own two marks: a triangle while stopped or paused, two bars while it plays */
  b.className="cb ic f qplay"+(MSH.playing&&!MSH.paused?" playing":"");
  var sv=b.querySelector("svg");
  if(sv)sv.innerHTML=(MSH.playing&&!MSH.paused)?MK.pause:MK.play;
  b.setAttribute("aria-label",!MSH.playing?"\u062a\u0634\u063a\u064a\u0644":(MSH.paused?"\u0645\u062a\u0627\u0628\u0639\u0629":"\u0625\u064a\u0642\u0627\u0641 \u0645\u0624\u0642\u062a"));
}
/* 0.9.182: how far into the surah the recitation is. The count comes from the
   page table we already ship (QURAN_AYAHS), not from a new file. */
var MSH_SURA_N={};
function mshSuraCount(s){
  if(MSH_SURA_N[s])return MSH_SURA_N[s];
  var q=window.QURAN_AYAHS||{},n=0,k,i,segs;
  for(k in q){if(!q.hasOwnProperty(k))continue;segs=q[k]||[];
    for(i=0;i<segs.length;i++)if(segs[i][0]===s&&segs[i][2]>n)n=segs[i][2];}
  MSH_SURA_N[s]=n;return n;
}
/* seek by ayah: one step inside the page, and across the page edge it turns the page */
function mshJump(d){
  if(!MSH.cur)return;
  var list=mshAyahs(MSH.page),i=-1,j,t;
  for(j=0;j<list.length;j++)if(list[j][0]===MSH.cur[0]&&list[j][1]===MSH.cur[1]){i=j;break;}
  if(i<0)return;
  t=i+d;
  if(t>=0&&t<list.length){mshPlayAt(list[t][0],list[t][1],1);return;}
  mshTurn(d>0?1:-1);
}
function mshProg(){
  /* 0.9.189: the line is the movie player's seek bar now, not the old strip's */
  var fill=document.querySelector(".mshcfill"),box=fill?fill.parentNode:null;
  if(!fill)return;
  var a=MSH.audio,d=0,t=0;
  if(a&&!MSH.paused){t=a.duration||0;d=a.currentTime||0;}
  else if(a){t=a.duration||0;d=a.currentTime||0;}
  /* 0.9.190: the line and the clock are the ayah that is playing, so the two
     always agree. The surah position lives in the label, not in the bar. */
  var pc=t>0?Math.max(0,Math.min(100,d/t*100)):0;
  if(MSH.cur&&box)box.setAttribute("data-ayah",MSH.cur[1]+"/"+mshSuraCount(MSH.cur[0]));
  fill.style.width=pc.toFixed(1)+"%";
  if(box)box.setAttribute("data-pc",Math.round(pc));
  var cur=document.querySelector(".mshctime .cur"),dur=document.querySelector(".mshctime .dur");
  if(cur)cur.textContent=mshFmt(a?a.currentTime:0);
  if(dur)dur.textContent=mshFmt(a&&isFinite(a.duration)?a.duration:0);
  var fl=document.querySelector(".mshcfill");if(fl)fl.style.width=pc.toFixed(1)+"%";
  var kn=document.querySelector(".mshcknob");if(kn)kn.style.left=pc.toFixed(1)+"%";
}
function mshStop(){
  if(window.QPrint)try{QPrint.mark(document.body,null);}catch(e){}
  if(MSH.audio){try{MSH.audio.onended=null;MSH.audio.ontimeupdate=null;MSH.audio.onerror=null;MSH.audio.pause();MSH.audio.removeAttribute("src");MSH.audio.load();}catch(e){}MSH.audio=null;}
  MSH.playing=0;MSH.adv=0;MSH.notice="";
  mshBlobPrune();
  var m=document.querySelector(".mshmark");
  if(m&&m.parentNode)m.parentNode.removeChild(m);
  mshBandClear();
}
/* 0.9.184: one audio element carries the whole recitation. His webOS will not
   start a fresh element on its own after the first keypress, so an ayah boundary
   no longer creates an element: it hands the element he started a new source and
   calls play() on that same element again. The bytes of the next ayahs are
   fetched ahead and handed over as blob URLs, so the boundary is a source swap
   and not a download. */
var MSH_PREFETCH=3;
function mshKeyOf(s,a){return s+":"+a;}
function mshEl(){
  if(!MSH.el){var au=new Audio();au.preload="auto";MSH.el=au;}
  return MSH.el;
}
function mshBlob(s,a){
  if(!MSH.blob)MSH.blob={};
  /* 0.9.185: the key carries the reciter, so choosing another reciter cannot be
     served from the bytes of the one before it */
  var k=(MSH_TPLFOR||"")+"|"+mshKeyOf(s,a);
  if(!MSH.blob[k]){
    var rec={u:null,ready:0,err:null,t:Date.now()};
    MSH.blob[k]=rec;
    fetch(mshUrl(s,a)).then(function(r){
      if(!r.ok)throw new Error("HTTP "+r.status);
      return r.blob();
    }).then(function(b){
      try{rec.u=URL.createObjectURL(b);rec.ready=1;}catch(e){rec.err="blob failed";}
    }).catch(function(e){rec.err=(e&&e.message)||"network error";});
  }
  return MSH.blob[k];
}
function mshSrc(s,a){
  var rec=mshBlob(s,a);
  if(rec.ready&&rec.u)return rec.u;
  /* not fetched yet: the element can stream it directly, so the ayah still starts */
  return mshUrl(s,a);
}
function mshBlobDrop(){
  if(!MSH.blob)return;
  for(var k in MSH.blob)if(MSH.blob.hasOwnProperty(k)){try{if(MSH.blob[k].u)URL.revokeObjectURL(MSH.blob[k].u);}catch(e){}}
  MSH.blob=null;
}
function mshBlobPrune(){
  if(!MSH.blob)return;
  var keys=[],k;
  for(k in MSH.blob)if(MSH.blob.hasOwnProperty(k))keys.push(k);
  if(keys.length<=8)return;
  var cur=MSH.cur?((MSH_TPLFOR||"")+"|"+mshKeyOf(MSH.cur[0],MSH.cur[1])):"";
  keys.sort(function(x,y){return (MSH.blob[x].t||0)-(MSH.blob[y].t||0);});
  for(var i=0;i<keys.length&&keys.length-i>8;i++){
    if(keys[i]===cur)continue;
    try{if(MSH.blob[keys[i]].u)URL.revokeObjectURL(MSH.blob[keys[i]].u);}catch(e){}
    delete MSH.blob[keys[i]];
  }
}
function mshPrefetch(s,a){
  var list=mshAyahs(MSH.page),i=-1,j;
  for(j=0;j<list.length;j++)if(list[j][0]===s&&list[j][1]===a){i=j;break;}
  if(i<0)return;
  for(j=i+1;j<list.length&&j<=i+MSH_PREFETCH;j++)mshBlob(list[j][0],list[j][1]);
  mshBlobPrune();
}
/* the boundary fires on the ended event and, if that event is ever missed, on the
   last third of a second of the ayah, so a missing event cannot strand the run */
function mshAdvance(){
  if(!MSH.playing||MSH.adv)return;
  MSH.adv=1;
  mshNext(1);
}
/* start the element; if the engine refuses, try once more on the same element and
   then say so on screen instead of going quiet */
function mshPlayStart(au){
  var r=null;
  try{r=au.play();}catch(e){mshPlayFail("\u062a\u0639\u0630\u0651\u0631 \u062a\u0634\u063a\u064a\u0644 \u0627\u0644\u062a\u0644\u0627\u0648\u0629 ("+((e&&e.name)||"play error")+")");return;}
  if(!r||!r.then)return;
  r.catch(function(e){
    setTimeout(function(){
      var r2=null;
      try{r2=au.play();}catch(e2){mshPlayFail("\u062a\u0639\u0630\u0651\u0631 \u062a\u0634\u063a\u064a\u0644 \u0627\u0644\u062a\u0644\u0627\u0648\u0629 ("+((e2&&e2.name)||"play error")+")");return;}
      if(r2&&r2.then)r2.catch(function(e3){
        mshPlayFail("\u062a\u0639\u0630\u0651\u0631 \u062a\u0634\u063a\u064a\u0644 \u0627\u0644\u062a\u0644\u0627\u0648\u0629 ("+((e3&&e3.name)||(e&&e.name)||"play refused")+")");
      });
    },250);
  });
}
function mshPlayAt(s,a,cont){
  if(!cont){mshStop();}
  MSH.playing=1;MSH.cur=[s,a];MSH.adv=0;
  mshAyahSave(s,a);
  var au=mshEl();
  MSH.audio=au;
  MSH.paused=0;
  au.onended=function(){mshAdvance();};
  au.ontimeupdate=function(){
    mshProg();
    try{
      if(au.duration&&isFinite(au.duration)&&au.currentTime>0&&(au.duration-au.currentTime)<0.35)mshAdvance();
    }catch(e){}
  };
  au.onloadedmetadata=function(){mshProg();};
  /* 0.9.181: if the recitation cannot start, the ayah he pressed stays marked and
     the screen says why. Before this the mark was cleared the same instant, so a
     set that cannot reach the reciter looked as if the highlight was broken. */
  au.onerror=function(){mshPlayFail("\u062a\u0639\u0630\u0651\u0631 \u062a\u0634\u063a\u064a\u0644 \u0627\u0644\u062a\u0644\u0627\u0648\u0629 (media "+((au.error&&au.error.code)||"?")+")");};
  var src=mshSrc(s,a);
  if(!src){
    mshPlayFail(I18N.t("This reciter has no per-ayah audio, so the page cannot follow the voice."));
    if(MSH.cur){try{mshHiDraw(MSH.cur[0],MSH.cur[1]);}catch(e){}}
    mshLabelRefresh();
    return;
  }
  MSH.notice="";
  try{au.src=src;au.load();}catch(e){}
  if(MSH.cur){try{mshHiDraw(MSH.cur[0],MSH.cur[1]);}catch(e){}}
  mshPlayLabel();mshProg();
  mshPlayStart(au);
  mshPrefetch(s,a);
  mshLabelRefresh();
}
function mshSuraName(n){
  var L=window.SURAHS||[];
  for(var i=0;i<L.length;i++)if(+L[i][0]===+n)return L[i][1];
  return "";
}
function mshLabelRefresh(){
  /* 0.9.196: a reason shown to him (no per-ayah audio, a failed stream) stays on
     the bar instead of being wiped by the page label in the same frame */
  if(MSH.notice){mshSay(MSH.notice);return;}
  var t=mshLabel(MSH.page);
  if(MSH.playing&&MSH.cur){
    var nm=mshSuraName(MSH.cur[0]);
    t=(nm?nm+" \u00b7 ":"")+"\u0622\u064a\u0629 "+mshAr(MSH.cur[1])+" / "+mshAr(mshSuraCount(MSH.cur[0]));
  }
  mshSay(t);
}
function mshNext(cont){
  if(!MSH.cur){mshStop();return;}
  var s=MSH.cur[0],a=MSH.cur[1];
  var list=mshAyahs(MSH.page),i=-1;
  for(var j=0;j<list.length;j++)if(list[j][0]===s&&list[j][1]===a){i=j;break;}
  if(i>=0&&i+1<list.length){mshPlayAt(list[i+1][0],list[i+1][1],cont);return;}
  /* the page is finished: the audio follows the page to the next one */
  if(MSH.page<604){
    MSH.page=MSH.page+1;MSH.pan=0;
    var nx=mshAyahs(MSH.page);
    A().render();
    if(nx.length)setTimeout(function(){mshPlayAt(nx[0][0],nx[0][1],cont);},60);
    return;
  }
  mshStop();mshLabelRefresh();
}
/* 0.9.181: the button plays, pauses and resumes. Pausing keeps the ayah marked,
   because the ayah is still the one being read; stopping clears it. */
function mshPlayToggle(){
  if(MSH.playing&&MSH.audio){
    if(MSH.paused){
      MSH.paused=0;mshPlayStart(MSH.audio);
    }else{
      MSH.paused=1;try{MSH.audio.pause();}catch(e){}
    }
    mshPlayLabel();mshProg();
    return;
  }
  if(MSH.playing){mshStop();mshLabelRefresh();return;}
  var list=mshAyahs(MSH.page),start=null,sav=mshAyahSaved();
  if(MSH.start)for(var i0=0;i0<list.length;i0++)if(list[i0][0]===MSH.start[0]&&list[i0][1]===MSH.start[1]){start=list[i0];break;}
  if(!start&&sav)for(var i=0;i<list.length;i++)if(list[i][0]===sav[0]&&list[i][1]===sav[1]){start=list[i];break;}
  if(!start)start=list[0];
  if(!start)return;
  mshPlayAt(start[0],start[1]);
}
function mshMarkPos(page,s,a){
  var L=(window.QURAN_POS||{})[String(page)]||[];
  for(var i=0;i<L.length;i++)if(L[i][0]===s&&L[i][1]===a)return L[i];
  return null;
}

/* ---- verse highlight: a translucent band over the verse being recited ----
   Nothing is written on the printed page. The geometry comes from the page image
   itself: the line grid is the medallion spacing, the text area is where the
   inter-line background is white (so the coloured frame is never tinted), and
   each line's span is its own ink. A verse runs right to left, so on the last
   line the band starts at the verse's own medallion, and on a line where it
   begins mid-line the band stops before the previous verse's medallion.
   If any of that cannot be established for a page, no band is drawn and the
   rosette marker alone is left in place. */
var MSH_HL={page:0,img:null,mask:null,grid:null,block:null};
function mshHlPitch(L){var d=[];for(var i=1;i<L.length;i++){var g=(L[i][3]+L[i][5]/2)-(L[i-1][3]+L[i-1][5]/2);if(g>20&&g<200)d.push(g);}d.sort(function(a,b){return a-b;});return d.length?d[0]:95;}
function mshHlGrid(L,mask,W,bl){
  /* the line rows come from the page's own ink when the mask is available,
     because a page carrying a surah heading does not follow the medallion
     spacing; the medallion spacing is the fallback */
  if(mask&&bl){
    var runs=[],cur=null,y,x,n;
    for(y=200;y<1680;y++){
      n=0;
      for(x=bl[0];x<bl[1];x+=2)if(mask[y*W+x])n++;
      if(n>=6){cur=cur?[cur[0],y]:[y,y];}
      else{if(cur&&cur[1]-cur[0]>=14)runs.push(cur);cur=null;}
    }
    if(cur&&cur[1]-cur[0]>=14)runs.push(cur);
    var merged=[];
    for(y=0;y<runs.length;y++){
      if(merged.length&&runs[y][0]-merged[merged.length-1][1]<=6)merged[merged.length-1]=[merged[merged.length-1][0],runs[y][1]];
      else merged.push(runs[y]);
    }
    if(merged.length>=5){
      var out=[];
      for(y=0;y<merged.length;y++)out.push((merged[y][0]+merged[y][1])/2);
      return out;
    }
  }
  var cs=[],i;
  for(i=0;i<L.length;i++)cs.push(L[i][3]+L[i][5]/2);
  cs.sort(function(a,b){return a-b;});
  var pt=95,diffs=[];
  for(i=1;i<cs.length;i++)diffs.push(cs[i]-cs[i-1]);
  for(i=0;i<diffs.length;i++)if(diffs[i]>20&&diffs[i]<200&&diffs[i]<pt)pt=diffs[i];
  var seen={},res=[];
  for(i=0;i<L.length;i++){var cy=L[i][3]+L[i][5]/2;
    for(var k=-20;k<=20;k++){var c=Math.round(cy+pt*k);if(c>=215&&c<=1665)seen[c]=1;}}
  var ks=Object.keys(seen).map(Number).sort(function(a,b){return a-b;});
  var gap=Math.max(12,Math.round(pt*0.5));
  for(i=0;i<ks.length;i++)if(!res.length||ks[i]-res[res.length-1]>gap)res.push(ks[i]);
  return res;
}
function mshHlPrep(img,page){
  if(MSH_HL.page===page&&MSH_HL.img===img)return true;
  var W=img.naturalWidth||1280,H=img.naturalHeight||1830;
  if(!W||!H)return false;
  var cv=document.createElement("canvas");cv.width=W;cv.height=H;
  var cx=cv.getContext("2d",{willReadFrequently:true});
  try{cx.drawImage(img,0,0);}catch(e){return false;}
  var d;
  try{d=cx.getImageData(0,0,W,H).data;}catch(e){return false;}
  var mask=new Uint8Array(W*H),y,x,i,r,g,b,lum,sat;
  for(y=180;y<1700;y++)for(x=190;x<1150;x++){
    i=(y*W+x)*4;r=d[i];g=d[i+1];b=d[i+2];
    lum=(r+g+b)/3;sat=Math.max(r,g,b)-Math.min(r,g,b);
    if(lum<120&&sat<60)mask[y*W+x]=1;
  }
  var bl=mshHlBlock(mask,W);
  /* the opening pages draw their ayahs inside a medallion on a patterned ground,
     which the widest-white-run scan cannot separate from the artwork; their text
     area is set by hand from the printed page */
  if(!bl&&QURAN_HLBLK[String(page)])bl=QURAN_HLBLK[String(page)];
  if(!bl){MSH_HL={page:page,img:img,mask:mask,W:W,H:H,grid:[],block:null};return true;}
  MSH_HL={page:page,img:img,mask:mask,W:W,H:H,block:bl,grid:mshHlGrid((window.QURAN_POS||{})[String(page)]||[],mask,W,bl)};
  return true;
}
function mshHlBlock(mask,W){
  var H=1830,rows=[];
  for(var y=300;y<1600;y+=95)rows.push(y);
  var runs=[],cur=null;
  for(var x=120;x<W-120;x++){
    var w=0;
    for(var k=0;k<rows.length;k++){if(!mask[rows[k]*W+x])w++;}
    if(w>=Math.round(0.6*rows.length)){cur=cur?[cur[0],x]:[x,x];}
    else{if(cur&&cur[1]-cur[0]>40)runs.push(cur);cur=null;}
  }
  if(cur&&cur[1]-cur[0]>40)runs.push(cur);
  var best=runs[0];
  for(var i=1;i<runs.length;i++)if(runs[i][1]-runs[i][0]>(best?best[1]-best[0]:0))best=runs[i];
  /* a text area has to look like one: inside the frame, and wide enough to hold
     a printed line. If it does not, the page is uncertain and the caller draws
     the rosette alone rather than tinting the wrong words. */
  if(!best||best[0]<100||best[1]>1200||(best[1]-best[0])<700)return null;
  return best;
}
function mshHlInk(cy){
  var m=MSH_HL.mask,W=MSH_HL.W,b=MSH_HL.block;
  if(!m||!b)return null;
  var l=null,r=null,top=Math.round(cy-26),bot=Math.round(cy+26);
  for(var x=b[0];x<b[1];x++)for(var y=top;y<bot;y++){
    if(m[y*W+x]){if(l===null)l=x;r=x;break;}
  }
  return l===null?null:[l,r];
}
function mshHlGridOk(){
  /* the grid is only trusted if its lines land on printed text. A page carrying
     a surah heading has gaps the medallion spacing does not know about, and
     there the band would sit on the wrong row. */
  var g=MSH_HL.grid||[],hit=0,i;
  for(i=0;i<g.length;i++){
    var lr=mshHlInk(g[i]);
    if(lr&&lr[1]-lr[0]>=60)hit++;
  }
  return g.length>0&&hit>=Math.round(g.length*0.7);
}
/* 0.9.178: the two opening pages carry their ayahs inside a medallion drawn on a
   patterned ground, and the page's own artwork defeats the ink scan that finds
   the text area on every other page. Their ayah boxes are set by hand from the
   printed medallions in QURAN_POS and the page's line spacing, and each one was
   checked against the printed page. [left, right, line centre]. */
var QURAN_HLBLK={"2":[380,960]};
var QURAN_HLBOX={
  "1":{"1:1":[[515,800,734]],
       "1:2":[[464,850,796]],
       "1:3":[[667,850,858]],
       "1:4":[[412,660,858]],
       "1:5":[[504,850,921]],
       "1:6":[[400,500,921],[634,850,983]],
       "1:7":[[400,630,983],[400,850,1046],[543,790,1108]]},
  "2":{"2:1":[[789,830,775]],
       "2:2":[[432,741,775],[742,830,839]],
       "2:3":[[432,742,839],[614,830,899]],
       "2:4":[[432,614,899],[397,830,961]],
       "2:5":[[432,830,1023],[519,830,1087]]}
};
function mshHlBands(page,s,a){
  var TB=QURAN_HLBOX[String(page)];
  if(TB){
    var hb=TB[String(s)+":"+a];
    if(hb){
      var o=[];
      for(var q=0;q<hb.length;q++)o.push([hb[q][2]-26,hb[q][2]+26,hb[q][0],hb[q][1]]);
      return o;
    }
    return [];
  }
  if(!mshHlGridOk())return [];
  var L=(window.QURAN_POS||{})[String(page)]||[];
  var R=null,P=null,i;
  for(i=0;i<L.length;i++)if(L[i][0]===s&&L[i][1]===a)R=L[i];
  for(i=0;i<L.length;i++)if(L[i][0]===s&&L[i][1]===a-1)P=L[i];
  if(!R)return [];
  var g=MSH_HL.grid,ce=R[3]+R[5]/2,ie=0,best=1e9;
  for(i=0;i<g.length;i++){var dd=Math.abs(g[i]-ce);if(dd<best){best=dd;ie=i;}}
  if(best>48)return [];
  var isx=0;
  if(P){var pc=P[3]+P[5]/2,bb=1e9;for(i=0;i<g.length;i++){var d2=Math.abs(g[i]-pc);if(d2<bb){bb=d2;isx=i;}}}
  var out=[];
  for(i=isx;i<=ie;i++){
    var lr=mshHlInk(g[i]);if(!lr)continue;
    var lo=lr[0],hi=lr[1];
    if(P&&i===isx)hi=Math.min(hi,P[2]-2);
    if(i===ie)lo=Math.max(lo,R[2]);
    if(hi-lo<12)continue;
    out.push([g[i]-33,g[i]+33,lo-4,hi+4]);
  }
  return out;
}
function mshBandClear(){var b=document.querySelectorAll(".mshband");for(var i=0;i<b.length;i++)if(b[i].parentNode)b[i].parentNode.removeChild(b[i]);}
function mshBand(wrap,page,s,a,keep){
  if(!keep)mshBandClear();
  var img=wrap.querySelector(".mshim");
  if(!img||!img.naturalWidth)return 0;
  if(!mshHlPrep(img,page))return 0;
  var bs=mshHlBands(page,s,a);
  if(!bs.length)return 0;
  var W=MSH_HL.W,H=MSH_HL.H,d=el("div","mshband");
  for(var i=0;i<bs.length;i++){
    var b=bs[i],q=el("i","");
    q.style.top=(b[0]/H*100)+"%";q.style.height=((b[1]-b[0])/H*100)+"%";
    q.style.left=(b[2]/W*100)+"%";q.style.width=((b[3]-b[2])/W*100)+"%";
    d.appendChild(q);
  }
  wrap.appendChild(d);
  return bs.length;
}
function mshMark(wrap,page,s,a){
  var r=mshMarkPos(page,s,a);
  if(!r)return;
  var img=wrap.querySelector(".mshim");
  var W=(img&&img.naturalWidth)||1280,H=(img&&img.naturalHeight)||1830;
  var d=el("div","mshmark");
  /* the rosette is a pointed oval inside its bounding box, so the fill is
     inset to stay inside the printed shape and never touch the page */
  var fw=0.80,fh=0.78;
  var x=r[2]+r[4]*(1-fw)/2, y=r[3]+r[5]*(1-fh)/2;
  d.style.left=(x/W*100)+"%";
  d.style.top=(y/H*100)+"%";
  d.style.width=(r[4]*fw/W*100)+"%";
  d.style.height=(r[5]*fh/H*100)+"%";
  wrap.appendChild(d);
}
/* 0.9.202: draw the ayah highlight on whichever page of the spread holds it.
   Before this every follow-up mark was drawn on the first page wrapper with the
   single current page number, so in a spread the band was cleared from both
   pages and drawn on neither; and the render marked page after page, each mark
   clearing the band the previous one had just drawn. */
function mshHiDraw(s,a){
  mshBandClear();
  var ms=document.querySelectorAll(".mshmark");
  for(var i=0;i<ms.length;i++)if(ms[i].parentNode)ms[i].parentNode.removeChild(ms[i]);
  var wraps=document.querySelectorAll(".mshimgwrap");
  for(var j=0;j<wraps.length;j++){
    var iw=wraps[j],pg=+iw.getAttribute("data-page")||0;
    if(!pg)continue;
    try{
      if(mshIsPrint(iw)){QPrint.mark(iw,s+":"+a);continue;}
      /* the rosette goes where the page position table puts it, and the band
         only where the highlight boxes for that page name this ayah, so a page
         that does not hold it is not scanned at all */
      var hb=(window.QURAN_HLBOX&&window.QURAN_HLBOX[String(pg)])||null;
      if(mshMarkPos(pg,s,a))mshMark(iw,pg,s,a);
      if(hb?!!hb[s+":"+a]:true)mshBand(iw,pg,s,a,1);
    }catch(e){}
  }
}
function renderMushaf(pane){
  if(!MSH.page)MSH.page=mshSaved();
  MSH.page=mshPage(MSH.page);
  MSH.last=MSH.page;
  if(!Q.recA)Q.recA=savedRec();
  /* a saved reciter with no per-ayah audio must not be shown as the one playing */
  /* 0.9.196: a reciter with no per-ayah audio is never swapped for Alafasy. It
     stays chosen and the player says it cannot follow the page. */
  if(Q.recA&&!recSource(Q.recA)){MSH_TPL="";MSH_TPLFOR=String((Q.recA.id!=null)?("i"+Q.recA.id):("n"+mshNorm(Q.recA.name)));}
  if(Q.recA)mshTplFor(Q.recA,function(){});
  mshChrome(1);
  var w=el("div","mshwrap"+(MSH.spread?" sp":"")+(MSH.zoom?" z"+MSH.zoom:""));
  /* 0.9.224: a zoomed page was trapped on a phone. Panning was keyboard only
     (mshPanStart on the arrow keys), and a phone has no arrow keys, so dragging
     did nothing and the page could not be moved at all. Dragging moves it now,
     with the same bounds the keys use. */
  if(MSH.zoom){
    (function(wrap){
      var drag=null;
      try{wrap.style.touchAction="none";}catch(e){}
      wrap.addEventListener("pointerdown",function(ev){
        if(!MSH.zoom)return;
        drag={x:ev.clientX,y:ev.clientY,px:MSH.panx||0,py:MSH.pan||0,id:ev.pointerId};
        try{wrap.setPointerCapture(ev.pointerId);}catch(e){}
        try{mshCtl();}catch(e){}
      });
      wrap.addEventListener("pointermove",function(ev){
        if(!drag||ev.pointerId!==drag.id)return;
        if(ev.cancelable)ev.preventDefault();
        try{mshPanTo(drag.px-(ev.clientX-drag.x),drag.py-(ev.clientY-drag.y));}catch(e){}
      });
      var end=function(ev){if(drag&&(!ev||ev.pointerId===drag.id))drag=null;};
      wrap.addEventListener("pointerup",end);
      wrap.addEventListener("pointercancel",end);
      wrap.addEventListener("pointerleave",end);
    })(w);
  }
  var stage=el("div","mshstage");
  var col=el("div","mshcol");
  /* a spread reads right to left, so the lower page number belongs on the right.
     The column is laid out left to right on purpose (see .mshcol), so this order
     is the same whatever the interface language sets as its direction. */
  var list=MSH.spread?[(MSH.page%2===0?MSH.page:MSH.page+1),(MSH.page%2===0?MSH.page-1:MSH.page)]:[MSH.page];
  for(var i=0;i<list.length;i++){
    if(list[i]>604)continue;
    var pg=el("div","mshpage");
    var iw=el("div","mshimgwrap");
    iw.setAttribute("data-page",list[i]);
    iw.appendChild(mshImg(list[i],"mshim"));
    pg.appendChild(iw);
    (function(w2){requestAnimationFrame(function(){mshFit(w2,w2.querySelector(".mshim"));});})(iw);
    (function(w3){var im=w3.querySelector(".mshim");if(im&&im.addEventListener)im.addEventListener("load",function(){if(MSH.playing&&MSH.cur)try{mshHiDraw(MSH.cur[0],MSH.cur[1]);}catch(e){}});})(iw);
    col.appendChild(pg);
  }
  if(MSH.playing&&MSH.cur){try{mshHiDraw(MSH.cur[0],MSH.cur[1]);}catch(e){}}
  stage.appendChild(col);
  w.appendChild(stage);
  /* 0.9.176: one bar, grouped by what he is doing: play, then how the page is
     shown, then who is reading, then the way out. Every function that was here
     before is still here. */
  /* 0.9.184: one full-width strip under the page, in two rows: the surah and
     ayah at the right end, the time at the left end, and the progress line
     filling the whole width between them. The transport is spread out, and the
     arrows and the play mark are drawn with borders, so nothing in the strip
     depends on a glyph. The page area stops where the strip starts. */
  /* 0.9.188: the mushaf is driven by the app's own movie player controls: the
     same classes, the same layout, the same five second fade and the same keys.
     The marks are the player's own glyphs, the ones that already draw on his set
     in Movies. */
  var grad=el("div","mshcgrad");
  w.appendChild(grad);
  var top=el("div","mshctop");
  /* 0.9.196: no back chip in this row. The way out of the page is the app's own
     back in the top bar, so nothing of ours is drawn over the printed page. */
  var chips=el("div","mshchips");
  var sb=el("button","cb ic f");sb.appendChild(mshSvg(MSH.spread?MK.page:MK.book));
  sb.title=MSH.spread?"\u0635\u0641\u062d\u0629 \u0648\u0627\u062d\u062f\u0629":"\u0635\u0641\u062d\u062a\u0627\u0646";
  /* 0.9.198: the row is rebuilt by the render, so the focus is put back on the same chip; otherwise a remote user has to press Up again after every press */
  sb.onclick=function(ev){if(ev)ev.stopPropagation();mshSet("spread",MSH.spread?0:1);mshChipFocus(0);mshCtlShow();};
  chips.appendChild(sb);
  var zb=el("button","cb ic f");zb.appendChild(mshSvg(MK.zoom));
  zb.title=MSH.zoom===0?"\u062a\u0642\u0631\u064a\u0628":(MSH.zoom===1?"\u0623\u0643\u0628\u0631":"\u0635\u0641\u062d\u0629 \u0643\u0627\u0645\u0644\u0629");
  zb.onclick=function(ev){if(ev)ev.stopPropagation();mshSet("zoom",MSH.zoom+1);mshChipFocus(1);mshCtlShow();};
  chips.appendChild(zb);
  var rb=el("button","cb ic f");rb.appendChild(mshSvg(MK.reciter));
  rb.title=(Q.recA&&Q.recA.name)||"\u0627\u062e\u062a\u0631 \u0642\u0627\u0631\u0626\u0627";
  rb.onclick=function(ev){if(ev)ev.stopPropagation();openRecMenu(function(r){mshPickReciter(r);mshChipFocus(2);},1);};
  chips.appendChild(rb);
  var lab=el("div","mshlab",mshLabel(MSH.page));
  top.appendChild(lab);
  top.appendChild(chips);
  w.appendChild(top);
  var bar=el("div","mshcbot");
  var pb=el("button","cb ic f qplay");
  pb.appendChild(mshSvg(MK.play,30));
  pb.onclick=function(ev){if(ev)ev.stopPropagation();mshPlayToggle();mshCtlShow();};
  bar.appendChild(pb);
  var tm=el("div","mshctime");
  tm.appendChild(el("span","cur","0:00"));
  tm.appendChild(el("span","dur","0:00"));
  bar.appendChild(tm);
  var seek=el("button","cb mshcseek f");
  var sbar=el("div","mshcbar");
  sbar.appendChild(el("div","mshcfill"));sbar.appendChild(el("div","mshcknob"));
  seek.appendChild(sbar);
  seek.onclick=function(ev){if(ev)ev.stopPropagation();mshSeekCommit();};
  bar.appendChild(seek);
  var btns=el("div","mshcbtns");
  var qpv=el("button","cb ic f");qpv.appendChild(mshSvg(MK.prevAyah));
  qpv.title="\u0627\u0644\u0622\u064a\u0629 \u0627\u0644\u0633\u0627\u0628\u0642\u0629";
  qpv.onclick=function(ev){if(ev)ev.stopPropagation();mshJump(-1);mshCtlShow();};
  btns.appendChild(qpv);
  var qrw=el("button","cb ic f");qrw.appendChild(mshSvg(MK.rw));
  qrw.title="\u0661\u0660 \u062b\u0648\u0627\u0646";
  qrw.onclick=function(ev){if(ev)ev.stopPropagation();mshSeekBy(-10);mshCtlShow();};
  btns.appendChild(qrw);
  var qff=el("button","cb ic f");qff.appendChild(mshSvg(MK.ff));
  qff.title="\u0661\u0660 \u062b\u0648\u0627\u0646";
  qff.onclick=function(ev){if(ev)ev.stopPropagation();mshSeekBy(10);mshCtlShow();};
  btns.appendChild(qff);
  var qnx=el("button","cb ic f");qnx.appendChild(mshSvg(MK.nextAyah));
  qnx.title="\u0627\u0644\u0622\u064a\u0629 \u0627\u0644\u062a\u0627\u0644\u064a\u0629";
  qnx.onclick=function(ev){if(ev)ev.stopPropagation();mshJump(1);mshCtlShow();};
  btns.appendChild(qnx);
  bar.appendChild(btns);
  w.appendChild(bar);
  if(MSH.zoom){
    var ind=el("div","mshind on");ind.appendChild(el("i"));w.appendChild(ind);
    var hint=el("div","mshhint","\u25B2\u25BC\u25C0\u25B6 \u062a\u062d\u0631\u064a\u0643 \u00b7 OK \u062a\u0642\u0631\u064a\u0628 \u00b7 \u0631\u062c\u0648\u0639 \u0644\u0644\u062e\u0631\u0648\u062c");
    w.appendChild(hint);
  }
  pane.appendChild(w);
  mshSave(MSH.page);
  mshLabelRefresh();
  if(Date.now()-(MSH.ctlT||0)<1500)mshCtl();
  if(MSH.zoom)setTimeout(function(){mshPanTo(MSH.panx||0,MSH.pan||0);mshDbg();},0);
  /* a turn rebuilds this markup, so a bar that was up comes back up */
  if(MSH_CTL.vis)setTimeout(mshCtlShow,0);
}
/* 0.9.182: turn the page from inside the page. The recitation is not stopped:
   the new page picks up at its first ayah and the band follows the audio that
   is playing, not a timer. */
function mshAfterPage(cb){
  var n=0;
  (function poll(){
    var m=document.querySelector(".mshpg");
    if(m&&m.getAttribute("data-ready")==="1"){cb();return;}
    if(++n>80){cb();return;}
    setTimeout(poll,100);
  })();
}
function mshTurn(d){
  /* 0.9.184: a spread shows the earlier page on the right and the later one on
     the left, and the page he is reading can be either half. A turn moves one
     page in reading order, but never back onto the half that is already on
     screen: from the right page the next page is two along, from the left page
     it is the next page itself (the right half of the following spread). */
  var step=1;
  if(MSH.spread)step=d>0?(MSH.page%2===1?2:1):(MSH.page%2===0?2:1);
  var np=mshPage(MSH.page+d*step);
  if(!(np>=1&&np<=604)||np===MSH.page)return;
  var playing=!!(MSH.playing&&!MSH.paused);
  /* the element keeps playing across the turn, so nothing is paused here */
  mshBlobPrune();
  MSH.page=np;MSH.pan=0;MSH.panx=0;
  if(!playing){MSH.playing=0;MSH.paused=0;MSH.cur=null;try{QPrint.mark(document.body,null);}catch(e){}}
  A().render();
  if(playing){
    mshAfterPage(function(){
      var list=mshAyahs(MSH.page);
      if(list.length)mshPlayAt(list[0][0],list[0][1],1);else mshLabelRefresh();
    });
  }else mshLabelRefresh();
}
document.addEventListener("keydown",function(e){
  if(!A().st||A().st.tab!=="quran"||!MSH.open)return;
  var k=e.keyCode;
  mshCtl();
  if(k===Nav.KEY.BACK||k===Nav.KEY.ESC||k===Nav.KEY.BKSP)return;
  /* 0.9.198: a control in the player row owns its own keys. Before this the
     handler below took OK for zoom and the arrows for panning before any focused
     chip saw them, so the spread, zoom and reciter buttons did nothing on a TV
     remote while a mouse click on the same buttons worked. */
  if(document.querySelector(".qrecwrap"))return;
  /* 0.9.198: the row of controls has to be reachable with the arrows, because a
     remote has no pointer. While the focus is in the row the arrows move inside
     it, DOWN gives the page back, and OK reaches the button itself. */
  var fa=document.activeElement;
  var inRow=fa&&fa.closest&&fa.closest(".mshctop");
  if(inRow){
    var chips=mshChips(),ix=chips.indexOf(fa);
    if(k===Nav.KEY.LEFT||k===Nav.KEY.RIGHT){
      e.stopPropagation();e.preventDefault();
      var step=(k===Nav.KEY.LEFT)?-1:1;if(I18N.isRTL())step=-step;
      mshChipFocus(ix+step);return;
    }
    if(k===Nav.KEY.DOWN||k===Nav.KEY.UP){e.stopPropagation();e.preventDefault();try{fa.blur();}catch(err){}MSH.rowI=ix;return;}
    /* 0.9.199: OK is delivered to the chip itself, for every code a set may send
       for it, because the browser's own Enter activation only fires for key 13
       and a remote does not always send 13. */
    /* 0.9.201: Nav.KEY.OK does not exist in js/nav.js (the table has ENTER:13,
       BACK:461). The old comparison was against undefined and never matched;
       the branch has always fired on the real constant and on the raw code. */
    if(k===Nav.KEY.ENTER||k===13){
      e.stopPropagation();e.preventDefault();
      if(!e.repeat){try{fa.click();}catch(err){}}
      return;
    }
    return;
  }
  /* 0.9.199: OK used to zoom the page here, before any highlighted control could
     see it, so the row's buttons could never be pressed on a remote. The zoom
     chip is the only zoom now, and OK is left to whatever has the highlight. */

  if(k===Nav.KEY.PLAY){e.stopPropagation();e.preventDefault();mshPlayToggle();return;}
  if(k===Nav.KEY.FF){e.stopPropagation();e.preventDefault();mshJump(1);return;}
  if(k===Nav.KEY.RW){e.stopPropagation();e.preventDefault();mshJump(-1);return;}
  if(k===Nav.KEY.PAUSE||k===Nav.KEY.STOP){e.stopPropagation();e.preventDefault();mshStop();mshLabelRefresh();return;}
  /* 0.9.182: the arrows follow the page, not the zoom button. On each axis, if
     the page overflows its box that way the arrow pans; if it does not, the
     arrow turns the page. Both axes are read from the rendered page, so a page
     that is taller than the screen pans down even at fit. */
  /* 0.9.188: the seek bar takes the arrows while it has focus, exactly as the
     movie player's bar does, and OK jumps there */
  var onSeek=document.activeElement&&document.activeElement.classList&&document.activeElement.classList.contains("mshcseek");
  if(onSeek&&k===Nav.KEY.LEFT){e.stopPropagation();e.preventDefault();mshSeekStep(-1);return;}
  if(onSeek&&k===Nav.KEY.RIGHT){e.stopPropagation();e.preventDefault();mshSeekStep(1);return;}
  if(onSeek&&(k===Nav.KEY.ENTER||k===13)){e.stopPropagation();e.preventDefault();MSH_CTL.scrub=0;mshSeekCommit();return;}
  var bz=mshBounds()||{mx:0,my:0},canX=bz.mx>0,canY=bz.my>0;
  if(canY&&k===Nav.KEY.DOWN){e.stopPropagation();e.preventDefault();mshPanStart(0,900);return;}
  if(canY&&k===Nav.KEY.UP){e.stopPropagation();e.preventDefault();mshPanStart(0,-900);return;}
  if(canX&&k===Nav.KEY.RIGHT){e.stopPropagation();e.preventDefault();mshPanStart(900,0);return;}
  if(canX&&k===Nav.KEY.LEFT){e.stopPropagation();e.preventDefault();mshPanStart(-900,0);return;}
  /* 0.9.198: Up with nowhere left to pan opens the row of controls. Before this
     the arrows only ever panned and turned, so the row could not be reached from
     a remote at all: the three buttons were pointer-only. */
  if(k===Nav.KEY.UP&&!canY){e.stopPropagation();e.preventDefault();mshChipFocus(MSH.rowI||0);return;}
  if(k===Nav.KEY.LEFT||k===Nav.KEY.DOWN){e.stopPropagation();e.preventDefault();mshTurn(1);return;}
  if(k===Nav.KEY.RIGHT){e.stopPropagation();e.preventDefault();mshTurn(-1);return;}
},true);
window.addEventListener("keyup",function(){mshPanStop();},true);
document.addEventListener("mousedown",function(){if(MSH.open){mshCtl();mshCtlShow();}},true);
window.addEventListener("keydown",function(){if(MSH.open)mshCtlShow();},true);
/* 0.9.201: the magic remote's pointer. A move in the top band brings the row up,
   and a move over a chip puts the app's own highlight on that chip, so a press of
   the wheel acts on whatever the pointer is resting on, exactly as the arrows do. */
document.addEventListener("mousemove",function(e){
  if(!A().st||A().st.tab!=="quran"||!MSH.open)return;
  if(e.clientY<240)mshCtlShow();
  var t=e.target,chip=(t&&t.closest)?t.closest(".mshctop .cb"):null;
  if(!chip)return;
  var c=mshChips(),i=c.indexOf(chip);
  if(i>=0&&MSH.rowI!==i)mshChipFocus(i);
},true);
window.addEventListener("resize",function(){
  if(!MSH.open)return;
  var ws=document.querySelectorAll(".mshimgwrap");
  for(var i=0;i<ws.length;i++)mshFit(ws[i],ws[i].querySelector(".mshim"));
});
document.addEventListener("mousemove",function(){if(MSH.open)mshCtl();},true);
})();
