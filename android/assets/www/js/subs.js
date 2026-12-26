// Subtitle search: MySubs (no key) and SubDL (user's own free key). ES5 style.
// 0.9.27: resolve a real id first (TMDB from the provider, else IMDb through the
// free Cinemeta catalogue), search by that id, try title variants, and report
// which sources were asked and what each one answered.
(function(){
var MY="https://www.mysubs.org/api/v1";
var CINE="https://v3-cinemeta.strem.io";
function jget(url){return fetch(url).then(function(r){if(!r.ok)throw new Error("HTTP "+r.status);return r.json();});}
function b64ToBuf(b){var s=atob(b),n=s.length,u=new Uint8Array(n);for(var i=0;i<n;i++)u[i]=s.charCodeAt(i);return u.buffer;}
function cleanTitle(n){
  n=String(n||"").replace(/^(S\d+\s*E\d+)\s+/i,"");
  n=n.replace(/[\[\(][^\]\)]*[\]\)]/g,function(m){return /^[\[\(](19|20)\d\d[\]\)]$/.test(m)?"":" ";});
  n=n.replace(/\b(4k|uhd|fhd|hd|1080p|720p|480p|x264|x265|hevc|web-?dl|bluray|brrip|webrip|multi|ar|en|vod)\b/ig," ").replace(/[|_.]+/g," ").replace(/^\s*[A-Z]{2,3}\s*[-:]\s+/,"");
  return n.replace(/\s+/g," ").replace(/^[\s\-:]+/,"").replace(/[\s\-:]+$/,"").trim();
}
function yearOf(n){var m=/\b((?:19|20)\d\d)\b/.exec(String(n||""));return m?m[1]:"";}
/* Title variants worth asking for: as given, without the year, and shorter. */
function variants(title){
  var base=cleanTitle(title),out=[base];
  var noYear=base.replace(/\b(19|20)\d\d\b/g,"").replace(/\s+/g," ").trim();
  if(noYear&&noYear!==base)out.push(noYear);
  var w=base.split(" ").filter(Boolean);
  var three=w.slice(0,3).join(" "),four=w.slice(0,4).join(" ");
  if(w.length>3&&out.indexOf(three)<0)out.push(three);
  if(w.length>4&&out.indexOf(four)<0)out.push(four);
  return out.filter(function(x,i){return !!x&&out.indexOf(x)===i;});
}
/* Is the catalogue name close enough to what we asked for? Guards against a
   fuzzy catalogue answering with a completely different film. */
