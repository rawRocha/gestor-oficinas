
import { auth, db } from "./firebase.js";

import {
  collection,
  addDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  doc,
  writeBatch,
  Timestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// ==========================================
// ELEMENTOS DO FORMULÁRIO
// ==========================================

const formFuncionario = document.getElementById("formFuncionario");
const mensagemFuncionario = document.getElementById("mensagemFuncionario");
const btnSalvarFuncionario = document.getElementById("btnSalvarFuncionario");

// ==========================================
// NORMALIZAR WHATSAPP
// ==========================================

function normalizarWhatsApp(numero) {
  return numero.replace(/\D/g, "");
}

// ==========================================
// GERAR TOKEN SEGURO
// ==========================================

function gerarToken() {

  const bytes = new Uint8Array(32);

  crypto.getRandomValues(bytes);

  return Array.from(bytes)
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");

}

// ==========================================
// EXIBIR MENSAGEM
// ==========================================

function exibirMensagem(texto, tipo) {

  mensagemFuncionario.textContent = texto;

  mensagemFuncionario.className = `alert alert-${tipo} mt-3 mb-0`;

}

// ==========================================
// CADASTRAR FUNCIONÁRIO
// ==========================================

formFuncionario.addEventListener("submit", async function (evento) {

  evento.preventDefault();

  const usuario = auth.currentUser;

  if (!usuario) {
    exibirMensagem("Sua sessão expirou. Faça login novamente.", "danger");
    return;
  }

  const nome = document
    .getElementById("nomeFuncionario")
    .value.trim();

  const whatsappOriginal = document
    .getElementById("whatsappFuncionario")
    .value.trim();

  const whatsapp = normalizarWhatsApp(whatsappOriginal);

  if (!nome || !whatsapp) {
    exibirMensagem("Preencha todos os campos.", "warning");
    return;
  }

  if (whatsapp.length < 10 || whatsapp.length > 13) {
    exibirMensagem("Informe um número de WhatsApp válido.", "warning");
    return;
  }

  try {

    btnSalvarFuncionario.disabled = true;

    btnSalvarFuncionario.innerHTML = `
      <span class="spinner-border spinner-border-sm me-2"></span>
      Cadastrando...
    `;

    mensagemFuncionario.classList.add("d-none");

    // ======================================
    // VERIFICAR DUPLICIDADE
    // ======================================

    const consulta = query(
      collection(db, "funcionarios"),
      where("userId", "==", usuario.uid)
    );

    const resultado = await getDocs(consulta);

    const funcionarioExistente = resultado.docs.some(documento => {

      const dados = documento.data();

      return normalizarWhatsApp(dados.whatsapp || "") === whatsapp;

    });

    if (funcionarioExistente) {

      exibirMensagem(
        "Já existe um funcionário cadastrado com esse WhatsApp.",
        "warning"
      );

      return;

    }

    // ======================================
    // GERAR CONVITE
    // ======================================

    const token = gerarToken();

    const funcionarioRef = doc(collection(db, "funcionarios"));

    const conviteRef = doc(
      db,
      "ativacoesFuncionarios",
      token
    );

    // Validade de 24 horas
    const expiracao = Timestamp.fromDate(
      new Date(Date.now() + 24 * 60 * 60 * 1000)
    );

    // ======================================
    // SALVAR FUNCIONÁRIO E CONVITE
    // ======================================

    const lote = writeBatch(db);

    lote.set(funcionarioRef, {

      userId: usuario.uid,

      nome: nome,

      whatsapp: whatsappOriginal,

      status: "aguardando_ativacao",

      tokenAtivacao: token,

      criadoEm: serverTimestamp()

    });

    lote.set(conviteRef, {

      userId: usuario.uid,

      funcionarioId: funcionarioRef.id,

      expiraEm: expiracao,

      utilizado: false,

      criadoEm: serverTimestamp()

    });

    await lote.commit();

    // ======================================
    // GERAR LINK DE ATIVAÇÃO
    // ======================================

    const linkAtivacao =
      `${window.location.origin}/ativar-funcionario.html?token=${token}`;

    // ======================================
    // PREPARAR WHATSAPP
    // ======================================

    let numeroWhatsApp = whatsapp;

    if (numeroWhatsApp.length === 10 || numeroWhatsApp.length === 11) {
      numeroWhatsApp = "55" + numeroWhatsApp;
    }

    const mensagemWhatsApp =
      `Olá, ${nome}!\n\n` +
      `Você foi cadastrado como funcionário da oficina no MotoGestor.\n\n` +
      `Para ativar seu acesso, crie seu e-mail e senha pelo link abaixo:\n\n` +
      `${linkAtivacao}\n\n` +
      `Atenção: este convite é válido por 24 horas e só pode ser utilizado uma vez.`;

    const linkWhatsApp =
      `https://wa.me/${numeroWhatsApp}?text=${encodeURIComponent(mensagemWhatsApp)}`;

    // ======================================
    // EXIBIR RESULTADO
    // ======================================

    formFuncionario.reset();

    mensagemFuncionario.textContent =
      "Funcionário cadastrado! O convite foi gerado com sucesso. ";

    mensagemFuncionario.className =
      "alert alert-success mt-3 mb-0";

    const botaoWhatsApp = document.createElement("a");

    botaoWhatsApp.href = linkWhatsApp;
    botaoWhatsApp.target = "_blank";
    botaoWhatsApp.rel = "noopener noreferrer";
    botaoWhatsApp.className = "btn btn-success btn-sm mt-2 d-block";

    botaoWhatsApp.innerHTML =
      '<i class="bi bi-whatsapp me-2"></i>Enviar convite pelo WhatsApp';

    mensagemFuncionario.appendChild(botaoWhatsApp);

  } catch (erro) {

    console.error("Erro ao cadastrar funcionário:", erro);

    exibirMensagem(
      "Não foi possível cadastrar o funcionário. Verifique as regras do Firestore.",
      "danger"
    );

  } finally {

    btnSalvarFuncionario.disabled = false;

    btnSalvarFuncionario.innerHTML = `
      <i class="bi bi-check-lg me-1"></i>
      Cadastrar funcionário
    `;

  }

});
