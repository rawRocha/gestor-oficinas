import { auth, db } from "./firebase.js";

import {
  registrarMovimentacaoEstoque
} from "./movimentacoes-estoque.js";

import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// ==========================================
// ELEMENTOS
// ==========================================

const modalPeca = document.getElementById("modalPeca");
const formPeca = document.getElementById("formPeca");
const btnSalvarPeca = document.getElementById("btnSalvarPeca");
const codigoInterno = document.getElementById("codigoInterno");
const codigoBarras = document.getElementById("codigoBarras");

const listaPecas = document.getElementById("listaPecas");
const pesquisaPecas = document.getElementById("pesquisaPecas");
const totalPecasExibidas = document.getElementById("totalPecasExibidas");

const btnLerCodigoPeca = document.getElementById("btnLerCodigoPeca");
const btnLerCodigoPesquisa = document.getElementById("btnLerCodigoPesquisa");

const tituloModalPeca = modalPeca?.querySelector(".modal-title");

// Campos de estoque
const campoQuantidadeCadastro = document.getElementById("campoQuantidadeCadastro");
const quantidadePeca = document.getElementById("quantidadePeca");

const ajusteEstoqueContainer = document.getElementById("ajusteEstoqueContainer");
const estoqueAtualEdicao = document.getElementById("estoqueAtualEdicao");
const tipoMovimentacaoEstoque = document.getElementById("tipoMovimentacaoEstoque");
const quantidadeMovimentacao = document.getElementById("quantidadeMovimentacao");

const campoJustificativaRetirada = document.getElementById("campoJustificativaRetirada");
const justificativaRetirada = document.getElementById("justificativaRetirada");

let pecasCarregadas = [];
let pecaEmEdicaoId = null;
let consultaCodigoEmAndamento = false;
let filtroStatus = "todos";
let perfilAtual = "";

// ==========================================
// ELEMENTOS DO FORMULÁRIO
// ==========================================

function obterCampo(id) {
  return document.getElementById(id);
}

function atualizarCampoJustificativa() {
  const retirando = tipoMovimentacaoEstoque?.value === "saida";

  campoJustificativaRetirada?.classList.toggle("d-none", !retirando);

  if (justificativaRetirada) {
    justificativaRetirada.required = retirando;
  }
}

function atualizarModoFormulario(editando) {
  if (codigoBarras) {
    codigoBarras.readOnly = editando;
  }

  campoQuantidadeCadastro?.classList.toggle("d-none", editando);
  ajusteEstoqueContainer?.classList.toggle("d-none", !editando);

  if (tituloModalPeca) {
    tituloModalPeca.innerHTML = editando
      ? '<i class="bi bi-pencil-square me-2"></i>Editar peça'
      : '<i class="bi bi-box-seam me-2"></i>Cadastrar peça';
  }

  if (btnSalvarPeca) {
    btnSalvarPeca.innerHTML = editando
      ? '<i class="bi bi-check-lg me-1"></i>Salvar alterações'
      : '<i class="bi bi-check-lg me-1"></i>Salvar peça';
  }

  atualizarCampoJustificativa();
}

function redefinirFormulario() {
  pecaEmEdicaoId = null;

  formPeca?.reset();

  if (codigoInterno) {
    codigoInterno.value = "";
  }

  if (codigoBarras) {
    codigoBarras.readOnly = false;
  }

  if (estoqueAtualEdicao) {
    estoqueAtualEdicao.value = "";
  }

  if (quantidadeMovimentacao) {
    quantidadeMovimentacao.value = "";
  }

  if (justificativaRetirada) {
    justificativaRetirada.value = "";
    justificativaRetirada.required = false;
  }

  if (tipoMovimentacaoEstoque) {
    tipoMovimentacaoEstoque.value = "entrada";
  }

  atualizarModoFormulario(false);
  atualizarFeedbackCodigo("");
}

// ==========================================
// FEEDBACK DO CÓDIGO DE BARRAS
// ==========================================

function obterElementoFeedback() {
  if (!codigoBarras) return null;

  let elemento = document.getElementById("feedbackCodigoBarras");

  if (!elemento) {
    elemento = document.createElement("small");
    elemento.id = "feedbackCodigoBarras";
    elemento.className = "d-block mt-1";
    codigoBarras.closest(".input-group")?.after(elemento);
  }

  return elemento;
}

