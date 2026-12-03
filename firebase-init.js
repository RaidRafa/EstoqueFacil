// Inicializa o Firebase uma única vez. Os outros arquivos importam daqui.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

export const configurado = !Object.values(firebaseConfig).some((valor) =>
  String(valor).includes('COLE_AQUI')
);

export const app = configurado ? initializeApp(firebaseConfig) : null;
export const db = app ? getFirestore(app) : null;