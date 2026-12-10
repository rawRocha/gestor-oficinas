
import { db } from "./firebase.js";

import {
  collection,
  doc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// ==========================================
// REGISTRAR MOVIMENTAÇÃO DE ESTOQUE
// ==========================================

export function registrarMovimentacaoEstoque({
  transaction,
  pecaRef,
  peca,
  quantidade,
  tipo,
  userId,
  usuarioUid,
  perfilResponsavel,
  motivo = "ajuste_estoque",
  justificativa = "",
  nomePeca,
  atualizacoesPeca = {},
  servicoId = null,
  placaMoto = ""
}) {

  // ========================================
  // VALIDAÇÕES
  // ========================================

  if (!transaction || !pecaRef || !peca) {
    throw new Error("Dados insuficientes para movimentar o estoque.");
  }

  if (!["entrada", "saida"].includes(tipo)) {
    throw new Error("Tipo de movimentação inválido.");
  }

  if (!Number.isSafeInteger(quantidade) || quantidade <= 0) {
    throw new Error("A quantidade deve ser maior que zero.");
  }

  if (!userId || !usuarioUid) {
    throw new Error("Não foi possível identificar o responsável.");
  }

  if (!["administrador", "funcionario"].includes(perfilResponsavel)) {
    throw new Error("Perfil responsável inválido.");
  }

  if (peca.userId !== userId) {
    throw new Error("A peça não pertence a esta oficina.");
  }

  // ========================================
  // CALCULAR NOVO SALDO
  // ========================================

  const saldoAnterior = Number(peca.quantidade || 0);

  if (!Number.isSafeInteger(saldoAnterior) || saldoAnterior < 0) {
    throw new Error("O saldo atual da peça é inválido.");
  }

  let saldoAtual;

  if (tipo === "entrada") {

    saldoAtual = saldoAnterior + quantidade;

  } else {

    if (quantidade > saldoAnterior) {
      throw new Error(
        `Estoque insuficiente. Existem apenas ${saldoAnterior} unidades.`
      );
    }

    if (typeof justificativa !== "string" || !justificativa.trim()) {
      throw new Error("Informe a justificativa da saída.");
    }

    saldoAtual = saldoAnterior - quantidade;
  }

  // ========================================
  // REFERÊNCIA DA MOVIMENTAÇÃO
  // ========================================

  const movimentacaoRef = doc(
    collection(db, "movimentacoesEstoque")
  );

  // ========================================
  // ATUALIZAR PEÇA
  // ========================================

  transaction.update(pecaRef, {
    ...atualizacoesPeca,
    quantidade: saldoAtual,
    atualizadoEm: serverTimestamp(),
    atualizadoPor: usuarioUid
  });

  // ========================================
  // MONTAR HISTÓRICO
  // ========================================

  const evento = {
    userId,
    pecaId: pecaRef.id,
    codigoInterno: peca.codigoInterno,
    nomePeca: nomePeca || peca.nome,

    tipo,
    motivo,

    quantidade,
    saldoAnterior,
    saldoAtual,

    criadoPor: usuarioUid,
    perfilResponsavel,

    criadoEm: serverTimestamp()
  };

  if (tipo === "saida") {
    evento.justificativa = justificativa.trim();
  }

  // ========================================
  // VÍNCULO COM ATENDIMENTO
  // ========================================

  if (servicoId) {

    evento.servicoId = servicoId;

    if (typeof placaMoto === "string" && placaMoto.trim()) {
      evento.placaMoto = placaMoto.trim().toUpperCase();
    }

  }

  // ========================================
  // GRAVAR HISTÓRICO
  // ========================================

  transaction.set(movimentacaoRef, evento);

  return {
    saldoAnterior,
    saldoAtual,
    movimentacaoId: movimentacaoRef.id
  };
}
