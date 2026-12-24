// Ids for new things in a show (cues, lights, widgets...): a prefix, the time, a counter
let seq = 0;
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`;
