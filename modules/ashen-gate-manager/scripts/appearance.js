/**
 * Ashen Gate General Manager — optional appearance controller (AG-WORK-0014).
 * ag-appearance/1 (0.111.0; the provisional ag-appearance/0.1-beta before). The <html> data-ag-* attributes are the contract; the API is a
 * convenience. Only UI tokens are changed.
 */
import { SKIN_DATA, DEFAULT_SKIN_ID } from './skins/index.js';
import { parseStoredPolicy, serializePolicy, policyFromLegacy, isEverything } from './sidebar-policy.js';
import { listSliders, sanitizeOverrides, parseStored as parseOverrides, serializeOverrides, mergeOverrides, computeAppearance, exportPreset as exportPresetText, importPreset as importPresetText } from './appearance-overrides.js';
export const APPEARANCE_CONTRACT = 'ag-appearance/1';
// The provisional string Manager used before 0.111.0. Hub 0.76.2+ and Utilities 0.46.0+ accept both strings; this alias is exposed as
// api.appearance.legacyContract for any older or third-party consumer that still matches the old string exactly.
export const LEGACY_APPEARANCE_CONTRACT = 'ag-appearance/0.1-beta';
export const WORLD_SKIN_KEY = 'worldSkin';
/** 0.119.0: the world's one-time return to Standard has run (a world that chose another skin before Standard came back is set to Standard once). */
export const STANDARD_RESTORED_KEY = 'standardDefaultRestored';
// Personal appearance (0.116.0): a person's own slider and colour values as a JSON string, per device (client scope), and the GM's optional
// world defaults for the same keys (world scope, GM only). A person's value wins over the world's, key by key. See appearance-overrides.js.
export const USER_OVERRIDES_KEY = 'appearanceOverrides';
export const WORLD_OVERRIDES_KEY = 'worldAppearanceOverrides';
export const USER_SKIN_KEY = 'userSkin';
// Kit 2 size set, per device (client scope). 'compact' is the kit default and writes no attribute.
export const SIZE_KEY = 'uiSize';
export const SIZES = Object.freeze(['compact','comfortable']);
export const DEFAULT_SIZE = 'compact';
// Chat reskin (0.58.0), per device (client scope), on by default. html[data-ag-chat="on"] scopes styles/chat.css.
export const CHAT_KEY = 'styleChat';
export const DEFAULT_CHAT = true;
// Compact pause (0.59.0), world scope, GM-only, off by default. html[data-ag-pause="compact"] scopes styles/pause.css.
export const PAUSE_KEY = 'compactPause';
export const DEFAULT_PAUSE = false;
// OLD (0.79.0) Hide the Journals tab from players. Replaced in 0.84.0 by the playerSidebarTabs checklist; still registered and read
// as a fallback until the checklist is first saved or migrated (migrateSidebarTabs), never changed or removed by this module.
export const HIDE_JOURNALS_KEY = 'hideJournalsTab';
export const DEFAULT_HIDE_JOURNALS = false;
// Show players only Player Handouts in the Items tab (0.79.0), world scope, GM-only, off by default; see handouts-filter.js.
export const PLAYER_HANDOUTS_KEY = 'playerHandoutsOnly';
export const DEFAULT_PLAYER_HANDOUTS = false;
// Show players only the Players folder in the Actors tab (0.79.0), world scope, GM-only, off by default.
export const PLAYERS_FOLDER_KEY = 'playersFolderOnly';
export const DEFAULT_PLAYERS_FOLDER = false;
// OLD (0.80.0) Hide the Compendiums tab from players. Same fallback as above.
export const HIDE_COMPENDIUMS_KEY = 'hideCompendiumsTab';
export const DEFAULT_HIDE_COMPENDIUMS = false;
// Player screen settings (0.81.0), all world scope, GM-only, off by default, purely visual (see scene-controls.js, sidebar-tabs.js,
// sidebar-collapse.js, player-dock.js). `state` is the key in getState(), `setter` the controller method, `who` the refusal wording.
export const PLAYER_SCREEN_FLAGS = Object.freeze([
  Object.freeze({key:'hidePlayerSceneTools',state:'hideSceneTools',setter:'setHideSceneTools',who:'which scene controls players see',
    name:'Hide Region Controls and Journal Notes from players\' scene controls',
    hint:'Players no longer see the Region Controls and Journal Notes tool groups in the scene controls. Only the buttons are hidden: nobody\'s permissions change, and notes and regions work as before. GMs always see them.'}),
  Object.freeze({key:'collapsePlayerSidebar',state:'collapsePlayerSidebar',setter:'setCollapsePlayerSidebar',who:'whether the sidebar starts collapsed for players',
    name:'Start players with the sidebar collapsed',
    hint:'When a player loads the game the sidebar starts collapsed, so the scene fills the screen. They can expand and collapse it as usual afterwards. Applied once when the game loads, not live. GMs are never collapsed.'}),
  Object.freeze({key:'playerDock',state:'playerDock',setter:'setPlayerDock',who:'whether players see the player dock',
    name:'Show the player dock',
    hint:'Players get a small group of buttons in a corner of the screen: Combat (with a round Macros button beside it), Conditions and Quest Log (each only while its module is on and the player may open it), User Settings, Foundry Settings, an Ashen Gate menu of the windows they may open with a round Music button beside it (the Playlists tab), and a button to minimize the dock. It pairs well with a short list of sidebar tabs: Combat and Foundry Settings open from the dock even when their tabs are hidden. GMs never see it.'}),
  // 0.82.0, both off by default, visual only, never for the GM (see player-dock.js, dock-controls.js).
  Object.freeze({key:'hidePlayersList',state:'hidePlayersList',setter:'setHidePlayersList',who:'whether players see the players list',
    name:'Hide the players list from players',
    hint:'Players no longer see the players, latency and FPS panel at the bottom left of the screen. With the player dock on, the dock has a User Settings link instead. Only the panel is hidden: nobody\'s permissions change. GMs always see it.'}),
  Object.freeze({key:'dockSceneControls',state:'dockSceneControls',setter:'setDockSceneControls',who:'where players\' scene controls sit',
    name:'Move players\' scene controls under the player dock',
    hint:'Players\' scene tools (select, target, measure and so on) sit under the player dock instead of the top left corner, in one row of Select, Select Targets, Measure and Find My Token. Needs Show the player dock. The tools work as before. GMs always see them in the normal place.'}),
  // 0.85.3, off by default, visual only, never for the GM (see dock-controls.js).
  Object.freeze({key:'pullSceneNavigationLeft',state:'pullSceneNavigationLeft',setter:'setPullSceneNavigationLeft',who:'where players\' scene navigation sits',
    name:'Pull the scene navigation to the left',
    hint:'Foundry centres the scene navigation bar, so it sits a long way in from the left. With this on, players\' bar moves left to sit beside the player dock (dock in the top left corner) or beside the scene controls, with a small gap. Works with or without the dock. The bar and its scene list work as before. GMs always see the normal place.'}),
  // 0.107.0, ON by default (the one flag that is), visual only, never for the GM: while the player dock shows, the shared Ashen Gate launcher group in the
  // Actors sidebar is hidden (the dock's Ashen Gate menu reaches the same windows). See dock-controls.js (applyLauncherHiding) and styles/player-dock.css.
  Object.freeze({key:'hideLaunchersWithDock',state:'hideLaunchersWithDock',setter:'setHideLaunchersWithDock',who:'whether the Actors sidebar launchers hide while the player dock shows',default:true,
    name:'Hide the Actors sidebar launchers while the dock is showing',
    hint:'While a player has the player dock, the Ashen Gate launcher buttons at the top of the Actors sidebar are hidden, because the dock\'s Ashen Gate menu opens the same windows. Turn the dock off, or this off, and the launchers are back at once. A minimized dock still counts as showing. Only the buttons are hidden: Player Access and permissions are unchanged. GMs always see their launchers.'})
]);
// REVERTED (0.85.0): 0.83.0's "Move the scene navigation to the bottom left". The key stays registered (hidden, never shown in GM Setup)
// so old worlds that stored it load without error; nothing reads or writes it any more.
export const MOVE_SCENE_NAV_KEY = 'moveSceneNavigation';
// OLD (0.81.0) Show players only the Chat tab. Replaced in 0.84.0 by the checklist; read as a fallback only (see above).
export const CHAT_ONLY_KEY = 'chatOnlySidebar';
export const LEGACY_TAB_KEYS = Object.freeze({hideJournalsTab:HIDE_JOURNALS_KEY,hideCompendiumsTab:HIDE_COMPENDIUMS_KEY,chatOnlySidebar:CHAT_ONLY_KEY});
// Which sidebar tabs players keep (0.84.0), world scope, GM-only, JSON text (see sidebar-policy.js). Empty = not set yet.
export const PLAYER_TABS_KEY = 'playerSidebarTabs';
// Auto-collapse of the sidebar chat and Settings for players (0.82.0), world scope, GM-only. Seconds of inactivity; 0 = off.
export const AUTO_COLLAPSE_KEY = 'autoCollapseSeconds';
export const DEFAULT_AUTO_COLLAPSE_SECONDS = 8;
export const MAX_AUTO_COLLAPSE_SECONDS = 600;
export const cleanAutoCollapse = value => { const n = Number(value); return Number.isFinite(n) ? Math.min(MAX_AUTO_COLLAPSE_SECONDS, Math.max(0, Math.round(n))) : DEFAULT_AUTO_COLLAPSE_SECONDS; };
// Which screen corner the dock sits in (0.81.0), world scope, GM-only.
export const DOCK_CORNER_KEY = 'playerDockCorner';
export const DOCK_CORNERS = Object.freeze({'top-left':'Top left','top-right':'Top right','bottom-left':'Bottom left','bottom-right':'Bottom right'});
export const DEFAULT_DOCK_CORNER = 'top-left';
const SIZE_LABELS = Object.freeze({compact:'Compact',comfortable:'Comfortable'});
const knownSize = value => SIZES.includes(value) ? value : DEFAULT_SIZE;
/** Size options for a picker: [{id,label,selected}]. */
export const listSizes = (current=DEFAULT_SIZE) => SIZES.map(id=>({id,label:SIZE_LABELS[id],selected:id===knownSize(current)}));

