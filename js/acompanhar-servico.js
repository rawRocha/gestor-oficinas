
import { db } from "./firebase.js";

import {
    doc,
    getDoc,
    collection,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// ==========================================
// ELEMENTOS
// ==========================================

const areaCarregamento = document.getElementById("areaCarregamento");
const areaErro = document.getElementById("areaErro");
const mensagemErro = document.getElementById("mensagemErro");
const conteudoServico = document.getElementById("conteudoServico");

// ==========================================
// FUNÇÕES AUXILIARES
// ==========================================

function mostrarErro(mensagem) {
    areaCarregamento.classList.add("d-none");
    conteudoServico.classList.add("d-none");

    mensagemErro.textContent = mensagem;
    areaErro.classList.remove("d-none");
}

function formatarData(data) {
    if (!data) return "-";

    const partes = data.split("-");

    if (partes.length !== 3) return data;

    return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function formatarDataHora(valor) {
    if (!valor) return "Data não informada";

    let data;

    if (typeof valor.toDate === "function") {
        data = valor.toDate();
    } else {
        data = new Date(valor);
    }

    if (Number.isNaN(data.getTime())) {
        return "Data não informada";
    }

    return data.toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function formatarMoeda(valor) {
    return Number(valor || 0).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL"
    });
}

function nomeStatus(status) {
    const nomes = {
        agendado: "Agendado",
        emAndamento: "Em andamento",
        em_andamento: "Em andamento",
        andamento: "Em andamento",
        aguardandoPecas: "Aguardando peças",
        aguardando_pecas: "Aguardando peças",
        concluido: "Concluído",
        finalizado: "Finalizado",
        cancelado: "Cancelado"
    };

    return nomes[status] || status || "Não informado";
}

// ==========================================
// EXIBIR PEÇAS UTILIZADAS
// ==========================================

function criarListaPecas(pecas) {
    const container = document.createElement("div");

    container.className = "mt-3";

    const titulo = document.createElement("div");

    titulo.className = "fw-semibold small mb-2";
    titulo.textContent = "Peças utilizadas:";

    container.appendChild(titulo);

    let totalGeral = 0;

    pecas.forEach(peca => {
        const quantidade = Number(peca.quantidade || 0);
        const valorUnitario = Number(peca.valorUnitario || 0);
        const subtotal = quantidade * valorUnitario;

        totalGeral += subtotal;

        const item = document.createElement("div");

        item.className = "border rounded p-2 mb-2";

        const nome = document.createElement("div");

        nome.className = "fw-semibold";
        nome.textContent = peca.nome || "Peça sem identificação";

        const quantidadeValor = document.createElement("div");

        quantidadeValor.className = "small text-secondary";

        quantidadeValor.textContent =
            `${quantidade} unidade(s) × ${formatarMoeda(valorUnitario)}`;

        const subtotalElemento = document.createElement("div");

        subtotalElemento.className = "small fw-semibold mt-1";

        subtotalElemento.textContent =
            `Subtotal: ${formatarMoeda(subtotal)}`;

        item.appendChild(nome);
        item.appendChild(quantidadeValor);
        item.appendChild(subtotalElemento);

        container.appendChild(item);
    });

    const total = document.createElement("div");

    total.className = "text-end fw-semibold mt-2";

    total.textContent =
        `Total das peças: ${formatarMoeda(totalGeral)}`;

    container.appendChild(total);

    return container;
}

// ==========================================
// HISTÓRICO
// ==========================================

function carregarHistorico(historicoInicial, atualizacoes) {

    const lista = document.getElementById("listaHistorico");

    lista.replaceChildren();

    const historicoCompleto = [
        ...(Array.isArray(historicoInicial) ? historicoInicial : []),
        ...atualizacoes
    ];

    if (historicoCompleto.length === 0) {

        const mensagem = document.createElement("p");

        mensagem.className = "text-muted mb-0";
        mensagem.textContent = "Nenhuma atualização registrada.";

        lista.appendChild(mensagem);

        return;
    }

    const historicoOrdenado = [...historicoCompleto].sort((a, b) => {

        function obterData(item) {
            if (!item.criadoEm) return 0;

            if (typeof item.criadoEm.toDate === "function") {
                return item.criadoEm.toDate().getTime();
            }

            const data = new Date(item.criadoEm);

            return Number.isNaN(data.getTime())
                ? 0
                : data.getTime();
        }

        return obterData(b) - obterData(a);

    });

    historicoOrdenado.forEach(item => {

        const bloco = document.createElement("div");
        bloco.className = "historico-item";

        const ponto = document.createElement("div");
        ponto.className = "historico-ponto";

        const titulo = document.createElement("div");
        titulo.className = "fw-semibold";

        titulo.textContent = item.status
            ? nomeStatus(item.status)
            : "Atualização do serviço";

        const mensagem = document.createElement("p");
        mensagem.className = "mb-1 mt-1 text-secondary";
        mensagem.textContent = item.mensagem || "";

        const data = document.createElement("div");
        data.className = "historico-data";
        data.textContent = formatarDataHora(item.criadoEm);

        bloco.appendChild(ponto);
        bloco.appendChild(titulo);
        bloco.appendChild(mensagem);

        // PEÇAS UTILIZADAS NA ATUALIZAÇÃO

        if (
            Array.isArray(item.pecasUtilizadas) &&
            item.pecasUtilizadas.length > 0
        ) {
            bloco.appendChild(
                criarListaPecas(item.pecasUtilizadas)
            );
        }

        if (item.responsavelNome) {

            const responsavel = document.createElement("div");

            responsavel.className = "historico-data mt-2";

            responsavel.textContent =
                `Responsável: ${item.responsavelNome}`;

            bloco.appendChild(responsavel);
        }

        bloco.appendChild(data);

        lista.appendChild(bloco);

    });
}

// ==========================================
// CONSULTAR SERVIÇO
// ==========================================

async function carregarServico() {

    try {

        const parametros = new URLSearchParams(window.location.search);
        const token = parametros.get("token");

        if (!token) {

            mostrarErro("Link inválido ou sem identificação do serviço.");

            return;
        }

        const consultaRef = doc(db, "consultasPublicas", token);

        const consultaSnap = await getDoc(consultaRef);

        if (!consultaSnap.exists()) {

            mostrarErro(
                "Serviço não encontrado. Verifique se o link está correto."
            );

            return;
        }

        const dados = consultaSnap.data();

        // ======================================
        // DADOS DA MOTOCICLETA
        // ======================================

        const motocicleta = dados.motocicleta || {};

        document.getElementById("marcaMoto").textContent =
            motocicleta.marca || "-";

        document.getElementById("modeloMoto").textContent =
            motocicleta.modelo || "-";

        // ======================================
        // AGENDAMENTO
        // ======================================

        document.getElementById("dataServico").textContent =
            formatarData(dados.data);

        document.getElementById("horarioServico").textContent =
            dados.horario || "-";

        // ======================================
        // STATUS ATUAL
        // ======================================

        document.getElementById("statusAtual").textContent =
            nomeStatus(dados.status);

        // ======================================
        // EXIBIR PÁGINA
        // ======================================

        areaCarregamento.classList.add("d-none");
        areaErro.classList.add("d-none");
        conteudoServico.classList.remove("d-none");

        // ======================================
        // ACOMPANHAR HISTÓRICO EM TEMPO REAL
        // ======================================

        const historicoRef = collection(
            db,
            "consultasPublicas",
            token,
            "historico"
        );

        onSnapshot(
            historicoRef,

            snapshot => {

                const atualizacoes = snapshot.docs.map(documento => ({
                    id: documento.id,
                    ...documento.data()
                }));

                carregarHistorico(
                    dados.historico,
                    atualizacoes
                );

            },

            erro => {

                console.error(
                    "Erro ao acompanhar histórico:",
                    erro
                );

                const lista = document.getElementById("listaHistorico");

                lista.replaceChildren();

                const mensagem = document.createElement("p");

                mensagem.className = "text-danger mb-0";
                mensagem.textContent =
                    "Não foi possível carregar as atualizações do serviço.";

                lista.appendChild(mensagem);

            }
        );

    } catch (erro) {

        console.error("Erro ao consultar serviço:", erro);

        mostrarErro(
            "Não foi possível carregar as informações. Tente novamente mais tarde."
        );

    }
}

// ==========================================
// INICIALIZAÇÃO
// ==========================================

carregarServico();
