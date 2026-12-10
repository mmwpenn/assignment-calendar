/* What the page knows right now, shared by the Assignments and Schedule tabs */
import { ymd } from './util.js';

export const now = new Date();
export const todayStr = ymd(now);
export const state = {
  items: [],                                          // assignments you can see
  view: new Date(now.getFullYear(), now.getMonth(), 1), // month on screen
  sel: todayStr,                                      // selected day
  me: null,          // signed-in user's id
  myName: '',        // their first name, shown to the group
  members: []        // [{ id, name }] everyone who has signed in
};

export const visible = (i) => i.shared || i.by === state.me;
export const isDone = (i) => !!i.doneBy[state.me];
export function memberName(id, fallback) {
  const m = state.members.find((x) => x.id === id);
  return m ? m.name : (fallback || 'Someone');
}
