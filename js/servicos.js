import { auth, db } from "./firebase.js";

import {
    collection,
    getDocs,
    query,
    where,
    doc,
    getDoc,
    serverTimestamp,
    writeBatch,
    runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
    registrarMovimentacaoEstoque
} from "./movimentacoes-estoque.js";

import {
    montarComprovanteHTML,
    baixarComprovantePDF,
    limparImpressaoComprovante
} from "./comprovante.js";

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

// Solicitação aceita que está sendo transformada em agendamento.
let solicitacaoAtual = null;

let servicoEmEvolucao = null;
let pecasDisponiveis = [];
let pecasSelecionadasTemporarias = [];
let servicosAdicionaisTemporarios = [];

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

function formatarDataHora(timestamp) {

    if (!timestamp) return "Data não disponível";

    const data = timestamp.toDate
        ? timestamp.toDate()
        : new Date(timestamp);

    if (Number.isNaN(data.getTime())) {
        return "Data não disponível";
    }

    return data.toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });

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
            "Não foi possível consultar os agendamentos. Tente novamente. Se o erro continuar, contate a administração da oficina.",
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
        "Abril", "Maio", "Junho", "Julho",
        "Agosto", "Setembro", "Outubro",
        "Novembro", "Dezembro"
    ];

    tituloMes.textContent = `${nomesMeses[mes]} de ${ano}`;

    const diasSemana = [
        "Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"
    ];

    let html = `
        <style>
            #calendarioServicos .cal-semana {
                padding: .4rem 0;
                font-size: .7rem;
                font-weight: 700;
                letter-spacing: .04em;
                text-transform: uppercase;
                color: var(--bs-secondary-color, #6c757d);
            }
            #calendarioServicos .cal-dia {
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                gap: 2px;
                width: 100%;
                min-height: 54px;
                padding: 4px 0;
                border: 1px solid var(--bs-border-color, #dee2e6);
                border-radius: 12px;
                background: var(--bs-body-bg, #fff);
                color: var(--bs-body-color, #212529);
                font-weight: 600;
                line-height: 1.1;
                transition: transform .15s, box-shadow .15s, border-color .15s;
            }
            #calendarioServicos .cal-dia:not(:disabled):hover {
                transform: translateY(-2px);
                border-color: #0d6efd;
                box-shadow: 0 4px 12px rgba(13, 110, 253, .18);
            }
            #calendarioServicos .cal-dia:focus-visible {
                outline: 3px solid rgba(13, 110, 253, .45);
                outline-offset: 1px;
            }
            #calendarioServicos .cal-dia:disabled {
                border-color: transparent;
                background: var(--bs-tertiary-bg, #f8f9fa);
                opacity: .45;
                cursor: default;
            }
            #calendarioServicos .cal-hoje {
                border: 2px solid #0d6efd;
                color: #0d6efd;
            }
            #calendarioServicos .cal-agendado {
                border-color: #ffc107;
                background: rgba(255, 193, 7, .14);
            }
            #calendarioServicos .cal-selecionado {
                border-color: #0d6efd;
                background: #0d6efd;
                color: #fff;
            }
            #calendarioServicos .cal-qtd {
                padding: 1px 6px;
                border-radius: 999px;
                background: #ffc107;
                color: #212529;
                font-size: .65rem;
                font-weight: 700;
                white-space: nowrap;
            }
        </style>
    `;

    diasSemana.forEach(dia => {

        html += `
            <div class="cal-semana">
                ${dia}
            </div>
        `;

    });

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

        let classes = "cal-dia";

        if (data === hoje) classes += " cal-hoje";

        if (selecionada) {
            classes += " cal-selecionado";
        } else if (quantidade > 0) {
            classes += " cal-agendado";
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
                    ? `<span class="cal-qtd">${quantidade} ag.</span>`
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
            solicitacaoAtual = null;

            renderizarCalendario();

        });

    document
        .getElementById("formNovoServico")
        .addEventListener("submit", salvarServico);

    preencherComSolicitacao();

}

// ==========================================
// AGENDAR A PARTIR DE UMA SOLICITAÇÃO
// ==========================================

function preencherComSolicitacao() {

    if (!solicitacaoAtual) return;

    const { cliente, motocicleta } = solicitacaoAtual;

    const valores = {
        nomeClienteServico: cliente.nome,
        whatsappClienteServico: cliente.whatsapp,
        marcaMotoServico: motocicleta.marca,
        modeloMotoServico: motocicleta.modelo,
        anoMotoServico: motocicleta.ano,
        placaMotoServico: motocicleta.placa,
        horarioServico: solicitacaoAtual.horario,
        descricaoServico: solicitacaoAtual.descricao
    };

    Object.entries(valores).forEach(([id, valor]) => {
        document.getElementById(id).value = valor ?? "";
    });

}

document.addEventListener("agendar-solicitacao", evento => {

    solicitacaoAtual = evento.detail;
    limparMensagem();

    if (solicitacaoAtual.data < obterDataLocal()) {

        dataSelecionada = null;
        areaFormulario.style.display = "none";
        renderizarCalendario();

        exibirMensagem(
            "A data sugerida já passou. Escolha outra no calendário.",
            "warning"
        );

        return;

    }

    const [ano, mes] = solicitacaoAtual.data.split("-").map(Number);

    mesAtual = new Date(ano, mes - 1, 1);

    selecionarData(solicitacaoAtual.data);

});

// Ao fechar a agenda, o pedido não fica preso ao formulário.
document
    .getElementById("modalServico")
    .addEventListener("hidden.bs.modal", () => {

        if (!solicitacaoAtual) return;

        solicitacaoAtual = null;
        dataSelecionada = null;
        areaFormulario.style.display = "none";
        renderizarCalendario();

    });

