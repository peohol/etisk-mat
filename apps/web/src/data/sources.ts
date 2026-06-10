import { SourceRecord } from "@etisk-mat/domain";

// VIKTIG: Dette er fixture-/dev-data for en admin/kildevurderingsflyt.
// - Tre reelle approved-kilder etter menneskelig review (se docs/source-policy/reviews/):
//   Matvaretabellen (`nutrition`), Poore & Nemecek 2018 (`environment`) og Veterinærinstituttets
//   Fiskehelserapport (`animal_welfare`). Godkjenningen er dimensjons-avgrenset per kilde.
// - Øvrige reelle kilder er fortsatt `candidate` (inkl. Mattilsynet åpne data – klarert i prinsippet,
//   men konkret endepunkt/lisens må bekreftes ved en kontrollert henting som ikke gjøres i v1).
// - Ingen live import, crawling eller eksterne API-kall skjer i denne filen. Den kontrollerte
//   test-snapshoten fra Matvaretabellen ligger i apps/worker/src/import/matvaretabellen/ (egen PR),
//   ikke her.
// - "TEST ONLY"-kildene er IKKE reelle kilder; de finnes kun for å teste gaten.
// Rike vurderingsfelter (review-dato, caveats, confidence, lisensnotater) ligger i admin-laget
// (`SourceAssessment`), ikke i domenet – se docs/source-policy/source-approval-policy.md.

const TS = "2026-06-08T00:00:00.000Z";