function atualizarFeedbackCodigo(mensagem, classe = "text-muted") {
  const elemento = obterElementoFeedback();

  if (!elemento) return;

  elemento.className = `d-block mt-1 ${classe}`;
  elemento.textContent = mensagem;
}

// ==========================================
// IDENTIFICAR OFICINA E USUÁRIO
// ==========================================

async function obterContextoOficina() {
  const usuario = auth.currentUser;

  if (!usuario) {
    throw new Error("Usuário não autenticado.");
  }

  const acessoRef = doc(db, "acessosFuncionarios", usuario.uid);
  const acessoSnap = await getDoc(acessoRef);

  let userId = usuario.uid;
  let perfil = "administrador";

  if (acessoSnap.exists()) {
    const acesso = acessoSnap.data();

    if (
      acesso.authUid !== usuario.uid ||
      acesso.acessoAtivado !== true ||
      !acesso.userId ||
      !acesso.funcionarioId
    ) {
      throw new Error("Vínculo de funcionário inválido.");
    }

    const funcionarioRef = doc(
      db,
      "funcionarios",
      acesso.funcionarioId
    );

    const funcionarioSnap = await getDoc(funcionarioRef);

    if (!funcionarioSnap.exists()) {
      throw new Error("Funcionário não encontrado.");
    }

    const funcionario = funcionarioSnap.data();

    if (
      funcionario.authUid !== usuario.uid ||
      funcionario.userId !== acesso.userId ||
      funcionario.status !== "ativo"
    ) {
      throw new Error("Acesso do funcionário não autorizado.");
    }

    userId = acesso.userId;
    perfil = "funcionario";
  }

  const oficinaSnap = await getDoc(doc(db, "oficina", userId));

  if (!oficinaSnap.exists()) {
    throw new Error("Oficina não encontrada.");
  }

  return { usuario, userId, perfil };
}

// ==========================================
// REFERÊNCIAS FIRESTORE
// ==========================================

function obterReferenciaContador(userId) {
  return doc(db, "contadoresPecas", userId);
}

function obterReferenciaIndiceBarras(userId, codigo) {
  return doc(
    db,
    "indicesCodigosBarras",
    encodeURIComponent(userId) + "_" +
    encodeURIComponent(codigo)
  );
}

// ==========================================
// PREVISÃO DO CÓDIGO INTERNO
// ==========================================

async function atualizarCodigoPreview() {
  try {
    const { userId } = await obterContextoOficina();

    const contadorRef = obterReferenciaContador(userId);
    const contadorSnap = await getDoc(contadorRef);

    const ultimoNumero = contadorSnap.exists()
      ? contadorSnap.data().ultimoNumero || 0
      : 0;

    codigoInterno.value =
      "PEC" + String(ultimoNumero + 1).padStart(6, "0");

  } catch (erro) {
    console.error("Erro ao gerar código:", erro);
    codigoInterno.value = "";
  }
}

// ==========================================
// VALIDAR FORMULÁRIO
// ==========================================

function obterDadosFormulario(editando = false) {
  const nome = obterCampo("nomePeca").value.trim();
  const codigoBarrasValor = codigoBarras.value.trim();
  const categoria = obterCampo("categoriaPeca").value;
  const marca = obterCampo("marcaPeca").value.trim();

  const quantidade = editando
    ? null
    : Number(quantidadePeca.value);

  const estoqueMinimo = Number(
    obterCampo("estoqueMinimo").value
  );

  const precoCusto = Number(
    obterCampo("precoCusto").value || 0
  );

  const precoVenda = Number(
    obterCampo("precoVenda").value || 0
  );

  const fornecedor = obterCampo("fornecedorPeca").value.trim();

  if (!nome) {
    throw new Error("Informe o nome da peça.");
  }

  if (!categoria) {
    throw new Error("Selecione uma categoria.");
  }

  if (
    !editando &&
    (!Number.isSafeInteger(quantidade) || quantidade < 0)
  ) {
    throw new Error("Informe uma quantidade inicial válida.");
  }

  if (!Number.isSafeInteger(estoqueMinimo) || estoqueMinimo < 0) {
    throw new Error("Informe um estoque mínimo válido.");
  }

  if (
    !Number.isFinite(precoCusto) ||
    precoCusto < 0 ||
    !Number.isFinite(precoVenda) ||
    precoVenda < 0
  ) {
    throw new Error("Informe preços válidos.");
  }

  return {
    nome,
    codigoBarras: codigoBarrasValor,
    categoria,
    marca,
    quantidade,
    estoqueMinimo,
    precoCusto,
    precoVenda,
    fornecedor
  };
}

