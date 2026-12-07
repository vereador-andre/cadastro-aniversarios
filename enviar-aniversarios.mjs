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

const WHATSAPP_WEBHOOK_URL = process.env.WHATSAPP_WEBHOOK_URL;
const WHATSAPP_WEBHOOK_TOKEN = process.env.WHATSAPP_WEBHOOK_TOKEN || "";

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

async function obterModeloCartaoAtivo(db) {
  const q = query(collection(db, "modelos_cartao"), where("ativo", "==", true));
  const snap = await getDocs(q);

  if (!snap.empty) {
    return snap.docs[0].data();
  }

  // Fallback caso nenhum modelo esteja marcado como ativo
  return {
    titulo: "Padrão",
    tipoMidia: "nenhuma",
    midiaUrl: "",
    texto: "🎉 *Feliz Aniversário, {nome}!* 🎉\n\nDesejamos um dia repleto de saúde, paz e alegrias!"
  };
}

function personalizarMensagem(textoModelo, pessoa) {
  return String(textoModelo || "")
    .replace(/\{nome\}/gi, pessoa.nome || "")
    .replace(/\{endereco\}/gi, pessoa.endereco || "");
}

async function enviarMensagemWhatsApp(pessoa, mensagem, modelo) {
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
      mensagem,
      tipoMidia: modelo.tipoMidia || "nenhuma",
      midiaUrl: modelo.midiaUrl || ""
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

  const modeloAtivo = await obterModeloCartaoAtivo(db);
  console.log(`Modelo de cartão selecionado: ${modeloAtivo.titulo} (Mídia: ${modeloAtivo.tipoMidia})`);

  const q = query(collection(db, "aniversariantes"), where("mesDia", "==", mesDia));
  const snapshot = await getDocs(q);

  if (snapshot.empty) {
    console.log("Nenhum aniversariante hoje.");
    return;
  }

  for (const docSnap of snapshot.docs) {
    const pessoa = docSnap.data();

    if (String(pessoa.ultimoEnvioAno || "") === anoAtual) {
      console.log(`Mensagem já enviada este ano para ${pessoa.nome}. Pulando.`);
      continue;
    }

    const mensagem = personalizarMensagem(modeloAtivo.texto, pessoa);
    console.log(`Enviando cartão para ${pessoa.nome} (${pessoa.telefone})...`);

    await enviarMensagemWhatsApp(pessoa, mensagem, modeloAtivo);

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
