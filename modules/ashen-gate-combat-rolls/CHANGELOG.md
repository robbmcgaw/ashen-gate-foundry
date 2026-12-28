## 0.11.1 — 2026-12-28

- **Touch sizes (kit 2.8.0).** On a phone or tablet (coarse pointer) buttons, inputs, tabs, row actions and icon buttons now have a 44px target. Mouse devices are unchanged. The same kit change ships in every module.

- **Touch sizes win in every skin.** On a phone or tablet the 44px minimum now also holds with General Manager's Broadsheet, Chrome 98, Hairline, Pane, Slab and Tiles looks, and in Battle Sim's Battle Ledger look and Character Hub's comfortable size, which used to set smaller sizes of their own. The personal control size still scales the result.

- **Icons keep their size on touch.** Decorative icons (row icons, icon chips, the orb, item and condition pictures) no longer grow to 44px on a phone or tablet; only controls and row actions do.

- **"Apply all" says what happened.** After pressing Apply all in the effects tray, the footer tells you how many effects were applied, skipped (they need your decision) and failed (the row keeps its note).

- **Wording.** The Dock entry reads "Combat Rolls History", the name of the window it opens (it said "Roll History").

## 0.11.0 — 2026-12-12

- **Help is easier to find your way around.** Each topic is a fold you can open or close, the topics for the tab you are on open by themselves, and a **Search help** box at the top shows only the topics that mention what you type (shared kit 2.7.0).
- The module now tells Foundry it is made for dnd5e 6 (tested on 6.0.6) and verified on Foundry V14, with no upper limit, so a future Foundry version shows the usual "not verified" note instead of being refused.

Safety limits after a game crashed during a player's weapon attack. The server log was not available, so the exact cause is not confirmed; these limits make sure Combat Rolls can never flood the game with changes, whatever the cause was. No settings or saved data change, and normal play stays far below every limit.
- **Change budget.** Every change this module makes to the world (the Action marker, once-per-turn markers, used bonus dice, revealed AC, applied effects, ended effects, and its whispered cards) counts against one budget per browser: 30 changes in 10 seconds. Past that, the module stops making changes for a minute and shows one error saying so. Rolls are dnd5e's own and keep working.
- **Fewer writes per attack.** The Action marker is written only when it changes, not on every use in the same round. Every actor change wakes the other Ashen Gate modules on every connected browser.
- **GM requests limited.** The GM's browser answers at most 12 requests from one player in 10 seconds (the rest are refused with "Too many requests at once"), and ignores any module message that is oversized or malformed.
- Tests are mocked Foundry; they prove the limits, not the live Forge.

**Save-ends prompts now reach the creatures they should.** At the end of a creature's turn, its owner is asked to roll the save to end an effect such as Paralyzed. Two cases were missed: a player was never asked when the GM pressed Next Turn (only when the player ended their own turn), and NPCs on unlinked tokens were never asked at all, because the effect sits on the token while Combat Rolls looked at the world actor. Both now work. To check in Forge: give an unlinked NPC a save-ends effect (for example Hold Person), let its turn end, and the GM sees "Roll Wisdom save DC … to end Paralyzed?"; do the same with a player's character while the GM advances the turn, and the player sees it.

During a Battle Sim run with chat cards on, the sim's attack cards no longer open **Effects to apply** or apply effects automatically; the sim already applies its own.

Safer requests to the GM: a request or answer that Foundry cannot name a sender for is refused, and ending a one-time effect such as Guiding Bolt's needs an attack roll, not some other roll message. No settings or saved data change.

## 0.10.1 — 2026-11-28

Updates now come from GitHub again: the manifest and download addresses point at `github.com/robbmcgaw/ashen-gate-foundry` (GitLab is no longer used). Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.10.0 — 2026-11-09

- **Superiority Dice count.** A Battle Master sees how many Superiority Dice are left of the total, and the die size (from the Battle Master scale), in the attack panel's line under the attack name, on every attack. Before, it showed only in the maneuver prompt after a hit.

## 0.9.4 — 2026-11-09

