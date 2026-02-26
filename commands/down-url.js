import axios from "axios";
import fs from "fs";
import path from "path";
import mime from "mime-types";

export const name = "down-url";

export async function execute(sock, msg, args) {
  const from = msg.key.remoteJid;

  // V�rifier que l'utilisateur a bien entr� une URL
  const url = args[0];
  if (!url) {
    return await sock.sendMessage(from, {
      text: "> SIGMA MDX DEPLOY: ?? *Utilisation:* `!down-url <lien>`\n\nExemple:\n> !down-url https://example.com/video.mp4"
    }, { quoted: msg });
  }

  try {
    await sock.sendMessage(from, {
      text: "> SIGMA MDX DEPLOY:? ⚡'⚡ 🎨🎨🎨?....🎨🎨?? ⚡"
    }, { quoted: msg });

    // T�l�chargement du contenu avec axios
    const response = await axios.get(url, { responseType: "arraybuffer" });
    const buffer = Buffer.from(response.data, "binary");

    // D�terminer le type MIME
    const contentType = response.headers["content-type"] || mime.lookup(url) || "application/octet-stream";
    const extension = mime.extension(contentType) || "bin";

    // Nom temporaire
    const fileName = `download_${Date.now()}.${extension}`;
    const filePath = path.join("./", fileName);

    // Sauvegarde temporaire
    fs.writeFileSync(filePath, buffer);

    // D�terminer le type de m�dia � envoyer
    let messageOptions = {};
    if (contentType.startsWith("image/")) {
      messageOptions = { image: fs.readFileSync(filePath), caption: `⚡ *Fichier image t�l�charg� depuis :*\n${url}` };
    } else if (contentType.startsWith("video/")) {
      messageOptions = { video: fs.readFileSync(filePath), caption: `⚡ *Vid�o t�l�charg�e depuis :*\n${url}` };
    } else if (contentType.startsWith("audio/")) {
      messageOptions = { audio: fs.readFileSync(filePath), mimetype: contentType, ptt: false };
    } else {
      messageOptions = { document: fs.readFileSync(filePath), mimetype: contentType, fileName };
    }

    // Envoi du m�dia
    await sock.sendMessage(from, messageOptions, { quoted: msg });

    // Supprimer le fichier temporaire apr�s envoi
    fs.unlinkSync(filePath);

  } catch (err) {
    console.error("? Erreur down-url :", err);
    await sock.sendMessage(from, {
      text: "> SIGMA MDX DEPLOY:? *Erreur lors du t�l�chargement.*\nV�rifie que le lien est valide et accessible publiquement."
    }, { quoted: msg });
  }
}
