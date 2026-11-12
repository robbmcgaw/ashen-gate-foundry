// 0.33.0 Bounty Board: posting data, the player card, ordering, the API rules and the markup. Pure logic with plain objects and
// synthetic [TEST] quests; the Foundry wiring is in board-wiring-v0330.test.mjs. Mocked Foundry only: proves logic, not the live UI.
import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';
import {initialState,validState,exportPackage,planQuestImport} from '../scripts/core.mjs';
import {normalizePosting,storedBoard,validBoard,parseTags,mergeKnownTags,renderPitch,POSTING_LIMITS} from '../scripts/board-posting.mjs';
import {cardFor,playerCard,PLAYER_CARD_FIELDS,pinRefusal,groupByTag,matchesCard,plannedOrder,moveId,planBoardBulk,runBoardBulk,questCardState,UNTAGGED} from '../scripts/board.mjs';
import {createBoardApi,acceptedState} from '../scripts/board-api.mjs';
import {playerBoard,gmBoard,cardHtml,EMPTY_TITLE,filterPostings} from '../scripts/board-ui.mjs';
import {backupPackage} from '../scripts/bulk.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const SECRET='[TEST] SECRET objective: the baker is the Ember King';
const src=(id,name,o={})=>({id,entity_type:'Objective',objective_kind:id.startsWith('ORDER')?'work_order':id.startsWith('CONTRACT')?'contract':'quest',status:'approved',version:'1',provenance:{sources:['[TEST]']},visibility:'reveal_gated',refs:[],name,
 public_summary:`[TEST] public text of ${name}`,source:{description:'[TEST] GM issuer note'},objectives:[{key:'a',goal:SECRET,visibility:'gm'},{key:'b',goal:'[TEST] Visible step',visibility:'player'}],locations:['LOC-TEST-HIDDEN'],parameters:{},
 outcomes:{description:'[TEST] 500 gp secret purse',item_rewards:[{item_id:'ITEM-TEST-SWORD',visibility:'gm'},{item_id:'ITEM-TEST-MEDAL',quantity:2,visibility:'shown'}]},...(id.startsWith('ORDER')?{work_order_domain:'crafting'}:{}),...o});
const mk=(s,st={})=>({source:s,state:{...initialState(s),gmNotes:'[TEST] GM NOTE',partyNotes:'',...st}});
const world=()=>[
 mk(src('QUEST-TEST-CINDER','[TEST] Cinder Hunt'),{status:'Available'}),                       // hidden: reveal_gated, not revealed
 mk(src('ORDER-TEST-LANTERNS','[TEST] Lantern Order'),{status:'Active',revealed:true}),          // visible
 mk(src('CONTRACT-TEST-ESCORT','[TEST] Escort'),{status:'Completed',revealed:true}),           // visible, done
 mk(src('QUEST-TEST-DRAFT','[TEST] Draft',{status:'draft'})),                                    // draft
 mk(src('QUEST-TEST-GMONLY','[TEST] GM only',{visibility:'gm'}),{status:'Active',revealed:true}),
 mk(src('QUEST-TEST-QUIET','[TEST] Quiet job'),{status:'Active',revealed:true}),                 // never posted
];
const itemById=id=>id==='ITEM-TEST-MEDAL'?{name:'Test Medal',img:null}:null;

/** A board API over an in-memory list of entries. */
function harness({gm=true,access=true,accepted=[],tracking=[]}={}){
 const entries=world(),writes=[],flags={accepted:[...accepted]},tracked=[...tracking],known=[];
 let failTrack=false;
 const cards=()=>entries.map(e=>cardFor(e.source,e.state,{itemById})).filter(Boolean);
 const api=createBoardApi({
  assertGM:()=>{if(!gm)throw new Error('GM permission required.');},assertUI:()=>{if(!gm&&!access)throw new Error('Quest Log is hidden by the GM.');},isGM:()=>gm,
  entries:()=>entries,itemById,
  updateState:async(id,patch)=>{const e=entries.find(x=>x.source.id===id);const next={...structuredClone(e.state),...structuredClone(patch)};validState(e.source,next);e.state=next;writes.push([id,patch]);},
  postedCards:()=>cards().filter(c=>!c.actorId||true),canOpen:id=>{const e=entries.find(x=>x.source.id===id);return !!e&&e.source.visibility!=='gm'&&e.state.revealed===true&&e.state.status!=='Hidden';},
  acceptances:()=>[{userId:'alice',name:'Alice',ids:flags.accepted},{userId:'bob',name:'Bob',ids:[]}],
  acceptedIds:()=>[...flags.accepted],setAccepted:async ids=>{flags.accepted=[...ids];},
  trackAdd:async id=>{if(failTrack)throw new Error('tracking failed');if(!tracked.includes(id))tracked.push(id);},
  knownTags:()=>[...known],setKnownTags:async l=>{known.splice(0,known.length,...l);}});
 return {api,entries,writes,flags,tracked,known,get failTrack(){return failTrack;},set failTrack(v){failTrack=v;},as(g,a=true){gm=g;access=a;}};
}

