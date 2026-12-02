import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { WORLD_MAP_IMAGE_SIZE, WORLD_MAP_DRAG_BOUNDS } from '../public/world-map-sites.js';
const source = fs.readFileSync(new URL('../public/map-styles/redrawn/map-viewport.js', import.meta.url), 'utf8');
const body = source.slice(source.indexOf('const paintPadding = () => {'), source.indexOf("    art.addEventListener('load', paintPadding"));
let tx = 0, ty = 0, sx = 1, sy = 1;
const rectangles = [];
const stack = [];
const ctx = {
  save() { stack.push([tx,ty,sx,sy]); },
  restore() { [tx,ty,sx,sy] = stack.pop(); },
  translate(x,y) { tx += x; ty += y; },
  scale(x,y) { sx *= x; sy *= y; },
  drawImage(image,x,y,w,h) { rectangles.push([Math.min(tx,tx+sx*w),Math.min(ty,ty+sy*h),Math.max(tx,tx+sx*w),Math.max(ty,ty+sy*h)]); },
};
vm.runInNewContext(body + '\npaintPadding();', {padding:{getContext:()=>ctx},art:{naturalWidth:2944},core:WORLD_MAP_DRAG_BOUNDS});
assert.equal(rectangles.length, 9);
for (const [x,y] of [[0,0],[WORLD_MAP_IMAGE_SIZE.width,0],[0,WORLD_MAP_IMAGE_SIZE.height],[WORLD_MAP_IMAGE_SIZE.width,WORLD_MAP_IMAGE_SIZE.height]]) {
  assert(rectangles.some(([l,t,r,b])=>x>=l && x<=r && y>=t && y<=b), 'Overscan must cover every full-frame corner');
}
assert.deepEqual(WORLD_MAP_DRAG_BOUNDS,{x:384,y:216,width:2048,height:1152});
console.log('Redrawn overscan covers full transition frame; playable core boundaries unchanged PASS');
