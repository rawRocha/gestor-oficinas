
import { db } from "./firebase.js";

import {
    doc,
    getDoc,
    collection,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import {
    montarComprovanteHTML,
    baixarComprovantePDF,
    limparImpressaoComprovante
} from "./comprovante.js";

document
    .getElementById("modalComprovante")
    .addEventListener("hidden.bs.modal", limparImpressaoComprovante);

// ==========================================
// ELEMENTOS
// ==========================================

const areaCarregamento = document.getElementById("areaCarregamento");
const areaErro = document.getElementById("areaErro");
const mensagemErro = document.getElementById("mensagemErro");
const conteudoServico = document.getElementById("conteudoServico");

const resumoFinanceiro = document.getElementById("resumoFinanceiro");
const listaPecasFinal = document.getElementById("listaPecasFinal");

// QUADRO DO VALOR ESTIMADO

const quadroValorEstimado = document.createElement("div");

quadroValorEstimado.className = "card border-primary mb-3";

quadroValorEstimado.innerHTML = `
    <div class="card-body">
        <div class="small text-secondary mb-1">
            Valor inicialmente estimado
        </div>

        <div
            id="valorEstimadoServico"
            class="fs-4 fw-bold text-primary"
        >
            R$ 0,00
        </div>

        <small class="text-secondary">
            Este valor é uma estimativa inicial e poderá mudar
            conforme as necessidades do atendimento.
        </small>

        <div id="areaValorParcial" class="border-top mt-3 pt-2 d-none">
            <div class="linha-financeira">
                <span>Serviços adicionais</span>
                <strong id="parcialServicos">R$ 0,00</strong>
            </div>
            <div class="linha-financeira">
                <span>Peças</span>
                <strong id="parcialPecas">R$ 0,00</strong>
            </div>
            <div class="total-final">
                <small>Total parcial</small>
                <strong id="parcialTotal">R$ 0,00</strong>
            </div>
            <div class="aviso-financeiro">
                A mão de obra adicional, se houver, entra na finalização.
            </div>
        </div>
    </div>
`;

resumoFinanceiro.parentNode.insertBefore(
    quadroValorEstimado,
    resumoFinanceiro
);

let dadosConsulta = null;
let atualizacoesHistorico = null;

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

    const partes = String(data).split("-");

    if (partes.length !== 3) return data;

    return `${partes[2]}/${partes[1]}/${partes[0]}`;

}

function converterData(valor) {

    if (!valor) return null;

    let data;

    if (typeof valor.toDate === "function") {
        data = valor.toDate();
    } else {
        data = new Date(valor);
    }

    if (Number.isNaN(data.getTime())) {
        return null;
    }

    return data;

}

