export const name = "owner";

export async function execute(sock, msg, args) {
  try {
    const from = msg.key.remoteJid;

const text = `> +--------------------+
       ? SIGMA MDX DEPLOY ?
> +--------------------+

> DEV BY SIGMA MDX

> +---- CONTACT ----+
> ? SIGMA MDX     : +237 673 941 535
> ? OMA      : +237 692 422 754
> ? Telegram : https://t.me/DevSIGMA MDX
> +-----------------+

> +- CANAUX OFFICIELS-+
> ? WhatsApp : https://chat.whatsapp.com/0029VbBezz33LdQaHgOdm22n
> ? Telegram : https://t.me/SIGMA MDDEPLOYX
> +----------------+

> +- REJOINS LA CONFRÉRIE --+
> ? Suivez toutes les mises à jour et nouveautés
> ? Accès aux bots, scripts et projets exclusifs
> +----------------------+`;

    // Envoi de l'image en entête
    await sock.sendMessage(from, {
      image: { url: "https://files.catbox.moe/86pqoz.jpg" },
      caption: text,
      gifPlayback: true
    }, { quoted: msg });

    // Envoi de l’audio
    await sock.sendMessage(from, {
      audio: { url: "https://files.catbox.moe/59g6u8.mp3" },
      mimetype: "audio/mpeg"
    }, { quoted: msg });

  } catch (err) {
    console.error("? Erreur commande owner :", err);
    await sock.sendMessage(
      msg.key.remoteJid,
      { text: "> SIGMA MDX DEPLOY:?? Impossible d’afficher les informations du propriétaire." },
      { quoted: msg }
    );
  }
};