function words(x){return String(x||"").toLowerCase().replace(/[^a-z0-9\u0600-\u06FF ]+/g," ").split(/\s+/).filter(Boolean);}
function similar(a,b){
  var A=words(a),B=words(b);
  if(!A.length||!B.length)return false;
  var hit=0;
  for(var i=0;i<A.length;i++){if(B.indexOf(A[i])>=0)hit++;}
  return hit/Math.min(A.length,B.length)>=0.6;
}
function tail(q){
  return "?lang="+encodeURIComponent(q.lang)+(q.season?"&season="+q.season:"")+(q.episode?"&episode="+q.episode:"");
}
function mapSubs(j,q){
  return ((j&&j.data)||[]).map(function(s){
    var u=s.urls&&(s.urls.srt||s.urls.download);
    return {src:"MySubs",lang:(s.language&&s.language.code)||q.lang,label:(s.title&&s.title.name||"")+(s.title&&s.title.year?" ("+s.title.year+")":"")+(s.file&&s.file.name?" \u00B7 "+String(s.file.name).split("/").pop():""),
      votes:(s.votes&&(s.votes.up-s.votes.down))||0,dl:s.download_count||0,get:function(){return fetch(u).then(function(r){if(!r.ok)throw new Error("Subtitle server answered "+r.status);return r.arrayBuffer();});}};
  }).filter(function(x){return x.lang===q.lang;});
}
/* provider 1: MySubs, called straight from the TV's browser (open CORS) */
function mySubs(q,log){
  var out=[];
  var ids=[];
  if(q.tmdb)ids.push({id:q.tmdb,how:"TMDB id "+q.tmdb});
  if(q.imdb)ids.push({id:q.imdb,how:"IMDb id "+q.imdb});
  function byName(){
    var vs=variants(q.title),i=0;
    log.push({src:"MySubs",note:"title variants tried: "+vs.join(" | ")});
    function step(){
      if(i>=vs.length){log.push({src:"MySubs",note:"title search: no title in the catalogue for that name"});return out;}
      var v=vs[i++];
      return jget(MY+"/search?q="+encodeURIComponent(v)).then(function(j){
        var t=(j&&j.data)||[];
        if(q.year){var ys=t.filter(function(x){return String(x.year)===String(q.year);});if(ys.length)t=ys;}
        t=t.filter(function(x){return !x.languages||x.languages.indexOf(q.lang)>=0;}).slice(0,3);
        if(!t.length)return step();
        var k=0;
        function one(){
          if(k>=t.length)return step();
          var slug=t[k++].slug;
          return jget(MY+"/titles/"+encodeURIComponent(slug)+"/subtitles"+tail(q)).then(function(j2){
            var r=mapSubs(j2,q);
            if(r.length){out=out.concat(r);log.push({src:"MySubs",note:"title search matched "+slug+": "+r.length+" in "+q.lang});return out;}
            return one();
          },function(){return one();});
        }
        return one();
      },function(e){log.push({src:"MySubs",note:"title search failed: "+e.message});return step();});
    }
    return step();
  }
  function byId(i){
    if(i>=ids.length)return byName();
    var a=ids[i];
    return jget(MY+"/titles/"+encodeURIComponent(a.id)+"/subtitles"+tail(q)).then(function(j){
      var r=mapSubs(j,q);
      if(r.length){out=out.concat(r);log.push({src:"MySubs",note:"found by "+a.how+": "+r.length+" in "+q.lang});return out;}
      log.push({src:"MySubs",note:a.how+": no "+q.lang+" subtitle there"});
      return byId(i+1);
    },function(e){log.push({src:"MySubs",note:a.how+" lookup failed: "+e.message});return byId(i+1);});
  }
  return byId(0);
}
/* free id lookup: Cinemeta (Stremio's public catalogue, no key, open CORS) */
function resolve(q,log){
  if(q.imdb||q.tmdb)return Promise.resolve(q);
  var type=q.season?"series":"movie",vs=variants(q.title).slice(0,2),i=0;
  function step(){
    if(i>=vs.length){log.push({src:"Cinemeta","note":"no IMDb match for \""+cleanTitle(q.title)+"\""});return q;}
    var v=vs[i++];
    return jget(CINE+"/catalog/"+type+"/top/search="+encodeURIComponent(v)+".json").then(function(j){
      var m=((j&&j.metas)||[]).filter(function(x){return /^tt\d+$/.test(x.imdb_id||x.id||"");});
      if(!m.length)return step();
      if(q.year){var y=m.filter(function(x){return String(x.releaseInfo||"").indexOf(q.year)===0;});if(y.length)m=y;}
      var b=m[0];
      if(!similar(cleanTitle(q.title),b.name)){
        log.push({src:"Cinemeta",note:"closest name \""+b.name+"\" is a different title, so no id was used"});
        return q;
      }
      var id=b.imdb_id||b.id,c={};
      for(var k in q)c[k]=q[k];
      c.imdb=id;
      log.push({src:"Cinemeta",note:"matched "+id+" ("+b.name+(b.releaseInfo?", "+b.releaseInfo:"")+")"});
      return c;
    },function(e){log.push({src:"Cinemeta",note:"lookup failed: "+e.message});return step();});
  }
  return step();
}
/* provider 2: SubDL, user's own free key, downloads are ZIP files unpacked by the helper service */
var SD_LANG={pt:"BR_PT",zh:"ZH",fa:"FA"};
function subDl(q,env,log){
  if(!env.key){if(log)log.push({src:"SubDL",note:"not used: no key saved (Settings > Playback)"});return Promise.resolve([]);}
  var p="api_key="+encodeURIComponent(env.key)+"&languages="+encodeURIComponent(SD_LANG[q.lang]||String(q.lang).toUpperCase())+"&subs_per_page=30&type="+(q.season?"tv":"movie");
  if(q.imdb)p+="&imdb_id="+encodeURIComponent(q.imdb);else if(q.tmdb)p+="&tmdb_id="+encodeURIComponent(q.tmdb);else p+="&film_name="+encodeURIComponent(q.title)+(q.year?"&year="+q.year:"");
  if(q.season)p+="&season_number="+q.season;if(q.episode)p+="&episode_number="+q.episode;
  return env.text("https://api.subdl.com/api/v1/subtitles?"+p).then(function(t){
    var j;try{j=JSON.parse(t);}catch(e){throw new Error("SubDL gave an unreadable answer");}
    if(j.status===false)throw new Error(String(j.error||"SubDL refused the request (check the key)"));
    var list=(j.subtitles||[]).map(function(s){
      var u="https://dl.subdl.com"+s.url;
      return {src:"SubDL",lang:q.lang,label:(s.release_name||s.name||"")+(s.author?" \u00B7 "+s.author:""),votes:0,dl:0,get:function(){return env.bin(u);}};
    });
    if(log)log.push({src:"SubDL",note:list.length?(list.length+" in "+q.lang):("no "+q.lang+" subtitle for that id or name")});
    return list;
  });
}
function search(q,env){
  var errs=[],log=[];
  return resolve(q,log).then(function(qq){
    var a=mySubs(qq,log).catch(function(e){errs.push("MySubs: "+e.message);return [];});
    var b=subDl(qq,env,log).catch(function(e){errs.push("SubDL: "+e.message);return [];});
    return Promise.all([a,b]).then(function(r){
      var items=r[1].concat(r[0]);
      if(items.length||q.lang==="en")return {items:items,errors:errs,log:log,alt:[],ids:{imdb:qq.imdb||"",tmdb:qq.tmdb||""}};
      var q2={};for(var k in qq)q2[k]=qq[k];q2.lang="en";
      var log2=[];
      return Promise.all([mySubs(q2,log2).catch(function(){return [];}),subDl(q2,env,null).catch(function(){return [];})]).then(function(r2){
        var alt=r2[1].concat(r2[0]);
        log.push({src:"English fallback",note:alt.length?(alt.length+" English subtitle"+(alt.length>1?"s":"")+" available; no "+q.lang+" one"):"no English subtitle either"});
        return {items:items,errors:errs,log:log,alt:alt,ids:{imdb:qq.imdb||"",tmdb:qq.tmdb||""}};
      });
    });
  });
}
window.Subs={search:search,cleanTitle:cleanTitle,yearOf:yearOf,b64ToBuf:b64ToBuf,variants:variants};
if(typeof module!=="undefined")module.exports=window.Subs;
})();
