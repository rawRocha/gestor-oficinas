
import { auth, db } from "./firebase.js";

import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// ==========================================
// ELEMENTOS DA PÁGINA
// ==========================================

const identificacaoUsuario = document.getElementById("identificacaoUsuario");
const perfilUsuarioMenu = document.getElementById("perfilUsuarioMenu");
const btnSair = document.getElementById("btnSair");
const loadingScreen = document.getElementById("loadingScreen");
const appContent = document.getElementById("appContent");

// ==========================================
// TELA DE CARREGAMENTO
// ==========================================

function mostrarLoading(mensagem = "Verificando acesso...") {
  if (!loadingScreen) return;

  loadingScreen.style.display = "flex";

  loadingScreen.innerHTML = `
    <div class="loading-icon">
      <i class="bi bi-gear-fill"></i>
    </div>

    <h4 class="fw-bold mb-0">MotoGestor</h4>

    <p class="text-white-50 text-center mb-0">
      ${mensagem}
    </p>

    <div class="spinner-border mt-3" role="status"
      style="color: #60a5fa;">
    </div>
  `;
}

// ==========================================
// LIBERAR PAINEL
// ==========================================

function liberarPainel(usuario, dadosOficina, dadosAcesso) {

  if (identificacaoUsuario) {
    identificacaoUsuario.textContent =
      dadosAcesso.perfil === "funcionario"
        ? dadosAcesso.nomeFuncionario
        : usuario.email;
  }

  if (perfilUsuarioMenu) {
    perfilUsuarioMenu.textContent =
      dadosAcesso.perfil === "funcionario"
        ? "Funcionário"
        : "Administrador";
  }

  const nomeOficinaSistema =
    document.getElementById("nomeOficinaSistema");

  if (nomeOficinaSistema && dadosOficina?.nome) {
    nomeOficinaSistema.textContent = dadosOficina.nome;
  }

  if (appContent) {
    appContent.style.visibility = "visible";
    appContent.style.display = "block";
  }

  if (loadingScreen) {
    loadingScreen.style.display = "none";
  }
}

// ==========================================
// FORMULÁRIO DE PRIMEIRO ACESSO
// ==========================================

function mostrarCadastroOficina(usuario) {
  loadingScreen.style.display = "flex";

  loadingScreen.innerHTML = `
    <div class="card shadow-lg border-0"
      style="width: 92%; max-width: 480px; border-radius: 18px;">

      <div class="card-body p-4 p-md-5">

        <div class="text-center mb-4">

          <div class="rounded-4 d-inline-flex align-items-center
            justify-content-center mb-3"
            style="width: 65px; height: 65px;
            background: #e8f1ff; color: #2563eb;">

            <i class="bi bi-shop fs-2"></i>

          </div>

          <h4 class="fw-bold mb-2">Bem-vindo ao MotoGestor!</h4>

          <p class="text-secondary mb-0">
            Antes de começar, cadastre os dados da sua oficina.
          </p>

        </div>

        <form id="formCadastroOficina">

          <div class="mb-3">
            <label class="form-label fw-semibold">
              Nome da oficina
            </label>

            <input
              type="text"
              class="form-control"
              id="nomeOficina"
              placeholder="Ex.: Oficina do João"
              required
              maxlength="100"
            >
          </div>

          <div class="mb-3">
            <label class="form-label fw-semibold">
              Contato / WhatsApp
            </label>

            <input
              type="tel"
              class="form-control"
              id="contatoOficina"
              placeholder="(81) 99999-9999"
              required
              maxlength="20"
            >
          </div>

          <div class="mb-4">
            <label class="form-label fw-semibold">
              Endereço da oficina
            </label>

            <input
              type="text"
              class="form-control"
              id="enderecoOficina"
              placeholder="Rua, número, bairro e cidade"
              required
              maxlength="200"
            >
          </div>

          <div id="erroCadastroOficina"
            class="alert alert-danger d-none py-2">
          </div>

          <button
            type="submit"
            id="btnSalvarOficina"
            class="btn btn-primary w-100 py-2 fw-semibold">

            <i class="bi bi-check-circle me-1"></i>
            Cadastrar oficina

          </button>

        </form>

        <div class="text-center mt-3">
          <small class="text-secondary">
            Conta: ${usuario.email}
          </small>
        </div>

      </div>
    </div>
  `;

  const form = document.getElementById("formCadastroOficina");
  const botao = document.getElementById("btnSalvarOficina");
  const mensagemErro = document.getElementById("erroCadastroOficina");

  form.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const nome = document.getElementById("nomeOficina").value.trim();
    const contato = document.getElementById("contatoOficina").value.trim();
    const endereco = document.getElementById("enderecoOficina").value.trim();

    if (!nome || !contato || !endereco) {
      mensagemErro.textContent = "Preencha todos os campos.";
      mensagemErro.classList.remove("d-none");
      return;
    }

    try {
      botao.disabled = true;

      botao.innerHTML = `
        <span class="spinner-border spinner-border-sm me-2"></span>
        Salvando...
      `;

      await setDoc(doc(db, "oficina", usuario.uid), {
        nome,
        contato,
        endereco,
        criadoEm: serverTimestamp()
      });

      liberarPainel(usuario, {
        nome,
        contato,
        endereco
      }, {
        perfil: "administrador"
      });

    } catch (erro) {
      console.error("Erro ao cadastrar oficina:", erro);

      mensagemErro.textContent =
        "Não foi possível salvar o cadastro. Verifique sua conexão e as regras do Firestore.";

      mensagemErro.classList.remove("d-none");

      botao.disabled = false;

      botao.innerHTML = `
        <i class="bi bi-check-circle me-1"></i>
        Cadastrar oficina
      `;
    }
  });
}

