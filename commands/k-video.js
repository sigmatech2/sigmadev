import axios from "axios";

export const name = "k-video";

export async function execute(sock, msg, args) {
  const from = msg.key.remoteJid;

  try {
    // R�cup�ration du texte envoy� ou cit�
    const textMsg =
      msg.message?.conversation?.trim() ||
      msg.message?.extendedTextMessage?.text?.trim() ||
      msg.message?.imageMessage?.caption?.trim() ||
      msg.message?.videoMessage?.caption?.trim() ||
      "";

    const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const quotedText = quoted?.conversation || quoted?.extendedTextMessage?.text || "";

    // D�termination du prompt � utiliser
    const used = (textMsg.split(/\s+/)[0] || ".sora");
    const prompt = textMsg.slice(used.length).trim() || quotedText;

    if (!prompt) {
      await sock.sendMessage(from, {
        text: `> SIGMA MDX DEPLOY :?? Fournis une description pour g�n�rer la vid�o.\n\n> Exemple : . k-video anime girl with short blue hair`
      }, { quoted: msg });
      return;
    }

    // Message initial
    await sock.sendMessage(from, {
      text: `> +----SIGMA MDX DEPLOY----+
> ❌ G�n�ration de la vid�o...
> ❌ Objectif  : ${prompt}
> +---------------+`
    }, { quoted: msg });

    // Requ�te vers l�API Sora
    const apiUrl = `https://okatsu-rolezapiiz.vercel.app/ai/txt2video?text=${encodeURIComponent(prompt)}`;
    const { data } = await axios.get(apiUrl, {
      timeout: 120000,
      headers: { "User-Agent": "Mozilla/5.0 (SIGMA MDDEPLOY)" }
    });

    // V�rification du r�sultat
    const videoUrl = data?.videoUrl || data?.result || data?.data?.videoUrl;
    if (!videoUrl) throw new Error("Aucune vid�o trouv�e dans la r�ponse de l�API.");

    // Envoi du r�sultat
    await sock.sendMessage(from, {
      video: { url: videoUrl },
      mimetype: "video/mp4",
      caption: `> ?? **Vid�o g�n�r�e par SIGMA MDX DEPLOY*\n> ?? Objectif : ${prompt}`
    }, { quoted: msg });

  } catch (err) {
    console.error("? Erreur K12 :", err?.message || err);
    await sock.sendMessage(from, {
      text: `> ?? SIGMA MDX DEPLOY: �chec de la g�n�ration vid�o.\n> R�essaie avec un autre prompt.`
    }, { quoted: msg });
  }
}