/*
 * Non-invasive compatibility entry. Replaces the previous simplified overlay
 * after public/index.html is overwritten; does not touch app.js/map-viewport.
 */
import {syncPearCrownTerrain} from './zshxj-pearcrown-terrain.js?v=2';
import {startPearCrownCursor} from './zshxj-pearcrown-pointer.js?v=2';


function installOriginalMapInk() {
  const root=document.querySelector('#app.page--map');
  if(!root)return;
  for(const gate of root.querySelectorAll('.scene-gate')) {
    const dot=gate.querySelector('.scene-gate__dot');
    if(!dot || dot.querySelector('.scene-gate__ink'))continue;
    const ink=document.createElement('span');
    ink.className='scene-gate__ink';
    ink.setAttribute('aria-hidden','true');
    dot.append(ink);
  }
}

function install() {
  const app=document.getElementById('app');
  if(!app)return;
  startPearCrownCursor(app);
  syncPearCrownTerrain();
  installOriginalMapInk();
  // The SPA reuses #app and rebuilds children; observe route replacements.
  // Only child-list changes need map remounting; our own layer does not
  // trigger an infinite loop due to syncPearCrownTerrain's identity check.
  const observer=new MutationObserver(() => {
    syncPearCrownTerrain();
    installOriginalMapInk();
  });
  observer.observe(app,{childList:true,subtree:true});
  // Class attribute on #app may be set after child creation on a route.
  const pageObserver=new MutationObserver(() => {
    syncPearCrownTerrain();
    installOriginalMapInk();
  });
  pageObserver.observe(app,{attributes:true,attributeFilter:['class']});
}
if(document.readyState==='loading') {
  document.addEventListener('DOMContentLoaded',install,{once:true});
} else install();
