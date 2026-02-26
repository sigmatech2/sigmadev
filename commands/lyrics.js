import fetch from "node-fetch";

export const name = "lyrics";

export async function execute(sock, msg, args) {
  try {
    const from = msg.key.remoteJid;
    const songTitle = args.join(" ").trim();

    if (!songTitle) {
      await sock.sendMessage(from, { 
        text: "> SIGMA MDX DEPLOY:?? Veuillez entrer le nom de la chanson pour obtenir les paroles !\n\nExemple : . lyrics Shape of You" 
      }, { quoted: msg });
      return;
    }

    const sentMsg = await sock.sendMessage(from, { text:"> SIGMA MDX DEPLOY: 🔍 Recherche des paroles..." }, { quoted: msg });

    const apiUrl = `https://lyricsapi.fly.dev/api/lyrics?q=${encodeURIComponent(songTitle)}`;
    const res = await fetch(apiUrl);

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(errText);
    }

    const data = await res.json();
    const lyrics = data?.result?.lyrics;

    if (!lyrics) {
      await sock.sendMessage(from, {
        text: `> SIGMA MDX MD:? aucune parole trouv�e pour : "${songTitle}"`
      }, { quoted: msg });
      return;
    }

    // Limite � 4096 caract�res
    const maxChars = 4096;
    const output = lyrics.length > maxChars ? lyrics.slice(0, maxChars - 3) + "..." : lyrics;

    await sock.sendMessage(from, {
      text: `
> +----- LYRICS -----+
> SIGMA MDX DEPLOY: Titre trouv� 
?? Chanson : ${songTitle}
> -------------------
${output}
> +-----------------+`
    }, { quoted: sentMsg });

  } catch (error) {
    console.error("? Erreur dans la commande lyrics :", error);
    await sock.sendMessage(msg.key.remoteJid, {
      text: `> SIGMA MDX DEPLOY:? Une erreur est survenue lors de la r�cup�ration des paroles pour "${args.join(" ")}".`
    }, { quoted: msg });
  }
}