// ==========================================
// VALIDAR MOVIMENTAÇÃO DE ESTOQUE
// ==========================================

function obterDadosMovimentacao() {
  const tipo = tipoMovimentacaoEstoque.value;
  const quantidade = Number(quantidadeMovimentacao.value || 0);
  const justificativa = justificativaRetirada.value.trim();

  if (!["entrada", "saida"].includes(tipo)) {
    throw new Error("Selecione um tipo de movimentação válido.");
  }

  if (!Number.isSafeInteger(quantidade) || quantidade < 0) {
    throw new Error("Informe uma quantidade válida para a movimentação.");
  }

  if (tipo === "saida" && quantidade > 0 && !justificativa) {
    throw new Error("Informe a justificativa da retirada.");
  }

  return {
    tipo,
    quantidade,
    justificativa
  };
}

// ==========================================
// FORMATAÇÃO
// ==========================================

function escaparHtml(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, caractere => {
    const entidades = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };

    return entidades[caractere];
  });
}

function formatarMoeda(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}

// ==========================================
// STATUS DO ESTOQUE
// ==========================================

function obterStatusEstoque(peca) {
  const quantidade = Number(peca.quantidade || 0);
  const estoqueMinimo = Number(peca.estoqueMinimo || 0);

  if (quantidade <= 0) {
    return {
      texto: "Sem estoque",
      classe: "bg-danger-subtle text-danger"
    };
  }

  if (quantidade <= estoqueMinimo) {
    return {
      texto: "Estoque baixo",
      classe: "bg-warning-subtle text-warning"
    };
  }

  return {
    texto: "Disponível",
    classe: "bg-success-subtle text-success"
  };
}

// ==========================================
// INDICADORES
// ==========================================

function atualizarIndicadores() {
  const totalProdutos = obterCampo("totalProdutos");
  const totalEstoque = obterCampo("totalEstoque");
  const totalEstoqueBaixo = obterCampo("totalEstoqueBaixo");
  const totalSemEstoque = obterCampo("totalSemEstoque");

  let quantidadeTotal = 0;
  let produtosEstoqueBaixo = 0;
  let produtosSemEstoque = 0;

  pecasCarregadas.forEach(peca => {
    const quantidade = Number(peca.quantidade || 0);
    const estoqueMinimo = Number(peca.estoqueMinimo || 0);

    quantidadeTotal += quantidade;

    if (quantidade <= 0) {
      produtosSemEstoque++;
    } else if (quantidade <= estoqueMinimo) {
      produtosEstoqueBaixo++;
    }
  });

  if (totalProdutos) {
    totalProdutos.textContent = pecasCarregadas.length;
  }

  if (totalEstoque) {
    totalEstoque.textContent = quantidadeTotal;
  }

  if (totalEstoqueBaixo) {
    totalEstoqueBaixo.textContent = produtosEstoqueBaixo;
  }

  if (totalSemEstoque) {
    totalSemEstoque.textContent = produtosSemEstoque;
  }
}

// ==========================================
// RENDERIZAR TABELA
// ==========================================


