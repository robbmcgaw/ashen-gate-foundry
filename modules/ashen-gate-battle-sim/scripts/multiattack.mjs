/**
 * Re-exports the multiattack contract and option generation, which now live in the shared files ag-rules-contracts.mjs and
 * ag-rules-multiattack.mjs. Kept so existing imports (and the tests) keep working.
 */
export {validEntry, validMultiattack, MAX_ENTRY_ALTERNATIVES, MAX_VARIANTS} from './ag-rules-contracts.mjs';
export {combinations, expandMultiattack} from './ag-rules-multiattack.mjs';