async function enviarConfirmacaoAgendamento(pedido, dados, link, aba) {

    let telefone = dados.whatsapp;

    if (telefone.length === 10 || telefone.length === 11) {
        telefone = "55" + telefone;
    }

    const texto = [
        `Olá, ${dados.nome}!`,
        "",
        "Seu agendamento foi confirmado.",
        "",
        `Motocicleta: ${pedido.motocicleta.marca} ${pedido.motocicleta.modelo}`,
        `Data: ${formatarData(dados.data)} às ${dados.horario}`,
        "",
        "Acompanhe o atendimento:",
        link
    ].join("\n");

    try {

        await window.WhatsApp.abrir(
            `https://wa.me/${telefone}?text=${encodeURIComponent(texto)}`,
            aba
        );

    } catch (erro) {

        console.error("Erro ao abrir o WhatsApp:", erro);
        window.WhatsApp?.fecharAbertura?.(aba);

        exibirMensagem(
            "Agendamento salvo, mas não foi possível abrir o WhatsApp.",
            "warning"
        );

    }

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

    const pedido = solicitacaoAtual;

    // Abrir a aba ainda no clique, para o navegador não bloquear.
    const abaWhatsApp = window.WhatsApp?.prepararAbertura?.() || null;

    try {

        botao.disabled = true;

        botao.innerHTML = `
            <span class="spinner-border spinner-border-sm me-2"></span>
            Salvando...
        `;

        const usuario = auth.currentUser;

        if (!usuario) {
            throw new Error("Sua sessão expirou.");
        }

        const tokenPublico = crypto.randomUUID();

        const servicoRef = doc(collection(db, "servicos"));

        const consultaPublicaRef = doc(
            db,
            "consultasPublicas",
            tokenPublico
        );

        const lote = writeBatch(db);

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
            
            valorEstimado: valor,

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

        // Na mesma gravação, para o pedido não ser agendado duas vezes.
        if (pedido) {

            lote.update(doc(db, "solicitacoes", pedido.id), {
                status: "agendada",
                servicoId: servicoRef.id,
                respondidoEm: serverTimestamp(),
                respondidoPorUid: usuario.uid
            });

        }

        await lote.commit();

        const dataAgendada = dataSelecionada;

        solicitacaoAtual = null;

        const linkAcompanhamento = obterLinkAcompanhamento(
            tokenPublico
        );


        formulario.reset();

        exibirMensagem(
            "Agendamento cadastrado com sucesso!",
            "success"
        );

        dataSelecionada = null;

        areaFormulario.style.display = "none";

        await enviarConfirmacaoAgendamento(
            { motocicleta: { marca, modelo } },
            {
                nome: nomeCliente,
                whatsapp,
                data: dataAgendada,
                horario
            },
            linkAcompanhamento,
            abaWhatsApp
        );

        await carregarServicos();

    } catch (erro) {

        window.WhatsApp?.fecharAbertura?.(abaWhatsApp);

        console.error("Erro ao salvar agendamento:", erro);

        mensagem.innerHTML = `
            <div class="alert alert-danger mt-3">
                Não foi possível salvar o agendamento. Tente novamente. Se o erro continuar, contate a administração da oficina.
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
// CARREGAR HISTÓRICO DE EVOLUÇÕES
// ==========================================

async function carregarHistoricoEvolucao(servico) {

    const elementoModal = document.getElementById(
        "modalEvolucaoServico"
    );

    const areaHistorico = elementoModal?.querySelector(
        "#historicoEvolucaoServico"
    );

    if (!areaHistorico) return;

    areaHistorico.innerHTML = `
        <div class="text-center text-muted py-3">
            Carregando histórico...
        </div>
    `;

    try {

        const consulta = query(
            collection(
                db,
                "servicos",
                servico.id,
                "evolucoes"
            ),
            where("userId", "==", userIdOficina)
        );

        const resultado = await getDocs(consulta);

        const evolucoes = resultado.docs.map(documento => ({
            id: documento.id,
            ...documento.data()
        }));

        evolucoes.sort((a, b) => {

            const dataA = a.criadoEm?.toMillis
                ? a.criadoEm.toMillis()
                : 0;

            const dataB = b.criadoEm?.toMillis
                ? b.criadoEm.toMillis()
                : 0;

            return dataA - dataB;

        });

        let html = `
            <div class="border rounded p-3 mb-3">
                <div class="d-flex justify-content-between flex-wrap gap-2 mb-2">
                    <strong>Agendamento realizado</strong>
                    <small class="text-muted">
                        ${formatarDataHora(servico.criadoEm)}
                    </small>
                </div>

                <p class="mb-1">
                    ${escaparHTML(servico.descricaoInicial || "Agendamento realizado.")}
                </p>

                <small class="text-muted">
                    Por: ${escaparHTML(servico.criadoPorNome || "Sistema")}
                </small>
            </div>
        `;

        if (evolucoes.length === 0) {

            html += `
                <div class="text-center text-muted py-3">
                    Nenhuma outra atualização registrada.
                </div>
            `;

        } else {

            evolucoes.forEach(evolucao => {

                html += `
                    <div class="border rounded p-3 mb-3">

                        <div class="d-flex justify-content-between flex-wrap gap-2 mb-2">

                            <strong>Atualização do serviço</strong>

                            <small class="text-muted">
                                ${formatarDataHora(evolucao.criadoEm)}
                            </small>

                        </div>

                        <p class="mb-2" style="white-space: pre-wrap;">${escaparHTML(evolucao.mensagem || "")}</p>

                        ${(evolucao.servicosAdicionais || []).map(item => `
                            <div class="small mb-2">
                                Serviço adicional: ${escaparHTML(item.descricao)}
                                — <strong>${formatarValor(item.valor)}</strong>
                            </div>
                        `).join("")}

                        <small class="text-muted">
                            Responsável: ${escaparHTML(evolucao.criadoPorNome || "Não informado")}
                        </small>

                    </div>
                `;

            });

        }

        areaHistorico.innerHTML = html;

        renderizarItensRegistrados(servico.id, evolucoes);

    } catch (erro) {

        console.error("Erro ao carregar histórico:", erro);

        areaHistorico.innerHTML = `
            <div class="alert alert-danger mb-0">
                Não foi possível carregar o histórico. Tente novamente. Se o erro continuar, contate a administração da oficina.
            </div>
        `;

    }

}

// ==========================================
// REGISTRAR NOVA EVOLUÇÃO
// ==========================================

async function registrarEvolucaoServico(evento) {

    evento.preventDefault();

    const elementoModal = document.getElementById(
        "modalEvolucaoServico"
    );

    const formulario = elementoModal?.querySelector(
        "#formNovaEvolucaoServico"
    );

    const campoDescricao = elementoModal?.querySelector(
        "#descricaoNovaEvolucao"
    );

    const botao = elementoModal?.querySelector(
        "#btnRegistrarEvolucao"
    );

    const mensagem = elementoModal?.querySelector(
        "#mensagemEvolucaoServico"
    );

    const botaoAdicionarPeca = elementoModal?.querySelector(
        "#btnAdicionarPecaEvolucao"
    );

    if (!servicoEmEvolucao || !formulario || !campoDescricao || !botao) {
        return;
    }

    const texto = campoDescricao.value.trim();

    if (!texto) {

        if (mensagem) {
            mensagem.innerHTML = `
                <div class="alert alert-warning mt-2">
                    Informe a atualização do atendimento.
                </div>
            `;
        }

        return;
    }

    if (texto.length > 1000) {

        if (mensagem) {
            mensagem.innerHTML = `
                <div class="alert alert-warning mt-2">
                    A atualização deve ter no máximo 1000 caracteres.
                </div>
            `;
        }

        return;
    }

    try {

        botao.disabled = true;

        if (botaoAdicionarPeca) {
            botaoAdicionarPeca.disabled = true;
        }

        botao.innerHTML = `
            <span class="spinner-border spinner-border-sm me-2"></span>
            Registrando...
        `;

        if (mensagem) {
            mensagem.innerHTML = "";
        }

        const usuario = auth.currentUser;

        if (!usuario) {
            throw new Error("Sua sessão expirou. Faça login novamente.");
        }

        const servico = servicoEmEvolucao;

        if (!servico.tokenPublico) {
            throw new Error(
                "O atendimento não possui token público de acompanhamento."
            );
        }

        // Copiar a seleção para evitar alterações durante a operação.
        const pecasParaRetirar = pecasSelecionadasTemporarias.map(peca => ({
            ...peca
        }));

        const servicosParaRegistrar = servicosAdicionaisTemporarios.map(item => ({
            ...item
        }));

        const perfilResponsavel = funcionarioId
            ? "funcionario"
            : "administrador";

        // Mesmo ID para os dois históricos.
        const evolucaoId = doc(
            collection(
                db,
                "servicos",
                servico.id,
                "evolucoes"
            )
        ).id;

        const evolucaoInternaRef = doc(
            db,
            "servicos",
            servico.id,
            "evolucoes",
            evolucaoId
        );

        const historicoPublicoRef = doc(
            db,
            "consultasPublicas",
            servico.tokenPublico,
            "historico",
            evolucaoId
        );

        const servicoRef = doc(
            db,
            "servicos",
            servico.id
        );

        // ========================================
        // TRANSAÇÃO ÚNICA
        // ========================================

        await runTransaction(db, async transaction => {

            // ====================================
            // PRIMEIRO: LER TODOS OS DOCUMENTOS
            // ====================================

            const servicoSnap = await transaction.get(servicoRef);

            if (!servicoSnap.exists()) {
                throw new Error("O atendimento não foi encontrado.");
            }

            const dadosServico = servicoSnap.data();

            if (dadosServico.userId !== userIdOficina) {
                throw new Error(
                    "Este atendimento não pertence à sua oficina."
                );
            }

            if (
                dadosServico.status === "concluido" ||
                dadosServico.status === "cancelado"
            ) {
                throw new Error(
                    "Não é possível atualizar um atendimento concluído ou cancelado."
                );
            }

            if (
                dadosServico.status !== "agendado" &&
                dadosServico.status !== "andamento"
            ) {
                throw new Error("Status do atendimento inválido.");
            }

            const pecasLidas = [];

            for (const item of pecasParaRetirar) {

                const pecaRef = doc(
                    db,
                    "pecas",
                    item.pecaId
                );

                const pecaSnap = await transaction.get(pecaRef);

                if (!pecaSnap.exists()) {
                    throw new Error(
                        `A peça "${item.nome}" não foi encontrada no estoque.`
                    );
                }

                const dadosPeca = pecaSnap.data();

                if (dadosPeca.userId !== userIdOficina) {
                    throw new Error(
                        `A peça "${item.nome}" não pertence à sua oficina.`
                    );
                }

                const valorUnitario = Number(dadosPeca.precoVenda);

                if (
                    !Number.isFinite(valorUnitario) ||
                    valorUnitario < 0
                ) {
                    throw new Error(
                        `O preço cadastrado da peça "${item.nome}" é inválido.`
                    );
                }

                pecasLidas.push({
                    item,
                    ref: pecaRef,
                    dados: dadosPeca,
                    valorUnitario
                });

                

            }

            // ====================================
            // SEGUNDO: PREPARAR HISTÓRICO DAS PEÇAS
            // ====================================

            const pecasUtilizadas = pecasLidas.map(registro => {

                const quantidade = registro.item.quantidade;
                const valorUnitario = registro.valorUnitario;

                return {
                    pecaId: registro.ref.id,
                    codigoInterno: registro.dados.codigoInterno || "",
                    nome: registro.dados.nome || registro.item.nome,
                    quantidade,
                    valorUnitario,
                    subtotal: quantidade * valorUnitario
                };

            });

            // ====================================
            // TERCEIRO: REGISTRAR RETIRADAS
            // ====================================

            for (const registro of pecasLidas) {

                registrarMovimentacaoEstoque({

                    transaction,

                    pecaRef: registro.ref,
                    peca: registro.dados,

                    quantidade: registro.item.quantidade,

                    tipo: "saida",

                    userId: userIdOficina,
                    usuarioUid: usuario.uid,
                    perfilResponsavel,

                    motivo: "retirada_servico",

                    justificativa:
                        `Peça utilizada no atendimento ${servico.id}.`,

                    nomePeca: registro.dados.nome,

                    servicoId: servico.id,

                    placaMoto: dadosServico.motocicleta?.placa || ""

                });

            }

            // ====================================
            // QUARTO: GRAVAR EVOLUÇÃO INTERNA
            // ====================================

            transaction.set(evolucaoInternaRef, {

                userId: userIdOficina,
                servicoId: servico.id,

                mensagem: texto,

                pecasUtilizadas,

                servicosAdicionais: servicosParaRegistrar,

                criadoPorUid: usuario.uid,
                criadoPorNome: nomeResponsavel,
                funcionarioId: funcionarioId,

                criadoEm: serverTimestamp()

            });

            // ====================================
            // QUINTO: GRAVAR HISTÓRICO PÚBLICO
            // ====================================

            transaction.set(historicoPublicoRef, {

                userId: userIdOficina,
                servicoId: servico.id,

                mensagem: texto,

                pecasUtilizadas,

                servicosAdicionais: servicosParaRegistrar,

                responsavelNome: nomeResponsavel,

                criadoEm: serverTimestamp()

            });

            // ====================================
            // ATUALIZAR STATUS DO SERVIÇO
            // ====================================

            const novoStatus = dadosServico.status === "agendado"
                ? "andamento"
                : dadosServico.status;

            transaction.update(servicoRef, {
                status: novoStatus,
                atualizadoEm: serverTimestamp(),

                ...(dadosServico.status === "agendado"
                    ? {
                        iniciadoEm: serverTimestamp(),
                        iniciadoPorUid: usuario.uid,
                        iniciadoPorNome: nomeResponsavel
                    }
                    : {})
            });

            // ====================================
            // ATUALIZAR STATUS PÚBLICO
            // ====================================

            const consultaPublicaRef = doc(
                db,
                "consultasPublicas",
                servico.tokenPublico
            );

            transaction.update(consultaPublicaRef, {
                status: novoStatus,
                atualizadoEm: serverTimestamp()
            });

        });

        // ========================================
        // TRANSAÇÃO CONFIRMADA
        // ========================================

        const quantidadePecasRetiradas = pecasParaRetirar.length;

        pecasSelecionadasTemporarias = [];
        pecasDisponiveis = [];

        renderizarListaPecasTemporarias();

        servicosAdicionaisTemporarios = [];
        renderizarListaServicosAdicionais();

        formulario.reset();

        if (mensagem) {

            const textoSucesso = quantidadePecasRetiradas > 0
                ? `Atualização registrada e ${quantidadePecasRetiradas} peça(s) retirada(s) do estoque com sucesso!`
                : "Atualização registrada com sucesso!";

            mensagem.innerHTML = `
                <div class="alert alert-success mt-2">
                    ${escaparHTML(textoSucesso)}
                </div>
            `;

        }
        
        // O primeiro registro muda o atendimento para "andamento":
        // atualizar o modal aberto e liberar a finalização.
        if (servicoEmEvolucao?.id === servico.id) {

            servicoEmEvolucao = {
                ...servicoEmEvolucao,
                status: "andamento"
            };

            const campoStatus = elementoModal.querySelector(
                "#statusServicoEvolucao"
            );

            if (campoStatus) {
                campoStatus.innerHTML = obterBadgeStatus("andamento");
            }

            const botaoFinalizar = elementoModal.querySelector(
                "#btnFinalizarServico"
            );

            if (botaoFinalizar) {
                botaoFinalizar.style.display = "inline-block";
            }

        }

        await carregarServicos();
        await carregarHistoricoEvolucao(servico);

    } catch (erro) {

        console.error("Erro ao registrar evolução:", erro);
        console.error("Código:", erro.code);
        console.error("Mensagem:", erro.message);

        if (mensagem) {
            mensagem.innerHTML = `
                <div class="alert alert-danger mt-2">
                    <strong>Erro ao registrar:</strong><br>
                    ${escaparHTML(erro.code ? "Tente novamente. Se o erro continuar, contate a administração da oficina." : erro.message)}
                    <br><br>
                    Nenhuma alteração desta operação foi confirmada.
                </div>
            `;
        }

    } finally {

        botao.disabled = false;

        if (botaoAdicionarPeca) {
            botaoAdicionarPeca.disabled = false;
        }

        botao.innerHTML = `
            <i class="bi bi-send me-2"></i>
            Registrar atualização
        `;

    }

}


async function confirmarFinalizacaoServico() {

    const botao = document.getElementById(
        "btnConfirmarFinalizacaoServico"
    );

    const campoMaoDeObra = document.getElementById(
        "valorMaoDeObraServico"
    );

    const mensagem = document.getElementById(
        "mensagemFinalizacaoServico"
    );

    const elementoModal = document.getElementById(
        "modalFinalizarServico"
    );

    if (!servicoEmEvolucao || !botao || !campoMaoDeObra) {
        return;
    }

    const valorMaoDeObra = converterValorMonetario(
        campoMaoDeObra.value
    );

    if (valorMaoDeObra === null) {

        if (mensagem) {
            mensagem.innerHTML = `
                <div class="alert alert-warning">
                    Informe um valor válido para a mão de obra.
                </div>
            `;
        }

        return;
    }

    const usuario = auth.currentUser;

    if (!usuario) {

        if (mensagem) {
            mensagem.innerHTML = `
                <div class="alert alert-danger">
                    Sua sessão expirou. Faça login novamente.
                </div>
            `;
        }

        return;
    }

    const servico = servicoEmEvolucao;

    if (servico.status !== "andamento") {

        if (mensagem) {
            mensagem.innerHTML = `
                <div class="alert alert-warning">
                    Somente atendimentos em andamento podem ser finalizados.
                </div>
            `;
        }

        return;
    }

    if (servicosAdicionaisTemporarios.length > 0) {

        if (mensagem) {
            mensagem.innerHTML = `
                <div class="alert alert-warning">
                    Há serviços adicionais ainda não registrados. Feche esta janela
                    e registre a atualização, ou remova-os da lista.
                </div>
            `;
        }

        return;
    }

    const abaWhatsApp = window.WhatsApp?.prepararAbertura?.() || null;

    try {

        botao.disabled = true;

        botao.innerHTML = `
            <span class="spinner-border spinner-border-sm me-2"></span>
            Finalizando...
        `;

        if (mensagem) {
            mensagem.innerHTML = "";
        }

        // ========================================
        // CAPTURAR VERSÃO ATUAL DO ATENDIMENTO
        // ========================================

        const servicoRef = doc(
            db,
            "servicos",
            servico.id
        );

        const consultaPublicaRef = doc(
            db,
            "consultasPublicas",
            servico.tokenPublico
        );

        const servicoInicialSnap = await getDoc(servicoRef);

        if (!servicoInicialSnap.exists()) {
            throw new Error("O atendimento não foi encontrado.");
        }

        const dadosIniciais = servicoInicialSnap.data();

        if (dadosIniciais.userId !== userIdOficina) {
            throw new Error(
                "Este atendimento não pertence à sua oficina."
            );
        }

        if (dadosIniciais.status !== "andamento") {
            throw new Error(
                "Somente atendimentos em andamento podem ser finalizados."
            );
        }

        const marcadorInicial = dadosIniciais.atualizadoEm;

        // ========================================
        // SOMAR TODAS AS PEÇAS UTILIZADAS
        // ========================================

        const resumo = await obterResumoPecasServico(
            servico.id
        );

        const totalPecas = resumo.totalPecas;
        const totalServicosAdicionais = resumo.totalServicosAdicionais;
        const valorEstimado = Number(dadosIniciais.valorEstimado || 0);

const valorTotal =
    valorEstimado +
    totalServicosAdicionais +
    totalPecas +
    valorMaoDeObra;

        if (
            !Number.isFinite(valorTotal) ||
            !Number.isFinite(totalPecas)
        ) {
            throw new Error(
                "Não foi possível calcular o total do atendimento."
            );
        }

        // Atualizar valores exibidos no modal.

        const campoTotalPecas = document.getElementById(
            "totalPecasFinalizacao"
        );

        const campoTotalFinal = document.getElementById(
            "valorTotalFinalizacao"
        );

        if (campoTotalPecas) {
            campoTotalPecas.textContent = formatarValor(totalPecas);
        }

        if (campoTotalFinal) {
            campoTotalFinal.textContent = formatarValor(valorTotal);
        }

        // ========================================
        // IDENTIFICADORES DOS HISTÓRICOS
        // ========================================

        const conclusaoId = doc(
            collection(
                db,
                "servicos",
                servico.id,
                "evolucoes"
            )
        ).id;

        const historicoInternoRef = doc(
            db,
            "servicos",
            servico.id,
            "evolucoes",
            conclusaoId
        );

        const historicoPublicoRef = doc(
            db,
            "consultasPublicas",
            servico.tokenPublico,
            "historico",
            conclusaoId
        );

        // ========================================
        // TRANSAÇÃO DE FINALIZAÇÃO
        // ========================================

        await runTransaction(db, async transaction => {

            // PRIMEIRO: LER OS DOCUMENTOS.

            const servicoSnap = await transaction.get(servicoRef);

            const consultaSnap = await transaction.get(
                consultaPublicaRef
            );

            if (!servicoSnap.exists()) {
                throw new Error("O atendimento não foi encontrado.");
            }

            if (!consultaSnap.exists()) {
                throw new Error(
                    "A consulta pública deste atendimento não foi encontrada."
                );
            }

            const dadosServico = servicoSnap.data();
            const dadosConsulta = consultaSnap.data();

            if (dadosServico.userId !== userIdOficina) {
                throw new Error(
                    "Este atendimento não pertence à sua oficina."
                );
            }

            if (dadosServico.status !== "andamento") {
                throw new Error(
                    "O atendimento não está mais em andamento."
                );
            }

            if (
                dadosServico.tokenPublico !== servico.tokenPublico ||
                dadosConsulta.servicoId !== servico.id ||
                dadosConsulta.userId !== userIdOficina
            ) {
                throw new Error(
                    "Os dados do atendimento e da consulta pública não correspondem."
                );
            }

            // Impedir finalização com soma desatualizada.

            const marcadorAtual = dadosServico.atualizadoEm;

            const marcadoresIguais = (
                !marcadorInicial && !marcadorAtual
            ) || (
                marcadorInicial &&
                marcadorAtual &&
                typeof marcadorInicial.isEqual === "function" &&
                marcadorInicial.isEqual(marcadorAtual)
            );

            if (!marcadoresIguais) {
                throw new Error(
                    "O atendimento foi atualizado durante a finalização. Feche e abra novamente para tentar."
                );
            }

            // ========================================
            // SEGUNDO: HISTÓRICO INTERNO
            // Somente campos permitidos pelas regras.
            // ========================================

            transaction.set(historicoInternoRef, {

                userId: userIdOficina,
                servicoId: servico.id,

                mensagem: "Atendimento concluído com sucesso.",

                pecasUtilizadas: resumo.pecasUtilizadas,

                criadoPorUid: usuario.uid,
                criadoPorNome: nomeResponsavel,
                funcionarioId: funcionarioId,

                criadoEm: serverTimestamp()

            });

            // ========================================
            // TERCEIRO: HISTÓRICO PÚBLICO
            // Somente campos permitidos pelas regras.
            // ========================================

            transaction.set(historicoPublicoRef, {

                userId: userIdOficina,
                servicoId: servico.id,

                mensagem: "Atendimento concluído com sucesso.",

                pecasUtilizadas: resumo.pecasUtilizadas,

                responsavelNome: nomeResponsavel,

                criadoEm: serverTimestamp()

            });

            // ========================================
            // QUARTO: ATUALIZAR ATENDIMENTO INTERNO
            // ========================================

            transaction.update(servicoRef, {

                status: "concluido",

                valorMaoDeObra,
                totalServicosAdicionais,
                totalPecas,
                valorTotal,

                concluidoEm: serverTimestamp(),
                concluidoPorUid: usuario.uid,
                concluidoPorNome: nomeResponsavel,
                concluidoPorFuncionarioId: funcionarioId,

                atualizadoEm: serverTimestamp()

            });

            // ========================================
            // QUINTO: ATUALIZAR CONSULTA PÚBLICA
            // ========================================

            transaction.update(consultaPublicaRef, {

                status: "concluido",

                pecasUtilizadas: resumo.pecasUtilizadas,
                servicosAdicionais: resumo.servicosAdicionais,

                valorMaoDeObra,
                totalServicosAdicionais,
                totalPecas,
                valorTotal,

                concluidoEm: serverTimestamp(),
                concluidoPorNome: nomeResponsavel,

                atualizadoEm: serverTimestamp()

            });

        });

        // ========================================
        // FINALIZAÇÃO CONFIRMADA
        // ========================================

        servicoEmEvolucao = {
            ...servicoEmEvolucao,
            status: "concluido",
            valorMaoDeObra,
            totalServicosAdicionais,
            totalPecas,
            valorTotal
        };

        const modalFinalizacao = bootstrap.Modal.getInstance(
            elementoModal
        );

        modalFinalizacao?.hide();

        campoMaoDeObra.value = "";

        // Atualizar listagem e histórico.

        await carregarServicos();

        await carregarHistoricoEvolucao(servicoEmEvolucao);

        // Ajustar o modal aberto para um atendimento concluído
        // e liberar a geração do comprovante.
        [
            "btnFinalizarServico",
            "btnCancelarServico",
            "areaNovaEvolucaoServico",
            "areaPecasEvolucaoServico",
            "areaServicosAdicionaisEvolucao",
            "areaItensRegistradosEvolucao"
        ].forEach(id => {
            const elemento = document.getElementById(id);
            if (elemento) elemento.style.display = "none";
        });

        const campoStatusFinal = document.getElementById(
            "statusServicoEvolucao"
        );

        if (campoStatusFinal) {
            campoStatusFinal.innerHTML = obterBadgeStatus("concluido");
        }

        atualizarBotaoComprovante(servicoEmEvolucao);

        // ========================================
        // NOTIFICAR PROPRIETÁRIO PELO WHATSAPP
        // ========================================

        let whatsappEnviado = false;

        try {

            const cliente = dadosIniciais.cliente || {};
            const motocicleta = dadosIniciais.motocicleta || {};

            let telefone = String(
                cliente.whatsappNormalizado ||
                cliente.whatsapp ||
                ""
            ).replace(/\D/g, "");

            if (telefone.length === 10 || telefone.length === 11) {
                telefone = "55" + telefone;
            }

            if (
                (telefone.length === 12 || telefone.length === 13) &&
                telefone.startsWith("55") &&
                window.WhatsApp?.abrir
            ) {

                const linkAcompanhamento = obterLinkAcompanhamento(
                    servico.tokenPublico
                );

                const mensagemWhatsApp = [
                    `Olá, ${cliente.nome || "tudo bem"}!`,
                    "",
                    "O atendimento da sua motocicleta foi concluído com sucesso.",
                    "",
                    `Motocicleta: ${motocicleta.marca || ""} ${motocicleta.modelo || ""}`,
                    `Placa: ${motocicleta.placa || "Não informada"}`,
                    "",
                    `Serviço inicial: ${formatarValor(valorEstimado)}`,
                    `Serviços adicionais: ${formatarValor(totalServicosAdicionais)}`,
                    `Peças: ${formatarValor(totalPecas)}`,
                    `Mão de obra: ${formatarValor(valorMaoDeObra)}`,
                    `Total do atendimento: ${formatarValor(valorTotal)}`,
                    "",
                    "Acompanhe os detalhes do atendimento:",
                    linkAcompanhamento
                ].join("\n");

                const linkWhatsApp =
                    `https://wa.me/${telefone}?text=${encodeURIComponent(mensagemWhatsApp)}`;

                await window.WhatsApp.abrir(
                    linkWhatsApp,
                    abaWhatsApp
                );

                whatsappEnviado = true;

            } else {

                window.WhatsApp?.fecharAbertura?.(abaWhatsApp);

            }

        } catch (erroWhatsApp) {

            console.error(
                "Atendimento concluído, mas não foi possível abrir o WhatsApp:",
                erroWhatsApp
            );

        }

        if (mensagem) {

            mensagem.innerHTML = `
                <div class="alert alert-success">
                    <strong>Atendimento concluído!</strong><br>
                    Total: ${escaparHTML(formatarValor(valorTotal))}
                    <br>
                    ${whatsappEnviado
                        ? "Notificação preparada no WhatsApp."
                        : "Não foi possível abrir o WhatsApp. Você pode avisar o cliente manualmente."}
                </div>
            `;

        }

    } catch (erro) {

        console.error("Erro ao finalizar atendimento:", erro);

        window.WhatsApp?.fecharAbertura?.(abaWhatsApp);

        if (mensagem) {

            mensagem.innerHTML = `
                <div class="alert alert-danger">
                    <strong>Não foi possível finalizar o atendimento.</strong><br>
                    ${escaparHTML(erro.code ? "Tente novamente. Se o erro continuar, contate a administração da oficina." : erro.message)}
                </div>
            `;

        }

    } finally {

        botao.disabled = false;

        botao.innerHTML = `
            <i class="bi bi-check-circle me-2"></i>
            Confirmar finalização
        `;

    }

}


