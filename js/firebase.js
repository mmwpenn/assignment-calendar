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
import { GROUP } from './config.js';

/* The Firebase functions the rest of the site uses, all from the one SDK version above */
export { GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged };
export { collection, doc, query, where, onSnapshot, getDocs, getDoc, setDoc, updateDoc, deleteDoc, deleteField, writeBatch };

/* ---------- Database paths ---------- */
/*
   groups/main/assignments/{id}  one document per assignment
     shared: true  -> every member sees it
     shared: false -> only the person who added it ("by") sees it
     doneBy: { uid: true }  each person's own tick
   groups/main/members/{uid}     { name } written by each person when they sign in */
export const itemsCol = () => collection(db, 'groups', GROUP, 'assignments');
export const itemRef = (id) => doc(db, 'groups', GROUP, 'assignments', id);
export const memberRef = (uid) => doc(db, 'groups', GROUP, 'members', uid);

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
    doneBy
  };
}
