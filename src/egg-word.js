// The secret search word that opens River's Block Dungeon (/egg/). Change it here: this is the
// only place it lives. Matching ignores capitals and spaces, so "Slime Man" works too.
export const EGG_WORD = 'slimeman';

export const isEggWord = (q) => String(q || '').toLowerCase().replace(/\s+/g, '') === EGG_WORD;
