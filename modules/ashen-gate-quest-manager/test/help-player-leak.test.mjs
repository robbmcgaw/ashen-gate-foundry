// Player Help leaves out everything GM-only; the GM's Help has it. Mocked Foundry (same setup as dialog-wiring.test.mjs):
// proves the text Quest Log builds for each role, not the live Foundry dialog.
import test from 'node:test';import assert from 'node:assert/strict';
import {MOD} from '../scripts/core.mjs';
const callbacks=new Map(),dialogs=[];
globalThis.Hooks={once:(event,fn)=>callbacks.set(event,fn),on:()=>{},off:()=>{}};
globalThis.foundry={applications:{api:{ApplicationV2:class{render(){this.rendered=true;return this;}},
  DialogV2:{wait:async o=>{dialogs.push(o);return o.buttons?.[0]?.callback?.();},prompt:async o=>{dialogs.push(o);}}}}};
const gm={id:'gm',isGM:true},player={id:'p1',isGM:false};
const module={active:true,api:null};const actors=[];actors.get=()=>null;
globalThis.game={user:gm,settings:{register:()=>{},get:()=>true,set:async()=>{}},journal:[],actors,users:[gm,player],modules:{get:id=>id===MOD?module:null}};
globalThis.document={querySelectorAll:()=>[]};
globalThis.ui={actors:{element:null},notifications:{info:()=>{},warn:()=>{},error:()=>{}}};
await import('../scripts/main.mjs');
callbacks.get('init')();callbacks.get('ready')();

// Each role opens its own window and clicks Help in it.
async function helpAs(user){
 game.user=user;
 const app=await module.api.open();
 dialogs.length=0;await app.action({dataset:{action:'help'}},null);
 app.rendered=false; // the next open builds a fresh window for the next user
 assert.equal(dialogs.length,1);assert.equal(dialogs[0].window.title,'Quest Log Help');
 return dialogs[0].content;
}
const playerHelp=await helpAs(player),gmHelp=await helpAs(gm);

// GM-only sections and steps, by the labels the GM sees: the Quests and GM Setup tabs, the GM lines, and the GM's buttons.
const GM_ONLY=[
 /<h3>GM Setup<\/h3>/,/GM Setup/,/<strong>GM:<\/strong>/,/\(GM\)/,
 /<h3>Quests: find a quest<\/h3>/,/<h3>Quests: edit a quest<\/h3>/,/<h3>Quests: change several at once<\/h3>/,
 /<h3>Bounty Board: post work<\/h3>/,/<h3>Bounty Board: what players see<\/h3>/,/<h3>Show to Players and Reveal<\/h3>/,/<h3>Hide from players<\/h3>/,
 /Post to board/,/Save posting/,/Unpin/,/Import JSON/,/Export JSON/,/Archive…/,/Delete…/,/Restore…/,/Show to Players/,/Reveal to players/,/Hide from players/,
 /GM-only notes/,/Export GM Journal/,/Export This Session/,/Archive session/,/Show archived sessions/,/Next session number/,/Session number/,/Whose journal/,
 /Drafts/,/Journal and Actor permissions/,/Quest Log API/,
];

test('player Help leaves out every GM-only section, step and button',()=>{
 for(const re of GM_ONLY)assert.doesNotMatch(playerHelp,re,`player Help must not carry ${re}`);
});

test('player Help keeps the player steps',()=>{
 for(const re of [/<h3>Party and Individual: read your quests<\/h3>/,/<h3>Track objectives<\/h3>/,/<h3>Journal: session notes<\/h3>/,
  /<h3>Bounty Board: work your GM has posted<\/h3>/,/Accept posting/,/My journal/,/Party journal/,/a GM must be connected/])
  assert.match(playerHelp,re);
});

test('GM Help has the GM sections, steps and buttons, and not the player-only Bounty Board card',()=>{
 for(const re of GM_ONLY.filter(re=>!['\\(GM\\)'].includes(re.source)))assert.match(gmHelp,re,`GM Help should carry ${re}`);
 assert.doesNotMatch(gmHelp,/work your GM has posted|Accept posting|a GM must be connected/);
});
