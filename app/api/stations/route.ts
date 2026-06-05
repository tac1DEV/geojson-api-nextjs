import { NextResponse } from "next/server";

type RawFeature = {
  type: "Feature";
  geometry: {
    type: "Point";
    coordinates: [number, number];
  };
  properties: Record<string, any>;
};

function extractCpVille(adresse?: string) {
  const match = adresse?.match(/(\d{5})\s+(.+)$/);
  return {
    cp: match?.[1] ?? null,
    ville: match?.[2] ?? null,
  };
}

function getConnecteurs(p: Record<string, any>) {
  const connecteurs: string[] = [];

  if (p.prise_type_ef === "true") connecteurs.push("EF");
  if (p.prise_type_2 === "true") connecteurs.push("Type 2");
  if (p.prise_type_combo_ccs === "true") connecteurs.push("CCS");
  if (p.prise_type_chademo === "true") connecteurs.push("CHAdeMO");
  if (p.prise_type_autre === "true") connecteurs.push("Autre");

  return connecteurs;
}

export async function GET() {
  const res = await fetch("https://www.data.gouv.fr/api/1/datasets/r/7eee8f09-5d1b-4f48-a304-5e99e8da1e26", {
    next: { revalidate: 3600 },
  });

  const geojson = await res.json();

  const stations = geojson.features.map((feature: RawFeature) => {
    const p = feature.properties;
    const [longitude, latitude] = feature.geometry.coordinates;

    const fallback = extractCpVille(p.adresse_station);

    return {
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
  });

  return NextResponse.json(stations);
}