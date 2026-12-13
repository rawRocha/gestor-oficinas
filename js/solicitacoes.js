import { auth, db } from "./firebase.js";

import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const lista = document.getElementById("listaSolicitacoes");
const mensagem = document.getElementById("mensagemSolicitacoes");
const filtro = document.getElementById("filtroSolicitacoes");
const contador = document.getElementById("contadorSolicitacoes");

let solicitacoes = [];
let pararEscuta = null;
let carregando = true;

// Os dados vêm de visitantes: inserir sempre como texto.
function elemento(tag, classes, texto) {
  const item = document.createElement(tag);

  item.className = classes;
  item.textContent = texto || "";

  return item;
}

function avisar(texto, tipo) {
  mensagem.textContent = texto;
  mensagem.className = texto ? `alert alert-${tipo}` : "";
}

const formatarData = data => data.split("-").reverse().join("/");

// ==========================================
// WHATSAPP
// ==========================================

async function conversar(pedido) {
  let telefone = pedido.cliente.whatsapp.replace(/\D/g, "");

  if (telefone.length === 10 || telefone.length === 11) {
    telefone = `55${telefone}`;
  }

  const oficina = document
    .getElementById("nomeOficinaSistema")
    ?.textContent.trim() || "oficina";

  const texto =
    `Olá, ${pedido.cliente.nome}! Aqui é da ${oficina}. ` +
    `Recebemos sua solicitação para a moto ${pedido.motocicleta.marca} ` +
    `${pedido.motocicleta.modelo}, em ${formatarData(pedido.data)} ` +
    `às ${pedido.horario}.`;

  try {
    await window.WhatsApp.abrir(
      `https://wa.me/${telefone}?text=${encodeURIComponent(texto)}`
    );
  } catch (erro) {
    console.error("Erro ao abrir o WhatsApp:", erro);
    avisar("Não foi possível abrir o WhatsApp.", "danger");
  }
}

// ==========================================
// ACEITAR OU RECUSAR
// ==========================================

async function responder(pedido, status, botao) {
  if (
    status === "recusada" &&
    !confirm(`Recusar a solicitação de ${pedido.cliente.nome}?`)
  ) {
    return;
  }

  botao.disabled = true;
  avisar("", "");

  try {
    await updateDoc(doc(db, "solicitacoes", pedido.id), {
      status,
      respondidoEm: serverTimestamp(),
      respondidoPorUid: auth.currentUser.uid
    });

  } catch (erro) {
    console.error("Erro ao responder a solicitação:", erro);
    botao.disabled = false;
    avisar("Não foi possível atualizar a solicitação.", "danger");
  }
}

// ==========================================
// AGENDAR
// ==========================================

// A agenda de serviços (servicos.js) preenche o formulário.
function agendar(pedido) {
  const atual = document.getElementById("modalSolicitacoes");

  atual.addEventListener("hidden.bs.modal", () => {
    bootstrap.Modal.getOrCreateInstance("#modalServico").show();

    document.dispatchEvent(
      new CustomEvent("agendar-solicitacao", { detail: pedido })
    );
  }, { once: true });

  bootstrap.Modal.getOrCreateInstance(atual).hide();
}

// ==========================================
// LISTAGEM
// ==========================================

function criarBotao(classes, texto, acao) {
  const botao = elemento("button", `btn btn-sm ${classes}`, texto);

  botao.type = "button";
  botao.addEventListener("click", () => acao(botao));

  return botao;
}

function criarCard(pedido) {
  const card = elemento("div", "card mb-3");
  const corpo = elemento("div", "card-body");
  const moto = pedido.motocicleta;
  const acoes = elemento("div", "d-flex flex-wrap gap-2 mt-3");

  corpo.append(
    elemento("h6", "fw-bold mb-1", pedido.cliente.nome),
    elemento("div", "text-muted mb-2", `WhatsApp: ${pedido.cliente.whatsapp}`),
    elemento(
      "div",
      "",
      `${moto.marca} ${moto.modelo}${moto.ano ? ` ${moto.ano}` : ""} - ${moto.placa}`
    ),
    elemento(
      "div",
      "",
      `Data sugerida: ${formatarData(pedido.data)} às ${pedido.horario}`
    ),
    elemento("p", "mt-2 mb-0", pedido.descricao)
  );

  acoes.append(
    criarBotao("btn-success", "WhatsApp", () => conversar(pedido))
  );

  if (pedido.status === "pendente") {
    acoes.append(criarBotao(
      "btn-primary",
      "Aceitar",
      botao => responder(pedido, "aceita", botao)
    ));
  }

  if (pedido.status === "aceita") {
    acoes.append(criarBotao("btn-primary", "Agendar", () => agendar(pedido)));
  }

  if (pedido.status === "pendente" || pedido.status === "aceita") {
    acoes.append(criarBotao(
      "btn-outline-danger",
      "Recusar",
      botao => responder(pedido, "recusada", botao)
    ));
  }

  corpo.append(acoes);
  card.append(corpo);

  return card;
}

function renderizar() {
  const selecionadas = solicitacoes.filter(
    pedido => pedido.status === filtro.value
  );

  lista.replaceChildren(...selecionadas.map(criarCard));

  if (!selecionadas.length && !carregando) {
    lista.append(
      elemento("p", "text-muted text-center", "Nenhuma solicitação.")
    );
  }

  const pendentes = solicitacoes.filter(
    pedido => pedido.status === "pendente"
  ).length;

  contador.textContent = pendentes;
  contador.classList.toggle("d-none", !pendentes);
}

filtro.addEventListener("change", renderizar);

// ==========================================
// ESCUTA EM TEMPO REAL
// ==========================================

onAuthStateChanged(auth, async usuario => {
  pararEscuta?.();
  pararEscuta = null;
  solicitacoes = [];
  carregando = true;
  renderizar();

  if (!usuario) return;

  try {
    const acesso = await getDoc(
      doc(db, "acessosFuncionarios", usuario.uid)
    );

    const userId = acesso.exists() ? acesso.data().userId : usuario.uid;

    pararEscuta = onSnapshot(
      query(
        collection(db, "solicitacoes"),
        where("userId", "==", userId)
      ),
      resultado => {
        solicitacoes = resultado.docs
          .map(item => ({ ...item.data(), id: item.id }))
          .sort((a, b) =>
            `${a.data} ${a.horario}`.localeCompare(`${b.data} ${b.horario}`)
          );

        carregando = false;
        avisar("", "");
        renderizar();
      },
      erro => {
        console.error("Erro ao carregar as solicitações:", erro);
        avisar("Não foi possível carregar as solicitações.", "danger");
      }
    );

  } catch (erro) {
    console.error("Erro ao identificar a oficina:", erro);
    avisar("Não foi possível carregar as solicitações.", "danger");
  }
});
