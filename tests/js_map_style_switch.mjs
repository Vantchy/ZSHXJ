import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createMapStylePreference, getMapStyle, syncMapStylePage} from '../public/map-style.js';
const preference=createMapStylePreference({getItem(){throw Error('storage blocked');}});
for(const value of ['classic','redrawn','invalid']){
 assert.equal(preference.set(value),'redrawn');
 assert.equal(preference.get(),'redrawn');
}
const style=getMapStyle();assert.equal(style.id,'redrawn');
for(const url of [style.worldArtwork,...style.sites.map(s=>style.chapterArtwork({id:s.id}))]){
 assert.ok(url.startsWith('/assets/'));
 assert.ok(fs.existsSync(new URL('../public'+url,import.meta.url)),url);
}
const sheet={media:'not all'};
globalThis.document={getElementById:()=>sheet};
const root={dataset:{}};
syncMapStylePage(root,true);assert.equal(root.dataset.mapStyle,'redrawn');assert.equal(sheet.media,'all');
syncMapStylePage(root,false);assert.equal(sheet.media,'not all');
delete globalThis.document;
console.log('PASS fixed redrawn map artwork and stylesheet isolation');
