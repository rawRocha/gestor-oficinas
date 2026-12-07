
console.log("Menu iniciado.");

// ==========================================
// ELEMENTOS
// ==========================================

const sidebar = document.getElementById("sidebar");
const btnMenu = document.getElementById("btnMenu");
const iconeMenu = btnMenu.querySelector("i");

const larguraMobile = window.matchMedia("(max-width: 767px)");


// ==========================================
// VERIFICAR SE O MENU ESTÁ ABERTO
// ==========================================

function menuAberto() {
  return !sidebar.classList.contains("mobile-hidden");
}


// ==========================================
// ATUALIZAR BOTÃO
// ==========================================

function atualizarBotao() {

  if (larguraMobile.matches) {

    const aberto = menuAberto();

    iconeMenu.className = aberto
      ? "bi bi-x-lg fs-5"
      : "bi bi-list fs-5";

    btnMenu.setAttribute(
      "aria-label",
      aberto ? "Fechar menu" : "Abrir menu"
    );

    btnMenu.setAttribute("aria-expanded", String(aberto));

  } else {

    const recolhido = sidebar.classList.contains("collapsed");

    iconeMenu.className = recolhido
      ? "bi bi-layout-sidebar-inset fs-5"
      : "bi bi-list fs-5";

    btnMenu.setAttribute(
      "aria-label",
      recolhido ? "Expandir menu" : "Recolher menu"
    );

    btnMenu.setAttribute("aria-expanded", String(!recolhido));

  }

}


// ==========================================
// FECHAR MENU NO CELULAR
// ==========================================

function fecharMenuMobile() {

  if (!larguraMobile.matches) return;

  if (menuAberto()) {

    sidebar.classList.add("mobile-hidden");

    atualizarBotao();

  }

}


// ==========================================
// ABRIR E RECOLHER MENU
// ==========================================

btnMenu.addEventListener("click", function () {

  if (larguraMobile.matches) {

    sidebar.classList.toggle("mobile-hidden");

  } else {

    sidebar.classList.toggle("collapsed");

  }

  atualizarBotao();

});


// ==========================================
// FECHAR AO TOCAR FORA
// ==========================================

document.addEventListener("click", function (evento) {

  if (!larguraMobile.matches) return;

  const clicouDentroMenu = sidebar.contains(evento.target);
  const clicouBotao = btnMenu.contains(evento.target);

  if (!clicouDentroMenu && !clicouBotao) {

    fecharMenuMobile();

  }

});


// ==========================================
// FECHAR AO ROLAR A PÁGINA
// ==========================================

window.addEventListener("scroll", function () {

  fecharMenuMobile();

}, { passive: true });


// ==========================================
// AJUSTAR AO ALTERAR A TELA
// ==========================================

larguraMobile.addEventListener("change", function (evento) {

  if (evento.matches) {

    sidebar.classList.remove("collapsed");
    sidebar.classList.add("mobile-hidden");

  } else {

    sidebar.classList.remove("mobile-hidden");

  }

  atualizarBotao();

});


// ==========================================
// INICIALIZAÇÃO
// ==========================================

atualizarBotao();

console.log("Menu configurado com sucesso.");
