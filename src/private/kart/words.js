// The text of what the game's page and the controller's share. The controller's page is in the hub's language: it
// gives this the hub's translations (src/i18n.js). Without them, as in the game's own page, it's English.
let hub = null
export const speak = async (i18n, language) => { await i18n.setLanguage(language); hub = i18n }
export const t = (text, values = {}) => hub ? hub.t(text, values) : text.replace(/##.*$/s, '').replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all)
// Marks a table's text for translation; t() shows it.
export const msg = text => text