// ==========================================
// PEÇAS UTILIZADAS NO ATENDIMENTO
// ==========================================

function renderizarListaPecasTemporarias() {

    const elementoModal = document.getElementById(
        "modalEvolucaoServico"
    );

    const lista = elementoModal?.querySelector(
        "#listaPecasEvolucaoServico"
    );

    if (!lista) return;

    if (pecasSelecionadasTemporarias.length === 0) {

        lista.innerHTML = `
            <div class="text-center text-muted py-3">
                Nenhuma peça adicionada.
            </div>
        `;

        return;

    }

    lista.innerHTML = pecasSelecionadasTemporarias.map(peca => {

        return `
            <div class="border rounded p-3 mb-2">

                <div class="fw-semibold">
                    ${escaparHTML(peca.nome)}
                </div>

                <small class="text-muted d-block">
                    Código: ${escaparHTML(peca.codigoInterno)}
                </small>

                <div class="d-flex justify-content-between mt-2">

                    <span>
                        Quantidade: ${peca.quantidade}
                    </span>

                    <span>
                        ${formatarValor(peca.valorUnitario)}
                    </span>

                </div>

                <small class="text-muted">
                    Subtotal: ${formatarValor(
                        peca.quantidade * peca.valorUnitario
                    )}
                </small>

            </div>
        `;

    }).join("");

}

