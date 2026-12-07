
import { auth } from "./firebase.js";

import {
  signInWithEmailAndPassword,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

// ==========================================
// ELEMENTOS DA TELA
// ==========================================

const formLogin = document.getElementById("formLogin");
const email = document.getElementById("email");
const senha = document.getElementById("senha");

const btnMostrarSenha = document.getElementById("btnMostrarSenha");
const iconeSenha = document.getElementById("iconeSenha");

const mensagemLogin = document.getElementById("mensagemLogin");
const btnEntrar = formLogin.querySelector('button[type="submit"]');

// ==========================================
// VERIFICAR SE JÁ EXISTE SESSÃO
// ==========================================

onAuthStateChanged(auth, (usuario) => {
  if (usuario) {
    window.location.href = "index.html";
  }
});

// ==========================================
// MOSTRAR / OCULTAR SENHA
// ==========================================

btnMostrarSenha.addEventListener("click", () => {
  const senhaVisivel = senha.type === "text";

  senha.type = senhaVisivel ? "password" : "text";

  iconeSenha.classList.toggle("bi-eye", senhaVisivel);
  iconeSenha.classList.toggle("bi-eye-slash", !senhaVisivel);
});

// ==========================================
// MENSAGENS
// ==========================================

function mostrarMensagem(texto, tipo = "danger") {
  mensagemLogin.textContent = texto;
  mensagemLogin.className = `alert alert-${tipo}`;
  mensagemLogin.classList.remove("d-none");
}

// ==========================================
// LOGIN FIREBASE
// ==========================================

formLogin.addEventListener("submit", async (event) => {
  event.preventDefault();

  const emailDigitado = email.value.trim();
  const senhaDigitada = senha.value;

  mensagemLogin.classList.add("d-none");

  if (!emailDigitado || !senhaDigitada) {
    mostrarMensagem("Informe seu e-mail e sua senha.");
    return;
  }

  try {
    btnEntrar.disabled = true;
    btnEntrar.textContent = "Entrando...";

    await signInWithEmailAndPassword(
      auth,
      emailDigitado,
      senhaDigitada
    );

    window.location.href = "index.html";

  } catch (erro) {
    console.error("Erro no login:", erro);

    let mensagem = "Não foi possível realizar o login.";

    if (
      erro.code === "auth/invalid-credential" ||
      erro.code === "auth/wrong-password" ||
      erro.code === "auth/user-not-found"
    ) {
      mensagem = "E-mail ou senha incorretos.";

    } else if (erro.code === "auth/too-many-requests") {
      mensagem = "Muitas tentativas. Tente novamente mais tarde.";

    } else if (erro.code === "auth/network-request-failed") {
      mensagem = "Verifique sua conexão com a internet.";
    }

    mostrarMensagem(mensagem);

    btnEntrar.disabled = false;
    btnEntrar.textContent = "Entrar";
  }
});
