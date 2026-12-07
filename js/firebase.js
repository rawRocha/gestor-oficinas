
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  getAuth
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  getFirestore
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// ==========================================
// CONFIGURAÇÃO DO FIREBASE
// ==========================================

const firebaseConfig = {
  apiKey: "AIzaSyBgJA-bgJyeBHwtJHVIo4eJiXejOs0Y7_0",
  authDomain: "oficina-moto-c6295.firebaseapp.com",
  projectId: "oficina-moto-c6295",
  storageBucket: "oficina-moto-c6295.firebasestorage.app",
  messagingSenderId: "844263504673",
  appId: "1:844263504673:web:5cce31b547592b40479c60"
};

// ==========================================
// INICIALIZAÇÃO
// ==========================================

const app = initializeApp(firebaseConfig);

const auth = getAuth(app);
const db = getFirestore(app);

export { app, auth, db };