// ==========================================
// ERRO AO CONSULTAR FIRESTORE
// ==========================================

function mostrarErroConsulta(usuario) {
  loadingScreen.style.display = "flex";

  loadingScreen.innerHTML = `
    <div class="loading-icon">
      <i class="bi bi-exclamation-triangle-fill"></i>
    </div>

    <h4 class="fw-bold">MotoGestor</h4>

    <h5 class="text-warning fw-bold">
      Não foi possível verificar seu acesso
    </h5>

    <p class="text-white-50 text-center px-4">
      Verifique sua conexão e se as regras do Firestore foram publicadas.
    </p>

    <button id="btnTentarNovamente"
      class="btn btn-primary mt-2">
      Tentar novamente
    </button>
  `;

  document.getElementById("btnTentarNovamente")
    .addEventListener("click", () => verificarOficina(usuario));
}

// ==========================================
// IDENTIFICAR ADMINISTRADOR OU FUNCIONÁRIO
// ==========================================

async function obterDadosAcesso(usuario) {

  const acessoRef = doc(
    db,
    "acessosFuncionarios",
    usuario.uid
  );

  const acessoSnap = await getDoc(acessoRef);

  // ========================================
  // FUNCIONÁRIO
  // ========================================

  if (acessoSnap.exists()) {

    const acesso = acessoSnap.data();

    if (
      acesso.authUid !== usuario.uid ||
      acesso.acessoAtivado !== true ||
      !acesso.userId ||
      !acesso.funcionarioId
    ) {
      throw new Error("Vínculo do funcionário inválido.");
    }

    // Busca os dados do próprio funcionário.
    const funcionarioRef = doc(
      db,
      "funcionarios",
      acesso.funcionarioId
    );

    const funcionarioSnap = await getDoc(funcionarioRef);

    if (!funcionarioSnap.exists()) {
      throw new Error("Cadastro do funcionário não encontrado.");
    }

    const funcionario = funcionarioSnap.data();

    // Confere se o cadastro pertence à conta autenticada.
    if (
      funcionario.authUid !== usuario.uid ||
      funcionario.userId !== acesso.userId ||
      funcionario.status !== "ativo"
    ) {
      throw new Error("Os dados do vínculo do funcionário são inválidos.");
    }

    return {
      userId: acesso.userId,
      perfil: "funcionario",
      nomeFuncionario: funcionario.nome || "Funcionário"
    };
  }

  // ========================================
  // ADMINISTRADOR
  // ========================================

  return {
    userId: usuario.uid,
    perfil: "administrador"
  };
}

// ==========================================
// VERIFICAR CADASTRO DA OFICINA
// ==========================================

async function verificarOficina(usuario) {
  mostrarLoading();

  try {

    // Identifica o perfil e a oficina vinculada.
    const dadosAcesso = await obterDadosAcesso(usuario);

    const referenciaOficina = doc(
      db,
      "oficina",
      dadosAcesso.userId
    );

    const resultadoOficina = await getDoc(referenciaOficina);

    if (resultadoOficina.exists()) {
      liberarPainel(
        usuario,
        resultadoOficina.data(),
        dadosAcesso
      );

      return;
    }

    // Funcionário não pode cadastrar uma oficina.
    if (dadosAcesso.perfil === "funcionario") {
      throw new Error(
        "A oficina vinculada ao funcionário não foi encontrada."
      );
    }

    // Primeiro acesso do administrador.
    mostrarCadastroOficina(usuario);

  } catch (erro) {
    console.error("Erro ao verificar acesso:", erro);
    mostrarErroConsulta(usuario);
  }
}

// ==========================================
// VERIFICAR AUTENTICAÇÃO
// ==========================================

onAuthStateChanged(auth, async (usuario) => {

  if (!usuario) {

    if (appContent) {
      appContent.style.display = "none";
    }

    loadingScreen.style.display = "flex";

    loadingScreen.innerHTML = `
      <div class="loading-icon">
        <i class="bi bi-lock-fill"></i>
      </div>

      <h4 class="fw-bold mb-0">MotoGestor</h4>

      <h5 class="text-warning fw-bold mt-2">
        Acesso restrito
      </h5>

      <p class="text-white-50 text-center mb-0">
        Você precisa fazer login para acessar o sistema.
      </p>

      <div class="spinner-border mt-3" role="status"
        style="color: #60a5fa;">
      </div>

      <small class="text-white-50">
        Redirecionando para o login...
      </small>
    `;

    setTimeout(() => {
      window.location.replace("login.html");
    }, 2000);

    return;
  }

  await verificarOficina(usuario);
});

// ==========================================
// ENCERRAR SESSÃO
// ==========================================

if (btnSair) {

  btnSair.addEventListener("click", async () => {

    try {
      btnSair.disabled = true;

      await signOut(auth);

      window.location.replace("login.html");

    } catch (erro) {
      console.error("Erro ao sair:", erro);

      alert("Não foi possível encerrar a sessão.");

      btnSair.disabled = false;
    }
  });
}