// Base tokens of the shared UI kit (styles/ag-ui.css). --ag-bg/--ag-panel are pre-kit aliases.
const skinTokens=t=>Object.freeze({
  '--ag-surface':t.surface,'--ag-surface-sunken':t.sunken,'--ag-surface-raised':t.raised,
  '--ag-text':t.text,'--ag-muted':t.muted,'--ag-border':t.border,
  '--ag-accent':t.accent,'--ag-accent-contrast':t.onAccent,
  '--ag-danger':t.danger,'--ag-ok':t.ok,'--ag-warn':t.warn,'--ag-focus':t.focus,
  '--ag-bg':t.surface,'--ag-panel':t.raised
});
export const SKIN_TOKEN_NAMES=Object.freeze(['--ag-surface','--ag-surface-sunken','--ag-surface-raised','--ag-text','--ag-muted',
  '--ag-border','--ag-accent','--ag-accent-contrast','--ag-danger','--ag-ok','--ag-warn','--ag-focus','--ag-bg','--ag-panel']);
export const SKIN_ROLES=Object.freeze(['surface','sunken','raised','text','muted','border','accent','onAccent','danger','ok','warn','focus']);
// Skins live one per file in scripts/skins/ (docs/skin-contract.md). Each has a light and a dark mode; the colour roles of both are turned into kit tokens here.
// Ids are permanent. A saved choice naming a retired skin (0.117.0: Parchment, High Contrast, Moss Plum; Standard came back in 0.118.2) is never rewritten or deleted:
// readers treat it as unset and fall back to the default, so it comes back to life if the id is ever restored. Contrast boost (My Appearance) replaced High Contrast.
export const RETIRED_SKIN_IDS = Object.freeze(['ag-parchment','ag-high-contrast','ag-moss-plum']);
const SKINS = Object.freeze(SKIN_DATA.map(d=>Object.freeze({...d,tokensByMode:Object.freeze({light:skinTokens(d.modes.light),dark:skinTokens(d.modes.dark)})})));
export {DEFAULT_SKIN_ID};
const findSkin = id => SKINS.find(s=>s.id===id);
// Light / Dark / Match system, per device (client scope). Match system follows prefers-color-scheme and, when the browser cannot say, the skin's defaultMode.
// 0.119.0: the base skin (Standard) is the original look, which was dark only: Match system keeps it dark (its defaultMode); only an explicit Light gives its
// parchment light mode. Other skins still follow the system.
export const MODE_KEY = 'colourMode';
export const MODES = Object.freeze(['system','light','dark']);
export const DEFAULT_MODE = 'system';
const MODE_LABELS = Object.freeze({system:'Match system',light:'Light',dark:'Dark'});
const knownMode = value => MODES.includes(value) ? value : DEFAULT_MODE;
export const listModes = (current=DEFAULT_MODE) => MODES.map(id=>({id,label:MODE_LABELS[id],selected:id===knownMode(current)}));
const resolveScheme = (skin,mode,system) => mode==='light'||mode==='dark' ? mode : (skin?.base!==true&&(system==='light'||system==='dark') ? system : skin?.defaultMode??'dark');
const swatchOf = t => ['--ag-surface','--ag-surface-raised','--ag-accent','--ag-text'].map(k=>t[k]);
// swatch: four display colours for previews (surface, raised, accent, text) per mode; not the token map.
const publicSkin = skin => ({id:skin.id,label:skin.label,description:skin.description,note:skin.note,defaultMode:skin.defaultMode,structural:Boolean(skin.stylesheet),base:Boolean(skin.base),fonts:skin.fonts.length>0,scales:skin.scales,
  swatches:{light:swatchOf(skin.tokensByMode.light),dark:swatchOf(skin.tokensByMode.dark)},swatch:swatchOf(skin.tokensByMode[skin.defaultMode])});

