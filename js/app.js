/* ---------- Starts the page: tabs, sign-in, and the live data from Firestore ---------- */
import { GROUP } from './config.js';
import { $, isDate } from './util.js';
import { state } from './state.js';
import { auth, db, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged,
  collection, doc, query, where, onSnapshot, getDoc, setDoc, itemsCol, memberRef, cleanItem } from './firebase.js';
import { render, setStatus, cancelEdit, checkOldItems, clearOld } from './calendar.js';
import { renderSchedule } from './schedule.js';
import { connect as connectGrades, disconnect as disconnectGrades } from './grades.js';

  /* Tabs: the address shows #assignments, #schedule or #grades, so each can be bookmarked */
  const TABS = ['assignments', 'schedule', 'grades'];
  let last = 'assignments';
  try { const t = localStorage.getItem('calendar-tab'); if (TABS.includes(t)) last = t; } catch (e) {}
  function show(name) {
    TABS.forEach((t) => {
      document.getElementById('tab-' + t).hidden = t !== name;
      document.getElementById('tabbtn-' + t).setAttribute('aria-selected', String(t === name));
    });
    try { localStorage.setItem('calendar-tab', name); } catch (e) {}
  }
  function route() {
    const h = location.hash.slice(1);
    show(TABS.includes(h) ? h : last);
  }
  window.addEventListener('hashchange', route);
  route();

let sharedMap = new Map(); // shared items, from one live query
let mineMap = new Map();   // my own items (shared and private), from another
let unsubs = [];           // functions that stop the live queries

function mergeItems() {
  const all = new Map(sharedMap);
  mineMap.forEach((v, k) => all.set(k, v));
  state.items = Array.from(all.values()).filter((i) => isDate(i.date) && i.name);
  render();
}

/* ---------- Sign in, membership check, live data ---------- */
function showGate(msg, signedIn) {
  $('appShell').hidden = true;
  $('migrate').hidden = true;
  $('gate').hidden = false;
  $('gateMsg').textContent = msg;
  $('signIn').hidden = !!signedIn;
  $('gateSignOut').hidden = !signedIn;
}
function stopListening() {
  unsubs.forEach((u) => u());
  unsubs = [];
  sharedMap = new Map();
  mineMap = new Map();
  state.members = [];
  clearOld();
  state.items = [];
  disconnectGrades();
}
function firstName(user) {
  const full = (user.displayName || (user.email || 'Someone').split('@')[0]).trim();
  return full.split(/\s+/)[0].slice(0, 60);
}

$('signIn').addEventListener('click', async () => {
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (e) {
    $('gateMsg').textContent = 'Sign-in failed (' + (e.code || e.message) + ').';
  }
});
$('signOut').addEventListener('click', () => signOut(auth));
$('gateSignOut').addEventListener('click', () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
  stopListening();
  cancelEdit();
  if (!user) {
    state.me = null;
    showGate('Sign in with Google to see the group calendar.', false);
    return;
  }
  state.me = user.uid;
  state.myName = firstName(user);
  showGate('Checking the group list…', true);

  // Writing your name to the member list doubles as the membership check:
  // the security rules only allow it if your email is on the group list.
  try {
    await setDoc(memberRef(user.uid), { name: state.myName });
  } catch (e) {
    if (state.me !== user.uid) return;
    if (e.code === 'permission-denied') {
      showGate('Your Google account (' + user.email + ') is not on the group list yet. ' +
        'Ask Michael to add it, then reload this page.', true);
    } else {
      showGate('Could not reach the calendar (' + (e.code || e.message) + '). Check your connection and reload.', true);
    }
    return;
  }
  if (state.me !== user.uid) return; // signed out while we were checking

  $('who').textContent = 'Signed in as ' + state.myName + ' (' + user.email + ')';
  $('gate').hidden = true;
  $('appShell').hidden = false;

  const onErr = (err) => setStatus('Could not load: ' + (err.code || err.message));
  // Two live queries, because the rules only let you read shared items plus your own
  unsubs.push(onSnapshot(query(itemsCol(), where('shared', '==', true)), (snap) => {
    sharedMap = new Map(snap.docs.map((d) => [d.id, cleanItem(d.id, d.data())]));
    mergeItems();
  }, onErr));
  unsubs.push(onSnapshot(query(itemsCol(), where('by', '==', user.uid)), (snap) => {
    mineMap = new Map(snap.docs.map((d) => [d.id, cleanItem(d.id, d.data())]));
    mergeItems();
  }, onErr));
  unsubs.push(onSnapshot(collection(db, 'groups', GROUP, 'members'), (snap) => {
    state.members = snap.docs
      .map((d) => ({ id: d.id, name: String((d.data() || {}).name || 'Someone') }))
      .sort((a, b) => a.name.localeCompare(b.name));
    render();
  }, onErr));
  checkOldItems(user.uid);

  // Grades are private: users/{uid}/private/grades, which only that person can read or change
  const gradesRef = doc(db, 'users', user.uid, 'private', 'grades');
  connectGrades(user.uid,
    async () => { const snap = await getDoc(gradesRef); return snap.exists() ? snap.data() : null; },
    (data) => setDoc(gradesRef, data));
});

renderSchedule();
$('date').value = state.sel;
render();
