
import { auth, db } from "./firebase.js";

import {
  doc,
  getDoc,
  writeBatch,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import {
  createUserWithEmailAndPassword,
  deleteUser
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

// ==========================================
// ELEMENTOS DA PÁGINA
// ==========================================

const carregando = document.getElementById("carregandoAtivacao");
const conteudo = document.getElementById("conteudoAtivacao");
const erroAtivacao = document.getElementById("erroAtivacao");

const form = document.getElementById("formAtivacao");
const mensagem = document.getElementById("mensagemAtivacao");
const botao = document.getElementById("btnAtivarFuncionario");

// ==========================================
// IDENTIFICAR TOKEN
// ==========================================

const parametros = new URLSearchParams(window.location.search);
const token = parametros.get("token");

let dadosConvite = null;
let referenciaConvite = null;

// ==========================================
// MENSAGENS
// ==========================================

function mostrarErro(texto) {
  erroAtivacao.textContent = texto;
  erroAtivacao.classList.remove("d-none");

  carregando.classList.add("d-none");
  conteudo.classList.add("d-none");
}

function mostrarMensagem(texto, tipo) {
  mensagem.textContent = texto;
  mensagem.className = `alert alert-${tipo}`;
}

// ==========================================
// VERIFICAR CONVITE
// ==========================================

async function verificarConvite() {
  try {
    if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
      throw new Error("Convite inválido.");
    }

    referenciaConvite = doc(db, "ativacoesFuncionarios", token);

    const resultado = await getDoc(referenciaConvite);

    if (!resultado.exists()) {
      throw new Error("Este convite não existe ou não é válido.");
    }

    dadosConvite = resultado.data();

    if (dadosConvite.utilizado) {
      throw new Error("Este convite já foi utilizado.");
    }

    if (
      !dadosConvite.expiraEm ||
      dadosConvite.expiraEm.toDate() <= new Date()
    ) {
      throw new Error(
        "Este convite expirou. Solicite um novo à administração da oficina."
      );
    }

    if (!dadosConvite.userId || !dadosConvite.funcionarioId) {
      throw new Error("Os dados do convite estão incompletos.");
    }

    carregando.classList.add("d-none");
    conteudo.classList.remove("d-none");

  } catch (erro) {
    console.error("Erro ao verificar convite:", erro);

    mostrarErro(
      erro.code ? "Não foi possível verificar seu convite. Tente novamente. Se o erro continuar, contate a administração da oficina." : erro.message
    );
  }
}

// ==========================================
// ATIVAR CONTA
// ==========================================

form.addEventListener("submit", async function (evento) {
  evento.preventDefault();

  const email = document
    .getElementById("emailFuncionario")
    .value.trim();

  const senha = document
    .getElementById("senhaFuncionario")
    .value;

  const confirmarSenha = document
    .getElementById("confirmarSenhaFuncionario")
    .value;

  if (!email) {
    mostrarMensagem("Informe seu e-mail.", "warning");
    return;
  }

  if (senha.length < 6) {
    mostrarMensagem(
      "A senha precisa ter pelo menos 6 caracteres.",
      "warning"
    );
    return;
  }

  if (senha !== confirmarSenha) {
    mostrarMensagem("As senhas não coincidem.", "warning");
    return;
  }

  if (!dadosConvite) {
    mostrarMensagem(
      "Convite não validado. Atualize a página.",
      "danger"
    );
    return;
  }

  let credencialCriada = null;
  let ativacaoConcluida = false;

  try {
    botao.disabled = true;

    botao.innerHTML = `
      <span class="spinner-border spinner-border-sm me-2"></span>
      Ativando acesso...
    `;

    // ======================================
    // CRIAR CONTA NO AUTHENTICATION
    // ======================================

    credencialCriada = await createUserWithEmailAndPassword(
      auth,
      email,
      senha
    );

    const authUid = credencialCriada.user.uid;

    // ======================================
    // REFERÊNCIAS DO FIRESTORE
    // ======================================

    const funcionarioRef = doc(
      db,
      "funcionarios",
      dadosConvite.funcionarioId
    );

    const acessoRef = doc(
      db,
      "acessosFuncionarios",
      authUid
    );

    // ======================================
    // ATUALIZAR FUNCIONÁRIO,
    // CRIAR VÍNCULO E CONSUMIR CONVITE
    // NA MESMA OPERAÇÃO
    // ======================================

    const lote = writeBatch(db);

    lote.update(funcionarioRef, {
      authUid,
      email,
      status: "ativo",
      ativadoEm: serverTimestamp()
    });

    lote.set(acessoRef, {
      authUid,
      funcionarioId: dadosConvite.funcionarioId,
      userId: dadosConvite.userId,
      acessoAtivado: true,
      criadoEm: serverTimestamp()
    });

    lote.update(referenciaConvite, {
      utilizado: true,
      utilizadoPor: authUid,
      utilizadoEm: serverTimestamp()
    });

    await lote.commit();

    ativacaoConcluida = true;

    // ======================================
    // SUCESSO
    // ======================================

    conteudo.classList.add("d-none");

    erroAtivacao.textContent =
      "Acesso ativado com sucesso! Você já pode entrar no MotoGestor.";

    erroAtivacao.classList.remove("d-none", "alert-danger");
    erroAtivacao.classList.add("alert-success");

    const botaoLogin = document.createElement("a");

    botaoLogin.href = "./login.html";
    botaoLogin.className = "btn btn-orange w-100 mt-3";
    botaoLogin.textContent = "Ir para o login";

    erroAtivacao.appendChild(botaoLogin);

  } catch (erro) {
    console.error("Erro ao ativar funcionário:", erro);

    let texto = "Não foi possível ativar sua conta.";

    // ======================================
    // REVERTER CONTA SE O FIRESTORE NEGAR
    // ======================================

    if (
      credencialCriada &&
      !ativacaoConcluida &&
      erro.code === "permission-denied"
    ) {
      try {
        await deleteUser(credencialCriada.user);

        texto =
          "Não foi possível autorizar a ativação. " +
          "A conta criada foi removida. Solicite ajuda à administração da oficina.";

      } catch (erroExclusao) {
        console.error(
          "Não foi possível reverter a conta do Authentication:",
          erroExclusao
        );

        texto =
          "Não foi possível concluir a ativação deste e-mail. " +
          "Antes de tentar novamente, contate a administração da oficina.";
      }

    } else if (erro.code === "auth/email-already-in-use") {
      texto = "Este e-mail já está cadastrado. Utilize outro e-mail.";

    } else if (erro.code === "auth/invalid-email") {
      texto = "Informe um endereço de e-mail válido.";

    } else if (erro.code === "auth/weak-password") {
      texto = "A senha escolhida é muito fraca.";

    } else if (erro.code === "permission-denied") {
      texto =
        "Não foi possível autorizar a ativação. Contate a administração da oficina.";
    }

    mostrarMensagem(texto, "danger");

    botao.disabled = false;

    botao.innerHTML = `
      <i class="bi bi-check-circle me-2"></i>
      Ativar meu acesso
    `;
  }
});

// ==========================================
// INICIAR
// ==========================================

verificarConvite();
