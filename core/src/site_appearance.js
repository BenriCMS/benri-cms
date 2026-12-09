(function(){
var root=document.documentElement,key='cms.appearance',mode=cmsAppearanceDefault;
try{var stored=localStorage.getItem(key);if(['system','light','dark'].indexOf(stored)!==-1)mode=stored;}catch(e){}
var media=window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null;
function apply(){var dark=mode==='dark'||(mode==='system'&&media&&media.matches);root.dataset.cmsAppearance=dark?'dark':'light';root.style.colorScheme=dark?'dark':'light';document.querySelectorAll('[data-cms-appearance]').forEach(function(control){control.value=mode;});}
apply();
if(media){if(media.addEventListener)media.addEventListener('change',apply);else if(media.addListener)media.addListener(apply);}
function bind(){apply();document.querySelectorAll('[data-cms-appearance]').forEach(function(control){control.addEventListener('change',function(){if(['system','light','dark'].indexOf(control.value)===-1)return;mode=control.value;try{localStorage.setItem(key,mode);}catch(e){}apply();});});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
window.addEventListener('storage',function(event){if(event.key===key){mode=['system','light','dark'].indexOf(event.newValue)!==-1?event.newValue:cmsAppearanceDefault;apply();}});
})();
