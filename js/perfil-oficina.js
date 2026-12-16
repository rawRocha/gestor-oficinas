import { auth, db } from "./firebase.js";

import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  doc,
  getDoc,
  serverTimestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// ==========================================
// ELEMENTOS
// ==========================================

const modal = document.getElementById("modalPerfilOficina");
const formulario = document.getElementById("formPerfilOficina");
const campos = document.getElementById("camposPerfilOficina");
const botaoSalvar = document.getElementById("btnSalvarPerfil");
const linkMenu = document.getElementById("linkPerfilOficina");
const linkFuncionarios = document.getElementById("linkFuncionarios");

const campo = id => document.getElementById(id);
const somenteDigitos = valor => valor.replace(/\D/g, "");

const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO";

campo("perfilUf").innerHTML =
  `<option value="">--</option>` +
  UFS.split(" ").map(uf => `<option value="${uf}">${uf}</option>`).join("");

function mostrarMensagem(texto, tipo) {
  const area = campo("mensagemPerfilOficina");

  area.textContent = texto;
  area.className = texto ? `alert alert-${tipo} mt-3 mb-0` : "mt-3";
}

function linhas(id, limite) {
  return campo(id).value
    .split("\n")
    .map(linha => linha.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, limite);
}

// ==========================================
// MENU: SOMENTE O PROPRIETÁRIO EDITA O PERFIL
// ==========================================

onAuthStateChanged(auth, async usuario => {
  linkMenu.classList.add("d-none");
  linkFuncionarios.classList.add("d-none");

  if (!usuario) return;

  try {
    const acesso = await getDoc(
      doc(db, "acessosFuncionarios", usuario.uid)
    );

    linkMenu.classList.toggle("d-none", acesso.exists());
    linkFuncionarios.classList.toggle("d-none", acesso.exists());

  } catch (erro) {
    console.error("Erro ao verificar o perfil de acesso:", erro);
  }
});

// ==========================================
// CARREGAR PERFIL
// ==========================================

async function carregarPerfil() {
  const usuario = auth.currentUser;

  if (!usuario) return;

  campos.disabled = true;
  botaoSalvar.disabled = true;
  formulario.reset();
  campo("perfilStatusCep").textContent = "";
  mostrarMensagem("Carregando...", "info");

  try {
    const [oficinaSnap, publicoSnap] = await Promise.all([
      getDoc(doc(db, "oficina", usuario.uid)),
      getDoc(doc(db, "oficinasPublicas", usuario.uid))
    ]);

    const oficina = oficinaSnap.data() || {};
    const publico = publicoSnap.data() || {};

    const valores = {
      perfilNome: oficina.nome,
      perfilContato: oficina.contato,
      perfilCep: oficina.cep?.replace(/(\d{5})(\d{3})/, "$1-$2"),
      perfilRua: oficina.rua,
      perfilNumero: oficina.numero,
      perfilComplemento: oficina.complemento,
      perfilBairro: oficina.bairro,
      perfilCidade: oficina.cidade,
      perfilUf: oficina.uf,
      perfilDescricao: publico.descricao,
      perfilServicos: publico.servicos?.join("\n"),
      perfilEspecialidades: publico.especialidades?.join("\n")
    };

    Object.entries(valores).forEach(([id, valor]) => {
      campo(id).value = valor || "";
    });

    campo("perfilVisivel").checked = publico.visivel === true;

    // Cadastro antigo: só existe o endereço em texto corrido.
    mostrarMensagem(
      !oficina.cep && oficina.endereco
        ? `Complete o endereço. Atual: ${oficina.endereco}`
        : "",
      "warning"
    );

    campos.disabled = false;
    botaoSalvar.disabled = false;

  } catch (erro) {
    console.error("Erro ao carregar o perfil:", erro);
    mostrarMensagem(
      "Não foi possível carregar o perfil. Feche e tente novamente.",
      "danger"
    );
  }
}

// ==========================================
// CEP (ViaCEP)
// ==========================================