/* ---------- posting data ---------- */
test('posting fields are checked: unknown field, wrong type, length, tags, order',()=>{
 assert.deepEqual(normalizePosting({title:'  A   title  ',tags:'Hunt, hunt ,Delivery'}),{title:'A title',tags:['Hunt','Delivery']});
 assert.throws(()=>normalizePosting({gmNotes:'x'}),/Unknown posting field "gmNotes"/);
 assert.throws(()=>normalizePosting({title:5}),/must be text/);
 assert.throws(()=>normalizePosting({title:'x'.repeat(POSTING_LIMITS.title+1)}),/at most 120/);
 assert.throws(()=>parseTags(['a','b','c','d','e','f','g']),/at most 6 tags/);
 assert.throws(()=>parseTags('x'.repeat(31)),/at most 30/);
 assert.throws(()=>normalizePosting({order:-1}),/whole number/);
 assert.throws(()=>normalizePosting(['x']),/must be an object/);
 assert.deepEqual(normalizePosting({pitch:'a\r\n\r\n\r\n\r\nb  '}),{pitch:'a\n\nb'});
});
test('state.board is optional and validated as part of the quest state; old states stay valid',()=>{
 const s=src('QUEST-TEST-X','[TEST] X');
 assert.equal(validState(s,initialState(s)),true,'no board = not on the board, nothing to migrate');
 assert.equal(validState(s,{...initialState(s),board:storedBoard({pinned:true,order:2,title:'T'})}),true);
 assert.throws(()=>validState(s,{...initialState(s),board:{v:1,pinned:'yes'}}),/pinned must be true or false/);
 assert.throws(()=>validState(s,{...initialState(s),board:{v:2,pinned:true}}),/unknown format/);
 assert.throws(()=>validBoard({...storedBoard({pinned:true}),secret:'x'}),/unknown field "secret"/);
});
test('pitch text becomes safe HTML: escaped first, only bold, italic, paragraphs and breaks',()=>{
 assert.equal(renderPitch('**Hunt** the *beast*\nnow\n\nSecond'),'<p><strong>Hunt</strong> the <em>beast</em><br>now</p><p>Second</p>');
 const bad=renderPitch('<script>alert(1)</script><img src=x onerror=alert(1)> **b**');
 assert.doesNotMatch(bad,/<(?!\/?(?:p|strong|em|br)>)/,'only the four allowed tags can appear');
 assert.match(bad,/&lt;script&gt;/);
 assert.equal(renderPitch(''),'');
});
test('known tags are remembered without duplicates and capped',()=>{
 assert.deepEqual(mergeKnownTags(['Hunt'],['hunt','Delivery']),['Hunt','Delivery']);
 assert.equal(mergeKnownTags([],Array.from({length:60},(_,i)=>`T${i}`)).length,POSTING_LIMITS.knownTags);
 assert.deepEqual(mergeKnownTags('bad',['A']),['A']);
});

