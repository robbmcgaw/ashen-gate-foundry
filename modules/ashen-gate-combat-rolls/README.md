# Ashen Gate | Combat Rolls

Module ID `ashen-gate-combat-rolls` · Foundry V14 · dnd5e 6. The Combat Rolls panel and its History, moved out of Ashen Gate | Utilities as they were (0.1.0 is a relocation; behaviour, windows and wording are unchanged). It works on its own with dnd5e; the Dock, Battle Sim and General Manager are not needed.

**Moving from Utilities.** Utilities 0.45.0 no longer contains the panel. Install this module (manifest URL below), enable it, and update Utilities. The panel's client settings and the History were stored under Utilities and are **not** carried over: they start at their defaults here. Nothing in an Actor or an Item is rewritten.

Open the **History** from the Dock (Combat Rolls) or from `game.modules.get('ashen-gate-combat-rolls').api.open()`. The panel itself opens by itself when you cast, attack, heal or roll damage. The switches are in **Configure Settings → Ashen Gate | Combat Rolls → Open options…** (also `api.openOptions()`): they are yours alone and apply at once.

## The one surface (0.2.0)

Attack, result and damage are one window that updates in place: header (item, actor line, History, Close), summary tiles, a facts line and chips, the result, the target cards, the damage and a **Roll options** fold, then a footer with a split primary button. `surface-core.mjs` holds the pure rules (formula averages, hit chance, the footer states, the auto-close timer, the reroll bar), `surface-view.mjs` the markup, `visibility-core.mjs` what a viewer may see.

**What players see of a target.** World settings `targetVisibility` (`hit` default, `health`, `full`) and `autoRevealAc` (default on), both written by a GM only. `buildTargetView(raw, {gm, level, revealed})` is the only place raw target facts become display facts and copies only what the viewer may see; the GM-only block (defenses, saves, legendary actions and resistances, concentration, damage after defenses) exists only for a GM viewer. The reveal is the key of the target's token set to true in `combat.flags.ashen-gate-combat-rolls.revealedAc` (dots in the uuid become `~`), never a value; without a combat it is kept in that client's memory. The Action marker is `flags.ashen-gate-combat-rolls.actionUsed` `{combat, round}` on the actor, read against the combat's current round.

**Client settings:** `attackPanelAutoClose` (on), `attackPanelRollChoice` (`both` or `attack`), `attackPanelRerollOffer` (on; the reroll bar's Don't ask again lasts only until Foundry reloads and is not saved).

## Effects to apply (0.4.0)

`effects-core.mjs` (pure: rows from the shared `planEffectApplication`, the auto-apply decision, request check, queue, effect data), `effects.mjs` (reads messages, writes effects, hooks, whispered card), `effects-tray.mjs` (the GM window). The save-ends flag is read as a plain property from an Item snapshot without `getFlag`. World setting `autoApplyEffects` (off). Socket request `apply-effects` carries a message id and a target token only. The shared `ag-rules-*` files are used unedited.

## Pending rolls, the bonus boxes and Reopen (0.5.2)

`pending-core.mjs` (pure) decides what is pending (`pendingReasons`: hit without damage, damage set up, save-spell damage, open reroll bar, unsent effect offer) and the close question's words. `attack-panel.mjs` asks it from `requestClose` (Close, Done, Cancel, Esc and the window's `close()`), keeps the closed session in memory as `closedRoll` (never saved) and `reopenClosedRoll()` restores it; `closed-roll.mjs` is the hand-off to the History window (`api.reopenLast()`). The Situational Bonus boxes (`bonusHTML`) are bound to `session.form.situational` and `session.form.damageSituational[0]`, the same values the fold uses for later damage parts. `averageFormula` first works out bracketed whole-number terms (`normalizeFormula`); `averageReason` gives the words when it cannot.

## Empty window (0.5.1)

