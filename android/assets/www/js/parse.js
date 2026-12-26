function epTitle(t,sn,en){t=String(t||"");var r=/^[\s\W]*(?:[^\s]*?\s+-\s+)?(?:S\s*0*\d+\s*[-. ]*)?(?:E|EP|Episode)\s*0*\d+\s*[-:.)\]]*\s*/i;var m=/^(.*?)\bS\s*0*\d+\s*E\s*0*\d+\b[\s\-:.]*/i.exec(t);if(m)return t.slice(m[0].length);var n=t.replace(r,"");return n===t?t:n;}
(function(){
function classify(group,url,name){
  var u=(url||"").toLowerCase(), g=(group||"").toLowerCase();
  if(/\/movie\//.test(u)) return "movies";
  if(/\/series\//.test(u)) return "series";
  if(/\b(movie|movies|film|films|vod|cinema)\b/.test(g)) return "movies";
  if(/\b(series|show|shows|tv shows|episodes)\b/.test(g)) return "series";
  if(/\.(mp4|mkv|avi)(\?|$)/.test(u)) return "movies";
  return "live";
}
function attr(line,key){
  var m=new RegExp(key+'="([^"]*)"','i').exec(line);
  return m?m[1]:"";
}
function parseM3U(text){
  var out=[], lines=String(text).replace(/^\uFEFF/,"").split(/\r\n|\n|\r/), cur=null, n=0, plain=[];
  for(var i=0;i<lines.length;i++){
    var l=lines[i].trim();
    if(!l) continue;
    if(l.indexOf("#EXTINF")===0){
      var comma=l.lastIndexOf(",");
      cur={
        name:(comma>=0?l.slice(comma+1).trim():"")||attr(l,"tvg-name")||"Untitled",
        logo:attr(l,"tvg-logo"),
        cat:attr(l,"group-title")||"Other"
      };
    } else if(l.indexOf("#EXTVLCOPT:")===0 && cur){
      var mm=/^#EXTVLCOPT:sub-file=(.+)$/i.exec(l);
      if(mm){(cur.subs=cur.subs||[]).push({url:mm[1].trim()});}
    } else if(l[0]!=="#" && !cur && /^https?:\/\//i.test(l)){
      plain.push(l);
    } else if(l[0]!=="#" && cur){
      cur.url=l; cur.id="m"+(n++);
      cur.type=classify(cur.cat,l,cur.name);
      out.push(cur); cur=null;
    }
  }
  if(!out.length&&plain.length){
    if(/#EXT-X-STREAM-INF|#EXT-X-TARGETDURATION/.test(text)) return [{id:"m0",name:"Stream",logo:"",cat:"Other",url:null,type:"live",_single:true}];
    plain.forEach(function(u,i){var nm=decodeURIComponent((u.split("?")[0].split("/").pop()||"Stream"))||"Stream";out.push({id:"m"+i,name:nm,logo:"",cat:"Other",url:u,type:classify("",u,nm)});});
  }
  return out;
}
function rate(r){var x=parseFloat(r);return (x>0&&x<10)?x:0;}
function normServer(s){
  s=(s||"").trim().replace(/\/+$/,"");
  if(!/^https?:\/\//i.test(s)) s="http://"+s;
  return s.replace(/\/(player_api|get|panel_api|xmltv)\.php.*$/,"").replace(/\/c$/,"");
}
function xtreamApi(src,action,extra){
  var q="username="+encodeURIComponent(src.user)+"&password="+encodeURIComponent(src.pass)+(action?"&action="+action:"")+(extra||"");
  return normServer(src.server)+"/player_api.php?"+q;
}
function mapXtream(src,kind,cats,streams){
  var cm={}; (cats||[]).forEach(function(c){cm[String(c.category_id)]=c.category_name;});
  var base=normServer(src.server), out=[];
  (streams||[]).forEach(function(s){
    var cat=cm[String(s.category_id)]||"Other";
    if(kind==="live"){
      out.push({id:"l"+s.stream_id,added:+s.added||0,name:s.name,logo:s.stream_icon||"",cat:cat,type:"live",
        url:base+"/live/"+encodeURIComponent(src.user)+"/"+encodeURIComponent(src.pass)+"/"+s.stream_id+".m3u8"});
    } else if(kind==="movies"){
      var ext=s.container_extension||"mp4";
      out.push({id:"v"+s.stream_id,added:+s.added||0,rating:rate(s.rating),streamId:s.stream_id,name:s.name,logo:s.stream_icon||"",cat:cat,type:"movies",
        url:base+"/movie/"+encodeURIComponent(src.user)+"/"+encodeURIComponent(src.pass)+"/"+s.stream_id+"."+ext});
    } else {
      out.push({id:"s"+s.series_id,added:+s.last_modified||0,rating:rate(s.rating),name:s.name,logo:s.cover||"",cat:cat,type:"series",seriesId:s.series_id});
    }
  });
  return out;
}
function mapEpisodes(src,info,seriesId){
  var base=normServer(src.server), out=[];
  var isArr=function(x){return Object.prototype.toString.call(x)==="[object Array]";};
  var isObj=function(x){return !!x&&typeof x==="object"&&!isArr(x);};
  var empty=function(x){return !x||(isArr(x)&&!x.length)||(isObj(x)&&!Object.keys(x).length);};
  /* 0.9.263: panels do not all send episodes the same way. The standard shape is
     an object keyed by season, but some send a flat array of episodes that carry
     their own season number, some nest the whole thing under info.episodes, some
     send a `seasons` array of {season_number, episodes}, and some send a season
     object that is itself a map of episode number to episode. The first three
     shapes were handled; the last two came out as an empty series, and an empty
     array in `episodes` with the real data under info.episodes also came out
     empty because an empty array is truthy and blocked the fallback. All of
     those are handled here now. */
  var eps={};
  var add=function(sn,v){
    var n=+String(sn===undefined||sn===null?"":sn).replace(/[^0-9]/g,"")||1;
    if(!eps[n])eps[n]=[];
    if(isArr(v)){v.forEach(function(e){if(isObj(e))eps[n].push(e);});}
    else if(isObj(v))eps[n].push(v);
  };
  var raw=(info&&info.episodes);
  if(empty(raw)&&info&&info.info&&info.info.episodes)raw=info.info.episodes;
  if(empty(raw)&&info&&isArr(info.seasons))raw=info.seasons;
  if(empty(raw)&&info&&info.info&&isArr(info.info.seasons))raw=info.info.seasons;
  if(isArr(raw)){
    raw.forEach(function(e){
      if(!isObj(e))return;
      if(isArr(e.episodes)||isObj(e.episodes)){
        var sn=(e.season_number!==undefined&&e.season_number!==null)?e.season_number
              :(e.season!==undefined&&e.season!==null)?e.season:e.id;
        add(sn,e.episodes);return;
      }
      add(((e.season!==undefined&&e.season!==null)?e.season:(e.season_num!==undefined&&e.season_num!==null)?e.season_num:(e.s!==undefined?e.s:1)),e);
    });
  } else if(isObj(raw)){
    for(var k in raw)if(raw.hasOwnProperty(k)){
      var v=raw[k];
      if(isArr(v)){add(k,v);}
      else if(isObj(v)){
        var keys=Object.keys(v);
        var mapOfEps=keys.length>0&&keys.every(function(x){
          return isObj(v[x])&&(v[x].episode_num!==undefined||v[x].id!==undefined||v[x].title!==undefined||v[x].container_extension!==undefined);
        });
        if(mapOfEps){keys.forEach(function(x){add(k,v[x]);});}
        else add(k,v);
      }
    }
  }
  /* 0.9.88: some panels put the series id in `id` and the real episode stream id
     in `episode_id` or `stream_id`. Building the url from `id` there gives every
     episode of the series the same stream, which on a panel whose series and
     episode id ranges overlap plays a different series' episode. Prefer the
     episode's own id, and only fall back to `id` when it is not the series id. */
  var sid=(seriesId===undefined||seriesId===null)?"":String(seriesId).replace(/\s+/g,"");
  Object.keys(eps).sort(function(a,b){return a-b;}).forEach(function(season){
    eps[season].forEach(function(e){
      var ei=e.info||{};
      /* 0.9.31: providers differ. Some send no episode_num, some no title, some
         no container_extension, and some expect their direct_source URL to be
         used as given. Each case used to produce a name like "S1 E" and a URL
         that could not be opened. */
      var epn=(e.episode_num===undefined||e.episode_num===null)?"":String(e.episode_num).replace(/^\s+|\s+$/g,"");
      var ttl=epTitle(e.title,season,e.episode_num)||"";
      /* 0.9.32: a title that only restates the episode number ("Episode 1",
         "الحلقة 1") is not a real title; drop it so the lookup and fallback
         in episodesDialog take over. */
      if(/^\s*(episode|ep|e|الحلقة|حلقة|ح)\s*0*\d+\s*$/i.test(ttl))ttl="";
      var nm=("S"+season+(epn?" E"+epn:"")+(ttl?"  "+ttl:""));
      var dsrc=String(e.direct_source||"").replace(/^\s+|\s+$/g,"");
      var ext=String(e.container_extension||"").replace(/^\./,"")||"mp4";
      var eid="";
      var clean=function(v){return (v===undefined||v===null)?"":String(v).replace(/\s+/g,"");};
      var cId=clean(e.id), cEid=clean(e.episode_id), cSid=clean(e.stream_id);
      if(cId&&cId!==sid)eid=cId;
      else if(cEid)eid=cEid;
      else if(cSid)eid=cSid;
      else eid=cId;
      var eurl=dsrc?dsrc:(eid?(base+"/series/"+encodeURIComponent(src.user)+"/"+encodeURIComponent(src.pass)+"/"+eid+"."+ext):"");
      out.push({id:"e"+(eid||e.id),season:+season,ep:epn?+epn:0,episode:epn?+epn:0,title:ttl,epName:ttl,thumb:ei.movie_image||"",rating:rate(ei.rating),dur:ei.duration||"",plot:String(ei.plot||ei.description||ei.overview||ei.plot_outline||e.plot||e.description||"").replace(/\s+/g," ").replace(/^ | $/g,""),name:nm.replace(/\s+/g," "),logo:"",cat:"S"+season,type:"episode",
        seriesId:seriesId,streamId:eid,url:eurl});
    });
  });
  return out;
}
/* ---------- 0.9.33: cast, rating and trailer ----------
   Providers send these in several shapes: a comma-separated string, an array
   of names, or an array of objects. Anything missing stays missing; the detail
   page asks TMDB only for the gaps. */
function peopleList(raw){
  var out=[];
  if(!raw)return out;
  if(typeof raw==="object"&&raw.length!=null){
    for(var i=0;i<raw.length;i++){
      var o=raw[i];
      if(typeof o==="string")out.push(o);
      else if(o)out.push({name:String(o.name||o.actor||o.original_name||""),role:String(o.character||o.role||""),photo:String(o.profile_path||o.photo||"")});
    }
    return out;
  }
  var parts=String(raw).split(/\s*[,;|]\s*|\s{2,}|\n/);
  for(var j=0;j<parts.length;j++){
    var p=parts[j].replace(/^\s+|\s+$/g,"");if(!p)continue;
    /* "Robert Downey, Jr." and "Jr." stay with the name before them */
    if(out.length&&(/^[a-z]/.test(p)||p.length<4)){out[out.length-1]+=", "+p;continue;}
    out.push(p);
  }
  return out;
}
function castOf(info){
  if(!info)return [];
  var arr=peopleList(info.cast||info.actors||info.stars||""),list=[],seen={};
  var push=function(nm,role,photo){
    nm=String(nm||"").replace(/^\s+|\s+$/g,"");
    if(!nm||nm.length>60)return;
    role=String(role||"").replace(/^\s+|\s+$/g,"").replace(/^(as|as:)\s+/i,"");
    var k=nm.toLowerCase();if(seen[k])return;seen[k]=1;
    list.push({name:nm,role:role,photo:String(photo||"")});
  };
  for(var i=0;i<arr.length&&list.length<24;i++){
    var e=arr[i];
    if(typeof e==="string"){
      var m=/^(.+?)\s+(?:as|as:)\s+(.+)$/i.exec(e),m2=/^(.+?)\s*\(([^)]*)\)\s*$/.exec(e);
      if(m)push(m[1],m[2],"");
      else if(m2)push(m2[1],m2[2],"");
      else push(e,"","");
    } else push(e.name,e.role,e.photo);
  }
  return list;
}
/* A YouTube id from an id, a watch link, a short link or an embed link. */
function ytId(v){
  var s=String(v||"").replace(/^\s+|\s+$/g,"");
  if(!s)return "";
  var m=/(?:v=|youtu\.be\/|embed\/|shorts\/|\/v\/)([A-Za-z0-9_-]{11})/.exec(s);
  if(m)return m[1];
  return /^[A-Za-z0-9_-]{11}$/.test(s)?s:"";
}
function trailerOf(info){
  if(!info)return "";
  return ytId(info.youtube_trailer||info.trailer||info.youtube_trailer_id||info.youtube||"");
}
function ratingOf(info){
  if(!info)return 0;
  var r=parseFloat(info.rating);
  if(!(r>0))r=parseFloat(info.rating_5based)*2;
  if(!(r>0))r=parseFloat(info.vote_average);
  return (r>0&&r<=10)?Math.round(r*10)/10:0;
}
window.Parse={parseM3U:parseM3U,xtreamApi:xtreamApi,mapXtream:mapXtream,mapEpisodes:mapEpisodes,normServer:normServer,
  castOf:castOf,trailerOf:trailerOf,ratingOf:ratingOf,ytId:ytId};
if(typeof module!=="undefined") module.exports=window.Parse;
})();
