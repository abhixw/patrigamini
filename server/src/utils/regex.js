// Escapes characters that have a special meaning in regular expressions,
// so user input like "a.b" or "(x" is matched literally (prevents regex injection).
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Case-insensitive exact match, e.g. "delhi" matches "Delhi" but not "New Delhi".
const exactMatchInsensitive = (value) => new RegExp(`^${escapeRegex(value.trim())}$`, 'i');

module.exports = { escapeRegex, exactMatchInsensitive };