function renderizarPecas() {
  if (!listaPecas) return;

  const termo = pesquisaPecas?.value.trim().toLowerCase() || "";

  const pecasFiltradas = pecasCarregadas.filter(peca => {
    const campos = [
      peca.codigoInterno,
      peca.nome,
      peca.categoria,
      peca.marca,
      peca.codigoBarras
    ];

    const correspondePesquisa = campos.some(campo =>
      String(campo || "").toLowerCase().includes(termo)
    );

    const quantidade = Number(peca.quantidade || 0);
    const estoqueMinimo = Number(peca.estoqueMinimo || 0);

    let correspondeStatus = true;

    if (filtroStatus === "disponivel") {
      correspondeStatus = quantidade > estoqueMinimo;
    }

    if (filtroStatus === "baixo") {
      correspondeStatus =
        quantidade > 0 && quantidade <= estoqueMinimo;
    }

    if (filtroStatus === "zerado") {
      correspondeStatus = quantidade <= 0;
    }

    return correspondePesquisa && correspondeStatus;
  });

  if (totalPecasExibidas) {
    totalPecasExibidas.textContent =
      `Exibindo ${pecasFiltradas.length} de ${pecasCarregadas.length} peças`;
  }

  if (pecasFiltradas.length === 0) {
    listaPecas.innerHTML = `
      <tr>
        <td colspan="7" class="text-center text-secondary py-4">
          <i class="bi bi-box-seam fs-3 d-block mb-2"></i>
          Nenhuma peça encontrada com os filtros selecionados.
        </td>
      </tr>
    `;

    return;
  }

  listaPecas.innerHTML = pecasFiltradas.map(peca => {
    const status = obterStatusEstoque(peca);

    return `
      <tr>
        <td class="fw-semibold">
          ${escaparHtml(peca.codigoInterno)}
        </td>

        <td>
          ${escaparHtml(peca.nome)}
          ${peca.marca
            ? `<small class="d-block text-secondary">${escaparHtml(peca.marca)}</small>`
            : ""}
        </td>

        <td>${escaparHtml(peca.categoria)}</td>

        <td>${Number(peca.quantidade || 0)}</td>

        <td>${formatarMoeda(peca.precoVenda)}</td>

        <td>
          <span class="badge ${status.classe}">
            ${status.texto}
          </span>
        </td>

        <td class="text-nowrap">
          <button
            type="button"
            class="btn btn-sm btn-outline-primary me-1"
            data-acao="editar"
            data-id="${escaparHtml(peca.id)}"
            title="Editar peça"
          >
            <i class="bi bi-pencil"></i>
          </button>

          ${perfilAtual === "administrador"
            ? `<button
                type="button"
                class="btn btn-sm btn-outline-danger"
                data-acao="excluir"
                data-id="${escaparHtml(peca.id)}"
                title="Inativar peça"
              >
                <i class="bi bi-trash"></i>
              </button>`
            : ""}
        </td>
      </tr>
    `;
  }).join("");

  atualizarVisualFiltroCards();
}

function atualizarVisualFiltroCards() {
  document.querySelectorAll(".stat-card[data-filtro]").forEach(card => {
    const selecionado = card.dataset.filtro === filtroStatus;
    
    card.classList.toggle("filtro-ativo", selecionado);
    card.setAttribute("aria-pressed", String(selecionado));
  });
}

// ==========================================
// CARREGAR PEÇAS
// ==========================================

async function carregarPecas() {
  if (!listaPecas) return;

  try {
    listaPecas.innerHTML = `
      <tr>
        <td colspan="7" class="text-center py-4">
          <div class="spinner-border spinner-border-sm text-primary me-2"></div>
          Carregando peças...
        </td>
      </tr>
    `;

    const { userId, perfil } = await obterContextoOficina();

    perfilAtual = perfil;

    const consultaPecas = query(
      collection(db, "pecas"),
      where("userId", "==", userId)
    );

    const resultado = await getDocs(consultaPecas);

    pecasCarregadas = resultado.docs
      .map(documento => ({
        id: documento.id,
        ...documento.data()
      }))
      .filter(peca => peca.ativo !== false);

    pecasCarregadas.sort((a, b) =>
      String(a.codigoInterno || "").localeCompare(
        String(b.codigoInterno || "")
      )
    );

    atualizarIndicadores();
    renderizarPecas();

  } catch (erro) {
    console.error("Erro ao carregar peças:", erro);

    listaPecas.innerHTML = `
      <tr>
        <td colspan="7" class="text-center text-danger py-4">
          Não foi possível carregar as peças.
          <br>
          <small>${escaparHtml(erro.code ? "Tente novamente. Se o erro continuar, contate a administração da oficina." : erro.message)}</small>
        </td>
      </tr>
    `;
  }
}

// ==========================================
// PREENCHER FORMULÁRIO COM PEÇA EXISTENTE
// ==========================================

