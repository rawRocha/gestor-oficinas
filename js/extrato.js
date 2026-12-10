
import { auth, db } from "./firebase.js";

import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// ==========================================
// ELEMENTOS
// ==========================================

const modalExtrato = document.getElementById("modalExtratoEstoque");
const conteudoExtrato = document.getElementById("conteudoExtrato");
const totalRegistros = document.getElementById("totalRegistrosExtrato");
const btnAtualizar = document.getElementById("btnAtualizarExtrato");

let carregamentoEmAndamento = false;

// ==========================================
// CONTEXTO DA OFICINA E NOMES
// ==========================================

async function obterContextoOficina() {
  const usuario = auth.currentUser;

  if (!usuario) {
    throw new Error("Usuário não autenticado.");
  }

  const acessoSnap = await getDoc(
    doc(db, "acessosFuncionarios", usuario.uid)
  );

  let userId = usuario.uid;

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

    const funcionarioSnap = await getDoc(
      doc(db, "funcionarios", acesso.funcionarioId)
    );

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
  }

  const oficinaSnap = await getDoc(
    doc(db, "oficina", userId)
  );

  if (!oficinaSnap.exists()) {
    throw new Error("Oficina não encontrada.");
  }

  const nomesResponsaveis = {};

  const dadosOficina = oficinaSnap.data();

  nomesResponsaveis[userId] =
    dadosOficina.nome || "Administrador";

  const consultaFuncionarios = query(
    collection(db, "funcionarios"),
    where("userId", "==", userId)
  );

  const funcionariosSnap = await getDocs(consultaFuncionarios);

  funcionariosSnap.forEach(documento => {
    const funcionario = documento.data();

    if (funcionario.authUid && funcionario.nome) {
      nomesResponsaveis[funcionario.authUid] = funcionario.nome;
    }
  });

  return {
    userId,
    nomesResponsaveis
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

function formatarData(timestamp) {
  if (!timestamp) {
    return "Data não disponível";
  }

  let data;

  if (typeof timestamp.toDate === "function") {
    data = timestamp.toDate();
  } else if (timestamp.seconds) {
    data = new Date(timestamp.seconds * 1000);
  } else {
    data = new Date(timestamp);
  }

  if (Number.isNaN(data.getTime())) {
    return "Data não disponível";
  }

  return data.toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short"
  });
}

function formatarValor(valor) {
  if (valor === null || valor === undefined || valor === "") {
    return "—";
  }

  if (typeof valor === "number") {
    return valor.toLocaleString("pt-BR", {
      maximumFractionDigits: 2
    });
  }

  return String(valor);
}

// ==========================================
// IDENTIFICAR RESPONSÁVEL
// ==========================================

function obterNomeResponsavel(movimentacao, nomesResponsaveis) {
  const uid = movimentacao.criadoPor;

  if (!uid) {
    return "Responsável não informado";
  }

  return nomesResponsaveis[uid] || "Nome não encontrado";
}

// ==========================================
// IDENTIFICAR TIPO DO REGISTRO
// ==========================================

function obterTipoRegistro(movimentacao) {
  if (movimentacao.tipo === "entrada") {
    return {
      titulo: movimentacao.motivo === "cadastro_inicial"
        ? "Cadastro inicial"
        : "Entrada de estoque",
      classe: "text-success",
      icone: "bi-box-arrow-in-down"
    };
  }

  if (movimentacao.tipo === "saida") {
    return {
      titulo: "Saída de estoque",
      classe: "text-danger",
      icone: "bi-box-arrow-up"
    };
  }

  if (movimentacao.tipo === "edicao") {
    return {
      titulo: "Alteração cadastral",
      classe: "text-primary",
      icone: "bi-pencil-square"
    };
  }

  return {
    titulo: movimentacao.tipo || "Movimentação",
    classe: "text-secondary",
    icone: "bi-clock-history"
  };
}

// ==========================================
// RENDERIZAR REGISTROS
// ==========================================