- **Help rewritten.** Short sections named after what you do, with steps as lists and the same names as the buttons on screen. Players see only their own steps; GM-only parts are marked or left out of the player version, and the how-it-works detail is at the end.

## 0.9.3 — 2026-11-09

**Shared kit 2.6.0: padding, gaps, corners, borders, shadows, text and line sizes now follow personal appearance tokens.**

- Nothing looks different today. Spacing, control height, corner radius, border width, shadow strength, text and heading size, line height and letter spacing are multiplied by scale tokens that stay at 1 until a person changes them in General Manager > My Appearance (a later Manager version). The module's own styles now use those tokens for hairline borders, corners and heading sizes.
- No settings, saved data or behaviour change. Tests prove the CSS is unchanged at default values; check the look in Forge with the Standard skin at both sizes.

## 0.9.2 — 2026-11-06

The Use a maneuver? prompt now says when each maneuver is really used, instead of calling everything "on hit". No settings or saved data change.
- **Timing tags (2024 Battle Master).** On hit: Disarming Attack, Distracting Strike, Goading Attack, Grappling Strike, Maneuvering Attack, Menacing Attack, Pushing Attack, Sweeping Attack, Trip Attack. Before the hit: Precision Attack (after the d20, before the result), Lunging Attack, Feinting Attack. Instead of an attack: Commander's Strike. Also Rally (Bonus Action), Bait and Switch and Evasive Footwork (When you move), Ambush, Commanding Presence and Tactical Assessment (On a check). Parry and Riposte stay unlisted Reactions.
- **Layout.** The On hit maneuvers and No maneuver stay on the first row; every other timing sits under a labelled Also available row, still one button each, so nothing is forgotten but nothing looks like it applies to this hit. A Bonus Action or Action cost shows beside the tag (for example "Before the hit · Bonus Action").
- **Unknown maneuvers** (homebrew or renamed) get the neutral tag "Maneuver", never a guessed "On hit". The timing is a name table in `maneuver-core.mjs` (the Item's activation only gives the action cost); a test checks every 2024 Battle Master maneuver has an entry.
- **Help** describes the two rows and the tags.
- **Fixes:** the Maneuver Options feature (the one that grants the maneuvers) is no longer listed as a maneuver, and a known maneuver takes its timing from the table even when dnd5e marks its activation as a reaction (Precision Attack does).
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.

Updates now come from GitLab: the manifest and download addresses point at `gitlab.com/ashen-gate-group/ashen-gate-foundry`. Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual.

## 0.9.1 — 2026-11-06

Wording and 2024 rules text pass. No settings or saved data change.
- **Weapon mastery reminders** now match the 2024 rules: Cleave (once per turn, within your reach, no ability modifier to the damage), Nick (once per turn), Slow (on a hit that deals damage, no stacking), Topple (the Constitution save and its DC: 8 + Proficiency Bonus + the ability modifier you attacked with) and Vex (on a hit that deals damage).
- **Condition reminders:** a Petrified target (attacks against it have Advantage) and a Grappled attacker (Disadvantage against anyone but the grappler) are now listed; Advantage and Disadvantage are capitalised everywhere in the panel, and the Invisible target line no longer says "see invisible".
- **Roll at normal** names what it ignores: "(ignore Advantage)" or "(ignore Disadvantage)", not always Advantage.
- **Maneuver prompt:** tags read Bonus Action and Action, and the note names Reactions.
- **Help:** two stale pointers to a "Rolls" tab now say the Combat Rolls options; condition names in the Fail automatically hint are capitalised.
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.

## 0.9.0 — 2026-11-06

Fighters get a Use a maneuver? prompt after a hit, so maneuvers are not forgotten. New client setting; no saved data changes.
- **Use a maneuver?** is drawn as a question card: accent border and tint, a question icon, the question as a heading with "Spend a Superiority Die on this hit, or skip." under it, and the answers on one row (the maneuvers, then No maneuver). Its border is highlighted once when it appears (not with reduced motion). It never takes focus and never blocks the panel.
- **Use a maneuver?** After an attack hits, a Fighter with maneuvers sees, in the attack panel, one button per maneuver (for example "Use Trip Attack", tagged on hit, bonus action or action) and how many Superiority Dice are left. A button uses the maneuver through dnd5e, which spends the Superiority Die and posts its own card, and then the damage goes on. **No maneuver**, **Roll damage** or closing the panel skips it. With no Superiority Dice left the buttons are disabled and the panel says why.
- It is only for a character's own owner, never for an NPC or a non-Fighter, and nothing is ever used or spent without your click. With the remembered "Roll attack and damage" choice, the damage waits for your choice while the prompt is open and dice are left (not inside "Roll all remaining attacks").
- Reaction maneuvers (Parry, Riposte) are not listed: they are used on the enemy's turn. The prompt says which ones it left out.
- **Options:** new **Offer maneuvers on a hit** (on by default). The prompt's **Don't ask again** hides it until Foundry reloads.
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.

## 0.8.5 — 2026-11-06

Attack panel: fewer duplicate controls and a calmer footer. No settings or saved data change.
- The panel header no longer has its own Close button. The window's close button and the footer Cancel/Close remain; Escape still closes an open menu first, then the panel (asking first when a roll is pending).
- The footer status line is one line. Its hints are shorter ("Hit: roll damage, or close.", "Missed: no damage rolled.", "Ammunition and charges are used per attack."), a line that is still too long for a narrow panel ends in "…", and the full text is in the line's tooltip and is read in full by screen readers.

## 0.8.4 — 2026-11-06

Shared UI kit 2.5.1: inline code is never smaller than 13 px, segmented buttons are 24 px tall, radio buttons have a clearly visible ring in every skin, and a stacked list and detail follows the window width. No settings or saved data change.

## 0.8.3 — 2026-11-06

UI pass. No settings or saved data change.
- **Options and Effects windows:** the card title ("Options", "Effects to apply") is no longer drawn at Foundry's page-heading size.
- **Window titles tell the windows apart.** Options and the Effects tray were both titled "Ashen Gate | Combat Rolls" (open together, the title bars looked the same); they are now **Combat Rolls Options** and **Combat Rolls Effects**, next to **Combat Rolls History** and **Combat Rolls**. The in-window header keeps the Ashen Gate | Combat Rolls brand.
- **Effects tray:** **Clear finished** is disabled while nothing is finished, as **Apply all** is while nothing is waiting.
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.

## 0.8.2 — 2026-11-06

Fix: **Escape with the "More ways to roll" menu open** closed the whole panel, and dnd5e then posted a bare item card. The first Escape now closes only the open menu (or the History or reroll bar); the second Escape closes the panel the usual way, which still asks first when a roll is pending. No settings or saved data change.

## 0.8.1 — 2026-11-05

- **Own ids.** The History window and the panel no longer carry Utilities' names in their window ids (`ashen-gate-combat-rolls-history`, `ashen-gate-combat-rolls-attack-panel`). Nothing else referenced the old ids.
- **Options window.** *Close* has its own action, so Foundry's built-in close is not triggered a second time.
- **Effects tray.** *Refuse* now reports a failure in the footer like Apply does instead of an unhandled error.
- **Cleanup.** Removed code and CSS nothing used (`STEPS`, `panelEscape`, `changeLine`, `refreshTray`, two test-only reset/inspect exports, an unused constant, and rules for panel classes that no template emits). No behaviour change.
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.

## 0.8.0 — 2026-11-05

**The GM turn line now evaluates `marked`, `lastAttacker` and `spellPrefs.opener`** (valid data before, skipped). Battle Sim 0.11.0 evaluates the same three in its runs; the shared rules are revision 3.

- **`marked`**: a creature is marked when it carries an ActiveEffect whose origin is an Item owned by this creature and which is linked to this creature's concentration (dnd5e 6.0.6 `dependentOn` / `system.origin.effect`, the legacy `dependents` list, or the same Item as the concentration). Hex, Hunter's Mark, Faerie Fire.
- **`lastAttacker`**: the speaker of the newest dnd5e damage chat message in this combat aimed at this creature (its recorded targets), not rolled by itself, healing excluded. If no such message is known the selector is skipped; nothing is guessed. It is who the damage was aimed at, not proof it was applied.
- **`opener`**: the spell line lists the caster's spells of that category in round 1, from their activity types (control = a Save whose linked effect applies a condition; attack; buff = Utility/Enchant/Heal; summon), without the avoided ones: `Open with control (Hold Person).`
- Plain property reads only (never `getFlag`). No settings or saved data changed. Tests are mocked Foundry; they do not read a real chat log.

## 0.7.1 — 2026-11-05

Text is at least 13 px; the Standard skin's control edges are clearer.

## 0.7.0 — 2026-11-05

**A turn line for the GM from the creature's combat data.** Combat Rolls now reads three public flags of the combat data contract (`ag-combat-data/1`) that Battle Sim 0.10.0 also reads, as plain properties under `flags.ashen-gate-battle-sim` (never `getFlag`, so it works with Battle Sim off). At the start of an NPC's turn the GM gets one whispered card; a creature with no combat data gets none.

- **`useHint`** (on the Item with limited uses or a recharge): the card says `Choking Cloud: ready, hold until 2+ targets`, or `uncharged (Recharge 5–6)`. When dnd5e's Auto recharge setting is off it says `Recharge 5–6 not rolled (...roll it from the sheet)`; with it on, dnd5e has already rolled and the card reads the result (it waits a moment after the turn starts). No second recharge roll of our own.
- **`targeting`** (on the Actor): `Prefers cleric or druid, then nearest. Suggests: Mira (cleric or druid).` with a **Target it** button that sets the **GM's own** targets (it writes nothing else, and refuses anyone who is not a GM). The suggestion considers the other combatants on the opposing side that are standing and not hidden, with edge-to-edge distances. "Healer" is a class list in the creature's own flag, not a field on a player character. With `sticky`, your last Target it is kept while it stays legal.
- **`spellPrefs`** (on the Spellcasting feat): `Open with control; prefers Hold Person (3 of 3 left); avoids Zone of Truth.` plus a note when the caster is concentrating and keeps it. A reminder only: no suggestion engine, no auto-cast.
- **Invalid flags** are listed on the card as `Ignored: ...` with the reason, never used and never repaired.
- **New world setting "GM turn line for NPCs"** (default on, GM only, in the Combat Rolls options). Only the coordinating GM client posts, once per turn. The validators and the pure decisions are the shared `ag-rules-contracts.mjs` (rules revision 2), identical in Battle Sim 0.10.0.
- No panel, History, socket or saved-data change. Tests are mocked Foundry: they prove the lines, who gets the card and what the button does, not the live chat log or a real recharge roll.

## 0.6.0 — 2026-11-05

**GM awareness of player rolls, no panel for utility spells, and a more readable panel.**

- **GM whisper for player rolls.** When a player attacks, casts, heals or rolls damage through the panel, GMs get a one-line whisper once the roll resolves, for example "Aria: Longsword vs Ash Goblin: hit, 9 damage". An attack and its damage rolled together are one line; a later separate damage roll adds a shorter second line; a reroll says "(rerolled)". It shows names, hit or miss, damage or healing totals and nothing else (never an AC or a target's conditions). Your own (GM) rolls never whisper, and the player sees no message about it. New world setting **GM whisper for player rolls** (default on) in the Combat Rolls options, GM only. A player cannot flood your chat: at most 12 lines per player in 10 seconds.
- **Utility and template-only spells skip the Cast step.** Silence, Detect Magic, Mage Hand and any activity that is not an attack, a save, damage or healing are used by dnd5e exactly as without the module (its own usage dialog, no Combat Rolls window at all, nothing to close). Fireball (template, save, damage) and Hold Person (a save with no damage) keep their Cast step as before.
- **Hold Person and the GM's effects tray: tests added, no bug found.** New mocked tests walk Hold Person (a failed save lists Paralyzed "save ends (WIS DC 14)", a success lists nothing, an immune creature is skipped, bad save-ends data is shown and never auto-applied, the end-of-turn save prompt, a player's successful save asking the GM client to remove the effect, a roll under the DC refused) and a player's "Ask the GM to apply" end to end (the request names ids only, the GM client lists it and opens the tray, Apply writes it once, the player is told, a repeat ask adds nothing, auto-apply applies at once, only the coordinating GM answers, a miss or an immune target gets a plain refusal that never says why).
- **A more readable panel.** Reviewed at 1280x800, 1000x700 and 420 px wide, light and dark. Every label, hint, badge, chip, segmented button, step line and notice is now at least the kit's body size (13 px in Compact; several were 11 to 11.5 px). The Situational Bonus and Advantage mode headings now match, Advantage mode sits left-aligned on one line (wrapping under 30rem), hint lines no longer carry a tall gap, the summary tiles use less padding, and the Cast step has the same side padding as the attack face. Module-local CSS, kit tokens only; no kit file changed.
- **Check in Forge:** see the pull request description. The tests are mocked Foundry: they prove the logic, wiring and markup, not the live window, two real clients or dnd5e's real pipeline.

## 0.5.4 — 2026-11-05

**Advantage in view, and a panel you can read at the table.** Found in the overnight live test (Foundry 14.367, real attack rolls as a player). No settings, saved data or API changes.

- **Advantage / Normal / Disadvantage is on the attack face.** It sat inside the collapsed **Roll options** fold, so the most common ad hoc change (a flanking ally, a Reckless Attack, a poisoned condition) meant opening a fold. It now sits under the Situational Bonus boxes, with its "why" lines. The fold keeps the rest (attack mode, cover, roll mode).
- **Text in the panel is at least the kit's body size (13 px in Compact).** Tile captions, the "Target", "Damage on a hit" and "Situational Bonus?" labels, the facts line, chips, the footer note and the target sub-lines were 11 to 11.5 px. They now use the kit's `md` size, in this module's own rules only (no kit file changes, tokens only). The History window and the settings page are unchanged.
- **Check in Forge:** (1) Use a weapon or a spell attack as a player: Advantage / Normal / Disadvantage is visible without opening Roll options; click Advantage, then Roll: the roll is 2d20 keep highest and the chip says Advantage. (2) The panel at 420 px width: tiles wrap their captions but nothing is clipped and there is no horizontal scroll. (3) A save spell and a healing spell show no advantage control (nothing to roll with advantage).
- Tests are mocked Foundry; they prove the markup and handlers, not the live look. The live look was checked in the 14.367 harness.
## 0.5.3 — 2026-11-04

**Fix: the effects tray plans without Battle Sim.**

- The shared rules (identical to Battle Sim 0.9.1) read an Item's `saveEnds` flag as a plain property, as the combat data contract says, instead of `getFlag`, which Foundry throws from when Battle Sim is not active. The effects tray, save-ends tracking and the save-ends problem text now work the same with Battle Sim off or on. The tray no longer works out the save-ends problem itself; it uses the planner's. No flags, settings or saved data changed.

## 0.5.2 — 2026-11-04

**A Situational Bonus you can always find, and a roll you cannot lose by a stray click.**

- **Situational Bonus is always in view.** It used to live only inside the collapsed *Roll options* fold, and a combined roll never showed a damage step to type it into. Now a labelled box (placeholder +1d4 or +2) sits under the damage section outside the fold: on the attack face there are two, *Attack roll* (added to the d20) and *Damage* (added to the damage that **Roll attack and damage** rolls right after the hit); after an attack-only hit the *Damage* box is on the result face for **Roll damage** (and the critical and "anyway" versions); healing, save-spell and damage-only activities show it on their damage face. Typed values are kept for that roll only (nothing is saved), survive the panel redrawing, and are added exactly as before (the same `@situational` part). The fold keeps the fields for a second and later damage part.
- **Closing a pending roll asks first.** An attack that hit and has no damage yet, a damage or healing roll that is set up but not rolled, a save spell whose damage is not rolled, an open reroll bar and an effect offer not yet sent to the GM all count as pending. Close, Done, Cancel, Esc and the window's X then show *Close without rolling damage?* with **Keep rolling** (the default; focus goes back to where you were) and **Close without rolling**. The close timer never closes a pending roll.
- **Reopen last roll.** The last roll you closed is kept in memory (never saved). **Reopen last roll** is in the Combat Rolls History window (button and window menu) and in the panel's window menu, and `api.reopenLast()`. A roll that was pending comes back at its step (an attack that hit, at Result with **Roll damage**; a save spell, at its **Roll damage** button; a set-up damage or healing roll, as a new damage step with your bonus kept); a finished roll shows its result and stays open until you close it.
- **Roll history for everyone.** The Dock entry is now **Roll History** (players and GM) and the panel's window menu has **Roll history**. Each player sees their own rolls; the GM sees only their own unless *Show everyone's rolls to me* is on.
- **Average healing and damage** are worked out when dnd5e writes a term with brackets, such as `(1)d8 + 4` or `(2+1)d6`. When an average cannot be worked out the tile says why ("Average not shown: @scale.x has no value yet") instead of a bare dash.

## 0.5.1 — 2026-11-04

**No empty Combat Rolls window.** Placing a template-only spell (Silence, Fog Cloud) or using a utility spell could leave a bare "Combat Rolls" title bar on screen.

- **Cause.** The window steps aside (minimizes) while dnd5e waits for you to place a template, and comes back only when dnd5e reports the use finished. If that report never came, or nothing was left to show, the minimized title bar stayed.
- **Template-only and utility uses** (nothing to attack, roll, heal or save for) no longer leave a window: it closes when the template is aimed, or when the use finishes. The chat card and the History carry the result.
- **A window that ends up with nothing to show closes itself**, and a window minimized for a template is always restored when the use stalls or is cancelled.
- **The close timer** is cleared whenever the window closes or is reused, and an open-but-empty reroll bar no longer holds it.
- **Effects to apply** opens only when a row needs you (applied or skipped rows no longer open it), and closes after **Clear finished** leaves nothing.

## 0.5.0 — 2026-11-04

**Save-ends prompts** and **automatic-failure notices**.

- **End-of-turn save prompt.** At the end of an affected creature's own turn, its owner (the GM for a creature no active player owns) sees "Roll Constitution save DC 13 to end Frightened?" with **Roll** and **Skip**. It never appears on the turn the effect was applied. The ability and DC come from the structured `flags.ashen-gate-battle-sim.saveEnds` on the Item the effect came from, read as a plain property (never `getFlag`, so it works without Battle Sim). Invalid data is ignored and logged as needing data, never repaired. Nothing is rolled without your click.
- **Success ends the effect after a confirmation.** The GM is asked "Remove Frightened?" (Remove / Keep), or the effect is removed at once when **Apply effects automatically from Combat Rolls** is on. A player's success is sent to the GM client as a request naming a chat message and an effect; the GM client re-reads the save, the effect and the Item (the DC and ability are the Item's, not the request's) and removes the effect only if the roll made the DC. No GM connected: the player is told and nothing changes. Failure leaves the effect.
- **Automatic failure.** When a paralyzed, stunned, unconscious or petrified creature rolls a Strength or Dexterity save (not a death save), the roll step says "Automatically fails (Paralyzed)" with **Fail automatically** and **Roll anyway**. Failing posts a chat line, and the Effects to apply tray treats it as a failed save once the GM client has checked the creature really has the condition. New GM world setting **Fail automatically without asking** (default off) skips the question; the chat line is still posted.

## 0.4.0 — 2026-11-04

**Effects to apply**, and a shorter-lived "Don't ask again".

- **A tray of proposed effects.** After an attack hits, or a target fails a saving throw, the effects the activity links to are listed in a GM-only **Effects to apply** window: one row per target and effect with the duration, the immunity result and Why. **Apply** creates the effect, **Refuse** drops it. A target immune to every status of an effect is skipped ("Immune to Frightened"); only a GM can **Apply anyway**. Partly immune targets get only the statuses they are not immune to, and wait for your confirmation.
- **Save activities.** An effect linked with *only on a failed save* (dnd5e's `onSave` off) is proposed when the target fails; one linked to apply on a save too is proposed either way. Rider save activities work the same.
- **Confirmation is the default.** New GM world setting **Apply effects automatically from Combat Rolls** (Open options…, default off) applies only the rows that pass every check. Nothing is written without a click or that setting.
- **Players ask, the GM applies.** When a player's Combat Rolls attack hits and links effects, the result lists them with **Ask the GM to apply**. The request names a chat message and a target token only; the GM client re-reads the message and the Item, re-derives the plan and lists it. Only a GM client writes an effect onto a creature the user does not own, and the check is inside the apply function. With no GM connected it says so and does nothing. If the tray cannot open, a whispered card with Apply and Dismiss is posted instead.
- **dnd5e's own apply path** (the chat card tray's `_applyEffectToActor`: origin, concentration link, scaling, re-enabling an existing copy) is used when it exists and no status has to be left out; otherwise the effect is created from the same data.
- **Don't ask again** on the reroll bar now lasts only until Foundry reloads (kept in memory, not saved). The **Offer a reroll with Lucky or Heroic Inspiration** option is the permanent switch.
- API: `requestEffects({messageId, targetToken})`, `openEffects()`.

## 0.3.0 — 2026-11-04

**Multiattack** in the same panel.

- **A step to pick an option.** When a Multiattack (or Extra Attack) feature that carries the structured flag `flags.ashen-gate-battle-sim.multiattack` is used, the panel opens on the options the flag allows ("Bone Slam x2, Rattle Claw x1"). The flag is read as a plain property (never with `getFlag`, so it works without Battle Sim) and checked and expanded with the shared `validMultiattack` / `expandMultiattack` rules files, which are used as they are. An absent or invalid flag, or one that names only attacks the creature does not have, opens nothing: the feature works as before.
- **A target for each attack**, then the sequence: progress, each attack's result (Hit · 15, Miss · 12, Skipped), and a primary button that rolls the next attack (**Roll Bone Slam (2 of 3)**). The arrow offers **Roll all remaining attacks** and **Skip this attack**.
- **Each attack is used on the player's click** with dnd5e's `Activity#use`, once per attack, so ammunition, charges and recharge are taken once per attack by dnd5e, exactly as from the sheet (the single-attack panel still never calls it). The attack then rolls in the usual surface, linked to the run; **Next attack** returns to the sequence. **Roll all remaining attacks** rolls and carries on without stopping (a hit that needs a choice, such as a damage type, still waits for you). If dnd5e quietly refuses an attack (no ammunition), the panel says so after a moment and you can try again or skip it.
- The run ends with a summary ("Multiattack done: 3 of 3 hit, 27 damage") that closes after about 4 seconds like any finished roll. Closing the panel ends the run; attacks already used stay used.

## 0.2.0 — 2026-11-04

The Combat Rolls panel is one sleeker surface. Attack, result and damage update in place in the same window.

- **One split button.** The primary button rolls the attack and, on a hit, the damage in one click (**Roll attack and damage**). Its arrow offers **Roll attack only** and **Roll at normal (ignore advantage)**. The panel remembers your last choice. After an attack-only hit the button becomes **Roll damage** (menu: **Roll damage as a critical hit**, **Done**); after a miss it is **Done** (menu: **Roll damage anyway**, **Keep open**). Choices that need you (a damage type to pick) still stop at the damage step.
- **At a glance.** The header shows the item and the actor line. Centered tiles show To hit, Target AC, Hit chance and Expected damage (Average damage when the hit chance is hidden); healing, save and damage-only activities show Save DC, Targets and the average. One quiet line holds the facts: the **Action** marker (a dot, free or used this round, shown once and only in combat), the range or distance, and the cast summary. Mastery, the roll mode and the reasons for advantage or disadvantage are small chips. Everything else is under **Roll options**.
- **What players see of a target** (new GM setting, Combat Rolls options, a world setting): **Hit or miss only** (default), **Health and conditions**, or **Everything** (AC, exact hit points, hit chance, damage defenses). **Auto reveal AC on first hit** (GM setting, on) shows a target's AC to players once a hit lands on it, for the rest of the combat; only that fact is stored on the combat, a player's client asks the GM client, which checks the hit in the attack message. Panels are built from a per-viewer view of each target, so a hidden number is never sent to the renderer. The old per-GM "Show AC on misses" switch is gone; a GM sees the AC always.
- **GM detail.** Selecting a target card opens its detail. For a GM it also shows defenses, save modifiers, legendary actions and resistances, the concentration check and the damage after defenses (from `Actor#calculateDamage`). Nobody else is given these.
- **Closes by itself.** About 4 seconds after a finished roll the panel closes, unless you press **Keep open**. It waits while a menu, the History or the reroll bar is open. New client setting (on): *Close the panel a few seconds after a roll*.
- **Lucky and Heroic Inspiration in one inline bar.** **Reroll…** opens a bar with both sources and one confirm button; no dialog. **Don't ask again** hides the offer; turn it back on with *Offer a reroll with Lucky or Heroic Inspiration* in the options. A reroll that turns a miss into a hit goes on to the damage when you chose Roll attack and damage.
- **History** is a popover from the header (your last five actions, and **Open full history…**).
- **Scroll and focus** stay where they were across every update, from one step to the next.
- **Settings.** *Auto-advance to damage on a hit* is replaced by the remembered split-button choice. The stored value is left alone and no longer read. Also retired: *Show AC on misses (GM only)*.
- The Cast step is unchanged.

## 0.1.0 — 2026-11-04

New module: **Ashen Gate | Combat Rolls**. The Combat Rolls panel and its History, moved out of Utilities with their behaviour unchanged.

- **Moved, not changed.** Casting or using (the Cast step), the attack, damage, healing and the damage of save spells in the one panel, the History of your last 25 actions, the roll-mode and advantage reading, the extras (bonus dice, cover, once-per-turn damage, versatile grip, rerolls) and the Guiding Bolt style effect ending are the Utilities code as it was in 0.44.4, with its tests. The window ids, the hook behaviour and the `agPanel` marker (Battle Sim sets it so the panel stays out of its rolls) are unchanged.
- **Own settings.** The client settings live in the `ashen-gate-combat-rolls` namespace, and the History is stored there. The values you had under Utilities are not copied: everything starts at its default (the panel on, auto-advance on, an empty History). Nothing in an Actor or an Item is rewritten.
- **Options window.** The switches that were a card in the Utilities Rolls tab (use the panel, start with the Cast step, auto-advance, auto-detect advantage, show everyone's rolls and AC on misses for the GM, and the Panel options) are now in **Configure Settings → Ashen Gate | Combat Rolls → Open options…**, with the same wording, plus Help. They apply at once and are yours alone.
- **Own socket.** `module.ashen-gate-combat-rolls`, addressed with `recipients` and sender-checked as in Utilities 0.44.2, carries the `consume-grant` request (to the active GM client) and a player's `history-entry` summary (to GM clients only).
- **Flags.** Content written for the panel under `flags.ashen-gate-utilities` (`grantsAttack`, `oncePerTurn`, `bonusDie`, `bonusDice`) is still read, beside the new `flags.ashen-gate-combat-rolls` namespace; the module writes only in its own namespace.
- **Dock.** Registers a Combat Rolls entry (Run group, GM and players, opens the History) through `ag-dock/1`; nothing happens without the Dock.
- **Shared rules.** Carries the same pure rules files as Battle Sim (`ag-rules-conditions`, `ag-rules-contracts`, `ag-rules-multiattack`) and their test, byte-identical. The panel's own condition tables are not rewired to them yet.