/** Module-relative stylesheet path of a structural skin, or null (colour-only or unknown skin). */
export const skinStylesheet = id => findSkin(id)?.stylesheet ?? null;
/** Module-relative path of a skin's font sheet (@font-face only), or null when the skin ships no web fonts. */
export const skinFontsheet = id => findSkin(id)?.fontSheet ?? null;
export const SKIN_STYLESHEET_ID = 'ashen-gate-skin-stylesheet';
export const SKIN_FONTS_ID = 'ashen-gate-skin-fonts';
/**
 * Keeps exactly one <link> in <head> for the effective skin's stylesheet, and none for a colour-only skin; the same for its font sheet
 * (skin-contract.md section 4). The skin CSS only matches html[data-ag-skin="<id>"], so a link lingering for a moment is inert.
 */
export function syncSkinStylesheet(doc,skinId,{basePath,version=''}={}){
  if(!doc?.head || typeof doc.createElement!=='function')return null;
  const keep=(elementId,file)=>{
    let link=doc.getElementById?.(elementId)??null;
    if(!file){link?.remove?.();return null;}
    const href=`${basePath}/${file}${version?`?v=${encodeURIComponent(version)}`:''}`;
    if(!link){
      link=doc.createElement('link');link.id=elementId;link.rel='stylesheet';
      doc.head.appendChild(link);
    }
    if(link.getAttribute?.('href')!==href)link.setAttribute('href',href);
    link.dataset&&(link.dataset.agSkin=skinId);
    return href;
  };
  const href=keep(SKIN_STYLESHEET_ID,skinStylesheet(skinId));
  // The font sheet is only wanted together with its skin sheet.
  keep(SKIN_FONTS_ID,href?skinFontsheet(skinId):null);
  return href;
}

