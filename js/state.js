/* What the page knows right now, shared by every tab */
const pad = (n) => (n < 10 ? '0' : '') + n;

export const now = new Date();
export const todayStr = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
export const state = {
  items: [],                                          // assignments you can see in this group
  view: new Date(now.getFullYear(), now.getMonth(), 1), // month on screen
  sel: todayStr,                                      // selected day
  me: null,          // signed-in user's id
  myName: '',        // their first name, shown to the group
  email: '',
  user: null,        // users/{uid}: { name, groups:[{id,name}], pending:[{id,name}], last, created }
  gid: null,         // the group on screen
  group: null,       // that group's record
  role: '',          // 'owner', 'admin' or 'member'
  classes: [],       // the group's classes
  members: []        // [{ id, name, role }] sorted by name
};

export const visible = (i) => i.shared || i.by === state.me;
export const isDone = (i) => !!i.doneBy[state.me];
export function memberName(id, fallback) {
  const m = state.members.find((x) => x.id === id);
  return m ? m.name : (fallback || 'Someone');
}
export const isAdmin = () => state.role === 'admin' || state.role === 'owner';
