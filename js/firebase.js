
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js";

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

// Chave de site do reCAPTCHA Enterprise (é pública).
// Enquanto estiver vazia, o App Check fica desligado.
const chaveAppCheck = "6LfAjkcuAAAAAC05eE00qmO3_1u2SumP_ZV2Ap5U";

if (chaveAppCheck) {
  // Teste local: o console mostra um token para cadastrar no Firebase.
  if (["localhost", "127.0.0.1"].includes(location.hostname)) {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  }

  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(chaveAppCheck),
    isTokenAutoRefreshEnabled: true
  });
}

const auth = getAuth(app);
const db = getFirestore(app);

export { app, auth, db };
