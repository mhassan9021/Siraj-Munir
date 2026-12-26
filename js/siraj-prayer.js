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
var KEY="siraj_prayer_month_v2";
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
function loadMonth(y,m,cb){
  var key=monthKey(y,m),c=store(KEY);
  if(c&&c.key===key&&c.days&&c.days.length){cb(c);return;}
  var u="https://api.aladhan.com/v1/calendar/"+y+"/"+m+"?latitude="+CITY.lat+"&longitude="+CITY.lon+"&method=5";
  var done=0,to=setTimeout(function(){if(!done){done=1;cb(null);}},12000);
  fetch(u).then(function(r){return r.json();}).then(function(j){
    if(done)return;done=1;clearTimeout(to);
    var days=((j&&j.data)||[]).map(parseDay).filter(Boolean);
    if(!days.length){cb(null);return;}
    var out={key:key,y:y,m:m,days:days};
    store(KEY,out);
    cb(out);
  }).catch(function(){if(!done){done=1;clearTimeout(to);cb(null);}});
}
/* every prayer instant of the cached month, in order */
function schedule(){
  var c=store(KEY);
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
  var d=store(KEY);if(!d||!d.days||!nx)return "";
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
  }
}
function todayStr(){var d=new Date();return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());}
setInterval(paint,1000);
["visibilitychange","focus"].forEach(function(ev){window.addEventListener(ev,function(){setTimeout(paint,50);});});
document.addEventListener("keydown",function(){setTimeout(paint,60);},true);

/* ---- the prayer screen ---- */
function render(host,onBack){
  host.textContent="";
  var w=el("div","qwrap");
  /* its own header line: the shared three-line header is taller than the strip
     it sits in, and the title ran into the rule under it */
  var head=el("div","sphead");
  head.appendChild(el("div","sphead-t","مواقيت الصلاة"));
  head.appendChild(el("div","sphead-s",CITY.ar+" · اليوم"));
  var back=el("button","qrec f spback","رجوع");
  back.type="button";back.onclick=onBack;head.appendChild(back);
  w.appendChild(head);
  var card=el("div","spnext");
  var cn=el("div","spnext-n",""),ct=el("div","spnext-t",""),cc=el("div","spnext-c","");
  card.appendChild(cn);card.appendChild(ct);card.appendChild(cc);
  w.appendChild(card);
  var box=el("div","sptimes");
  w.appendChild(box);
  /* the night, in thirds: Maghrib to Fajr, which is the night the API measures */
  var night=el("div","spnight");
  w.appendChild(night);
  var note=el("div","spnote","");
  w.appendChild(note);
  host.appendChild(w);
  safeMargins(w);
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
    var c=store(KEY),nextFajr=null;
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
  var cached=store(KEY),d0=new Date();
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
/* ---- the card on the home ---- */
function homeCard(root){
  if(!root)return;
  var wrap=root.querySelector(".qbookwrap");
  if(!wrap||wrap.querySelector(".sphome"))return;
  var c=el("button","sphome f","");
  c.type="button";c.id="siraj-home-prayer";
  var n=el("div","sphome-n",""),t=el("div","sphome-t",""),x=el("div","sphome-c","");
  c.appendChild(n);c.appendChild(t);c.appendChild(x);
  c.onclick=function(){
    try{__app.st.tab="prayer";__app.st.view="rows";__app.render();}catch(e){}
  };
  wrap.appendChild(c);
  safeMarginsCard(c,wrap);
  watchers.push({el:c,n:n,t:t,c:x});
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
window.SirajPrayer={render:render,homeCard:homeCard,next:next,remaining:remaining,clock:clock,city:CITY};
})();
