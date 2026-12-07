
console.log("Módulo leitor de código iniciado.");

const modalLeitor = document.getElementById("modalLeitorCodigo");
const videoLeitor = document.getElementById("videoLeitor");
const statusLeitor = document.getElementById("statusLeitor");
const resultadoLeitor = document.getElementById("resultadoLeitor");
const codigoLido = document.getElementById("codigoLido");
const btnNovaLeitura = document.getElementById("btnNovaLeitura");
const btnCopiarCodigo = document.getElementById("btnCopiarCodigo");

let leitor = null;
let cameraAtiva = false;
let callbackLeitura = null;
let controlesCamera = null;

async function carregarBibliotecaZXing() {
  if (window.ZXingBrowser) return;

  return new Promise((resolve, reject) => {
    const script = document.createElement("script");

    script.src =
      "https://unpkg.com/@zxing/browser@0.1.5/umd/zxing-browser.min.js";

    script.onload = resolve;

    script.onerror = () => {
      reject(new Error("Não foi possível carregar a biblioteca ZXing."));
    };

    document.head.appendChild(script);
  });
}

function atualizarStatus(mensagem, classe = "text-muted") {
  statusLeitor.className = classe;
  statusLeitor.textContent = mensagem;
}

// Configura o leitor com tentativa de leitura aprimorada.
function criarLeitor() {
  const biblioteca = window.ZXingBrowser;
  const enums = biblioteca.DecodeHintType || window.ZXing?.DecodeHintType;
  const formatos = biblioteca.BarcodeFormat || window.ZXing?.BarcodeFormat;

  if (enums) {
    const dicas = new Map();

    if (enums.TRY_HARDER !== undefined) {
      dicas.set(enums.TRY_HARDER, true);
    }

    if (formatos && enums.POSSIBLE_FORMATS !== undefined) {
      const nomes = [
        "CODE_128",
        "CODE_39",
        "CODE_93",
        "CODABAR",
        "ITF",
        "EAN_13",
        "EAN_8",
        "UPC_A",
        "UPC_E",
        "QR_CODE",
        "DATA_MATRIX",
        "PDF_417",
        "AZTEC",
        "RSS_14",
        "RSS_EXPANDED"
      ];

      const listaFormatos = nomes
        .filter(nome => formatos[nome] !== undefined)
        .map(nome => formatos[nome]);

      if (listaFormatos.length > 0) {
        dicas.set(enums.POSSIBLE_FORMATS, listaFormatos);
      }
    }

    console.log("Configurações avançadas do ZXing:", dicas);

    return new biblioteca.BrowserMultiFormatReader(dicas);
  }

  console.warn(
    "Enums de configuração não encontrados. Utilizando leitor padrão."
  );

  return new biblioteca.BrowserMultiFormatReader();
}

async function iniciarLeitorCodigo() {
  try {
    atualizarStatus("Preparando leitor...");

    resultadoLeitor.classList.add("d-none");
    codigoLido.value = "";
    btnNovaLeitura.disabled = true;

    await carregarBibliotecaZXing();

    if (!leitor) {
      leitor = criarLeitor();
    }

    atualizarStatus("Solicitando acesso à câmera...");

    cameraAtiva = true;

    const configuracaoCamera = {
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      }
    };

    controlesCamera = await leitor.decodeFromConstraints(
      configuracaoCamera,
      videoLeitor,
      (resultado, erro, controles) => {

        if (!cameraAtiva) {
          controles?.stop();
          return;
        }

        if (resultado) {
          const codigo = resultado.getText();
          const formato = resultado.getBarcodeFormat();

          console.log("CÓDIGO IDENTIFICADO:", codigo);
          console.log("FORMATO IDENTIFICADO:", formato);

          codigoLido.value = codigo;

          resultadoLeitor.classList.remove("d-none");

          atualizarStatus(
            "Código identificado com sucesso!",
            "text-success fw-semibold"
          );

          btnNovaLeitura.disabled = false;

          cameraAtiva = false;

          controlesCamera?.stop();
          controles?.stop();

          if (typeof callbackLeitura === "function") {
            callbackLeitura(codigo);
          }
        }
      }
    );

    if (cameraAtiva && !codigoLido.value) {
      atualizarStatus(
        "Posicione o código de barras na área indicada.",
        "text-primary"
      );
    }

    // Tenta ativar o foco automático contínuo.
    try {
      const faixa = videoLeitor.srcObject?.getVideoTracks()[0];

      if (faixa) {
        await faixa.applyConstraints({
          advanced: [{ focusMode: "continuous" }]
        });
      }
    } catch (erroFoco) {
      console.log("Foco automático contínuo não disponível.");
    }

  } catch (erro) {
    cameraAtiva = false;

    console.error("Erro ao iniciar leitor:", erro);

    atualizarStatus(
      "Não foi possível acessar a câmera. Verifique a permissão.",
      "text-danger"
    );
  }
}

function pararLeitorCodigo() {
  cameraAtiva = false;
  
  if (controlesCamera) {
    controlesCamera.stop();
    controlesCamera = null;
  }
  
  if (videoLeitor.srcObject) {
    videoLeitor.srcObject.getTracks().forEach(track => track.stop());
    videoLeitor.srcObject = null;
  }
}

async function abrirLeitorCodigo(callback) {
  callbackLeitura = callback;

  const modal = bootstrap.Modal.getOrCreateInstance(modalLeitor);

  modal.show();
}

modalLeitor.addEventListener("shown.bs.modal", function () {
  iniciarLeitorCodigo();
});

modalLeitor.addEventListener("hidden.bs.modal", function () {
  pararLeitorCodigo();

  atualizarStatus("Aguardando inicialização da câmera...");

  resultadoLeitor.classList.add("d-none");
  codigoLido.value = "";

  callbackLeitura = null;
});

btnNovaLeitura.addEventListener("click", async function() {
  pararLeitorCodigo();
  
  codigoLido.value = "";
  resultadoLeitor.classList.add("d-none");
  
  atualizarStatus(
    "Preparando nova leitura...",
    "text-primary"
  );
  
  await iniciarLeitorCodigo();
});

btnCopiarCodigo.addEventListener("click", async function () {
  try {
    await navigator.clipboard.writeText(codigoLido.value);

    atualizarStatus(
      "Código copiado!",
      "text-success fw-semibold"
    );

  } catch (erro) {
    console.error("Erro ao copiar código:", erro);

    atualizarStatus(
      "Não foi possível copiar o código.",
      "text-danger"
    );
  }
});

