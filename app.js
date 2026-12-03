import {
  configurado,
  estaEmDia,
  assinarPerfilUsuario,
  assinarProdutos,
  assinarMovimentacoes,
  criarProduto,
  atualizarProduto,
  excluirProduto,
  registrarMovimentacao,
} from './repositorio.js';
import { observarUsuario, sair } from './auth.js';

const POR_PAGINA = 6;

let avisoBloqueioAtivo = false;
let usuarioAtual = null;
let perfilUsuario = null;
let produtos = [];
let movimentacoes = [];
let carregado = false;
let paginaAtual = 1;
let idEmEdicao = null;
let cancelarInscricaoPerfil = null;
let cancelarInscricaoProdutos = null;
let cancelarInscricaoMovimentacoes = null;

const $ = (seletor) => document.querySelector(seletor);

const el = {
  usuarioLogado: $('#usuario-logado'),
  linkSair: $('.barra-usuario a'),
  corpoTabela: $('#tabela-produtos tbody'),
  filtros: $('#form-filtros'),
  busca: $('#busca'),
  filtroCategoria: $('#filtro-categoria'),
  filtroStatus: $('#filtro-status'),
  infoPagina: $('#paginacao-info'),
  btnAnterior: $('#btn-anterior'),
  btnProxima: $('#btn-proxima'),
  totalProdutos: $('#total-produtos'),
  totalUnidades: $('#total-unidades'),
  valorEstoque: $('#valor-estoque'),
  totalBaixo: $('#total-baixo'),
  listaReposicao: $('#lista-reposicao'),
  listaHistorico: $('#lista-historico'),
  formProduto: $('#form-cadastro'),
  tituloProduto: $('#titulo-produto'),
  listaCategorias: $('#lista-categorias'),
  formMov: $('#form-movimentacao'),
  selectMov: $('#mov-produto'),
  topo: $('.topo'),
};

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const inteiro = new Intl.NumberFormat('pt-BR');

/* ------------------------------------------------------------------
 * Funções de apoio
 * ------------------------------------------------------------------ */