// ==========================================
// ABRIR FORMULÁRIO DE SELEÇÃO DE PEÇA
// ==========================================

async function abrirFormularioSelecaoPeca() {

    const elementoModal = document.getElementById(
        "modalEvolucaoServico"
    );

    const lista = elementoModal?.querySelector(
        "#listaPecasEvolucaoServico"
    );

    const botaoAdicionar = elementoModal?.querySelector(
        "#btnAdicionarPecaEvolucao"
    );

    if (!lista || !servicoEmEvolucao || !botaoAdicionar) return;

    try {

        botaoAdicionar.disabled = true;

        lista.innerHTML = `
            <div class="text-center text-muted py-3">
                <span class="spinner-border spinner-border-sm me-2"></span>
                Carregando peças...
            </div>
        `;

        const consultaPecas = query(
            collection(db, "pecas"),
            where("userId", "==", userIdOficina)
        );

        const resultado = await getDocs(consultaPecas);

        pecasDisponiveis = resultado.docs
            .map(documento => ({
                id: documento.id,
                ...documento.data()
            }))
            .filter(peca =>
                peca.ativo !== false &&
                Number.isSafeInteger(Number(peca.quantidade)) &&
                Number(peca.quantidade) > 0
            );

        if (pecasDisponiveis.length === 0) {

            lista.innerHTML = `
                <div class="alert alert-warning mb-0">
                    Nenhuma peça com estoque disponível foi encontrada.
                </div>
            `;

            return;

        }

        const opcoes = pecasDisponiveis.map(peca => `
            <option value="${escaparHTML(peca.id)}">
                ${escaparHTML(peca.nome)}
                — ${escaparHTML(peca.codigoInterno)}
                — Estoque: ${Number(peca.quantidade)}
            </option>
        `).join("");

        lista.innerHTML = `

            <div class="border rounded p-3">

                <button
                    type="button"
                    class="btn btn-outline-primary w-100 mb-3"
                    id="btnLerCodigoPecaServico"
                >
                    <i class="bi bi-upc-scan me-2"></i>
                    Ler código de barras
                </button>

                <div
                    id="resultadoBuscaCodigoPeca"
                    class="small text-muted mb-3"
                >
                    Utilize a câmera para localizar uma peça.
                </div>

                <label class="form-label fw-semibold">
                    Selecione a peça
                </label>

                <select
                    class="form-select mb-3"
                    id="selectPecaAtendimento"
                >
                    <option value="">
                        Escolha uma peça
                    </option>

                    ${opcoes}
                </select>

                <label class="form-label fw-semibold">
                    Quantidade
                </label>

                <input
                    type="number"
                    class="form-control mb-3"
                    id="quantidadePecaAtendimento"
                    min="1"
                    step="1"
                    value="1"
                >

                <button
                    type="button"
                    class="btn btn-primary w-100"
                    id="btnConfirmarSelecaoPeca"
                >
                    <i class="bi bi-plus-lg me-2"></i>
                    Adicionar à lista
                </button>

            </div>

        `;

        lista.querySelector(
            "#btnConfirmarSelecaoPeca"
        ).addEventListener("click", confirmarSelecaoPeca);

        const botaoLerCodigo = lista.querySelector(
            "#btnLerCodigoPecaServico"
        );

        botaoLerCodigo.addEventListener("click", () => {


            if (typeof window.abrirLeitorCodigo !== "function") {

                alert("O leitor de código de barras não está disponível.");

                return;

            }

            window.abrirLeitorCodigo(codigo => {

                const pecaEncontrada = pecasDisponiveis.find(peca =>
                    String(peca.codigoBarras || "").trim() ===
                    String(codigo).trim()
                );

                const resultado = lista.querySelector(
                    "#resultadoBuscaCodigoPeca"
                );

                if (!pecaEncontrada) {

                    resultado.textContent =
                        `Nenhuma peça encontrada com o código ${codigo}.`;

                    resultado.className = "small text-danger mb-3";

                    return;

                }

                const select = lista.querySelector(
                    "#selectPecaAtendimento"
                );

                select.value = pecaEncontrada.id;

                resultado.textContent =
                    `Peça encontrada: ${pecaEncontrada.nome}`;

                resultado.className = "small text-success fw-semibold mb-3";

                lista.querySelector(
                    "#quantidadePecaAtendimento"
                ).focus();

            });

        });

    } catch (erro) {

        console.error("Erro ao buscar peças:", erro);

        lista.innerHTML = `
            <div class="alert alert-danger mb-0">
                Não foi possível carregar as peças.
                Tente novamente. Se o erro continuar, contate a administração da oficina.
            </div>
        `;

    } finally {

        botaoAdicionar.disabled = false;

    }

}

// ==========================================
// CONFIRMAR SELEÇÃO TEMPORÁRIA DE PEÇA
// ==========================================

function confirmarSelecaoPeca() {

    const elementoModal = document.getElementById(
        "modalEvolucaoServico"
    );

    const select = elementoModal.querySelector(
        "#selectPecaAtendimento"
    );

    const campoQuantidade = elementoModal.querySelector(
        "#quantidadePecaAtendimento"
    );

    const pecaId = select.value;
    const quantidade = Number(campoQuantidade.value);

    if (!pecaId) {

        alert("Selecione uma peça.");

        return;

    }

    if (!Number.isSafeInteger(quantidade) || quantidade <= 0) {

        alert("Informe uma quantidade válida.");

        return;

    }

    const peca = pecasDisponiveis.find(
        item => item.id === pecaId
    );

    if (!peca) {

        alert("A peça selecionada não foi encontrada.");

        return;

    }

    const pecaJaSelecionada = pecasSelecionadasTemporarias.find(
        item => item.pecaId === pecaId
    );

    const quantidadeTotal = quantidade +
        (pecaJaSelecionada?.quantidade || 0);

    if (quantidadeTotal > Number(peca.quantidade)) {

        alert(
            `Estoque disponível: ${peca.quantidade} unidade(s).`
        );

        return;

    }

    if (pecaJaSelecionada) {

        pecaJaSelecionada.quantidade = quantidadeTotal;

    } else {

        pecasSelecionadasTemporarias.push({

            pecaId: peca.id,
            codigoInterno: peca.codigoInterno || "",
            nome: peca.nome || "",
            quantidade: quantidade,
            valorUnitario: Number(peca.precoVenda) || 0

        });

    }

    renderizarListaPecasTemporarias();

}


