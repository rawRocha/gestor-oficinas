
import { auth, db } from "./firebase.js";

import {
    collection,
    getDocs,
    query,
    where,
    doc,
    getDoc,
    serverTimestamp,
    writeBatch
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

// ==========================================
// ELEMENTOS
// ==========================================

const calendario = document.getElementById("calendarioServicos");
const tituloMes = document.getElementById("mesAnoCalendarioServico");

const btnMesAnterior = document.getElementById("btnMesAnteriorServico");
const btnProximoMes = document.getElementById("btnProximoMesServico");

const areaFormulario = document.getElementById("areaFormularioServico");
const formularioConteudo = document.getElementById("formularioServicoConteudo");

const tabelaServicos = document.getElementById("tabelaServicos");
const pesquisaServicos = document.getElementById("pesquisaServicos");
const filtroStatus = document.getElementById("filtroStatusServicos");
const mensagemServicos = document.getElementById("mensagemServicos");

// ==========================================
// ESTADO
// ==========================================

let userIdOficina = null;
let funcionarioId = null;
let nomeResponsavel = "";

let servicos = [];

let mesAtual = new Date();
let dataSelecionada = null;

// ==========================================
// UTILITÁRIOS
// ==========================================

function obterDataLocal(data = new Date()) {

    const ano = data.getFullYear();
    const mes = String(data.getMonth() + 1).padStart(2, "0");
    const dia = String(data.getDate()).padStart(2, "0");

    return `${ano}-${mes}-${dia}`;
}

function formatarData(data) {

    if (!data) return "-";

    const [ano, mes, dia] = data.split("-");

    return `${dia}/${mes}/${ano}`;
}

function escaparHTML(valor = "") {

    return String(valor).replace(/[&<>"']/g, caractere => {

        const caracteres = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return caracteres[caractere];

    });
}

function formatarValor(valor) {

    return Number(valor || 0).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL"
    });
}

function normalizarTexto(texto) {

    return String(texto || "").toLowerCase().trim();
}

// ==========================================
// LINK PÚBLICO DE ACOMPANHAMENTO
// ==========================================

function obterLinkAcompanhamento(token) {

    const url = new URL(
        "./acompanhar-servico.html",
        window.location.href
    );

    url.searchParams.set("token", token);

    return url.href;

}

// ==========================================
// MENSAGENS
// ==========================================

function exibirMensagem(texto, tipo = "info") {

    mensagemServicos.textContent = texto;

    mensagemServicos.className =
        `alert alert-${tipo} mt-3 mb-0`;

}

function limparMensagem() {

    mensagemServicos.textContent = "";
    mensagemServicos.className = "";

}

// ==========================================
// IDENTIFICAR OFICINA E RESPONSÁVEL
// ==========================================

async function obterContextoUsuario(usuario) {

    const acessoRef = doc(
        db,
        "acessosFuncionarios",
        usuario.uid
    );

    const acessoSnap = await getDoc(acessoRef);

    // Funcionário
    if (acessoSnap.exists()) {

        const acesso = acessoSnap.data();

        if (
            acesso.authUid !== usuario.uid ||
            acesso.acessoAtivado !== true ||
            !acesso.userId ||
            !acesso.funcionarioId
        ) {
            throw new Error("Acesso de funcionário inválido ou desativado.");
        }

        userIdOficina = acesso.userId;
        funcionarioId = acesso.funcionarioId;

        const funcionarioRef = doc(
            db,
            "funcionarios",
            funcionarioId
        );

        const funcionarioSnap = await getDoc(funcionarioRef);

        if (!funcionarioSnap.exists()) {
            throw new Error("Funcionário não encontrado.");
        }

        const dadosFuncionario = funcionarioSnap.data();

        if (
            dadosFuncionario.userId !== userIdOficina ||
            dadosFuncionario.authUid !== usuario.uid ||
            dadosFuncionario.status !== "ativo"
        ) {
            throw new Error("O vínculo do funcionário não está válido.");
        }

        nomeResponsavel = dadosFuncionario.nome || "Funcionário";

    } else {

        // Proprietário da oficina
        userIdOficina = usuario.uid;
        funcionarioId = null;
        nomeResponsavel = "Proprietário";

    }

}

// ==========================================
// CARREGAR AGENDAMENTOS
// ==========================================