/* ---------- eligibility and the card ---------- */
test('only quests that may be published can be posted: not drafts, GM-only definitions or archived quests',()=>{
 const [cinder,,,draft,gmOnly]=world();
 assert.equal(pinRefusal(cinder.source,cinder.state),null,'hidden quests can be posted: that is the point');
 assert.match(pinRefusal(draft.source,draft.state),/drafts stay GM only/);
 assert.match(pinRefusal(gmOnly.source,gmOnly.state),/GM-only definition/);
 assert.match(pinRefusal(cinder.source,{...cinder.state,archived:true}),/Archived/);
 for(const e of [draft,gmOnly])assert.equal(cardFor(e.source,{...e.state,board:storedBoard({pinned:true})}),null,'even a stored posting makes no card');
});
test('a card of a hidden quest holds the posting only: no objectives, notes, locations, issuer or outcome text',()=>{
 const e=world()[0];
 const card=cardFor(e.source,{...e.state,board:storedBoard({pinned:true,order:1,title:'Slay the Cinder King',poster:'Warden Vale',tags:['Hunt']})},{itemById});
 assert.deepEqual(Object.keys(card).sort(),[...PLAYER_CARD_FIELDS].sort());
 const json=JSON.stringify(card);
 for(const leak of [SECRET,'GM NOTE','LOC-TEST-HIDDEN','GM issuer note','secret purse','public text of','ITEM-TEST-SWORD'])assert.ok(!json.includes(leak),`leaked ${leak}`);
 assert.equal(card.pitch,'','a hidden quest gives no pitch of its own');
 assert.equal(card.reward,'2 × Test Medal','only item rewards set to Shown; the GM-only sword and the outcome text stay out');
});
test('defaults come from the quest once players can see it; the GM\'s own text always wins',()=>{
 const e=world()[1];
 const bare=cardFor(e.source,{...e.state,board:storedBoard({pinned:true})},{itemById});
 assert.equal(bare.title,'[TEST] Lantern Order');assert.match(bare.pitch,/public text of \[TEST\] Lantern Order/);
 const own=cardFor(e.source,{...e.state,board:storedBoard({pinned:true,title:'Lanterns wanted',pitch:'Bring **ten**.',reward:'50 gp'})},{itemById});
 assert.equal(own.title,'Lanterns wanted');assert.equal(own.pitch,'<p>Bring <strong>ten</strong>.</p>');assert.equal(own.reward,'50 gp');
});
test('card state follows the quest: Open, Completed or Failed; Accepted is per player',()=>{
 assert.equal(questCardState({status:'Active'}),'Open');assert.equal(questCardState({status:'Hidden'}),'Open');
 assert.equal(questCardState({status:'Completed'}),'Completed');assert.equal(questCardState({status:'Failed'}),'Failed');
 const open={questId:'QUEST-TEST-A',state:'Open',title:'T'};
 assert.equal(playerCard(open,{acceptedIds:['QUEST-TEST-A']}).status,'Accepted');
 assert.equal(playerCard({...open,state:'Completed'},{acceptedIds:['QUEST-TEST-A']}).status,'Completed','done beats accepted');
 assert.equal(playerCard(open).status,'Open');
});
test('the player view is named fields only: extra fields on a stored card are dropped and text is cleaned',()=>{
 const dirty={...cardFor(world()[1].source,{...world()[1].state,board:storedBoard({pinned:true})}),gmNotes:'x',objectives:[SECRET],source:{description:'y'},partyNotes:'z',pitch:'<p>ok</p><script>alert(1)</script><img src=x>'};
 const view=playerCard(dirty,{canOpen:true});
 assert.deepEqual(Object.keys(view).sort(),[...PLAYER_CARD_FIELDS,'status','accepted','canOpen'].sort());
 const json=JSON.stringify(view);
 assert.ok(!json.includes(SECRET)&&!json.includes('gmNotes')&&!/<script|<img/.test(json));
 assert.equal(playerCard({questId:'not an id'}).questId,'');
});

/* ---------- ordering and grouping ---------- */
test('cards group under their first tag, untagged last, groups ordered by their first card',()=>{
 const c=(id,order,tags)=>({questId:id,title:id,order,tags});
 const groups=groupByTag([c('QUEST-TEST-A',3,['Hunt']),c('QUEST-TEST-B',1,[]),c('QUEST-TEST-C',2,['Delivery','Hunt']),c('QUEST-TEST-D',0,['Hunt'])]);
 assert.deepEqual(groups.map(g=>g.label),['Hunt','Delivery',UNTAGGED]);
 assert.deepEqual(groups[0].cards.map(x=>x.questId),['QUEST-TEST-D','QUEST-TEST-A']);
});
test('reorder: listed postings first, the rest keep their place; bad ids are refused',()=>{
 const entries=world().slice(0,3).map((e,i)=>({...e,state:{...e.state,board:storedBoard({pinned:true,order:i})}}));
 const ids=entries.map(e=>e.source.id);
 assert.deepEqual(plannedOrder(entries,[ids[2],ids[0]]).map(x=>x.id),[ids[2],ids[0],ids[1]]);
 assert.throws(()=>plannedOrder(entries,['QUEST-TEST-QUIET']),/Only quests on the board/);
 assert.throws(()=>plannedOrder(entries,[ids[0],ids[0]]),/twice/);
 assert.deepEqual(moveId(ids,ids[1],-1),[ids[1],ids[0],ids[2]]);
 assert.deepEqual(moveId(ids,ids[0],-1),ids,'already first');
 assert.deepEqual(moveId(ids,ids[2],1),ids,'already last');
});
test('search finds what a player can read on a card',()=>{
 const card=playerCard(cardFor(world()[1].source,{...world()[1].state,board:storedBoard({pinned:true,poster:'Warden Vale',tags:['Crafting']})}));
 for(const q of ['vale','crafting','lantern','open','order'])assert.ok(matchesCard(card,q),q);
 assert.equal(matchesCard(card,'zzz'),false);
});