function converterValorMonetario(valorTexto) {

    const texto = String(valorTexto ?? "")
        .trim()
        .replace(/[^\d,.-]/g, "");

    if (!texto) {
        return null;
    }

    const normalizado = texto.includes(",")
        ? texto.replace(/\./g, "").replace(",", ".")
        : texto;

    const valor = Number(normalizado);

    if (!Number.isFinite(valor) || valor < 0) {
        return null;
    }

    return valor;
}


async function obterResumoPecasServico(servicoId) {

    const evolucoesRef = collection(
        db,
        "servicos",
        servicoId,
        "evolucoes"
    );

    const evolucoesQuery = query(
        evolucoesRef,
        where("userId", "==", userIdOficina)
    );

    const snapshot = await getDocs(evolucoesQuery);

    return calcularItensAtivos(
        snapshot.docs.map(documento => documento.data())
    );

}

// Itens que continuam no atendimento: registrados menos removidos.
function calcularItensAtivos(evolucoes) {

    const pecasAtivas = new Map();
    const servicosAdicionais = [];
    const chavePeca = peca =>
        `${peca.pecaId || ""}|${Number(peca.valorUnitario)}`;

    evolucoes.forEach(evolucao => {

        const pecas = Array.isArray(evolucao.pecasUtilizadas)
            ? evolucao.pecasUtilizadas
            : [];

        const adicionais = Array.isArray(evolucao.servicosAdicionais)
            ? evolucao.servicosAdicionais
            : [];

        adicionais.forEach(item => {

            const valor = Number(item.valor);

            if (!Number.isFinite(valor) || valor < 0) {
                throw new Error(
                    "Foi encontrado um valor inválido nos serviços adicionais."
                );
            }

            servicosAdicionais.push({
                descricao: item.descricao || "Serviço adicional",
                valor
            });

        });

        pecas.forEach(peca => {

            const quantidade = Number(peca.quantidade);
            const valorUnitario = Number(peca.valorUnitario);
            const subtotal = Number(peca.subtotal);

            if (
                !Number.isFinite(quantidade) ||
                quantidade <= 0 ||
                !Number.isFinite(valorUnitario) ||
                valorUnitario < 0 ||
                !Number.isFinite(subtotal) ||
                subtotal < 0
            ) {
                throw new Error(
                    "Foi encontrado um valor inválido no histórico de peças."
                );
            }

            const chave = chavePeca(peca);
            const atual = pecasAtivas.get(chave);

            pecasAtivas.set(chave, {
                pecaId: peca.pecaId || "",
                codigoInterno: peca.codigoInterno || "",
                nome: peca.nome || "Peça",
                quantidade: quantidade + (atual?.quantidade || 0),
                valorUnitario,
                subtotal: subtotal + (atual?.subtotal || 0)
            });

        });

    });

    // As remoções são descontadas depois de somar tudo,
    // para não depender da ordem das evoluções.
    evolucoes.forEach(evolucao => {

        (evolucao.pecasRemovidas || []).forEach(peca => {

            const atual = pecasAtivas.get(chavePeca(peca));

            if (!atual) return;

            atual.quantidade -= Number(peca.quantidade);
            atual.subtotal -= Number(peca.subtotal);

            if (atual.quantidade <= 0) {
                pecasAtivas.delete(chavePeca(peca));
            }

        });

        (evolucao.servicosRemovidos || []).forEach(removido => {

            const indice = servicosAdicionais.findIndex(item =>
                item.descricao === removido.descricao &&
                item.valor === Number(removido.valor)
            );

            if (indice >= 0) servicosAdicionais.splice(indice, 1);

        });

    });

    const pecasUtilizadas = [...pecasAtivas.values()];

    const totalPecas = pecasUtilizadas.reduce(
        (total, peca) => total + peca.subtotal,
        0
    );

    const totalServicosAdicionais = servicosAdicionais.reduce(
        (total, item) => total + item.valor,
        0
    );

    return {
        totalPecas,
        pecasUtilizadas,
        totalServicosAdicionais,
        servicosAdicionais
    };

}


// ==========================================
// SERVIÇOS ADICIONAIS (LISTA TEMPORÁRIA)
// ==========================================

function renderizarListaServicosAdicionais() {

    const lista = document.getElementById(
        "listaServicosAdicionaisEvolucao"
    );

    if (!lista) return;

    if (servicosAdicionaisTemporarios.length === 0) {

        lista.innerHTML = `
            <div class="text-center text-muted py-3">
                Nenhum serviço adicional adicionado.
            </div>
        `;

        return;

    }

    lista.innerHTML = servicosAdicionaisTemporarios.map((item, indice) => `
        <div class="border rounded p-3 mb-2 d-flex justify-content-between align-items-center gap-2">

            <div class="text-break">
                <div class="fw-semibold">
                    ${escaparHTML(item.descricao)}
                </div>

                <small class="text-muted">
                    ${formatarValor(item.valor)}
                </small>
            </div>

            <button
                type="button"
                class="btn btn-sm btn-outline-danger flex-shrink-0"
                data-remover-servico-adicional="${indice}"
                aria-label="Remover serviço adicional"
            >
                <i class="bi bi-trash"></i>
            </button>

        </div>
    `).join("");

}

function converterValorServicoAdicional(valorTexto) {

    const texto = String(valorTexto ?? "").trim();

    // Formato brasileiro: 100 | 100,50 | 1.500 | 1.500,00
    if (/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(texto)) {
        return Number(texto.replace(/\./g, "").replace(",", "."));
    }

    // Ponto como separador decimal: 100.50
    if (/^\d+\.\d{1,2}$/.test(texto)) {
        return Number(texto);
    }

    return null;

}

function adicionarServicoAdicional(evento) {

    evento.preventDefault();

    const campoDescricao = document.getElementById(
        "descricaoServicoAdicional"
    );

    const campoValor = document.getElementById(
        "valorServicoAdicional"
    );

    if (!campoDescricao || !campoValor) return;

    const descricao = campoDescricao.value.trim();

    if (!descricao || descricao.length > 150) {

        alert("Informe a descrição do serviço adicional (até 150 caracteres).");
        campoDescricao.focus();

        return;

    }

    const valor = converterValorServicoAdicional(campoValor.value);

    if (!Number.isFinite(valor) || valor <= 0) {

        alert("Informe um valor válido, maior que zero. Ex.: 100,00");
        campoValor.focus();

        return;

    }

    servicosAdicionaisTemporarios.push({ descricao, valor });

    campoDescricao.value = "";
    campoValor.value = "";
    campoDescricao.focus();

    renderizarListaServicosAdicionais();

}

function removerServicoAdicional(evento) {

    const botao = evento.target.closest(
        "[data-remover-servico-adicional]"
    );

    if (!botao) return;

    evento.preventDefault();

    servicosAdicionaisTemporarios.splice(
        Number(botao.dataset.removerServicoAdicional),
        1
    );

    renderizarListaServicosAdicionais();

}

function prepararServicosAdicionais(servico) {

    servicosAdicionaisTemporarios = [];

    const area = document.getElementById("areaServicosAdicionaisEvolucao");
    const campoDescricao = document.getElementById("descricaoServicoAdicional");
    const campoValor = document.getElementById("valorServicoAdicional");
    const botao = document.getElementById("btnAdicionarServicoAdicional");
    const lista = document.getElementById("listaServicosAdicionaisEvolucao");

    if (area) {
        area.style.display =
            servico.status === "agendado" ||
            servico.status === "andamento"
                ? "block"
                : "none";
    }

    [campoDescricao, campoValor].forEach(campo => {

        if (!campo) return;

        campo.value = "";

        // Enter adiciona o serviço, sem registrar a evolução.
        campo.onkeydown = evento => {

            if (evento.key === "Enter") {
                adicionarServicoAdicional(evento);
            }

        };

    });

    if (botao) {
        botao.onclick = adicionarServicoAdicional;
    }

    if (lista) {
        lista.onclick = removerServicoAdicional;
    }

    renderizarListaServicosAdicionais();

}


// ==========================================
// ITENS REGISTRADOS (REMOÇÃO)
// ==========================================

function renderizarItensRegistrados(servicoId, evolucoes) {

    const area = document.getElementById("areaItensRegistradosEvolucao");
    const lista = document.getElementById("listaItensRegistradosEvolucao");

    if (!area || !lista) return;

    const podeRemover =
        servicoEmEvolucao?.id === servicoId &&
        servicoEmEvolucao.status === "andamento";

    const itens = podeRemover
        ? calcularItensAtivos(evolucoes)
        : { pecasUtilizadas: [], servicosAdicionais: [] };

    const registros = [
        ...itens.pecasUtilizadas.map(item => ({
            tipo: "peca",
            item,
            titulo: `${item.quantidade} × ${item.nome}`,
            valor: item.subtotal
        })),
        ...itens.servicosAdicionais.map(item => ({
            tipo: "servico",
            item,
            titulo: item.descricao,
            valor: item.valor
        }))
    ];

    area.style.display = registros.length ? "block" : "none";

    lista.innerHTML = registros.map((registro, indice) => `
        <div class="border rounded p-3 mb-2 d-flex justify-content-between align-items-center gap-2">
            <div class="text-break">
                <div class="fw-semibold">${escaparHTML(registro.titulo)}</div>
                <small class="text-muted">
                    ${registro.tipo === "peca" ? "Peça" : "Serviço"} — ${formatarValor(registro.valor)}
                </small>
            </div>
            <button
                type="button"
                class="btn btn-sm btn-outline-danger flex-shrink-0"
                data-remover-registrado="${indice}"
                aria-label="Remover do atendimento"
            >
                <i class="bi bi-trash"></i>
            </button>
        </div>
    `).join("");

    lista.onclick = evento => {

        const botao = evento.target.closest("[data-remover-registrado]");

        if (!botao) return;

        removerItemRegistrado(
            registros[Number(botao.dataset.removerRegistrado)],
            botao
        );

    };

}

