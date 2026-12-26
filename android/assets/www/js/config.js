// Branding lives here and in appinfo.json ("title", "id"). Change after naming.
window.APP_CONFIG = { name: "Mimo IPTV", version: "0.9.265", storeBuild: false, freeChannels: true, build: "b265a",
  /* 0.9.259: the TV mouse bar on an Android television. Android TV used to be
     missed by the TV test, so the set never got the bar. Set this to false and
     Android sets go back to behaving like an unknown device, with no other
     change anywhere. */
  tvbarAndroidTV: true, tagline: "Bring your own playlist", quranBase: "https://raw.githubusercontent.com/mhassan9021/Mimo-IPTV-Lg-webos-tv-/quran-data-0.9.193/quran/", subdlDefaultKey: "subdl_vR5ogLgMqoZl85j2cUm5WJllxrXsyNKfpk_v0Eo2jso", weather: { lat: 30.04, lon: 31.24, label: "Cairo" } };

/* 0.9.139: series page back button and poster, episode pictures, the in-player
   episode list for a lone episode, the prayer header without its crescents, and
   the featured hero that keeps its buttons under a long title and plot. */

/* 0.9.139: the TV used to read 1.25 MB of JavaScript before the first screen
   appeared, and hls.js alone is 623 KB of it. Nothing but the player needs
   hls.js, so it is loaded on demand: once, quietly, a few seconds after the
   app is up, and immediately if a stream asks for it first. ensureScript
   loads a file once and calls everyone who asked when it arrives. */
window.ensureScript=function(src,cb){
  var m=window.__scr||(window.__scr={});
  window.__scrW=window.__scrW||{};
  if(m[src]===2){if(cb)cb(true);return;}
  if(m[src]===1){if(cb)window.__scrW[src].push(cb);return;}
  m[src]=1;window.__scrW[src]=cb?[cb]:[];
  var s=document.createElement("script");s.async=true;s.src=src;
  var fire=function(ok){
    m[src]=ok?2:0;
    var l=window.__scrW[src]||[];window.__scrW[src]=[];
    for(var i=0;i<l.length;i++){try{l[i](ok);}catch(e){}}
  };
  s.onload=function(){fire(true);};
  s.onerror=function(){fire(false);};
  document.head.appendChild(s);
};
/* after the first screen is up and the user has had a moment, fetch hls.js in
   the background so the first stream still starts at once */
window.addEventListener("load",function(){
  var go=function(){
    try{window.ensureScript("js/hls.min.js");}catch(e){}
    /* 0.9.139: the adhan reminder is a minute clock that lives in js/prayer.js,
       and since 0.9.120 that file loads only when the Prayer or Quran screen
       opens. So a reminder that was switched on never rang unless he happened
       to be on that screen. With the reminder on, the file is fetched in the
       same idle slot as hls.js and its clock starts with the app. */
    try{if(Store.prefs().prayerAdhan)window.ensureScript("js/prayer.js");}catch(e){}
  };
  /* idle time, not a fixed delay: the parse lands when nothing is happening
     on screen, and never during the first paint */
  if(window.requestIdleCallback)setTimeout(function(){window.requestIdleCallback(go,{timeout:5000});},1200);
  else setTimeout(go,4000);
});