/* ---------- API: GM side ---------- */
test('pin, update, unpin: the posting text is kept, order is assigned, tags are remembered',async()=>{
 const h=harness();
 const v=await h.api.pin('QUEST-TEST-CINDER',{title:'Slay the Cinder King',tags:['Hunt']});
 assert.equal(v.pinned,true);assert.equal(v.posting.title,'Slay the Cinder King');assert.equal(v.posting.order,0);assert.equal(v.playerVisible,false);
 assert.deepEqual(h.known,['Hunt']);
 await h.api.pin('ORDER-TEST-LANTERNS',{tags:['Crafting']});
 assert.deepEqual(h.api.list().map(p=>p.questId),['QUEST-TEST-CINDER','ORDER-TEST-LANTERNS']);
 assert.equal(h.api.list()[1].posting.order,1);
 const u=await h.api.update('QUEST-TEST-CINDER',{poster:'Warden Vale',reward:''});
 assert.equal(u.posting.poster,'Warden Vale');assert.equal(u.posting.title,'Slay the Cinder King','fields not given are kept');
 assert.equal(await h.api.unpin('QUEST-TEST-CINDER'),true);assert.equal(await h.api.unpin('QUEST-TEST-CINDER'),false);
 assert.deepEqual(h.api.list().map(p=>p.questId),['ORDER-TEST-LANTERNS']);
 assert.deepEqual(h.api.list({includeUnposted:true}).map(p=>p.questId),['ORDER-TEST-LANTERNS','QUEST-TEST-CINDER']);
 const again=await h.api.pin('QUEST-TEST-CINDER');
 assert.equal(again.posting.title,'Slay the Cinder King','re-posting brings the old text back');assert.equal(again.posting.order,2,'and puts it last');
 await assert.rejects(()=>h.api.update('QUEST-TEST-QUIET',{title:'x'}),/Post this quest to the board first/);
 assert.equal(h.entries.find(e=>e.source.id==='QUEST-TEST-QUIET').state.board,undefined,'a quest never posted is untouched');
});
test('pin refuses drafts, GM-only definitions, unknown ids and unknown fields without writing',async()=>{
 const h=harness();
 await assert.rejects(()=>h.api.pin('QUEST-TEST-DRAFT'),/drafts stay GM only/);
 await assert.rejects(()=>h.api.pin('QUEST-TEST-GMONLY'),/GM-only definition/);
 await assert.rejects(()=>h.api.pin('QUEST-TEST-NOPE'),/Quest not found/);
 await assert.rejects(()=>h.api.pin('not an id'),/Choose a quest/);
 await assert.rejects(()=>h.api.pin('QUEST-TEST-CINDER',{objectives:['x']}),/Unknown posting field/);
 assert.equal(h.writes.length,0);
});
test('reorder writes only the postings whose place changed',async()=>{
 const h=harness();
 for(const id of ['QUEST-TEST-CINDER','ORDER-TEST-LANTERNS','CONTRACT-TEST-ESCORT'])await h.api.pin(id);
 h.writes.length=0;
 const list=await h.api.reorder(['CONTRACT-TEST-ESCORT']);
 assert.deepEqual(list.map(p=>p.questId),['CONTRACT-TEST-ESCORT','QUEST-TEST-CINDER','ORDER-TEST-LANTERNS']);
 assert.equal(h.writes.length,3);
 h.writes.length=0;await h.api.reorder(['CONTRACT-TEST-ESCORT','QUEST-TEST-CINDER','ORDER-TEST-LANTERNS']);
 assert.equal(h.writes.length,0,'nothing moved, nothing written');
 await assert.rejects(()=>h.api.reorder(['QUEST-TEST-QUIET']),/Only quests on the board/);
});
test('GM list says who accepted and whether the quest is hidden (card only)',async()=>{
 const h=harness({accepted:['QUEST-TEST-CINDER']});
 await h.api.pin('QUEST-TEST-CINDER');
 const row=h.api.list()[0];
 assert.deepEqual(row.acceptedBy,[{userId:'alice',name:'Alice'}]);
 assert.equal(row.playerVisible,false);assert.equal(row.questStatus,'Available');
});
test('every GM call is refused for a player in the API itself, and nothing changes',async()=>{
 const h=harness();await h.api.pin('ORDER-TEST-LANTERNS');h.as(false);h.writes.length=0;
 assert.throws(()=>h.api.list(),/GM permission/);assert.throws(()=>h.api.tags(),/GM permission/);
 for(const call of [()=>h.api.pin('QUEST-TEST-CINDER'),()=>h.api.unpin('ORDER-TEST-LANTERNS'),()=>h.api.update('ORDER-TEST-LANTERNS',{title:'x'}),()=>h.api.reorder(['ORDER-TEST-LANTERNS'])])
  await assert.rejects(call,/GM permission/);
 assert.equal(h.writes.length,0);
});

