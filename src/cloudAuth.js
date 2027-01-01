import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  reauthenticateWithPopup,
  deleteUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  facebookProvider,
  OperationType,
  handleFirestoreError,
} from './firebase.js';
import {
  sanitizeProfilePayload,
  sanitizeSavePayload,
  detectProviderId,
} from './cloudSaveMath.js';

let _saveTimer = null;
let _lastSavedSig = '';

export function subscribeAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export function getCurrentUser() {
  return auth.currentUser;
}

export async function signInWithGoogle() {
  const cred = await signInWithPopup(auth, googleProvider);
  await upsertUserProfile(cred.user);
  return cred.user;
}

export async function signInWithFacebook() {
  const cred = await signInWithPopup(auth, facebookProvider);
  await upsertUserProfile(cred.user);
  return cred.user;
}

export async function signOutPlayer() {
  if (_saveTimer) {
    clearTimeout(_saveTimer);
    _saveTimer = null;
  }
  _lastSavedSig = '';
  return signOut(auth);
}

export async function upsertUserProfile(user) {
  if (!user?.uid) return null;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const profile = sanitizeProfilePayload(user);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await setDoc(
        ref,
        {
          displayName: profile.displayName,
          email: profile.email,
          photoURL: profile.photoURL,
          provider: profile.provider,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } else {
      await setDoc(ref, {
        ...profile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudSave(uid) {
  if (!uid) return null;
  const path = `saves/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'saves', uid));
    return snap.exists() ? snap.data() : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudProgressNow(uid, rawData, force = false) {
  if (!uid) return false;
  const clean = sanitizeSavePayload(uid, rawData);
  const sig = JSON.stringify(clean);
  if (!force && sig === _lastSavedSig) return false;

  const path = `saves/${uid}`;
  const ref = doc(db, 'saves', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const { ownerId: _ignoreOwner, ...mutableFields } = clean;
      await setDoc(
        ref,
        {
          ...mutableFields,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } else {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    _lastSavedSig = sig;
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function scheduleCloudSave(getUid, getPayload, onStatus, delayMs = 1500) {
  if (_saveTimer) clearTimeout(_saveTimer);
  _saveTimer = setTimeout(async () => {
    _saveTimer = null;
    const uid = getUid();
    if (!uid) return;
    if (onStatus) onStatus('syncing');
    try {
      await saveCloudProgressNow(uid, getPayload(), false);
      if (onStatus) onStatus('synced');
    } catch {
      if (onStatus) onStatus('error');
    }
  }, Math.max(1000, delayMs));
}

export async function deletePlayerAccountAndData(user) {
  if (!user?.uid) throw new Error('No signed-in account found.');
  const uid = user.uid;

  // Delete Firestore data first while auth session is still active
  try {
    await deleteDoc(doc(db, 'saves', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `saves/${uid}`);
  }
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }

  if (_saveTimer) {
    clearTimeout(_saveTimer);
    _saveTimer = null;
  }
  _lastSavedSig = '';

  try {
    await deleteUser(user);
  } catch (err) {
    if (err?.code === 'auth/requires-recent-login') {
      const providerId = detectProviderId(user);
      const provider = providerId === 'facebook.com' ? facebookProvider : googleProvider;
      await reauthenticateWithPopup(user, provider);
      await deleteUser(user);
      return true;
    }
    throw err;
  }
  return true;
}