const rawSourceRecords = [
  {
    id: "src-matvaretabellen",
    title: "Matvaretabellen",
    sourceType: "database",
    publisher: "Mattilsynet, Helsedirektoratet og Universitetet i Oslo",
    url: "https://www.matvaretabellen.no/api/",
    license: "Bruk tillatt med kildeangivelse (matvaretabellen.no/api); mellomlagring tillatt.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["nutrition"],
    retrievalMethodsAllowed: ["api"],
    updateCadence: "periodic",
    notes:
      "Norsk matvare- og næringsdatabase med API (foods-endepunkt); krever kildeangivelse; årlige oppdateringer. Menneskelig godkjent KUN for nutrition.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-helsedir-kostrad",
    title: "Helsedirektoratet – Kostråd og næringsstoffer",
    sourceType: "official_guideline",
    publisher: "Helsedirektoratet",
    reliabilityTier: "high",
    approvalStatus: "candidate",
    allowedUse: "metadata_only",
    allowedForDimensions: ["scoring_methodology"],
    updateCadence: "periodic",
    notes: "Nasjonale faglige råd; egnet som normativt/metodisk grunnlag for helseskår.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-nnr-2023",
    title: "Nordic Nutrition Recommendations 2023",
    sourceType: "official_guideline",
    publisher: "Nordisk ministerråd",
    reliabilityTier: "high",
    approvalStatus: "candidate",
    allowedUse: "metadata_only",
    allowedForDimensions: ["scoring_methodology", "environment"],
    updateCadence: "static",
    notes: "Kunnskapsgrunnlag for nordiske kostråd; inkluderer både helse og miljø.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-klima-kostrad",
    title: "Helsedirektoratet/Miljødirektoratet – Gode valg for klima og miljø innen kostrådene",
    sourceType: "official_guideline",
    publisher: "Helsedirektoratet og Miljødirektoratet",
    reliabilityTier: "high",
    approvalStatus: "candidate",
    allowedUse: "metadata_only",
    allowedForDimensions: ["environment"],
    updateCadence: "periodic",
    notes: "Norsk miljøveiledning innen kostrådene.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-agribalyse",
    title: "AGRIBALYSE",
    sourceType: "database",
    publisher: "ADEME (Frankrike)",
    reliabilityTier: "medium",
    approvalStatus: "candidate",
    allowedUse: "metadata_only",
    allowedForDimensions: ["environment"],
    updateCadence: "periodic",
    notes: "Offentlig LCA-database for matvarer med flere miljøindikatorer.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-ssb",
    title: "Statistisk sentralbyrå (SSB)",
    sourceType: "database",
    publisher: "Statistisk sentralbyrå",
    license: "CC BY 4.0",
    reliabilityTier: "high",
    approvalStatus: "candidate",
    allowedUse: "reference_only",
    allowedForDimensions: ["price"],
    retrievalMethodsAllowed: ["api"],
    updateCadence: "continuous",
    notes: "Åpne API-er, CC BY 4.0; nyttig for prisindekser, konsumpris og makrodata.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-mattilsynet-dyrevelferd",
    title: "Mattilsynet – Dyrevelferd",
    sourceType: "official_guideline",
    publisher: "Mattilsynet",
    reliabilityTier: "high",
    approvalStatus: "candidate",
    allowedUse: "metadata_only",
    allowedForDimensions: ["animal_welfare"],
    updateCadence: "periodic",
    notes: "Regelverk, tilsyn og veiledning om dyrevelferd.",
    createdAt: TS,
    updatedAt: TS,
  },
  // ---- Nye reelle approved-kilder (menneskelig review 2026-06-10) ----
  {
    id: "src-poore-nemecek-2018",
    title: "Poore & Nemecek (2018) – Reducing food's environmental impacts",
    sourceType: "scientific_publication",
    publisher: "Science (AAAS)",
    url: "https://www.science.org/doi/10.1126/science.aaq0216",
    license:
      "Fagfellevurdert artikkel (Science 360:987–992, 2018; DOI 10.1126/science.aaq0216), åpent tilgjengelig. Numeriske LCA-faktatall brukes med eksplisitt kildehenvisning; faktaopplysninger er ikke opphavsrettsbeskyttet. Godkjent av repo-eier 2026-06-10.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["environment"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "static",
    notes:
      "Global LCA-sammenstilling (~38 000 gårder, 5 sentrale indikatorer). Krever kildehenvisning til artikkelen. Verdier transkriberes manuelt fra artikkel/datasett – ingen API/crawling.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-veterinaerinstituttet-fiskehelse",
    title: "Veterinærinstituttet – Fiskehelserapporten",  // siste utgave: 2025
    sourceType: "scientific_publication",
    publisher: "Veterinærinstituttet",
    url: "https://www.vetinst.no/rapporter-og-publikasjoner/rapporter/2025/fiskehelserapporten-2025",
    license:
      "Institusjonell overvåkingsrapport, åpent publisert. Faktatall (f.eks. dødelighet, velferdshendelser) gjengis med eksplisitt og sporbar kildehenvisning (rapport + årgang). Godkjent av repo-eier 2026-06-10.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["animal_welfare"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "periodic",
    notes:
      "Årlig fiskehelse-/velferdsrapport for norsk akvakultur (oppdrettsfisk). Sentral for den strenge fiskemodellen i welfare@1.0.0. Verdier transkriberes manuelt med presis sitering (rapport, årgang, side).",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-mattilsynet-opendata",
    title: "Mattilsynet – åpne data/API-er",
    sourceType: "database",
    publisher: "Mattilsynet",
    url: "https://www.mattilsynet.no/om-mattilsynet/apne-data",
    reliabilityTier: "high",
    approvalStatus: "candidate",
    allowedUse: "unknown",
    allowedForDimensions: ["animal_welfare"],
    retrievalMethodsAllowed: ["api"],
    updateCadence: "periodic",
    notes:
      "Repo-eier har gitt klarsignal til å bruke de ÅPNE (gratis) API-ene; eventuelle betalte API-er utsettes. Gjenstår før godkjenning: identifisere konkret åpent endepunkt og bekrefte lisensen (typisk NLOD/CC BY for norske offentlige data). Ingen live henting i v1.",
    createdAt: TS,
    updatedAt: TS,
  },
  // ---- TEST ONLY-fixtures (IKKE reelle kilder) ----
  {
    id: "src-test-approved",
    title: "TEST ONLY – Approved Source Fixture",
    sourceType: "other",
    license: "TEST-FIXTURE (ikke en reell lisens)",
    reliabilityTier: "unknown",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["nutrition"],
    updateCadence: "static",
    notes: "Test-fixture for å teste positiv publiserbarhet. IKKE en reell kilde.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-test-restricted",
    title: "TEST ONLY – Restricted Source Fixture",
    sourceType: "other",
    reliabilityTier: "unknown",
    approvalStatus: "restricted",
    allowedUse: "restricted",
    updateCadence: "unknown",
    notes: "Test-fixture for restricted-status. IKKE en reell kilde.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-test-rejected",
    title: "TEST ONLY – Rejected Source Fixture",
    sourceType: "other",
    reliabilityTier: "unknown",
    approvalStatus: "rejected",
    allowedUse: "unknown",
    updateCadence: "unknown",
    notes: "Test-fixture for rejected-status. IKKE en reell kilde.",
    createdAt: TS,
    updatedAt: TS,
  },
];

