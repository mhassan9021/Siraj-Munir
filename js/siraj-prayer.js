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
function unit(n,one,two,few,many){
  if(n===1)return one;
  if(n===2)return two;
  return ar(n)+" "+((n>=3&&n<=10)?few:many);
}
function remaining(ms){
  var s=Math.max(0,Math.round(ms/1000));
  var h=Math.floor(s/3600),m=Math.floor((s%3600)/60),x=s%60;
  var hours=unit(h,"ساعة واحدة","ساعتان","ساعات","ساعة");
  var mins=unit(m,"دقيقة","دقيقتان","دقائق","دقيقة");
  var secs=unit(x,"ثانية","ثانيتان","ثوان","ثانية");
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
    if(w.n)w.n.textContent="الصلاة القادمة · "+nx.name;
    if(w.t)w.t.textContent=clock(timeOf(nx));
    if(w.c)w.c.textContent=remaining(nx.at-now);
    if(w.w)w.w.textContent="هذا الأسبوع: "+ar(weekCount())+" من "+ar(35);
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
var view={mode:"today",y:0,m:0};
var lastHost=null,lastBack=null;
var MONTHS=["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
function render(host,onBack){
  lastHost=host;lastBack=onBack;
  if(view.mode==="month")return renderMonth(host,onBack);
  if(view.mode==="week")return renderWeek(host,onBack);
  if(view.mode==="adhan")return renderAdhan(host,onBack);
  host.textContent="";
  var w=el("div","qwrap");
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
  var card=el("div","spnext");
  var cn=el("div","spnext-n",""),ct=el("div","spnext-t",""),cc=el("div","spnext-c","");
  card.appendChild(cn);card.appendChild(ct);card.appendChild(cc);
  w.appendChild(card);
  var box=el("div","sptimes");
  w.appendChild(box);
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
  var rec={el:card,n:cn,c:cc};
  function paintCard(){
    var nx=next(Date.now());
    if(!nx){cn.textContent="";ct.textContent="";cc.textContent="";return;}
    cn.textContent="الصلاة القادمة · "+nx.name;
    ct.textContent=clock(timeOf(nx));
    cc.textContent=remaining(nx.at-Date.now());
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
  function paintTiles(data){
    box.textContent="";
    ROWS.forEach(function(r){
      var t=data&&data.times?data.times[r[0]]:"";
      if(!t)return;
      var c=el("div","sptile");
      c.appendChild(el("div","spname",r[1]));
      c.appendChild(el("div","sptime",clock(t)));
      box.appendChild(c);
    });
  }
  function show(data){
    if(!data||!data.times){
      note.textContent="لم تصل المواقيت من الشبكة، ولا يوجد محفوظ لهذا الشهر. جرّب مرة أخرى بعد قليل.";
      paintCard();
      return;
    }
    paintTiles(data);
    paintNight(data);
    note.textContent="بتوقيت "+CITY.ar+" · الطريقة المصرية"+(data.hijri?" · "+ar(data.hijri):"");
    paintCard();
  }
  watchers.push({el:card,n:cn,c:cc});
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
      ["اليوم","الفجر","الظهر","العصر","المغرب","العشاء"].forEach(function(h){hr.appendChild(el("th","",h));});
      tbl.appendChild(hr);
      part.forEach(function(d){
        var tr=el("tr",d.day===today?"on":"");
        tr.appendChild(el("td","spm-d",ar(+d.day.split("-")[2])));
        ["Fajr","Dhuhr","Asr","Maghrib","Isha"].forEach(function(k){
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
function homeCard(root){
  if(!root)return;
  var wrap=root.querySelector(".qbookwrap");
  if(!wrap||wrap.querySelector(".sphome"))return;
  var c=el("button","sphome f","");
  c.type="button";c.id="siraj-home-prayer";
  var n=el("div","sphome-n",""),t=el("div","sphome-t",""),x=el("div","sphome-c","");
  var k=el("div","sphome-w","");
  c.appendChild(n);c.appendChild(t);c.appendChild(x);c.appendChild(k);
  c.onclick=function(){
    try{__app.st.tab="prayer";__app.st.view="rows";__app.render();}catch(e){}
  };
  wrap.appendChild(c);
  safeMarginsCard(c,wrap);
  watchers.push({el:c,n:n,t:t,c:x,w:k});
  var nx=next(Date.now());
  if(nx){n.textContent="الصلاة القادمة · "+nx.name;t.textContent=clock(timeOf(nx));x.textContent=remaining(nx.at-Date.now());}
  paint();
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
