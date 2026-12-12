// ==========================================
// COMPROVANTE DE ATENDIMENTO
// Usado pela oficina (servicos.js) e pela consulta pública.
// ==========================================

const ID_AREA_IMPRESSAO = "areaImpressaoComprovante";
const CLASSE_IMPRESSAO = "imprimindo-comprovante";

function escapar(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, caractere => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    }[caractere]));
}

function moeda(valor) {
    return Number(valor || 0).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL"
    });
}

function dataHora(valor) {
    if (!valor) return "-";

    const data = valor.toDate ? valor.toDate() : new Date(valor);

    return Number.isNaN(data.getTime())
        ? "-"
        : data.toLocaleString("pt-BR", {
            dateStyle: "short",
            timeStyle: "short"
        });
}

function linha(descricao, valor) {
    return `
        <div class="d-flex justify-content-between gap-3 py-1">
            <span class="text-break">${escapar(descricao)}</span>
            <span class="text-nowrap">${moeda(valor)}</span>
        </div>
    `;
}

export function montarComprovanteHTML(comprovante) {

    const moto = comprovante.motocicleta || {};
    const servicos = comprovante.servicosAdicionais || [];
    const pecas = comprovante.pecasUtilizadas || [];

    return `
        <div class="text-center border-bottom pb-3 mb-3">
            <h5 class="fw-bold mb-1">${escapar(comprovante.oficinaNome)}</h5>
            <div>Comprovante de serviço</div>
            <small class="text-secondary">Nº ${escapar(comprovante.numero)}</small>
        </div>

        <div class="mb-3">
            <div><strong>Cliente:</strong> ${escapar(comprovante.clienteNome || "-")}</div>
            <div><strong>Moto:</strong> ${escapar(`${moto.marca || ""} ${moto.modelo || ""}`.trim() || "-")}</div>
            <div><strong>Placa:</strong> ${escapar(moto.placa || "-")}</div>
            <div><strong>Concluído em:</strong> ${dataHora(comprovante.concluidoEm)}</div>
        </div>

        <div class="border-top pt-2 mb-2">
            <strong>Serviços</strong>
            ${linha(comprovante.descricaoInicial || "Serviço inicial", comprovante.valorServicoInicial)}
            ${servicos.map(item => linha(item.descricao, item.valor)).join("")}
        </div>

        ${pecas.length ? `
            <div class="border-top pt-2 mb-2">
                <strong>Peças</strong>
                ${pecas.map(peca => linha(`${peca.quantidade} × ${peca.nome}`, peca.subtotal)).join("")}
            </div>
        ` : ""}

        <div class="border-top pt-2">
            ${linha("Mão de obra adicional", comprovante.valorMaoDeObra)}
            <div class="d-flex justify-content-between gap-3 border-top mt-2 pt-2 fs-5 fw-bold">
                <span>Total</span>
                <span class="text-nowrap">${moeda(comprovante.valorTotal)}</span>
            </div>
        </div>

        <div class="mt-3"><strong>Forma de pagamento:</strong> ${escapar(comprovante.formaPagamento)}</div>
        <div><strong>Emitido em:</strong> ${dataHora(comprovante.geradoEm)}</div>
        <small class="d-block text-secondary mt-3 text-center">Documento sem valor fiscal.</small>
    `;
}

// Salvar em PDF usando a impressão do navegador:
// somente o comprovante é impresso.
export function baixarComprovantePDF(comprovante) {

    if (!document.getElementById("estiloImpressaoComprovante")) {

        const estilo = document.createElement("style");

        estilo.id = "estiloImpressaoComprovante";
        estilo.textContent = `
            #${ID_AREA_IMPRESSAO} { display: none; }

            @media print {
                body.${CLASSE_IMPRESSAO} > *:not(#${ID_AREA_IMPRESSAO}) {
                    display: none !important;
                }

                body.${CLASSE_IMPRESSAO} {
                    background: #fff !important;
                    overflow: visible !important;
                    padding: 0 !important;
                }

                body.${CLASSE_IMPRESSAO} #${ID_AREA_IMPRESSAO} {
                    display: block !important;
                    max-width: 600px;
                    margin: 0 auto;
                    padding: 16px;
                }
            }
        `;

        document.head.appendChild(estilo);

    }

    limparImpressaoComprovante();

    const area = document.createElement("div");

    area.id = ID_AREA_IMPRESSAO;
    area.innerHTML = montarComprovanteHTML(comprovante);

    document.body.appendChild(area);
    document.body.classList.add(CLASSE_IMPRESSAO);

    // O título da página vira o nome sugerido do arquivo PDF.
    area.dataset.tituloOriginal = document.title;
    document.title = `Comprovante ${comprovante.numero}`;

    window.print();

}

export function limparImpressaoComprovante() {

    const area = document.getElementById(ID_AREA_IMPRESSAO);

    if (!area) return;

    document.title = area.dataset.tituloOriginal || document.title;
    area.remove();
    document.body.classList.remove(CLASSE_IMPRESSAO);

}