The panel never stays on screen with nothing in it. `offersRows(activity)` (`cast-core.mjs`) says whether a use gives the panel anything (attack, damage, heal, or a save with damage). A use that does not (template-only, utility) closes the window at `dnd5e.preCreateMeasuredTemplate` or when `dnd5e.postUseActivity` arrives; a minimized-for-template window is restored when the use stalls or is cancelled; a session with no markup closes the window; the auto-close timer is stopped whenever the window closes or is reused. The Effects to apply tray opens only for pending rows.

## Save ends and automatic failure (0.5.0)

`save-ends-core.mjs` (pure: due prompts via the shared `effectDue`, `saveEndsFor`/`saveEndsProblems`, `saveOutcome`, `autoFailSave`; request check) and `save-ends.mjs` (`preUpdateCombat`/`updateCombat` pair, the prompt, the end request, `dnd5e.preRollSavingThrowV2`). World setting `failAutomatically` (off). Socket request `end-save-effect` names a save message id and an effect uuid only.

## Multiattack (0.3.0)

`multiattack-core.mjs` (pure: the options, the run, the sequence, the footer), `multiattack-view.mjs` (markup), `multiattack.mjs` (the flow). A Multiattack feature with a valid `flags.ashen-gate-battle-sim.multiattack` (contract `ag-combat-data/1`, `ag-rules-contracts.mjs` / `ag-rules-multiattack.mjs`, used unedited) opens the panel on `dnd5e.postUseActivity`; a usage config carrying `agPanel` never does. The creature's own attacks are its Items with an attack activity; the flag names them by Item name. Each attack calls `Activity#use` once on the player's click (the only call site in the module), and the attack roll that dnd5e then starts opens as the normal attack surface linked to the run.

## Public API (`game.modules.get('ashen-gate-combat-rolls').api`)

`{version, contract: 'ag-combat-rolls/0.1', open, openHistory, openOptions}`. `open` and `openHistory` open the History window; `openOptions` opens the options window. The module has no Player Access contract: the panel is hook-driven and the History is each client's own, so there is no launcher window to gate.

## Dock

Registers one `ag-dock/1` entry, `combat-rolls` ("Combat Rolls", group Run, shown to the GM and to players, not gated by Player Access), which opens the History. Nothing changes when the Dock is absent.

## Flags it reads (content contracts)

The panel reads these from **both** namespaces, `flags.ashen-gate-combat-rolls.*` first and the older `flags.ashen-gate-utilities.*` as well, so existing content keeps working. Nothing is migrated or rewritten, and it writes only in its own namespace.

- `grantsAttack` on an effect that sits on a target: `{mode: "advantage" | "disadvantage", scope: "all" | "melee" | "ranged", consume: true | false}` (see Roll modes below).
- `oncePerTurn` on an item or effect (`true` or `{label, dice}`), and the Actor's own "Used this turn" markers under the same key.
- `bonusDie`, `die` (on an effect) and `bonusDice.<id>` (on an Actor) for the bonus-die chips.

## The `agPanel` marker

A roll config, usage config, dialog config or message config that carries `agPanel` is never taken over by the panel (the Battle Sim sets it on every roll with `configure: false`). The panel's own sessions use the same marker to follow their own damage roll. This contract is unchanged.

## Socket messages

Channel `module.ashen-gate-combat-rolls`, addressed with `recipients` as in Utilities 0.44.2. `reveal-ac`: a player's request to the active GM client to reveal a target's AC after a hit (`{messageId, targetUuid}`; the GM client checks the author, the target and the hit in the attack message). `consume-grant`: a player's request to the active GM clients to end a one-time effect (Guiding Bolt) on a creature they do not own; the sender must be the claimed user and the checks are in `verifyConsume`. `receipt`: the answer, to the requesting user only, accepted only from a GM. `history-entry`: a player's finished action summary, to the active GM clients only, kept only when a GM has "Show everyone's rolls to me" on and the sender is a non-GM.

## Shared rules files

