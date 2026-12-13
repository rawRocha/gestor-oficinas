import { db } from "./firebase.js";

import {
  addDoc,
  collection,
  getDocs,
  query,
  serverTimestamp,
  where
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const filtroCidade = document.getElementById("filtroCidade");
const lista = document.getElementById("listaOficinas");
const mensagem = document.getElementById("mensagemOficinas");

let oficinas = [];
let oficinaSelecionada = null;

// Os dados são digitados pelas oficinas: inserir sempre como texto.
function elemento(tag, classes, texto) {
  const item = document.createElement(tag);

  item.className = classes;
  item.textContent = texto || "";

  return item;
}

// Une "Recife", "recife" e "RECIFE " na mesma opção do filtro.
function chaveCidade(oficina) {
  const cidade = oficina.cidade
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

  return `${cidade}|${oficina.uf}`;
}

function abrirPerfil(oficina) {
  oficinaSelecionada = oficina;

  document.getElementById("tituloOficina").textContent = oficina.nome;

  const corpo = document.getElementById("corpoOficina");

  corpo.replaceChildren(
    elemento("p", "mb-1", oficina.endereco),
    elemento("p", "mb-3", `Contato: ${oficina.contato}`)
  );

  if (oficina.descricao) {
    corpo.append(elemento("p", "", oficina.descricao));
  }

  [
    ["Serviços", oficina.servicos],
    ["Especialidades", oficina.especialidades]
  ].forEach(([titulo, itens]) => {
    if (!itens?.length) return;

    const ul = elemento("ul", "");

    ul.append(...itens.map(texto => elemento("li", "", texto)));
    corpo.append(elemento("h3", "h6 fw-bold mt-3", titulo), ul);
  });

  let telefone = oficina.contato.replace(/\D/g, "");

  if (telefone.length === 10 || telefone.length === 11) {
    telefone = `55${telefone}`;
  }

  const whatsapp = document.getElementById("whatsappOficina");

  whatsapp.href = `https://wa.me/${telefone}`;
  whatsapp.classList.toggle("d-none", telefone.length < 12);

  bootstrap.Modal.getOrCreateInstance("#modalOficina").show();
}

function mostrarOficinas() {
  const selecionadas = oficinas.filter(
    oficina => chaveCidade(oficina) === filtroCidade.value
  );

  mensagem.textContent = filtroCidade.value
    ? ""
    : "Selecione uma cidade para ver as oficinas.";

  lista.replaceChildren(...selecionadas.map(oficina => {
    const coluna = elemento("div", "col-12 col-md-6 col-lg-4");
    const card = elemento("div", "card h-100 border-0 shadow-sm");
    const corpo = elemento("div", "card-body d-flex flex-column");
    const botao = elemento("button", "btn btn-orange mt-auto", "Ver perfil");

    botao.type = "button";
    botao.addEventListener("click", () => abrirPerfil(oficina));

    corpo.append(
      elemento("h2", "h6 fw-bold", oficina.nome),
      elemento("p", "text-muted mb-1", oficina.bairro),
      elemento("p", "mb-3", oficina.contato),
      botao
    );

    card.append(corpo);
    coluna.append(card);

    return coluna;
  }));
}

async function carregarOficinas() {
  try {
    const resultado = await getDocs(query(
      collection(db, "oficinasPublicas"),
      where("visivel", "==", true)
    ));

    oficinas = resultado.docs
      .map(item => ({ ...item.data(), id: item.id }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

    if (!oficinas.length) {
      mensagem.textContent = "Ainda não há oficinas disponíveis.";
      return;
    }

    const cidades = new Map(
      oficinas.map(oficina => [
        chaveCidade(oficina),
        `${oficina.cidade.trim()} - ${oficina.uf}`
      ])
    );

    [...cidades]
      .sort((a, b) => a[1].localeCompare(b[1], "pt-BR"))
      .forEach(([valor, texto]) => {
        filtroCidade.add(new Option(texto, valor));
      });

    filtroCidade.disabled = false;
    mostrarOficinas();

  } catch (erro) {
    console.error("Erro ao carregar oficinas:", erro);
    mensagem.textContent =
      "Não foi possível carregar as oficinas. Tente novamente.";
  }
}

// ==========================================
// SOLICITAÇÃO DE SERVIÇO
// ==========================================

const formSolicitacao = document.getElementById("formSolicitacao");
const camposSolicitacao = document.getElementById("camposSolicitacao");
const botaoEnviar = document.getElementById("btnEnviarSolicitacao");

const valor = id => document.getElementById(id).value.trim();

function avisar(texto, tipo) {
  const area = document.getElementById("mensagemSolicitacao");

  area.textContent = texto;
  area.className = texto ? `alert alert-${tipo} mt-3 mb-0` : "mt-3";
}

function dataDeHoje() {
  const agora = new Date();

  agora.setMinutes(agora.getMinutes() - agora.getTimezoneOffset());

  return agora.toISOString().slice(0, 10);
}

document.getElementById("btnSolicitarServico").addEventListener("click", () => {
  formSolicitacao.reset();
  camposSolicitacao.disabled = false;
  botaoEnviar.disabled = false;
  avisar("", "");

  document.getElementById("pedidoData").min = dataDeHoje();
  document.getElementById("tituloSolicitacao").textContent =
    `Solicitar serviço - ${oficinaSelecionada.nome}`;

  // Abrir o formulário somente depois de fechar o perfil.
  const perfil = document.getElementById("modalOficina");

  perfil.addEventListener(
    "hidden.bs.modal",
    () => bootstrap.Modal.getOrCreateInstance("#modalSolicitacao").show(),
    { once: true }
  );

  bootstrap.Modal.getOrCreateInstance(perfil).hide();
});

formSolicitacao.addEventListener("submit", async evento => {
  evento.preventDefault();

  const whatsapp = valor("pedidoWhatsapp").replace(/\D/g, "");

  if (whatsapp.length < 10 || whatsapp.length > 13) {
    avisar("Informe um WhatsApp válido, com DDD.", "warning");
    return;
  }

  const dados = {
    userId: oficinaSelecionada.id,
    cliente: {
      nome: valor("pedidoNome"),
      whatsapp
    },
    motocicleta: {
      marca: valor("pedidoMarca"),
      modelo: valor("pedidoModelo"),
      ano: valor("pedidoAno") ? Number(valor("pedidoAno")) : null,
      placa: valor("pedidoPlaca").toUpperCase()
    },
    data: valor("pedidoData"),
    horario: valor("pedidoHorario"),
    descricao: valor("pedidoDescricao"),
    status: "pendente",
    criadoEm: serverTimestamp()
  };

  const textos = [
    dados.cliente.nome,
    dados.motocicleta.marca,
    dados.motocicleta.modelo,
    dados.motocicleta.placa,
    dados.descricao
  ];

  if (textos.some(texto => !texto)) {
    avisar("Preencha os campos obrigatórios.", "warning");
    return;
  }

  botaoEnviar.disabled = true;

  try {
    await addDoc(collection(db, "solicitacoes"), dados);

    camposSolicitacao.disabled = true;
    avisar(
      "Solicitação enviada. Aguarde o contato da oficina para confirmar.",
      "success"
    );

  } catch (erro) {
    console.error("Erro ao enviar a solicitação:", erro);
    botaoEnviar.disabled = false;
    avisar("Não foi possível enviar. Tente novamente.", "danger");
  }
});

filtroCidade.addEventListener("change", () => {

  mostrarOficinas();

  if (filtroCidade.value) {

    document.getElementById("oficinas").scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

  }

});

carregarOficinas();