/**
 * Validerte kilderegister-oppføringer (domenemodell). Reelle approved-kilder: Matvaretabellen
 * (`nutrition`), Poore & Nemecek 2018 (`environment`) og Veterinærinstituttets Fiskehelserapport
 * (`animal_welfare`); øvrige reelle kilder er `candidate`.
 */
export const sourceRecords: SourceRecord[] = rawSourceRecords.map((raw) => SourceRecord.parse(raw));

/** Reelle, menneskelig godkjente kilder (id-er). Test-only-fixtures er holdt utenfor. */
export const APPROVED_REAL_SOURCE_IDS = [
  "src-matvaretabellen",
  "src-poore-nemecek-2018",
  "src-veterinaerinstituttet-fiskehelse",
] as const;

/**
 * Admin/dev-lagets vurderingsmetadata for en kilde. Dette er IKKE en domenemodell – det holder de
 * menneskelige review-feltene (geografi, lisensnotater, caveats, confidence, review-datoer) som
 * `SourceRecord` ikke bærer i v1. Knyttes til en `SourceRecord` via `sourceRecordId`.
 */
export interface SourceAssessment {
  sourceRecordId: string;
  /** Hvor kilden er representativ (Norge/Norden/EU/globalt). */
  geographicRelevance: string;
  /**
   * Konseptuell egnethet per dimensjon (inkl. skiller som ikke finnes i `SourceDimension`, f.eks.
   * "density/conversion", "health_guidance"). For gate-logikk gjelder `SourceRecord.allowedForDimensions`.
   */
  relevantDimensions: string[];
  licenseNotes: string;
  copyrightNotes?: string;
  qualityNotes: string;
  caveats: string[];
  /** Tillit til selve vurderingen, i [0, 1]. */
  confidence: number;
  reviewedBy?: string;
  lastReviewedAt?: string;
  nextReviewDueAt?: string;
  /** Hvorfor kilden ikke er `approved` (for ikke-godkjente kilder). */
  whyNotApproved?: string;
  /** Hva som mangler før eventuell godkjenning. */
  whatIsMissing?: string[];
  /** Fixture-only kilde som aldri skal vises som reell. */
  testOnly?: boolean;
  /** Repo-sti til et fyldigere kildevurderingsdossier, hvis det finnes. */
  reviewDoc?: string;
}

const PENDING_RIGHTS = "Lisens/bruksrett er ikke vurdert ennå (kandidat).";
const RIGHTS_CHECKLIST = [
  "Vurder lisens/bruksrett og dokumentér den",
  "Sett konkret allowedUse (full kun der reproduksjon er tillatt)",
  "Vurder egnethet per dimensjon",
  "Sett reviewer, review-dato og neste revurdering",
];

