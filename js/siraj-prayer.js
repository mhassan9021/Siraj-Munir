/* سراج منير — prayer times for one city, in Cairo time.
 *
 * The times come from the free Aladhan API, one month at a time, and are cached
 * per month, so the screen works offline for the rest of the month. Every time
 * the API returns is Cairo wall-clock time, and the API says which zone it is in
 * (Africa/Cairo). The countdown therefore turns each of those times into a real
 * instant in that zone and compares it to the device clock, so a TV set to
 * another timezone still counts down to the right moment. Nothing here compares
 * wall-clock strings with the TV's own clock.
 *
 * The night runs Maghrib to Fajr; the API already returns its middle and its
 * last third with every day.
 */
(function(){
var ARNUM="٠١٢٣٤٥٦٧٨٩";
var KEY="siraj_prayer_month_v3";
var CITY={name:"Cairo",country:"Egypt",ar:"القاهرة",tz:"Africa/Cairo",lat:30.0444,lon:31.2357};
/* Sunrise is shown on the screen but it is not a prayer, so it never becomes the
 * next prayer and never counts in a day's five */
var ROWS=[["Fajr","الفجر",1],["Sunrise","الشروق",0],["Dhuhr","الظهر",1],["Asr","العصر",1],["Maghrib","المغرب",1],["Isha","العشاء",1]];
var OFFSETS={EET:2,EEST:3,AST:3,GST:4,PKT:5,IST:5.5,BDT:6,WIB:7,MYT:8};
function ar(n){return String(n).replace(/[0-9]/g,function(c){return ARNUM[+c]});}
function pad(n){return (n<10?"0":"")+n;}
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e;}
function store(k,v){try{if(v===undefined)return JSON.parse(localStorage.getItem(k)||"null");localStorage.setItem(k,JSON.stringify(v));}catch(e){return null;}}

/* the offset of a zone at one instant, read from the engine's own zone data; if
   the engine has none, the abbreviation the API prints is the fallback */
function tzOffset(tz,date){
  try{
    var s=new Intl.DateTimeFormat("en-US",{timeZone:tz,hour12:false,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"}).format(date);
    var m=/(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s+(\d{1,2}):(\d{2}):(\d{2})/.exec(s);
    if(!m)return null;
    var h=+m[4];if(h===24)h=0;
    return Date.UTC(+m[3],+m[1]-1,+m[2],h,+m[5],+m[6])-date.getTime();
  }catch(e){return null;}
}
function instant(day,hhmm,suffix){
  var p=day.split("-"),t=hhmm.split(":");
  var guess=Date.UTC(+p[0],+p[1]-1,+p[2],+t[0],+t[1],0);
  var off=tzOffset(CITY.tz,new Date(guess));
  if(off==null){var s=String(suffix||"").toUpperCase();off=(OFFSETS[s]!=null?OFFSETS[s]:2)*3600000;}
  var t0=guess-off,off2=tzOffset(CITY.tz,new Date(t0));
  if(off2!=null&&off2!==off)t0=guess-off2;
  return t0;
}
/* the bearing to the Kaaba from the city, measured from true north. A TV has no
 * compass, so this is a fixed direction for one place: point the dial's north at
 * north on the floor and the needle is the qibla. */
var KAABA={lat:21.4225,lon:39.8262};
function qibla(lat,lon){
  var p1=lat*Math.PI/180,p2=KAABA.lat*Math.PI/180,dl=(KAABA.lon-lon)*Math.PI/180;
  var y=Math.sin(dl),x=Math.cos(p1)*Math.tan(p2)-Math.sin(p1)*Math.cos(dl);
  var d=Math.atan2(y,x)*180/Math.PI;
  return Math.round((d+360)%360);
}
function monthKey(y,m){return y+"-"+pad(m);}
function parseDay(d){
  var g=d&&d.date&&d.date.gregorian,h=d&&d.date&&d.date.hijri,t=d&&d.timings;
  if(!g||!t)return null;
  var p=String(g.date||"").split("-");
  if(p.length!==3)return null;
  var times={},suffix="";
  ROWS.forEach(function(r){
    var v=String(t[r[0]]||"");
    var m=/^(\d{1,2}):(\d{2})/.exec(v);
    if(m)times[r[0]]=pad(+m[1])+":"+m[2];
    var s=/\(([A-Z]{2,5})\)/.exec(v);
    if(s&&!suffix)suffix=s[1];
  });
  return {day:p[2]+"-"+p[1]+"-"+p[0],times:times,suffix:suffix,
          hijri:h?(h.day+" "+((h.month&&h.month.ar)||"")+" "+h.year):"",
          third:t.Lastthird?String(t.Lastthird).replace(/\s*\(.*$/,""):"",
          mid:t.Midnight?String(t.Midnight).replace(/\s*\(.*$/,""):""};
}
function cachedMonth(key){
  var all=store(KEY);
  return (all&&all[key]&&all[key].days&&all[key].days.length)?all[key]:null;
}
function putMonth(key,data){
  var all=store(KEY)||{};
  all[key]=data;
  var keys=Object.keys(all);
  if(keys.length>6)keys.sort().slice(0,keys.length-6).forEach(function(k){delete all[k];});
  store(KEY,all);
}
function loadMonth(y,m,cb){
  var key=monthKey(y,m),c=cachedMonth(key);
  if(c){cb(c);return;}
  var u="https://api.aladhan.com/v1/calendar/"+y+"/"+m+"?latitude="+CITY.lat+"&longitude="+CITY.lon+"&method=5";
  var done=0,to=setTimeout(function(){if(!done){done=1;cb(null);}},12000);
  fetch(u).then(function(r){return r.json();}).then(function(j){
    if(done)return;done=1;clearTimeout(to);
    var days=((j&&j.data)||[]).map(parseDay).filter(Boolean);
    if(!days.length){cb(null);return;}
    var out={key:key,y:y,m:m,days:days};
    putMonth(key,out);
    cb(out);
  }).catch(function(){if(!done){done=1;clearTimeout(to);cb(null);}});
}
/* every prayer instant of the cached month, in order */
function schedule(){
  var d=new Date(),c=cachedMonth(monthKey(d.getFullYear(),d.getMonth()+1));
  if(!c||!c.days)return null;
  var list=[];
  c.days.forEach(function(d){
    ROWS.forEach(function(r){
      if(!r[2]||!d.times[r[0]])return;
      list.push({key:r[0],name:r[1],at:instant(d.day,d.times[r[0]],d.suffix),day:d.day,hijri:d.hijri});
    });
  });
  list.sort(function(a,b){return a.at-b.at;});
  return list;
}
function timeOf(nx){
  var d=null;
  if(nx&&nx.day){var p=nx.day.split("-");d=cachedMonth(monthKey(+p[0],+p[1]));}
  if(!d||!d.days||!nx)return "";
  for(var i=0;i<d.days.length;i++)if(d.days[i].day===nx.day)return d.days[i].times[nx.key]||"";
  return "";
}
function next(now){
  var list=schedule();
  if(!list||!list.length)return null;
  now=now||Date.now();
  for(var i=0;i<list.length;i++)if(list[i].at>now)return list[i];
  return null;
}
function word(n,one,two,few,many){
  if(n===1)return one;
  if(n===2)return two;
  if(n>=3&&n<=10)return few;
  return many;
}
/* Arabic counts its nouns, and one and two carry no numeral of their own:
   ساعة واحدة، ساعتان، ٣ ساعات، ١١ ساعة */
function unit(n,one,two,few,many,lat){
  if(n===1)return one;
  if(n===2)return two;
  return (lat?String(n):ar(n))+" "+((n>=3&&n<=10)?few:many);
}
/* the hero prints its time in Latin digits: at 110px the Arabic-Indic five is a
 * small circle and reads as a zero. Every other screen keeps the app's own
 * numerals, which is the convention everywhere else. */
function latin(hhmm){
  var m=/^(\d{1,2}):(\d{2})$/.exec(String(hhmm||""));
  if(!m)return "";
  var h=+m[1],mi=m[2],ap=h>=12?"\u0645":"\u0635",h12=h%12;if(h12===0)h12=12;
  return h12+":"+mi+" "+ap;
}
function remaining(ms,lat){
  var s=Math.max(0,Math.round(ms/1000));
  var h=Math.floor(s/3600),m=Math.floor((s%3600)/60),x=s%60;
  var hours=unit(h,"ساعة واحدة","ساعتان","ساعات","ساعة",lat);
  var mins=unit(m,"دقيقة","دقيقتان","دقائق","دقيقة",lat);
  var secs=unit(x,"ثانية","ثانيتان","ثوان","ثانية",lat);
  if(h>0)return "متبقي "+hours+" و"+mins;
  if(m>0)return "متبقي "+mins+" و"+secs;
  return "متبقي "+secs;
}
/* an instant written as Cairo wall-clock, whatever zone the TV is in */
function clockAt(ms){
  var off=tzOffset(CITY.tz,new Date(ms));
  if(off==null)off=2*3600000;
  var d=new Date(ms+off);
  var h=d.getUTCHours(),mi=d.getUTCMinutes();
  var ap=h>=12?"م":"ص",h12=h%12;if(h12===0)h12=12;
  return ar(h12)+":"+ar(mi<10?"0"+mi:mi)+" "+ap;
}
function clock(hhmm){
  var m=/^(\d{1,2}):(\d{2})$/.exec(String(hhmm||""));
  if(!m)return "";
  var h=+m[1],mi=m[2],ap=h>=12?"م":"ص",h12=h%12;if(h12===0)h12=12;
  return ar(h12)+":"+ar(mi)+" "+ap;
}
/* the countdown is written into every node that asked for it, once a second */
var watchers=[];
function paint(){
  var now=Date.now(),nx=next(now);
  for(var i=watchers.length-1;i>=0;i--){
    var w=watchers[i];
    if(!w.el||!document.body.contains(w.el)){watchers.splice(i,1);continue;}
    if(!nx){if(w.c)w.c.textContent="";continue;}
    if(w.n)w.n.textContent=(w.plain?"":"الصلاة القادمة · ")+nx.name;
    if(w.skyEl||w.onSky){var st=skyState(now);
      if(w.ph!==st.p){w.ph=st.p;
        if(w.onSky)w.onSky(st);else{w.skyEl.innerHTML=skySvg(now);w.inEl.style.color=PHASES[st.p].ink;}}
      if(w.onTick)w.onTick();}
    if(w.t)w.t.textContent=w.lat?latin(timeOf(nx)):clock(timeOf(nx));
    if(w.c)w.c.textContent=remaining(nx.at-now,w.lat);
    if(w.w)w.w.textContent="هذا الأسبوع: "+(w.lat?weekCount():ar(weekCount()))+" من "+(w.lat?35:ar(35));
  }
}
function todayStr(){var d=new Date();return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());}
setInterval(paint,1000);
["visibilitychange","focus"].forEach(function(ev){window.addEventListener(ev,function(){setTimeout(paint,50);});});
document.addEventListener("keydown",function(){setTimeout(paint,60);},true);

/* ---- the prayer screen ---- */
/* ---- the week ---- */
var WKEY="siraj_week_v1";
var DAYS=["السبت","الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة"];
var FIVE=["Fajr","Dhuhr","Asr","Maghrib","Isha"];
function dayKeyOf(d){return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());}
function weekStart(){
  var d=new Date(),x=new Date(d.getFullYear(),d.getMonth(),d.getDate());
  x.setDate(x.getDate()-((x.getDay()+1)%7));   /* Saturday starts the week */
  return x;
}
function weekDays(){
  var s0=weekStart(),out=[];
  for(var i=0;i<7;i++){var d=new Date(s0.getFullYear(),s0.getMonth(),s0.getDate()+i);out.push(d);}
  return out;
}
function ticks(){return store(WKEY)||{};}
function isTicked(day,k){var t=ticks();return !!(t[day]&&t[day][k]);}
function setTick(day,k,on){
  var t=ticks();
  if(!t[day])t[day]={};
  if(on)t[day][k]=1;else delete t[day][k];
  if(!Object.keys(t[day]).length)delete t[day];
  store(WKEY,t);
}
function weekCount(){
  var t=ticks(),n=0;
  weekDays().forEach(function(d){
    var k=dayKeyOf(d),row=t[k];
    if(!row)return;
    FIVE.forEach(function(p){if(row[p])n++;});
  });
  return n;
}
/* ---- the adhan ---- */
var AKEY="siraj_adhan_v1";
function adhanSet(){
  var a=store(AKEY)||{};
  if(!a.on)a.on={Fajr:1,Dhuhr:1,Asr:1,Maghrib:1,Isha:1};
  if(a.iq==null)a.iq=10;
  return a;
}
function adhanSave(a){store(AKEY,a);}
var adhanAudio=null,adhanBanner=null,fired={};
function adhanStop(){
  if(adhanAudio){try{adhanAudio.pause();adhanAudio.currentTime=0;}catch(e){}adhanAudio=null;}
  if(adhanBanner&&adhanBanner.parentNode)adhanBanner.parentNode.removeChild(adhanBanner);
  adhanBanner=null;
}
function adhanPlay(nx,now){
  var a=adhanSet();
  try{if(window.Rattel&&Rattel.state&&Rattel.state().playing)Rattel.stop();}catch(e){}
  try{if(window.Quran&&Quran.state&&Quran.state().playing)Quran.stop();}catch(e){}
  try{
    adhanAudio=new Audio("audio/adhan.mp3");
    adhanAudio.volume=1;
    adhanAudio.play();
  }catch(e){}
  adhanStopBannerOnly();
  var b=el("div","sphbanner");
  b.appendChild(el("div","sphb-n","حان الآن وقت "+nx.name));
  b.appendChild(el("div","sphb-t",clock(timeOf(nx))));
  b.appendChild(el("div","sphb-i","الإقامة بعد "+ar(a.iq)+" "+(a.iq===1?"دقيقة":(a.iq===2?"دقيقتان":(a.iq<=10?"دقائق":"دقيقة")))));
  b.appendChild(el("div","sphb-h","OK لإسكات الأذان"));
  b.onclick=function(){adhanStop();};
  document.getElementById("app").appendChild(b);
  adhanBanner=b;
  setTimeout(function(){if(adhanBanner===b){b.classList.add("fade");}},20000);
}
function adhanStopBannerOnly(){
  if(adhanBanner&&adhanBanner.parentNode)adhanBanner.parentNode.removeChild(adhanBanner);
  adhanBanner=null;
}
/* fires once, on the minute of the prayer, while the app is open. Nothing here
 * can wake a sleeping TV or run with the app closed, and the screen says so. */
function adhanCheck(){
  var now=Date.now(),nx=next(now-60000);
  if(!nx)return;
  var k=nx.day+"/"+nx.key;
  if(now-nx.at<0||now-nx.at>60000)return;
  if(fired[k])return;
  var a=adhanSet();
  if(!a.on[nx.key])return;
  fired[k]=1;
  adhanPlay(nx,now);
}
document.addEventListener("keydown",function(e){
  if(!adhanBanner)return;
  var k=e.keyCode||0;
  if(k===13||k===461||k===27||k===8){adhanStop();e.stopPropagation();e.preventDefault();}
},true);
setInterval(adhanCheck,1000);
/* ---- the sky over the next prayer ----
 * Drawn, not photographed: a gradient, two ridges and a sun or a moon placed by
 * the clock, built as an SVG string. Nothing to fetch, nothing to licence, sharp
 * at any size, and it changes through the day, so Fajr is a dawn, Maghrib a low
 * sun and Isha stars. The palette is the app's own green and gold.
 */
var PHASES={
  night:{top:"#0a2a22",mid:"#12382c",bot:"#1d4a38",ink:"#f8f1df",star:1,sil1:"#07211a",sil2:"#0d2f24",sun:"#f6eeda"},
  dawn:{top:"#123a30",mid:"#6b5a48",bot:"#e0a866",ink:"#f8f1df",star:.28,sil1:"#0e2c22",sil2:"#17392b",sun:"#f6d79a"},
  morning:{top:"#93b8a6",mid:"#cfd0ac",bot:"#e8d9b6",ink:"#0d3a2e",star:0,sil1:"#2f5c47",sil2:"#3f6d55",sun:"#fff2cf"},
  noon:{top:"#9dc2ae",mid:"#d2dfc4",bot:"#ecdfbe",ink:"#0d3a2e",star:0,sil1:"#356248",sil2:"#46755c",sun:"#fff6da"},
  late:{top:"#a2bd97",mid:"#ddc99c",bot:"#e8c184",ink:"#0d3a2e",star:0,sil1:"#3a6349",sil2:"#4b7458",sun:"#ffd79a"},
  dusk:{top:"#16352a",mid:"#7a4a35",bot:"#e0913f",ink:"#f8f1df",star:.15,sil1:"#0f2c22",sil2:"#16382b",sun:"#f7b45c"}
};
var SKYW=1672,SKYH=396;
/* the same stars every time: a fixed seed, so the sky does not flicker between
   two redraws of the same night */
var STARS=(function(){
  var s=20261227,out=[];
  for(var i=0;i<96;i++){
    s=(s*1103515245+12345)%2147483648;var x=Math.round((s/2147483648)*SKYW);
    s=(s*1103515245+12345)%2147483648;var y=Math.round((s/2147483648)*248);
    s=(s*1103515245+12345)%2147483648;out.push([x,y,(s/2147483648)*1.5+0.6]);
  }
  return out;
})();
/* today's six times as real instants, from the same cached month the screen uses */
function todayTimes(now){
  var d=new Date(now||Date.now());
  var key=monthKey(d.getFullYear(),d.getMonth()+1),c=cachedMonth(key);
  if(!c||!c.days)return null;
  var p=dayKeyOf(d),day=null;
  for(var i=0;i<c.days.length;i++)if(c.days[i].day===p){day=c.days[i];break;}
  if(!day||!day.times)return null;
  var out={};
  ["Fajr","Sunrise","Dhuhr","Asr","Maghrib","Isha"].forEach(function(k){
    if(day.times[k])out[k.toLowerCase()]=instant(day.day,day.times[k],day.suffix);
  });
  if(!out.fajr||!out.maghrib)return null;
  return out;
}
/* which sky belongs to this instant, and how far through that stretch we are */
function skyState(now){
  now=now||Date.now();
  var t=todayTimes(now);
  if(!t)return {p:"night",k:0};
  if(now<t.fajr)return {p:"night",k:0};
  if(t.sunrise&&now<t.sunrise)return {p:"dawn",k:(now-t.fajr)/(t.sunrise-t.fajr)};
  if(now<t.dhuhr)return {p:"morning",k:t.sunrise?(now-t.sunrise)/(t.dhuhr-t.sunrise):.5};
  if(now<t.asr)return {p:"noon",k:(now-t.dhuhr)/(t.asr-t.dhuhr)};
  if(now<t.maghrib)return {p:"late",k:(now-t.asr)/(t.maghrib-t.asr)};
  if(t.isha&&now<t.isha)return {p:"dusk",k:(now-t.maghrib)/(t.isha-t.maghrib)};
  return {p:"night",k:0};
}
/* the sun climbs through the day and sets through dusk; the moon hangs at night */
function skyPos(p,k){
  if(p==="night")return {x:420,y:104,r:26,moon:1};
  if(p==="dawn")return {x:300+200*k,y:SKYH-62-96*k,r:30};
  if(p==="morning")return {x:560+160*k,y:SKYH-310+90*k,r:32};
  if(p==="noon")return {x:700,y:78,r:34};
  if(p==="late")return {x:760+120*k,y:100+120*k,r:34};
  return {x:760-160*k,y:SKYH-160+140*k,r:32};
}
function hexToRgb(h){return [parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];}
function lerpHex(a,b,t){
  var A=hexToRgb(a),B=hexToRgb(b),o="#";
  for(var i=0;i<3;i++){var v=Math.round(A[i]+(B[i]-A[i])*t);o+=("0"+v.toString(16)).slice(-2);}
  return o;
}
/* the sky's own colour at a height, so a shape drawn over it can disappear into
   it: the moon's bite is painted in this, not in a guessed dark */
function skyColorAt(ph,y){
  var f=y/SKYH;
  if(f<=0.55)return lerpHex(ph.top,ph.mid,f/0.55);
  return lerpHex(ph.mid,ph.bot,(f-0.55)/0.45);
}
function ridge(y,color){
  return '<path d="M0 '+SKYH+' L0 '+y+' C180 '+(y-42)+',320 '+(y+20)+',470 '+y+
    ' C620 '+(y-32)+',760 '+(y+26)+',900 '+(y-4)+
    ' C1040 '+(y-40)+',1180 '+(y+16)+',1330 '+(y-18)+
    ' C1450 '+(y-40)+',1580 '+(y+12)+','+SKYW+' '+y+
    ' L'+SKYW+' '+SKYH+' Z" fill="'+color+'"/>';
}
function skySvg(now){
  var s=skyState(now),ph=PHASES[s.p],sp=skyPos(s.p,s.k),g=[];
  g.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+SKYW+' '+SKYH+'" preserveAspectRatio="none" aria-hidden="true">');
  g.push('<defs><linearGradient id="skg" x1="0" y1="0" x2="0" y2="1">'+
    '<stop offset="0" stop-color="'+ph.top+'"/><stop offset="0.55" stop-color="'+ph.mid+'"/>'+
    '<stop offset="1" stop-color="'+ph.bot+'"/></linearGradient>'+
    '<radialGradient id="sgl"><stop offset="0" stop-color="'+ph.sun+'" stop-opacity="0.5"/>'+
    '<stop offset="1" stop-color="'+ph.sun+'" stop-opacity="0"/></radialGradient></defs>');
  g.push('<rect x="0" y="0" width="'+SKYW+'" height="'+SKYH+'" fill="url(#skg)"/>');
  if(ph.star>0)STARS.forEach(function(st){
    g.push('<circle cx="'+st[0]+'" cy="'+st[1]+'" r="'+st[2].toFixed(1)+'" fill="#f8f1df" opacity="'+ph.star+'"/>');
  });
  g.push('<circle cx="'+sp.x+'" cy="'+sp.y+'" r="'+(sp.r*(sp.moon?2.6:4))+'" fill="url(#sgl)" opacity="'+(sp.moon?".55":"1")+'"/>');
  g.push('<circle cx="'+sp.x+'" cy="'+sp.y+'" r="'+sp.r+'" fill="'+ph.sun+'"/>');
  if(sp.moon)g.push('<circle cx="'+(sp.x+sp.r*0.55)+'" cy="'+(sp.y-sp.r*0.22)+'" r="'+(sp.r*0.94)+'" fill="'+skyColorAt(ph,sp.y)+'"/>');
  g.push(ridge(SKYH-96,ph.sil1));
  g.push(ridge(SKYH-52,ph.sil2));
  g.push('</svg>');
  return g.join("");
}
/* the same sky on the cover's card. The card is a plaque, not a 1672-wide band,
 * so the phase is laid out for the card's own box instead of being squeezed
 * into it: the same palette, the same stars, the sun or moon in the same place
 * for this hour, and the same two ridges along the foot. */
function skySvgCard(now,W,H){
  W=W||440;H=H||262;
  var s=skyState(now),ph=PHASES[s.p],sp=skyPos(s.p,s.k),g=[];
  var cx=sp.x/SKYW*W,cy=sp.y/SKYH*H,sr=Math.max(9,sp.r*(H/SKYH));
  g.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="xMidYMid slice" aria-hidden="true">');
  g.push('<defs><linearGradient id="ckg" x1="0" y1="0" x2="0" y2="1">'+
    '<stop offset="0" stop-color="'+ph.top+'"/><stop offset="0.55" stop-color="'+ph.mid+'"/>'+
    '<stop offset="1" stop-color="'+ph.bot+'"/></linearGradient>'+
    '<radialGradient id="ckl"><stop offset="0" stop-color="'+ph.sun+'" stop-opacity="0.5"/>'+
    '<stop offset="1" stop-color="'+ph.sun+'" stop-opacity="0"/></radialGradient></defs>');
  g.push('<rect x="0" y="0" width="'+W+'" height="'+H+'" fill="url(#ckg)"/>');
  if(ph.star>0)STARS.forEach(function(st){
    if(st[1]>248)return;
    g.push('<circle cx="'+(st[0]/SKYW*W).toFixed(1)+'" cy="'+(st[1]/SKYH*H).toFixed(1)+
      '" r="'+Math.max(0.9,st[2]).toFixed(1)+'" fill="#f8f1df" opacity="'+ph.star+'"/>');
  });
  g.push('<circle cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" r="'+(sr*(sp.moon?2.6:4)).toFixed(1)+
    '" fill="url(#ckl)" opacity="'+(sp.moon?".55":"1")+'"/>');
  g.push('<circle cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" r="'+sr.toFixed(1)+'" fill="'+ph.sun+'"/>');
  if(sp.moon)g.push('<circle cx="'+(cx+sr*0.55).toFixed(1)+'" cy="'+(cy-sr*0.22).toFixed(1)+
    '" r="'+(sr*0.94).toFixed(1)+'" fill="'+skyColorAt(ph,sp.y)+'"/>');
  function cardRidge(y,color,a,b,c2,d,e){
    return '<path d="M0 '+H+' L0 '+y.toFixed(1)+
      ' C'+(W*a).toFixed(1)+' '+(y-H*.10).toFixed(1)+','+(W*b).toFixed(1)+' '+(y+H*.05).toFixed(1)+','+(W*c2).toFixed(1)+' '+y.toFixed(1)+
      ' C'+(W*d).toFixed(1)+' '+(y-H*.08).toFixed(1)+','+(W*e).toFixed(1)+' '+(y+H*.05).toFixed(1)+','+W+' '+(y-H*.03).toFixed(1)+
      ' L'+W+' '+H+' Z" fill="'+color+'"/>';
  }
  /* the card's text runs down to the ridges, and the day's ink is the app's
     green: on the day phases the hills are lifted towards the sky's own foot so
     the last line still reads, and at night they stay the hero's silhouettes */
  var r1=ph.sil1,r2=ph.sil2;
  if(ph.ink!=="#f8f1df"){r1=lerpHex(ph.sil1,ph.bot,0.55);r2=lerpHex(ph.sil2,ph.bot,0.42);}
  g.push(cardRidge(H*0.74,r1,0.18,0.32,0.47,0.64,0.80));
  g.push(cardRidge(H*0.88,r2,0.24,0.40,0.56,0.72,0.86));
  g.push('</svg>');
  return g.join("");
}

var view={mode:"today",y:0,m:0};
var lastHost=null,lastBack=null;
var MONTHS=["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
function render(host,onBack){
  lastHost=host;lastBack=onBack;
  if(view.mode==="month")return renderMonth(host,onBack);
  if(view.mode==="week")return renderWeek(host,onBack);
  if(view.mode==="adhan")return renderAdhan(host,onBack);
  host.textContent="";
  var w=el("div","qwrap spwrap");
  /* its own header line: the shared three-line header is taller than the strip
     it sits in, and the title ran into the rule under it */
  var head=el("div","sphead");
  head.appendChild(el("div","sphead-t","مواقيت الصلاة"));
  head.appendChild(el("div","sphead-s",CITY.ar+" · اليوم"));
  var tools=el("div","sphead-b");
  var mbtn=el("button","qrec f spmonth","جدول الشهر");
  mbtn.type="button";
  mbtn.onclick=function(){view.mode="month";render(host,onBack);};
  var wbtn=el("button","qrec f spweek","حصاد الأسبوع");
  wbtn.type="button";
  wbtn.onclick=function(){view.mode="week";render(host,onBack);};
  var abtn=el("button","qrec f spadhan","الأذان");
  abtn.type="button";
  abtn.onclick=function(){view.mode="adhan";render(host,onBack);};
  var back=el("button","qrec f spback","رجوع");
  back.type="button";back.onclick=onBack;
  tools.appendChild(abtn);tools.appendChild(wbtn);tools.appendChild(mbtn);tools.appendChild(back);
  head.appendChild(tools);
  w.appendChild(head);
  /* the next prayer is the whole top of the screen: a sky drawn for this hour,
     the name and the time over it, the countdown under them. Nothing is fetched
     here; the gradient, the ridges and the sun or moon are generated below. */
  var st0=skyState(Date.now());
  var hero=el("div","sphero");
  var skyEl=el("div","spsky");
  skyEl.innerHTML=skySvg(Date.now());
  hero.appendChild(skyEl);
  var hi=el("div","sphero-in");
  hi.style.color=PHASES[st0.p].ink;
  var hn=el("div","sphero-n",""),ht=el("div","sphero-t",""),hc=el("div","sphero-c","");
  hi.appendChild(hn);hi.appendChild(ht);hi.appendChild(hc);
  hero.appendChild(hi);
  w.appendChild(hero);
  var five=el("div","spfive");
  w.appendChild(five);
  /* the night, in thirds: Maghrib to Fajr, which is the night the API measures */
  var row=el("div","sprow");
  w.appendChild(row);
  var night=el("div","spnight");
  row.appendChild(night);
  var qib=el("div","spqibla");
  row.appendChild(qib);
  var qText=el("div","spq-text","");
  qib.appendChild(dial());
  qib.appendChild(qText);
  var note=el("div","spnote","");
  w.appendChild(note);
  host.appendChild(w);
  safeMargins(w);
  paintQibla(qText);
  try{back.focus({preventScroll:true});}catch(e){back.focus();}
  var rec={el:hero,n:hn,c:hc};
  function paintCard(){
    var nx=next(Date.now());
    if(!nx){hn.textContent="";ht.textContent="";hc.textContent="";return;}
    hn.textContent=nx.name;
    ht.textContent=latin(timeOf(nx));
    hc.textContent=remaining(nx.at-Date.now(),1);
  }
  /* the night is Maghrib to the next Fajr, and the thirds are counted on that
     night. The API's own midnight runs sunset to sunrise, which is a different
     night, so it is computed here from the two times the screen already shows. */
  function paintNight(data){
    night.textContent="";
    if(!data||!data.times||!data.times.Maghrib)return;
    var c=cachedMonth(monthKey(+data.day.split("-")[0],+data.day.split("-")[1])),nextFajr=null;
    if(c&&c.days){
      for(var i=0;i<c.days.length;i++){
        if(c.days[i].day===data.day&&c.days[i+1]&&c.days[i+1].times.Fajr){nextFajr=c.days[i+1];break;}
      }
    }
    if(!nextFajr)return;
    var start=instant(data.day,data.times.Maghrib,data.suffix);
    var end=instant(nextFajr.day,nextFajr.times.Fajr,nextFajr.suffix);
    var nightMs=end-start;
    if(!(nightMs>0))return;
    var cells=[["منتصف الليل",start+nightMs/2],["الثلث الأخير يبدأ",start+nightMs*2/3],["ينتهي بالفجر",end]];
    cells.forEach(function(cell2){
      var box=el("div","spn-cell");
      box.appendChild(el("div","spn-l",cell2[0]));
      box.appendChild(el("div","spn-v",clockAt(cell2[1])));
      night.appendChild(box);
    });
  }
  /* the five prayers in one row, each with a tick. The tick is the tracker: one
     press marks the prayer in the same store the week screen reads, so the count
     on the cover and the week table agree, and a restart keeps it. */
  function paintFive(data){
    five.textContent="";
    var nx=next(Date.now()),dk=todayStr();
    FIVE.forEach(function(k){
      var row=ROWS.filter(function(r){return r[0]===k;})[0];
      var on=isTicked(dk,k);
      var c=el("div","spf"+(nx&&nx.key===k?" next":"")+(on?" done":""));
      c.appendChild(el("div","spf-n",row[1]));
      c.appendChild(el("div","spf-t",(data&&data.times&&data.times[k])?clock(data.times[k]):"—"));
      var b=el("button","spf-b f"+(on?" on":""),"✓");
      b.type="button";
      b.setAttribute("aria-label","علّم صلاة "+row[1]);
      b.onclick=function(){
        setTick(dk,k,!isTicked(dk,k));
        paintFive(data);
        paint();
        var again=five.querySelectorAll(".spf-b")[FIVE.indexOf(k)];
        if(again){try{again.focus({preventScroll:true});}catch(e){again.focus();}}
      };
      c.appendChild(b);
      five.appendChild(c);
    });
  }
  function show(data){
    if(!data||!data.times){
      note.textContent="لم تصل المواقيت من الشبكة، ولا يوجد محفوظ لهذا الشهر. جرّب مرة أخرى بعد قليل.";
      paintCard();
      return;
    }
    paintFive(data);
    paintNight(data);
    note.textContent="بتوقيت "+CITY.ar+" · الطريقة المصرية"+(data.hijri?" · "+ar(data.hijri):"");
    paintCard();
  }
  watchers.push({el:hero,n:hn,t:ht,c:hc,plain:1,lat:1,hero:1,skyEl:skyEl,inEl:hi,ph:st0.p});
  var d0=new Date(),cached=cachedMonth(monthKey(d0.getFullYear(),d0.getMonth()+1));
  if(cached&&cached.days){
    var tdy=todayStr(),hit=null;
    cached.days.forEach(function(d){if(d.day===tdy)hit=d;});
    if(hit)show(hit);
  }
  if(!note.textContent)note.textContent="جارٍ جلب المواقيت...";
  loadMonth(d0.getFullYear(),d0.getMonth()+1,function(mo){
    if(!mo){show(null);return;}
    var tdy=todayStr(),hit=null;
    mo.days.forEach(function(d){if(d.day===tdy)hit=d;});
    if(hit)show(hit);
    else if(mo.days.length)show(mo.days[0]);
  });
  return w;
}

/* the dial: a circle with the four directions, and a needle at the bearing */
function dial(){
  var deg=qibla(CITY.lat,CITY.lon);
  var box=el("div","spq-dial");
  var svg='<svg viewBox="0 0 120 120" width="120" height="120" aria-hidden="true">'+
    '<circle cx="60" cy="60" r="56" fill="none" stroke="#c9ab6d" stroke-width="1.5"/>'+
    '<circle cx="60" cy="60" r="48" fill="none" stroke="rgba(201,171,109,.45)" stroke-width="1"/>';
  for(var i=0;i<24;i++){
    var a=i*15*Math.PI/180,r1=i%6===0?44:47,r2=49;
    svg+='<line x1="'+(60+Math.sin(a)*r1).toFixed(1)+'" y1="'+(60-Math.cos(a)*r1).toFixed(1)+'" x2="'+(60+Math.sin(a)*r2).toFixed(1)+'" y2="'+(60-Math.cos(a)*r2).toFixed(1)+'" stroke="'+(i%6===0?"#a8813a":"rgba(168,129,58,.55)")+'" stroke-width="'+(i%6===0?1.8:1)+'"/>';
  }
  svg+='<text x="60" y="15" text-anchor="middle" font-size="11" fill="#16352a" font-family="NotoSansArabic,sans-serif">ش</text>'+
       '<text x="60" y="112" text-anchor="middle" font-size="11" fill="#435d4f" font-family="NotoSansArabic,sans-serif">ج</text>'+
       '<text x="110" y="64" text-anchor="middle" font-size="11" fill="#435d4f" font-family="NotoSansArabic,sans-serif">ق</text>'+
       '<text x="10" y="64" text-anchor="middle" font-size="11" fill="#435d4f" font-family="NotoSansArabic,sans-serif">غ</text>'+
       '<g transform="rotate('+deg+' 60 60)">'+
       '<line x1="60" y1="60" x2="60" y2="16" stroke="#a8813a" stroke-width="3" stroke-linecap="round"/>'+
       '<path d="M60 8 L65 18 L55 18 Z" fill="#a8813a"/>'+
       '</g>'+
       '<circle cx="60" cy="60" r="3.2" fill="#16352a"/></svg>';
  box.innerHTML=svg;
  return box;
}
function paintQibla(node){
  if(!node)return;
  var deg=qibla(CITY.lat,CITY.lon);
  node.textContent="";
  node.appendChild(el("div","spq-t","اتجاه القبلة من "+CITY.ar));
  node.appendChild(el("div","spq-v",ar(deg)+"° من الشمال"));
  node.appendChild(el("div","spq-h","البوصلة على الشمال، والقبلة في اتجاه السهم"));
}
/* the app draws on a canvas that its own stage insets and scales, so a 96 px
 * margin written in CSS lands wherever the stage happens to be. This measures
 * the glass and pads the screen to 96 px from it on both sides. */
function safeMargins(node){
  try{
    var app=document.getElementById("app");if(!app||!node)return;
    var a=app.getBoundingClientRect(),r=node.getBoundingClientRect();
    if(!a.width)return;
    var k=a.width/1920;
    var leftGap=(r.left-a.left)/k,rightGap=(a.right-r.right)/k;
    node.style.boxSizing="border-box";
    node.style.paddingLeft=Math.max(0,Math.round(96-leftGap))+"px";
    node.style.paddingRight=Math.max(0,Math.round(96-rightGap))+"px";
  }catch(e){}
}
/* ---- the month ---- */
function renderMonth(host,onBack){
  host.textContent="";
  var now=new Date();
  if(!view.y){view.y=now.getFullYear();view.m=now.getMonth()+1;}
  var w=el("div","qwrap");
  var head=el("div","sphead");
  head.appendChild(el("div","sphead-t","جدول الشهر"));
  var nav=el("div","spnav");
  var prev=el("button","qrec f spnav-b","الشهر السابق");
  var next=el("button","qrec f spnav-b","الشهر التالي");
  var back=el("button","qrec f spback","رجوع");
  prev.onclick=function(){step(-1);};next.onclick=function(){step(1);};
  back.onclick=function(){view.mode="today";render(host,onBack);};
  nav.appendChild(prev);nav.appendChild(next);nav.appendChild(back);
  head.appendChild(nav);
  w.appendChild(head);
  var title=el("div","spm-title","");
  w.appendChild(title);
  var body=el("div","spm-body","");
  w.appendChild(body);
  var note=el("div","spnote","");
  w.appendChild(note);
  host.appendChild(w);
  safeMargins(w);
  function step(d){
    var m=view.m+d,y=view.y;
    if(m<1){m=12;y--;}if(m>12){m=1;y++;}
    view.m=m;view.y=y;render(host,onBack);
  }
  function paint(mo){
    body.textContent="";
    if(!mo||!mo.days||!mo.days.length){note.textContent="لم يصل جدول هذا الشهر من الشبكة. جرّب مرة أخرى بعد قليل.";return;}
    var hijri=(mo.days[0]&&mo.days[0].hijri)?mo.days[0].hijri.replace(/^\S+\s*/,""):"";
    title.textContent=MONTHS[view.m-1]+" "+ar(view.y)+(hijri?" · "+ar(hijri):"");
    var today=todayStr();
    var half=Math.ceil(mo.days.length/2);
    [mo.days.slice(0,half),mo.days.slice(half)].forEach(function(part){
      var tbl=el("table","spm-t");
      var hr=el("tr","");
      ["اليوم","الفجر","الشروق","الظهر","العصر","المغرب","العشاء"].forEach(function(h){hr.appendChild(el("th","",h));});
      tbl.appendChild(hr);
      part.forEach(function(d){
        var tr=el("tr",d.day===today?"on":"");
        tr.appendChild(el("td","spm-d",ar(+d.day.split("-")[2])));
        ["Fajr","Sunrise","Dhuhr","Asr","Maghrib","Isha"].forEach(function(k){
          tr.appendChild(el("td","",d.times[k]?clock(d.times[k]):""));
        });
        tbl.appendChild(tr);
      });
      body.appendChild(tbl);
    });
    note.textContent="بتوقيت "+CITY.ar+" · الطريقة المصرية";
  }
  var cached=cachedMonth(monthKey(view.y,view.m));
  if(cached)paint(cached); else note.textContent="جارٍ جلب جدول الشهر...";
  loadMonth(view.y,view.m,function(mo){paint(mo);});
  try{back.focus({preventScroll:true});}catch(e){back.focus();}
  return w;
}
/* the week: five prayers a day, seven days, ticked by hand. The app never marks
 * a prayer for him: it cannot know what he prayed. */
function renderWeek(host,onBack){
  host.textContent="";
  var w=el("div","qwrap");
  var head=el("div","sphead");
  head.appendChild(el("div","sphead-t","حصاد الأسبوع"));
  var nav=el("div","spnav");
  var back=el("button","qrec f spback","رجوع");
  back.onclick=function(){view.mode="today";render(host,onBack);};
  nav.appendChild(back);head.appendChild(nav);
  w.appendChild(head);
  var count=el("div","spw-count","");
  w.appendChild(count);
  var grid=el("table","spw-t");
  w.appendChild(grid);
  var note=el("div","spnote","علّم ما صلّيت بيدك: OK على المربع، ورجوع يعود إلى المواقيت.");
  w.appendChild(note);
  host.appendChild(w);
  safeMargins(w);
  function paint(){
    grid.textContent="";
    var hr=el("tr","");
    hr.appendChild(el("th","spw-h",""));
    var days=weekDays(),today=dayKeyOf(new Date());
    days.forEach(function(d){
      var th=el("th","spw-h"+(dayKeyOf(d)===today?" on":""),DAYS[(d.getDay()+1)%7]);
      th.appendChild(el("div","spw-d",ar(d.getDate())));
      hr.appendChild(th);
    });
    grid.appendChild(hr);
    FIVE.forEach(function(k){
      var tr=el("tr","");
      tr.appendChild(el("th","spw-p",ROWS.filter(function(r){return r[0]===k;})[0][1]));
      days.forEach(function(d){
        var dk=dayKeyOf(d),on=isTicked(dk,k);
        var td=el("td","spw-c");
        var b=el("button","spw-b f"+(on?" on":""),on?"✓":"");
        b.type="button";
        b.onclick=function(){setTick(dk,k,!isTicked(dk,k));paint();try{b.focus();}catch(e){}};
        td.appendChild(b);tr.appendChild(td);
      });
      grid.appendChild(tr);
    });
    count.textContent="هذا الأسبوع: "+ar(weekCount())+" من "+ar(35);
  }
  paint();
  try{back.focus({preventScroll:true});}catch(e){back.focus();}
  return w;
}
/* the adhan switches and the iqamah offset, kept on the device */
function renderAdhan(host,onBack){
  host.textContent="";
  var w=el("div","qwrap");
  var head=el("div","sphead");
  head.appendChild(el("div","sphead-t","الأذان والإقامة"));
  var nav=el("div","spnav");
  var back=el("button","qrec f spback","رجوع");
  back.onclick=function(){view.mode="today";render(host,onBack);};
  nav.appendChild(back);head.appendChild(nav);
  w.appendChild(head);
  var body=el("div","spa-body");
  w.appendChild(body);
  var note=el("div","spnote","الأذان يسمع داخل التطبيق فقط، والتلفاز نائم أو التطبيق مغلق لا أذان فيه.");
  w.appendChild(note);
  host.appendChild(w);
  safeMargins(w);
  function paint(){
    body.textContent="";
    var a=adhanSet();
    ROWS.forEach(function(r){
      if(!r[2])return;
      var row=el("div","spa-row");
      row.appendChild(el("div","spa-n",r[1]));
      var b=el("button","spa-b f"+(a.on[r[0]]?" on":""),a.on[r[0]]?"مفعّل":"موقوف");
      b.type="button";
      b.onclick=function(){a.on[r[0]]=a.on[r[0]]?0:1;adhanSave(a);paint();};
      row.appendChild(b);
      body.appendChild(row);
    });
    var iq=el("div","spa-row spa-iq");
    iq.appendChild(el("div","spa-n","الإقامة بعد الأذان"));
    var minus=el("button","spa-st f","−"),plus=el("button","spa-st f","+");
    var val=el("div","spa-v",ar(a.iq)+" "+(a.iq===1?"دقيقة":(a.iq===2?"دقيقتان":(a.iq<=10?"دقائق":"دقيقة"))));
    minus.onclick=function(){a.iq=Math.max(0,a.iq-1);adhanSave(a);paint();};
    plus.onclick=function(){a.iq=Math.min(60,a.iq+1);adhanSave(a);paint();};
    iq.appendChild(minus);iq.appendChild(val);iq.appendChild(plus);
    body.appendChild(iq);
  }
  paint();
  try{back.focus({preventScroll:true});}catch(e){back.focus();}
  return w;
}
/* Back inside the prayer screen: the month returns to today, and only then does
   the press leave for the radio */
function back(){
  if(view.mode==="month"||view.mode==="week"||view.mode==="adhan"){view.mode="today";if(lastHost)render(lastHost,lastBack);return true;}
  return false;
}
/* ---- the card on the home ---- */
/* 0.1.24: the cover's plate is the one big image the app decodes, and it is the
   screen's first paint. The sky used to be built in the same turn as the card,
   so the two fought for that frame. The sky is now built once the plate is up,
   and a timer keeps the card from ever going without one. */
function whenPlateUp(fn){
  var done=false,go=function(){if(done)return;done=true;try{fn();}catch(e){}};
  var im=null;
  try{im=document.querySelector("#content .qbook .qbk-cover")||document.querySelector(".qbook .qbk-cover");}catch(e){}
  var after=function(){if(window.requestAnimationFrame)requestAnimationFrame(function(){requestAnimationFrame(go);});else setTimeout(go,0);};
  if(!im||(im.complete&&im.naturalWidth)){after();return;}
  im.addEventListener("load",after,{once:true});
  im.addEventListener("error",go,{once:true});
  setTimeout(go,1500);
}
function homeCard(root){
  if(!root)return;
  var wrap=root.querySelector(".qbookwrap");
  if(!wrap||wrap.querySelector(".sphome"))return;
  var c=el("button","sphome f sky","");
  c.type="button";c.id="siraj-home-prayer";
  var n=el("div","sphome-n",""),t=el("div","sphome-t",""),x=el("div","sphome-c","");
  var k=el("div","sphome-w","");
  /* the same sky the prayer screen draws, over the card, behind its text */
  var sky=el("div","sphome-sky",""),box=el("div","sphome-in","");
  box.appendChild(n);box.appendChild(t);box.appendChild(x);box.appendChild(k);
  c.appendChild(sky);c.appendChild(box);
  c.onclick=function(){
    try{__app.st.tab="prayer";__app.st.view="rows";__app.render();}catch(e){}
  };
  wrap.appendChild(c);
  safeMarginsCard(c,wrap);
  /* the card sits beside the hero on the cover, so it prints the same Latin
     digits the hero does; a clock time next to the hero must not disagree */
  /* the card's height comes from its text, so the sky is measured and drawn
     after the text is in it, and redrawn only when the card's own box changes */
  var ph0=skyState(Date.now()),lastW=0,lastH=0;
  function drawSky(force){
    var app=document.getElementById("app"),k=1,r=c.getBoundingClientRect();
    try{if(app&&app.getBoundingClientRect().width)k=app.getBoundingClientRect().width/1920;}catch(e){}
    var W=Math.round(r.width/k)||440,H=Math.round(r.height/k)||262;
    if(!force&&W===lastW&&H===lastH)return;
    lastW=W;lastH=H;
    var st=skyState(Date.now());
    sky.innerHTML=skySvgCard(Date.now(),W,H);
    c.classList.toggle("sphome-day",PHASES[st.p].ink!=="#f8f1df");
  }
  watchers.push({el:c,n:n,t:t,c:x,w:k,lat:1,skyEl:sky,ph:ph0.p,
    onSky:function(){drawSky(true);},onTick:function(){drawSky(false);}});
  var nx=next(Date.now());
  if(nx){n.textContent="الصلاة القادمة · "+nx.name;t.textContent=latin(timeOf(nx));x.textContent=remaining(nx.at-Date.now(),1);}
  paint();
  whenPlateUp(function(){
    drawSky(true);
    if(window.requestAnimationFrame)requestAnimationFrame(function(){drawSky(true);});
  });
}
function safeMarginsCard(c,wrap){
  try{
    var app=document.getElementById("app");if(!app||!c||!wrap)return;
    var a=app.getBoundingClientRect(),r=wrap.getBoundingClientRect();
    if(!a.width)return;
    var k=a.width/1920;
    var gap=(r.left-a.left)/k;
    c.style.left=Math.max(0,Math.round(96-gap))+"px";
  }catch(e){}
}
/* the month is fetched once at start so the home card has something to show,
 * and again when the month turns over */
function warm(){
  var d=new Date();
  loadMonth(d.getFullYear(),d.getMonth()+1,function(){paint();});
}
warm();
window.SirajPrayer={render:render,homeCard:homeCard,next:next,remaining:remaining,clock:clock,city:CITY,qibla:qibla,back:back,weekCount:weekCount,adhanCheck:adhanCheck,adhanStop:adhanStop};
})();