async function removerItemRegistrado({ tipo, item, titulo }, botao) {

    const servico = servicoEmEvolucao;
    const usuario = auth.currentUser;

    if (!servico || !usuario) return;

    const pergunta = tipo === "peca"
        ? `Remover "${titulo}" do atendimento? A peça voltará ao estoque.`
        : `Remover o serviço "${titulo}" do atendimento?`;

    if (!confirm(pergunta)) return;

    const botoes = document.querySelectorAll("[data-remover-registrado]");

    try {

        botoes.forEach(elemento => elemento.disabled = true);
        botao.innerHTML = `<span class="spinner-border spinner-border-sm"></span>`;

        const servicoRef = doc(db, "servicos", servico.id);

        const consultaPublicaRef = doc(
            db,
            "consultasPublicas",
            servico.tokenPublico
        );

        // Versão do atendimento antes de conferir o item.
        const marcador = (await getDoc(servicoRef)).data()?.atualizadoEm;

        const resumo = await obterResumoPecasServico(servico.id);

        const atual = tipo === "peca"
            ? resumo.pecasUtilizadas.find(peca =>
                peca.pecaId === item.pecaId &&
                peca.valorUnitario === item.valorUnitario &&
                peca.quantidade === item.quantidade)
            : resumo.servicosAdicionais.find(registro =>
                registro.descricao === item.descricao &&
                registro.valor === item.valor);

        if (!atual) {
            throw new Error(
                "O item mudou. Feche o atendimento e abra novamente."
            );
        }

        const evolucaoId = doc(
            collection(db, "servicos", servico.id, "evolucoes")
        ).id;

        const mensagemRemocao = (tipo === "peca"
            ? `Peça removida do atendimento: ${titulo}. Devolvida ao estoque.`
            : `Serviço removido do atendimento: ${titulo}.`
        ).slice(0, 1000);

        const removidos = {
            pecasRemovidas: tipo === "peca" ? [atual] : [],
            servicosRemovidos: tipo === "servico" ? [atual] : []
        };

        await runTransaction(db, async transaction => {

            const servicoSnap = await transaction.get(servicoRef);
            const dados = servicoSnap.data();

            if (
                !dados ||
                dados.userId !== userIdOficina ||
                dados.status !== "andamento"
            ) {
                throw new Error(
                    "Só é possível remover itens de atendimentos em andamento."
                );
            }

            if (!marcador || !marcador.isEqual(dados.atualizadoEm)) {
                throw new Error(
                    "O atendimento foi atualizado. Tente novamente."
                );
            }

            if (tipo === "peca") {

                const pecaRef = doc(db, "pecas", atual.pecaId);
                const pecaSnap = await transaction.get(pecaRef);

                if (!pecaSnap.exists()) {
                    throw new Error("A peça não foi encontrada no estoque.");
                }

                registrarMovimentacaoEstoque({
                    transaction,
                    pecaRef,
                    peca: pecaSnap.data(),
                    quantidade: atual.quantidade,
                    tipo: "entrada",
                    userId: userIdOficina,
                    usuarioUid: usuario.uid,
                    perfilResponsavel: funcionarioId
                        ? "funcionario"
                        : "administrador",
                    motivo: "remocao_servico",
                    nomePeca: pecaSnap.data().nome,
                    servicoId: servico.id,
                    placaMoto: dados.motocicleta?.placa || ""
                });

            }

            transaction.set(
                doc(db, "servicos", servico.id, "evolucoes", evolucaoId),
                {
                    userId: userIdOficina,
                    servicoId: servico.id,
                    mensagem: mensagemRemocao,
                    pecasUtilizadas: [],
                    ...removidos,
                    criadoPorUid: usuario.uid,
                    criadoPorNome: nomeResponsavel,
                    funcionarioId: funcionarioId,
                    criadoEm: serverTimestamp()
                }
            );

            transaction.set(
                doc(db, "consultasPublicas", servico.tokenPublico,
                    "historico", evolucaoId),
                {
                    userId: userIdOficina,
                    servicoId: servico.id,
                    mensagem: mensagemRemocao,
                    pecasUtilizadas: [],
                    ...removidos,
                    responsavelNome: nomeResponsavel,
                    criadoEm: serverTimestamp()
                }
            );

            // O extrato lê os serviços removidos direto do atendimento.
            transaction.update(servicoRef, {
                status: "andamento",
                atualizadoEm: serverTimestamp(),
                ...(tipo === "servico"
                    ? {
                        servicosRemovidos: [
                            ...(dados.servicosRemovidos || []),
                            {
                                descricao: atual.descricao,
                                valor: atual.valor,
                                removidoEm: new Date(),
                                removidoPorNome: nomeResponsavel
                            }
                        ]
                    }
                    : {})
            });

            transaction.update(consultaPublicaRef, {
                status: "andamento",
                atualizadoEm: serverTimestamp()
            });

        });

        pecasDisponiveis = [];

        await carregarServicos();
        await carregarHistoricoEvolucao(servico);

    } catch (erro) {

        console.error("Erro ao remover item:", erro);
        alert(`Não foi possível remover o item.\n\n${erro.code ? "Tente novamente. Se o erro continuar, contate a administração da oficina." : erro.message}`);
        await carregarHistoricoEvolucao(servico);

    }

}

// ==========================================
// CANCELAR ATENDIMENTO
// ==========================================

async function confirmarCancelamentoServico() {

    const botao = document.getElementById(
        "btnConfirmarCancelamentoServico"
    );

    const elementoModalConfirmacao = document.getElementById(
        "modalConfirmarCancelamentoServico"
    );

    if (!botao || !elementoModalConfirmacao) {
        alert("Não foi possível localizar os elementos de confirmação.");
        return;
    }

    if (!servicoEmEvolucao) {
        alert("Nenhum atendimento foi selecionado.");
        return;
    }

    const usuario = auth.currentUser;

    if (!usuario) {
        alert("Sua sessão expirou. Faça login novamente.");
        return;
    }

    const servico = servicoEmEvolucao;

    if (
        servico.status !== "agendado" &&
        servico.status !== "andamento"
    ) {
        alert(
            "Somente atendimentos agendados ou em andamento podem ser cancelados."
        );
        return;
    }

    if (!servico.tokenPublico) {
        alert(
            "O atendimento não possui token público de acompanhamento."
        );
        return;
    }

    const textoOriginal = botao.innerHTML;

    try {

        botao.disabled = true;

        botao.innerHTML = `
            <span class="spinner-border spinner-border-sm me-2"></span>
            Cancelando atendimento...
        `;

        const perfilResponsavel = funcionarioId
            ? "funcionario"
            : "administrador";

        const servicoRef = doc(
            db,
            "servicos",
            servico.id
        );

        const consultaPublicaRef = doc(
            db,
            "consultasPublicas",
            servico.tokenPublico
        );

        const consultaMovimentacoes = query(
            collection(db, "movimentacoesEstoque"),
            where("userId", "==", userIdOficina),
            where("servicoId", "==", servico.id),
            where("motivo", "==", "retirada_servico")
        );

        const consultaRemocoes = query(
            collection(db, "movimentacoesEstoque"),
            where("userId", "==", userIdOficina),
            where("servicoId", "==", servico.id),
            where("motivo", "==", "remocao_servico")
        );

        // Se o atendimento mudar depois destas consultas, a transação para.
        const marcadorCancelamento =
            (await getDoc(servicoRef)).data()?.atualizadoEm;

        const remocoesSnap = await getDocs(consultaRemocoes);

        // A consulta é realizada antes da transação.
        // O resultado será utilizado dentro dela para calcular
        // as quantidades que precisam ser devolvidas ao estoque.
        const movimentacoesSnap = await getDocs(
            consultaMovimentacoes
        );

        const evolucaoId = doc(
            collection(
                db,
                "servicos",
                servico.id,
                "evolucoes"
            )
        ).id;

        const evolucaoInternaRef = doc(
            db,
            "servicos",
            servico.id,
            "evolucoes",
            evolucaoId
        );

        const historicoPublicoRef = doc(
            db,
            "consultasPublicas",
            servico.tokenPublico,
            "historico",
            evolucaoId
        );

        let quantidadeTotalDevolvida = 0;
        let quantidadeTiposPecasDevolvidas = 0;

        // ========================================
        // TRANSAÇÃO ÚNICA DE CANCELAMENTO
        // ========================================

        await runTransaction(db, async transaction => {

            // ====================================
            // PRIMEIRO: LER ATENDIMENTO E CONSULTA
            // ====================================

            const servicoSnap = await transaction.get(servicoRef);

            if (!servicoSnap.exists()) {
                throw new Error("O atendimento não foi encontrado.");
            }

            const dadosServico = servicoSnap.data();

            if (dadosServico.userId !== userIdOficina) {
                throw new Error(
                    "Este atendimento não pertence à sua oficina."
                );
            }

            if (
                marcadorCancelamento &&
                !marcadorCancelamento.isEqual(dadosServico.atualizadoEm)
            ) {
                throw new Error(
                    "O atendimento foi atualizado. Tente cancelar novamente."
                );
            }

            if (
                dadosServico.status === "cancelado" ||
                dadosServico.status === "concluido"
            ) {
                throw new Error(
                    "Este atendimento já foi finalizado ou cancelado."
                );
            }

            if (
                dadosServico.status !== "agendado" &&
                dadosServico.status !== "andamento"
            ) {
                throw new Error("O status atual do atendimento é inválido.");
            }

            if (dadosServico.tokenPublico !== servico.tokenPublico) {
                throw new Error(
                    "O token de acompanhamento do atendimento foi alterado."
                );
            }

            const consultaPublicaSnap = await transaction.get(
                consultaPublicaRef
            );

            if (!consultaPublicaSnap.exists()) {
                throw new Error(
                    "O registro público de acompanhamento não foi encontrado."
                );
            }

            const dadosConsultaPublica = consultaPublicaSnap.data();

            if (
                dadosConsultaPublica.userId !== userIdOficina ||
                dadosConsultaPublica.servicoId !== servico.id
            ) {
                throw new Error(
                    "O registro público não corresponde a este atendimento."
                );
            }

            // ====================================
            // SEGUNDO: PROCESSAR RETIRADAS DO SERVIÇO
            // ====================================

            // IMPORTANTE:
            // Não usamos transaction.get() aqui porque o Firestore
            // não permite ler consultas (Query) dessa forma.
            // Utilizamos o resultado de getDocs() obtido antes
            // da transação, armazenado em movimentacoesSnap.

            const pecasAgrupadas = new Map();

            movimentacoesSnap.forEach(documento => {

                const movimentacao = documento.data();

                if (movimentacao.tipo !== "saida") {
                    throw new Error(
                        "Foi encontrada uma movimentação de retirada inválida."
                    );
                }

                if (!movimentacao.pecaId) {
                    throw new Error(
                        "Uma movimentação não possui identificação da peça."
                    );
                }

                const quantidade = Number(movimentacao.quantidade);

                if (
                    !Number.isSafeInteger(quantidade) ||
                    quantidade <= 0
                ) {
                    throw new Error(
                        "Foi encontrada uma quantidade inválida no histórico de estoque."
                    );
                }

                const quantidadeAnterior =
                    pecasAgrupadas.get(movimentacao.pecaId)?.quantidade || 0;

                const quantidadeAcumulada =
                    quantidadeAnterior + quantidade;

                if (!Number.isSafeInteger(quantidadeAcumulada)) {
                    throw new Error(
                        "A quantidade acumulada de devolução é inválida."
                    );
                }

                pecasAgrupadas.set(movimentacao.pecaId, {
                    pecaId: movimentacao.pecaId,
                    quantidade: quantidadeAcumulada
                });

            });

            remocoesSnap.forEach(documento => {

                const { pecaId, quantidade } = documento.data();
                const registro = pecasAgrupadas.get(pecaId);
                const restante = (registro?.quantidade || 0) - Number(quantidade);

                if (!Number.isSafeInteger(restante) || restante < 0) {
                    throw new Error(
                        "O histórico de remoções de peças é inconsistente."
                    );
                }

                if (restante === 0) {
                    pecasAgrupadas.delete(pecaId);
                } else {
                    registro.quantidade = restante;
                }

            });

            // ====================================
            // TERCEIRO: LER TODAS AS PEÇAS
            // ====================================

            const pecasLidas = [];

            for (const registro of pecasAgrupadas.values()) {

                const pecaRef = doc(
                    db,
                    "pecas",
                    registro.pecaId
                );

                const pecaSnap = await transaction.get(pecaRef);

                if (!pecaSnap.exists()) {
                    throw new Error(
                        `A peça ${registro.pecaId} não foi encontrada para devolução.`
                    );
                }

                const dadosPeca = pecaSnap.data();

                if (dadosPeca.userId !== userIdOficina) {
                    throw new Error(
                        "Foi encontrada uma peça que não pertence à sua oficina."
                    );
                }

                pecasLidas.push({
                    ref: pecaRef,
                    dados: dadosPeca,
                    quantidade: registro.quantidade
                });

            }

            // ====================================
            // QUARTO: DEVOLVER PEÇAS AO ESTOQUE
            // ====================================

            for (const registro of pecasLidas) {

                registrarMovimentacaoEstoque({

                    transaction,

                    pecaRef: registro.ref,
                    peca: registro.dados,

                    quantidade: registro.quantidade,

                    tipo: "entrada",

                    userId: userIdOficina,
                    usuarioUid: usuario.uid,
                    perfilResponsavel,

                    motivo: "devolucao_cancelamento",

                    nomePeca: registro.dados.nome,

                    servicoId: servico.id,

                    placaMoto: dadosServico.motocicleta?.placa || ""

                });

                quantidadeTotalDevolvida += registro.quantidade;

            }

            quantidadeTiposPecasDevolvidas = pecasLidas.length;

            // ====================================
            // QUINTO: REGISTRAR HISTÓRICO INTERNO
            // ====================================

            const mensagemCancelamento =
                quantidadeTotalDevolvida > 0
                    ? `Atendimento cancelado. ${quantidadeTotalDevolvida} unidade(s) de peça(s) devolvida(s) ao estoque.`
                    : "Atendimento cancelado. Nenhuma peça precisou ser devolvida ao estoque.";

            transaction.set(evolucaoInternaRef, {

                userId: userIdOficina,
                servicoId: servico.id,

                mensagem: mensagemCancelamento,

                pecasUtilizadas: [],

                criadoPorUid: usuario.uid,
                criadoPorNome: nomeResponsavel,
                funcionarioId: funcionarioId,

                criadoEm: serverTimestamp()

            });

            // ====================================
            // SEXTO: REGISTRAR HISTÓRICO PÚBLICO
            // ====================================

            transaction.set(historicoPublicoRef, {

                userId: userIdOficina,
                servicoId: servico.id,

                mensagem: mensagemCancelamento,

                pecasUtilizadas: [],

                responsavelNome: nomeResponsavel,

                criadoEm: serverTimestamp()

            });

            // ====================================
            // SÉTIMO: ATUALIZAR ATENDIMENTO
            // ====================================

            transaction.update(servicoRef, {

                status: "cancelado",

                canceladoEm: serverTimestamp(),
                canceladoPorUid: usuario.uid,
                canceladoPorNome: nomeResponsavel,
                canceladoPorFuncionarioId: funcionarioId,

                atualizadoEm: serverTimestamp()

            });

            // ====================================
            // OITAVO: ATUALIZAR ACOMPANHAMENTO PÚBLICO
            // ====================================

            transaction.update(consultaPublicaRef, {

                status: "cancelado",

                canceladoEm: serverTimestamp(),
                canceladoPorNome: nomeResponsavel,

                atualizadoEm: serverTimestamp()

            });

        });

        // ========================================
        // TRANSAÇÃO CONFIRMADA
        // ========================================

        pecasSelecionadasTemporarias = [];
        pecasDisponiveis = [];

        servicoEmEvolucao = null;

        const modalConfirmacao =
            bootstrap.Modal.getOrCreateInstance(
                elementoModalConfirmacao
            );

        modalConfirmacao.hide();

        await carregarServicos();

        const mensagemSucesso =
            quantidadeTotalDevolvida > 0
                ? `Atendimento cancelado. ${quantidadeTotalDevolvida} unidade(s) de peça(s), de ${quantidadeTiposPecasDevolvidas} tipo(s), devolvida(s) ao estoque.`
                : "Atendimento cancelado com sucesso. Nenhuma peça precisou ser devolvida.";

        exibirMensagem(
            mensagemSucesso,
            "success"
        );

    } catch (erro) {

        console.error("Erro ao cancelar atendimento:", erro);
        console.error("Código:", erro.code);
        console.error("Mensagem:", erro.message);

        alert(
            `Não foi possível cancelar o atendimento.\n\n${erro.code ? "Tente novamente. Se o erro continuar, contate a administração da oficina." : erro.message}\n\nNenhuma alteração desta operação foi confirmada.`
        );

    } finally {

        botao.disabled = false;
        botao.innerHTML = textoOriginal;

    }

}

