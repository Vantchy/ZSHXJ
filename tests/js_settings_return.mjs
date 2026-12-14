import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const code = source.slice(source.indexOf('function showSettings()'), source.indexOf('/* Map landmarks'));
let skin = 'home', returned = '', value = 'classic';
const root = {children: [], classList: {contains: name => name === 'page--' + skin}, getAttribute: () => 'login', querySelector: () => ({remove(){}})};
const context = {
  root, storyFeel: {cursorEnabled:()=>true,soundEnabled:()=>true,setCursor(){},setSound(){}},
  mapStylePreference: {get:()=>value,set:v=>{value=v;}},
  showHome:()=>{returned='home';},showAuth:mode=>{returned=mode;},
  page(title,next) { skin=next;root.children=[]; },
  el(tag,text,parent) { const n={tag,textContent:text,children:[],setAttribute(){}};parent.children.push(n);return n; },
  button(text,parent,click) { const n={textContent:text,click,setAttribute(){}};parent.children.push(n);return n; },
};
vm.createContext(context);vm.runInContext(code,context);
context.showSettings();assert.equal(skin,'settings');assert.equal(root.children[0].textContent,'设置');
root.children.at(-1).click();assert.equal(returned,'home');
skin='auth';context.showSettings();root.children.at(-1).click();assert.equal(returned,'login');
skin='map';context.showSettings();assert.equal(skin,'map');
assert(!code.includes('showModal'));
const room=fs.readFileSync(new URL('../public/room.js',import.meta.url),'utf8');
assert(room.includes("control('设置', topbar"));
assert(room.includes("onSave('room_open_settings')"));
assert(!source.includes("button('设置', topbar"));
console.log('Standalone settings page: returns to source and room settings saves before navigation PASS');