function preencherFormularioEdicao(peca) {
  pecaEmEdicaoId = peca.id;

  codigoInterno.value = peca.codigoInterno || "";
  codigoBarras.value = peca.codigoBarras || "";

  obterCampo("nomePeca").value = peca.nome || "";
  obterCampo("categoriaPeca").value = peca.categoria || "";
  obterCampo("marcaPeca").value = peca.marca || "";

  quantidadePeca.value = Number(peca.quantidade || 0);

  estoqueAtualEdicao.value = Number(peca.quantidade || 0);

  quantidadeMovimentacao.value = "";
  tipoMovimentacaoEstoque.value = "entrada";
  justificativaRetirada.value = "";

  obterCampo("precoCusto").value =
    Number(peca.precoCusto || 0);

  obterCampo("precoVenda").value =
    Number(peca.precoVenda || 0);

  obterCampo("estoqueMinimo").value =
    Number(peca.estoqueMinimo || 0);

  obterCampo("fornecedorPeca").value =
    peca.fornecedor || "";

  atualizarModoFormulario(true);
}

// ==========================================
// BUSCAR PEÇA PELO CÓDIGO DE BARRAS
// ==========================================

async function buscarPecaPorCodigoBarras(codigo) {
  const codigoPesquisado = String(codigo || "").trim();

  if (!codigoPesquisado || consultaCodigoEmAndamento) {
    return;
  }

  if (pecaEmEdicaoId) {
    return;
  }

  consultaCodigoEmAndamento = true;

  try {
    atualizarFeedbackCodigo("Consultando peça no estoque...", "text-primary");

    const { usuario, userId, perfil } = await obterContextoOficina();

    let pecaEncontrada = null;

    const indiceRef = obterReferenciaIndiceBarras(
      userId,
      codigoPesquisado
    );

    const indiceSnap = await getDoc(indiceRef);

    if (indiceSnap.exists()) {
      const indice = indiceSnap.data();

      if (indice.userId === userId && indice.pecaId) {
        const pecaSnap = await getDoc(
          doc(db, "pecas", indice.pecaId)
        );

        if (
          pecaSnap.exists() &&
          pecaSnap.data().userId === userId
        ) {
          pecaEncontrada = {
            id: pecaSnap.id,
            ...pecaSnap.data()
          };
        }
      }
    }

    if (!pecaEncontrada) {
      const consulta = query(
        collection(db, "pecas"),
        where("userId", "==", userId),
        where("codigoBarras", "==", codigoPesquisado)
      );

      const resultado = await getDocs(consulta);

      const documento = resultado.docs[0];

      if (documento) {
        pecaEncontrada = {
          id: documento.id,
          ...documento.data()
        };
      }
    }

    if (pecaEncontrada?.ativo === false) {
      const reativar = perfil === "administrador" && confirm(
        `A peça "${pecaEncontrada.nome}" está inativa. Deseja reativá-la?`
      );

      if (!reativar) {
        atualizarFeedbackCodigo(
          "Este código pertence a uma peça inativa. Somente o administrador pode reativá-la.",
          "text-danger"
        );

        return;
      }

      await runTransaction(db, async transaction => {
        transaction.update(doc(db, "pecas", pecaEncontrada.id), {
          ativo: true,
          atualizadoEm: serverTimestamp(),
          atualizadoPor: usuario.uid
        });
      });

      await carregarPecas();
    }

    if (pecaEncontrada) {
      preencherFormularioEdicao(pecaEncontrada);

      atualizarFeedbackCodigo(
        "Peça já cadastrada! Os dados foram carregados para edição.",
        "text-success fw-semibold"
      );

      return;
    }

    atualizarFeedbackCodigo(
      "Código não encontrado. Você pode continuar o cadastro.",
      "text-primary"
    );

  } catch (erro) {
    console.error("Erro ao consultar código de barras:", erro);

    atualizarFeedbackCodigo(
      "Não foi possível consultar o código no estoque.",
      "text-danger"
    );

  } finally {
    consultaCodigoEmAndamento = false;
  }
}

// ==========================================
// EVENTOS DO CAMPO DE CÓDIGO DE BARRAS
// ==========================================

