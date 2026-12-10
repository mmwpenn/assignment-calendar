/* ---------- Firebase setup ---------- */
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import { getFirestore, collection, doc, query, where, onSnapshot, getDocs, getDoc,
  setDoc, updateDoc, deleteDoc, deleteField, writeBatch }
  from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { firebaseConfig } from "../firebase-config.js";

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

/* The Firebase functions the rest of the site uses, all from the one SDK version above */
export { GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged };
export { collection, doc, query, where, onSnapshot, getDocs, getDoc, setDoc, updateDoc, deleteDoc, deleteField, writeBatch };

/* ---------- Where everything lives ----------
   groups/{gid}                      name, owner, private, archived, created, classes[], members{uid:{name,role,joined}}, touched
   groups/{gid}/admin/settings       joinCode, approval            (admins only)
   groups/{gid}/assignments/{id}     one per assignment: shared (everyone) or just the person who added it
   groups/{gid}/suggestions/{id}     a suggested change: aid (which assignment), by, byName, at, changes{}, note
   groups/{gid}/requests/{uid}       a request to join, when approval is on (admins and the asker)
   groups/{gid}/joins/{uid}          the code someone joined with (proves they had it)
   joinCodes/{code}                  gid, name, approval: looked up by exact code, never listed
   users/{uid}                       name, groups[{id,name}], pending[{id,name}], last, created, checkedMain
   users/{uid}/grades/{gid}          your marks for one group: only you
   users/{uid}/prefs/{gid}           classes you've hidden in that group: only you
   The member list sits inside the group record, so a page open reads it once instead of once per person. */
export const groupRef = (gid) => doc(db, 'groups', gid);
export const settingsRef = (gid) => doc(db, 'groups', gid, 'admin', 'settings');
export const itemsCol = (gid) => collection(db, 'groups', gid, 'assignments');
export const itemRef = (gid, id) => doc(db, 'groups', gid, 'assignments', id);
export const suggestionsCol = (gid) => collection(db, 'groups', gid, 'suggestions');
export const suggestionRef = (gid, id) => doc(db, 'groups', gid, 'suggestions', id);
export const requestsCol = (gid) => collection(db, 'groups', gid, 'requests');
export const requestRef = (gid, uid) => doc(db, 'groups', gid, 'requests', uid);
export const joinRef = (gid, uid) => doc(db, 'groups', gid, 'joins', uid);
export const joinCodeRef = (code) => doc(db, 'joinCodes', code);
export const userRef = (uid) => doc(db, 'users', uid);
export const gradesRef = (uid, gid) => doc(db, 'users', uid, 'grades', gid);
export const prefsRef = (uid, gid) => doc(db, 'users', uid, 'prefs', gid);
export const joinsCol = (gid) => collection(db, 'groups', gid, 'joins');
/* From before groups: kept only to move old data across */
export const oldGradesRef = (uid) => doc(db, 'users', uid, 'private', 'grades');
export const oldMembersCol = () => collection(db, 'groups', 'main', 'members');
export const oldItemsCol = (uid) => collection(db, 'users', uid, 'assignments');

export function cleanItem(id, d) {
  const doneBy = {};
  if (d.doneBy && typeof d.doneBy === 'object') {
    Object.keys(d.doneBy).forEach((k) => { if (d.doneBy[k]) doneBy[k] = true; });
  }
  return {
    id,
    name: String(d.name || ''),
    cls: String(d.cls || ''),
    date: String(d.date || ''),
    time: /^\d{2}:\d{2}$/.test(d.time || '') ? d.time : '23:59',
    desc: typeof d.desc === 'string' ? d.desc : '',
    link: typeof d.link === 'string' ? d.link : '',
    shared: d.shared === true,
    by: String(d.by || ''),
    byName: String(d.byName || ''),
    doneBy,
    deleted: d.deleted === true,
    deletedAt: +d.deletedAt || 0,
    deletedBy: String(d.deletedBy || '')
  };
}
