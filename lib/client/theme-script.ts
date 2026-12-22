/** Runs before the first paint, so a dark screen never flashes white. */
export const themeScript = `(function(){try{
var m=matchMedia("(prefers-color-scheme: dark)");
function apply(){var t=null;try{t=localStorage.getItem("theme")}catch(e){}
var dark=t==="dark"||(t!=="light"&&m.matches);
document.documentElement.dataset.theme=dark?"dark":"light";
document.querySelectorAll('meta[name="theme-color"]').forEach(function(x){x.content=dark?"#0e1513":"#f5f7f6"});}
window.__applyTheme=apply;apply();m.addEventListener("change",apply);document.addEventListener("DOMContentLoaded",apply);
}catch(e){}})()`;