export const sourceAssessments: SourceAssessment[] = [
  {
    sourceRecordId: "src-matvaretabellen",
    geographicRelevance: "Norge",
    relevantDimensions: ["nutrition"],
    licenseNotes:
      "Bruk tillatt med kildeangivelse; mellomlagring tillatt (vurdert ut fra matvaretabellen.no/api). Godkjent av repo-eier 2026-06-08.",
    qualityNotes: "Offisiell norsk næringsdatabase; høy faglig kvalitet.",
    caveats: [
      "API-et er ikke eksplisitt versjonert.",
      "Data oppdateres årlig.",
      "Matvaretabellen skal oppgis som kilde ved bruk.",
      "Snapshot/hentetidspunkt/hash må lagres ved senere import.",
      "Mapping fra Matvaretabellen-matvarer til egne Ingredient-id-er må reviewes.",
      "Næringsdata er inputdata, ikke direkte helseskår.",
      "Godkjenningen gjelder bare nutrition.",
    ],
    confidence: 0.9,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: TS,
    nextReviewDueAt: "2026-12-01",
    reviewDoc: "docs/source-policy/reviews/matvaretabellen.md",
  },
  {
    sourceRecordId: "src-helsedir-kostrad",
    geographicRelevance: "Norge",
    relevantDimensions: ["health_guidance", "scoring_methodology"],
    licenseNotes: "Offentlig myndighetskilde; bruksvilkår må verifiseres.",
    qualityNotes: "Nasjonale faglige råd; egnet som normativt/metodisk grunnlag.",
    caveats: [
      "Ikke rå ingrediensdata.",
      "Bør ikke brukes som direkte næringskilde.",
    ],
    confidence: 0.5,
    reviewedBy: "Triage (foreløpig)",
    lastReviewedAt: TS,
    nextReviewDueAt: "2026-12-01",
    whyNotApproved: PENDING_RIGHTS,
    whatIsMissing: RIGHTS_CHECKLIST,
  },
  {
    sourceRecordId: "src-nnr-2023",
    geographicRelevance: "Norden/Baltikum",
    relevantDimensions: ["health_guidance", "environment_guidance", "scoring_methodology"],
    licenseNotes: "Bruksvilkår for gjengivelse må verifiseres.",
    qualityNotes: "Bredt kunnskapsgrunnlag for nordiske kostråd (helse + miljø).",
    caveats: ["Egnet for metodikk og terskler, ikke nødvendigvis direkte ingrediensverdier."],
    confidence: 0.5,
    reviewedBy: "Triage (foreløpig)",
    lastReviewedAt: TS,
    nextReviewDueAt: "2026-12-01",
    whyNotApproved: PENDING_RIGHTS,
    whatIsMissing: RIGHTS_CHECKLIST,
  },
  {
    sourceRecordId: "src-klima-kostrad",
    geographicRelevance: "Norge",
    relevantDimensions: ["environment_guidance"],
    licenseNotes: "Offentlig myndighetskilde; bruksvilkår må verifiseres.",
    qualityNotes: "Norsk miljøveiledning innen kostrådene.",
    caveats: ["Kvalitativ/semikvantitativ kilde; ikke full LCA-tabell per ingrediens."],
    confidence: 0.45,
    reviewedBy: "Triage (foreløpig)",
    lastReviewedAt: TS,
    nextReviewDueAt: "2026-12-01",
    whyNotApproved: PENDING_RIGHTS,
    whatIsMissing: RIGHTS_CHECKLIST,
  },
  {
    sourceRecordId: "src-agribalyse",
    geographicRelevance: "Frankrike/EU (import-proxy)",
    relevantDimensions: ["environment"],
    licenseNotes: "Offentlig database; lisens/bruksvilkår må verifiseres.",
    qualityNotes: "Etablert LCA-database med flere miljøindikatorer.",
    caveats: [
      "Fransk marked; norske produksjons-, transport- og importforhold må vurderes separat.",
    ],
    confidence: 0.4,
    reviewedBy: "Triage (foreløpig)",
    lastReviewedAt: TS,
    nextReviewDueAt: "2026-12-01",
    whyNotApproved: PENDING_RIGHTS,
    whatIsMissing: [...RIGHTS_CHECKLIST, "Vurder geografisk overførbarhet til norske forhold"],
  },
  {
    sourceRecordId: "src-ssb",
    geographicRelevance: "Norge",
    relevantDimensions: ["price"],
    licenseNotes: "CC BY 4.0 (åpen) – krever kildeangivelse. Lisensen tillater trolig full bruk; må bekreftes formelt.",
    qualityNotes: "Offisiell statistikk; høy pålitelighet for prisnivå/makro.",
    caveats: [
      "Gir trolig ikke presise butikkpriser per ingrediens; mer egnet som prisnivå-/inflasjonskilde.",
    ],
    confidence: 0.6,
    reviewedBy: "Triage (foreløpig)",
    lastReviewedAt: TS,
    nextReviewDueAt: "2026-12-01",
    whyNotApproved:
      "Lisens (CC BY 4.0) ser tillatende ut, men formell godkjenning og egnethetsvurdering gjenstår.",
    whatIsMissing: [
      "Bekreft at CC BY 4.0 dekker planlagt bruk",
      "Vurder om prisnivådata er egnet per ingrediens",
      "Sett reviewer, review-dato og neste revurdering",
    ],
  },
  {
    sourceRecordId: "src-mattilsynet-dyrevelferd",
    geographicRelevance: "Norge",
    relevantDimensions: ["welfare"],
    licenseNotes: "Offentlig myndighetskilde; bruksvilkår må verifiseres.",
    qualityNotes: "Regelverk, tilsyn og veiledning om dyrevelferd.",
    caveats: [
      "Gir ikke direkte ingrediensskår; må oversettes til eksplisitte velferdskriterier før scoring.",
    ],
    confidence: 0.45,
    reviewedBy: "Triage (foreløpig)",
    lastReviewedAt: TS,
    nextReviewDueAt: "2026-12-01",
    whyNotApproved: PENDING_RIGHTS,
    whatIsMissing: RIGHTS_CHECKLIST,
  },
  {
    sourceRecordId: "src-poore-nemecek-2018",
    geographicRelevance: "Globalt (produsentvariasjon; norske forhold må vurderes per vare)",
    relevantDimensions: ["environment"],
    licenseNotes:
      "Fagfellevurdert, åpent tilgjengelig artikkel; faktatall brukes med kildehenvisning. Godkjent av repo-eier 2026-06-10.",
    qualityNotes: "Metodisk transparent global LCA-sammenstilling; mye brukt referanse.",
    caveats: [
      "Globale snitt med stor produsentvariasjon; norsk kontekst (produksjon/transport/sesong) må vurderes separat.",
      "Verdier transkriberes manuelt med kildehenvisning – ingen API/crawling.",
      "Krever attribution til artikkelen i brukerrettet tekst.",
    ],
    confidence: 0.8,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-10T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    reviewDoc: "docs/source-policy/reviews/poore-nemecek-2018.md",
  },
  {
    sourceRecordId: "src-veterinaerinstituttet-fiskehelse",
    geographicRelevance: "Norge (oppdrettsfisk)",
    relevantDimensions: ["welfare"],
    licenseNotes:
      "Åpent publisert institusjonell rapport; faktatall gjengis med sporbar sitering (rapport + årgang). Godkjent av repo-eier 2026-06-10.",
    qualityNotes: "Autoritativ norsk fiskehelse-/velferdsovervåking; høy faglig kvalitet.",
    caveats: [
      "Verdier transkriberes manuelt med presis sitering (rapport, årgang, side).",
      "Aggregerte nasjonale tall; må oversettes til artsspesifikke velferdskriterier (wq_*) før scoring.",
    ],
    confidence: 0.8,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-10T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    reviewDoc: "docs/source-policy/reviews/veterinaerinstituttet-fiskehelse.md",
  },
  {
    sourceRecordId: "src-mattilsynet-opendata",
    geographicRelevance: "Norge",
    relevantDimensions: ["welfare"],
    licenseNotes:
      "Repo-eier har godkjent bruk av de åpne API-ene; konkret endepunkt og lisens (NLOD/CC BY?) må bekreftes ved import. Betalte API-er utsatt.",
    qualityNotes: "Offentlige tilsyns-/overvåkingsdata; potensielt sterkt velferdsgrunnlag.",
    caveats: [
      "Krever en live, kontrollert henting som ikke gjøres i v1.",
      "Eksakt åpent endepunkt og dets lisens må fastslås før godkjenning.",
    ],
    confidence: 0.5,
    reviewedBy: "Repo-eier (klarsignal til åpne API-er)",
    lastReviewedAt: "2026-06-10T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    whyNotApproved:
      "Åpne data er klarert i prinsippet, men konkret endepunkt + lisens er ikke fastslått (ingen live henting i v1).",
    whatIsMissing: [
      "Identifiser konkret åpent Mattilsynet-endepunkt (gratis)",
      "Bekreft lisensen for det endepunktet (typisk NLOD/CC BY)",
      "Sett allowedUse og godkjenn etter kontrollert prøvehenting",
    ],
  },
  {
    sourceRecordId: "src-test-approved",
    geographicRelevance: "—",
    relevantDimensions: ["nutrition (test)"],
    licenseNotes: "Test-fixture – ikke en reell lisens.",
    qualityNotes: "Finnes kun for å teste positiv publiserbarhet i gaten.",
    caveats: ["IKKE en reell kilde. Skal aldri vises som reell eller brukes til reelle data."],
    confidence: 0,
    testOnly: true,
  },
  {
    sourceRecordId: "src-test-restricted",
    geographicRelevance: "—",
    relevantDimensions: [],
    licenseNotes: "Test-fixture.",
    qualityNotes: "Finnes kun for å teste at restricted-kilder ikke blir publiserbare.",
    caveats: ["IKKE en reell kilde."],
    confidence: 0,
    whyNotApproved: "Restricted (test): begrenset bruk.",
    testOnly: true,
  },
  {
    sourceRecordId: "src-test-rejected",
    geographicRelevance: "—",
    relevantDimensions: [],
    licenseNotes: "Test-fixture.",
    qualityNotes: "Finnes kun for å teste at rejected-kilder ikke blir publiserbare.",
    caveats: ["IKKE en reell kilde."],
    confidence: 0,
    whyNotApproved: "Rejected (test): forkastet.",
    testOnly: true,
  },
];

/** En kilde med tilhørende vurdering, for admin-visning. */
export interface AssessedSource {
  record: SourceRecord;
  assessment: SourceAssessment;
}

/** Slår sammen hver kilde med sin vurdering. Kaster om en kilde mangler vurdering (konsistenskrav). */
export const assessedSources: AssessedSource[] = sourceRecords.map((record) => {
  const assessment = sourceAssessments.find((a) => a.sourceRecordId === record.id);
  if (assessment === undefined) {
    throw new Error(`Mangler vurdering (SourceAssessment) for kilde ${record.id}`);
  }
  return { record, assessment };
});

/**
 * Kan kilden brukes til vanlig PUBLISERBAR bruk (reprodusere verdier i skår/faktapanel)? Krever
 * `approved` + `allowedUse = full`. Speiler gatens kildekrav (uten dimensjonssjekk). Brukes til å
 * vise tydelig advarsel i admin-visningen.
 */
export function isApprovedForFullUse(record: SourceRecord): boolean {
  return record.approvalStatus === "approved" && record.allowedUse === "full";
}
