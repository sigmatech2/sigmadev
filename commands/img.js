import fetch from "node-fetch";

export const name = "img";

export async function execute(sock, msg, args, prefix = ".") {
  const from = msg.key.remoteJid;

  try {
    // ?? V�rifier si un mot-cl� est fourni
    if (!args[0]) {
      await sock.sendMessage(from, {
        text: `${prefix}Utilisation : .img <mot-cl�> [nombre]\n\nExemples :\n� .img naruto\n� .img voiture 5`
      }, { quoted: msg });
      return;
    }

    // ?? Extraire le mot-cl� et le nombre d�images
    const lastArg = args[args.length - 1];
    const count = !isNaN(lastArg) ? Math.min(parseInt(lastArg), 10) : 5; // max 10, par d�faut 5
    const query = !isNaN(lastArg) ? args.slice(0, -1).join(" ") : args.join(" ");

    await sock.sendMessage(from, {
      text: `> SIGMA MDX DEPLOY ${prefix}Recherche de *${count}* image(s) pour : *${query}*...\n> ❌ Veuillez patienter...`
    }, { quoted: msg });

    // ?? Requ�te vers Bing Images
    const bingUrl = `https://www.bing.com/images/search?q=${encodeURIComponent(query)}&form=HDRSC2`;
    const res = await fetch(bingUrl);
    const html = await res.text();

    // ?? Extraire les URLs d�images valides
    const imageUrls = [...html.matchAll(/murl&quot;:&quot;(.*?)&quot;/g)]
      .map(m => m[1])
      .filter(u => u.startsWith("http"));

    if (imageUrls.length === 0) {
      await sock.sendMessage(from, {
        text: `${prefix}Aucune image trouv�e pour : *${query}*.`
      }, { quoted: msg });
      return;
    }

    // ?📤 Envoi des images
    const imagesToSend = imageUrls.slice(0, count);
    let sent = 0;

    for (const img of imagesToSend) {
      try {
        const response = await fetch(img);
        const buffer = Buffer.from(await response.arrayBuffer());

        // ?? Ignorer les miniatures trop petites
        if (buffer.length < 5000) continue;

        await sock.sendMessage(from, {
          image: buffer,
          caption: `> SIGMA MDX DEPLOY: 🎨 *${query}* (${sent + 1}/${count})`
        }, { quoted: msg });

        sent++;
        await new Promise(r => setTimeout(r, 1000)); // d�lai 1s entre envois
      } catch (e) {
        console.error("Erreur image :", e.message);
      }
    }

    // ? R�sum� final
    if (sent === 0) {
      await sock.sendMessage(from, {
        text: `> SIGMA MDX DEPLOY: ${prefix}Aucune image valide trouv�e.`
      }, { quoted: msg });
    } else {
      await sock.sendMessage(from, {
        text: `> SIGMA MDX DEPLOY: ${prefix}${sent}/${count} image(s) envoy�e(s) pour *${query}*.`
      }, { quoted: msg });
      console.log(`? ${sent}/${count} images envoy�es pour "${query}"`);
    }

  } catch (err) {
    console.error("? Erreur .img :", err);
    await sock.sendMessage(from, {
      text: `${prefix}Une erreur est survenue lors de la recherche d'image.`
    }, { quoted: msg });
  }
}