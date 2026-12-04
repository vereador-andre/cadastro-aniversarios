import { initializeApp } from "firebase/app";
import {
  getFirestore,
  collection,
  query,
  where,
  getDocs,
  doc,
  getDoc,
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

const WHATSAPP_WEBHOOK_URL = process.env.WHATSAPP_WEBHOOK_URL || "";
const WHATSAPP_WEBHOOK_TOKEN = process.env.WHATSAPP_WEBHOOK_TOKEN || "";

const TEXTO_PADRAO =
  "🎉 *Feliz Aniversário, {nome}!* 🎉\n\n" +
  "Desejamos a você um dia repleto de saúde, paz, conquistas e alegrias.\n" +
  "Que este novo ciclo seja abençoado para você e toda a sua família!";

function obterDataHojeBrasil() {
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

async function obterModeloCartao(db) {
  try {
    const snap = await getDoc(doc(db, "configuracoes", "cartao"));
    if (snap.exists() && snap.data().mensagem) {
      return snap.data().mensagem;
    }
  } catch (err) {
    console.warn("Não foi possível ler o modelo personalizado, usando padrão:", err.message);
  }
  return TEXTO_PADRAO;
}

function montarCartaoMensagem(modelo, pessoa) {
  return modelo.replace(/\{nome\}/gi, pessoa.nome);
}

async function enviarMensagemWhatsApp(pessoa, mensagem) {
  // Se ainda não configurou o webhook do WhatsApp, roda em modo simulação sem falhar
  if (!WHATSAPP_WEBHOOK_URL) {
    console.log("--------------------------------------------------");
    console.log("[MODO SIMULAÇÃO - WHATSAPP_WEBHOOK_URL ainda não configurada]");
    console.log(`Para: +${pessoa.telefone} (${pessoa.nome})`);
    console.log(`Endereço: ${pessoa.endereco}`);
    console.log("Mensagem gerada:");
    console.log(mensagem);
    console.log("--------------------------------------------------");
    return false;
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

  return true;
}

async function executar() {
  const app = initializeApp(firebaseConfig);
  const db = getFirestore(app);

  const { mesDia, anoAtual } = obterDataHojeBrasil();
  console.log(`Verificando aniversariantes para MM-DD = ${mesDia} (Ano: ${anoAtual})`);

  const modeloCartao = await obterModeloCartao(db);
  const q = query(collection(db, "aniversariantes"), where("mesDia", "==", mesDia));
  const snapshot = await getDocs(q);

  if (snapshot.empty) {
    console.log("Nenhum aniversariante encontrado para hoje.");
    return;
  }

  for (const docSnap of snapshot.docs) {
    const pessoa = docSnap.data();

    if (pessoa.ultimoEnvioAno === anoAtual) {
      console.log(`Cartão já enviado este ano para ${pessoa.nome}. Pulando.`);
      continue;
    }

    const mensagem = montarCartaoMensagem(modeloCartao, pessoa);
    const enviadoReal = await enviarMensagemWhatsApp(pessoa, mensagem);

    if (enviadoReal) {
      await updateDoc(doc(db, "aniversariantes", docSnap.id), {
        ultimoEnvioAno: anoAtual,
        ultimoEnvioEm: new Date().toISOString()
      });
      console.log(`Enviado e registrado com sucesso para ${pessoa.nome}!`);
    }
  }
}

executar().catch((err) => {
  console.error("Erro na execução:", err);
  process.exit(1);
});