function formatarDataHora(valor) {

    const data = converterData(valor);

    if (!data) return "Data não informada";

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

function servicoConcluido(status) {

    return [
        "concluido",
        "finalizado"
    ].includes(String(status || "").toLowerCase());

}

function obterTotalPecas(pecas) {

    if (!Array.isArray(pecas)) return 0;

    return pecas.reduce((total, peca) => {

        const quantidade = Number(peca.quantidade || 0);
        const valorUnitario = Number(peca.valorUnitario || 0);

        return total + (quantidade * valorUnitario);

    }, 0);

}

function obterTotalServicos(itens) {

    if (!Array.isArray(itens)) return 0;

    return itens.reduce(
        (total, item) => total + Number(item.valor || 0),
        0
    );

}

// ==========================================
// STATUS ATUAL
// ==========================================

function atualizarStatus(status) {

    const elemento = document.getElementById("statusAtual");
    const descricao = document.getElementById("descricaoStatus");

    elemento.textContent = nomeStatus(status);

    elemento.className = "status-atual";

    const statusNormalizado = String(status || "").toLowerCase();

    if (servicoConcluido(statusNormalizado)) {

        elemento.classList.add("status-concluido");

        descricao.textContent =
            "O serviço foi concluído pela oficina.";

    } else if (statusNormalizado === "cancelado") {

        elemento.classList.add("status-cancelado");

        descricao.textContent =
            "Este serviço foi cancelado.";

    } else if (
        statusNormalizado.includes("aguardando")
    ) {

        elemento.classList.add("status-aguardando");

        descricao.textContent =
            "O serviço está aguardando a disponibilidade das peças.";

    } else if (
        statusNormalizado === "andamento" ||
        statusNormalizado === "emandamento" ||
        statusNormalizado === "em_andamento"
    ) {

        descricao.textContent =
            "A oficina está trabalhando neste serviço.";

    } else {

        descricao.textContent =
            "Acompanhe por aqui as atualizações do serviço.";

    }

}

// ==========================================
// EXIBIR PEÇAS
// ==========================================

function criarListaPecas(pecas, titulo = true) {

    const container = document.createElement("div");

    if (titulo) {

        const tituloElemento = document.createElement("div");

        tituloElemento.className = "fw-semibold small mb-2";
        tituloElemento.textContent = "Peças utilizadas:";

        container.appendChild(tituloElemento);

    }

    if (!Array.isArray(pecas) || pecas.length === 0) {

        const mensagem = document.createElement("p");

        mensagem.className = "text-secondary small mb-0";
        mensagem.textContent = "Nenhuma peça registrada.";

        container.appendChild(mensagem);

        return container;

    }

    pecas.forEach(peca => {

        const quantidade = Number(peca.quantidade || 0);
        const valorUnitario = Number(peca.valorUnitario || 0);
        const subtotal = quantidade * valorUnitario;

        const item = document.createElement("div");

        item.className = titulo
            ? "border rounded p-2 mb-2"
            : "peca-financeira";

        const nome = document.createElement("div");

        nome.className = titulo
            ? "fw-semibold"
            : "peca-nome";

        nome.textContent =
            peca.nome || "Peça sem identificação";

        const detalhes = document.createElement("div");

        detalhes.className = titulo
            ? "small text-secondary"
            : "peca-detalhes";

        detalhes.textContent =
            `${quantidade} unidade(s) × ${formatarMoeda(valorUnitario)}`;

        const subtotalElemento = document.createElement("div");

        if (titulo) {

            subtotalElemento.className =
                "small fw-semibold mt-1";

            subtotalElemento.textContent =
                `Subtotal: ${formatarMoeda(subtotal)}`;

            item.appendChild(nome);
            item.appendChild(detalhes);
            item.appendChild(subtotalElemento);

        } else {

            const linha = document.createElement("div");

            linha.className =
                "d-flex justify-content-between align-items-start gap-2";

            subtotalElemento.className = "peca-subtotal";

            subtotalElemento.textContent =
                formatarMoeda(subtotal);

            linha.appendChild(nome);
            linha.appendChild(subtotalElemento);

            item.appendChild(linha);
            item.appendChild(detalhes);

        }

        container.appendChild(item);

    });

    return container;

}

// ==========================================
// EXIBIR SERVIÇOS ADICIONAIS
// ==========================================

function criarListaServicos(itens) {

    const container = document.createElement("div");

    itens.forEach(item => {

        const linha = document.createElement("div");

        linha.className = "linha-financeira";

        const descricao = document.createElement("span");

        descricao.className = "text-break";
        descricao.textContent = item.descricao || "Serviço adicional";

        const valor = document.createElement("strong");

        valor.textContent = formatarMoeda(item.valor);

        linha.appendChild(descricao);
        linha.appendChild(valor);
        container.appendChild(linha);

    });

    return container;

}

// ==========================================
// TOTAL PARCIAL (ANTES DA FINALIZAÇÃO)
// ==========================================

function atualizarValorParcial() {

    const area = document.getElementById("areaValorParcial");

    if (!area) return;

    const emAberto = ["agendado", "andamento"].includes(
        dadosConsulta?.status
    );

    if (!emAberto || !atualizacoesHistorico) {

        area.classList.add("d-none");

        return;

    }

    const totalServicos = atualizacoesHistorico.reduce(
        (total, item) =>
            total +
            obterTotalServicos(item.servicosAdicionais) -
            obterTotalServicos(item.servicosRemovidos),
        0
    );

    const totalPecas = atualizacoesHistorico.reduce(
        (total, item) =>
            total +
            obterTotalPecas(item.pecasUtilizadas) -
            obterTotalPecas(item.pecasRemovidas),
        0
    );

    document.getElementById("parcialServicos").textContent =
        formatarMoeda(totalServicos);

    document.getElementById("parcialPecas").textContent =
        formatarMoeda(totalPecas);

    document.getElementById("parcialTotal").textContent =
        formatarMoeda(
            Number(dadosConsulta.valorEstimado || 0) +
            totalServicos +
            totalPecas
        );

    area.classList.remove("d-none");

}

// ==========================================
// RESUMO FINANCEIRO
// ==========================================

function carregarResumoFinanceiro(dados) {

    if (!servicoConcluido(dados.status)) {

        resumoFinanceiro.classList.add("d-none");

        return;

    }

    const pecas = Array.isArray(dados.pecasUtilizadas)
        ? dados.pecasUtilizadas
        : [];

    const totalCalculadoPecas = obterTotalPecas(pecas);

    const totalPecas = dados.totalPecas !== undefined
        ? Number(dados.totalPecas || 0)
        : totalCalculadoPecas;

    const valorMaoDeObra = Number(
        dados.valorMaoDeObra || 0
    );

    const valorTotal = dados.valorTotal !== undefined
        ? Number(dados.valorTotal || 0)
        : totalPecas + valorMaoDeObra;

    // LISTA DE PEÇAS

    listaPecasFinal.replaceChildren();

    listaPecasFinal.appendChild(
        criarListaPecas(pecas, false)
    );

    // SERVIÇO INICIAL E ADICIONAIS

    const servicosAdicionais = Array.isArray(dados.servicosAdicionais)
        ? dados.servicosAdicionais
        : [];

    const campoInicial = document.getElementById("valorInicialFinal");
    const listaServicos = document.getElementById("listaServicosFinal");
    const campoServicos = document.getElementById("totalServicosFinal");

    if (campoInicial) {
        campoInicial.textContent = formatarMoeda(dados.valorEstimado);
    }

    if (listaServicos) {
        listaServicos.replaceChildren(
            criarListaServicos(servicosAdicionais)
        );
    }

    if (campoServicos) {
        campoServicos.textContent = formatarMoeda(
            dados.totalServicosAdicionais
        );
    }

    // VALORES

    document.getElementById("totalPecas").textContent =
        formatarMoeda(totalPecas);

    document.getElementById("valorMaoDeObra").textContent =
        formatarMoeda(valorMaoDeObra);

    document.getElementById("valorTotal").textContent =
        formatarMoeda(valorTotal);

    // CONCLUSÃO

    const dadosConclusao = document.getElementById(
        "dadosConclusao"
    );

    dadosConclusao.replaceChildren();

    if (dados.concluidoEm) {

        const data = document.createElement("div");

        data.textContent =
            `Concluído em: ${formatarDataHora(dados.concluidoEm)}`;

        dadosConclusao.appendChild(data);

    }

    if (dados.concluidoPorNome) {

        const responsavel = document.createElement("div");

        responsavel.className = "mt-1";

        responsavel.textContent =
            `Responsável: ${dados.concluidoPorNome}`;

        dadosConclusao.appendChild(responsavel);

    }

    resumoFinanceiro.classList.remove("d-none");

}

// ==========================================
// COMPROVANTE
// ==========================================

function carregarComprovante(comprovante) {

    const area = document.getElementById("areaComprovante");

    area.classList.toggle("d-none", !comprovante);

    if (!comprovante) return;

    document.getElementById("conteudoComprovante").innerHTML =
        montarComprovanteHTML(comprovante);

    document.getElementById("btnBaixarComprovante").onclick =
        () => baixarComprovantePDF(comprovante);

}

// ==========================================
// HISTÓRICO
// ==========================================

function obterTimestamp(item) {

    const data = converterData(item.criadoEm);

    return data ? data.getTime() : 0;

}

function carregarHistorico(historicoInicial, atualizacoes) {

    const lista = document.getElementById("listaHistorico");

    lista.replaceChildren();

    const historicoCompleto = [
        ...(Array.isArray(historicoInicial)
            ? historicoInicial
            : []),
        ...atualizacoes
    ];

    if (historicoCompleto.length === 0) {

        const mensagem = document.createElement("p");

        mensagem.className = "text-secondary mb-0";
        mensagem.textContent = "Nenhuma atualização registrada.";

        lista.appendChild(mensagem);

        return;

    }

    const historicoOrdenado = [...historicoCompleto].sort(
        (a, b) => obterTimestamp(b) - obterTimestamp(a)
    );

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

        mensagem.className =
            "historico-mensagem mb-1 mt-1 text-secondary";

        mensagem.textContent = item.mensagem || "";

        const data = document.createElement("div");

        data.className = "historico-data";

        data.textContent = formatarDataHora(item.criadoEm);

        bloco.appendChild(ponto);
        bloco.appendChild(titulo);
        bloco.appendChild(mensagem);

        // SERVIÇOS ADICIONAIS DESTA ATUALIZAÇÃO

        if (
            Array.isArray(item.servicosAdicionais) &&
            item.servicosAdicionais.length > 0
        ) {

            const areaServicos = document.createElement("div");

            areaServicos.className = "historico-pecas";

            const tituloServicos = document.createElement("div");

            tituloServicos.className = "fw-semibold small";
            tituloServicos.textContent = "Serviços adicionais:";

            areaServicos.appendChild(tituloServicos);

            areaServicos.appendChild(
                criarListaServicos(item.servicosAdicionais)
            );

            bloco.appendChild(areaServicos);

        }

        // PEÇAS REGISTRADAS NESTA ATUALIZAÇÃO

        if (
            Array.isArray(item.pecasUtilizadas) &&
            item.pecasUtilizadas.length > 0
        ) {

            const areaPecas = document.createElement("div");

            areaPecas.className = "historico-pecas";

            areaPecas.appendChild(
                criarListaPecas(item.pecasUtilizadas)
            );

            bloco.appendChild(areaPecas);

        }

        // ITENS REMOVIDOS NESTA ATUALIZAÇÃO

        const removidos = [
            ...(item.pecasRemovidas || []).map(peca =>
                `Peça: ${peca.quantidade} × ${peca.nome} (− ${formatarMoeda(peca.subtotal)})`),
            ...(item.servicosRemovidos || []).map(servico =>
                `Serviço: ${servico.descricao} (− ${formatarMoeda(servico.valor)})`)
        ];

        if (removidos.length > 0) {

            const areaRemovidos = document.createElement("div");

            areaRemovidos.className = "historico-pecas text-danger small";

            removidos.forEach(texto => {

                const linha = document.createElement("div");

                linha.textContent = `Removido — ${texto}`;
                areaRemovidos.appendChild(linha);

            });

            bloco.appendChild(areaRemovidos);

        }

        // RESPONSÁVEL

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

function carregarValorEstimado(dados) {

    const campo = document.getElementById(
        "valorEstimadoServico"
    );

    if (!campo) return;

    const valor = Number(dados.valorEstimado);

    if (
        dados.valorEstimado === undefined ||
        dados.valorEstimado === null ||
        !Number.isFinite(valor) ||
        valor < 0
    ) {

        quadroValorEstimado.classList.add("d-none");

        return;

    }

    campo.textContent = formatarMoeda(valor);

    quadroValorEstimado.classList.remove("d-none");

}

// ==========================================
// ATUALIZAR INFORMAÇÕES DA CONSULTA
// ==========================================

function atualizarDadosServico(dados) {

    dadosConsulta = dados;

    // MOTOCICLETA

    const motocicleta = dados.motocicleta || {};

    document.getElementById("marcaMoto").textContent =
        motocicleta.marca || "-";

    document.getElementById("modeloMoto").textContent =
        motocicleta.modelo || "-";

    // AGENDAMENTO

    document.getElementById("dataServico").textContent =
        formatarData(dados.data);

    document.getElementById("horarioServico").textContent =
        dados.horario || "-";

// STATUS

atualizarStatus(dados.status);

// VALOR ESTIMADO INICIAL

carregarValorEstimado(dados);

// RESUMO FINANCEIRO FINAL

carregarResumoFinanceiro(dados);

// COMPROVANTE
carregarComprovante(dados.comprovante);

atualizarValorParcial();
    // EXIBIR PÁGINA

    areaCarregamento.classList.add("d-none");
    areaErro.classList.add("d-none");
    conteudoServico.classList.remove("d-none");

}

// ==========================================
// CONSULTAR SERVIÇO
// ==========================================

async function carregarServico() {

    try {

        const parametros = new URLSearchParams(
            window.location.search
        );

        const token = parametros.get("token");

        if (!token) {

            mostrarErro(
                "Link inválido ou sem identificação do serviço."
            );

            return;

        }

        const consultaRef = doc(
            db,
            "consultasPublicas",
            token
        );

        // VERIFICAR SE A CONSULTA EXISTE

        const consultaSnap = await getDoc(consultaRef);

        if (!consultaSnap.exists()) {

            mostrarErro(
                "Serviço não encontrado. Verifique se o link está correto."
            );

            return;

        }

        // ======================================
        // ACOMPANHAR DADOS DO SERVIÇO EM TEMPO REAL
        // ======================================

        onSnapshot(
            consultaRef,

            snapshot => {

                if (!snapshot.exists()) {

                    mostrarErro(
                        "As informações deste serviço não estão mais disponíveis."
                    );

                    return;

                }

                const dados = snapshot.data();

                atualizarDadosServico(dados);

            },

            erro => {

                console.error(
                    "Erro ao acompanhar serviço:",
                    erro
                );

                mostrarErro(
                    "Não foi possível acompanhar as informações do serviço."
                );

            }
        );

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

                const atualizacoes = snapshot.docs.map(
                    documento => ({
                        id: documento.id,
                        ...documento.data()
                    })
                );

                atualizacoesHistorico = atualizacoes;

                atualizarValorParcial();

                carregarHistorico(
                    dadosConsulta?.historico,
                    atualizacoes
                );

            },

            erro => {

                console.error(
                    "Erro ao acompanhar histórico:",
                    erro
                );

                const lista = document.getElementById(
                    "listaHistorico"
                );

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
