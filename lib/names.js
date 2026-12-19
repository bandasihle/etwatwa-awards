// Capital letters for names typed in lower case, without touching names that already have their own capitals.
const SMALL = new Set(['of', 'the', 'and', 'for', 'in', 'on', 'at', 'a', 'an', 'to', 'by', 'with', 'de', 'la', 'wa', 'ka', 'le', 'ba']);
const KEEP_UPPER = new Set(['DJ', 'MC', 'NGO', 'NPO', 'TV', 'FC', 'SA', 'RSA', 'CEO', 'HB', 'BB', 'YKTV', 'II', 'III', 'IV', 'PTY', 'LTD', 'ZA', 'ETM']);

// Capitalise a word only when it has no capitals of its own: names like eLiMnandi, McDonald or YKTV are left alone.
function fixWord(w, first) {
  if (!w || /[0-9@/:]|\.[a-z]/i.test(w) && !/^[a-z]\.$/i.test(w)) return w; // handles, links, numbers
  const core = w.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
  if (!core) return w;
  if (KEEP_UPPER.has(core.toUpperCase()) && core.length <= 4 && (core === core.toUpperCase() || core === core.toLowerCase())) return w.replace(core, core.toUpperCase());
  if (core !== core.toLowerCase()) return w; // already has capitals: trust it
  if (!first && SMALL.has(core)) return w;
  // Capitalise after the leading punctuation and after hyphens/apostrophes-at-start ("u'star" -> "U'star", "bafo-chiko" -> "Bafo-Chiko").
  return w.replace(/[a-z]/, (c) => c.toUpperCase()).replace(/-([a-z])/g, (_, c) => `-${c.toUpperCase()}`);
}

export function tidyName(name) {
  const s = String(name).replace(/\s+/g, ' ').trim();
  let first = true;
  return s.split(' ').map((w) => {
    const out = fixWord(w, first);
    first = /[(:\-–]$/.test(w);
    return out;
  }).join(' ');
}

