const fs = require("fs");
const { Readable } = require("stream");
const { chain } = require("stream-chain");
const { parser } = require("stream-json");
const { pick } = require("stream-json/filters/pick.js");
const { streamArray } = require("stream-json/streamers/stream-array.js");

const GEOJSON_URL = "https://www.data.gouv.fr/api/1/datasets/r/7eee8f09-5d1b-4f48-a304-5e99e8da1e26";
const outputFile = "public/stations-light.json";

function extractCpVille(adresse = "") {
  const match = adresse.match(/(\d{5})\s+([^,]+)$/);
  return {
    cp: match?.[1] ?? null,
    ville: match?.[2] ?? null,
  };
}

function getConnecteurs(p) {
  const connecteurs = [];

  if (p.prise_type_ef === "true") connecteurs.push("EF");
  if (p.prise_type_2 === "true") connecteurs.push("Type 2");
  if (p.prise_type_combo_ccs === "true") connecteurs.push("CCS");
  if (p.prise_type_chademo === "true") connecteurs.push("CHAdeMO");
  if (p.prise_type_autre === "true") connecteurs.push("Autre");

  return connecteurs;
}

async function main() {
  fs.mkdirSync("public", { recursive: true });

  const response = await fetch(GEOJSON_URL);

  if (!response.ok || !response.body) {
    throw new Error(`Erreur téléchargement GeoJSON : HTTP ${response.status}`);
  }

  const nodeStream = Readable.fromWeb(response.body);

  const pipeline = chain([
    nodeStream,
    parser(),
    pick({ filter: "features" }),
    streamArray(),
  ]);

  const output = fs.createWriteStream(outputFile);

  let first = true;
  let count = 0;

  output.write("[\n");

  pipeline.on("data", ({ value: feature }) => {
    const p = feature.properties || {};
    const coordinates = feature.geometry?.coordinates || [];

    const longitude = coordinates[0] ?? p.consolidated_longitude ?? null;
    const latitude = coordinates[1] ?? p.consolidated_latitude ?? null;

    const fallback = extractCpVille(p.adresse_station);

    const station = {
      longitude,
      latitude,
      nomStation: p.nom_station ?? null,
      fournisseur: p.nom_operateur || p.nom_amenageur || p.nom_enseigne || null,
      adresse: p.adresse_station ?? null,
      cp: p.consolidated_code_postal || fallback.cp,
      ville: p.consolidated_commune || fallback.ville,
      pointDeCharge: Number(p.nbre_pdc) || 0,
      puissanceMax: Number(p.puissance_nominale) || 0,
      typeConnecteur: getConnecteurs(p),
      horaires: p.horaires ?? null,
    };

    if (!first) output.write(",\n");
    output.write(JSON.stringify(station));

    first = false;
    count++;
  });

  await new Promise((resolve, reject) => {
    pipeline.on("end", resolve);
    pipeline.on("error", reject);
    output.on("error", reject);
  });

  output.write("\n]");
  output.end();

  console.log(`✅ ${count} stations générées dans ${outputFile}`);
}

main().catch((err) => {
  console.error("❌ Erreur :", err);
  process.exit(1);
});