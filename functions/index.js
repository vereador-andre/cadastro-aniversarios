import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";

const webhookTokenSecret = defineSecret("WHATSAPP_WEBHOOK_TOKEN");
const metaTokenSecret = defineSecret("META_WHATSAPP_TOKEN");
const metaPhoneIdSecret = defineSecret("META_PHONE_NUMBER_ID");

async function enviarViaMetaWhatsAppCloudApi({
  phoneNumberId,
  accessToken,
  telefone,
  mensagem,
  tipoMidia,
  midiaUrl
}) {
  const endpoint = `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`;

  let payload;

  if (tipoMidia === "imagem" && midiaUrl) {
    payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: telefone,
      type: "image",
      image: {
        link: midiaUrl,
        caption: mensagem
      }
    };
  } else if (tipoMidia === "video" && midiaUrl) {
    payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: telefone,
      type: "video",
      video: {
        link: midiaUrl,
        caption: mensagem
      }
    };
  } else {
    payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: telefone,
      type: "text",
      text: {
        preview_url: false,
        body: mensagem
      }
    };
  }

  const resposta = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`
    },
    body: JSON.stringify(payload)
  });

  const dados = await resposta.json().catch(() => ({}));

  if (!resposta.ok) {
    throw new Error(`Erro na Meta WhatsApp API (${resposta.status}): ${JSON.stringify(dados)}`);
  }

  return dados;
}

export const enviarCartaoWhatsApp = onRequest(
  {
    region: "southamerica-east1",
    cors: false,
    secrets: [webhookTokenSecret, metaTokenSecret, metaPhoneIdSecret]
  },
  async (req, res) => {
    if (req.method !== "POST") {
      res.status(405).json({ ok: false, erro: "Método não permitido. Use POST." });
      return;
    }

    const tokenEsperado = webhookTokenSecret.value();
    const authHeader = req.get("Authorization") || "";
    const tokenRecebido = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : authHeader.trim();

    if (!tokenEsperado || tokenRecebido !== tokenEsperado) {
      res.status(401).json({ ok: false, erro: "Token inválido ou não autorizado." });
      return;
    }

    const { telefone, nome, endereco, mensagem, tipoMidia, midiaUrl } = req.body || {};

    if (!telefone || !mensagem) {
      res.status(400).json({ ok: false, erro: "Campos 'telefone' e 'mensagem' são obrigatórios." });
      return;
    }

    try {
      const resultado = await enviarViaMetaWhatsAppCloudApi({
        phoneNumberId: metaPhoneIdSecret.value(),
        accessToken: metaTokenSecret.value(),
        telefone: String(telefone).replace(/\D/g, ""),
        mensagem: String(mensagem),
        tipoMidia: tipoMidia || "nenhuma",
        midiaUrl: midiaUrl || ""
      });

      res.status(200).json({
        ok: true,
        destinatario: nome || telefone,
        endereco: endereco || "",
        tipoMidia: tipoMidia || "nenhuma",
        resultado
      });
    } catch (err) {
      console.error("Erro ao enviar cartão:", err);
      res.status(500).json({
        ok: false,
        erro: err.message || "Falha interna ao enviar mensagem no WhatsApp."
      });
    }
  }
);
