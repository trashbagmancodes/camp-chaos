// CAMP CHAOS — profanity filter shared by the Worker and the browser.
// Leetspeak and stretched letters are normalised before matching so "fuuuck" and "f4ck" are caught.

const LEET = {
  '0': 'o', '1': 'i', '2': 'z', '3': 'e', '4': 'a', '5': 's', '6': 'g', '7': 't', '8': 'b', '9': 'g',
  '@': 'a', '$': 's', '!': 'i', '|': 'i', '+': 't',
};

// Words that are only matched as a whole token, so innocent words like "class" or "hello" stay clean.
const TOKEN_WORDS = [
  'ass', 'arse', 'asshole', 'asshat', 'asswipe', 'bastard', 'bitch', 'bitches', 'bitching', 'blowjob', 'bollocks', 'boner',
  'bullshit', 'clit', 'cock', 'cocks', 'cocksucker', 'crap', 'cum', 'cunt', 'cunts', 'dick', 'dickhead', 'dicks', 'dildo',
  'douche', 'douchebag', 'dyke', 'fag', 'faggot', 'faggots', 'fags', 'fuck', 'fucked', 'fucker', 'fuckers', 'fucking', 'fucks',
  'fuk', 'fukin', 'fuking', 'jackass', 'jerkoff', 'kike', 'milf', 'motherfucker', 'motherfuckers', 'nigga', 'niggas', 'nigger',
  'niggers', 'piss', 'prick', 'pussy', 'pussies', 'retard', 'retarded', 'retards', 'sex', 'shit', 'shits', 'shitty', 'slut',
  'sluts', 'spic', 'stfu', 'tits', 'titty', 'tranny', 'twat', 'twats', 'wank', 'wanker', 'whore', 'whores', 'wtf', 'chink',
  'coon', 'wetback', 'dumbass', 'crappy', 'screwed', 'b1tch', 'basterd', 'phuck', 'sheit',
];

// Unambiguous stems that are also caught inside longer strings ("motherfucking", "bullshitting").
const STRONG_WORDS = [
  'fuck', 'motherfuck', 'shit', 'bitch', 'asshole', 'cunt', 'nigger', 'nigga', 'faggot', 'whore', 'slut', 'dickhead',
  'pussy', 'retard', 'wanker', 'bullshit', 'jackass', 'dumbass', 'douchebag', 'bollocks', 'twat', 'cocksucker',
];

function squeeze(s) { return s.replace(/(.)\1+/g, '$1'); }
function normalizeText(s) {
  let out = '';
  for (const ch of String(s).toLowerCase()) out += Object.hasOwn(LEET, ch) ? LEET[ch] : ch;
  return out.replace(/[^a-z]/g, '');
}

const TOKEN_SET = new Set(TOKEN_WORDS.map(normalizeText));
// Stretched copies ("fuuuck" -> "fuck") only for words of 4+ letters so short words cannot clash with real words.
const STRETCH_SET = new Set(TOKEN_WORDS.map(normalizeText).filter((w) => w.length >= 4).map(squeeze));
const STRONG_SET = [...new Set(STRONG_WORDS.map(normalizeText).map(squeeze))];

// Returns the matched word, or null when the text is clean.
export function findProfanity(text) {
  if (typeof text !== 'string' || !text) return null;
  const raw = text.toLowerCase();
  for (const tok of raw.split(/[^a-z0-9@$!|+]+/)) {
    if (!tok) continue;
    const n = normalizeText(tok);
    if (!n) continue;
    if (TOKEN_SET.has(n)) return n;
    const sq = squeeze(n);
    if (sq.length >= 3 && STRETCH_SET.has(sq)) return sq;
    for (const bad of STRONG_SET) if (sq.includes(bad)) return bad;
  }
  const compact = squeeze(normalizeText(raw));
  for (const bad of STRONG_SET) if (compact.includes(bad)) return bad;
  return null;
}

export function containsProfanity(text) { return !!findProfanity(text); }

// Mask each offending word but keep its first letter, so "fuck" -> "f***".
export function censorText(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/[A-Za-z0-9@$!|+]+/g, (word) => (findProfanity(word) ? word[0] + '*'.repeat(Math.max(1, word.length - 1)) : word));
}