if (codigoBarras) {
  codigoBarras.addEventListener("change", () => {
    buscarPecaPorCodigoBarras(codigoBarras.value);
  });

  codigoBarras.addEventListener("keydown", evento => {
    if (evento.key === "Enter") {
      evento.preventDefault();
      buscarPecaPorCodigoBarras(codigoBarras.value);
    }
  });
}

// ==========================================
// SALVAR NOVA PEÇA
// ==========================================

async function salvarPeca() {
  const dados = obterDadosFormulario(false);

  const {
    usuario,
    userId,
    perfil
  } = await obterContextoOficina();

  const contadorRef = obterReferenciaContador(userId);
  const pecaRef = doc(collection(db, "pecas"));

  const movimentacaoRef = doc(
    collection(db, "movimentacoesEstoque")
  );

  const indiceBarrasRef = dados.codigoBarras
    ? obterReferenciaIndiceBarras(userId, dados.codigoBarras)
    : null;

  await runTransaction(db, async transaction => {
    const contadorSnap = await transaction.get(contadorRef);

    let indiceSnap = null;

    if (indiceBarrasRef) {
      indiceSnap = await transaction.get(indiceBarrasRef);
    }

    if (indiceSnap?.exists()) {
      throw new Error(
        "Este código de barras já está cadastrado em outra peça."
      );
    }

    const ultimoNumero = contadorSnap.exists()
      ? contadorSnap.data().ultimoNumero || 0
      : 0;

    const proximoNumero = ultimoNumero + 1;

    const codigo = "PEC" +
      String(proximoNumero).padStart(6, "0");

    transaction.set(pecaRef, {
      userId,

      codigoInterno: codigo,
      codigoBarras: dados.codigoBarras,

      nome: dados.nome,
      categoria: dados.categoria,
      marca: dados.marca,

      quantidade: dados.quantidade,
      estoqueMinimo: dados.estoqueMinimo,

      precoCusto: dados.precoCusto,
      precoVenda: dados.precoVenda,

      fornecedor: dados.fornecedor,

      criadoEm: serverTimestamp(),
      criadoPor: usuario.uid
    });

    transaction.set(contadorRef, {
      userId,
      ultimoNumero: proximoNumero,
      atualizadoEm: serverTimestamp()
    });

    if (indiceBarrasRef) {
      transaction.set(indiceBarrasRef, {
        userId,
        pecaId: pecaRef.id,
        codigoBarras: dados.codigoBarras,
        criadoEm: serverTimestamp()
      });
    }

    if (dados.quantidade > 0) {
      transaction.set(movimentacaoRef, {
        userId,
        pecaId: pecaRef.id,
        codigoInterno: codigo,
        nomePeca: dados.nome,

        tipo: "entrada",
        motivo: "cadastro_inicial",

        quantidade: dados.quantidade,
        saldoAnterior: 0,
        saldoAtual: dados.quantidade,

        criadoPor: usuario.uid,
        perfilResponsavel: perfil,

        criadoEm: serverTimestamp()
      });
    }
  });
}

// ==========================================
// ATUALIZAR PEÇA E REGISTRAR HISTÓRICO
// ==========================================


