export const name = "countryinfos";
export const description = "Affiche les informations d�taill�es d�un pays.";

export async function execute(sock, msg, args) {
  const from = msg.key.remoteJid;

  try {
    const countryName = args.join(" ").trim();

    // === V�rifie si un pays est sp�cifi� ===
    if (!countryName) {
      return await sock.sendMessage(
        from,
        {
          text: "> SIGMA MDX MD ?? Fournis le nom d�un pays.\nExemple : *.countryinfos Pakistan*",
        },
        { quoted: msg }
      );
    }

    // === Message de progression ===
    await sock.sendMessage(
      from,
      {
        text: `> SIGMA MDX DEPLOY: ?? R�cup�ration des informations pour *${countryName}*...`,
      },
      { quoted: msg }
    );

    // === Requ�te vers l�API ===
    const apiUrl = `https://api.siputzx.my.id/api/tools/countryInfo?name=${encodeURIComponent(
      countryName
    )}`;
    const res = await fetch(apiUrl);
    const data = await res.json();

    // === V�rifie la validit� de la r�ponse ===
    if (!data || !data.status || !data.data) {
      return await sock.sendMessage(
        from,
        {
          text: `> SIGMA MDX DEPLOY:?? Aucune information trouv�e pour *${countryName}*.\nV�rifie le nom et r�essaie.`,
        },
        { quoted: msg }
      );
    }

    const info = data.data;

    // === Formatage des donn�es ===
    const neighborsText =
      info.neighbors?.length > 0
        ? info.neighbors.map((n) => `⚡ ${n.name}`).join(", ")
        : "Aucun pays voisin trouv�.";

    const caption = `> SIGMA MDX DEPLOY ?? *Informations sur ${info.name.common || countryName}*\n
?? *Capitale :* ${info.capital || "Inconnue"}
?? *Continent :* ${info.continent.name || "Inconnu"} ${info.continent.emoji || ""}
?? *Indicatif :* ${info.phoneCode || "N/A"}
?? *Superficie :* ${info.area.squareKilometers} km� (${info.area.squareMiles} mi�)
?? *C�t� de conduite :* ${info.drivingSide || "N/A"}
?? *Monnaie :* ${info.currency || "N/A"}
?? *Langues :* ${info.languages?.native?.join(", ") || "N/A"}
?? *Connu pour :* ${info.famousFor || "N/A"}
?? *Codes ISO :* ${info.isoCode.alpha2.toUpperCase()}, ${info.isoCode.alpha3.toUpperCase()}
?? *Domaine internet :* ${info.internetTLD || "N/A"}

?? *Pays voisins :* ${neighborsText}

> Dev by SIGMA MDX`;

    // === Envoi de la r�ponse avec drapeau ===
    await sock.sendMessage(
      from,
      {
        image: { url: info.flag },
        caption,
      },
      { quoted: msg }
    );

    console.log(`[SIGMA MDX MD] ? Informations pays envoy�es pour : ${countryName}`);

  } catch (err) {
    console.error("[SIGMA MDX MD] ? Erreur countryinfos :", err);
    await sock.sendMessage(
      from,
      {
        text: `> SIGMA MDX DEPLOY ?? Une erreur est survenue lors de la r�cup�ration des informations.\n?? D�tails : ${err.message}`,
      },
      { quoted: msg }
    );
  }
}