/** Injectable settings facade, so permissions and preference precedence can be unit-tested. */
export function createAppearanceController({getSetting,setSetting,currentUser,subscribeSettings=()=>()=>{},systemScheme=()=>null}={}) {
  if (![getSetting,setSetting,currentUser,subscribeSettings].every(x=>typeof x==='function'))
    throw new TypeError('Appearance settings/current user callbacks are required');
  const listeners=new Set();
  const appliedVars=new WeakMap();
  // Values Foundry hands to a setting's onChange. On other clients game.settings.get can still return the previous
  // value at that moment, so a change is read from here first (this is what made players lag a change behind).
  const observed=new Map();
  const read=key=>observed.has(key)?observed.get(key):getSetting(key);
  let closed=false;
  const emit=()=>{if(closed)return;const state=getState();for(const fn of [...listeners]){try{fn(state);}catch(error){console.warn('[ashen-gate-manager] Appearance subscriber failed',error);}}};
  const disposeSettings=subscribeSettings(emit);
  // Size is optional for older callers: a missing or unregistered setting reads as compact.
  function readMode(){try{return knownMode(read(MODE_KEY));}catch{return DEFAULT_MODE;}}
  function readSystem(){try{const v=systemScheme();return v==='light'||v==='dark'?v:null;}catch{return null;}}
  function readSize(){try{return knownSize(read(SIZE_KEY));}catch{return DEFAULT_SIZE;}}
  function readChat(){try{const v=read(CHAT_KEY);return v===undefined||v===null?DEFAULT_CHAT:Boolean(v);}catch{return DEFAULT_CHAT;}}
  function readPause(){try{const v=read(PAUSE_KEY);return v===undefined||v===null?DEFAULT_PAUSE:Boolean(v);}catch{return DEFAULT_PAUSE;}}
  function readHideJournals(){try{const v=read(HIDE_JOURNALS_KEY);return v===undefined||v===null?DEFAULT_HIDE_JOURNALS:Boolean(v);}catch{return DEFAULT_HIDE_JOURNALS;}}
  function readChatOnly(){try{return read(CHAT_ONLY_KEY)===true;}catch{return false;}}
  /** The checklist as stored, or null when it has not been set (or saved) yet. */
  function readStoredTabs(){try{return parseStoredPolicy(read(PLAYER_TABS_KEY));}catch{return null;}}
  /** What players keep: the stored checklist, else the old three settings read as one (until migrated). */
  function readTabs(){return readStoredTabs()??policyFromLegacy({chatOnlySidebar:readChatOnly(),hideJournalsTab:readHideJournals(),hideCompendiumsTab:readHideCompendiums()});}
  function readHandouts(){try{const v=read(PLAYER_HANDOUTS_KEY);return v===undefined||v===null?DEFAULT_PLAYER_HANDOUTS:Boolean(v);}catch{return DEFAULT_PLAYER_HANDOUTS;}}
  function readPlayersFolder(){try{const v=read(PLAYERS_FOLDER_KEY);return v===undefined||v===null?DEFAULT_PLAYERS_FOLDER:Boolean(v);}catch{return DEFAULT_PLAYERS_FOLDER;}}
  function readHideCompendiums(){try{const v=read(HIDE_COMPENDIUMS_KEY);return v===undefined||v===null?DEFAULT_HIDE_COMPENDIUMS:Boolean(v);}catch{return DEFAULT_HIDE_COMPENDIUMS;}}
  function readFlag(flag){const fallback=flag.default===true;try{const v=read(flag.key);return v===undefined||v===null?fallback:Boolean(v);}catch{return fallback;}}
  function readAutoCollapse(){try{const v=read(AUTO_COLLAPSE_KEY);return v===undefined||v===null||v===''?DEFAULT_AUTO_COLLAPSE_SECONDS:cleanAutoCollapse(v);}catch{return DEFAULT_AUTO_COLLAPSE_SECONDS;}}
  function readDockCorner(){try{const v=read(DOCK_CORNER_KEY);return Object.hasOwn(DOCK_CORNERS,v)?v:DEFAULT_DOCK_CORNER;}catch{return DEFAULT_DOCK_CORNER;}}
  /** Unreadable or missing stored text is no overrides; reading never throws. */
  function readOverrides(key){try{return parseOverrides(read(key));}catch{return {};}}
  function user(){const u=currentUser();if(!u?.id)throw new Error('Appearance requires an authenticated Foundry user');return u;}
  function listSkins(){return SKINS.map(publicSkin);}
  function getState(){
    user();
    const rawWorld=read(WORLD_SKIN_KEY);
    const rawOverride=read(USER_SKIN_KEY);
    const worldDefault=findSkin(rawWorld)?rawWorld:DEFAULT_SKIN_ID;
    const userOverride=rawOverride && findSkin(rawOverride) ? rawOverride : null;
    const effective=userOverride??worldDefault;
    const mode=readMode(),scheme=resolveScheme(findSkin(effective),mode,readSystem());
    const retired=id=>RETIRED_SKIN_IDS.includes(id);
    const overrides=readOverrides(USER_OVERRIDES_KEY),worldOverrides=readOverrides(WORLD_OVERRIDES_KEY),effectiveOverrides=mergeOverrides(worldOverrides,overrides);
    return {contract:APPEARANCE_CONTRACT,worldDefault,userOverride,overrides,worldOverrides,effectiveOverrides,
      effective,skin:effective,mode,scheme,source:userOverride?'user':(findSkin(rawWorld)?'world':'fallback'),
      invalidWorld:Boolean(rawWorld&&!findSkin(rawWorld)&&!retired(rawWorld)),invalidUser:Boolean(rawOverride&&!findSkin(rawOverride)&&!retired(rawOverride)),
      size:readSize(),chat:readChat(),compactPause:readPause(),playerSidebarTabs:readTabs(),playerSidebarTabsSaved:readStoredTabs()!==null,playerHandoutsOnly:readHandouts(),playersFolderOnly:readPlayersFolder(),
      ...Object.fromEntries(PLAYER_SCREEN_FLAGS.map(flag=>[flag.state,readFlag(flag)])),playerDockCorner:readDockCorner(),autoCollapseSeconds:readAutoCollapse()};
  }
  async function setWorldDefault(id){
    if(!user().isGM)throw new Error('Only GMs may set the Ashen Gate world appearance');
    if(!findSkin(id))throw new TypeError('Unknown Ashen Gate skin');
    await setSetting(WORLD_SKIN_KEY,id);observed.set(WORLD_SKIN_KEY,id);emit();return getState();
  }
  /** Any signed-in user may choose Light, Dark or Match system for this device. */
  async function setMode(value){
    user();
    if(!MODES.includes(value))throw new TypeError('Unknown Ashen Gate colour mode');
    await setSetting(MODE_KEY,value);observed.set(MODE_KEY,value);emit();return getState();
  }
  async function setUserOverride(id=null){
    user();
    if(id!==null && id!=='' && !findSkin(id))throw new TypeError('Unknown Ashen Gate skin');
    await setSetting(USER_SKIN_KEY,id??'');observed.set(USER_SKIN_KEY,id??'');emit();return getState();
  }
  /** Any signed-in user may set their own size; it is a client (per-device) setting. */
  /** Any signed-in user may switch the chat reskin on or off for this device. */
  async function setChat(value){
    user();const on=Boolean(value);
    await setSetting(CHAT_KEY,on);observed.set(CHAT_KEY,on);emit();return getState();
  }
  /** GM only (rejected here, not just hidden): show the pause as a small indicator instead of Foundry's large banner, for everyone. */
  async function setCompactPause(value){
    if(!user().isGM)throw new Error('Only GMs may change how the pause is shown');
    const on=Boolean(value);
    await setSetting(PAUSE_KEY,on);observed.set(PAUSE_KEY,on);emit();return getState();
  }
  /** GM only (rejected here, not just hidden): which sidebar tabs players keep (Chat always). Visual only. */
  async function setPlayerSidebarTabs(value){
    if(!user().isGM)throw new Error('Only GMs may change which sidebar tabs players see');
    const text=serializePolicy(value);
    await setSetting(PLAYER_TABS_KEY,text);observed.set(PLAYER_TABS_KEY,text);emit();return getState();
  }
  /**
   * 0.84.0, GM only, safe to run on every load: copies the old Journals / Compendiums / Chat-only settings into the checklist once.
   * Writes only the checklist; the old keys stay as they are. Does nothing when the checklist is already saved, or when the old
   * settings were all off (Everything is what an unset checklist already means). Returns {migrated:boolean, reason}.
   */
  /**
   * 0.119.0, GM only, once per world: the world default goes back to Standard. A world that saved another skin (Tiles was the default from 0.117.0 until
   * 0.118.2) is set to Standard and the run is recorded, so a skin the GM picks afterwards is kept. Each person's own skin choice is not touched.
   */
  async function restoreStandardDefault(){
    if(!user().isGM)return {changed:false,reason:'not-gm'};
    let done=false;try{done=read(STANDARD_RESTORED_KEY)===true;}catch{done=false;}
    if(done)return {changed:false,reason:'already-done'};
    const raw=read(WORLD_SKIN_KEY),was=findSkin(raw)?raw:DEFAULT_SKIN_ID;
    if(was!==DEFAULT_SKIN_ID){await setSetting(WORLD_SKIN_KEY,DEFAULT_SKIN_ID);observed.set(WORLD_SKIN_KEY,DEFAULT_SKIN_ID);}
    await setSetting(STANDARD_RESTORED_KEY,true);observed.set(STANDARD_RESTORED_KEY,true);emit();
    return {changed:was!==DEFAULT_SKIN_ID,reason:was!==DEFAULT_SKIN_ID?'set-to-standard':'already-standard',was};
  }
  async function migrateSidebarTabs(){
    if(!user().isGM)return {migrated:false,reason:'not-gm'};
    if(readStoredTabs()!==null)return {migrated:false,reason:'already-saved'};
    const policy=policyFromLegacy({chatOnlySidebar:readChatOnly(),hideJournalsTab:readHideJournals(),hideCompendiumsTab:readHideCompendiums()});
    if(isEverything(policy))return {migrated:false,reason:'nothing-to-migrate'};
    await setPlayerSidebarTabs(policy);
    return {migrated:true,reason:'copied-from-old-settings',policy};
  }
  /** GM only (rejected here, not just hidden): players see only the Player Handouts folder in the Items tab. Visual only. */
  async function setPlayerHandoutsOnly(value){
    if(!user().isGM)throw new Error('Only GMs may change what players see in the Items tab');
    const on=Boolean(value);
    await setSetting(PLAYER_HANDOUTS_KEY,on);observed.set(PLAYER_HANDOUTS_KEY,on);emit();return getState();
  }
  /** GM only (rejected here, not just hidden): players see only the Players folder in the Actors tab. Visual only. */
  async function setPlayersFolderOnly(value){
    if(!user().isGM)throw new Error('Only GMs may change what players see in the Actors tab');
    const on=Boolean(value);
    await setSetting(PLAYERS_FOLDER_KEY,on);observed.set(PLAYERS_FOLDER_KEY,on);emit();return getState();
  }
  /** GM only (rejected here, not just hidden): the 0.81.0 player screen settings. Visual only; no document or permission changes. */
  const flagSetters=Object.fromEntries(PLAYER_SCREEN_FLAGS.map(flag=>[flag.setter,async value=>{
    if(!user().isGM)throw new Error(`Only GMs may change ${flag.who}`);
    const on=Boolean(value);
    await setSetting(flag.key,on);observed.set(flag.key,on);emit();return getState();
  }]));
  async function setPlayerDockCorner(value){
    if(!user().isGM)throw new Error('Only GMs may change where the player dock sits');
    if(!Object.hasOwn(DOCK_CORNERS,value))throw new TypeError('Unknown player dock corner');
    await setSetting(DOCK_CORNER_KEY,value);observed.set(DOCK_CORNER_KEY,value);emit();return getState();
  }
  async function setAutoCollapseSeconds(value){
    if(!user().isGM)throw new Error('Only GMs may change when the chat and Settings collapse for players');
    const n=Number(value);
    if(!Number.isFinite(n)||n<0)throw new TypeError('Auto-collapse seconds must be 0 or more');
    const next=cleanAutoCollapse(n);
    await setSetting(AUTO_COLLAPSE_KEY,next);observed.set(AUTO_COLLAPSE_KEY,next);emit();return getState();
  }
  async function setSize(value){
    user();
    if(!SIZES.includes(value))throw new TypeError('Unknown Ashen Gate size');
    await setSetting(SIZE_KEY,value);observed.set(SIZE_KEY,value);emit();return getState();
  }
  /** The skin that is showing, with the computation of the person's overrides on top of it (what applyTo writes). */
  function computeFor(state=getState()){
    const skin=findSkin(state.effective)||findSkin(DEFAULT_SKIN_ID);const tokens=skin.tokensByMode[state.scheme]??skin.tokensByMode[skin.defaultMode];
    return {skin,tokens,result:computeAppearance({tokens,overrides:state.effectiveOverrides})};
  }
  /** Slider metadata for the skin that is showing: id, label, group, kind, min, max, step, unit, default, hint (choices for a choice). */
  function listOverrideSliders(){const {tokens}=computeFor();return listSliders({tokens});}
  /** The contrast guard's view of what is on screen: effective values, the reasons for any limit, and the contrast readout. */
  function getAdjustments(){const {result}=computeFor();return {effective:result.effective,notes:result.notes,report:result.report,level:result.level,colours:result.colours};}
  /**
   * Any signed-in user may set their own values (per device). `patch` maps ids to values; null (or '') removes one. Unknown ids and bad values are dropped,
   * numbers are clamped. persist:false only previews (every window updates, nothing is saved) so a slider can follow the pointer.
   */
  async function setOverrides(patch={},{persist=true}={}){
    user();
    const next={...readOverrides(USER_OVERRIDES_KEY)};
    if(patch&&typeof patch==='object')for(const [id,value] of Object.entries(patch)){
      if(value===null||value===undefined||value==='')delete next[id];else next[id]=value;
    }
    const text=serializeOverrides(next);
    observed.set(USER_OVERRIDES_KEY,text);
    if(persist)await setSetting(USER_OVERRIDES_KEY,text);
    emit();return getState();
  }
  const setOverride=(id,value,options)=>setOverrides({[id]:value},options);
  const resetOverride=(id,options)=>setOverrides({[id]:null},options);
  async function resetOverrides(){user();observed.set(USER_OVERRIDES_KEY,'');await setSetting(USER_OVERRIDES_KEY,'');emit();return getState();}
  /** GM only, enforced here (the setting is also restricted): the world's default values, which a person's own values override. */
  async function setWorldOverrides(patch={},{persist=true}={}){
    if(!user().isGM)throw new Error('Only GMs may set the Ashen Gate world appearance defaults');
    const next={...readOverrides(WORLD_OVERRIDES_KEY)};
    if(patch&&typeof patch==='object')for(const [id,value] of Object.entries(patch)){
      if(value===null||value===undefined||value==='')delete next[id];else next[id]=value;
    }
    const text=serializeOverrides(next);
    if(persist)await setSetting(WORLD_OVERRIDES_KEY,text);
    observed.set(WORLD_OVERRIDES_KEY,text);emit();return getState();
  }
  async function resetWorldOverrides(){
    if(!user().isGM)throw new Error('Only GMs may set the Ashen Gate world appearance defaults');
    await setSetting(WORLD_OVERRIDES_KEY,'');observed.set(WORLD_OVERRIDES_KEY,'');emit();return getState();
  }
  /** A short JSON string a player can copy: their own values and the skin they chose (if they chose one). */
  function exportPreset(){const state=getState();return exportPresetText(state.overrides,{skin:state.userOverride??undefined});}
  /** Reads a pasted preset. apply:true (the default) saves its values and skin as this person's own; apply:false only validates it. Never throws. */
  async function importPreset(text,{apply=true}={}){
    const parsed=importPresetText(text,{knownSkins:SKINS.map(s=>s.id)});
    if(!parsed.ok||!apply)return parsed;
    try{
      await setSetting(USER_OVERRIDES_KEY,serializeOverrides(parsed.values));observed.set(USER_OVERRIDES_KEY,serializeOverrides(parsed.values));
      if(parsed.skin){await setSetting(USER_SKIN_KEY,parsed.skin);observed.set(USER_SKIN_KEY,parsed.skin);}
      emit();
    }catch(error){return {...parsed,ok:false,error:`The preset could not be saved: ${error?.message??error}`};}
    return parsed;
  }
  /**
   * Foundry calls a setting's onChange on every client. The world skin is the same for everyone, so its value is taken
   * as handed over (game.settings.get can still be stale then). The per-user skin is not: a change another user made
   * arrives here too (0.54.1), so it is taken only when it is this user's own (userId = the changing user, when
   * Foundry says), and otherwise this client's own stored value is read again instead of adopting someone else's.
   */
  function noteChange(key,value,userId){
    if(key===USER_SKIN_KEY){
      const me=currentUser()?.id;
      if(userId&&me&&userId!==me){return;}
      if(userId&&userId===me&&(value===undefined||typeof value==='string'))observed.set(key,value??'');
      else observed.delete(key);
      emit();return;
    }
    if(key===USER_OVERRIDES_KEY){
      const me=currentUser()?.id;
      if(userId&&me&&userId!==me)return;
      if(typeof value==='string')observed.set(key,value);else observed.delete(key);
      emit();return;
    }
    if(key===WORLD_OVERRIDES_KEY){if(typeof value==='string')observed.set(key,value);else observed.delete(key);emit();return;}
    if(key===MODE_KEY){if(typeof value==='string')observed.set(key,value);else observed.delete(key);emit();return;}
    if(key===CHAT_KEY){if(typeof value==='boolean')observed.set(key,value);else observed.delete(key);emit();return;}
    if(key===PLAYER_TABS_KEY){if(typeof value==='string')observed.set(key,value);else observed.delete(key);emit();return;}
    if(key===PAUSE_KEY||key===HIDE_JOURNALS_KEY||key===CHAT_ONLY_KEY||key===PLAYER_HANDOUTS_KEY||key===PLAYERS_FOLDER_KEY||key===HIDE_COMPENDIUMS_KEY){if(typeof value==='boolean')observed.set(key,value);else observed.delete(key);emit();return;}
    if(PLAYER_SCREEN_FLAGS.some(flag=>flag.key===key)){if(typeof value==='boolean')observed.set(key,value);else observed.delete(key);emit();return;}
    if(key===AUTO_COLLAPSE_KEY){if(typeof value==='number')observed.set(key,value);else observed.delete(key);emit();return;}
    if(key===DOCK_CORNER_KEY){if(typeof value==='string')observed.set(key,value);else observed.delete(key);emit();return;}
    if([WORLD_SKIN_KEY,SIZE_KEY].includes(key)&&(value===undefined||typeof value==='string'))observed.set(key,value??'');emit();
  }
  /**
   * The public snapshot (api.appearance.getState and the ag-appearance.changed hook): appearance only. The player-screen settings the
   * Dock owns (sidebar tabs, dock corner, auto-collapse, handouts filter, ...) stay in getState(), which Manager's own code uses.
   */
  function getAppearanceState(){
    const state=getState();
    const {contract,skin,scheme,mode,size,chat,compactPause,worldDefault,userOverride,effective,source,invalidWorld,invalidUser,effectiveOverrides}=state;
    // 0.116.0: overrides = the person's values over the world's defaults (as saved); adjustments = what the contrast guard limited, in words.
    return {contract,skin,scheme,mode,size,chat,compactPause,worldDefault,userOverride,effective,source,invalidWorld,invalidUser,
      overrides:effectiveOverrides,adjustments:computeFor(state).result.notes.map(n=>n.message)};
  }
  function applyTo(root){
    if(!root?.style || typeof root.style.setProperty!=='function')throw new TypeError('Appearance target must be an application root');
    const state=getState();const {skin,tokens}=computeFor(state);
    for(const [key,value] of Object.entries(tokens))root.style.setProperty(key,value);
    // Personal overrides (0.116.0): written on top of the skin, only the values that differ from the defaults; a value that went away is removed again.
    const {result}=computeFor(state);
    for(const [key,value] of Object.entries(result.vars))root.style.setProperty(key,value);
    const before=appliedVars.get(root);
    if(before&&typeof root.style.removeProperty==='function')for(const key of before)if(!(key in result.vars)&&!(key in tokens))root.style.removeProperty(key);
    appliedVars.set(root,new Set(Object.keys(result.vars)));
    if(root.dataset){
      const setAttr=(name,value)=>{if(value)root.dataset[name]=value;else delete root.dataset[name];};
      // html[data-ag-motion="reduce"], html[data-ag-effects="low"], html[data-ag-contrast="enhanced|maximum"]: present only while a person asked for them.
      setAttr('agMotion',result.attrs.motion);setAttr('agEffects',result.attrs.effects);setAttr('agContrast',result.attrs.contrast);
      root.dataset.agSkin=skin.id;
      // html[data-ag-scheme="dark|light"] is the skin's declared scheme, so a module's own look can follow Manager instead of the OS.
      root.dataset.agScheme=state.scheme;
      // html[data-ag-size="comfortable"] switches the kit's size tokens; compact is the default, so no attribute.
      if(state.size===DEFAULT_SIZE)delete root.dataset.agSize;else root.dataset.agSize=state.size;
      // html[data-ag-chat="on"] turns on styles/chat.css (the chat sidebar and messages); absent when the user switches it off.
      if(state.chat)root.dataset.agChat='on';else delete root.dataset.agChat;
      // html[data-ag-pause="compact"] turns on styles/pause.css (small Paused indicator instead of the big banner); absent when off.
      if(state.compactPause)root.dataset.agPause='compact';else delete root.dataset.agPause;
    }
    return state;
  }
  function subscribe(fn){if(typeof fn!=='function')throw new TypeError('Appearance subscriber must be callable');
    if(closed)throw new Error('Appearance controller disposed');listeners.add(fn);return ()=>listeners.delete(fn);}
  function dispose(){closed=true;listeners.clear();if(typeof disposeSettings==='function')disposeSettings();}
  return Object.freeze({contract:APPEARANCE_CONTRACT,listSkins,getState,getAppearanceState,setWorldDefault,setUserOverride,
    listSliders:listOverrideSliders,getAdjustments,getOverrides:()=>getState().overrides,getWorldOverrides:()=>getState().worldOverrides,setOverrides,setOverride,resetOverride,resetOverrides,setWorldOverrides,resetWorldOverrides,exportPreset,importPreset,
    listSizes:()=>listSizes(getState().size),listModes:()=>listModes(getState().mode),setMode,setSize,setChat,setCompactPause,setPlayerSidebarTabs,migrateSidebarTabs,restoreStandardDefault,setPlayerHandoutsOnly,setPlayersFolderOnly,...flagSetters,setPlayerDockCorner,setAutoCollapseSeconds,applyTo,subscribe,refresh:emit,noteChange,dispose});
}