async function carregarServicos() {

    try {

        tabelaServicos.innerHTML = `
      <tr>
        <td colspan="6" class="text-center text-muted py-3">
          Carregando agendamentos...
        </td>
      </tr>
    `;

        const consulta = query(
            collection(db, "servicos"),
            where("userId", "==", userIdOficina)
        );

        const resultado = await getDocs(consulta);

        servicos = resultado.docs.map(documento => ({
            id: documento.id,
            ...documento.data()
        }));

        servicos.sort((a, b) => {

            const dataA = `${a.data || ""} ${a.horario || ""}`;
            const dataB = `${b.data || ""} ${b.horario || ""}`;

            return dataB.localeCompare(dataA);

        });

        renderizarCalendario();
        renderizarTabelaServicos();

    } catch (erro) {

        console.error("Erro ao carregar serviços:", erro);

        tabelaServicos.innerHTML = `
      <tr>
        <td colspan="6" class="text-center text-danger py-3">
          Não foi possível carregar os agendamentos.
        </td>
      </tr>
    `;

        exibirMensagem(
            "Erro ao consultar os agendamentos. Verifique as regras do Firestore.",
            "danger"
        );

    }

}

// ==========================================
// CALENDÁRIO
// ==========================================

function renderizarCalendario() {

    const ano = mesAtual.getFullYear();
    const mes = mesAtual.getMonth();

    const primeiroDia = new Date(ano, mes, 1);
    const ultimoDia = new Date(ano, mes + 1, 0);

    const nomesMeses = [
        "Janeiro", "Fevereiro", "Março",
        "Abril", "Maio", "Junho",
        "Julho", "Agosto", "Setembro",
        "Outubro", "Novembro", "Dezembro"
    ];

    tituloMes.textContent = `${nomesMeses[mes]} de ${ano}`;

    const diasSemana = [
        "Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"
    ];

    let html = "";

    diasSemana.forEach(dia => {

        html += `
      <div class="small fw-bold text-muted py-2">
        ${dia}
      </div>
    `;

    });

    // Espaços antes do primeiro dia
    for (let i = 0; i < primeiroDia.getDay(); i++) {

        html += `<div></div>`;

    }

    const hoje = obterDataLocal();

    for (let dia = 1; dia <= ultimoDia.getDate(); dia++) {

        const data = `${ano}-${String(mes + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;

        const quantidade = servicos.filter(servico =>
            servico.data === data &&
            servico.status !== "cancelado"
        ).length;

        const selecionada = data === dataSelecionada;
        const dataPassada = data < hoje;

        let classes = "btn btn-sm w-100 py-2 position-relative";

        if (selecionada) {

            classes += " btn-primary";

        } else if (quantidade > 0) {

            classes += " btn-warning";

        } else {

            classes += " btn-outline-secondary";

        }

        html += `
      <button
        type="button"
        class="${classes}"
        data-data="${data}"
        ${dataPassada ? "disabled" : ""}
        aria-label="${dia} de ${nomesMeses[mes]}"
      >
        ${dia}

        ${quantidade > 0
                ? `<span class="d-block small">${quantidade} ag.</span>`
                : ""
            }
      </button>
    `;

    }

    calendario.innerHTML = html;

}

// ==========================================
// SELECIONAR DATA
// ==========================================

function selecionarData(data) {

    dataSelecionada = data;

    limparMensagem();

    renderizarCalendario();
    renderizarFormularioServico();

    areaFormulario.style.display = "block";

    areaFormulario.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });

}

// ==========================================
// FORMULÁRIO DE AGENDAMENTO
// ==========================================

function renderizarFormularioServico() {

    formularioConteudo.innerHTML = `

    <div class="d-flex justify-content-between align-items-center mb-3">

      <div>
        <h5 class="mb-1">
          Novo agendamento
        </h5>

        <small class="text-muted">
          Data selecionada: ${formatarData(dataSelecionada)}
        </small>
      </div>

      <button
        type="button"
        class="btn btn-outline-secondary btn-sm"
        id="btnFecharFormularioServico"
      >
        <i class="bi bi-x-lg"></i>
      </button>

    </div>

    <form id="formNovoServico">

      <div class="row g-3">

        <div class="col-md-6">
          <label class="form-label">Nome do proprietário *</label>

          <input
            type="text"
            class="form-control"
            id="nomeClienteServico"
            maxlength="100"
            required
          >
        </div>

        <div class="col-md-6">
          <label class="form-label">WhatsApp *</label>

          <input
            type="tel"
            class="form-control"
            id="whatsappClienteServico"
            placeholder="(00) 00000-0000"
            maxlength="20"
            required
          >
        </div>

        <div class="col-md-4">
          <label class="form-label">Marca da motocicleta *</label>

          <input
            type="text"
            class="form-control"
            id="marcaMotoServico"
            maxlength="50"
            required
          >
        </div>

        <div class="col-md-4">
          <label class="form-label">Modelo *</label>

          <input
            type="text"
            class="form-control"
            id="modeloMotoServico"
            maxlength="80"
            required
          >
        </div>

        <div class="col-md-2">
          <label class="form-label">Ano</label>

          <input
            type="number"
            class="form-control"
            id="anoMotoServico"
            min="1900"
            max="2100"
          >
        </div>

        <div class="col-md-2">
          <label class="form-label">Placa *</label>

          <input
            type="text"
            class="form-control text-uppercase"
            id="placaMotoServico"
            maxlength="10"
            required
          >
        </div>

        <div class="col-md-4">
            <label class="form-label">KM atual</label>

            <input
                type="number"
                class="form-control"
                id="kmAtualMotoServico"
                min="0"
                step="1"
                placeholder="Ex.: 18500"
            >
        </div>

        <div class="col-md-6">
          <label class="form-label">Data do agendamento</label>

          <input
            type="date"
            class="form-control"
            value="${dataSelecionada}"
            disabled
          >
        </div>

        <div class="col-md-6">
          <label class="form-label">Horário *</label>

          <input
            type="time"
            class="form-control"
            id="horarioServico"
            required
          >
        </div>

        <div class="col-12">
          <label class="form-label">Descrição inicial do serviço *</label>

          <textarea
            class="form-control"
            id="descricaoServico"
            rows="3"
            maxlength="1000"
            placeholder="Ex.: Revisão geral, troca de óleo, verificação dos freios..."
            required
          ></textarea>
        </div>

        <div class="col-md-6">
          <label class="form-label">Valor estimado (R$)</label>

          <input
            type="text"
            inputmode="decimal"
            class="form-control"
            id="valorServico"
            placeholder="0,00"
          >
        </div>

        <div class="col-12">
          <label class="form-label">Observações</label>

          <textarea
            class="form-control"
            id="observacoesServico"
            rows="2"
            maxlength="1000"
          ></textarea>
        </div>

        <div class="col-12">
          <button
            type="submit"
            class="btn btn-primary w-100"
            id="btnSalvarServico"
          >
            <i class="bi bi-calendar-check me-2"></i>
            Salvar agendamento
          </button>
        </div>

      </div>

    </form>

    <div id="mensagemFormularioServico"></div>

  `;

    document
        .getElementById("btnFecharFormularioServico")
        .addEventListener("click", () => {

            areaFormulario.style.display = "none";

            dataSelecionada = null;

            renderizarCalendario();

        });

    document
        .getElementById("formNovoServico")
        .addEventListener("submit", salvarServico);

}

// ==========================================
// CADASTRAR AGENDAMENTO
// ==========================================

async function salvarServico(evento) {

    evento.preventDefault();

    const formulario = evento.currentTarget;

    const botao = document.getElementById("btnSalvarServico");
    const mensagem = document.getElementById("mensagemFormularioServico");

    const nomeCliente = document
        .getElementById("nomeClienteServico")
        .value.trim();

    const whatsappOriginal = document
        .getElementById("whatsappClienteServico")
        .value.trim();

    const whatsapp = whatsappOriginal.replace(/\D/g, "");

    const marca = document
        .getElementById("marcaMotoServico")
        .value.trim();

    const modelo = document
        .getElementById("modeloMotoServico")
        .value.trim();

    const ano = document
        .getElementById("anoMotoServico")
        .value;

    const placa = document
        .getElementById("placaMotoServico")
        .value.trim().toUpperCase();

    const kmAtualTexto = document
        .getElementById("kmAtualMotoServico")
        .value.trim();

    const kmAtual = kmAtualTexto === ""
        ? null
        : Number(kmAtualTexto);

    if (
        kmAtual !== null &&
        (!Number.isSafeInteger(kmAtual) || kmAtual < 0)
    ) {
        mensagem.innerHTML = `
        <div class="alert alert-warning mt-3">
            Informe um KM atual válido.
        </div>
    `;

        return;
    }

    const horario = document
        .getElementById("horarioServico")
        .value;

    const descricao = document
        .getElementById("descricaoServico")
        .value.trim();

    const valorTexto = document
        .getElementById("valorServico")
        .value.trim();

    const observacoes = document
        .getElementById("observacoesServico")
        .value.trim();

    if (whatsapp.length < 10 || whatsapp.length > 13) {

        mensagem.innerHTML = `
      <div class="alert alert-warning mt-3">
        Informe um WhatsApp válido.
      </div>
    `;

        return;

    }

    let valor = 0;

    if (valorTexto) {

        const valorNormalizado = valorTexto
            .replace(/\./g, "")
            .replace(",", ".");

        valor = Number(valorNormalizado);

        if (!Number.isFinite(valor) || valor < 0) {

            mensagem.innerHTML = `
        <div class="alert alert-warning mt-3">
          Informe um valor estimado válido.
        </div>
      `;

            return;

        }

    }

    try {

        botao.disabled = true;

        botao.innerHTML = `
      <span class="spinner-border spinner-border-sm me-2"></span>
      Salvando...
    `;

        const usuario = auth.currentUser;

        console.log("VERIFICAÇÃO DO PROPRIETÁRIO:", {
            uid: usuario.uid,
            userIdOficina,
            funcionarioId,
            nomeResponsavel,
            mesmoUsuario: usuario.uid === userIdOficina
        });

        if (!usuario) {
            throw new Error("Sua sessão expirou.");
        }

        // ==========================================
        // CRIAR AGENDAMENTO E ACOMPANHAMENTO PÚBLICO
        // ==========================================

        // Gera um identificador único para o acompanhamento.
        const tokenPublico = crypto.randomUUID();

        // Gera os documentos antes de iniciar a gravação.
        const servicoRef = doc(collection(db, "servicos"));

        const consultaPublicaRef = doc(
            db,
            "consultasPublicas",
            tokenPublico
        );

        // Prepara a gravação conjunta.
        const lote = writeBatch(db);

        // Documento interno do serviço.
        lote.set(servicoRef, {

            userId: userIdOficina,

            tokenPublico: tokenPublico,

            cliente: {
                nome: nomeCliente,
                whatsapp: whatsappOriginal,
                whatsappNormalizado: whatsapp
            },

            motocicleta: {
                marca: marca,
                modelo: modelo,
                ano: ano ? Number(ano) : null,
                placa: placa,
                kmAtual: kmAtual
            },

            data: dataSelecionada,
            horario: horario,

            descricaoInicial: descricao,

            valorEstimado: valor,

            observacoes: observacoes,

            status: "agendado",

            criadoPorUid: usuario.uid,
            criadoPorNome: nomeResponsavel,
            funcionarioId: funcionarioId,

            criadoEm: serverTimestamp(),
            atualizadoEm: serverTimestamp()

        });

        // Documento público: somente informações necessárias
        // para o cliente acompanhar o andamento do serviço.
        lote.set(consultaPublicaRef, {

            userId: userIdOficina,

            servicoId: servicoRef.id,

            token: tokenPublico,

            clienteNome: nomeCliente,

            motocicleta: {
                marca: marca,
                modelo: modelo
            },

            data: dataSelecionada,

            horario: horario,

            status: "agendado",

            historico: [
                {
                    status: "agendado",
                    mensagem: "Agendamento realizado.",
                    criadoEm: new Date()
                }
            ],

            criadoEm: serverTimestamp(),

            atualizadoEm: serverTimestamp()

        });

        // Os dois documentos são gravados juntos.
        // Se uma das gravações falhar, nenhuma será confirmada.
        await lote.commit();

        // Monta o endereço usando o domínio atual.
        const linkAcompanhamento = obterLinkAcompanhamento(
            tokenPublico
        );

        console.log(
            "Link de acompanhamento gerado:",
            linkAcompanhamento
        );

        formulario.reset();

        exibirMensagem(
            "Agendamento cadastrado com sucesso!",
            "success"
        );

        dataSelecionada = null;

        areaFormulario.style.display = "none";

        await carregarServicos();

    } catch (erro) {

        console.error("Erro ao salvar agendamento:", erro);

        mensagem.innerHTML = `
      <div class="alert alert-danger mt-3">
        Não foi possível salvar o agendamento. Verifique sua conexão e as regras do Firestore.
      </div>
    `;

    } finally {

        botao.disabled = false;

        botao.innerHTML = `
      <i class="bi bi-calendar-check me-2"></i>
      Salvar agendamento
    `;

    }

}

// ==========================================
// STATUS
// ==========================================

function obterBadgeStatus(status) {

    const estados = {

        agendado: {
            texto: "Agendado",
            classe: "bg-primary"
        },

        andamento: {
            texto: "Em andamento",
            classe: "bg-warning text-dark"
        },

        concluido: {
            texto: "Concluído",
            classe: "bg-success"
        },

        cancelado: {
            texto: "Cancelado",
            classe: "bg-danger"
        }

    };

    const estado = estados[status] || {
        texto: status || "Indefinido",
        classe: "bg-secondary"
    };

    return `
    <span class="badge ${estado.classe}">
      ${escaparHTML(estado.texto)}
    </span>
  `;

}

// ==========================================
// RENDERIZAR TABELA
// ==========================================

function renderizarTabelaServicos() {

    const pesquisa = normalizarTexto(pesquisaServicos.value);
    const statusSelecionado = filtroStatus.value;

    const filtrados = servicos.filter(servico => {

        const cliente = servico.cliente || {};
        const moto = servico.motocicleta || {};

        const texto = normalizarTexto([
            cliente.nome,
            cliente.whatsapp,
            moto.marca,
            moto.modelo,
            moto.placa,
            servico.descricaoInicial,
            servico.data
        ].join(" "));

        const correspondePesquisa = texto.includes(pesquisa);

        const correspondeStatus =
            statusSelecionado === "todos" ||
            servico.status === statusSelecionado;

        return correspondePesquisa && correspondeStatus;

    });

    if (filtrados.length === 0) {

        tabelaServicos.innerHTML = `
      <tr>
        <td colspan="6" class="text-center text-muted py-4">
          Nenhum agendamento encontrado.
        </td>
      </tr>
    `;

        return;

    }

    tabelaServicos.innerHTML = filtrados.map(servico => {

        const cliente = servico.cliente || {};
        const moto = servico.motocicleta || {};

        return `
      <tr>

        <td>
          <div class="fw-semibold">
            ${escaparHTML(servico.horario || "-")}
          </div>

          <small class="text-muted">
            ${formatarData(servico.data)}
          </small>
        </td>

        <td>
          ${escaparHTML(cliente.nome || "-")}
          <small class="d-block text-muted">
            ${escaparHTML(cliente.whatsapp || "")}
          </small>
        </td>

        <td>
          ${escaparHTML(moto.marca || "")}
          ${escaparHTML(moto.modelo || "")}

          <small class="d-block text-muted">
            ${escaparHTML(moto.placa || "")}
          </small>
        </td>

        <td>
          ${escaparHTML(servico.descricaoInicial || "-")}
        </td>

        <td>
          ${obterBadgeStatus(servico.status)}
        </td>

        <td>
          <span class="text-muted small">—</span>
        </td>

      </tr>
    `;

    }).join("");

}

// ==========================================
// EVENTOS DO CALENDÁRIO
// ==========================================

calendario.addEventListener("click", evento => {

    const botao = evento.target.closest("[data-data]");

    if (!botao || botao.disabled) return;

    selecionarData(botao.dataset.data);

});

btnMesAnterior.addEventListener("click", () => {

    mesAtual.setMonth(mesAtual.getMonth() - 1);

    renderizarCalendario();

});

btnProximoMes.addEventListener("click", () => {

    mesAtual.setMonth(mesAtual.getMonth() + 1);

    renderizarCalendario();

});

// ==========================================
// EVENTOS DA LISTAGEM
// ==========================================

pesquisaServicos.addEventListener("input", renderizarTabelaServicos);

filtroStatus.addEventListener("change", renderizarTabelaServicos);

// ==========================================
// INICIALIZAÇÃO
// ==========================================

async function iniciarServicos(usuario) {

    try {

        await obterContextoUsuario(usuario);

        await carregarServicos();

    } catch (erro) {

        console.error("Erro ao iniciar agenda:", erro);

        exibirMensagem(
            erro.message || "Não foi possível iniciar a agenda.",
            "danger"
        );

    }

}

onAuthStateChanged(auth, usuario => {

    if (!usuario) {

        exibirMensagem(
            "Faça login para acessar a agenda.",
            "warning"
        );

        return;

    }

    iniciarServicos(usuario);

});
