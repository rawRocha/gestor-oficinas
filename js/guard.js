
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
// BUSCAR ENDEREÇO PELO CEP (ViaCEP)
// ==========================================

async function buscarCep(cep) {
  const status = document.getElementById("statusCepOficina");
  const campoCep = document.getElementById("cepOficina");

  // Ignorar respostas de um CEP que já foi alterado.
  const continuaAtual = () => campoCep.value.replace(/\D/g, "") === cep;

  status.textContent = "Buscando endereço...";

  try {
    const resposta = await fetch(`https://viacep.com.br/ws/${cep}/json/`);

    if (!resposta.ok) {
      throw new Error(`ViaCEP respondeu ${resposta.status}`);
    }

    const dados = await resposta.json();

    if (!continuaAtual()) return;

    if (dados.erro) {
      status.textContent =
        "CEP não encontrado. Confira ou preencha o endereço manualmente.";
      return;
    }

    document.getElementById("ruaOficina").value = dados.logradouro || "";
    document.getElementById("bairroOficina").value = dados.bairro || "";
    document.getElementById("cidadeOficina").value = dados.localidade || "";
    document.getElementById("ufOficina").value = dados.uf || "";
    status.textContent = "Confira o endereço e informe o número.";

  } catch (erro) {
    console.error("Erro ao consultar o CEP:", erro);

    if (continuaAtual()) {
      status.textContent =
        "Não foi possível consultar o CEP. Preencha o endereço manualmente.";
    }
  }
}

// ==========================================
// FORMULÁRIO DE PRIMEIRO ACESSO
// ==========================================

function mostrarCadastroOficina(usuario) {
  loadingScreen.style.display = "flex";

  // O formulário é alto: permitir rolagem em telas pequenas.
  loadingScreen.style.justifyContent = "flex-start";
  loadingScreen.style.overflowY = "auto";

  loadingScreen.innerHTML = `
    <div class="card shadow-lg border-0 my-auto flex-shrink-0 text-start"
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

          <div class="row g-3 mb-4">

            <div class="col-12">
              <label class="form-label fw-semibold" for="cepOficina">
                CEP
              </label>
              <input type="text" inputmode="numeric" class="form-control"
                id="cepOficina" placeholder="00000-000" maxlength="9" required>
              <div id="statusCepOficina" class="form-text"></div>
            </div>

            <div class="col-12">
              <label class="form-label fw-semibold" for="ruaOficina">
                Rua
              </label>
              <input type="text" class="form-control" id="ruaOficina" maxlength="120" required>
            </div>

            <div class="col-5">
              <label class="form-label fw-semibold" for="numeroOficina">
                Número
              </label>
              <input type="text" class="form-control" id="numeroOficina" maxlength="10" placeholder="S/N" required>
            </div>

            <div class="col-7">
              <label class="form-label fw-semibold" for="complementoOficina">
                Complemento
              </label>
              <input type="text" class="form-control" id="complementoOficina" maxlength="60" placeholder="Opcional">
            </div>

            <div class="col-12">
              <label class="form-label fw-semibold" for="bairroOficina">
                Bairro
              </label>
              <input type="text" class="form-control" id="bairroOficina" maxlength="80" required>
            </div>

            <div class="col-8">
              <label class="form-label fw-semibold" for="cidadeOficina">
                Cidade
              </label>
              <input type="text" class="form-control" id="cidadeOficina" maxlength="80" required>
            </div>

            <div class="col-4">
              <label class="form-label fw-semibold" for="ufOficina">
                UF
              </label>
              <select class="form-select" id="ufOficina" required>
                <option value="">--</option>
                ${"AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ")
                  .map(uf => `<option value="${uf}">${uf}</option>`)
                  .join("")}
              </select>
            </div>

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

  const campoCep = document.getElementById("cepOficina");

  campoCep.addEventListener("input", () => {
    const cep = campoCep.value.replace(/\D/g, "").slice(0, 8);

    campoCep.value = cep.length > 5
      ? `${cep.slice(0, 5)}-${cep.slice(5)}`
      : cep;

    document.getElementById("statusCepOficina").textContent = "";

    if (cep.length === 8) {
      buscarCep(cep);
    }
  });

  form.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const nome = document.getElementById("nomeOficina").value.trim();
    const contato = document.getElementById("contatoOficina").value.trim();
    const valorDe = id => document.getElementById(id).value.trim();

    const cep = valorDe("cepOficina").replace(/\D/g, "");
    const rua = valorDe("ruaOficina");
    const numero = valorDe("numeroOficina");
    const complemento = valorDe("complementoOficina");
    const bairro = valorDe("bairroOficina");
    const cidade = valorDe("cidadeOficina");
    const uf = valorDe("ufOficina");

    // Texto corrido mantido para quem já utiliza o campo "endereco".
    const endereco =
      `${rua}, ${numero}${complemento ? ` - ${complemento}` : ""}, ` +
      `${bairro}, ${cidade} - ${uf}`;

    const dadosOficina = {
      nome,
      contato,
      endereco,
      cep,
      rua,
      numero,
      complemento,
      bairro,
      cidade,
      uf
    };

    if (
      !nome || !contato || cep.length !== 8 || !rua ||
      !numero || !bairro || !cidade || !uf
    ) {
      mensagemErro.textContent =
        "Preencha todos os campos obrigatórios com um CEP válido.";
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
        ...dadosOficina,
        criadoEm: serverTimestamp()
      });

      liberarPainel(usuario, dadosOficina, {
        perfil: "administrador"
      });

    } catch (erro) {
      console.error("Erro ao cadastrar oficina:", erro);

      mensagemErro.textContent =
        "Não foi possível salvar o cadastro. Tente novamente em alguns instantes.";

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
      Tente novamente. Se o erro continuar, contate a administração da oficina.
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
// ACESSO BLOQUEADO
// ==========================================

let acessoBloqueado = false;

async function mostrarAcessoBloqueado() {
  acessoBloqueado = true;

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
      Acesso bloqueado
    </h5>

    <p class="text-white-50 text-center px-4 mb-0">
      Contate a administração da oficina.
    </p>

    <small class="text-white-50">
      Redirecionando para o login...
    </small>
  `;

  // Sair antes de ir ao login, que devolve ao painel quem tem sessão.
  try {
    await signOut(auth);
  } catch (erro) {
    console.error("Erro ao encerrar a sessão bloqueada:", erro);
  }

  setTimeout(() => {
    window.location.replace("login.html");
  }, 4000);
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

    if (funcionario.status === "bloqueado") {
      return { bloqueado: true };
    }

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

    if (dadosAcesso.bloqueado) {
      await mostrarAcessoBloqueado();
      return;
    }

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

    // Mantém a mensagem de bloqueio na tela.
    if (acessoBloqueado) return;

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
