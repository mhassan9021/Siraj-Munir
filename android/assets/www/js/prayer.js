/* Mimo IPTV - Prayer times.
   Timings come from the Aladhan API (free, no key, no account):
   api.aladhan.com/v1/timingsByCity. Cairo and the Egyptian method are the
   defaults, and the city can be changed. The reminder is off until it is
   turned on: at prayer time a banner offers to pause what is playing.
   Ramadan mode shows the iftar and suhoor countdowns and a Quran shortcut. */
(function(){
function A(){return window.__app||{};}
function el(t,c,x){var a=A();return a.el?a.el(t,c,x):document.createElement("div");}
function $(id){return document.getElementById(id);}
function pad2(n){return (n<10?"0":"")+n;}
function P(){return window.Store?Store.prefs():{};}
function setP(k,v){if(window.Store)Store.setPref(k,v);}
var API="https://api.aladhan.com/v1/timingsByCity/";
var CKEY="mimo_prayer_cache_v1", FKEY="mimo_prayer_fired_v1";
var KEYS=["Fajr","Sunrise","Dhuhr","Asr","Maghrib","Isha"];
var METHODS=[[5,"Egyptian General Authority"],[3,"Muslim World League"],[4,"Umm al-Qura, Makkah"],[2,"Islamic Society of North America"],[1,"University of Islamic Sciences, Karachi"],[8,"Gulf Region"],[9,"Kuwait"],[10,"Qatar"],[13,"Diyanet, Turkey"]];
/* City list: Egyptian governorates first, then the places people travel to. */
var CITIES=[
["Cairo","Egypt","القاهرة"],["Alexandria","Egypt","الإسكندرية"],["Giza","Egypt","الجيزة"],["Shubra El Kheima","Egypt","شبرا الخيمة"],
["Port Said","Egypt","بورسعيد"],["Suez","Egypt","السويس"],["Mansoura","Egypt","المنصورة"],["Tanta","Egypt","طنطا"],
["Ismailia","Egypt","الإسماعيلية"],["Zagazig","Egypt","الزقازيق"],["Assiut","Egypt","أسيوط"],["Sohag","Egypt","سوهاج"],
["Luxor","Egypt","الأقصر"],["Aswan","Egypt","أسوان"],["Hurghada","Egypt","الغردقة"],["Sharm El Sheikh","Egypt","شرم الشيخ"],
["Damanhour","Egypt","دمنهور"],["Banha","Egypt","بنها"],["Kafr El Sheikh","Egypt","كفر الشيخ"],["Minya","Egypt","المنيا"],
["Qena","Egypt","قنا"],["Damietta","Egypt","دمياط"],["Fayoum","Egypt","الفيوم"],["Beni Suef","Egypt","بني سويف"],["Arish","Egypt","العريش"],
["Mecca","Saudi Arabia","مكة المكرمة"],["Medina","Saudi Arabia","المدينة المنورة"],["Riyadh","Saudi Arabia","الرياض"],["Jeddah","Saudi Arabia","جدة"],
["Dubai","United Arab Emirates","دبي"],["Doha","Qatar","الدوحة"],["Kuwait City","Kuwait","الكويت"],["Amman","Jordan","عمّان"],
["Beirut","Lebanon","بيروت"],["Istanbul","Turkey","إسطنبول"],["London","United Kingdom","لندن"]
];
var HMAR=["محرم","صفر","ربيع الأول","ربيع الآخر","جمادى الأولى","جمادى الآخرة","رجب","شعبان","رمضان","شوال","ذو القعدة","ذو الحجة"];
var S={day:"",times:null,err:"",busy:false,next:null,left:"",hijri:null,timer:0};
function city(){
  var c=P().prayerCity;
  if(!c)return ["Cairo","Egypt","القاهرة","Africa/Cairo"];
  if(Object.prototype.toString.call(c)==="[object Array]")return c;
  return [c.city||"Cairo",c.country||"Egypt",c.label||c.city||"Cairo",c.tz||""];
}
/* 0.9.257: the times are the chosen city's own local times, so the screen says
   which city's clock they are on instead of always saying Cairo. The zone comes
   from the city search; older saved cities fall back to Egypt's. */
function cityTZ(){var c=city();return c[3]||(c[1]==="Egypt"?"Africa/Cairo":"");}
function tzShort(tz){
  if(!tz)return "";
  try{
    var p=new Intl.DateTimeFormat("en-US",{timeZone:tz,timeZoneName:"short"}).formatToParts(new Date());
    for(var i=0;i<p.length;i++)if(p[i].type==="timeZoneName")return p[i].value;
  }catch(e){}
  return tz;
}
function cityTimeNote(){
  var c=city(),tz=tzShort(cityTZ());
  return I18N.t("Times are for")+" "+cityLabel(c)+(tz?" ("+tz+")":"")+" "+I18N.t("local time")+".";
}
function cityLabel(c){return (I18N.lang()==="ar"&&c[2])?c[2]:c[0];}
function method(){var m=parseInt(P().prayerMethod,10);return m>0?m:5;}
function adhanOn(){return !!P().prayerAdhan;}
function ramadanOn(){return !!P().prayerRamadan;}

/* ---------- dates ---------- */
function cairoNow(){
  var t=Date.now(),y=new Date(t).getUTCFullYear();
  var start=Date.UTC(y,3,lastDow(y,3,5),0,0)-2*3600000, end=Date.UTC(y,9,lastDow(y,9,4)+1,0,0)-3*3600000;
  var off=(t>=start&&t<end)?3:2;
  var d=new Date(t+off*3600000);
  return {y:d.getUTCFullYear(),mo:d.getUTCMonth(),da:d.getUTCDate(),h:d.getUTCHours(),mi:d.getUTCMinutes(),s:d.getUTCSeconds()};
}
function lastDow(y,m,dow){var d=new Date(Date.UTC(y,m+1,0));while(d.getUTCDay()!==dow)d=new Date(d.getTime()-86400000);return d.getUTCDate();}
function dstr(){var c=cairoNow();return pad2(c.da)+"-"+pad2(c.mo+1)+"-"+c.y;}
function key(){var c=city();return dstr()+"|"+c[0]+"|"+method();}
function minsOf(hhmm){var m=/^(\d{1,2}):(\d{2})/.exec(String(hhmm||""));return m?(+m[1])*60+(+m[2]):-1;}

/* ---------- cache ---------- */
function cacheAll(){try{var o=JSON.parse(localStorage.getItem(CKEY)||"{}");return o&&typeof o==="object"?o:{};}catch(e){return {};}}
function cacheGet(k){var o=cacheAll()[k];return o&&o.times?o:null;}
function cachePut(k,v){var all=cacheAll();all[k]={t:Date.now(),times:v.times,hijri:v.hijri};
  var ks=[];for(var d in all)if(all.hasOwnProperty(d))ks.push(d);ks.sort();
  while(ks.length>10)delete all[ks.shift()];
  try{localStorage.setItem(CKEY,JSON.stringify(all));}catch(e){}}

/* ---------- data ---------- */
function load(cb){
  var k=key(),c=cacheGet(k);
  if(c){S.times=c.times;S.hijri=c.hijri;S.err="";S.busy=false;tick();if(cb)cb();return;}
  if(S.busy){S.wait=cb;return;}
  /* 0.9.104: after a failure, wait 30 s before asking again. Without this the
     prayer screen asked the free service again on every repaint, hundreds of
     times a minute when the connection was down. */
  if(S.failN&&Date.now()-(S.lastTry||0)<30000)return;
  S.lastTry=Date.now();
  S.busy=true;S.err="";
  var ci=city();
  var url=API+dstr()+"?city="+encodeURIComponent(ci[0])+"&country="+encodeURIComponent(ci[1])+"&method="+method();
  var done=function(){S.busy=false;tick();var w=S.wait;S.wait=null;(w||cb||function(){})();};
  try{
    fetch(url).then(function(r){return r.json();}).then(function(j){
      var d=j&&j.data;
      if(!d||!d.timings){S.err="No answer from the prayer time service.";S.failN=(S.failN||0)+1;done();return;}
      S.failN=0;
      S.times=d.timings;S.hijri=d.date&&d.date.hijri||null;
      cachePut(k,{times:S.times,hijri:S.hijri});
      done();
    }).catch(function(){S.err="Could not reach the prayer time service. Check the TV's internet.";S.failN=(S.failN||0)+1;done();});
  }catch(e){S.err="Could not reach the prayer time service.";S.failN=(S.failN||0)+1;done();}
}

/* ---------- next prayer and countdown ---------- */
function nowMins(){var c=cairoNow();return c.h*60+c.mi+c.s/60;}
/* 0.9.104: the prayer whose time has just come. The prayer page shows this
   one's photo, so at Fajr it is the dawn sky, and the picture changes at each
   of the five times. */
function currentPrayer(){
  if(!S.times)return null;
  var n=nowMins(),i,m,last=null;
  for(i=0;i<KEYS.length;i++){
    if(KEYS[i]==="Sunrise")continue;
    m=minsOf(S.times[KEYS[i]]);
    if(m>=0&&m<=n)last={name:KEYS[i],at:m};
  }
  return last||{name:"Isha",at:0};
}
function nextPrayer(){
  if(!S.times)return null;
  var n=nowMins(),i,m;
  for(i=0;i<KEYS.length;i++){
    if(KEYS[i]==="Sunrise")continue;
    m=minsOf(S.times[KEYS[i]]);
    if(m>n)return {name:KEYS[i],at:m};
  }
  return {name:"Fajr",at:minsOf(S.times.Fajr)+1440};
}
function leftText(){
  var n=nextPrayer();if(!n)return "";
  var d=n.at-nowMins();if(d<0)d=0;
  var h=Math.floor(d/60),m=Math.round(d%60);
  if(h<=0)return m+I18N.t(" min");
  return h+I18N.t(" h ")+pad2(m)+I18N.t(" min");
}
function tick(){
  S.next=nextPrayer();S.left=leftText();
  var b0=$("adhan");
  if(b0&&!b0.classList.contains("hidden")&&S.shown&&S.shownLang&&S.shownLang!==I18N.lang())showAdhan(S.shown);
  var b=$("prayerstrip");
  if(b&&!b.classList.contains("hidden"))paintStrip();
  checkAdhan();
}
function ramadan(){
  if(!S.hijri)return false;
  var m=S.hijri.month&&S.hijri.month.number;
  return +m===9;
}

/* ---------- adhan reminder ---------- */
function firedKey(){return dstr()+"|";}
function firedList(){try{var o=JSON.parse(localStorage.getItem(FKEY)||"{}");return o&&typeof o==="object"?o:{day:"",list:[]};}catch(e){return {day:"",list:[]};}}
function wasFired(name){
  var f=firedList();
  return f.day===dstr()&&f.list.indexOf(name)>=0;
}
function markFired(name){
  var f=firedList();
  if(f.day!==dstr())f={day:dstr(),list:[]};
  if(f.list.indexOf(name)<0)f.list.push(name);
  try{localStorage.setItem(FKEY,JSON.stringify(f));}catch(e){}
}
function checkAdhan(){
  if(!adhanOn()||!S.times)return;
  var n=nowMins(),i,m;
  for(i=0;i<KEYS.length;i++){
    if(KEYS[i]==="Sunrise")continue;
    m=minsOf(S.times[KEYS[i]]);
    if(m<0)continue;
    /* 0.9.123: the clock ticks every 20 s, and a TV that was asleep or busy can
       land on the minute after. Two minutes of grace means a late tick still
       rings instead of losing the prayer for the day. */
    if(n>=m&&n<m+2&&!wasFired(KEYS[i])){markFired(KEYS[i]);showAdhan(KEYS[i]);return;}
  }
}
function playing(){
  var v=$("video");
  return !!(v&&!v.paused&&!v.ended&&v.currentTime>0);
}
/* 0.9.104: the four adhan scenes are photographs now, not drawn shapes.
   Licence-clean files, recorded in assets/photos/CREDITS.md. */
/* 0.9.104: real photographs. fx/fy is each photo's focal point as a
   percentage: cover-fit crops around that point, so the Kaaba, the green dome
   and the domes of Al-Azhar stay in frame in a short band and in a tall window
   alike. The thumbnails use the same point as the full screen, so the tile you
   pick is the picture you get. One saved choice drives the takeover, the prayer
   page and every thumbnail. */
var ADTH=[
 {k:"dawn",label:"Dawn sky",img:"assets/photos/adhan-dawn.jpg",fx:50,fy:46},
 {k:"ottoman",label:"Masjid al-Haram",img:"assets/photos/adhan-haram.jpg",fx:50,fy:46},
 {k:"mamluk",label:"The Prophet's Mosque",img:"assets/photos/adhan-medina.jpg",fx:63,fy:40},
 {k:"gulf",label:"Prayer hall",img:"assets/photos/adhan-prayer.jpg",fx:50,fy:44},
 {k:"village",label:"Al-Azhar Mosque",img:"assets/photos/adhan-cairo.jpg",fx:46,fy:50},
 {k:"dusk",label:"Sunset skyline",img:"assets/photos/adhan-dusk.jpg",fx:42,fy:54},
 {k:"night",label:"Mosque at night",img:"assets/photos/adhan-night.jpg",fx:62,fy:46}
];
/* 0.9.104: the photo follows the prayer. Automatic is the default: each of the
   five prayers carries the picture that matches its light, and a photo picked
   by hand pins itself over the whole rotation. */
var PROT={Fajr:"dawn",Dhuhr:"ottoman",Asr:"village",Maghrib:"dusk",Isha:"night"};
function adhanPick(){
  var k="auto";try{k=Store.prefs().adhanTheme||"auto";}catch(e){}
  for(var i=0;i<ADTH.length;i++){if(ADTH[i].k===k)return k;}
  return "auto";
}
function photoForPrayer(name){
  var p=adhanPick();
  if(p!=="auto")return p;
  return PROT[name]||"ottoman";
}
function prayThemeKey(){return adhanPick();}
function adhanThemeKey(name){return photoForPrayer(name||"Dhuhr");}
function adhanPhoto(k){
  for(var i=0;i<ADTH.length;i++){if(ADTH[i].k===k)return ADTH[i].img;}
  return ADTH[0].img;
}
function adhanFocus(k){
  for(var i=0;i<ADTH.length;i++){if(ADTH[i].k===k)return ADTH[i].fx+"% "+ADTH[i].fy+"%";}
  return "50% 50%";
}
/* 0.9.100: the adhan itself. Two licensed recordings, mono 48 kbps, bundled.
   Voice 1 Beautiful adhan (CC0, 2:34), voice 2 Azan by Andrewler (CC BY-SA 4.0,
   3:03, shipped unmodified). Fajr uses the same voice: no licensed Fajr take
   was found, and a faked variant is worse than an honest one. */
function adhanVoice(){var v="1";try{v=String(Store.prefs().adhanVoice||"1");}catch(e){}return v==="2"?"2":"1";}
function adhanSrc(){return "assets/audio/adhan-"+adhanVoice()+".mp3";}
var ADH_A=null;
function adhanStop(){
  if(!ADH_A)return;
  try{ADH_A.pause();ADH_A.currentTime=0;}catch(e){}
  ADH_A=null;
}
function adhanPlay(){
  adhanStop();
  var pr={};try{pr=Store.prefs()||{};}catch(e){}
  if(pr.muted||pr.mute)return;
  try{
    var a=new Audio(adhanSrc());
    a.preload="auto";
    var vol=(typeof pr.volume==="number")?pr.volume:1;
    a.volume=Math.max(0,Math.min(1,vol));
    ADH_A=a;
    var q=a.play();if(q&&q.catch)q.catch(function(){});
  }catch(e){}
}
function showAdhan(name,preview){
  var box=$("adhan");
  if(!box)return;
  var key=photoForPrayer(name);
  S.shown=preview?null:name;S.shownLang=I18N.lang();
  box.textContent="";
  box.className="full adth-"+key;
  var art=el("div","adart adart-"+key);art.style.backgroundImage="url('"+adhanPhoto(key)+"')";art.style.backgroundPosition=adhanFocus(key);box.appendChild(art);
  /* 0.9.137: redrawing this card must not start the adhan again from the first
     word. It is only started when nothing is playing yet, so a redraw for a
     language change, or any other reason, leaves the recitation where it is. */
  if(!preview&&!(ADH_A&&!ADH_A.paused))adhanPlay();
  /* 0.9.123: the picture waits for the adhan. A movie or an episode is paused
     and resumed where it stopped; a live channel is muted instead of paused,
     because a paused live stream can come back at a stall or a jump, and muted
     is the same silence without risking the picture. If he had already paused
     the video, nothing here touches it and nothing resumes it. */
  if(!preview){
    try{
      var vv=$("video"),pl=A()&&A().player;
      if(vv&&!vv.paused&&!vv.ended){
        if(pl&&pl.live){S.liveMute=true;vv.muted=true;}
        else{S.resumeAt=vv.currentTime||0;vv.pause();}
      }
    }catch(e){}
  }
  var card=el("div","adcard");
  var t=(S.times&&S.times[name])||"";/* times can be missing when the API is unreachable */
  /* 0.9.124: a pointed arch (a mihrab) holds the name in Arabic calligraphy
     under a crescent; the English name, the time and the line under it sit
     beside it, over a divider with an eight-point star. */
  var ahead=el("div","adhead"),arch=el("div","adarch");
  var acr=el("div","adcres");acr.innerHTML=ISL.crescent;arch.appendChild(acr);
  arch.appendChild(el("div","adar",arOf(name)));
  ahead.appendChild(arch);
  var atx=el("div","adtx");
  var isAr=I18N.lang()==="ar";
  atx.appendChild(el("div","adt",isAr?(t?I18N.fmtHM(t):I18N.t(name)):(I18N.t(name)+(t?"   "+I18N.fmtHM(t):""))));
  var adv=el("div","addiv");adv.innerHTML=ISL.divider;atx.appendChild(adv);
  var np=nextPrayer();
  var sub=preview?I18N.t("Preview"):(playing()?I18N.t("It is prayer time. Pause what is playing?"):I18N.t("It is prayer time."));
  atx.appendChild(el("div","ads",sub));
  if(np)atx.appendChild(el("div","adnext",I18N.t("Next prayer")+"  "+I18N.t(np.name)+"  \u00B7  "+I18N.t("in")+" "+leftText()));
  ahead.appendChild(atx);card.appendChild(ahead);
  /* 0.9.137: he asked for this. The photo is chosen in the prayer settings, not
     on the card that appears at prayer time, and picking one there restarted the
     adhan from the beginning. The chooser stays in the preview, which is what
     the settings screen opens, where nothing is playing. */
  var th=null,pin=adhanPick();
  if(preview){
  card.appendChild(el("div","adl",I18N.t("Choose a photo")));
  th=el("div","adthrow");
  var ab=el("button","adsw f adsw-auto"+(pin==="auto"?" on":""));
  ab.appendChild(el("span","adswlab",I18N.t("Automatic")));
  ab.appendChild(el("span","adswsub",I18N.t("Follows the prayer")));
  ab.onclick=function(){
    try{Store.setPref("adhanTheme","auto");}catch(e){}
    showAdhan(name,preview);
    var f=box.querySelector(".adsw.on");if(f)f.focus({preventScroll:true});
  };
  th.appendChild(ab);
  ADTH.forEach(function(o){
    var b=el("button","adsw f adsw-"+o.k+((pin!=="auto"&&pin===o.k)?" on":""));
    var a2=el("div","adswart");a2.style.backgroundImage="url('"+o.img+"')";a2.style.backgroundPosition=adhanFocus(o.k);b.appendChild(a2);
    b.appendChild(el("span","adswlab",I18N.t(o.label)));
    b.onclick=function(){
      try{Store.setPref("adhanTheme",o.k);}catch(e){}
      showAdhan(name,preview);
      var f=box.querySelector(".adsw.on");if(f)f.focus({preventScroll:true});
    };
    th.appendChild(b);
  });
  card.appendChild(th);
  }
  var row=el("div","adr");
  if(!preview&&playing()){
    var pb=el("button","btn f","Pause playback");
    pb.onclick=function(){
      try{var v=$("video");if(v)v.pause();}catch(e){}
      S.resumeAt=null;S.liveMute=false;   /* he chose to stay paused */
      hideAdhan();
      if(A().osd)A().osd(I18N.t("Paused for prayer"),true);
    };
    row.appendChild(pb);
  }
  if(!preview){
    /* 0.9.104: this button goes to the prayer screen, with the prayer that just
       called marked. It used to be the only way off this card apart from
       Dismiss, and the other route button below lands on the Quran page, which
       opens on the reciter list. Every button here stops the adhan audio as it
       closes the card, so the call never keeps playing behind another screen. */
    var ptb=el("button","btn f primary",I18N.t("Prayer times"));
    ptb.onclick=function(){
      S.hi={name:name,next:(S.next?S.next.name:"")};
      hideAdhan();
      var a=A();if(a.st){a.st.tab="prayer";a.st.view="rows";a.st.fromRows=false;a.render();}
    };
    row.appendChild(ptb);
    var qb=el("button","btn f","Open Quran");
    qb.onclick=function(){hideAdhan();var a=A();if(a.st){a.st.tab="quran";a.st.view="rows";a.st.fromRows=false;a.render();}};
    row.appendChild(qb);
  }
  var db=el("button","btn f"+(preview?" primary":""),preview?I18N.t("Close"):I18N.t("Dismiss"));
  db.onclick=hideAdhan;row.appendChild(db);
  card.appendChild(row);box.appendChild(card);
  box.classList.remove("hidden");
  try{(row.querySelector(".f")||db).focus({preventScroll:true});}catch(e){}
}
function hideAdhan(){
  var box=$("adhan");
  if(!box)return;
  box.classList.add("hidden");box.textContent="";
  adhanStop();
  /* 0.9.123: back to the picture exactly where it was, and only if the adhan
     was what stopped it */
  try{
    var vv=$("video");
    if(vv&&S.liveMute){vv.muted=false;S.liveMute=false;}
    else if(vv&&S.resumeAt!=null){
      var at=S.resumeAt;S.resumeAt=null;
      if(vv.paused){try{vv.currentTime=at;}catch(e){}var q=vv.play();if(q&&q.catch)q.catch(function(){});}
    }
  }catch(e){}
  var a=A();
  if(a.st){var f=document.querySelector(".tab.on");if(f)f.focus({preventScroll:true});}
}

/* ---------- the settings page ---------- */
function row(parent,label,value,fn,cls){
  var b=el("button","row2 f"+(cls?" "+cls:""),label+(value!=null?"   \u00B7   "+value:""));
  b.onclick=fn;parent.appendChild(b);return b;
}
function paintTable(box){
  box.textContent="";
  if(S.err){box.appendChild(el("p","ssub",S.err));return;}
  if(!S.times){box.appendChild(el("p","ssub","Loading today's times..."));return;}
  var n=nextPrayer(),cur=currentPrayer(),tbl=el("div","ptbl");
  /* 0.9.106: the lit tile is the prayer the page is showing, the one whose
     photo is behind it. One meaning for both, so the screen never disagrees
     with itself. The next prayer is named in the header, with its countdown. */
  var hi=(S.hi&&S.hi.next===(n?n.name:""))?S.hi.name:(cur?cur.name:"");
  KEYS.forEach(function(k){
    var on=hi===k;
    var r=el("div","ptile"+(on?" on":"")+" p-"+k.toLowerCase());
    var ic=el("span","pic","");
    try{if(window.Icons){var sv=Icons.svg(k.toLowerCase());if(sv)ic.appendChild(sv);}}catch(e){}
    r.appendChild(ic);
    r.appendChild(el("span","pname",I18N.t(k)));
    r.appendChild(el("span","ptime",S.times[k]?I18N.fmtHM(S.times[k]):"--:--"));
    r.appendChild(el("span","pleft","\u00A0"));
    tbl.appendChild(r);
  });
  box.appendChild(tbl);
}
/* 0.9.257: any city in the world, not the fixed 35. Typing a name asks the
   Open-Meteo geocoder, which is free and needs no key and also returns the
   city's timezone; the times themselves still come from Aladhan, by city and
   country, exactly as before. */
var QUICK=[["Cairo","Egypt","القاهرة"],["Alexandria","Egypt","الإسكندرية"],["Mecca","Saudi Arabia","مكة المكرمة"],["London","United Kingdom","لندن"],["Houston","United States","هيوستن"]];
function geocode(q,cb){
  var u="https://geocoding-api.open-meteo.com/v1/search?count=8&language=en&format=json&name="+encodeURIComponent(q);
  var done=false;
  var fin=function(list){if(done)return;done=true;cb(list||[]);};
  try{
    if(window.svcFetch&&svcOK()){svcFetch(u,"Mimo-IPTV",12000).then(function(r){try{fin((JSON.parse(r.text||"{}").results)||[]);}catch(e){fin([]);}});return;}
  }catch(e){}
  fetch(u,{cache:"no-store"}).then(function(r){return r.json();}).then(function(j){fin(j&&j.results);}).catch(function(){fin([]);});
}
function cityDialog(pane){
  var d=$("dialog");d.textContent="";d.className="compact";
  var f=el("div","dform");
  f.appendChild(el("h2","","Choose a city"));
  f.appendChild(el("p","note",cityTimeNote()));
  var box=el("div","csearch");
  var inp=document.createElement("input");
  inp.className="qsearch";inp.type="text";inp.id="cityq";inp.placeholder=I18N.t("Type a city name, for example Houston");
  inp.setAttribute("autocomplete","off");inp.setAttribute("autocapitalize","off");
  box.appendChild(inp);
  var go=el("button","btn f","Search");
  box.appendChild(go);
  f.appendChild(box);
  var list=el("div","clist");
  f.appendChild(list);
  var msg=el("p","note","");
  f.appendChild(msg);
  var pick=function(c){
    setP("prayerCity",{city:c.city,country:c.country,label:c.label||c.city,tz:c.tz||""});
    S.times=null;S.hijri=null;
    d.classList.add("hidden");d.textContent="";
    load(function(){var a2=A();if(a2.st&&a2.st.tab==="settings")a2.render();});
  };
  var row=function(c){
    var lab=(I18N.lang()==="ar"&&c.label)?c.label:c.city;
    var b=el("button","row2 f",(c.city===city()[0]?"\u25CF  ":"")+lab+(c.country?"  \u00b7  "+c.country:""));
    b.onclick=function(){pick(c);};
    list.appendChild(b);
  };
  list.textContent="";
  QUICK.forEach(function(c){row({city:c[0],country:c[1],label:c[2],tz:c[1]==="Egypt"?"Africa/Cairo":""});});
  var search=function(){
    var q=String(inp.value||"").trim();
    if(q.length<2){msg.textContent=I18N.t("Type at least two letters.");return;}
    msg.textContent=I18N.t("Searching...");
    geocode(q,function(res){
      list.textContent="";
      if(!res.length){msg.textContent=I18N.t("No city found. Try another spelling.");var f0=list.querySelector(".f");return;}
      msg.textContent="";
      res.forEach(function(r){
        row({city:r.name,country:r.country||r.country_code||"",label:r.name,tz:r.timezone||""});
      });
      var first=list.querySelector(".f");if(first)first.focus({preventScroll:true});
    });
  };
  go.onclick=function(ev){if(ev)ev.stopPropagation();search();};
  inp.onkeydown=function(ev){
    var k=ev.keyCode||ev.which;
    if(k===13||k===461){ev.stopPropagation();ev.preventDefault();search();}
  };
  var cl=el("button","btn f","Close");
  cl.onclick=function(){d.classList.add("hidden");d.textContent="";};
  f.appendChild(cl);
  d.appendChild(f);
  d.classList.remove("hidden");
  var first=d.querySelector(".f");if(first)first.focus({preventScroll:true});
}
function prayerPane(pane){
  pane.textContent="";
  pane.appendChild(el("h2","","Prayer times"));
  pane.appendChild(el("p","ssub",cityTimeNote()+"  "+I18N.t("From the Aladhan API, free and without a key.")));
  var op=el("button","btn f sm primary","Open the prayer screen");
  op.onclick=function(){A().st.tab="prayer";A().st.view="rows";A().render();};
  pane.appendChild(op);
  var wrap=el("div","tmwrap"),left=el("div","tml"),right=el("div","tmqr");
  var c1=setCardL(left,"Today");
  var head=el("div","phead");
  var cty=el("button","btn f sm",cityLabel(city()));
  cty.onclick=function(){cityDialog(pane);};
  head.appendChild(cty);
  c1.appendChild(head);
  if(S.hijri&&S.hijri.day){
    var hd=el("p","ssub",I18N.lang()==="ar"?(S.hijri.day+" "+(S.hijri.month.ar||HMAR[S.hijri.month.number-1]||S.hijri.month.en)+" "+S.hijri.year+" هـ"):(S.hijri.day+" "+S.hijri.month.en+" "+S.hijri.year+" AH"));
    hd.setAttribute("dir","auto");c1.appendChild(hd);
  }
  var table=el("div","");c1.appendChild(table);paintTable(table);
  var c2=setCardL(left,"Reminder");
  var ad=el("button","btn f sm"+(adhanOn()?" primary":""),adhanOn()?"Adhan reminder: on":"Adhan reminder: off");
  ad.onclick=function(){setP("prayerAdhan",adhanOn()?0:1);A().render();};
  c2.appendChild(ad);
  c2.appendChild(el("p","ssub","At prayer time a banner appears over whatever is playing and offers to pause it. Off until you turn it on."));
  /* 0.9.100: the voice that plays with the banner, and a way to hear it now. */
  var vrow=el("div","pvoice");
  var v1=el("button","btn f sm"+(adhanVoice()==="1"?" primary":""),I18N.t("Voice 1")+"  \u00B7  "+I18N.t("Beautiful adhan")+" (2:34)");
  var v2=el("button","btn f sm"+(adhanVoice()==="2"?" primary":""),I18N.t("Voice 2")+"  \u00B7  "+I18N.t("Azan, Andrewler")+" (3:03)");
  v1.onclick=function(){try{Store.setPref("adhanVoice","1");}catch(e){}A().render();};
  v2.onclick=function(){try{Store.setPref("adhanVoice","2");}catch(e){}A().render();};
  vrow.appendChild(v1);vrow.appendChild(v2);
  c2.appendChild(vrow);
  /* the mosque scene, the same adhanTheme key the takeover already uses */
  var mrow=el("div","pvoice");
  var mAuto=el("button","btn f sm"+(prayThemeKey()==="auto"?" primary":""),I18N.t("Automatic"));
  mAuto.onclick=function(){try{Store.setPref("adhanTheme","auto");}catch(e){}A().render();};
  mrow.appendChild(mAuto);
  ADTH.forEach(function(o){
    var bb=el("button","btn f sm"+(prayThemeKey()===o.k?" primary":""),I18N.t(o.label));
    bb.onclick=function(){try{Store.setPref("adhanTheme",o.k);}catch(e){}A().render();};
    mrow.appendChild(bb);
  });
  c2.appendChild(el("p","ssub",I18N.t("Mosque scene")));
  c2.appendChild(mrow);
  var tb=el("button","btn f sm",I18N.t("Test adhan"));
  tb.onclick=function(){adhanPlay();};
  c2.appendChild(tb);
  c2.appendChild(el("p","ssub","Fajr uses the same voice: no licensed Fajr recording was found, and a faked variant would be worse than an honest one."));
  var tb=el("button","btn f sm","Test the banner now");
  tb.onclick=function(){showAdhan(S.next?S.next.name:"Maghrib",true);};
  c2.appendChild(tb);
  var c3=setCardL(right,"Ramadan");
  var rd=el("button","btn f sm"+(ramadanOn()?" primary":""),ramadanOn()?"Ramadan mode: on":"Ramadan mode: off");
  rd.onclick=function(){setP("prayerRamadan",ramadanOn()?0:1);A().render();};
  c3.appendChild(rd);
  if(S.times){
    var iftar=el("p","ssub",I18N.t("Iftar at {i}, suhoor ends at {s}.").replace("{i}",I18N.fmtHM(S.times.Maghrib)).replace("{s}",I18N.fmtHM(S.times.Fajr)));
    c3.appendChild(iftar);
    if(ramadan()){
      var n=nextPrayer(),cd=el("p","ssub",(n?I18N.t("{p} in {t}").replace("{p}",I18N.t(n.name)).replace("{t}",S.left):""));
      c3.appendChild(cd);
    }
  }
  var qb=el("button","btn f sm","Quran suggestions");
  qb.onclick=function(){var a=A();if(a.st){a.st.tab="quran";a.st.view="rows";a.st.fromRows=false;a.render();}};
  c3.appendChild(qb);
  var c4=setCardL(right,"Calculation");
  var mb=el("button","btn f sm",I18N.t("Method: ")+methodName());
  mb.onclick=function(){
    var i=0;for(var k=0;k<METHODS.length;k++)if(METHODS[k][0]===method())i=k;
    setP("prayerMethod",METHODS[(i+1)%METHODS.length][0]);S.times=null;S.hijri=null;
    load(function(){var a2=A();if(a2.st&&a2.st.tab==="settings")a2.render();});
  };
  c4.appendChild(mb);
  c4.appendChild(el("p","ssub","The Egyptian General Authority is the default. Change it only if your mosque follows another calculation."));
  wrap.appendChild(left);wrap.appendChild(right);
  pane.appendChild(wrap);
  if(!S.times&&!S.busy&&!S.err)load(function(){var a2=A();if(a2.st&&a2.st.tab==="settings")a2.render();});
}
function methodName(){
  for(var i=0;i<METHODS.length;i++)if(METHODS[i][0]===method())return I18N.t(METHODS[i][1]);
  return String(method());
}
function setCardL(parent,title,sub){
  var c=el("div","scard");if(title)c.appendChild(el("h3","",title));
  if(sub)c.appendChild(el("p","ssub",sub));
  parent.appendChild(c);return c;
}

/* ---------- a small strip on Home ---------- */
function paintStrip(){
  var s=$("prayerstrip");
  if(!s)return;
  s.textContent="";
  if(!S.times)return;
  var n=nextPrayer();
  if(!n)return;
  var left=el("span","psl",I18N.t(n.name)+"  "+I18N.fmtHM(S.times[n.name]));
  var right=el("span","psr",S.left+I18N.t(" left"));
  s.appendChild(left);s.appendChild(right);
}


/* ---------- 0.9.85: the prayer screen ----------
   One screen, built from what this file already holds: the same timings, the
   same next-prayer maths, the same adhan switch. No new request, no new file,
   no image: the night behind it is a CSS gradient, and the countdown interval
   exists only while the screen is open. */
var GREG_M=["January","February","March","April","May","June","July","August","September","October","November","December"];
var GREG_MAR=["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
var GREG_D=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
var GREG_DAR=["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
var ARA=[["Fajr","الفجر"],["Sunrise","الشروق"],["Dhuhr","الظهر"],["Asr","العصر"],["Maghrib","المغرب"],["Isha","العشاء"]];
function arName(k){for(var i=0;i<ARA.length;i++)if(ARA[i][0]===k)return I18N.lang()==="ar"?ARA[i][1]:k;return k;}
function p2(n){return (n<10?"0":"")+n;}
function gregLine(){
  var c=cairoNow(),dow=new Date(Date.UTC(c.y,c.mo,c.da)).getUTCDay(),ar=I18N.lang()==="ar";
  return (ar?GREG_DAR[dow]:GREG_D[dow])+", "+c.da+" "+(ar?GREG_MAR[c.mo]:GREG_M[c.mo])+" "+c.y;
}
function hijriLine(){
  if(!S.hijri||!S.hijri.day)return "";
  var ar=I18N.lang()==="ar";
  var m=ar?(S.hijri.month.ar||HMAR[S.hijri.month.number-1]):S.hijri.month.en;
  return S.hijri.day+" "+m+" "+S.hijri.year+(ar?" هـ":" AH");
}
function clockNow(){var c=cairoNow();return p2(c.h)+":"+p2(c.mi);}
function leftSecs(){
  var n=nextPrayer();if(!n)return -1;
  return Math.max(0,Math.floor((n.at-nowMins())*60));
}
function cdText(){
  var d=leftSecs();if(d<0)return "--:--:--";
  return p2(Math.floor(d/3600))+":"+p2(Math.floor((d%3600)/60))+":"+p2(d%60);
}

/* Six small vector glyphs, one per prayer, drawn to match the light of its own
   hour. Inline SVG with currentColor: no bitmap, no request, nothing shipped. */
var PG={
 Fajr:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.6 3.4a8.6 8.6 0 1 0 5 15.4 9.6 9.6 0 0 1-5-15.4z" fill="currentColor"/><circle cx="18.4" cy="5.6" r="1.05" fill="currentColor"/><circle cx="20.4" cy="9.2" r=".75" fill="currentColor"/></svg>',
 Sunrise:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.6 18.4h18.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M7.2 18.4a4.8 4.8 0 0 1 9.6 0z" fill="currentColor"/><g stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 5.6v3"/><path d="M5.4 8.2l1.7 1.7"/><path d="M18.6 8.2l-1.7 1.7"/></g></svg>',
 Dhuhr:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.7" fill="currentColor"/><g stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.4 5.4l1.7 1.7M16.9 16.9l1.7 1.7M18.6 5.4l-1.7 1.7M7.1 16.9l-1.7 1.7"/></g></svg>',
 Asr:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9.4" cy="9.6" r="4.1" fill="currentColor"/><g stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9.4 2.9v1.8M3 9.6h1.8M4.9 5.1l1.3 1.3M13.9 5.1l-1.3 1.3"/></g><path d="M2.6 18.4h18.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M15.2 18.4a3.4 3.4 0 0 1 6.2 0z" fill="currentColor"/></svg>',
 Maghrib:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.6 16.2h18.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M7.4 16.2a4.6 4.6 0 0 1 9.2 0z" fill="currentColor"/><g stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 6.4v2.2"/><path d="M6.2 8.8l1.6 1.6"/><path d="M17.8 8.8l-1.6 1.6"/></g></svg>',
 Isha:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.4 3.8a7.6 7.6 0 1 0 5.2 12.8 8.6 8.6 0 0 1-5.2-12.8z" fill="currentColor"/><circle cx="18.2" cy="5.2" r="1.05" fill="currentColor"/><circle cx="20.6" cy="9.6" r=".8" fill="currentColor"/><circle cx="16.4" cy="9.2" r=".55" fill="currentColor"/></svg>'
};
var PCLS={Fajr:"g-fajr",Sunrise:"g-sunrise",Dhuhr:"g-dhuhr",Asr:"g-asr",Maghrib:"g-maghrib",Isha:"g-isha"};
/* 0.9.124: Arabic and Islamic ornament, drawn here as small inline SVG in
   currentColor: an eight-point star (two squares turned against each other),
   a crescent, a lantern (fanous) and a divider. Nothing figurative, no bitmap,
   no request. */
var ISL={
 star:'<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><rect x="4.6" y="4.6" width="14.8" height="14.8"/><rect x="4.6" y="4.6" width="14.8" height="14.8" transform="rotate(45 12 12)"/></g><circle cx="12" cy="12" r="1.9" fill="currentColor"/></svg>',
 crescent:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.6 3.4a8.6 8.6 0 1 0 5 15.4 9.6 9.6 0 0 1-5-15.4z" fill="currentColor"/><path d="M19.2 4.2l.6 1.5 1.6.1-1.2 1 .4 1.6-1.4-.9-1.4.9.4-1.6-1.2-1 1.6-.1z" fill="currentColor"/></svg>',
 lantern:'<svg viewBox="0 0 24 40" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><circle cx="12" cy="3" r="1.6"/><path d="M12 4.6v2.4"/><path d="M8.6 7h6.8l2 3.4H6.6z" fill="currentColor"/><path d="M7 10.4h10l1.8 7.4-2.2 6.4H7.4l-2.2-6.4z"/><path d="M12 10.8v13.2M8.4 17.6h7.2"/><path d="M7.6 24.2h8.8l-1 3.2H8.6z" fill="currentColor"/><path d="M12 27.6v4"/><circle cx="12" cy="33.4" r="1.5" fill="currentColor"/></g></svg>',
 divider:'<svg viewBox="0 0 320 24" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M2 12h122M196 12h122" stroke-linecap="round"/><path d="M128 12l8-5 8 5-8 5zM176 12l8-5 8 5-8 5z" opacity=".7"/><rect x="148" y="8" width="24" height="0.01" opacity="0"/></g><g transform="translate(148 0)" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><rect x="4.6" y="4.6" width="14.8" height="14.8"/><rect x="4.6" y="4.6" width="14.8" height="14.8" transform="rotate(45 12 12)"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/></g></svg>'
};
function arOf(k){for(var i=0;i<ARA.length;i++)if(ARA[i][0]===k)return ARA[i][1];return k;}
/* the name in both scripts: Arabic in calligraphy, the English under it. In
   Arabic only the calligraphy is drawn, so no word appears twice. */
function nameBoth(k,tag){
  var h='<span class="isar" dir="rtl">'+arOf(k)+'</span>';
  if(I18N.lang()!=="ar")h+='<span class="isen">'+k+'</span>';
  return h;
}
function period(){
  if(!S.times)return "isha";
  var n=nowMins(),f=minsOf(S.times.Fajr),sr=minsOf(S.times.Sunrise),dh=minsOf(S.times.Dhuhr),as=minsOf(S.times.Asr),mg=minsOf(S.times.Maghrib),is=minsOf(S.times.Isha);
  if(n<f||n>=is)return "isha";
  if(n<sr)return "fajr";
  if(n<dh)return "sunrise";
  if(n<as)return "dhuhr";
  if(n<mg)return "asr";
  return "maghrib";
}
function prayerPage(c){
  if(window.__prayTick){clearInterval(window.__prayTick);window.__prayTick=0;}
  var w=el("div","praypage");
  var head=el("div","pphead");
  /* 0.9.110: the two crescent marks that sat at the left and right ends of the
     header are gone. He circled both and asked for them to be removed. */
  var tt=el("div","ppttl");
  var por=el("div","ppori");por.innerHTML='<span class="oln">'+ISL.lantern+'</span><span class="odv">'+ISL.divider+'</span><span class="ocr">'+ISL.crescent+'</span><span class="odv">'+ISL.divider+'</span><span class="oln">'+ISL.lantern+'</span>';
  tt.appendChild(el("h1","",I18N.t("Prayer times")));
  var ci=city();
  var cty=el("button","ppcity f","\u25C9  "+cityLabel(ci)+(I18N.lang()==="ar"?"":" \u00b7 "+ci[1]));
  cty.onclick=function(){cityDialog(null);};
  tt.appendChild(cty);
  head.appendChild(tt);
  /* 0.9.88: no floating back or gear over the header. The remote BACK key returns to Quran. */
  w.appendChild(head);
  w.className="praypage pd-"+period();
  /* 0.9.104: the prayer page always carries the mosque photo, and it follows the
     same saved choice as the adhan takeover, so one pick changes both. */
  var ptk=photoForPrayer((currentPrayer()||{}).name||"Dhuhr");
  w.className="praypage pp-"+ptk;
  var sc=el("div","ppscene");
  sc.setAttribute("data-k",ptk);
  sc.style.backgroundImage="url('"+adhanPhoto(ptk)+"')";
  sc.style.backgroundPosition=adhanFocus(ptk);
  w.appendChild(sc);

  /* 0.9.137: the two mihrab shapes that stood at the edges are gone. In their
     place a small gold rosette sits in the open side of each half of the card,
     the same star the tiles already use, faint enough that the time and the
     countdown still lead. */
  var ROSETTE='<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false"><g fill="none" stroke="#d9b45a" stroke-width="1.2" stroke-opacity="0.8"><rect x="26" y="26" width="68" height="68"/><rect x="26" y="26" width="68" height="68" transform="rotate(45 60 60)"/><circle cx="60" cy="60" r="31"/><circle cx="60" cy="60" r="18"/><path d="M60 4v12M60 104v12M4 60h12M104 60h12"/></g></svg>';
  var card=el("div","ppcard");
  var l=el("div","ppl"),r=el("div","ppr");
  l.appendChild(el("div","pplab","\u25F7  "+I18N.t("Local time")));
  var big=el("div","pptime",""),cd=el("div","ppsub","");
  l.appendChild(big);l.appendChild(cd);l.appendChild(el("div","ppsub2",""));
  r.appendChild(el("div","pplab",I18N.t("Next prayer")));
  var n0=nextPrayer();
  var nx=el("div","ppnext","");nx.innerHTML='<span class="ppnxg">'+PG[(n0?n0.name:"Fajr")]+'</span><span class="ppnxn">'+nameBoth(n0?n0.name:"Fajr")+'</span>';r.appendChild(nx);
  var chip=el("div","ppchip","\u25F7  "+cdText());
  r.appendChild(chip);
  var ad=el("button","ppadhan f",adhanOn()?("\u25C9  "+I18N.t("Adhan reminder: on")):("\u25CB  "+I18N.t("Adhan reminder: off")));
  ad.onclick=function(){setP("prayerAdhan",adhanOn()?0:1);ad.textContent=adhanOn()?("\u25C9  "+I18N.t("Adhan reminder: on")):("\u25CB  "+I18N.t("Adhan reminder: off"));};
  r.appendChild(ad);
  var ornL=el("div","porn l","");ornL.innerHTML=ROSETTE;l.appendChild(ornL);
  var ornR=el("div","porn r","");ornR.innerHTML=ROSETTE;r.appendChild(ornR);
  card.appendChild(l);card.appendChild(r);w.appendChild(card);

  var tiles=el("div","pptiles"),tileEls={};
  for(var i=0;i<ARA.length;i++){
    (function(k){
      var t=el("div","pptile");
      var g=el("div","ppg "+PCLS[k],"");g.innerHTML=PG[k];t.appendChild(g);
      var pn=el("div","ppn","");pn.innerHTML=nameBoth(k);t.appendChild(pn);
      var tv=el("div","ppv",S.times?I18N.fmtHM(S.times[k]):"--:--");
      t.appendChild(tv);
      tileEls[k]=t;tiles.appendChild(t);
    })(ARA[i][0]);
  }
  w.appendChild(tiles);

  /* 0.9.137: a different dua for each prayer, following the same next prayer the
     screen already shows. Every one is a well known text quoted as it is commonly
     written, with its source noted beside it:
       Fajr    - Ibn Majah 925, graded hasan (dua after the dawn prayer)
       Dhuhr   - Muslim 2721
       Asr     - Bukhari 6369
       Maghrib - Abu Dawud 792, graded hasan
       Isha    - Bukhari 6324 (said before sleeping)
     Nothing here is composed for the app. */
  var PDUA={
    Fajr:{ar:"اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا، وَرِزْقًا طَيِّبًا، وَعَمَلًا مُتَقَبَّلًا",
      en:"O Allah, I ask You for knowledge that is of benefit, a good provision, and deeds that will be accepted."},
    Dhuhr:{ar:"اللَّهُمَّ إِنِّي أَسْأَلُكَ الْهُدَى وَالتُّقَى وَالْعَفَافَ وَالْغِنَى",
      en:"O Allah, I ask You for guidance, piety, chastity and freedom from need."},
    Asr:{ar:"اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْهَمِّ وَالْحَزَنِ، وَالْعَجْزِ وَالْكَسَلِ، وَالْبُخْلِ وَالْجُبْنِ",
      en:"O Allah, I seek refuge in You from anxiety and sorrow, from weakness and laziness, from miserliness and cowardice."},
    Maghrib:{ar:"اللَّهُمَّ إِنِّي أَسْأَلُكَ الْجَنَّةَ، وَأَعُوذُ بِكَ مِنَ النَّارِ",
      en:"O Allah, I ask You for Paradise and I seek refuge in You from the Fire."},
    Isha:{ar:"اللَّهُمَّ بِاسْمِكَ أَمُوتُ وَأَحْيَا",
      en:"O Allah, in Your name I die and I live."}
  };
  var npx=nextPrayer(),duaKey=(npx&&PDUA[npx.name])?npx.name:"Dhuhr";
  var dua=el("div","ppdua");
  var dm=el("div","ppdm");
  var dt=el("div","ppdua1",PDUA[duaKey].ar);dt.setAttribute("dir","rtl");dt.id="ppdua1";
  dm.appendChild(dt);
  var de=null;
  if(I18N.lang()!=="ar"){de=el("div","ppdua2",PDUA[duaKey].en);de.id="ppdua2";dm.appendChild(de);}
  dua.appendChild(dm);
  w.appendChild(dua);

  c.appendChild(w);

  var paint=function(){
    big.textContent=clockNow();
    cd.textContent=gregLine();
    l.querySelector(".ppsub2").textContent=hijriLine();
    var n=nextPrayer(),cur2=currentPrayer();
    var nx2=r.querySelector(".ppnext");nx2.innerHTML='<span class="ppnxg">'+PG[(n?n.name:"Fajr")]+'</span><span class="ppnxn">'+nameBoth(n?n.name:"Fajr")+'</span>';
    chip.textContent="\u25F7  "+cdText();
    /* the photo follows the prayer as the day moves, not only on first paint */
    var ptk2=photoForPrayer(((currentPrayer()||{}).name)||"Fajr");var pd="praypage pp-"+ptk2;if(w.className!==pd)w.className=pd;
    if(sc.getAttribute("data-k")!==ptk2){sc.setAttribute("data-k",ptk2);sc.style.backgroundImage="url('"+adhanPhoto(ptk2)+"')";sc.style.backgroundPosition=adhanFocus(ptk2);}
    for(var k in tileEls){if(tileEls.hasOwnProperty(k)){
      var on=(cur2&&k===cur2.name);
      tileEls[k].className="pptile"+(on?" on":"");
    }}
    /* the dua follows the next prayer too, so it changes during the day */
    var dk2=(n&&PDUA[n.name])?n.name:"Dhuhr";
    if(dk2!==duaKey){
      duaKey=dk2;
      var e1=document.getElementById("ppdua1"),e2=document.getElementById("ppdua2");
      if(e1)e1.textContent=PDUA[dk2].ar;
      if(e2)e2.textContent=PDUA[dk2].en;
    }
  };
  paint();
  window.__prayTick=setInterval(paint,1000);
  if(!S.times&&!S.busy)load(function(){var a=A();if(a.st&&a.st.tab==="prayer")a.render();});
}

window.Prayer={pane:prayerPane,page:prayerPage,tick:tick,load:load,state:S,show:showAdhan,hide:hideAdhan,isRamadan:ramadan,voice:adhanVoice,adb:function(){return ADH_A?{src:String(ADH_A.src).split("/").pop(),paused:ADH_A.paused,t:Math.round(ADH_A.currentTime*10)/10,vol:ADH_A.volume}:null;}};
/* the minute clock: one timer for the countdown and the reminder */
S.timer=setInterval(tick,20000);
setTimeout(function(){load(function(){});},4000);
})();