async function atualizarPeca(pecaId) {
  const dados = obterDadosFormulario(true);
  const movimentacao = obterDadosMovimentacao();

  const {
    usuario,
    userId,
    perfil
  } = await obterContextoOficina();

  const pecaRef = doc(db, "pecas", pecaId);

  const camposAuditaveis = [
    "nome",
    "categoria",
    "marca",
    "estoqueMinimo",
    "precoCusto",
    "precoVenda",
    "fornecedor"
  ];

  await runTransaction(db, async transaction => {
    const pecaSnap = await transaction.get(pecaRef);

    if (!pecaSnap.exists()) {
      throw new Error("A peça não foi encontrada.");
    }

    const pecaAtual = pecaSnap.data();

    if (pecaAtual.userId !== userId) {
      throw new Error("Você não tem permissão para editar esta peça.");
    }

    const atualizacoes = {};
    const alteracoes = [];

    camposAuditaveis.forEach(campo => {
      const valorAnterior = pecaAtual[campo] ?? (
        typeof dados[campo] === "number" ? 0 : ""
      );

      const valorNovo = dados[campo];

      if (valorAnterior !== valorNovo) {
        atualizacoes[campo] = valorNovo;

        alteracoes.push({
          campo,
          valorAnterior,
          valorNovo
        });
      }
    });

    const houveMovimentacao = movimentacao.quantidade > 0;

    if (alteracoes.length === 0 && !houveMovimentacao) {
      throw new Error("Nenhuma alteração foi realizada.");
    }

    // Registrar auditoria das alterações cadastrais.
    alteracoes.forEach(alteracao => {
      const eventoRef = doc(
        collection(db, "movimentacoesEstoque")
      );

      transaction.set(eventoRef, {
        userId,
        pecaId,
        codigoInterno: pecaAtual.codigoInterno,
        nomePeca: dados.nome,

        tipo: "edicao",
        motivo: "edicao_cadastro",

        campo: alteracao.campo,
        valorAnterior: alteracao.valorAnterior,
        valorNovo: alteracao.valorNovo,

        criadoPor: usuario.uid,
        perfilResponsavel: perfil,

        criadoEm: serverTimestamp()
      });
    });

    if (houveMovimentacao) {
      registrarMovimentacaoEstoque({
        transaction,
        pecaRef,
        peca: pecaAtual,

        quantidade: movimentacao.quantidade,
        tipo: movimentacao.tipo,

        userId,
        usuarioUid: usuario.uid,
        perfilResponsavel: perfil,

        motivo: "ajuste_estoque",
        justificativa: movimentacao.justificativa,

        nomePeca: dados.nome,
        atualizacoesPeca: atualizacoes
      });

    } else {
      // Edição cadastral sem alteração de estoque.
      transaction.update(pecaRef, {
        ...atualizacoes,
        atualizadoEm: serverTimestamp(),
        atualizadoPor: usuario.uid
      });
    }
  });
}


// ==========================================
// INATIVAR PEÇA
// ==========================================

async function excluirPeca(pecaId) {
  const peca = pecasCarregadas.find(item => item.id === pecaId);

  if (!peca) {
    throw new Error("Peça não encontrada na listagem.");
  }

  const confirmacao = confirm(
    `Deseja inativar esta peça?\n\n` +
    `${peca.codigoInterno} - ${peca.nome}\n` +
    `Estoque atual: ${Number(peca.quantidade || 0)}\n\n` +
    "Ela sairá da lista e o histórico será preservado."
  );

  if (!confirmacao) {
    return false;
  }

  const { usuario, userId, perfil } = await obterContextoOficina();

  if (perfil !== "administrador") {
    throw new Error("Somente o administrador pode inativar peças.");
  }

  const pecaRef = doc(db, "pecas", pecaId);

  await runTransaction(db, async transaction => {
    const pecaSnap = await transaction.get(pecaRef);

    if (!pecaSnap.exists()) {
      throw new Error("A peça já não existe no banco de dados.");
    }

    if (pecaSnap.data().userId !== userId) {
      throw new Error("Você não tem permissão para inativar esta peça.");
    }

    transaction.update(pecaRef, {
      ativo: false,
      atualizadoEm: serverTimestamp(),
      atualizadoPor: usuario.uid
    });
  });

  return true;
}

// ==========================================
// ABRIR EDIÇÃO PELA TABELA
// ==========================================

function abrirEdicaoPeca(pecaId) {
  const peca = pecasCarregadas.find(item => item.id === pecaId);

  if (!peca) {
    alert("Não foi possível localizar esta peça.");
    return;
  }

  preencherFormularioEdicao(peca);

  bootstrap.Modal.getOrCreateInstance(modalPeca).show();
}

// ==========================================
// AÇÕES DA TABELA
// ==========================================

if (listaPecas) {
  listaPecas.addEventListener("click", async evento => {
    const botao = evento.target.closest("button[data-acao]");

    if (!botao) return;

    const acao = botao.dataset.acao;
    const pecaId = botao.dataset.id;

    if (!pecaId) return;

    if (acao === "editar") {
      abrirEdicaoPeca(pecaId);
      return;
    }

    if (acao === "excluir") {
      try {
        botao.disabled = true;

        const excluida = await excluirPeca(pecaId);

        if (excluida) {
          alert("Peça inativada com sucesso!");
          await carregarPecas();
        }

      } catch (erro) {
        console.error("Erro ao inativar peça:", erro);
        alert(erro.code ? "Não foi possível inativar a peça. Tente novamente. Se o erro continuar, contate a administração da oficina." : erro.message);

      } finally {
        botao.disabled = false;
      }
    }
  });
}