/* ---------- API: player side ---------- */
test('mine(): a player gets only posted cards, named fields, in board order; nothing from unposted or hidden quests',async()=>{
 const h=harness();
 await h.api.pin('ORDER-TEST-LANTERNS',{tags:['Crafting']});await h.api.pin('QUEST-TEST-CINDER',{title:'Slay the Cinder King',tags:['Hunt']});
 h.as(false);
 const cards=h.api.mine();
 assert.deepEqual(cards.map(c=>c.title),['Lantern Order'.replace('Lantern Order','[TEST] Lantern Order'),'Slay the Cinder King']);
 for(const c of cards)assert.deepEqual(Object.keys(c).sort(),[...PLAYER_CARD_FIELDS,'status','accepted','canOpen'].sort());
 const json=JSON.stringify(cards);
 for(const leak of [SECRET,'GM NOTE','LOC-TEST-HIDDEN','GM issuer note','secret purse','QUEST-TEST-QUIET','Quiet job','Draft','GM only','ITEM-TEST-SWORD'])assert.ok(!json.includes(leak),`leaked ${leak}`);
 assert.equal(cards[1].canOpen,false,'the hidden quest cannot be opened');assert.equal(cards[0].canOpen,true);
});
test('Player Access off blocks mine() and accept(); a GM still previews every card',async()=>{
 const h=harness();await h.api.pin('ORDER-TEST-LANTERNS');
 h.as(false,false);
 assert.throws(()=>h.api.mine(),/hidden by the GM/);await assert.rejects(()=>h.api.accept('ORDER-TEST-LANTERNS'),/hidden by the GM/);
 h.as(true);assert.equal(h.api.mine().length,1);
 await assert.rejects(()=>h.api.accept('ORDER-TEST-LANTERNS'),/Only players accept/);
});
test('accept: records the player\'s acceptance, adds the quest to the tracked list, reveals nothing',async()=>{
 const h=harness();await h.api.pin('QUEST-TEST-CINDER',{title:'Slay the Cinder King'});h.as(false);
 const res=await h.api.accept('QUEST-TEST-CINDER');
 assert.deepEqual(res,{status:'accepted',canOpen:false});
 assert.deepEqual(h.flags.accepted,['QUEST-TEST-CINDER']);assert.deepEqual(h.tracked,['QUEST-TEST-CINDER']);
 const state=h.entries[0].state;assert.equal(state.revealed,false,'accepting does not reveal');assert.equal(state.status,'Available');
 assert.equal(h.api.mine()[0].status,'Accepted');
 assert.deepEqual(await h.api.accept('QUEST-TEST-CINDER'),{status:'already_accepted',canOpen:false},'accepting twice is harmless');
 assert.deepEqual(h.flags.accepted,['QUEST-TEST-CINDER']);
});
test('accept is refused for a posting that is not on the board, a closed one, or a bad id',async()=>{
 const h=harness();await h.api.pin('CONTRACT-TEST-ESCORT');await h.api.pin('ORDER-TEST-LANTERNS');await h.api.unpin('ORDER-TEST-LANTERNS');h.as(false);
 await assert.rejects(()=>h.api.accept('QUEST-TEST-QUIET'),/not on the board/);
 await assert.rejects(()=>h.api.accept('ORDER-TEST-LANTERNS'),/not on the board/,'unpinned');
 await assert.rejects(()=>h.api.accept('CONTRACT-TEST-ESCORT'),/is completed/);
 await assert.rejects(()=>h.api.accept('nope'),/Choose a posting/);
 assert.deepEqual(h.flags.accepted,[]);assert.deepEqual(h.tracked,[]);
});
test('a failed tracker write puts the acceptance back',async()=>{
 const h=harness();await h.api.pin('ORDER-TEST-LANTERNS');h.as(false);h.failTrack=true;
 await assert.rejects(()=>h.api.accept('ORDER-TEST-LANTERNS'),/tracking failed/);
 assert.deepEqual(h.flags.accepted,[]);
});
test('remembered acceptances are quest ids only, de-duplicated and capped',()=>{
 assert.deepEqual(acceptedState({accepted:['QUEST-TEST-A','QUEST-TEST-A','junk',5]}),{accepted:['QUEST-TEST-A']});
 assert.deepEqual(acceptedState(null),{accepted:[]});
});

