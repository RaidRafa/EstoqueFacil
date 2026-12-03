// Autenticação por e-mail e senha (Firebase Authentication).
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { app, configurado } from './firebase-init.js';

const auth = configurado && app ? getAuth(app) : null;

// Chama "aoMudar" com o usuário logado, ou com null se não houver ninguém logado.
export function observarUsuario(aoMudar) {
  if (!auth) {
    aoMudar(null);
    return () => {};
  }
  return onAuthStateChanged(auth, aoMudar);
}

export function entrar(email, senha) {
  if (!auth) return Promise.reject(new Error('Firebase não configurado.'));
  return signInWithEmailAndPassword(auth, email, senha);
}

export function criarConta(email, senha) {
  if (!auth) return Promise.reject(new Error('Firebase não configurado.'));
  return createUserWithEmailAndPassword(auth, email, senha);
}

export function redefinirSenha(email) {
  if (!auth) return Promise.reject(new Error('Firebase não configurado.'));
  return sendPasswordResetEmail(auth, email);
}

export function sair() {
  if (!auth) return Promise.resolve();
  return signOut(auth);
}

const MENSAGENS = {
  'auth/invalid-email': 'O e-mail informado não é válido.',
  'auth/missing-password': 'Informe a senha.',
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  'auth/user-disabled': 'Esta conta foi desativada.',
  'auth/email-already-in-use': 'Já existe uma conta com esse e-mail.',
  'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
  'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
  'auth/network-request-failed': 'Sem conexão com a internet. Verifique e tente de novo.',
  'auth/operation-not-allowed': 'O login por e-mail e senha não está ativado no Firebase.',
};

export function traduzirErro(erro) {
  return MENSAGENS[erro && erro.code] || 'Não foi possível concluir. Tente novamente.';
}