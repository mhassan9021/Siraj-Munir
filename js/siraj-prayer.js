/* سراج منير — prayer times, the small honest version.
 *
 * The radio screen's rail carries a "مواقيت الصلاة" item, and in the app it came
 * from that item opened Mimo's prayer screen. This build has no such screen, so
 * the button did nothing. This is that screen, in our own language: today's six
 * times for one city, from the Aladhan API (free, no key), cached for the day so
 * it still shows when the TV is offline.
 *
 * Small on purpose: one city (Cairo by default), one method, today only, and no
 * reminder or adhan yet. Changing the city and the adhan belong with the panels.
 */
(function(){
var ARNUM="٠١٢٣٤٥٦٧٨٩";
var KEY="siraj_prayer_v1";
var CITY={name:"Cairo",country:"Egypt",ar:"القاهرة",tz:"Africa/Cairo"};
var NAMES=[["Fajr","الفجر"],["Sunrise","الشروق"],["Dhuhr","الظهر"],["Asr","العصر"],["Maghrib","المغرب"],["Isha","العشاء"]];
function ar(n){return String(n).replace(/[0-9]/g,function(c){return ARNUM[+c]});}
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e;}
function today(){
  var d=new Date();
  return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2);
}
function cache(){
  try{var o=JSON.parse(localStorage.getItem(KEY)||"{}");return (o&&o.day===today())?o:null;}catch(e){return null;}
}
function save(t,extra){
  try{localStorage.setItem(KEY,JSON.stringify({day:today(),times:t,extra:extra||""}));}catch(e){}
}
function load(cb){
  var c=cache();
  if(c){cb(c);return;}
  var u="https://api.aladhan.com/v1/timingsByCity?city="+encodeURIComponent(CITY.name)+
        "&country="+encodeURIComponent(CITY.country)+"&method=5";
  var done=false;
  var to=setTimeout(function(){if(!done){done=true;cb(null);}},9000);
  fetch(u).then(function(r){return r.json();}).then(function(j){
    if(done)return;done=true;clearTimeout(to);
    var t=(j&&j.data&&j.data.timings)||null;
    var h=(j&&j.data&&j.data.date&&j.data.date.hijri)||null;
    if(!t){cb(null);return;}
    var extra=h?(h.day+" "+h.month.ar+" "+h.year+" هـ"):"";
    save(t,extra);
    cb({day:today(),times:t,extra:extra});
  }).catch(function(){if(!done){done=true;clearTimeout(to);cb(null);}});
}
function hhmm(s){
  var m=/(\d{1,2}):(\d{2})/.exec(String(s||""));
  if(!m)return "";
  var h=+m[1],mi=m[2],ap=h>=12?"م":"ص",h12=h%12;if(h12===0)h12=12;
  return ar(h12)+":"+ar(mi)+" "+ap;
}
function nowMinutes(){var d=new Date();return d.getHours()*60+d.getMinutes();}
function nextName(times){
  var cur=nowMinutes(),best=null;
  for(var i=0;i<NAMES.length;i++){
    var m=/(\d{1,2}):(\d{2})/.exec(String(times[NAMES[i][0]]||""));
    if(!m)continue;
    var v=+m[1]*60+ +m[2];
    if(v>cur&&(!best||v<best.v))best={name:NAMES[i][1],v:v};
  }
  return best?best.name:NAMES[0][1];
}
function render(host,onBack){
  host.textContent="";
  var w=el("div","qwrap");
  var head=el("div","qhead2");
  var mid=el("div","qh-t");
  mid.appendChild(el("div","qeye","مواقيت الصلاة"));
  mid.appendChild(el("div","qtitle","مواقيت الصلاة"));
  mid.appendChild(el("div","qsub2",CITY.ar+" · اليوم"));
  head.appendChild(mid);
  var back=el("button","qrec f spback","رجوع");
  back.type="button";back.onclick=onBack;head.appendChild(back);
  w.appendChild(head);
  var box=el("div","sptimes");
  w.appendChild(box);
  var note=el("div","spnote","");
  w.appendChild(note);
  host.appendChild(w);
  try{back.focus({preventScroll:true});}catch(e){back.focus();}
  function paint(data){
    box.textContent="";
    if(!data||!data.times){
      note.textContent="لم تصل المواقيت من الشبكة، ولا يوجد محفوظ لهذا اليوم. جرّب مرة أخرى بعد قليل.";
      return;
    }
    var nx=nextName(data.times);
    NAMES.forEach(function(n){
      var t=data.times[n[0]];
      if(!t)return;
      var c=el("div","sptile"+(n[1]===nx?" on":""));
      c.appendChild(el("div","spname",n[1]));
      c.appendChild(el("div","sptime",hhmm(t)));
      box.appendChild(c);
    });
    note.textContent="بتوقيت "+CITY.ar+" · الطريقة المصرية"+(data.extra?" · "+ar(data.extra):"");
  }
  var c=cache();
  if(c)paint(c); else note.textContent="جارٍ جلب المواقيت...";
  load(function(d){paint(d);});
  return w;
}
window.SirajPrayer={render:render};
})();
