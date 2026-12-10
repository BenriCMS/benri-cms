(function(){
var root=document.documentElement,key='cms.appearance',mode=cmsAppearanceDefault;
try{var stored=localStorage.getItem(key);if(['system','light','dark'].indexOf(stored)!==-1)mode=stored;}catch(e){}
var media=window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null;
function apply(){var dark=mode==='dark'||(mode==='system'&&media&&media.matches);root.dataset.cmsAppearance=dark?'dark':'light';root.style.colorScheme=dark?'dark':'light';document.querySelectorAll('button[data-cms-appearance],select[data-cms-appearance]').forEach(function(control){if(control.tagName==='BUTTON')control.setAttribute('aria-checked',String(!!dark));else control.value=mode;});}
function save(next){mode=next;try{localStorage.setItem(key,mode);}catch(e){}apply();}
apply();
if(media){if(media.addEventListener)media.addEventListener('change',apply);else if(media.addListener)media.addListener(apply);}
function bind(){apply();document.querySelectorAll('button[data-cms-appearance],select[data-cms-appearance]').forEach(function(control){if(control.tagName==='BUTTON'){control.addEventListener('click',function(){save(root.dataset.cmsAppearance==='dark'?'light':'dark');});}else{control.addEventListener('change',function(){if(['system','light','dark'].indexOf(control.value)!==-1)save(control.value);});}});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
window.addEventListener('storage',function(event){if(event.key===key){mode=['system','light','dark'].indexOf(event.newValue)!==-1?event.newValue:cmsAppearanceDefault;apply();}});
})();