`ag-rules-conditions.mjs`, `ag-rules-contracts.mjs`, `ag-rules-multiattack.mjs` and `tests/ag-rules.test.mjs` are byte-identical copies of the pure rules also carried by Battle Sim (`scripts/check.mjs` fails if a copy drifts or mentions a Foundry global). They are present for later steps; the panel's own condition tables are not yet rewired to them.

## Install

Foundry or The Forge: **Add-on Modules → Install Module → Manifest URL**: `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-combat-rolls/module.json`. Then enable it in the world's **Manage Modules**.

## Cast step (0.43.0)

Step 1 of the panel for a use that has something to choose. dnd5e 6.0.6 `Activity#use` fires `dnd5e.preUseActivity(activity, usageConfig, dialogConfig, messageConfig)` and then awaits `dialogConfig.applicationClass.create(activity, usageConfig, dialogConfig.options)` when `dialogConfig.configure && activity._requiresConfigurationDialog(usageConfig)`. When `applicationClass` is dnd5e's own `ActivityUsageDialog`, the panel replaces it with a stand-in whose static `create` shows the step, merges the choices into the same `usageConfig` (as `ActivityUsageDialog` does) and resolves; a rejection cancels the use. dnd5e then scales, consumes, begins concentration, posts the card and places the template. Files: `cast-core.mjs` (pure decisions and patches), `cast-dnd5e.mjs` (reads the live activity; throws `CastUnsupported` for anything unexpected, which falls back to dnd5e's window), `cast-view.mjs` (markup).

- **Mirrors `ActivityUsageDialog`:** the slot options (same filters and the dnd5e `DND5E.SpellLevel<Type>` wording), the scaling value, concentration (begin, end, `DND5E.CONCENTRATION.Limit.*`), consumption (action, spell slot, each target through `ConsumptionTargetData#getConsumptionLabels`) and the template tick, honouring the dialog's `display` option. A slot choice sets `scaling` to the slot level minus the spell level, as `_prepareSubmitData` does.
- **Upcast rows:** `Item#scaledClone(0)` and `scaledClone(n)`, then `Activity#getDamageConfig()` formulas and the prepared `labels.range`, `labels.target`, `labels.duration`, compared. Nothing is derived from descriptions.
- **Bypass:** `dialogConfig.configure === false`, a truthy `agPanel` on the usage, dialog or message config (the Battle Sim), `usageConfig.cause` (a linked activity), activity types `cast` and `forward`, a non-default dialog class.
- **After Cast:** the window waits (`using`). `dnd5e.postActivityConsumption` stops a 6 s stall timer; `dnd5e.postUseActivity` either finishes the window (no roll follows) or waits 2.5 s for the roll dnd5e starts (`attack`, `heal`, `damage` activities), which adopts the window and shows the Cast summary under the header. A use dnd5e refuses shows "NOT FINISHED" with a Close button.
- **Setting:** `attackPanelCastStep` (client, default on).
- **Template (0.44.1):** `dnd5e.preCreateMeasuredTemplate` (fired by `TemplatePlacement.fromActivity` before the player is asked to place; `_finalizeUsage` awaits it) minimizes the window with `ApplicationV2#minimize()` when it is waiting in the Cast step's `using` state for the same activity and was not already minimized; `dnd5e.postUseActivity`, which fires after placement ends however it ends, a new use, or showing a new step calls `maximize()`, only if it is still minimized. Placement is not touched.
- **Roll damage (0.44.0):** the finished card of a `save` activity with damage parts has a button that calls `rollDamage({}, {}, {data: {system: {origin: <usage message id>}}})` on the activity dnd5e passed to `dnd5e.postUseActivity` (the scaled one); the damage session adopts the window. `Activity#use` is not called.
- **History link (0.44.0):** `postUseActivity` creates the single history entry of the use (`kind` is the activity type, or `cast`; fields `cast` {slot, concentration, costs, template, spell} and a local `link` {origin message id, activity key of actor|item|activity ids}). The concentration line comes from dnd5e's final usage config (`concentration.begin`, and `.end` for the effect it ended): "Began concentration on <item>" or "Ended concentration on <effect>". A later roll finds it with `findCastEntry` (origin message id when both sides have one, otherwise same activity key, same user, no effect yet, at most 15 minutes old; the exact message id link has no time limit) and updates it in place; with no match it creates its own entry. `toPublic` drops `link`.

