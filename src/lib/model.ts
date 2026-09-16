/**
 * Locked for the demo. Visitors cannot pick a model.
 *
 * Kira Mini 1.0 is the one model on Kira's free tier that a key with no wallet
 * balance can actually reach — the other free-flagged ids answer "reserved for
 * Pro members". It is a reasoning model, so it spends output tokens thinking
 * before it emits a tool call; leave the output budgets where they are.
 */
export const LOCKED_KIRA_MODEL = "kira-mini-1.0";

/** The same model in prose, so interface copy cannot drift from the id. */
export const LOCKED_KIRA_LABEL = "Kira Mini 1.0";