campo("perfilCep").addEventListener("input", async () => {
  const cep = somenteDigitos(campo("perfilCep").value).slice(0, 8);
  const status = campo("perfilStatusCep");

  campo("perfilCep").value = cep.length > 5
    ? `${cep.slice(0, 5)}-${cep.slice(5)}`
    : cep;

  status.textContent = "";

  if (cep.length !== 8) return;

  // Ignorar respostas de um CEP que já foi alterado.
  const continuaAtual = () =>
    somenteDigitos(campo("perfilCep").value) === cep;

  status.textContent = "Buscando endereço...";

  try {
    const resposta = await fetch(`https://viacep.com.br/ws/${cep}/json/`);

    if (!resposta.ok) {
      throw new Error(`ViaCEP respondeu ${resposta.status}`);
    }

    const dados = await resposta.json();

    if (!continuaAtual()) return;

    if (dados.erro) {
      status.textContent =
        "CEP não encontrado. Confira ou preencha manualmente.";
      return;
    }

    campo("perfilRua").value = dados.logradouro || "";
    campo("perfilBairro").value = dados.bairro || "";
    campo("perfilCidade").value = dados.localidade || "";
    campo("perfilUf").value = dados.uf || "";
    status.textContent = "Confira o endereço e informe o número.";

  } catch (erro) {
    console.error("Erro ao consultar o CEP:", erro);

    if (continuaAtual()) {
      status.textContent =
        "Não foi possível consultar o CEP. Preencha manualmente.";
    }
  }
});

// ==========================================
// SALVAR PERFIL
// ==========================================

formulario.addEventListener("submit", async evento => {
  evento.preventDefault();

  const usuario = auth.currentUser;

  if (!usuario) return;

  const valor = id => campo(id).value.trim();

  const nome = valor("perfilNome");
  const contato = valor("perfilContato");
  const cep = somenteDigitos(valor("perfilCep"));
  const rua = valor("perfilRua");
  const numero = valor("perfilNumero");
  const complemento = valor("perfilComplemento");
  const bairro = valor("perfilBairro");
  const cidade = valor("perfilCidade");
  const uf = valor("perfilUf");

  if (
    !nome || !contato || cep.length !== 8 || !rua ||
    !numero || !bairro || !cidade || !uf
  ) {
    mostrarMensagem(
      "Preencha os campos obrigatórios com um CEP válido.",
      "warning"
    );
    return;
  }

  const endereco =
    `${rua}, ${numero}${complemento ? ` - ${complemento}` : ""}, ` +
    `${bairro}, ${cidade} - ${uf}`;

  const visivel = campo("perfilVisivel").checked;

  botaoSalvar.disabled = true;

  try {
    const lote = writeBatch(db);

    lote.update(doc(db, "oficina", usuario.uid), {
      nome, contato, endereco, cep, rua,
      numero, complemento, bairro, cidade, uf
    });

    // Somente o que pode ser divulgado.
    lote.set(doc(db, "oficinasPublicas", usuario.uid), {
      nome,
      contato,
      endereco,
      bairro,
      cidade,
      uf,
      descricao: valor("perfilDescricao"),
      servicos: linhas("perfilServicos", 20),
      especialidades: linhas("perfilEspecialidades", 10),
      visivel,
      atualizadoEm: serverTimestamp()
    });

    await lote.commit();

    const nomeSistema = document.getElementById("nomeOficinaSistema");

    if (nomeSistema) {
      nomeSistema.textContent = nome;
    }

    mostrarMensagem(
      visivel
        ? "Perfil salvo. A oficina está marcada para aparecer na plataforma."
        : "Perfil salvo. A oficina não aparece na plataforma.",
      "success"
    );

  } catch (erro) {
    console.error("Erro ao salvar o perfil:", erro);
    mostrarMensagem("Não foi possível salvar o perfil. Tente novamente em alguns instantes.", "danger");

  } finally {
    botaoSalvar.disabled = false;
  }
});

modal.addEventListener("show.bs.modal", carregarPerfil);
