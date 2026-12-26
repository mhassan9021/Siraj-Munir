/* Mimo IPTV - keeps imported playlist text on the device.
   IndexedDB first (it holds large files), localStorage as a fallback.
   ES5, callbacks only, no dependencies. */
(function(){
var DB="mimoFiles",STORE="texts",db=null,opening=false,waiting=[];
function open(cb){
  if(db){cb(db);return;}
  waiting.push(cb);
  if(opening)return;
  opening=true;
  function done(d){
    db=d;opening=false;
    var q=waiting;waiting=[];
    for(var i=0;i<q.length;i++){try{q[i](d);}catch(e){}}
  }
  try{
    if(!window.indexedDB){done(null);return;}
    var rq=indexedDB.open(DB,1);
    rq.onupgradeneeded=function(){var d=rq.result;try{if(!d.objectStoreNames.contains(STORE))d.createObjectStore(STORE);}catch(e){}};
    rq.onsuccess=function(){done(rq.result);};
    rq.onerror=function(){done(null);};
    rq.onblocked=function(){done(null);};
  }catch(e){done(null);}
}
function lsKey(k){return "mimo.file."+k;}
function putLS(k,v){try{localStorage.setItem(lsKey(k),v);return true;}catch(e){return false;}}
function getLS(k){try{return localStorage.getItem(lsKey(k));}catch(e){return null;}}
function put(k,v,cb){
  cb=cb||function(){};
  open(function(d){
    if(!d){cb(putLS(k,v)?null:"save_failed");return;}
    try{
      var tx=d.transaction(STORE,"readwrite");
      tx.objectStore(STORE).put(v,k);
      tx.oncomplete=function(){cb(null);};
      tx.onerror=function(){cb(putLS(k,v)?null:"save_failed");};
      tx.onabort=function(){cb(putLS(k,v)?null:"save_failed");};
    }catch(e){cb(putLS(k,v)?null:"save_failed");}
  });
}
function get(k,cb){
  open(function(d){
    if(!d){cb(getLS(k));return;}
    var answered=false;
    function answer(v){if(answered)return;answered=true;cb(v==null?getLS(k):v);}
    try{
      var tx=d.transaction(STORE,"readonly");
      var rq=tx.objectStore(STORE).get(k);
      rq.onsuccess=function(){answer(rq.result);};
      rq.onerror=function(){answer(null);};
      tx.onabort=function(){answer(null);};
    }catch(e){answer(null);}
  });
}
function del(k,cb){
  cb=cb||function(){};
  try{localStorage.removeItem(lsKey(k));}catch(e){}
  open(function(d){
    if(!d){cb();return;}
    try{
      var tx=d.transaction(STORE,"readwrite");
      tx.objectStore(STORE).delete(k);
      tx.oncomplete=function(){cb();};
      tx.onerror=function(){cb();};
      tx.onabort=function(){cb();};
    }catch(e){cb();}
  });
}
window.FileStore={put:put,get:get,del:del};
})();