/** Foundry is the only settings authority. No client-storage or unregistered namespaces. */
/** onSettingChange(key, newValue) runs when a setting changes (world/user: every client; size: this client only). */
export function registerAppearanceSettings({game,namespace,onSettingChange=()=>{}}){
  game.settings.register(namespace,WORLD_SKIN_KEY,{
    name:'Ashen Gate world appearance',scope:'world',config:false,restricted:true,type:String,
    default:DEFAULT_SKIN_ID,onChange:value=>onSettingChange(WORLD_SKIN_KEY,value)
  });
  game.settings.register(namespace,USER_SKIN_KEY,{
    name:'My Ashen Gate appearance',scope:'user',config:false,type:String,
    default:'',onChange:(value,options,userId)=>onSettingChange(USER_SKIN_KEY,value,typeof userId==='string'?userId:options?.userId)
  });
  game.settings.register(namespace,MODE_KEY,{
    name:'Ashen Gate light or dark',hint:'Light, Dark, or Match system (Standard stays dark), on this device only.',
    scope:'client',config:false,type:String,choices:{system:'Match system',light:'Light',dark:'Dark'},
    default:DEFAULT_MODE,onChange:value=>onSettingChange(MODE_KEY,value)
  });
  game.settings.register(namespace,SIZE_KEY,{
    name:'Ashen Gate size',hint:'Comfortable makes text and controls larger on this device only.',
    scope:'client',config:false,type:String,choices:{compact:'Compact',comfortable:'Comfortable'},
    default:DEFAULT_SIZE,onChange:value=>onSettingChange(SIZE_KEY,value)
  });
  game.settings.register(namespace,CHAT_KEY,{
    name:'Style chat with the Ashen Gate skin',
    scope:'client',config:false,type:Boolean,default:DEFAULT_CHAT,onChange:value=>onSettingChange(CHAT_KEY,value)
  });
  // Personal appearance values (0.116.0). A JSON string; the module validates it on every read, so a hand-edited value never breaks a window.
  game.settings.register(namespace,USER_OVERRIDES_KEY,{
    name:'My Ashen Gate appearance values',scope:'client',config:false,type:String,
    default:'',onChange:(value,options,userId)=>onSettingChange(USER_OVERRIDES_KEY,value,typeof userId==='string'?userId:options?.userId)
  });
  game.settings.register(namespace,WORLD_OVERRIDES_KEY,{
    name:'Ashen Gate world appearance defaults',scope:'world',config:false,restricted:true,type:String,
    default:'',onChange:value=>onSettingChange(WORLD_OVERRIDES_KEY,value)
  });
  // Set in GM Setup, not Game Settings. restricted: Foundry itself also refuses a non-GM write.
  game.settings.register(namespace,PAUSE_KEY,{
    name:'Show the pause as a small indicator',hint:'Hides the large Game Paused banner for everyone and shows a small Paused indicator at the top centre instead.',
    scope:'world',config:false,restricted:true,type:Boolean,default:DEFAULT_PAUSE,onChange:value=>onSettingChange(PAUSE_KEY,value)
  });
  game.settings.register(namespace,PLAYER_TABS_KEY,{
    name:'Sidebar tabs players keep',hint:'Which sidebar tabs players see. Chat is always kept. Only the tabs are hidden: nothing is removed or locked, and journals, compendium entries and Ashen Gate windows still open for players. GMs always see every tab.',
    scope:'world',config:false,restricted:true,type:String,default:'',onChange:value=>onSettingChange(PLAYER_TABS_KEY,value)
  });
  // The three settings the checklist replaced. Kept registered (hidden from Configure Settings) so worlds can still be read and upgraded.
  game.settings.register(namespace,HIDE_JOURNALS_KEY,{
    name:'Hide the Journals tab from players (replaced)',hint:'Replaced by the sidebar tabs checklist in GM Setup. Read only until that checklist is first saved.',
    scope:'world',config:false,restricted:true,type:Boolean,default:DEFAULT_HIDE_JOURNALS,onChange:value=>onSettingChange(HIDE_JOURNALS_KEY,value)
  });
  game.settings.register(namespace,HIDE_COMPENDIUMS_KEY,{
    name:'Hide the Compendiums tab from players (replaced)',hint:'Replaced by the sidebar tabs checklist in GM Setup. Read only until that checklist is first saved.',
    scope:'world',config:false,restricted:true,type:Boolean,default:DEFAULT_HIDE_COMPENDIUMS,onChange:value=>onSettingChange(HIDE_COMPENDIUMS_KEY,value)
  });
  game.settings.register(namespace,CHAT_ONLY_KEY,{
    name:'Show players only the Chat tab (replaced)',hint:'Replaced by the sidebar tabs checklist in GM Setup. Read only until that checklist is first saved.',
    scope:'world',config:false,restricted:true,type:Boolean,default:false,onChange:value=>onSettingChange(CHAT_ONLY_KEY,value)
  });
  game.settings.register(namespace,MOVE_SCENE_NAV_KEY,{
    name:'Scene navigation placement (removed)',hint:'Removed in 0.85.0 and ignored. Kept registered so older worlds load.',
    scope:'world',config:false,restricted:true,type:Boolean,default:false
  });
  for(const flag of PLAYER_SCREEN_FLAGS)game.settings.register(namespace,flag.key,{
    name:flag.name,hint:flag.hint,scope:'world',config:false,restricted:true,type:Boolean,default:flag.default===true,onChange:value=>onSettingChange(flag.key,value)
  });
  game.settings.register(namespace,DOCK_CORNER_KEY,{
    name:'Player dock corner',hint:'Which corner of the screen the player dock sits in.',
    scope:'world',config:false,restricted:true,type:String,choices:DOCK_CORNERS,default:DEFAULT_DOCK_CORNER,onChange:value=>onSettingChange(DOCK_CORNER_KEY,value)
  });
  game.settings.register(namespace,AUTO_COLLAPSE_KEY,{
    name:'Auto-collapse chat and Settings after (seconds)',hint:'When a player opens the sidebar chat or the Settings panel, it collapses again after this many seconds without use. 0 turns it off. GMs are never collapsed.',
    scope:'world',config:false,restricted:true,type:Number,default:DEFAULT_AUTO_COLLAPSE_SECONDS,onChange:value=>onSettingChange(AUTO_COLLAPSE_KEY,value)
  });
  game.settings.register(namespace,PLAYER_HANDOUTS_KEY,{
    name:'Show players only Player Handouts in the Items tab',hint:'Players see only the Items inside a folder named Player Handouts (and its subfolders) in the Items tab. Every other Item and folder is hidden from the list. If no folder has that name, players see an empty Items tab. Only the list changes: item access is unchanged, and character sheets, compendiums and links still work. GMs always see everything.',
    scope:'world',config:false,restricted:true,type:Boolean,default:DEFAULT_PLAYER_HANDOUTS,onChange:value=>onSettingChange(PLAYER_HANDOUTS_KEY,value)
  });
  game.settings.register(namespace,PLAYERS_FOLDER_KEY,{
    name:'Show players only the Players folder in the Actors tab',hint:'Players see only the Actors inside a folder named Players (and its subfolders) in the Actors tab. Every other Actor and folder is hidden from the list. If no folder has that name, the list is empty. Only the list changes: Actor access is unchanged, and the Ashen Gate buttons in the Actors tab, character sheets and links still work. GMs always see everything.',
    scope:'world',config:false,restricted:true,type:Boolean,default:DEFAULT_PLAYERS_FOLDER,onChange:value=>onSettingChange(PLAYERS_FOLDER_KEY,value)
  });
  // 0.119.0: the one-time return to Standard has run (registered last so the existing order stays).
  game.settings.register(namespace,STANDARD_RESTORED_KEY,{
    name:'Ashen Gate: world look returned to Standard',scope:'world',config:false,restricted:true,type:Boolean,default:false
  });
}
export function makeFoundryAppearanceController({game,namespace}){
  return createAppearanceController({
    currentUser:()=>game.user,
    getSetting:key=>game.settings.get(namespace,key),
    systemScheme:()=>globalThis.matchMedia?.('(prefers-color-scheme: dark)')?.matches?'dark':(globalThis.matchMedia?.('(prefers-color-scheme: light)')?.matches?'light':null),
    setSetting:(key,value)=>game.settings.set(namespace,key,value),
    // Registered world/user Foundry settings invoke controller.refresh() on change.
    subscribeSettings:()=>()=>{}
  });
}
