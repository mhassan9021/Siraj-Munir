/* Mimo IPTV - catalogue check (0.9.89)
   One button in Settings > Maintenance. It walks every series and every movie on
   the provider and checks that each row points at its own stream: the id the
   app would request for that episode, whether that id is the series id, whether
   the same id is used twice in a season, whether a direct link points somewhere
   else, whether a row sits under a different season than it claims, and whether
   one stream id appears under more than one series.

   Gentle on the panel on purpose: one request at a time, a pause between them
   and a longer pause every so often. It stops the moment the page is left and
   picks up where it stopped when it is started again. Nothing runs on its own
   and nothing runs in the background. */
(function(){
var K="mimo_audit_v1",PAUSE=260,BIG_PAUSE=1500,EVERY=40,MAXPROB=200;
var S=null,timer=0,ui=null,IDX={},reqs=0;
function el(t,c,x){return window.__app.el(t,c,x);}
function ls(){try{return JSON.parse(localStorage.getItem(K)||"null");}catch(e){return null;}}
function ss(o){try{localStorage.setItem(K,JSON.stringify(o));}catch(e){}}
function src(){var a=Store.sources()||[],id=Store.active();for(var i=0;i<a.length;i++)if(a[i].id===id)return a[i];return a[0]||null;}
function clean(v){return (v===undefined||v===null)?"":String(v).replace(/\s+/g,"");}
function tail(u){var m=/([^/]+)\.\w+(\?.*)?$/.exec(String(u||""));return m?m[1]:"";}
function jget(u){return fetch(u).then(function(r){return r.json();});}
function T(s){return I18N.t(s);}
function fresh(s){
  return {v:1,src:s.id,stage:"boot",cursor:0,series:null,probs:[],shared:[],
    counts:{series:0,eps:0,movies:0,bad:0},started:Date.now(),running:true};
}
function addProb(o){if(S.probs.length<MAXPROB)S.probs.push(o);S.counts.bad++;}
/* the same rule js/parse.js uses to pick the stream id of an episode */
function epId(e,sid){
  var cId=clean(e.id),cEid=clean(e.episode_id),cSid=clean(e.stream_id);
  if(cId&&cId!==sid)return cId;
  if(cEid)return cEid;
  if(cSid)return cSid;
  return cId;
}
function processSeries(it,info){
  var eps=(info&&info.episodes)||{},sid=clean(it.id),si=S.counts.series;
  S.counts.series++;
  Object.keys(eps).forEach(function(season){
    var arr=eps[season];if(!arr||!arr.forEach)return;
    var seen={};
    arr.forEach(function(e){
      var id=epId(e,sid),epn=clean(e.episode_num),why=[];
      S.counts.eps++;
      var rawId=clean(e.id),rawEid=clean(e.episode_id),rawSid=clean(e.stream_id);
      if(!id)why.push(T("no stream id"));
      if(rawId&&rawId===sid&&!rawEid&&!rawSid)why.push(T("the id is the series id"));
      var sf=clean(e.season);
      if(sf&&sf!==String(season))why.push(T("listed under another season"));
      var d=clean(e.direct_source);
      if(d&&tail(d)&&id&&tail(d)!==id)why.push(T("the direct link points at another id"));
      if(id&&seen[id])why.push(T("the same id twice in this season"));
      if(id&&!seen[id])seen[id]=1;
      if(id){
        if(IDX[id]!==undefined&&IDX[id]!==si){
          why.push(T("the same stream id is under more than one series"));
          if(S.shared.length<MAXPROB)S.shared.push({id:id,name:it.name,season:season,ep:epn,also:S.series[IDX[id]]?S.series[IDX[id]].name:""});
        } else if(IDX[id]===undefined){IDX[id]=si;}
      }
      if(why.length)addProb({t:"ep",name:it.name,season:String(season),ep:epn,id:id,why:why.join(", ")});
    });
  });
}
function processMovies(list){
  var ids={},names={};
  list.forEach(function(m){
    var id=clean(m.stream_id),nm=String(m.name||""),why=[];
    S.counts.movies++;
    if(!id)why.push(T("no stream_id"));
    if(id&&ids[id])why.push(T("the same stream_id is used by another movie"));
    if(id&&!ids[id])ids[id]=1;
    if(nm){var k=nm.toLowerCase().replace(/\s+/g," ").replace(/^\s+|\s+$/g,"");if(names[k]&&names[k]!==id)why.push(T("the same name is on two stream ids"));names[k]=id;}
    if(why.length)addProb({t:"mov",name:nm,id:id,why:why.join(", ")});
  });
}
function tick(){
  if(!S||!S.running)return;
  var s=src();if(!s){S.running=false;paint();return;}
  reqs++;
  var again=function(){if(timer)clearTimeout(timer);timer=setTimeout(tick,reqs%EVERY===0?BIG_PAUSE:PAUSE);};
  var fail=function(){S.running=false;S.error=T("The provider stopped answering. Start again to continue.");ss(S);paint();};
  if(S.stage==="boot"){
    jget(Parse.xtreamApi(s,"get_series")).then(function(j){
      var list=[];
      (j&&j.length?j:[]).forEach(function(x){list.push({id:String(x.series_id),name:String(x.name||"")});});
      S.series=list;S.stage="series";S.cursor=0;ss(S);paint();again();
    }).catch(fail);
    return;
  }
  if(S.stage==="series"){
    if(!S.series||S.cursor>=S.series.length){S.stage="movies";ss(S);again();return;}
    var it=S.series[S.cursor];
    jget(Parse.xtreamApi(s,"get_series_info","&series_id="+encodeURIComponent(it.id))).then(function(info){
      try{processSeries(it,info);}catch(e){}
      S.cursor++;ss(S);paint();again();
    }).catch(function(){S.cursor++;ss(S);paint();again();});
    return;
  }
  if(S.stage==="movies"){
    jget(Parse.xtreamApi(s,"get_vod_streams")).then(function(j){
      try{processMovies(j&&j.length?j:[]);}catch(e){}
      S.stage="done";S.running=false;ss(S);paint();
    }).catch(function(){S.stage="done";S.running=false;ss(S);paint();});
  }
}
function start(){
  var s=src();if(!s)return;
  var prev=ls();
  if(prev&&prev.v===1&&prev.src===s.id&&prev.stage!=="done"&&prev.series&&prev.cursor<prev.series.length){
    S=prev;S.running=true;S.error="";
  }else{
    S=fresh(s);IDX={};reqs=0;
  }
  ss(S);paint();tick();
}
function stop(){
  if(timer){clearTimeout(timer);timer=0;}
  if(S){S.running=false;ss(S);}
  paint();
}
function clearState(){S=null;IDX={};try{localStorage.removeItem(K);}catch(e){}paint();}
function pane(p){
  var s=src();
  var c=el("div","scard");
  c.appendChild(el("h3","",T("Check the catalogue")));
  c.appendChild(el("p","ssub",T("Walks every series and every movie on your provider and checks that each row points at its own stream. It runs only when you start it, in small batches, and can be stopped.")));
  p.appendChild(c);
  if(!s||s.kind!=="xtream"){c.appendChild(el("p","ssub",T("This check works on Xtream accounts only.")));ui=null;return;}
  var line=el("p","ssub","");
  var bar=el("div","audbar","");var fill=el("i","","");bar.appendChild(fill);
  var list=el("div","audlist","");
  var btn=el("button","btn f sm primary","");
  btn.onclick=function(){if(S&&S.running)stop();else start();};
  c.appendChild(line);c.appendChild(bar);c.appendChild(btn);c.appendChild(list);
  ui={line:line,fill:fill,list:list,btn:btn};
  if(!S){S=ls();}
  paint();
}
function paint(){
  if(!ui)return;
  var running=!!(S&&S.running),done=!!(S&&S.stage==="done");
  ui.btn.textContent=running?T("Stop the check"):(done?T("Start the check"):T("Start the check"));
  ui.line.textContent="";
  ui.list.textContent="";
  if(!S){ui.fill.style.width="0";ui.line.textContent=T("Nothing checked yet.");return;}
  var tot=(S.series&&S.series.length)||0;
  var pct=tot?Math.min(100,Math.round((S.stage==="series"?S.cursor:(S.stage==="movies"?tot:tot))/tot*100)):0;
  ui.fill.style.width=pct+"%";
  if(running&&S.stage==="series")ui.line.textContent=T("Checked")+" "+S.cursor+" / "+tot+"  \u00B7  "+S.counts.eps+" "+T("episodes");
  else if(running&&S.stage==="movies")ui.line.textContent=T("Checking the movies")+"...";
  else if(running)ui.line.textContent=T("Reading the catalogue")+"...";
  else if(done){
    ui.fill.style.width="100%";
    if(!S.counts.bad){
      ui.line.textContent=T("All clear")+". "+S.counts.series+" "+T("series")+", "+S.counts.eps+" "+T("episodes")+", "+S.counts.movies+" "+T("movies")+".";
    }else{
      ui.line.textContent=S.counts.bad+" "+T("rows that do not point at their own stream")+":";
    }
  }
  else if(S.error)ui.line.textContent=S.error;
  else ui.line.textContent=T("Stopped. Start again to continue where it stopped.");
  if(done&&S.counts.bad&&ui.list){
    var shown=S.probs.slice(0,60);
    shown.forEach(function(o){
      var li=el("div","audrow","");
      var nm=el("b","",String(o.name||"")+(o.t==="ep"?("  \u00B7  S"+o.season+" E"+o.ep):""));
      li.appendChild(nm);
      li.appendChild(el("span","audid","  \u2192  "+(o.id||"?")));
      li.appendChild(el("span","audwhy","  ("+o.why+")"));
      ui.list.appendChild(li);
    });
    if(S.counts.bad>S.probs.length)ui.list.appendChild(el("div","audrow",(S.counts.bad-S.probs.length)+" "+T("more")));
  }
  if(done&&ui.btn)ui.btn.textContent=T("Start the check");
}
window.Audit={pane:pane,stop:stop,start:start,clear:clearState,state:function(){return S;}};
})();
