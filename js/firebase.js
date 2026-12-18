import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  signOut, onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, serverTimestamp, query, where, onSnapshot, runTransaction, arrayUnion, writeBatch,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// Configuración pública de Firebase (no es secreta; la seguridad está en las reglas de Firestore).
const firebaseConfig = {
  apiKey: "AIzaSyDaC_JBUPBW29yU61HBoLRkQbrGTnJfJ4M",
  authDomain: "pokepagtest.firebaseapp.com",
  projectId: "pokepagtest",
  storageBucket: "pokepagtest.firebasestorage.app",
  messagingSenderId: "946028082855",
  appId: "1:946028082855:web:df9a65a13b9057a6164d82",
};

export const ADMIN_EMAIL = "asier2007.13@gmail.com";
export const ITB_DOMAIN = "@itb.cat";

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

export async function login() {
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") {
      await signInWithRedirect(auth, provider);
    } else if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") {
      throw e;
    }
  }
}
export const logout = () => signOut(auth);
export { onAuthStateChanged, getRedirectResult, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, serverTimestamp, query, where, onSnapshot, runTransaction, arrayUnion, writeBatch };
