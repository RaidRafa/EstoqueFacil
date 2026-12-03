import { configurado } from './firebase-init.js';
import {
  observarUsuario,
  entrar,
  redefinirSenha,
  traduzirErro,
} from './auth.js';

const $ = (seletor) => document.querySelector(seletor);

const el = {
  aviso: $('#login-aviso'),
  form: $('#form-login'),
  email: $('#email'),
  senha: $('#senha'),
  btnEnviar: $('#btn-enviar'),
  btnEsqueci: $('#btn-esqueci'),
};

function mostrarAviso(mensagem, tipo = 'erro') {
  el.aviso.textContent = mensagem;
  el.aviso.className = `aviso ${tipo}`;
  el.aviso.hidden = false;
}

function limparAviso() {
  el.aviso.hidden = true;
  el.aviso.textContent = '';
}

el.btnEsqueci.addEventListener('click', async () => {
  limparAviso();
  if (!configurado) {
    mostrarAviso('Configure o arquivo firebase-config.js antes de usar a autenticação.');
    return;
  }
  const email = el.email.value.trim();
  if (!email) {
    mostrarAviso('Digite seu e-mail para enviar o link de redefinição de senha.');
    el.email.focus();
    return;
  }

  el.btnEsqueci.disabled = true;
  try {
    await redefinirSenha(email);
    mostrarAviso('Enviamos um e-mail com instruções para redefinir sua senha.', 'sucesso');
  } catch (erro) {
    console.error(erro);
    mostrarAviso(traduzirErro(erro));
  } finally {
    el.btnEsqueci.disabled = false;
  }
});

el.form.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  limparAviso();

  if (!configurado) {
    mostrarAviso('Configure o arquivo firebase-config.js antes de entrar.');
    return;
  }

  const email = el.email.value.trim();
  const senha = el.senha.value;

  if (!email || !senha) {
    mostrarAviso('Preencha e-mail e senha.');
    return;
  }

  el.btnEnviar.disabled = true;
  try {
    await entrar(email, senha);
    window.location.href = './index.html';
  } catch (erro) {
    console.error(erro);
    mostrarAviso(traduzirErro(erro));
  } finally {
    el.btnEnviar.disabled = false;
  }
});

if (!configurado) {
  mostrarAviso('Firebase ainda não configurado. Preencha o firebase-config.js.');
} else {
  observarUsuario((usuario) => {
    if (usuario) {
      window.location.href = './index.html';
    }
  });
}