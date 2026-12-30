// Text command prefixes per server. Kept in memory to keep the example short;
// use your database when you run more than one worker.
const defaults = (process.env.PREFIX ?? '!').split(',').map((p) => p.trim());
const custom = new Map();
/**
 * nescord calls this with each message, so prefixes can depend on the server,
 * the channel or the member. Return '' in the list to allow no prefix at all.
 * @param {{ guildId?: string | null }} message
 */
const prefixesFor = (message) => custom.get(message.guildId ?? '') ?? defaults;
/** @param {string} guildId @param {string[]} prefixes */
const setPrefixes = (guildId, prefixes) => custom.set(guildId, prefixes);
/** @param {string} guildId */
const resetPrefixes = (guildId) => custom.delete(guildId);

module.exports = { prefixesFor, setPrefixes, resetPrefixes };
