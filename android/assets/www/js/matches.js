/* Mimo IPTV - Matches section.
   Fixtures, live scores and results from ESPN's public soccer scoreboard
   (free, no key, no account: one request per day, all competitions in one
   answer). Kick-off times are converted to Cairo time on the TV, so the list
   reads the same whatever timezone the device is set to.
   Everything is cached on the TV for a few minutes; nothing is sent anywhere
   except the day number to ESPN. */
(function(){
function A(){return window.__app||{};}
function el(t,c,x){var a=A();return a.el?a.el(t,c,x):document.createElement("div");}
function $(id){return document.getElementById(id);}
function pad2(n){return (n<10?"0":"")+n;}
var API="https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=";
var PKEY="mimo_matches_v1", CKEY="mimo_matches_cache_v1";
var PER=6;
var TTL_NOW=10*60*1000, TTL_PAST=6*60*60*1000;

/* Leagues we name ourselves (ESPN league id, English, Arabic). A competition
   that is not in this list still shows under "All competitions", named from
   ESPN's own season slug, so nothing is invented. */
var LEAGUES=[
["700","English Premier League","الدوري الإنجليزي الممتاز"],
["3914","English Championship","دوري البطولة الإنجليزي"],
["740","Spanish LaLiga","الدوري الإسباني"],
["730","Italian Serie A","الدوري الإيطالي"],
["720","German Bundesliga","الدوري الألماني"],
["710","French Ligue 1","الدوري الفرنسي"],
["725","Dutch Eredivisie","الدوري الهولندي"],
["715","Portuguese Primeira Liga","الدوري البرتغالي"],
["3946","Turkish Super Lig","الدوري التركي"],
["735","Scottish Premiership","الدوري الاسكتلندي"],
["3901","Belgian Pro League","الدوري البلجيكي"],
["3955","Greek Super League","الدوري اليوناني"],
["3939","Russian Premier League","الدوري الروسي"],
["21231","Saudi Pro League","الدوري السعودي"],
["2391","CAF Champions League","دوري أبطال أفريقيا"],
["18000","CAF Confederation Cup","كأس الكونفدرالية الأفريقية"],
["775","UEFA Champions League","دوري أبطال أوروبا"],
["776","UEFA Europa League","الدوري الأوروبي"],
["20296","UEFA Conference League","دوري المؤتمر الأوروبي"],
["770","MLS","الدوري الأمريكي"],
["760","Liga MX","الدوري المكسيكي"],
["630","Brazilian Serie A","الدوري البرازيلي"],
["745","Argentine Liga","الدوري الأرجنتيني"],
["8316","Indian Super League","الدوري الهندي"],
["750","J.League","الدوري الياباني"],
["3906","A-League","الدوري الأسترالي"],
["606","FIFA World Cup","كأس العالم"],
["5501","FIFA Club World Cup","كأس العالم للأندية"],
/* 0.9.113: ESPN carries no Egyptian competition at all, so the Egyptian
   Premier League comes from TheSportsDB (league 4829) and keeps its own id
   here so the two sources never mix. */
["tsdb4829","Egyptian Premier League","الدوري المصري الممتاز"]
];
var TOP=["700","740","730","720","710","775","776","2391","18000","21231","725","715","3946","3914","tsdb4829"];

/* 0.9.111: ESPN publishes its whole soccer catalogue as one free, keyless
   list. The page uses it to name a competition it does not already know, and
   to let him follow any competition in it. Cached for a week. */
var CATURL="https://site.web.api.espn.com/apis/site/v2/leagues/dropdown?sport=soccer&limit=1000";
var CATKEY="mimo_matches_cat_v1", TKEY="mimo_matches_teams_v1";
function catRaw(){try{var o=JSON.parse(localStorage.getItem(CATKEY)||"{}");return (o&&o.list&&o.list.length)?o:null;}catch(e){return null;}}
function fetchCat(cb){
  var c=catRaw();
  if(c&&Date.now()-c.t<7*864e5){cb(c.list);return;}
  try{
    fetch(CATURL).then(function(r){return r.json();}).then(function(j){
      var src=(j&&j.leagues)||[],out=[],seen={},i;
      for(i=0;i<src.length;i++){
        var x=src[i];if(!x||!x.id||!x.slug||seen[x.id])continue;
        seen[x.id]=1;out.push({id:String(x.id),n:String(x.name||x.shortName||x.slug),slug:String(x.slug)});
      }
      out.sort(function(a,b){return a.n<b.n?-1:(a.n>b.n?1:0);});
      if(out.length){try{localStorage.setItem(CATKEY,JSON.stringify({t:Date.now(),list:out}));}catch(e){}}
      cb(out.length?out:(c?c.list:[]));
    }).catch(function(){cb(c?c.list:[]);});
  }catch(e){cb(c?c.list:[]);}
}
function catFind(id){
  var c=catRaw();if(!c)return null;
  for(var i=0;i<c.list.length;i++)if(c.list[i].id===String(id))return c.list[i];
  return null;
}
function comps(){var o=prefs();return (o.comps||[]).filter(function(x){return x&&x.id;});}
function isComp(id){var a=comps();for(var i=0;i<a.length;i++)if(String(a[i].id)===String(id))return true;return false;}
function toggleComp(c){
  var a=comps(),out=[],had=false,i;
  for(i=0;i<a.length;i++){if(String(a[i].id)===String(c.id))had=true;else out.push(a[i]);}
  if(!had)out.push({id:String(c.id),n:String(c.n||""),slug:String(c.slug||"")});
  setPref("comps",out);return !had;
}

/* 0.9.103/0.9.104: four stadium looks for the Matches header. Photographs
   now, licence-clean, recorded in assets/photos/CREDITS.md. */
/* 0.9.104: real photographs. fx/fy is each photo's focal point as a
   percentage; the short header band and the picker tiles both crop around it,
   so the pitch stays in view and a tile matches the band it sets. */
var STAD=[
 {k:"day",label:"Daylight pitch",img:"assets/photos/stadium-day.jpg",fx:50,fy:60},
 {k:"night",label:"Floodlit night",img:"assets/photos/stadium-night.jpg",fx:50,fy:62},
 {k:"dusk",label:"Pitch under lights",img:"assets/photos/stadium-lit.jpg",fx:50,fy:66},
 {k:"arena",label:"From above",img:"assets/photos/stadium-aerial.jpg",fx:50,fy:50}
];
/* "auto" follows this device's clock: daylight 6 to 18, floodlit after. */
function stadiumPref(){var k="auto";try{k=prefs().stadium||"auto";}catch(e){}return k;}
function stadiumKey(){
  var k=stadiumPref();
  if(k==="auto"){var h=new Date().getHours();return (h>=6&&h<18)?"day":"night";}
  for(var i=0;i<STAD.length;i++)if(STAD[i].k===k)return k;
  return "night";
}
function stadiumPhoto(k){
  for(var i=0;i<STAD.length;i++)if(STAD[i].k===k)return STAD[i].img;
  return STAD[1].img;
}
function stadiumFocus(k){
  for(var i=0;i<STAD.length;i++)if(STAD[i].k===k)return STAD[i].fx+"% "+STAD[i].fy+"%";
  return "50% 50%";
}
function stadiumDialog(){
  M.dlg=true;M.retFocus=document.activeElement;
  dialog("compact",function(d){
    var f=el("div","dform");
    f.appendChild(el("h2","","Stadium look"));
    f.appendChild(el("p","note","The backdrop behind the Matches header. Automatic follows the clock on this device: daylight from 6:00 to 18:00, floodlit after that."));
    var key=stadiumKey();
    var prev=el("div","stprev mtst-"+key);
    var stage=el("div","mtstage");stage.style.backgroundImage="url('"+stadiumPhoto(key)+"')";stage.style.backgroundPosition=stadiumFocus(key);prev.appendChild(stage);
    f.appendChild(prev);
    var row=el("div","strow");
    row.appendChild(fbtn("stsw stsw-auto"+(stadiumPref()==="auto"?" on":""),"Automatic","",function(){pick("auto");}));
    STAD.forEach(function(o){
      var b=fbtn("stsw"+(stadiumPref()===o.k?" on":""),"",o.k,function(){pick(o.k);});
      var a2=el("div","stswart");a2.style.backgroundImage="url('"+o.img+"')";a2.style.backgroundPosition=stadiumFocus(o.k);b.appendChild(a2);
      b.appendChild(el("span","stswlab",I18N.t(o.label)));
      row.appendChild(b);
    });
    f.appendChild(row);
    f.appendChild(fbtn("btn","Close","",function(){
      closeMine();
      if(A().st&&A().st.tab==="matches")A().render();
    }));
    d.appendChild(f);
    function pick(k){
      setPref("stadium",k);
      var kk=stadiumKey();
      prev.className="stprev mtst-"+kk;
      stage.style.backgroundImage="url('"+stadiumPhoto(kk)+"')";stage.style.backgroundPosition=stadiumFocus(kk);
      var all=d.querySelectorAll(".stsw");
      for(var i=0;i<all.length;i++)all[i].classList.remove("on");
      var want=(k==="auto")?"stsw-auto":"stsw-"+k;
      var on=d.querySelector("."+want);if(on)on.classList.add("on");
      note(I18N.t("Stadium look saved"));
    }
  });
}

var M={loaded:false,busy:false,err:"",win:"today",comp:"top",page:0,dayOff:0,
       ev:[],updated:0,focusKey:"",dlg:false,retFocus:null};

/* ---------- saved choices and followed teams (this TV only) ---------- */
function prefs(){try{var o=JSON.parse(localStorage.getItem(PKEY)||"{}");return o&&typeof o==="object"?o:{};}catch(e){return {};}}
function setPref(k,v){var o=prefs();o[k]=v;try{localStorage.setItem(PKEY,JSON.stringify(o));}catch(e){}}
function teams(){var o=prefs();return (o.teams||[]).filter(function(t){return t&&t.id;});}
function isFollowed(id){var a=teams();for(var i=0;i<a.length;i++)if(a[i].id===id)return true;return false;}
function toggleTeam(t){
  var a=teams(),out=[],had=false;
  for(var i=0;i<a.length;i++){if(a[i].id===t.id){had=true;}else{out.push(a[i]);}}
  if(!had)out.push({id:t.id,n:t.n,l:t.l||""});
  setPref("teams",out);
  return !had;
}

/* ---------- day cache ---------- */
function cacheAll(){try{var o=JSON.parse(localStorage.getItem(CKEY)||"{}");return o&&typeof o==="object"?o:{};}catch(e){return {};}}
function cacheGet(k){var o=cacheAll()[k];return o&&o.ev?o:null;}
function cachePut(k,ev){
  var all=cacheAll();all[k]={t:Date.now(),ev:ev};
  var keys=[];for(var d in all)if(all.hasOwnProperty(d))keys.push(d);
  keys.sort();
  while(keys.length>12)delete all[keys.shift()];
  try{localStorage.setItem(CKEY,JSON.stringify(all));}catch(e){}
}
function cacheClear(){try{localStorage.removeItem(CKEY);}catch(e){}}

/* ---------- Cairo time ----------
   Egypt runs UTC+2, and UTC+3 from 00:00 on the last Friday of April until
   24:00 on the last Thursday of October (the rule in force since 2023).
   The conversion is done here rather than trusting the device clock, so the
   list reads in Cairo time even if the TV is set to another timezone. */
function lastDow(y,m,dow){
  var d=new Date(Date.UTC(y,m+1,0));
  while(d.getUTCDay()!==dow)d=new Date(d.getTime()-86400000);
  return d.getUTCDate();
}
function egyOffset(t){
  var y=new Date(t).getUTCFullYear();
  var start=Date.UTC(y,3,lastDow(y,3,5),0,0)-2*3600000;      /* 00:00 local +2 */
  var end=Date.UTC(y,9,lastDow(y,9,4)+1,0,0)-3*3600000;      /* 24:00 local +3 */
  return (t>=start&&t<end)?3:2;
}
function cairoOf(t){
  if(typeof t==="string")t=Date.parse(t);
  var d=new Date(t+egyOffset(t)*3600000);
  return {y:d.getUTCFullYear(),mo:d.getUTCMonth(),da:d.getUTCDate(),wd:d.getUTCDay(),h:d.getUTCHours(),mi:d.getUTCMinutes()};
}
function hm(t){var c=cairoOf(t);return I18N.fmtHM(c.h,c.mi);}
function todayTok(){var c=cairoOf(Date.now());return Date.UTC(c.y,c.mo,c.da);}
function dkey(tok){var d=new Date(tok);return d.getUTCFullYear()+pad2(d.getUTCMonth()+1)+pad2(d.getUTCDate());}
function dayLabel(tok){var d=new Date(tok),D=I18N.days(),MO=I18N.months();return D[d.getUTCDay()]+" "+d.getUTCDate()+" "+MO[d.getUTCMonth()];}
function evTok(e){var c=cairoOf(e.d);return Date.UTC(c.y,c.mo,c.da);}

/* ---------- windows ---------- */
function toksFor(w){
  var t0=todayTok(),a=[],i;
  if(w==="tomorrow")a=[t0+86400000];
  else if(w==="next7"){for(i=0;i<7;i++)a.push(t0+i*86400000);}
  else if(w==="results"){for(i=-4;i<=0;i++)a.push(t0+i*86400000);}
  else if(w==="day")a=[t0+M.dayOff*86400000];
  else a=[t0];
  return a;
}

/* ---------- the Egyptian league, from TheSportsDB ----------
   0.9.113: ESPN has no Egyptian competition in its whole catalogue, so these
   fixtures come from TheSportsDB's free public API. The public test key is
   shared with everyone, so the answer is cached for six hours and the module
   asks once per open, never per day. */
var TSDBURL="https://www.thesportsdb.com/api/v1/json/123/";
var TSKEY="mimo_matches_tsdb_v1", TS_TTL=6*60*60*1000;
function tsdbCached(){try{var o=JSON.parse(localStorage.getItem(TSKEY)||"{}");return (o&&o.t)?o:null;}catch(e){return null;}}
function tsdbEv(x){
  if(!x||!x.idEvent)return null;
  var home=x.strHomeTeam||"?",away=x.strAwayTeam||"?";
  var hs=(x.intHomeScore==null||x.intHomeScore==="")?"":String(x.intHomeScore);
  var as=(x.intAwayScore==null||x.intAwayScore==="")?"":String(x.intAwayScore);
  var st=String(x.strStatus||"");
  var fin=/finished|\bFT\b|\bAET\b|\bPEN\b/i.test(st)||(hs!==""&&as!==""&&/not started/i.test(st)===false&&/^$/.test(st));
  if(!fin&&hs!==""&&as!=="")fin=true;
  var d=String(x.strTimestamp||"").replace(" ","T");
  if(!d){
    var day=String(x.dateEvent||""),tm=String(x.strTime||"00:00:00").replace("+00:00","");
    if(!day)return null;
    d=day+"T"+(tm.length===5?tm+":00":tm)+"+00:00";
  }
  var hw=false,aw=false;
  if(fin&&hs!==""&&as!==""){hw=+hs>+as;aw=+as>+hs;}
  return {id:"tsdb"+x.idEvent,d:d,lg:"tsdb4829",sl:"egyptian premier league",
          h:{id:"tsdb"+String(x.idHomeTeam||home),n:home,l:x.strHomeTeamBadge||"",sc:hs,w:hw},
          a:{id:"tsdb"+String(x.idAwayTeam||away),n:away,l:x.strAwayTeamBadge||"",sc:as,w:aw},
          s:fin?"post":"pre",sd:st,dc:"",v:x.strVenue||""};
}
function fetchTsdb(cb){
  var c=tsdbCached(),now=Date.now();
  if(c&&(now-c.t<TS_TTL)){cb(c.ev||[]);return;}
  var done=false,fin=function(ev){if(done)return;done=true;cb(ev||[]);};
  var to=setTimeout(function(){fin(c?c.ev:[]);},15000);
  var urls=[TSDBURL+"eventsnextleague.php?id=4829",TSDBURL+"eventspastleague.php?id=4829"];
  var got=urls.map(function(u){return fetch(u).then(function(r){return r.json();}).catch(function(){return {};});});
  Promise.all(got).then(function(js){
    clearTimeout(to);
    var out=[];
    js.forEach(function(j){((j&&j.events)||[]).forEach(function(x){var e=tsdbEv(x);if(e)out.push(e);});});
    if(out.length){try{localStorage.setItem(TSKEY,JSON.stringify({t:Date.now(),ev:out}));}catch(e){}}
    fin(out.length?out:(c?c.ev:[]));
  }).catch(function(){clearTimeout(to);fin(c?c.ev:[]);});
}
/* ---------- data ---------- */
function compact(e){
  var c=(e.competitions&&e.competitions[0])||{},cs=c.competitors||[],h=null,a=null,i;
  for(i=0;i<cs.length;i++){
    var x=cs[i],t=x.team||{};
    var o={id:String(t.id||""),n:t.displayName||t.shortDisplayName||t.name||"?",l:t.logo||"",
           sc:(x.score==null?"":String(x.score)),w:!!x.winner};
    if(x.homeAway==="home")h=o;else if(!a)a=o;
  }
  var stt=(c.status&&c.status.type)||{};
  var lid="",m=/l:(\d+)/.exec(String(e.uid||""));
  if(m)lid=m[1];
  return {id:String(e.id||""),d:e.date||"",lg:lid,sl:(e.season&&e.season.slug)||"",
          h:h||{id:"",n:"?",l:"",sc:""},a:a||{id:"",n:"?",l:"",sc:""},
          s:stt.state||"pre",sd:stt.shortDetail||stt.detail||"",dc:(c.status&&c.status.displayClock)||"",
          v:(c.venue&&c.venue.fullName)||""};
}
function fetchDay(tok,cb){
  var k=dkey(tok),c=cacheGet(k),now=Date.now(),ttl=(tok<todayTok()?TTL_PAST:TTL_NOW);
  if(c&&(now-c.t)<ttl){cb(null,c.ev);return;}
  var done=false,fin=function(err,ev){if(done)return;done=true;cb(err,ev);};
  var to=setTimeout(function(){fin("timeout",c?c.ev:[]);},15000);
  try{
    fetch(API+k).then(function(r){return r.json();}).then(function(j){
      clearTimeout(to);
      var ev=((j&&j.events)||[]).map(compact);
      if(ev.length||!c)cachePut(k,ev);
      fin(null,ev.length?ev:(c?c.ev:[]));
    }).catch(function(){clearTimeout(to);fin("err",c?c.ev:[]);});
  }catch(e){clearTimeout(to);fin("err",c?c.ev:[]);}
}
function load(cb){
  if(M.busy){M.wait=cb;return;}
  M.busy=true;M.err="";
  var toks=toksFor(M.win),out=[],need=toks.length+1,errs=0;
  var finish=function(){
    var seen={},uniq=[];
    for(var i=0;i<out.length;i++){if(!seen[out[i].id]){seen[out[i].id]=1;uniq.push(out[i]);}}
    M.ev=uniq;M.loaded=true;M.busy=false;M.updated=Date.now();
    M.err=(errs===toks.length&&!uniq.length)?"Could not load the fixtures. Check the TV's internet, then press Refresh.":"";
    var w=M.wait;M.wait=null;(w||cb||function(){})();
  };
  toks.forEach(function(tok){
    fetchDay(tok,function(err,ev){
      if(err)errs++;
      out=out.concat(ev||[]);
      if(--need>0)return;
      finish();
    });
  });
  fetchTsdb(function(ev){out=out.concat(ev||[]);if(--need>0)return;finish();});
}
function leagueName(e){
  for(var i=0;i<LEAGUES.length;i++)if(LEAGUES[i][0]===e.lg)
    return I18N.lang()==="ar"&&LEAGUES[i][2]?LEAGUES[i][2]:LEAGUES[i][1];
  var cf=catFind(e.lg);
  if(cf&&cf.n)return cf.n;
  var s=String(e.sl||"").replace(/^\d{4}(-\d{2,4})?-/,"").replace(/-/g," ").replace(/^\s+|\s+$/g,"");
  if(!s||s==="regular season"||s==="final stage"||s==="round of 32")return "";
  return s.replace(/\b[a-z]/g,function(ch){return ch.toUpperCase();});
}
function filtered(){
  var list=M.ev.slice(),i;
  if(M.win==="results")list=list.filter(function(e){return e.s==="post";});
  var c=M.comp;
  if(c==="top")list=list.filter(function(e){return TOP.indexOf(e.lg)>=0;});
  else if(c==="myteams"){
    var ids={},tt=teams();
    for(i=0;i<tt.length;i++)ids[tt[i].id]=1;
    list=list.filter(function(e){return ids[e.h.id]||ids[e.a.id];});
  }else if(c&&c!=="all")list=list.filter(function(e){return e.lg===c;});
  list.sort(function(x,y){
    var dx=Date.parse(x.d),dy=Date.parse(y.d);
    if(dx===dy)return String(x.id)<String(y.id)?-1:1;
    return M.win==="results"?(dy-dx):(dx-dy);
  });
  return list;
}
function chipLeagues(){
  var seen={},out=[],i;
  for(i=0;i<M.ev.length;i++){
    var e=M.ev[i];
    if(M.win==="results"&&e.s!=="post")continue;
    if(!e.lg)continue;
    var nm=leagueName(e);
    if(!nm)continue;
    if(!seen[e.lg]){seen[e.lg]=0;out.push(e.lg);}
    seen[e.lg]++;
  }
  out.sort(function(a,b){return seen[b]-seen[a];});
  return out.slice(0,10);
}

/* ---------- small builders ---------- */
function fbtn(cls,label,key,fn){
  var b=el("button",cls,label);
  b.className=(cls.indexOf("f")<0?cls+" f":cls);
  b._k=key;
  b.onclick=fn;
  return b;
}
function dialog(cls,build){
  var d=$("dialog");
  if(!d)return;
  d.textContent="";d.className=cls||"";build(d);d.classList.remove("hidden");
  var f=Nav.focusables()[0];if(f)f.focus({preventScroll:true});
}
function closeMine(){
  M.dlg=false;
  A().closeDialog();
  var r=M.retFocus;M.retFocus=null;
  if(r&&document.body.contains(r)){try{r.focus({preventScroll:true});}catch(e){}}
}
function note(msg){var st=$("status");if(st)st.textContent=msg;}
function statusText(e){
  if(e.s==="in")return I18N.t("Live")+(e.dc?"  "+e.dc:"");
  if(e.s==="post")return I18N.t("Finished")+(e.sd&&e.sd!=="FT"?"  ("+e.sd+")":"");
  return I18N.t("Not started");
}
function scoreText(e){
  if(e.s==="pre")return "";
  var a=e.h.sc===""?"0":e.h.sc,b=e.a.sc===""?"0":e.a.sc;
  return a+" - "+b;
}

/* ---------- the page ---------- */
function paintList(w){
  var box=el("div","mtlist");
  var rows=filtered();
  /* 0.9.164: the page no longer moves on this screen. Every match of the chosen
     filter is drawn into the list and the list scrolls inside its own box, the
     same shape as the Live TV columns, so there are no pages to turn. */
  var pages=1;
  if(M.page>pages-1)M.page=pages-1;
  if(M.page<0)M.page=0;
  if(!M.loaded&&!M.err){
    box.appendChild(el("div","mtmsg","Loading the fixtures..."));
  }else if(M.err){
    box.appendChild(el("div","mtmsg",M.err));
    box.appendChild(fbtn("btn","Try again","a:retry",function(){M.err="";M.loaded=false;cacheClear();A().render();}));
  }else if(!rows.length){
    box.appendChild(el("div","mtmsg",M.comp==="myteams"?"No matches for the teams you follow in this range.":"No matches in this range."));
  }else{
    var from=0,to=rows.length;
    for(var i=from;i<to;i++){
      (function(e){
        var b=el("button","mtrow f");
        if(e.s==="in")b.className+=" live";
        if(isFollowed(e.h.id)||isFollowed(e.a.id))b.className+=" fav";
        b._k="e:"+e.id;
        var hs=el("div","mth");
        var hl=el("span","mtlogo");
        if(e.h.l)hl.style.backgroundImage='url("'+e.h.l.replace(/["\\\n\r]/g,"")+'")';
        var hn=el("span","mtname",e.h.n);hn.setAttribute("dir","auto");
        hs.appendChild(hl);hs.appendChild(hn);
        var mid=el("div","mtmid");
        var t1=el("div","mttime",e.s==="pre"?hm(e.d):scoreText(e));
        t1.setAttribute("dir","ltr");
        var t2=el("div","mtlg",leagueName(e)||I18N.t("Football"));t2.setAttribute("dir","auto");
        var t3=el("div","mtdt",dayLabel(evTok(e))+(e.s==="in"?"  \u00B7  "+I18N.t("Live"):e.s==="post"?"  \u00B7  "+I18N.t("Finished"):""));
        mid.appendChild(t1);mid.appendChild(t2);mid.appendChild(t3);
        var as=el("div","mta");
        var an=el("span","mtname",e.a.n);an.setAttribute("dir","auto");
        var al=el("span","mtlogo");
        if(e.a.l)al.style.backgroundImage='url("'+e.a.l.replace(/["\\\n\r]/g,"")+'")';
        as.appendChild(an);as.appendChild(al);
        b.appendChild(hs);b.appendChild(mid);b.appendChild(as);
        b.onclick=function(){matchDialog(e,b);};
        box.appendChild(b);
      })(rows[i]);
    }
  }
  /* the focused match is brought into the list by moving the list itself, never
     the page: the page cannot scroll on this screen */
  box.addEventListener("focusin",function(e){
    var t=e.target;
    if(!t||!t.classList||!t.classList.contains("mtrow"))return;
    var r,b;
    try{r=t.getBoundingClientRect();b=box.getBoundingClientRect();}catch(x){return;}
    if(!r.height||!b.height)return;
    var pad=8;
    if(r.top<b.top+pad)box.scrollTop=Math.max(0,box.scrollTop-(b.top+pad-r.top));
    else if(r.bottom>b.bottom-pad)box.scrollTop=box.scrollTop+(r.bottom-b.bottom+pad);
  });
  w.appendChild(box);
  return {pages:pages,count:rows.length};
}

function page(c){
  var sk=stadiumKey();
  var w=el("div","mtc mtst-"+sk);
  var stage=el("div","mtstage");stage.style.backgroundImage="url('"+stadiumPhoto(sk)+"')";stage.style.backgroundPosition=stadiumFocus(sk);w.appendChild(stage);
  var head=el("div","mthead");
  var tl=el("div","mtt");
  tl.appendChild(el("h1","","Matches"));
  tl.appendChild(el("p","ssub","Fixtures, live scores and results. Times are Cairo time."));
  head.appendChild(tl);
  var acts=el("div","mtacts");
  acts.appendChild(fbtn("btn","My teams","a:teams",function(){teamsDialog();}));
  acts.appendChild(fbtn("btn","Competitions","a:comps",function(){
    M.focusKey="a:comps";compsDialog();
  }));
  acts.appendChild(fbtn("btn","Alerts","a:alerts",function(){alertsDialog();}));
  acts.appendChild(fbtn("btn","Stadium look","a:stadium",function(){
    M.focusKey="a:stadium";stadiumDialog();
  }));
  acts.appendChild(fbtn("btn","Refresh","a:refresh",function(){
    M.focusKey="a:refresh";M.loaded=false;M.err="";cacheClear();
    A().render();
  }));
  head.appendChild(acts);
  w.appendChild(head);

  var fr=el("div","mtf");
  var wins=[["today","Today"],["tomorrow","Tomorrow"],["next7","Next 7 days"],["results","Results"],["day","Choose a day"]];
  for(var i=0;i<wins.length;i++){
    (function(key,label){
      var on=(M.win===key);
      var b=fbtn("btn"+(on?" on":""),label,"d:"+key,function(){
        M.focusKey="d:"+key;M.win=key;M.page=0;
        if(key==="day"){dayDialog();return;}
        A().render();
      });
      fr.appendChild(b);
    })(wins[i][0],wins[i][1]);
  }
  w.appendChild(fr);

  var chips=el("div","mtchips");
  var cdefs=[["top","Top leagues"],["all","All competitions"],["myteams","My teams"]];
  for(var j=0;j<cdefs.length;j++){
    (function(key,label){
      var b=fbtn("mtchip"+(M.comp===key?" on":""),label,"c:"+key,function(){
        M.focusKey="c:"+key;M.comp=key;M.page=0;A().render();
      });
      chips.appendChild(b);
    })(cdefs[j][0],cdefs[j][1]);
  }
  var lids=chipLeagues();
  (function(){var fol=comps();for(var q=0;q<fol.length;q++)if(lids.indexOf(fol[q].id)<0)lids.push(fol[q].id);})();
  for(var k=0;k<lids.length;k++){
    (function(lid){
      var nm="",probe=null,ii;
      for(ii=0;ii<M.ev.length;ii++)if(M.ev[ii].lg===lid){probe=M.ev[ii];break;}
      if(probe)nm=leagueName(probe);
      if(!nm){var cf=catFind(lid);if(cf&&cf.n)nm=cf.n;}
      if(!nm)return;
      var b=fbtn("mtchip"+(M.comp===lid?" on":""),nm,"c:"+lid,function(){
        M.focusKey="c:"+lid;M.comp=lid;M.page=0;A().render();
      });
      b.setAttribute("dir","auto");
      chips.appendChild(b);
    })(lids[k]);
  }
  chips.addEventListener("focusin",function(e){
    var t=e.target;
    if(!t||!t.classList||!t.classList.contains("mtchip"))return;
    try{t.scrollIntoView({block:"nearest",inline:"nearest"});}catch(x){}
  });
  w.appendChild(chips);

  var info=paintList(w);

  var foot=el("div","mtfoot");
  var credit=el("div","mtcredit",(M.win==="day"?dayLabel(todayTok()+M.dayOff*86400000)+"  \u00B7  ":"")+I18N.t("Times are Cairo time")+"  \u00B7  "+I18N.t("Data: ESPN and TheSportsDB")+(M.updated?"  \u00B7  "+I18N.t("Updated ")+hm(M.updated):""));
  credit.setAttribute("dir","auto");
  foot.appendChild(credit);
  var pg=el("div","mtpager");
  if(info.pages>1){
    pg.appendChild(fbtn("btn","Previous","p:prev",function(){
      if(M.page>0){M.page--;M.focusKey="p:prev";A().render();}
    }));
    var pnum=el("div","mtpage");pnum.appendChild(el("span","",I18N.t("Page ")));
    var pn2=el("span","",(M.page+1)+" / "+info.pages);pn2.setAttribute("dir","ltr");
    pnum.appendChild(pn2);pg.appendChild(pnum);
    pg.appendChild(fbtn("btn","Next","p:next",function(){
      if(M.page<info.pages-1){M.page++;M.focusKey="p:next";A().render();}
    }));
  }
  foot.appendChild(pg);
  w.appendChild(foot);
  c.appendChild(w);

  /* focus: back to what the user last chose, otherwise the first match */
  var target=null;
  if(M.focusKey){
    var all=w.querySelectorAll(".f");
    for(var q=0;q<all.length;q++){if(all[q]._k===M.focusKey){target=all[q];break;}}
    if(target&&M.focusKey.indexOf("e:")===0&&!document.body.contains(target))target=null;
  }
  M.focusKey="";
  if(!target)target=w.querySelector(".mtrow")||w.querySelector(".mtf .f")||w.querySelector(".f");
  if(target&&!A().st.noFocus)target.focus({preventScroll:true});

  if(!M.busy&&(!M.loaded||(Date.now()-M.updated)>5*60*1000)){
    load(function(){if(A().st&&A().st.tab==="matches")A().render();});
  }
}

/* ---------- dialogs ---------- */
function matchDialog(e,fromEl){
  M.dlg=true;M.retFocus=fromEl||document.activeElement;
  dialog("compact",function(d){
    var f=el("div","dform");
    var h=el("h2","",e.h.n+"  "+I18N.t("vs")+"  "+e.a.n);h.setAttribute("dir","auto");
    f.appendChild(h);
    var l1=el("p","mtline",dayLabel(evTok(e))+"  \u00B7  "+hm(e.d)+"  "+I18N.t("Cairo time")+"  \u00B7  "+statusText(e)+(scoreText(e)?"  \u00B7  "+scoreText(e):""));
    l1.setAttribute("dir","auto");
    f.appendChild(l1);
    var lg=leagueName(e);
    if(lg){var l2=el("p","mtline",lg);l2.setAttribute("dir","auto");f.appendChild(l2);}
    if(e.v){var l3=el("p","mtline",I18N.t("Venue: ")+e.v);l3.setAttribute("dir","auto");f.appendChild(l3);}

    [e.h,e.a].forEach(function(t){
      if(!t.id)return;
      var on=isFollowed(t.id);
      f.appendChild(fbtn("row2",(on?"\u2605  ":"\u2606  ")+(on?I18N.t("Following "):I18N.t("Follow "))+t.n,"",function(){
        var now=toggleTeam(t);
        note((now?I18N.t("Following "):I18N.t("Stopped following "))+t.n);
        matchDialog(e,fromEl);
      }));
      f.appendChild(fbtn("row2","\u2315  "+I18N.t("Search channels for ")+t.n,"",function(){
        closeMine();
        var a=A();
        if(a.st){a.st.query=t.n;a.st.tab="search";a.st.view="rows";a.st.fromRows=false;a.render();}
      }));
    });
    f.appendChild(fbtn("btn","Close","",function(){closeMine();}));
    d.appendChild(f);
  });
}
/* 0.9.111: the team list he asked for. Every competition ESPN carries publishes
   its clubs and national teams as one free, keyless list; the ones for the
   competitions he follows are fetched once a day and cached, then searched
   here. Nothing is typed by hand and nothing is invented. */
function teamsCache(){try{var o=JSON.parse(localStorage.getItem(TKEY)||"{}");return o&&typeof o==="object"?o:{};}catch(e){return {};}}
function teamsPut(slug,list){var all=teamsCache();all[slug]={t:Date.now(),list:list};try{localStorage.setItem(TKEY,JSON.stringify(all));}catch(e){}}
function teamSources(){
  var ids={},out=[];
  var add=function(id){id=String(id||"");if(!id||ids[id])return;ids[id]=1;out.push(id);};
  comps().forEach(function(c){add(c.id);});
  TOP.forEach(add);
  add("606"); /* the FIFA World Cup entry carries the national teams */
  return out.slice(0,10);
}
function slugFor(id){
  var cf=catFind(id);if(cf&&cf.slug)return cf.slug;
  var a=comps();for(var i=0;i<a.length;i++)if(String(a[i].id)===String(id)&&a[i].slug)return a[i].slug;
  return "";
}
function fetchTeams(cb){
  /* the league slugs live in the same catalogue the competition picker uses,
     so make sure it is loaded before asking ESPN for any team list */
  fetchCat(function(){fetchTeamsNow(cb);});
}
function fetchTeamsNow(cb){
  var ids=teamSources(),cache=teamsCache(),now=Date.now(),out=[],todo=[],i;
  for(i=0;i<ids.length;i++){
    var slug=slugFor(ids[i]);if(!slug)continue;
    var c=cache[slug];
    if(c&&c.list&&now-c.t<864e5){out=out.concat(c.list);continue;}
    todo.push(slug);
  }
  if(!todo.length){cb(out);return;}
  var left=todo.length,done=false;
  var fin=function(){if(done)return;done=true;cb(out);};
  todo.forEach(function(sl){
    fetch("https://site.api.espn.com/apis/site/v2/sports/soccer/"+sl+"/teams").then(function(r){return r.json();}).then(function(j){
      var lg=((j&&j.sports)||[{}])[0].leagues||[],ts=(lg[0]&&lg[0].teams)||[],list=[],k;
      for(k=0;k<ts.length;k++){
        var t=ts[k]&&ts[k].team;if(!t||!t.id)continue;
        list.push({id:String(t.id),n:String(t.displayName||t.name||""),l:String((lg[0]&&lg[0].name)||sl)});
      }
      if(list.length)teamsPut(sl,list);
      out=out.concat(list);
      if(--left<=0)fin();
    }).catch(function(){if(--left<=0)fin();});
  });
}
function teamsDialog(){
  M.dlg=true;M.retFocus=document.activeElement;
  dialog("compact",function(d){
    var f=el("div","dform");
    f.appendChild(el("h2","","My teams"));
    f.appendChild(el("p","note","Search a club or a national team and follow it. Its fixtures then show under My teams."));
    var inp=document.createElement("input");
    inp.className="f sinput";inp.type="text";inp.placeholder=I18N.t("Search a team");
    f.appendChild(inp);
    var box=el("div","mtlist");f.appendChild(box);
    var msg=el("p","note","Loading teams...");f.appendChild(msg);
    var all=null;
    var draw=function(q){
      box.textContent="";
      var fol=teams(),i;
      if(fol.length){
        box.appendChild(el("div","mtlab",I18N.t("Following")));
        for(i=0;i<fol.length;i++)(function(t){
          var b=fbtn("row2","\u2605  "+t.n+"   \u2014   "+I18N.t("Remove"),"",function(){
            toggleTeam(t);note(I18N.t("Stopped following ")+t.n);draw(inp.value.trim().toLowerCase());A().render();
          });
          b.setAttribute("dir","auto");
          box.appendChild(b);
        })(fol[i]);
      }
      if(!all)return;
      box.appendChild(el("div","mtlab",I18N.t("Clubs and national teams")));
      var n=0;
      for(i=0;i<all.length&&n<60;i++){
        var t=all[i];
        if(isFollowed(t.id))continue;
        if(q&&t.n.toLowerCase().indexOf(q)<0)continue;
        n++;
        (function(t){
          var b=fbtn("row2","+  "+t.n+(t.l?"   \u00B7   "+t.l:""),"",function(){
            toggleTeam(t);note(I18N.t("Following ")+t.n);draw(inp.value.trim().toLowerCase());A().render();
          });
          b.setAttribute("dir","auto");
          box.appendChild(b);
        })(t);
      }
      if(!n)box.appendChild(el("p","mtline","No team matches that name."));
    };
    draw("");
    fetchTeams(function(list){
      var seen={},i;all=[];
      /* if ESPN's team list cannot be reached from this device, fall back to the
         teams that are in the fixtures already on screen: never an empty page. */
      if(!list||!list.length){
        for(i=0;i<M.ev.length;i++){
          var e0=M.ev[i];
          if(e0.h&&e0.h.id)list.push({id:String(e0.h.id),n:String(e0.h.n||""),l:leagueName(e0)});
          if(e0.a&&e0.a.id)list.push({id:String(e0.a.id),n:String(e0.a.n||""),l:leagueName(e0)});
        }
      }
      for(i=0;i<list.length;i++){if(!list[i]||!list[i].id||seen[list[i].id])continue;seen[list[i].id]=1;all.push(list[i]);}
      all.sort(function(a,b){return a.n<b.n?-1:(a.n>b.n?1:0);});
      msg.textContent=all.length?"":"Could not load the team list. Check the internet and try again.";
      draw(inp.value.trim().toLowerCase());
    });
    inp.oninput=function(){draw(inp.value.trim().toLowerCase());};
    f.appendChild(fbtn("btn","Close","",function(){closeMine();}));
    d.appendChild(f);
  });
}
function compsDialog(){
  M.dlg=true;M.retFocus=document.activeElement;
  dialog("compact",function(d){
    var f=el("div","dform");
    f.appendChild(el("h2","","Competitions"));
    f.appendChild(el("p","note","Follow any competition ESPN carries, and its matches show under All competitions."));
    var inp=document.createElement("input");
    inp.className="f sinput";inp.type="text";inp.placeholder=I18N.t("Search a competition");
    f.appendChild(inp);
    var box=el("div","mtlist");f.appendChild(box);
    var msg=el("p","note","Loading the competition list...");f.appendChild(msg);
    var draw=function(list,q){
      box.textContent="";
      var n=0;
      for(var i=0;i<list.length&&n<80;i++){
        var c=list[i];
        if(q&&String(c.n).toLowerCase().indexOf(q)<0)continue;
        n++;
        (function(c){
          var on=isComp(c.id);
          var b=fbtn("row2",(on?"\u2605  ":"")+c.n+(on?"   \u2014   "+I18N.t("Following"):""),"",function(){
            var now=toggleComp(c);
            note((now?I18N.t("Following "):I18N.t("Stopped following "))+c.n);
            draw(list,inp.value.trim().toLowerCase());A().render();
          });
          b.setAttribute("dir","auto");
          box.appendChild(b);
        })(c);
      }
      if(!n)box.appendChild(el("p","mtline","Nothing in ESPN's list matches that name."));
    };
    fetchCat(function(list){
      msg.textContent=list.length?"":"Could not load the competition list. Check the internet and try again.";
      if(list.length)draw(list,"");
    });
    inp.oninput=function(){fetchCat(function(list){draw(list,inp.value.trim().toLowerCase());});};
    f.appendChild(fbtn("btn","Close","",function(){closeMine();}));
    d.appendChild(f);
  });
}
function dayDialog(){
  M.dlg=true;M.retFocus=document.activeElement;
  dialog("compact",function(d){
    var f=el("div","dform");
    f.appendChild(el("h2","","Choose a day"));
    f.appendChild(el("p","note","Kick-off times are Cairo time. Days with no matches still open, empty."));
    var t0=todayTok();
    for(var i=-3;i<=10;i++){
      (function(off){
        var on=(M.win==="day"&&M.dayOff===off);
        var b=fbtn("row2",(on?"\u25CF  ":"")+dayLabel(t0+off*86400000),"",function(){
          M.dayOff=off;M.win="day";M.page=0;M.focusKey="d:day";
          M.dlg=false;A().closeDialog();A().render();
        });
        f.appendChild(b);
      })(i);
    }
    f.appendChild(fbtn("btn","Close","",function(){closeMine();}));
    d.appendChild(f);
  });
}

/* Back inside this section closes our own dialogs first. */
document.addEventListener("keydown",function(e){
  var a=A();
  if(!a.st||a.st.tab!=="matches")return;
  var k=e.keyCode;
  if(k===Nav.KEY.BACK||k===Nav.KEY.ESC||k===Nav.KEY.BKSP){
    if(M.dlg){e.stopPropagation();e.preventDefault();closeMine();}
  }
},true);


/* ---------- what the Tonight row shows ----------
   Live matches and the next kick-offs, in Cairo time and in the current
   language, from the day already loaded for the Matches section. */
function tonightInfo(){
  var out={live:[],later:[]};
  for(var i=0;i<M.ev.length;i++){
    var e=M.ev[i];
    if(e.s==="in")out.live.push({id:e.id,h:e.h.n,a:e.a.n,sc:scoreText(e),lg:leagueName(e),t:hm(e.d)});
    else if(e.s==="pre")out.later.push({id:e.id,h:e.h.n,a:e.a.n,lg:leagueName(e),t:hm(e.d),tok:evTok(e)});
  }
  out.live.sort(function(x,y){return 0;});
  out.later.sort(function(x,y){return x.tok-y.tok;});
  return out;
}
/* ---------- match alerts ----------
   While Mimo is open, one poll of today's scoreboard watches the teams he
   follows and raises a banner when one kicks off, when a goal goes in and at
   full time. A TV web app has no background push: nothing here runs unless
   the app is open, and the panel says so. Alerts are off until he turns them
   on. */
var AKEY="mimo_match_alerts_v1";
var AL={last:0,busy:false,shown:0};
function alertsOn(){var o=prefs();return !!o.alerts;}
function alWant(k){var o=prefs();return o[k]==null?true:!!o[k];}
function alSnap(){try{var o=JSON.parse(localStorage.getItem(AKEY)||"{}");return o&&typeof o==="object"?o:{};}catch(e){return {};}}
function alSave(o){try{localStorage.setItem(AKEY,JSON.stringify(o));}catch(e){}}
function num(x){var n=parseInt(x,10);return isNaN(n)?0:n;}
function alMine(e){var t=teams(),i;for(i=0;i<t.length;i++){if(t[i].id&&(t[i].id===e.h.id||t[i].id===e.a.id))return true;}return false;}
function alPlaying(){var p=$("player");if(!p||p.classList.contains("hidden"))return false;var v=$("video");return !!(v&&!v.paused&&!v.ended);}
function fetchFresh(tok,cb){
  var k=dkey(tok),done=false,fin=function(err,ev){if(done)return;done=true;cb(err,ev);};
  var to=setTimeout(function(){fin("timeout",null);},15000);
  try{
    fetch(API+k).then(function(r){return r.json();}).then(function(j){
      clearTimeout(to);
      var ev=((j&&j.events)||[]).map(compact);
      if(ev.length)cachePut(k,ev);
      fin(null,ev);
    }).catch(function(){clearTimeout(to);fin("err",null);});
  }catch(e){clearTimeout(to);fin("err",null);}
}
function hideAlert(){var b=$("malert");if(b)b.classList.add("hidden");}
function showAlert(kind,e){
  var box=$("malert");if(!box)return;
  box.textContent="";
  var sc=scoreText(e),lg=leagueName(e),DOT="  \u00B7  ";
  var title="",sub="";
  if(kind==="kick"){title=I18N.t("Kick-off");sub=e.h.n+"  "+I18N.t("vs")+"  "+e.a.n+(lg?DOT+lg:"");}
  else if(kind==="goal"){title=I18N.t("Goal! ")+(sc||"");sub=e.h.n+"  "+I18N.t("vs")+"  "+e.a.n+(e.dc?DOT+e.dc:"");}
  else{title=I18N.t("Full time")+(sc?" "+sc:"");sub=e.h.n+"  "+I18N.t("vs")+"  "+e.a.n+(lg?DOT+lg:"");}
  var t1=el("div","adt",title);t1.setAttribute("dir","auto");
  var t2=el("div","ads",sub);t2.setAttribute("dir","auto");
  box.appendChild(t1);box.appendChild(t2);
  var row=el("div","adr");
  var ob=el("button","btn f primary",I18N.t("Open Matches"));
  ob.onclick=function(){
    hideAlert();
    var a=A();
    if(a.st){a.st.tab="matches";a.st.view="rows";a.st.fromRows=false;a.render();}
  };
  var db=el("button","btn f",I18N.t("Dismiss"));
  db.onclick=hideAlert;
  row.appendChild(ob);row.appendChild(db);
  box.appendChild(row);
  /* never over the adhan banner, and never steal focus from a running video */
  var ad=$("adhan");
  box.style.bottom=(ad&&!ad.classList.contains("hidden"))?"330px":"";
  box.classList.remove("hidden");
  if(!alPlaying()){try{ob.focus({preventScroll:true});}catch(x){}}
  clearTimeout(AL.shown);
  AL.shown=setTimeout(hideAlert,25000);
}
function alPoll(force){
  if(!alertsOn()||!teams().length)return;
  if(AL.busy)return;
  var now=Date.now(),snap=alSnap();
  var live=false,k;
  for(k in snap)if(snap.hasOwnProperty(k)&&snap[k]&&snap[k].s==="in")live=true;
  var wait=live?60000:300000;
  if(!force&&AL.last&&now-AL.last<wait)return;
  AL.last=now;
  /* after a gap the app was closed: take stock without replaying old news */
  var stale=!(snap.__t&&now-snap.__t<15*60000);
  AL.busy=true;
  fetchFresh(todayTok(),function(err,ev){
    AL.busy=false;
    if(err||!ev)return;
    var next={__t:Date.now()},fired=null;
    for(var i=0;i<ev.length;i++){
      var e=ev[i];
      if(!alMine(e))continue;
      var p=snap[e.id];
      if(p&&!stale){
        if(alWant("alKick")&&p.s==="pre"&&e.s==="in")fired=fired||["kick",e];
        else if(alWant("alGoal")&&p.s==="in"&&e.s==="in"&&(num(e.h.sc)>num(p.hs)||num(e.a.sc)>num(p.as)))fired=fired||["goal",e];
        else if(alWant("alEnd")&&p.s==="in"&&e.s==="post")fired=fired||["end",e];
      }
      next[e.id]={s:e.s,hs:e.h.sc,as:e.a.sc};
    }
    alSave(next);
    if(fired)showAlert(fired[0],fired[1]);
  });
}
function alertsDialog(){
  M.dlg=true;M.retFocus=document.activeElement;
  dialog("compact",function(d){
    var f=el("div","dform");
    f.appendChild(el("h2","",I18N.t("Match alerts")));
    f.appendChild(el("p","note",I18N.t("A banner appears over whatever is playing when a team you follow kicks off, scores or reaches full time. Alerts only work while Mimo IPTV is open: the TV app cannot be woken in the background.")));
    var list=teams();
    f.appendChild(el("p","mtline",list.length?(list.length===1?I18N.t("You follow 1 team."):I18N.t("You follow ")+list.length+I18N.t(" teams.")):I18N.t("You follow no teams yet. Follow one from any match.")));
    var rows=[["alerts","Match alerts"],["alKick","Alert me when a followed team kicks off"],["alGoal","Alert me when a followed team scores"],["alEnd","Alert me at full time"]];
    rows.forEach(function(r){
      var on=(r[0]==="alerts")?alertsOn():alWant(r[0]);
      var b=fbtn("row2",I18N.t(r[1])+"   \u2014   "+I18N.t(on?"On":"Off"),"",function(){
        setPref(r[0],!on);
        if(r[0]==="alerts"&&!on){AL.last=0;alPoll(true);}
        alertsDialog();
      });
      b.setAttribute("dir","auto");
      f.appendChild(b);
    });
    f.appendChild(fbtn("btn","My teams","",function(){teamsDialog();}));
    f.appendChild(fbtn("btn","Close","",function(){closeMine();}));
    d.appendChild(f);
  });
}
window.Matches={page:page,load:load,state:M,alerts:alertsOn,poll:alPoll,tonight:tonightInfo,ready:function(){return !!M.loaded;},refresh:function(){cacheClear();M.loaded=false;}};
setTimeout(function(){alPoll(true);},15000);
setInterval(function(){alPoll();},60000);
})();
