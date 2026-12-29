// Shares the to-do list between computers, using Google sign-in and a Firebase database.

// STEP 1: replace these lines with the firebaseConfig that Firebase gives you.
const firebaseConfig = {
  apiKey: "AIzaSyCw9vADM8eAiDBHyfALQNHTDsB_Kc8wbPU",
  authDomain: "dashboard-b5c20.firebaseapp.com",
  projectId: "dashboard-b5c20",
  storageBucket: "dashboard-b5c20.firebasestorage.app",
  messagingSenderId: "1018464397700",
  appId: "1:1018464397700:web:fb6c161710fd81568a95d1",
  measurementId: "G-544VR6L8G3"
};

const FB = 'https://www.gstatic.com/firebasejs/13.5.1/';

// The dashboard keeps its tasks in this browser under 'dash.tasks'.
const read = key => { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } };
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The small button beside Settings
const button = document.createElement('button');
button.style.cssText = 'position:fixed;right:6.5rem;bottom:.8rem;color:var(--mute)';
const say = (text, detail = '') => { button.textContent = text; button.title = detail; };
document.body.append(button);

// Combine two lists. 'base' is the list as of the last sync, which shows
// what each computer added, ticked or deleted since then.
function merge(base, mine, theirs) {
  const index = list => {
    const seen = {}, map = new Map();
    for (const { text, done } of list) {
      seen[text] = (seen[text] || 0) + 1;            // tells apart two tasks with the same words
      map.set(text + '\n' + seen[text], { text, done: !!done });
    }
    return map;
  };
  const b = index(base), m = index(mine), t = index(theirs), out = [];
  for (const [key, task] of t) {
    if (b.has(key) && !m.has(key)) continue;         // deleted here
    const changedHere = m.has(key) && (!b.has(key) ? m.get(key).done : m.get(key).done !== b.get(key).done);
    out.push(changedHere ? m.get(key) : task);
  }
  [...m].forEach(([key, task], i, all) => {          // added or reworded here: keep its place
    if (t.has(key) || b.has(key)) return;
    const after = i ? out.findLastIndex(x => x.text === all[i - 1][1].text) : -1;
    out.splice(i && after < 0 ? out.length : after + 1, 0, task);
  });
  return out;
}

async function start() {
  if (firebaseConfig.apiKey.startsWith('PASTE')) return say('Sync not set up', 'Add your firebaseConfig to sync.js');
  say('Connecting');
  const [{ initializeApp }, auth, db] = await Promise.all(
    ['app', 'auth', 'firestore'].map(name => import(`${FB}firebase-${name}.js`)));
  const app = initializeApp(firebaseConfig), account = auth.getAuth(app), store = db.getFirestore(app);
  let user = null, stop = null, busy = false, again = false, retry;

  async function sync() {
    if (!user) return;
    if (busy) { again = true; return; }
    busy = true;
    const who = user, baseKey = 'dash.synced.' + who.uid, ref = db.doc(store, 'lists', who.uid);
    try {
      do {
        again = false;
        const base = read(baseKey), mine = read('dash.tasks');
        const merged = await db.runTransaction(store, async tx => {
          const snap = await tx.get(ref), theirs = snap.exists() ? snap.data().tasks || [] : [];
          const list = merge(base, mine, theirs);
          if (!same(list, theirs)) tx.set(ref, { tasks: list });
          return list;
        });
        if (user !== who) return;
        const now = read('dash.tasks'), next = merge(mine, now, merged); // keeps anything typed meanwhile
        write(baseKey, merged);
        if (!same(next, now)) {
          write('dash.tasks', next);
          dispatchEvent(new StorageEvent('storage', { key: 'dash.tasks' })); // tells the dashboard to redraw
        }
        if (!same(next, merged)) again = true;
      } while (again);
      say('Synced', 'Signed in as ' + who.email + '. Click to sign out.');
    } catch (error) {
      console.warn('To-do sync:', error);
      if (error.code === 'permission-denied') say('Sync blocked', 'Check the email in your Firestore rules');
      else { say('Sync paused', 'Will try again shortly'); clearTimeout(retry); retry = setTimeout(sync, 30000); }
    } finally { busy = false; }
  }

  auth.onAuthStateChanged(account, person => {
    stop?.(); stop = null; user = person;
    if (!person) return say('Sign in to sync');
    say('Syncing');
    // Runs now, and again whenever the list changes on another computer
    stop = db.onSnapshot(db.doc(store, 'lists', person.uid), sync, sync);
  });

  button.onclick = async () => {
    if (user) { if (confirm('Stop syncing on this computer? Your tasks stay here.')) auth.signOut(account); return; }
    try { await auth.signInWithPopup(account, new auth.GoogleAuthProvider()); }
    catch (error) {
      console.warn('Sign-in:', error);
      const help = {
        'auth/unauthorized-domain': 'Add your github.io address under Authorized domains in Firebase',
        'auth/popup-blocked': 'Allow pop-ups for this page',
        'auth/operation-not-allowed': 'Turn on Google sign-in in Firebase'
      }[error.code];
      if (help) alert(help);
      else if (!/popup-closed|cancelled-popup/.test(error.code)) alert('Sign-in failed: ' + error.code);
    }
  };

  // The dashboard redraws the list after every edit, so watch for that
  new MutationObserver(() => { if (user && !same(read('dash.tasks'), read('dash.synced.' + user.uid))) sync(); })
    .observe(document.getElementById('todo'), { childList: true });
  addEventListener('online', sync);
}

start().catch(error => { console.warn('Sync:', error); say('Sync unavailable', String(error.message || error)); });
