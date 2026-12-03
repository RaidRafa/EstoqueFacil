// Acesso aos dados no Firestore (Firebase) isolados por usuário.
// Estrutura:
// - usuarios/{uid} -> { status: "em dia" | ... }
// - usuarios/{uid}/produtos
// - usuarios/{uid}/movimentacoes
import {
  collection,
  doc,
  query,
  orderBy,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  runTransaction,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { db, configurado } from './firebase-init.js';

export { configurado };

export function normalizarStatus(status) {
  return String(status || '').trim().toLowerCase();
}

export function estaEmDia(perfil) {
  return normalizarStatus(perfil && perfil.status) === 'em dia';
}

function docUsuario(uid) {
  return doc(db, 'usuarios', uid);
}

function colecaoProdutos(uid) {
  return collection(db, 'usuarios', uid, 'produtos');
}

function colecaoMovimentacoes(uid) {
  return collection(db, 'usuarios', uid, 'movimentacoes');
}

function docProduto(uid, id) {
  return doc(db, 'usuarios', uid, 'produtos', id);
}

async function exigirUsuarioEmDia(uid) {
  if (!db || !uid) throw new Error('Usuário não autenticado.');
  const snap = await new Promise((resolve, reject) => {
    const unsub = onSnapshot(
      docUsuario(uid),
      (d) => {
        unsub();
        resolve(d);
      },
      (err) => {
        unsub();
        reject(err);
      }
    );
  });
  const dados = snap.exists() ? snap.data() : null;
  if (!estaEmDia(dados)) {
    throw new Error('Operação bloqueada: sua conta não está com o status "em dia".');
  }
}

// Ouve o documento do usuário (ex.: campo `status`) em tempo real.
export function assinarPerfilUsuario(uid, aoMudar, aoFalhar) {
  if (!db || !uid) return () => {};
  return onSnapshot(
    docUsuario(uid),
    (resultado) => aoMudar(resultado.exists() ? { id: resultado.id, ...resultado.data() } : null),
    aoFalhar
  );
}

// Ouve apenas os produtos do usuário autenticado.
export function assinarProdutos(uid, aoMudar, aoFalhar) {
  if (!db || !uid) return () => {};
  return onSnapshot(
    colecaoProdutos(uid),
    (resultado) => aoMudar(resultado.docs.map((d) => ({ id: d.id, ...d.data() }))),
    aoFalhar
  );
}

// Ouve as movimentações do usuário em tempo real, das mais recentes para as mais antigas.
export function assinarMovimentacoes(uid, aoMudar, aoFalhar) {
  if (!db || !uid) return () => {};
  const consulta = query(colecaoMovimentacoes(uid), orderBy('data', 'desc'));
  return onSnapshot(
    consulta,
    (resultado) => aoMudar(resultado.docs.map((d) => ({ id: d.id, ...d.data() }))),
    aoFalhar
  );
}

export async function criarProduto(uid, dados) {
  await exigirUsuarioEmDia(uid);
  const referencia = await addDoc(colecaoProdutos(uid), {
    ...dados,
    criadoEm: serverTimestamp(),
  });
  return referencia.id;
}

export async function atualizarProduto(uid, id, dados) {
  await exigirUsuarioEmDia(uid);
  return updateDoc(docProduto(uid, id), dados);
}

export async function excluirProduto(uid, id) {
  await exigirUsuarioEmDia(uid);
  return deleteDoc(docProduto(uid, id));
}

// Atualiza a quantidade e grava a movimentação na mesma transação dentro do estoque do usuário.
export async function registrarMovimentacao(uid, { produtoId, tipo, quantidade, observacao }) {
  await exigirUsuarioEmDia(uid);
  return runTransaction(db, async (transacao) => {
    const referenciaProduto = docProduto(uid, produtoId);
    const produto = await transacao.get(referenciaProduto);
    if (!produto.exists()) throw new Error('Produto não encontrado.');

    const dados = produto.data();
    const novaQuantidade =
      tipo === 'entrada' ? dados.quantidade + quantidade : dados.quantidade - quantidade;
    if (novaQuantidade < 0) {
      throw new Error(`Saída maior que o estoque: "${dados.nome}" tem ${dados.quantidade} unidades.`);
    }

    transacao.update(referenciaProduto, { quantidade: novaQuantidade });
    transacao.set(doc(colecaoMovimentacoes(uid)), {
      produtoId,
      produtoNome: dados.nome,
      tipo,
      quantidade,
      observacao,
      data: serverTimestamp(),
    });
    return novaQuantidade;
  });
}