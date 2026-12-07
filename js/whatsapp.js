
/* ==========================================
   WHATSAPP - ABERTURA CENTRALIZADA
   Compatível com navegador e Capacitor Android
========================================== */

(function () {
  "use strict";

  function estaNoAndroid() {
    return (
      window.Capacitor &&
      typeof window.Capacitor.getPlatform === "function" &&
      window.Capacitor.getPlatform() === "android"
    );
  }

  function obterLinks(linkOriginal) {
    const url = new URL(linkOriginal);

    let telefone = "";
    let mensagem = "";

    if (url.hostname === "wa.me") {
      telefone = url.pathname.replace(/\//g, "");
      mensagem = url.searchParams.get("text") || "";
    } else {
      telefone = url.searchParams.get("phone") || "";
      mensagem = url.searchParams.get("text") || "";
    }

    if (!telefone) {
      return {
        web: linkOriginal,
        nativo: linkOriginal
      };
    }

    const parametros = new URLSearchParams();
    parametros.set("phone", telefone);

    if (mensagem) {
      parametros.set("text", mensagem);
    }

    return {
      web: `https://wa.me/${telefone}?${parametros.toString()}`,
      nativo: `whatsapp://send?${parametros.toString()}`
    };
  }

  // Abre uma aba provisória somente no navegador.
  // No Android não cria página em branco.
  function prepararAbertura() {
    if (estaNoAndroid()) {
      return null;
    }

    return window.open("about:blank", "_blank");
  }

  async function abrir(linkOriginal, abaPreparada = null) {
    if (!linkOriginal) {
      throw new Error("Link do WhatsApp não informado.");
    }

    const links = obterLinks(linkOriginal);

    // ======================================
    // ANDROID / CAPACITOR
    // ======================================

    if (estaNoAndroid()) {
      const launcher =
        window.Capacitor?.Plugins?.AppLauncher;

      if (!launcher || typeof launcher.openUrl !== "function") {
        throw new Error(
          "AppLauncher não está disponível. Verifique a sincronização do Capacitor."
        );
      }

      try {
        const resultado = await launcher.openUrl({
          url: links.nativo
        });

        if (resultado?.completed) {
          return true;
        }
      } catch (erro) {
        console.warn(
          "Não foi possível abrir diretamente o WhatsApp:",
          erro
        );
      }

      // Alternativa: abrir o link oficial.
      const alternativa = await launcher.openUrl({
        url: links.web
      });

      return alternativa?.completed === true;
    }

    // ======================================
    // NAVEGADOR
    // ======================================

    if (abaPreparada && !abaPreparada.closed) {
      abaPreparada.location.href = links.web;
      return true;
    }

    const novaAba = window.open(
      links.web,
      "_blank"
    );

    if (novaAba) {
      return true;
    }

    // Caso o navegador bloqueie a nova aba.
    window.location.href = links.web;

    return true;
  }

  // Fecha a aba provisória em caso de erro.
  function fecharAbertura(aba) {
    if (aba && !aba.closed) {
      aba.close();
    }
  }

  // Disponibiliza as funções para todos os módulos.
  window.WhatsApp = {
    prepararAbertura,
    abrir,
    fecharAbertura
  };

})();