function renderizarExtrato(movimentacoes, nomesResponsaveis) {
  if (!conteudoExtrato) return;

  if (totalRegistros) {
    totalRegistros.textContent = movimentacoes.length;
  }

  if (movimentacoes.length === 0) {
    conteudoExtrato.innerHTML = `
      <div class="text-center text-secondary py-5">
        <i class="bi bi-journal-x fs-1 d-block mb-2"></i>
        Nenhuma movimentação encontrada.
      </div>
    `;

    return;
  }

  conteudoExtrato.innerHTML = movimentacoes.map(movimentacao => {
    const tipo = obterTipoRegistro(movimentacao);

    const nomePeca = escaparHtml(
      movimentacao.nomePeca || "Peça não identificada"
    );

    const codigo = escaparHtml(
      movimentacao.codigoInterno || "—"
    );

    const responsavel = escaparHtml(
      obterNomeResponsavel(movimentacao, nomesResponsaveis)
    );

    let detalhes = "";

    if (
      movimentacao.tipo === "entrada" ||
      movimentacao.tipo === "saida"
    ) {
      detalhes = `
        <div class="row g-2 mt-2">

          <div class="col-4">
            <small class="text-secondary d-block">Quantidade</small>
            <strong>${formatarValor(movimentacao.quantidade)}</strong>
          </div>

          <div class="col-4">
            <small class="text-secondary d-block">Saldo anterior</small>
            <strong>${formatarValor(movimentacao.saldoAnterior)}</strong>
          </div>

          <div class="col-4">
            <small class="text-secondary d-block">Saldo atual</small>
            <strong>${formatarValor(movimentacao.saldoAtual)}</strong>
          </div>

        </div>

        ${
          movimentacao.justificativa
            ? `
              <div class="mt-2">
                <small class="text-secondary d-block">Justificativa</small>
                <span>${escaparHtml(movimentacao.justificativa)}</span>
              </div>
            `
            : ""
        }

        ${
          movimentacao.servicoId
            ? `
              <div class="mt-2">
                <small class="text-secondary d-block">Moto</small>
                <strong>${escaparHtml(movimentacao.placaMoto || "Placa não informada")}</strong>
              </div>
            `
            : ""
        }
      `;
    }

    if (movimentacao.tipo === "edicao") {
      detalhes = `
        <div class="mt-2 p-2 bg-body-tertiary rounded">

          <small class="text-secondary d-block mb-1">
            Campo alterado: ${escaparHtml(movimentacao.campo || "—")}
          </small>

          <div class="row g-2">

            <div class="col-6">
              <small class="text-secondary d-block">Valor anterior</small>
              <strong>${escaparHtml(formatarValor(movimentacao.valorAnterior))}</strong>
            </div>

            <div class="col-6">
              <small class="text-secondary d-block">Novo valor</small>
              <strong>${escaparHtml(formatarValor(movimentacao.valorNovo))}</strong>
            </div>

          </div>

        </div>
      `;
    }

    return `
      <div class="border rounded p-3 mb-3">

        <div class="d-flex justify-content-between flex-wrap gap-2">

          <div>
            <div class="${tipo.classe} fw-semibold">
              <i class="bi ${tipo.icone} me-1"></i>
              ${escaparHtml(tipo.titulo)}
            </div>

            <div class="fw-bold mt-1">
              ${nomePeca}
            </div>

            <small class="text-secondary">
              ${codigo}
            </small>
          </div>

          <div class="text-md-end">
            <small class="text-secondary d-block">
              ${formatarData(movimentacao.criadoEm)}
            </small>

            <small class="text-secondary">
              ${escaparHtml(movimentacao.perfilResponsavel || "—")}
            </small>
          </div>

        </div>

        ${detalhes}

        <div class="mt-2 pt-2 border-top">
          <small class="text-secondary">
            Responsável: ${responsavel}
          </small>
        </div>

      </div>
    `;
  }).join("");
}

// ==========================================
// CARREGAR EXTRATO
// ==========================================

async function carregarExtrato() {
  if (carregamentoEmAndamento || !conteudoExtrato) {
    return;
  }

  carregamentoEmAndamento = true;

  if (btnAtualizar) {
    btnAtualizar.disabled = true;
  }

  conteudoExtrato.innerHTML = `
    <div class="text-center text-secondary py-5">
      <div class="spinner-border spinner-border-sm me-2"></div>
      Carregando movimentações...
    </div>
  `;

  try {
    const {
      userId,
      nomesResponsaveis
    } = await obterContextoOficina();

    const consulta = query(
      collection(db, "movimentacoesEstoque"),
      where("userId", "==", userId)
    );

    const resultado = await getDocs(consulta);

    const movimentacoes = resultado.docs.map(documento => ({
      id: documento.id,
      ...documento.data()
    }));

    movimentacoes.sort((a, b) => {
      const dataA = a.criadoEm?.seconds || 0;
      const dataB = b.criadoEm?.seconds || 0;

      return dataB - dataA;
    });

    renderizarExtrato(movimentacoes, nomesResponsaveis);

  } catch (erro) {
    console.error("Erro ao carregar extrato:", erro);

    conteudoExtrato.innerHTML = `
      <div class="alert alert-danger mb-0">
        Não foi possível carregar o extrato.
        <br>
        <small>${escaparHtml(erro.message)}</small>
      </div>
    `;

  } finally {
    carregamentoEmAndamento = false;

    if (btnAtualizar) {
      btnAtualizar.disabled = false;
    }
  }
}

// ==========================================
// EVENTOS
// ==========================================

if (modalExtrato) {
  modalExtrato.addEventListener("show.bs.modal", () => {
    carregarExtrato();
  });
}

if (btnAtualizar) {
  btnAtualizar.addEventListener("click", () => {
    carregarExtrato();
  });
}

onAuthStateChanged(auth, usuario => {
  if (!usuario && totalRegistros) {
    totalRegistros.textContent = "0";
  }
});

console.log("Módulo de extrato iniciado.");