## Combat Rolls panel (0.40.0, extras 0.41.0, roll modes 0.41.1, healing and history 0.42.0)

One small window replaces dnd5e's attack roll window and the separate damage window for item and activity attacks (`Activity#rollAttack`, then `Activity#rollDamage`). It opens by itself when you use a weapon or attack spell; it is not a launcher. Steps: **Attack** (formula, Situational bonus, Roll Mode, Advantage / Normal / Disadvantage, Triple advantage, ability / attack mode / ammunition / mastery where the item offers them, Effects contributing), **Result** (d20s, total, targets hit or miss, natural 20 / 1, critical), **Damage** (formulas, Situational bonus, damage type choice, Critical hit, Effects contributing, Roll damage). Settings, per user on this browser: **Use the Combat Rolls panel** (default on; client setting key `attackPanelEnabled`), **Auto-advance** (default on; the panel also has the toggle), Roll Mode, and the panel position (client settings `attackPanelEnabled`, `attackPanelAutoAdvance`, `attackPanelRollMode`, `attackPanelPosition`; the first two are in Rolls, Combat Rolls panel). **Use dnd5e's dialogs** (window menu) hands one roll back to dnd5e. Esc closes without rolling.

How it hooks dnd5e 6.0.6: `dnd5e.preRollAttackV2` and `dnd5e.preRollDamageV2` set `dialog.applicationClass` to a stand-in whose static `configure(config, dialog, message)` shows the panel and resolves with the rolls, exactly the contract of `RollConfigurationDialog.configure`. dnd5e then evaluates and posts the chat message itself; `dnd5e.postRollAttack` advances the panel to the result. The panel never calls `Activity#use`, so uses and resources are consumed once. It leaves alone a roll whose dialog class is not dnd5e's own, whose `dialog.configure` is `false`, or whose activity is not one the panel covers (see *Healing, save spells and damage-only activities*). Any missing API or error falls back to dnd5e's dialog and logs one console warning.

**Option registry** (`scripts/attack-panel-core.mjs`, `registerOptionToggle`). Each option is a pure object, so a new one is one registration:

| Field | Meaning |
|---|---|
| `id`, `label` | unique id and the checkbox text (the heading for a non-toggle option) |
| `step` | `'attack'`, `'damage'`, `'result'` or `'both'` (attack and damage) |
| `kind` | `'toggle'` (default, checkbox, needs `apply`), `'select'` (fields), `'note'` (lines), `'action'` (buttons) |
| `group` | the Panel options switch that hides it (`bonusDice`, `cover`, `oncePerTurn`, `versatile`, `reroll`, `reminders`) |
| `order` | number, default 100; lower first. `always: true` also calls `apply(ctx, process, false)` when the toggle is off |
| `detect(ctx)` | `false` hides it; `true` or a metadata object shows it (`option.detail`). `{variants: [{key, label, ...}]}` shows one toggle per variant, ids `<id>:<key>`. `ctx` = `{actor, item, activity, targets, step, mode, defaults, crit, allowCritical, adv, form, config, attack, rerollState, hidden, memory, facts(), env}`; read the actor, never write. A throwing `detect` hides the option and logs one console warning |
| `initial(ctx)` | optional; `boolean` or `{checked, reason, hints}` |
| `apply(ctx, process, on)` | changes a clone of the process config before the rolls are built (`process.rolls[i].parts / data / options`); called only when on (or always, see `always`); a disabled toggle never applies |
| `text(ctx)` / `hint` | optional line under the checkbox |
| `fields(ctx)`, `lines(ctx)`, `actions(ctx)`, `run(ctx, id)` | optional selects or text fields (values in `ctx.form.fields`), note lines, buttons with an optional `confirm: {title, body, yes}`, and the button's work (it reaches Foundry only through `ctx.env`) |
| `remember` | optional; keep the checked state per user |

