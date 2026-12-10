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
  members: [],       // [{ id, name, role }] sorted by name
  deleted: [],       // assignments in Recently deleted
  hidden: new Set(), // classes you've hidden in My classes (just for you)
  suggestions: []    // suggested changes waiting in this group
};

export const visible = (i) => i.shared || i.by === state.me;
export const isDone = (i) => !!i.doneBy[state.me];
export function memberName(id, fallback) {
  const m = state.members.find((x) => x.id === id);
  return m ? m.name : (fallback || 'Someone');
}
/* The group's classes minus the ones you've hidden */
export const myClasses = () => state.classes.filter((c) => !state.hidden.has(c.id));
export const archived = () => !!(state.group && state.group.archived);
export const isAdmin = () => state.role === 'admin' || state.role === 'owner';
/* Who can change an assignment directly: the person who added it, or an admin */
export const canDecide = (i) => i.by === state.me || isAdmin();