function escapar(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function situacao(produto) {
  if (produto.quantidade <= 0) return 'sem-estoque';
  if (produto.quantidade <= produto.minimo) return 'baixo';
  return 'em-estoque';
}

const ROTULOS = {
  'em-estoque': { texto: 'Em estoque', classe: 'ok' },
  baixo: { texto: 'Estoque baixo', classe: 'baixo' },
  'sem-estoque': { texto: 'Sem estoque', classe: 'zero' },
};

let temporizadorAviso = null;

function mostrarAviso(mensagem, tipo = 'sucesso', duracao = 5000) {
  const anterior = $('.aviso');
  if (anterior) anterior.remove();
  clearTimeout(temporizadorAviso);

  const aviso = document.createElement('div');
  aviso.className = `aviso ${tipo}`;
  aviso.setAttribute('role', tipo === 'erro' ? 'alert' : 'status');
  aviso.textContent = mensagem;
  el.topo.insertAdjacentElement('afterend', aviso);

  if (duracao > 0) temporizadorAviso = setTimeout(() => aviso.remove(), duracao);
}

function mensagemDeErro(erro, padrao) {
  if (erro && erro.code === 'permission-denied') {
    return 'O Firebase recusou a operação. Confira as regras do Firestore.';
  }
  return erro && erro.message ? erro.message : padrao;
}

function formatarDataMov(timestamp) {
  if (!timestamp || typeof timestamp.toDate !== 'function') return 'Agora';
  return timestamp.toDate().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function usuarioPodeOperar() {
  return Boolean(configurado && usuarioAtual && estaEmDia(perfilUsuario));
}

function atualizarBloqueioPorStatus() {
  const liberado = usuarioPodeOperar();

  const controlesProduto = el.formProduto.querySelectorAll('input, select, textarea, button');
  controlesProduto.forEach((ctrl) => {
    ctrl.disabled = !liberado;
  });

  const controlesMov = el.formMov.querySelectorAll('input, select, textarea, button');
  controlesMov.forEach((ctrl) => {
    ctrl.disabled = !liberado;
  });

  if (liberado) {
    avisoBloqueioAtivo = false;
    const avisoAtual = $('.aviso');
    if (avisoAtual && avisoAtual.classList.contains('erro')) {
      avisoAtual.remove();
    }
    return;
  }

  if (usuarioAtual && !avisoBloqueioAtivo) {
    avisoBloqueioAtivo = true;
    mostrarAviso(
      'Seu cadastro ou assinatura não está com status "em dia". Cadastro de produtos e movimentações estão bloqueados.',
      'erro',
      0
    );
  }
}

/* ------------------------------------------------------------------
 * Lista, filtros e paginação
 * ------------------------------------------------------------------ */
function produtosFiltrados() {
  const termo = el.busca.value.trim().toLowerCase();
  const categoria = el.filtroCategoria.value;
  const status = el.filtroStatus.value;

  return produtos
    .filter((p) => {
      const combinaTermo =
        !termo || p.nome.toLowerCase().includes(termo) || p.codigo.toLowerCase().includes(termo);
      const combinaCategoria = !categoria || p.categoria === categoria;
      const combinaStatus = !status || situacao(p) === status;
      return combinaTermo && combinaCategoria && combinaStatus;
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

function textoListaVazia() {
  if (!carregado) return 'Carregando produtos…';
  if (produtos.length === 0) {
    return 'Nenhum produto cadastrado ainda. Use o formulário ao lado para cadastrar o primeiro.';
  }
  return 'Nenhum produto encontrado com esses filtros.';
}

function renderizarTabela() {
  const lista = produtosFiltrados();
  const totalPaginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  if (paginaAtual > totalPaginas) paginaAtual = totalPaginas;

  const inicio = (paginaAtual - 1) * POR_PAGINA;
  const pagina = lista.slice(inicio, inicio + POR_PAGINA);
  const liberado = usuarioPodeOperar();

  if (pagina.length === 0) {
    el.corpoTabela.innerHTML = `<tr><td colspan="8">${textoListaVazia()}</td></tr>`;
  } else {
    el.corpoTabela.innerHTML = pagina
      .map((p) => {
        const selo = ROTULOS[situacao(p)];
        const estadoBotoes = liberado ? '' : 'disabled aria-disabled="true"';
        return `
          <tr data-id="${escapar(p.id)}">
            <td>${escapar(p.codigo)}</td>
            <th scope="row">${escapar(p.nome)}</th>
            <td>${escapar(p.categoria)}</td>
            <td class="num">${inteiro.format(p.quantidade)}</td>
            <td class="num">${inteiro.format(p.minimo)}</td>
            <td class="num">${moeda.format(p.preco)}</td>
            <td><span class="selo ${selo.classe}">${selo.texto}</span></td>
            <td class="acoes">
              <button type="button" class="link" data-acao="editar" ${estadoBotoes}>Editar</button>
              <button type="button" class="link perigo" data-acao="excluir" ${estadoBotoes}>Excluir</button>
            </td>
          </tr>`;
      })
      .join('');
  }

  if (lista.length === 0) {
    el.infoPagina.textContent = carregado ? 'Nenhum produto para mostrar' : 'Carregando…';
  } else {
    const fim = inicio + pagina.length;
    el.infoPagina.textContent = `Mostrando ${inicio + 1} a ${fim} de ${inteiro.format(lista.length)} produtos`;
  }
  el.btnAnterior.disabled = paginaAtual <= 1;
  el.btnProxima.disabled = paginaAtual >= totalPaginas;
}

/* ------------------------------------------------------------------
 * Resumo, reposição, histórico, categorias e seletor de movimentação
 * ------------------------------------------------------------------ */
function renderizarResumo() {
  const unidades = produtos.reduce((soma, p) => soma + p.quantidade, 0);
  const valor = produtos.reduce((soma, p) => soma + p.quantidade * p.preco, 0);
  const precisamRepor = produtos.filter((p) => situacao(p) !== 'em-estoque');

  el.totalProdutos.textContent = inteiro.format(produtos.length);
  el.totalUnidades.textContent = inteiro.format(unidades);
  el.valorEstoque.textContent = moeda.format(valor);
  el.totalBaixo.textContent = inteiro.format(precisamRepor.length);

  if (precisamRepor.length === 0) {
    el.listaReposicao.innerHTML = '<li><span>Nenhum produto precisa de reposição.</span></li>';
    return;
  }

  el.listaReposicao.innerHTML = precisamRepor
    .sort((a, b) => a.quantidade / (a.minimo || 1) - b.quantidade / (b.minimo || 1))
    .slice(0, 5)
    .map(
      (p) =>
        `<li><span>${escapar(p.nome)}</span><strong>${inteiro.format(p.quantidade)} de ${inteiro.format(p.minimo)}</strong></li>`
    )
    .join('');
}

function renderizarHistorico() {
  if (!el.listaHistorico) return;
  if (movimentacoes.length === 0) {
    el.listaHistorico.innerHTML = '<li><span>Nenhuma movimentação registrada.</span></li>';
    return;
  }

  el.listaHistorico.innerHTML = movimentacoes
    .slice(0, 10)
    .map((m) => {
      const sinal = m.tipo === 'entrada' ? '+' : '-';
      const rotuloTipo = m.tipo === 'entrada' ? 'Entrada' : 'Saída';
      const obs = m.observacao ? ` · ${escapar(m.observacao)}` : '';
      return `
        <li>
          <span>
            <strong>${rotuloTipo}:</strong> ${escapar(m.produtoNome || 'Produto')}
            <small> (${formatarDataMov(m.data)}${obs})</small>
          </span>
          <strong>${sinal}${inteiro.format(m.quantidade || 0)}</strong>
        </li>`;
    })
    .join('');
}

function renderizarCategorias() {
  const categorias = [...new Set(produtos.map((p) => p.categoria))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR')
  );

  const escolhida = el.filtroCategoria.value;
  el.filtroCategoria.innerHTML =
    '<option value="">Todas</option>' +
    categorias.map((c) => `<option>${escapar(c)}</option>`).join('');
  if (categorias.includes(escolhida)) el.filtroCategoria.value = escolhida;

  el.listaCategorias.innerHTML = categorias.map((c) => `<option value="${escapar(c)}"></option>`).join('');
}

function renderizarSeletorMovimentacao() {
  const escolhido = el.selectMov.value;
  const ordenados = [...produtos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  el.selectMov.innerHTML =
    '<option value="">Escolha um produto</option>' +
    ordenados
      .map((p) => `<option value="${escapar(p.id)}">${escapar(p.codigo)} – ${escapar(p.nome)}</option>`)
      .join('');
  if (produtos.some((p) => p.id === escolhido)) el.selectMov.value = escolhido;
}

function renderizarTudo() {
  renderizarCategorias();
  renderizarTabela();
  renderizarResumo();
  renderizarSeletorMovimentacao();
  renderizarHistorico();
  atualizarBloqueioPorStatus();
}

/* ------------------------------------------------------------------
 * Cadastro e edição de produto
 * ------------------------------------------------------------------ */
const botaoSalvarProduto = el.formProduto.querySelector('button[type="submit"]');
const textoPadraoBotao = botaoSalvarProduto.textContent;
const tituloPadrao = el.tituloProduto.textContent;

const botaoCancelar = document.createElement('button');
botaoCancelar.type = 'button';
botaoCancelar.className = 'botao secundario';
botaoCancelar.textContent = 'Cancelar edição';
botaoCancelar.hidden = true;
botaoSalvarProduto.insertAdjacentElement('afterend', botaoCancelar);

function sairDoModoEdicao() {
  idEmEdicao = null;
  el.formProduto.reset();
  el.tituloProduto.textContent = tituloPadrao;
  botaoSalvarProduto.textContent = textoPadraoBotao;
  botaoCancelar.hidden = true;
}

function entrarNoModoEdicao(produto) {
  if (!usuarioPodeOperar()) return;
  idEmEdicao = produto.id;
  const campos = el.formProduto.elements;
  campos.nome.value = produto.nome;
  campos.codigo.value = produto.codigo;
  campos.categoria.value = produto.categoria;
  campos.quantidade.value = produto.quantidade;
  campos.minimo.value = produto.minimo;
  campos.preco.value = produto.preco;

  el.tituloProduto.textContent = 'Editar produto';
  botaoSalvarProduto.textContent = 'Salvar alterações';
  botaoCancelar.hidden = false;

  el.formProduto.scrollIntoView({ behavior: 'smooth', block: 'center' });
  campos.nome.focus({ preventScroll: true });
}

botaoCancelar.addEventListener('click', sairDoModoEdicao);

el.formProduto.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  if (!usuarioPodeOperar()) {
    mostrarAviso('Sua conta precisa estar com status "em dia" para cadastrar ou editar produtos.', 'erro');
    return;
  }
  const campos = el.formProduto.elements;

  const dados = {
    nome: campos.nome.value.trim(),
    codigo: campos.codigo.value.trim(),
    categoria: campos.categoria.value.trim(),
    quantidade: parseInt(campos.quantidade.value, 10),
    minimo: parseInt(campos.minimo.value, 10),
    preco: parseFloat(campos.preco.value),
  };

  if (!dados.nome || !dados.codigo || !dados.categoria) {
    mostrarAviso('Preencha nome, código e categoria.', 'erro');
    return;
  }
  if ([dados.quantidade, dados.minimo, dados.preco].some((n) => Number.isNaN(n) || n < 0)) {
    mostrarAviso('Quantidade, estoque mínimo e preço não podem ser negativos.', 'erro');
    return;
  }
  const codigoRepetido = produtos.some(
    (p) => p.codigo.toLowerCase() === dados.codigo.toLowerCase() && p.id !== idEmEdicao
  );
  if (codigoRepetido) {
    mostrarAviso(`Já existe um produto com o código ${dados.codigo}.`, 'erro');
    return;
  }

  botaoSalvarProduto.disabled = true;
  try {
    if (idEmEdicao !== null) {
      await atualizarProduto(usuarioAtual.uid, idEmEdicao, dados);
      mostrarAviso(`Produto "${dados.nome}" atualizado.`);
    } else {
      await criarProduto(usuarioAtual.uid, dados);
      mostrarAviso(`Produto "${dados.nome}" cadastrado.`);
    }
    sairDoModoEdicao();
  } catch (erro) {
    console.error(erro);
    mostrarAviso(mensagemDeErro(erro, 'Não foi possível salvar o produto. Tente novamente.'), 'erro');
  } finally {
    botaoSalvarProduto.disabled = false;
    atualizarBloqueioPorStatus();
  }
});

/* ------------------------------------------------------------------
 * Ações da tabela (editar e excluir)
 * ------------------------------------------------------------------ */
el.corpoTabela.addEventListener('click', async (evento) => {
  const botao = evento.target.closest('button[data-acao]');
  if (!botao) return;
  if (!usuarioPodeOperar()) {
    mostrarAviso('Sua conta precisa estar com status "em dia" para alterar produtos.', 'erro');
    return;
  }

  const linha = botao.closest('tr');
  const produto = produtos.find((p) => p.id === linha.dataset.id);
  if (!produto) return;

  if (botao.dataset.acao === 'editar') {
    entrarNoModoEdicao(produto);
  }

  if (botao.dataset.acao === 'excluir') {
    if (!window.confirm(`Excluir "${produto.nome}"? Esta ação não pode ser desfeita.`)) return;
    try {
      await excluirProduto(usuarioAtual.uid, produto.id);
      if (idEmEdicao === produto.id) sairDoModoEdicao();
      mostrarAviso(`Produto "${produto.nome}" excluído.`);
    } catch (erro) {
      console.error(erro);
      mostrarAviso(mensagemDeErro(erro, 'Não foi possível excluir o produto. Tente novamente.'), 'erro');
    }
  }
});

/* ------------------------------------------------------------------
 * Movimentação de estoque
 * ------------------------------------------------------------------ */
el.formMov.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  if (!usuarioPodeOperar()) {
    mostrarAviso('Sua conta precisa estar com status "em dia" para registrar movimentações.', 'erro');
    return;
  }
  const campos = el.formMov.elements;

  const produtoId = campos.produto.value;
  const tipo = campos.tipo.value;
  const quantidade = parseInt(campos.quantidade.value, 10);

  if (!produtoId) {
    mostrarAviso('Escolha um produto.', 'erro');
    return;
  }
  if (Number.isNaN(quantidade) || quantidade < 1) {
    mostrarAviso('Informe uma quantidade de pelo menos 1.', 'erro');
    return;
  }

  const botao = el.formMov.querySelector('button[type="submit"]');
  botao.disabled = true;
  try {
    const nova = await registrarMovimentacao(usuarioAtual.uid, {
      produtoId,
      tipo,
      quantidade,
      observacao: campos.observacao.value.trim(),
    });
    const produto = produtos.find((p) => p.id === produtoId);
    el.formMov.reset();
    const verbo = tipo === 'entrada' ? 'Entrada' : 'Saída';
    mostrarAviso(
      `${verbo} de ${inteiro.format(quantidade)} registrada. "${produto ? produto.nome : 'Produto'}" agora tem ${inteiro.format(nova)} unidades.`
    );
  } catch (erro) {
    console.error(erro);
    mostrarAviso(mensagemDeErro(erro, 'Não foi possível registrar a movimentação. Tente novamente.'), 'erro');
  } finally {
    botao.disabled = false;
    atualizarBloqueioPorStatus();
  }
});

/* ------------------------------------------------------------------
 * Filtros, paginação e sessão
 * ------------------------------------------------------------------ */
function aplicarFiltros() {
  paginaAtual = 1;
  renderizarTabela();
}

el.filtros.addEventListener('submit', (evento) => {
  evento.preventDefault();
  aplicarFiltros();
});
el.busca.addEventListener('input', aplicarFiltros);
el.filtroCategoria.addEventListener('change', aplicarFiltros);
el.filtroStatus.addEventListener('change', aplicarFiltros);

el.btnAnterior.addEventListener('click', () => {
  paginaAtual -= 1;
  renderizarTabela();
});
el.btnProxima.addEventListener('click', () => {
  paginaAtual += 1;
  renderizarTabela();
});

const linkNovoProduto = document.querySelector('a[href="#form-produto"]');
if (linkNovoProduto) {
  linkNovoProduto.addEventListener('click', () => {
    if (!usuarioPodeOperar()) return;
    if (idEmEdicao !== null) sairDoModoEdicao();
    setTimeout(() => el.formProduto.elements.nome.focus(), 0);
  });
}

if (el.linkSair) {
  el.linkSair.addEventListener('click', async (evento) => {
    evento.preventDefault();
    try {
      await sair();
      window.location.href = './login.html';
    } catch (erro) {
      console.error(erro);
      mostrarAviso('Não foi possível encerrar a sessão.', 'erro');
    }
  });
}

/* ------------------------------------------------------------------
 * Início
 * ------------------------------------------------------------------ */
function cancelarEscutas() {
  if (cancelarInscricaoPerfil) cancelarInscricaoPerfil();
  if (cancelarInscricaoProdutos) cancelarInscricaoProdutos();
  if (cancelarInscricaoMovimentacoes) cancelarInscricaoMovimentacoes();
  cancelarInscricaoPerfil = null;
  cancelarInscricaoProdutos = null;
  cancelarInscricaoMovimentacoes = null;
}

function iniciarEscutaDados(uid) {
  cancelarEscutas();
  avisoBloqueioAtivo = false;

  perfilUsuario = null;
  produtos = [];
  movimentacoes = [];
  carregado = false;
  renderizarTudo();

  cancelarInscricaoPerfil = assinarPerfilUsuario(
    uid,
    (perfil) => {
      perfilUsuario = perfil;
      atualizarBloqueioPorStatus();
      renderizarTabela();
    },
    (erro) => {
      console.error(erro);
      perfilUsuario = null;
      atualizarBloqueioPorStatus();
    }
  );

  cancelarInscricaoProdutos = assinarProdutos(
    uid,
    (lista) => {
      produtos = lista;
      carregado = true;
      renderizarTudo();
    },
    (erro) => {
      console.error(erro);
      carregado = true;
      renderizarTudo();
      mostrarAviso(
        mensagemDeErro(erro, 'Não foi possível carregar os produtos do Firebase.'),
        'erro',
        0
      );
    }
  );

  cancelarInscricaoMovimentacoes = assinarMovimentacoes(
    uid,
    (lista) => {
      movimentacoes = lista;
      renderizarHistorico();
    },
    (erro) => {
      console.error(erro);
    }
  );
}

if (!configurado) {
  if (el.usuarioLogado) el.usuarioLogado.textContent = 'Modo sem Firebase';
  carregado = true;
  renderizarTudo();
  mostrarAviso(
    'Firebase ainda não configurado. Preencha o arquivo firebase-config.js com os dados do seu projeto.',
    'erro',
    0
  );
} else {
  renderizarTudo();
  observarUsuario((usuario) => {
    usuarioAtual = usuario;
    if (!usuario) {
      cancelarEscutas();
      window.location.href = './login.html';
      return;
    }
    if (el.usuarioLogado) {
      el.usuarioLogado.textContent = usuario.displayName || usuario.email || 'Usuário';
    }
    iniciarEscutaDados(usuario.uid);
  });
}