Shipped: `tripleAdvantage` (attack; sets dnd5e's `elvenAccuracy` roll option, which adds the `adv2` modifier: 3d20 keep highest) and `critical` (damage). Added in 0.41.0 in `scripts/panel-extras-core.mjs` (pure, tested) with the Foundry side in `scripts/panel-extras.mjs`:

- **Bonus dice** (bonus-die chips; `bonusDiceAttack`, `bonusDiceDamage`). A chip shows only for a live effect (by name, or the flag `flags.ashen-gate-utilities.bonusDie`) or the actor flag `bonusDice.<id>`, and never when the effect's own changes already add the bonus to that roll (`system.rolls.attack.bonus`, `system.bonuses.*.attack` / `.damage` and the like), so nothing is counted twice. Attack: Bless (+1d4), Bane (-1d4), Bardic Inspiration (die from a flag, the effect name, a change value, or the bard's level through the effect's origin: d6 / d8 / d10 / d12 at levels 1 / 5 / 10 / 15; otherwise a "Bonus die" chip with a size select, remembered per character). Guidance is in the table for checks only and never shows on attack or damage. Damage: Hex (1d6 necrotic), Hunter's Mark (1d6 force), Divine Favor (1d4 radiant), each added as its own damage roll. Bardic Inspiration's effect is disabled once, after dnd5e has rolled.
- **Cover** (`coverOverride`, `coverLine`). dnd5e 6.0.6 already adds a cover status to the actor's AC (`system.attributes.ac.cover`) and stores that AC on the chat target (null for total cover). The panel takes the token's bonus out and puts the chosen cover in, for the hit test only.
- **Once-per-turn riders** (`oncePerTurn`). A small table (`RIDERS`: Sneak Attack, Colossus Slayer, Divine Fury) by identifier or name, or the flag `flags.ashen-gate-utilities.oncePerTurn` on an item or effect (`true` or `{label, dice}`). Dice come from the feature's first damage part (a `@scale...` value is resolved); if they cannot be read the toggle shows a Dice field. The marker is the actor flag `flags.ashen-gate-utilities.oncePerTurn.<key>`, set after the damage roll is posted with the toggle on, shown as **Used this turn** (disabled) with a **Reset** button, and cleared by the active GM client on `updateCombat` when that actor's combatant's turn begins and on `deleteCombat`. A marker set outside combat stays until Reset or the next combat round.
- **Versatile grip** (`versatile`). Two-handed switches the damage step to `attackMode: 'twoHanded'` by asking `Activity#getDamageConfig` again (dnd5e's `_processDamagePart` swaps in `damage.versatile`); pre-selected from the roll's attack mode.
- **Reroll** (`reroll`, Result step). Heroic Inspiration (`system.attributes.inspiration`, confirmation "Spend Heroic Inspiration and reroll?", you keep the new roll) and Lucky (a feat with uses; the higher roll is kept). The same attack is rolled again with `CONFIG.Dice.D20Roll` and posted with `buildPost`, flagged `flags.ashen-gate-utilities.reroll`; `Activity#rollAttack` is not called, so ammunition is not used again. The source is spent after the post, once; a failure spends nothing. Halfling Lucky is already in dnd5e's d20 (`r1=1`), so it is a note, not a button.
- **Reminders** (`reminders`). Long range, a hostile creature within 5 feet of a ranged attack, Prone, Invisible or Hiding creatures, and weapon mastery text. Wording is "Reminder: ..."; nothing is applied. Token reads are feature-detected and a missing one only drops that line.

Result and damage readout (0.41.0): header image, banner, big d20 faces and total, per-target rows; AC is shown on a hit only (GM setting `attackPanelShowAcOnMiss` adds misses on the GM's own client). Settings, per user on this browser (client): `attackPanelHiddenOptions` (the Panel options switches in the Combat Rolls options) and `attackPanelBonusDice` (remembered die sizes).

### Roll modes from the target and conditions (0.41.1)

The panel computes the pre-selected Advantage / Normal / Disadvantage from every detectable source and shows a **Why** list (`scripts/roll-grants-core.mjs`, pure and tested). **All tables are in one file, `scripts/roll-grants-table.mjs`**; add a row there (ids are permanent). dnd5e 6.0.6 reads nothing from the target when it rolls an attack (`Activity#rollAttack` uses only the attacker's `system.rolls.attack` and ability fields through `D20RollModificationField`), and `CONFIG.DND5E.conditionEffects.attackDisadvantage` is defined but never read, so these are the panel's job.

- **Rule (2024).** Any advantage and any disadvantage cancel to Normal regardless of counts; otherwise the single side present wins. dnd5e's own advantage or disadvantage (read from the roll config, never recomputed) counts as a source, so nothing is counted twice. Several targets: dnd5e makes one roll, so only a source that every target has is applied; the others are noted.
- **Sources.** `TARGET_EFFECT_GRANTS` (Guiding Bolt, consumed by the next attack; Faerie Fire, whose 2024 effect is named "Outlined"), `TARGET_CONDITION_GRANTS` (Blinded, Paralyzed, Petrified (0.42.0), Stunned, Unconscious, Restrained: advantage; Prone: advantage within 5 feet, else disadvantage, by distance when known, else melee or ranged; Invisible: disadvantage), `ATTACKER_CONDITION_GRANTS` (Poisoned, Blinded, Restrained, Prone: disadvantage; Invisible: advantage), `SITUATION_GRANTS` (long range; a hostile creature within 5 feet of a ranged attacker, only when the distance can be read). Matching is by effect name (case-insensitive), `identifier` and status id. Frightened is not applied (line of sight is unknown) and stays a reminder; Exhaustion is a d20 penalty dnd5e applies.
- **Declare a source in the data.** Put this flag on an effect that sits on the target (for example in the content pack): `flags.ashen-gate-utilities.grantsAttack = {mode: "advantage" | "disadvantage", scope: "all" | "melee" | "ranged", consume: true | false}` (`scope` defaults to `all`, `consume` to `false`). An invalid flag is ignored. `consume: true` ends the effect with the first attack roll made against its holder.
- **Ending a one-time effect.** After the attack the effect is deleted: directly by a GM or the actor's owner, otherwise by a socket request (`consume-grant`) to the active GM client, which checks that the sender authored an attack message that targets the effect's holder and that the effect is a consumed grant. No GM: the panel says to remove it by hand. The roll is never blocked.
- **Setting.** `attackPanelAutoMode` (client, default on): Combat Rolls options, "Auto-detect advantage and disadvantage". Off: only dnd5e's own choice.

### Healing, save spells and damage-only activities (0.42.0)

The same panel now carries every roll of **Activity#rollDamage** that has no attack roll. dnd5e 6.0.6 (`module/documents/activity/`) has no separate healing roll: `HealActivity#rollDamage` (`heal.mjs`) only sets the message `type: "healing"`, `SaveActivity#rollDamage` (`save.mjs`) only adds `system.onSave`, and both call the shared `Activity#rollDamage` (`mixin.mjs`), which builds the process with `getDamageConfig` (`module/data/activity/heal-data.mjs`, `damage-data.mjs`, `save-data.mjs`, `base-activity.mjs`), sets `hookNames: ["damage"]` and `subject`, and calls `CONFIG.Dice.DamageRoll.build`. `BasicRoll.buildConfigure` (`module/dice/basic-roll.mjs`) then fires `dnd5e.preRollDamageV2(config, dialog, message)` and asks `dialog.applicationClass.configure(config, dialog, message)`. The panel reuses the 0.40.0 mechanism unchanged: in `dnd5e.preRollDamageV2` it sets `dialog.applicationClass` to its stand-in when the activity is `attack`, `heal`, `save` or `damage` (`scripts/activity-kinds-core.mjs`: `activityKind`, `rollableConfig`), the dialog class is dnd5e's own `DamageRollConfigurationDialog` (or none) and `dialog.configure` is not `false`. For heal, save and damage activities it also requires `config.rolls` to hold at least one roll: `HealActivity#getDamageConfig` returns `rolls: []` without a healing formula, so nothing-to-roll never opens the panel. Activities of any other type (cast, utility, summon, enchant, forward, check, order, teleport, transform) are never touched.

- **Healing** (also reached by `HealActivity#_triggerSubsequentActions` after use, the chat card's Heal button `rollHealing`, and macros calling `rollDamage`): step 1 shows the formula, Situational Bonus per part, Roll Mode and a type choice where `roll.options.types` offers one; healing sets `critical.allow: false`, so there is no Critical Hit tick. Step 2 is the big Healing total, the breakdown and the target names from `message.data.system.targets` (descriptors dnd5e captured; names only).
- **Save and damage activities:** step 1 as above with Critical Hit when `critical.allow` is true. A save activity shows `activity.save.dc.value`, the ability names from `activity.save.ability` and `damage.onSave` as a line above. Target saves stay on dnd5e's chat card (`SaveActivity.#rollSave`); the panel does not touch them.
- Bonus-die chips, cover, once-per-turn riders, grip, reroll and reminders are attack options and do not show on these activities: an option shows only for the activity types in its `activities` field (default `['attack']`; `critical` lists all four). `ctx.type` is `'attack' | 'heal' | 'save' | 'damage'`.
- Consumption: the panel never calls `Activity#use`, so uses, slots and ammunition are consumed once, by dnd5e, in the use step.

### History (0.42.0)

`scripts/action-history-core.mjs` (pure, tested) and `scripts/action-history.mjs` (storage, window, socket). A **History** icon button (`aria-label="History"`, `data-tooltip`) in the panel header, and **Open history…** in the Combat Rolls options, open a read-only window of the last **25** actions (`HISTORY_MAX`), newest first, one card each. A session has one entry id: the entry is created when the attack (or the heal, save or damage roll) finishes and updated in place when the damage or healing follows or a reroll is made. An entry holds only: item name and image, actor name, target names (with Hit or Miss for an attack), the d20 faces with kept or not and the total (both rolls after a reroll), the outcome (`crit`, `fumble`, `hit`, `miss`, `mixed`, `unknown`), the save DC line, and the damage or healing total with its parts and type labels. It never holds an AC. The same entry builder is used for the local list and for the summary sent to the GM, and `normalizeEntry` drops every other field.

- **Storage:** client setting `actionHistory` (an array), per user and browser, capped at 25, newest first. Stored data that is not an array, or items that are not valid entries, are ignored (an empty list is shown); duplicate ids are dropped. **Clear history** (labelled confirmation "Clear history?" / "Clear history") empties it.
- **GM: Show everyone's rolls to me** (client setting `actionHistoryShowAll`, default off, GM only). The design: a non-GM client sends each finished summary over the module socket as `{type: 'history-entry', entry}` with the Foundry socket option `recipients` set to the active GM user ids, so other players' clients are not addressed; the GM client keeps it only if its own switch is on (`acceptRemote`), takes who sent it from the socket sender (never from the payload), re-sanitises it and ignores it otherwise. There is no reply and nothing in the world changes. With the switch off a GM's history is their own rolls only, and what was kept from others is hidden.
- **Cards** use list semantics (`<ul aria-label>`, one `<li>` per action), a `<time>` element with the clock time as its title, no live region, and kit classes. Re-rendering keeps the scroll position and focus.
- The settings `actionHistory` and `actionHistoryShowAll` are registered in `registerHistorySettings`; the panel's own settings are unchanged.
