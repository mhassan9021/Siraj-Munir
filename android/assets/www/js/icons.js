/* Mimo icons: one small inline-SVG set (24x24, stroke only, currentColor).
   No network, no font. Used by the top tabs, the Settings rail and pane titles. */
(function(){
var P={
home:'<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
live:'<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
movies:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
series:'<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M7 3l5 4 5-4"/>',
matches:'<circle cx="12" cy="12" r="9"/><path d="M12 7.5l3.8 2.8-1.4 4.4H9.6L8.2 10.3z"/>',
quran:'<path d="M5 4h13v14H7a2 2 0 0 0-2 2z"/><path d="M5 20a2 2 0 0 1 2-2h11"/><path d="M9 8h5"/>',
accounts:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
language:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
add:'<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
performance:'<path d="M4 18a9 9 0 1 1 16 0"/><path d="M12 14l4-5"/>',
playback:'<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l6-3.5z"/>',
phone:'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
tmdb:'<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
prayer:'<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
library:'<path d="M4 6h16M4 12h16M4 18h10"/>',
profiles:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17.5 14.5c2.5 0 4 1.5 4 4"/>',
parental:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
free:'<circle cx="12" cy="12" r="2"/><path d="M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10"/>',
speed:'<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
about:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
fajr:'<path d="M3 19h18M7 19a5 5 0 0 1 10 0"/><path d="M9.5 3.5a4 4 0 1 0 4.5 5 3.2 3.2 0 0 1-4.5-5z"/><path d="M18 4v3.5M16.2 5.7h3.6"/>',
sunrise:'<path d="M3 19h18M7 19a5 5 0 0 1 10 0"/><path d="M12 3v7M9.2 5.8L12 3l2.8 2.8"/>',
dhuhr:'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
asr:'<circle cx="8.5" cy="8.5" r="3.3"/><path d="M8.5 2.5V4M2.5 8.5H4M4.3 4.3l1 1M12.7 4.3l-1 1"/><path d="M8.5 20.5h9a3.6 3.6 0 0 0 .3-7.2 5 5 0 0 0-9.4 1.4 3 3 0 0 0 .1 5.8z"/>',
maghrib:'<path d="M3 19h18M7 19a5 5 0 0 1 10 0"/><path d="M12 3v7M9.2 7.2L12 10l2.8-2.8"/>',
isha:'<path d="M19 14.5A8 8 0 1 1 9.5 5a6.6 6.6 0 0 0 9.5 9.5z"/><path d="M18 3v4M16 5h4"/>',
exit:'<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>'
};
function svg(name){
  var p=P[name];if(!p)return null;
  var s=document.createElement("span");s.className="ico";s.setAttribute("aria-hidden","true");
  s.innerHTML='<svg viewBox="0 0 24 24" focusable="false">'+p+'</svg>';
  return s;
}
function prepend(node,name){
  if(!node||node.querySelector(".ico"))return;
  var s=svg(name);if(s)node.insertBefore(s,node.firstChild);
}
window.Icons={svg:svg,prepend:prepend,has:function(n){return !!P[n];}};
})();
