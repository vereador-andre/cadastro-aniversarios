import { initializeApp } from "firebase/app";
import {
  getFirestore,
  collection,
  query,
  where,
  getDocs,
  doc,
  updateDoc
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: process.env.FIREBASE_API_KEY,
  authDomain: process.env.FIREBASE_AUTH_DOMAIN,
  projectId: process.env.FIREBASE_PROJECT_ID,
  storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.FIREBASE_APP_ID
};

// URL do seu endpoint/webhook de envio de WhatsApp e token opcional
const WHATSAPP_WEBHOOK_URL = process.env.WHATSAPP_WEBHOOK_URL;
const WHATSAPP_WEBHOOK_TOKEN = process.env.WHATSAPP_WEBHOOK_TOKEN || "";

function obterDataHojeBrasil() {
  // Formata no fuso do Brasil (UTC-3 / America/Fortaleza) -> DD/MM/YYYY
  const partes = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Fortaleza",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const dia = partes.find((p) => p.type === "day").value;
  const mes = partes.find((p) => p.type === "month").value;
  const ano = partes.find((p) => p.type === "year").value;

  return {
    mesDia: `${mes}-${dia}`,
    anoAtual: ano
  };
}

// EDITE AQUI O CARTÃO / MENSAGEM QUE VOCÊ QUER ENVIAR
function montarCartaoMensagem(pessoa) {
  return (
    `🎉 *Feliz Aniversário, ${pessoa.nome}!* 🎉\n\n` +
    `Desejamos a você um dia cheio de saúde, paz, conquistas e alegrias.\n` +
    `Que este novo ciclo seja especial para você e sua família!`
  );
}

async function enviarMensagemWhatsApp(pessoa, mensagem) {
  if (!WHATSAPP_WEBHOOK_URL) {
    throw new Error("WHATSAPP_WEBHOOK_URL não configurada nos Secrets do GitHub.");
  }

  const headers = {
    "Content-Type": "application/json"
  };

  if (WHATSAPP_WEBHOOK_TOKEN) {
    headers["Authorization"] = `Bearer ${WHATSAPP_WEBHOOK_TOKEN}`;
  }

  const resposta = await fetch(WHATSAPP_WEBHOOK_URL, {
    method: "POST",
    headers,
    body: JSON.stringify({
      telefone: pessoa.telefone,
      nome: pessoa.nome,
      endereco: pessoa.endereco,
      dataNascimento: pessoa.dataNascimento,
      mensagem
    })
  });

  if (!resposta.ok) {
    const corpoErro = await resposta.text();
    throw new Error(`Falha no envio (${resposta.status}): ${corpoErro}`);
  }
}

async function executar() {
  const app = initializeApp(firebaseConfig);
  const db = getFirestore(app);

  const { mesDia, anoAtual } = obterDataHojeBrasil();
  console.log(`Verificando aniversariantes para MM-DD = ${mesDia} (Ano: ${anoAtual})`);

  const q = query(collection(db, "aniversariantes"), where("mesDia", "==", mesDia));
  const snapshot = await getDocs(q);

  if (snapshot.empty) {
    console.log("Nenhum aniversariante hoje.");
    return;
  }

  for (const docSnap of snapshot.docs) {
    const pessoa = docSnap.data();

    // Evita enviar duas vezes no mesmo ano caso o workflow rode novamente
    if (pessoa.ultimoEnvioAno === anoAtual) {
      console.log(`Mensagem já enviada este ano para ${pessoa.nome}. Pulando.`);
      continue;
    }

    const mensagem = montarCartaoMensagem(pessoa);
    console.log(`Enviando cartão para ${pessoa.nome} (${pessoa.telefone})...`);

    await enviarMensagemWhatsApp(pessoa, mensagem);

    await updateDoc(doc(db, "aniversariantes", docSnap.id), {
      ultimoEnvioAno: anoAtual,
      ultimoEnvioEm: new Date().toISOString()
    });

    console.log(`Enviado com sucesso para ${pessoa.nome}!`);
  }
}

executar().catch((err) => {
  console.error("Erro na execução:", err);
  process.exit(1);
});