// ==========================================
// COMPROVANTE DO ATENDIMENTO
// ==========================================

// O Bootstrap não empilha modais: fecha um antes de abrir o outro.
function trocarModal(modalAtual, proximoModal) {

    modalAtual.addEventListener(
        "hidden.bs.modal",
        () => bootstrap.Modal.getOrCreateInstance(proximoModal).show(),
        { once: true }
    );

    bootstrap.Modal.getOrCreateInstance(modalAtual).hide();

}

function atualizarBotaoComprovante(servico) {

    const botao = document.getElementById("btnComprovanteServico");

    if (!botao) return;

    botao.style.display = servico.status === "concluido"
        ? "inline-block"
        : "none";

    botao.innerHTML = `
        <i class="bi bi-receipt me-2"></i>
        ${servico.comprovante ? "Ver comprovante" : "Gerar comprovante"}
    `;

    botao.onclick = () => {

        const modalEvolucao = document.getElementById(
            "modalEvolucaoServico"
        );

        if (servicoEmEvolucao?.comprovante) {
            exibirComprovante(servicoEmEvolucao.comprovante, modalEvolucao);
            return;
        }

        const modalPagamento = document.getElementById(
            "modalPagamentoServico"
        );

        const campoPagamento = document.getElementById(
            "formaPagamentoServico"
        );

        const botaoConfirmar = document.getElementById(
            "btnConfirmarPagamentoServico"
        );

        if (!modalPagamento || !campoPagamento || !botaoConfirmar) {
            alert("O modal de pagamento não foi encontrado no HTML.");
            return;
        }

        campoPagamento.value = "";
        document.getElementById("mensagemPagamentoServico").textContent = "";
        botaoConfirmar.onclick = gerarComprovante;

        trocarModal(modalEvolucao, modalPagamento);

    };

}

function exibirComprovante(comprovante, modalAtual) {

    const modalComprovante = document.getElementById(
        "modalComprovanteServico"
    );

    if (!modalComprovante) {
        alert("O modal do comprovante não foi encontrado no HTML.");
        return;
    }

    document.getElementById("conteudoComprovanteServico").innerHTML =
        montarComprovanteHTML(comprovante);

    document.getElementById("btnBaixarComprovanteServico").onclick =
        () => baixarComprovantePDF(comprovante);

    modalComprovante.addEventListener(
        "hidden.bs.modal",
        limparImpressaoComprovante,
        { once: true }
    );

    trocarModal(modalAtual, modalComprovante);

}

async function gerarComprovante() {

    const botao = document.getElementById("btnConfirmarPagamentoServico");
    const mensagem = document.getElementById("mensagemPagamentoServico");
    const formaPagamento = document.getElementById(
        "formaPagamentoServico"
    ).value;

    const servico = servicoEmEvolucao;

    if (!servico) return;

    if (!["Dinheiro", "Pix", "Cartão de débito", "Cartão de crédito"]
        .includes(formaPagamento)) {
        mensagem.textContent = "Selecione a forma de pagamento.";
        return;
    }

    const textoOriginal = botao.innerHTML;

    try {

        botao.disabled = true;
        botao.innerHTML = `
            <span class="spinner-border spinner-border-sm me-2"></span>
            Gerando...
        `;
        mensagem.textContent = "";

        const servicoRef = doc(db, "servicos", servico.id);

        const consultaPublicaRef = doc(
            db,
            "consultasPublicas",
            servico.tokenPublico
        );

        const oficinaSnap = await getDoc(doc(db, "oficina", userIdOficina));

        const oficinaNome = oficinaSnap.data()?.nome || "Oficina";

        await runTransaction(db, async transaction => {

            const servicoSnap = await transaction.get(servicoRef);
            const consultaSnap = await transaction.get(consultaPublicaRef);

            if (!servicoSnap.exists() || !consultaSnap.exists()) {
                throw new Error("O atendimento não foi encontrado.");
            }

            const dados = servicoSnap.data();
            const consulta = consultaSnap.data();

            if (
                dados.userId !== userIdOficina ||
                consulta.userId !== userIdOficina ||
                consulta.servicoId !== servico.id
            ) {
                throw new Error(
                    "Os dados do atendimento e da consulta pública não correspondem."
                );
            }

            if (dados.status !== "concluido") {
                throw new Error(
                    "Somente atendimentos concluídos geram comprovante."
                );
            }

            // Já gerado em outra tela: não sobrescrever o pagamento.
            if (dados.comprovante) return;

            const moto = dados.motocicleta || {};

            const comprovante = {
                numero: servico.id.slice(0, 8).toUpperCase(),
                oficinaNome,
                clienteNome: dados.cliente?.nome || "",
                motocicleta: {
                    marca: moto.marca || "",
                    modelo: moto.modelo || "",
                    placa: moto.placa || ""
                },
                descricaoInicial: dados.descricaoInicial || "",
                valorServicoInicial: Number(dados.valorEstimado || 0),
                servicosAdicionais: consulta.servicosAdicionais || [],
                pecasUtilizadas: consulta.pecasUtilizadas || [],
                valorMaoDeObra: Number(dados.valorMaoDeObra || 0),
                valorTotal: Number(dados.valorTotal || 0),
                formaPagamento,
                concluidoEm: dados.concluidoEm || null,
                geradoEm: serverTimestamp(),
                geradoPorNome: nomeResponsavel
            };

            transaction.update(servicoRef, {
                comprovante,
                atualizadoEm: serverTimestamp()
            });

            transaction.update(consultaPublicaRef, {
                comprovante,
                atualizadoEm: serverTimestamp()
            });

        });

        const atualizado = await getDoc(servicoRef);

        servicoEmEvolucao = {
            id: servico.id,
            ...atualizado.data()
        };

        atualizarBotaoComprovante(servicoEmEvolucao);

        await carregarServicos();

        exibirComprovante(
            servicoEmEvolucao.comprovante,
            document.getElementById("modalPagamentoServico")
        );

    } catch (erro) {

        console.error("Erro ao gerar comprovante:", erro);

        mensagem.textContent =
            `Não foi possível gerar o comprovante. ${erro.code ? "Tente novamente. Se o erro continuar, contate a administração da oficina." : erro.message}`;

    } finally {

        botao.disabled = false;
        botao.innerHTML = textoOriginal;

    }

}