// ==========================================
// BOTÃO SALVAR / ATUALIZAR
// ==========================================

if (btnSalvarPeca && formPeca) {
  btnSalvarPeca.addEventListener("click", async () => {
    const estavaEditando = Boolean(pecaEmEdicaoId);

    try {
      btnSalvarPeca.disabled = true;

      btnSalvarPeca.innerHTML = `
        <span class="spinner-border spinner-border-sm me-2"></span>
        Salvando...
      `;

      if (estavaEditando) {
        await atualizarPeca(pecaEmEdicaoId);

        alert("Peça atualizada com sucesso!");
      } else {
        await salvarPeca();

        alert("Peça cadastrada com sucesso!");
      }

      bootstrap.Modal.getOrCreateInstance(modalPeca).hide();

      await carregarPecas();

    } catch (erro) {
      console.error("Erro ao salvar peça:", erro);

      alert(
        erro.code
        ? "Não foi possível salvar a peça. Tente novamente. Se o erro continuar, contate a administração da oficina."
        : erro.message
      );

    } finally {
      btnSalvarPeca.disabled = false;

      atualizarModoFormulario(Boolean(pecaEmEdicaoId));
    }
  });
}

// ==========================================
// TIPO DE MOVIMENTAÇÃO
// ==========================================

if (tipoMovimentacaoEstoque) {
  tipoMovimentacaoEstoque.addEventListener(
    "change",
    atualizarCampoJustificativa
  );
}

// ==========================================
// PESQUISA DA TABELA
// ==========================================

if (pesquisaPecas) {
  pesquisaPecas.addEventListener("input", renderizarPecas);
}

// ==========================================
// FILTROS DOS INDICADORES
// ==========================================

document.querySelectorAll(".stat-card[data-filtro]").forEach(card => {
  
  function aplicarFiltro() {
    filtroStatus = card.dataset.filtro;
    
    renderizarPecas();
    
    document.getElementById("secaoListaPecas")?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }
  
  card.addEventListener("click", aplicarFiltro);
  
  card.addEventListener("keydown", evento => {
    if (evento.key === "Enter" || evento.key === " ") {
      evento.preventDefault();
      aplicarFiltro();
    }
  });
  
});

// ==========================================
// LEITOR DE CÓDIGO NA PESQUISA
// ==========================================

if (btnLerCodigoPesquisa) {
  btnLerCodigoPesquisa.addEventListener("click", () => {
    if (typeof window.abrirLeitorCodigo !== "function") {
      alert("O leitor de código ainda não está disponível.");
      return;
    }

    window.abrirLeitorCodigo(codigo => {
      pesquisaPecas.value = codigo;
      renderizarPecas();
    });
  });
}

// ==========================================
// LEITOR DE CÓDIGO NO CADASTRO
// ==========================================

if (btnLerCodigoPeca) {
  btnLerCodigoPeca.addEventListener("click", () => {
    if (typeof window.abrirLeitorCodigo !== "function") {
      alert("O leitor de código ainda não está disponível.");
      return;
    }

    if (pecaEmEdicaoId) {
      alert("O código de barras não pode ser alterado durante a edição.");
      return;
    }

    window.abrirLeitorCodigo(codigo => {
      codigoBarras.value = codigo;

      buscarPecaPorCodigoBarras(codigo);
    });
  });
}

// ==========================================
// ABERTURA E FECHAMENTO DO MODAL
// ==========================================

if (modalPeca) {
  modalPeca.addEventListener("show.bs.modal", () => {
    if (!pecaEmEdicaoId) {
      formPeca.reset();
      codigoInterno.value = "";
      codigoBarras.readOnly = false;

      atualizarModoFormulario(false);
      atualizarFeedbackCodigo("");

      atualizarCodigoPreview();
    }
  });

  modalPeca.addEventListener("hidden.bs.modal", () => {
    redefinirFormulario();
  });
}

// ==========================================
// AUTENTICAÇÃO E CARREGAMENTO INICIAL
// ==========================================

onAuthStateChanged(auth, usuario => {
  if (usuario) {
    carregarPecas();
  }
});