/* ---------- export, import, backup ---------- */
test('Export JSON carries definitions only (no posting); the bulk-delete backup carries the posting under states; import never touches it',()=>{
 const e=world()[0];e.state.board=storedBoard({pinned:true,title:'Slay'});
 assert.equal(JSON.stringify(exportPackage([e.source])).includes('Slay'),false);
 const backup=backupPackage([e],[e.source.id]);
 assert.equal(backup.states[e.source.id].board.title,'Slay');
 const plan=planQuestImport({records:[e.source]},new Set([e.source.id]),{mode:'update'});
 assert.equal(plan.rows[0].action,'update');assert.equal(plan.rows[0].reason,'Replaces the quest definition; keeps its status and notes.');
 assert.equal(Object.hasOwn(plan.rows[0].source,'board'),false,'a quest file has no board field to apply');
});

/* ---------- markup ---------- */
test('player markup: empty state, tag folds, state words, Accept only when Open, Open quest only when allowed, no ids in text',()=>{
 assert.match(playerBoard([]),new RegExp(EMPTY_TITLE.replace('.','\\.')));
 const make=(id,over)=>playerCard({questId:id,kind:'quest',title:`[TEST] job ${id.slice(-1)}`,pitch:'<p>Teaser</p>',poster:'Warden Vale',reward:'50 gp',tags:['Hunt'],difficulty:'Level 3',expiry:'Festival',order:0,state:'Open',scope:'party',actorId:null,...over},over?.__o);
 const html=playerBoard([make('QUEST-TEST-A',{}),make('QUEST-TEST-B',{state:'Completed'}),playerCard({questId:'QUEST-TEST-C',title:'[TEST] job C',state:'Open'},{acceptedIds:['QUEST-TEST-C'],canOpen:true})]);
 assert.match(html,/<details class="ag-fold" data-ag-fold-key="board-tag:Hunt" open>/);
 assert.match(html,/data-ag-scroll="board:player"/);
 assert.match(html,/data-action="board-accept"[^>]*data-id="QUEST-TEST-A"|id="agb-accept-QUEST-TEST-A"/);
 assert.doesNotMatch(html,/agb-accept-QUEST-TEST-B|agb-accept-QUEST-TEST-C/,'closed or accepted postings have no Accept button');
 assert.match(html,/id="agb-open-QUEST-TEST-C"/);assert.doesNotMatch(html,/agb-open-QUEST-TEST-A/);
 for(const word of ['Open','Completed','Accepted'])assert.match(html,new RegExp(`</i>${word}</span>`),`state shown as the word ${word}`);
 assert.match(html,/Posted by:<\/span> Warden Vale/);
 assert.doesNotMatch(html.replace(/(id|data-id|data-qid|data-action|aria-labelledby)="[^"]*"/g,''),/QUEST-TEST/,'ids appear only in attributes, never as text');
 assert.match(html,/<button type="button"/);assert.doesNotMatch(html,/<(div|span|a)[^>]*onclick/);
});
test('escaping: a title or poster with markup is shown as text',()=>{
 const html=cardHtml(playerCard({questId:'QUEST-TEST-A',title:'<img src=x onerror=alert(1)>',poster:'"><script>x</script>',state:'Open',pitch:'<p>fine</p>'}));
 assert.doesNotMatch(html,/<img src|<script/);assert.match(html,/&lt;img src=x/);
});
test('GM markup: list in board order, order buttons with labels, first/last disabled, live region, editor footer Cancel then Save posting',async()=>{
 const h=harness();for(const id of ['QUEST-TEST-CINDER','ORDER-TEST-LANTERNS'])await h.api.pin(id,{tags:['Hunt']});
 const list=h.api.list();
 const html=gmBoard(list,{selectedId:'QUEST-TEST-CINDER',knownTags:['Hunt'],dirty:false});
 assert.match(html,/<select id="agb-filter-tag" aria-label="Tag">/);
 assert.match(html,/id="agb-up-QUEST-TEST-CINDER"[^>]*disabled/);assert.doesNotMatch(html,/id="agb-up-ORDER-TEST-LANTERNS"[^>]*disabled/);
 assert.match(html,/id="agb-down-ORDER-TEST-LANTERNS"[^>]*disabled/);
 assert.match(html,/aria-label="Move up: \[TEST\] Lantern Order"/);assert.match(html,/aria-label="Move down: \[TEST\] Cinder Hunt"/);
 assert.match(html,/role="status" id="agb-live"/);
 assert.match(html,/data-ag-scroll="board-list"/);assert.match(html,/data-ag-scroll="board-edit:QUEST-TEST-CINDER"/);
 assert.ok(html.indexOf('data-action="board-cancel"')<html.indexOf('data-action="board-save"'),'Cancel left, Save posting right');
 assert.match(html,/Quest hidden: card only/);assert.match(html,/data-action="reveal-to-players"[^>]*>[^<]*<i[^>]*><\/i> Reveal to players</);
 assert.match(html,/Save posting/);assert.match(html,/No unsaved changes/);
 const dirty=gmBoard(list,{selectedId:'QUEST-TEST-CINDER',dirty:true});
 assert.match(dirty,/id="agb-dirty">[^<]*<i[^>]*><\/i>Unsaved changes/);assert.match(dirty,/Unsaved changes<\/span>\s*<button|Unsaved changes<\/span><button/);
 assert.doesNotMatch(html,/Alpha|Beta|\bNew\b/);
});
test('GM markup: empty state, and the order buttons are offered only while the list is unfiltered',async()=>{
 assert.match(gmBoard([]),/No postings right now\./);
 const h=harness();for(const id of ['QUEST-TEST-CINDER','ORDER-TEST-LANTERNS'])await h.api.pin(id);
 const list=h.api.list();
 assert.match(gmBoard(list,{filters:{search:'cinder'}}),/id="agb-sel-QUEST-TEST-CINDER"/);
 assert.doesNotMatch(gmBoard(list,{filters:{search:'cinder'}}),/board-move-up/);
 assert.deepEqual(filterPostings(list,{state:'Completed'}),[]);
});
test('version strings agree: module.json, download URL, CHANGELOG, README',()=>{
 const dir=new URL('..',import.meta.url),read=f=>fs.readFileSync(new URL(f,dir),'utf8');
 const m=JSON.parse(read('module.json'));
 assert.equal(m.version,MODULE_VERSION);assert.match(m.download,new RegExp(String.raw`ashen-gate-quest-manager-v${MODULE_VERSION_RE}\/ashen-gate-quest-manager\.zip$`));
 assert.match(read('CHANGELOG.md'),/^## 0\.33\.8 /m);assert.match(read('CHANGELOG.md'),/^## 0\.33\.1 /m);assert.match(read('CHANGELOG.md'),/^## 0\.33\.0 /m);assert.match(read('README.md'),/Bounty Board \(0\.33\.0\)/);assert.match(read('README.md'),/ag-bounty-board\/1/);
 assert.match(read('scripts/main.mjs'),new RegExp(String.raw`const VERSION='${MODULE_VERSION_RE}'`));
});