// ==========================================
// MODAL DE EVOLUÇÃO DO SERVIÇO
// ==========================================


function abrirEvolucaoServico(servicoId) {

    const servico = servicos.find(item => item.id === servicoId);

    if (!servico) {

        exibirMensagem(
            "Não foi possível localizar o atendimento selecionado.",
            "warning"
        );

        return;

    }

    const elementoModal = document.getElementById(
        "modalEvolucaoServico"
    );

    if (!elementoModal) {

        exibirMensagem(
            "O modal de evolução não foi encontrado. Verifique se o HTML foi carregado.",
            "danger"
        );

        return;

    }

    const campos = {

        identificacao: elementoModal.querySelector("#identificacaoEvolucaoServico"),
        nomeCliente: elementoModal.querySelector("#nomeClienteEvolucao"),
        whatsapp: elementoModal.querySelector("#whatsappClienteEvolucao"),
        status: elementoModal.querySelector("#statusServicoEvolucao"),
        moto: elementoModal.querySelector("#motoServicoEvolucao"),
        placa: elementoModal.querySelector("#placaServicoEvolucao"),
        km: elementoModal.querySelector("#kmServicoEvolucao"),
        data: elementoModal.querySelector("#dataServicoEvolucao"),
        descricaoInicial: elementoModal.querySelector("#descricaoInicialEvolucao"),
        historico: elementoModal.querySelector("#historicoEvolucaoServico"),
        pecas: elementoModal.querySelector("#listaPecasEvolucaoServico")

    };

    const campoAusente = Object.values(campos).some(
        campo => !campo
    );

    if (campoAusente) {

        exibirMensagem(
            "O HTML do modal de evolução está incompleto. Confira os identificadores dos elementos.",
            "danger"
        );

        return;

    }

    const formularioEvolucao = elementoModal.querySelector(
        "#formNovaEvolucaoServico"
    );

    const campoEvolucao = elementoModal.querySelector(
        "#descricaoNovaEvolucao"
    );

    const botaoEvolucao = elementoModal.querySelector(
        "#btnRegistrarEvolucao"
    );

    const botaoFinalizar = elementoModal.querySelector(
        "#btnFinalizarServico"
    );

    const areaNovaEvolucao = elementoModal.querySelector(
        "#areaNovaEvolucaoServico"
    );

    const areaPecas = elementoModal.querySelector(
        "#areaPecasEvolucaoServico"
    );

    if (!formularioEvolucao || !campoEvolucao || !botaoEvolucao) {

        exibirMensagem(
            "O formulário de atualização não foi encontrado no HTML do modal.",
            "danger"
        );

        return;

    }

    servicoEmEvolucao = servico;

    const cliente = servico.cliente || {};
    const moto = servico.motocicleta || {};

    campos.identificacao.textContent =
        `Atendimento de ${formatarData(servico.data)} às ${servico.horario || "-"}`;

    campos.nomeCliente.textContent = cliente.nome || "-";
    campos.whatsapp.textContent = cliente.whatsapp || "-";

    campos.status.innerHTML = obterBadgeStatus(servico.status);

    campos.moto.textContent =
        `${moto.marca || ""} ${moto.modelo || ""}`.trim() || "-";

    campos.placa.textContent = moto.placa || "-";

    campos.km.textContent =
        moto.kmAtual !== null && moto.kmAtual !== undefined
            ? `${Number(moto.kmAtual).toLocaleString("pt-BR")} km`
            : "-";

    campos.data.textContent =
        `${formatarData(servico.data)} às ${servico.horario || "-"}`;

    campos.descricaoInicial.textContent =
        servico.descricaoInicial || "-";

    pecasSelecionadasTemporarias = [];
    pecasDisponiveis = [];

    renderizarListaPecasTemporarias();

    prepararServicosAdicionais(servico);

    // ========================================
    // CONTROLE DOS BOTÕES E ÁREAS
    // ========================================

    const estaEmAndamento = servico.status === "andamento";

    if (botaoFinalizar) {

        botaoFinalizar.style.display = estaEmAndamento
            ? "inline-block"
            : "none";

        botaoFinalizar.onclick = () => {

            if (
                !servicoEmEvolucao ||
                servicoEmEvolucao.status !== "andamento"
            ) {

                alert(
                    "Somente atendimentos em andamento podem ser finalizados."
                );

                return;

            }

            const modalFinalizar = document.getElementById(
                "modalFinalizarServico"
            );

            if (!modalFinalizar) {

                alert(
                    "O modal de finalização não foi encontrado no HTML."
                );

                return;

            }

            bootstrap.Modal.getOrCreateInstance(
                modalFinalizar
            ).show();

        };

    }
    
    // ========================================
// CONFIRMAR FINALIZAÇÃO DO ATENDIMENTO
// ========================================

const botaoConfirmarFinalizacao = document.getElementById(
    "btnConfirmarFinalizacaoServico"
);

if (botaoConfirmarFinalizacao) {

    botaoConfirmarFinalizacao.onclick =
        confirmarFinalizacaoServico;

}

    if (areaNovaEvolucao) {
        areaNovaEvolucao.style.display = estaEmAndamento ||
            servico.status === "agendado"
                ? "block"
                : "none";
    }

    if (areaPecas) {
        areaPecas.style.display = estaEmAndamento ||
            servico.status === "agendado"
                ? "block"
                : "none";
    }

    const botaoAdicionarPeca = elementoModal.querySelector(
        "#btnAdicionarPecaEvolucao"
    );

    if (botaoAdicionarPeca) {

        botaoAdicionarPeca.onclick = abrirFormularioSelecaoPeca;

    }

    formularioEvolucao.onsubmit = registrarEvolucaoServico;

    campoEvolucao.value = "";

    const mensagem = elementoModal.querySelector(
        "#mensagemEvolucaoServico"
    );

    if (mensagem) {
        mensagem.innerHTML = "";
    }

    // ========================================
    // ABRIR MODAL DE CONFIRMAÇÃO DE CANCELAMENTO
    // ========================================

    const botaoCancelar = elementoModal.querySelector(
        "#btnCancelarServico"
    );

    if (botaoCancelar) {

        botaoCancelar.style.display =
            servico.status === "agendado" ||
            servico.status === "andamento"
                ? "inline-block"
                : "none";

        botaoCancelar.onclick = () => {

            if (
                servicoEmEvolucao.status !== "agendado" &&
                servicoEmEvolucao.status !== "andamento"
            ) {

                alert(
                    "Somente atendimentos agendados ou em andamento podem ser cancelados."
                );

                return;

            }

            const modalConfirmacaoElemento = document.getElementById(
                "modalConfirmarCancelamentoServico"
            );

            if (!modalConfirmacaoElemento) {

                alert(
                    "O modal de confirmação de cancelamento não foi encontrado no HTML."
                );

                return;

            }

            const modalEvolucao = bootstrap.Modal.getOrCreateInstance(
                elementoModal
            );

            const modalConfirmacao = bootstrap.Modal.getOrCreateInstance(
                modalConfirmacaoElemento
            );

            elementoModal.addEventListener(
                "hidden.bs.modal",
                () => {
                    modalConfirmacao.show();
                },
                { once: true }
            );

            modalEvolucao.hide();

        };

    }

    // ========================================
    // CONFIRMAÇÃO DO CANCELAMENTO
    // ========================================

    const botaoConfirmarCancelamento = document.getElementById(
        "btnConfirmarCancelamentoServico"
    );

    if (botaoConfirmarCancelamento) {

        botaoConfirmarCancelamento.onclick =
            confirmarCancelamentoServico;

    }

    atualizarBotaoComprovante(servico);

    // Esconder a lista do atendimento anterior enquanto carrega.
    renderizarItensRegistrados(servico.id, []);

    carregarHistoricoEvolucao(servico);

    bootstrap.Modal.getOrCreateInstance(
        elementoModal
    ).show();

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

        const linkAcompanhamento = servico.tokenPublico
            ? `acompanhar-servico.html?token=${encodeURIComponent(servico.tokenPublico)}`
            : "";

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
                    <div class="d-flex flex-wrap gap-1">

                        <button
                            type="button"
                            class="btn btn-sm btn-outline-primary"
                            data-acao="evolucao"
                            data-id="${escaparHTML(servico.id)}"
                            title="Abrir evolução do serviço"
                        >
                            <i class="bi bi-clipboard2-pulse"></i>

                            <span class="d-none d-md-inline">
                                Evolução
                            </span>
                        </button>

                        ${
                            linkAcompanhamento
                                ? `
                                    <a
                                        href="${escaparHTML(linkAcompanhamento)}"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        class="btn btn-sm btn-outline-success"
                                        title="Acompanhar atualizações"
                                    >
                                        <i class="bi bi-eye"></i>

                                        <span class="d-none d-md-inline">
                                            Acompanhar
                                        </span>
                                    </a>
                                `
                                : ""
                        }

                    </div>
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

pesquisaServicos.addEventListener(
    "input",
    renderizarTabelaServicos
);

filtroStatus.addEventListener(
    "change",
    renderizarTabelaServicos
);

tabelaServicos.addEventListener("click", evento => {

    const botao = evento.target.closest(
        '[data-acao="evolucao"]'
    );

    if (!botao) return;

    abrirEvolucaoServico(botao.dataset.id);

});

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
            erro.code ? "Não foi possível iniciar a agenda. Tente novamente. Se o erro continuar, contate a administração da oficina." : erro.message,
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
