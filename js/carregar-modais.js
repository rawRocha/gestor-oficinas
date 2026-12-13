
console.log("Carregador de modais iniciado.");

// ==========================================
// CARREGAR MODAL
// ==========================================

async function carregarModal(containerId, caminhoArquivo) {
  try {
    const container = document.getElementById(containerId);

    if (!container) {
      throw new Error("Container não encontrado: " + containerId);
    }

    const caminhoCompleto = new URL(
      caminhoArquivo,
      window.location.href
    ).href;

    console.log("Carregando:", caminhoCompleto);

    const resposta = await fetch(caminhoCompleto, {
      cache: "no-cache"
    });

    if (!resposta.ok) {
      throw new Error("Erro HTTP: " + resposta.status);
    }

    const html = await resposta.text();

    container.innerHTML = html;

    console.log("Modal carregado:", caminhoArquivo);

  } catch (erro) {
    console.error("Falha ao carregar modal:", erro);
    throw erro;
  }
}

// ==========================================
// CARREGAR JAVASCRIPT DO LEITOR
// ==========================================

function carregarScript(caminhoArquivo) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");

    script.src = caminhoArquivo;
    script.onload = resolve;

    script.onerror = () => {
      reject(new Error("Não foi possível carregar: " + caminhoArquivo));
    };

    document.body.appendChild(script);
  });
}

// ==========================================
// INICIALIZAÇÃO
// ==========================================

document.addEventListener("DOMContentLoaded", async function () {
  try {
    // 1. Modal de cadastro de peça
    await carregarModal(
      "containerModalPeca",
      "./modais/modal-cadastrar-peca.html"
    );

    // 2. Modal do leitor de código
    await carregarModal(
      "containerModalLeitor",
      "./modais/leitor-codigo.html"
    );

    // 3. Modal de funcionários
    await carregarModal(
      "containerModalFuncionario",
      "./modais/modal-cadastrar-funcionario.html"
    );

    // 4. Modal do extrato
    await carregarModal(
      "containerModalExtrato",
      "./modais/modal-extrato-estoque.html"
    );

    // 5. Modal de serviços
    await carregarModal(
      "containerModalServico",
      "./modais/modal-reservas-servicos.html"
    );
    
    await carregarModal(
    "containerModalEvolucaoServico",
    "./modais/modal-evolucao.html"
);

    // 5. Módulo de peças
    await import("./peca.js");

    console.log("Módulo de peças carregado.");

    // 6. JavaScript do leitor
    await carregarScript("./js/leitor-codigo.js");

    // 7. Módulo de funcionários
    await import("./funcionarios.js");

    // 8. Módulo do extrato
    await import("./extrato.js");

    await import("./servicos.js");

    console.log("Módulo de serviços carregado.");

    // 9. Perfil da oficina
    await carregarModal(
      "containerModalPerfilOficina",
      "./modais/modal-perfil-oficina.html"
    );

    await import("./perfil-oficina.js");

    // 10. Solicitações de serviço
    await carregarModal(
      "containerModalSolicitacoes",
      "./modais/modal-solicitacoes.html"
    );

    await import("./solicitacoes.js");

    console.log("Todos os modais e scripts foram carregados.");

  } catch (erro) {
    console.error("Erro na inicialização:", erro);
  }
});
