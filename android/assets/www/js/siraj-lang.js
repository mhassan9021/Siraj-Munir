/* سراج منير — Arabic by default.
 *
 * The app's language comes from Store.prefs().lang. This build does not load
 * js/store.js, so Store was undefined, lang() fell back to "en", and the whole
 * Quran section came up in English inside an Arabic app: "Continue reading",
 * "114 surahs...", "N verses · Makki". The one pref the Quran screens read is
 * provided here, and an explicit choice in Settings still wins over it.
 *
 * Loaded before js/i18n.js.
 */
(function(){
  window.Store=window.Store||{};
  var orig=window.Store.prefs;
  window.Store.prefs=function(){
    var p={};
    try{p=(orig&&orig())||{};}catch(e){p={};}
    if(!p.lang)p.lang="ar";
    return p;
  };
})();
