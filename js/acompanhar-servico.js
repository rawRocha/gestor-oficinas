
import { db } from "./firebase.js";

import {
    doc,
    getDoc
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

function nomeStatus(status) {
    const nomes = {
        agendado: "Agendado",
        emAndamento: "Em andamento",
        em_andamento: "Em andamento",
        aguardandoPecas: "Aguardando peças",
        aguardando_pecas: "Aguardando peças",
        concluido: "Concluído",
        finalizado: "Finalizado",
        cancelado: "Cancelado"
    };

    return nomes[status] || status || "Não informado";
}

// ==========================================
// HISTÓRICO
// ==========================================

function carregarHistorico(historico) {
    const lista = document.getElementById("listaHistorico");

    lista.replaceChildren();

    if (!Array.isArray(historico) || historico.length === 0) {
        const mensagem = document.createElement("p");

        mensagem.className = "text-muted mb-0";
        mensagem.textContent = "Nenhuma atualização registrada.";

        lista.appendChild(mensagem);
        return;
    }

    const historicoOrdenado = [...historico].sort((a, b) => {
        const dataA = a.criadoEm?.toDate
            ? a.criadoEm.toDate()
            : new Date(a.criadoEm);

        const dataB = b.criadoEm?.toDate
            ? b.criadoEm.toDate()
            : new Date(b.criadoEm);

        return dataB - dataA;
    });

    historicoOrdenado.forEach(item => {
        const bloco = document.createElement("div");
        bloco.className = "historico-item";

        const ponto = document.createElement("div");
        ponto.className = "historico-ponto";

        const titulo = document.createElement("div");
        titulo.className = "fw-semibold";
        titulo.textContent = nomeStatus(item.status);

        const mensagem = document.createElement("p");
        mensagem.className = "mb-1 mt-1 text-secondary";
        mensagem.textContent = item.mensagem || "";

        const data = document.createElement("div");
        data.className = "historico-data";
        data.textContent = formatarDataHora(item.criadoEm);

        bloco.appendChild(ponto);
        bloco.appendChild(titulo);
        bloco.appendChild(mensagem);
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
            mostrarErro("Serviço não encontrado. Verifique se o link está correto.");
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
        // STATUS E HISTÓRICO
        // ======================================

        document.getElementById("statusAtual").textContent =
            nomeStatus(dados.status);

        carregarHistorico(dados.historico);

        // ======================================
        // EXIBIR PÁGINA
        // ======================================

        areaCarregamento.classList.add("d-none");
        areaErro.classList.add("d-none");
        conteudoServico.classList.remove("d-none");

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
