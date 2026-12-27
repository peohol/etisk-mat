import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CaveatBox, Chip, Icon, NutritionPanel, ScoreRow } from "@etisk-mat/ui";
import type { Score } from "@etisk-mat/domain";
import { RecipeCard } from "@/components/RecipeCard";

/* Oppdiktet tekst som er vanskelig å sette pent: lange ord, korte titler, brøker, enheter og alle de norske
 * tegnene. Appens egne komponenter, så skriftene prøves på det samme som ellers. */

export const metadata: Metadata = {
  title: "Vanskelig tekst – Etisk mat",
  robots: { index: false, follow: false },
};

const score = (dimension: Score["dimension"], value: number, confidence: number): Score => ({
  subjectType: "recipe",
  subjectId: "eksempel",
  dimension,
  basis: "unspecified",
  value,
  confidence,
  formulaVersion: "eksempel",
  dataVersion: "eksempel",
  isExampleData: true,
  computedAt: "2026-12-27T00:00:00.000Z",
  explanation: { summary: "Eksempel.", factors: [], evidenceIds: [], caveats: [] },
});

const SCORES = [score("health", 78, 0.85), score("environment", 41, 0.6), score("ethics", 62, 0.3)];

const CARDS = [
  { title: "Rømmegrøt", description: "Mild og tykk, med smør på toppen." },
  {
    title: "Ovnsbakt blomkål med sprøstekte kikerter, ristede pekannøtter og sitronyoghurt",
    description:
      "Blåbær, tyttebær og multer på toppen. Passer også godt til grovt surdeigsbrød fra i går.",
  },
  {
    title: "Fullkornspannekaker med jordbærsyltetøy à la mormor",
    description: "Særlig gode når røren får svelle i kjøleskapet over natten.",
  },
];

const INGREDIENTS: readonly (readonly [quantity: string, unit: string, name: string])[] = [
  ["1 200", "g", "blomkål, delt i små buketter"],
  ["2,5", "dl", "gresk yoghurt, 10 % fett"],
  ["½", "stk", "sitron, saft og finrevet skall"],
  ["1 ¾", "ss", "kaldpresset rapsolje"],
  ["0,25", "ts", "røkt paprika"],
  ["10–12", "stk", "ferske salvieblader"],
  ["", "", "nykvernet pepper, etter smak"],
];

const STEPS = [
  "Sett ovnen på 220 °C varmluft.",
  "Vend blomkålen i 1 ½ ss olje, ½ ts salt og røkt paprika. Fordel bukettene på et stekebrett uten at de ligger oppå hverandre, og stek dem midt i ovnen i 25–30 minutter, til de er gylne og møre.",
  "Rør sammen yoghurt, sitronsaft og 1–2 ss kaldt vann. Smak til.",
];

const NUTRITION = [
  { label: "Energi", value: "2 130 kJ (510 kcal)", percent: "25 %" },
  { label: "Fett", value: "18 g", percent: "26 %" },
  { label: "hvorav mettede fettsyrer", value: "3,4 g", percent: "17 %", indent: true },
  { label: "Vitamin B12", value: "0,85 µg", percent: "21 %" },
];

export default function HardTextPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <h1 className="emd-h1">Ærlig, sjøgrønn og blåbærsøt høstmiddag på 1-2-3</h1>
        <p className="em-muted" style={{ fontSize: 15, lineHeight: 1.5, maxWidth: 640 }}>
          Alt på denne siden er oppdiktet, og er bare til for å prøve skriftene på lange ord, små
          størrelser, brøker og enheter: Æ Ø Å æ ø å é ê ò ü «» – … ¼ ½ ¾ × °C 0123456789.
        </p>
      </div>
      <div className="emd-cards" style={{ marginBottom: 34 }}>
        {CARDS.map(({ title, description }) => (
          <RecipeCard
            key={title}
            href="/typografiverksted/prove"
            title={title}
            description={description}
            meta={[
              { icon: "clock", label: "1 t 45 min" },
              { icon: "price", label: "ca. 59 kr (45–67 kr) per porsjon" },
            ]}
            chips={[{ kind: "neutral", icon: "leaf", label: "Vegetarisk" }]}
            scores={SCORES}
            rating={{ average: 4.3, count: 12 }}
          />
        ))}
      </div>
      <div className="emd-detail">
        <div className="emd-detail__main">
          <section className="emd-section">
            <h2 className="em-display">Ingredienser</h2>
            <div className="em-card em-card--pad">
              <h3 className="em-ingsection">Blomkål og kikerter</h3>
              {INGREDIENTS.map(([quantity, unit, name]) => (
                <div className="em-ingline" key={name}>
                  <span className="em-ingline__q em-mono">{quantity}</span>
                  {unit ? <span className="em-ingline__unit em-mono">{unit}</span> : null}
                  <span className="em-ingline__n">{name}</span>
                </div>
              ))}
            </div>
          </section>
          <section className="emd-section">
            <h2 className="em-display">Fremgangsmåte</h2>
            <div className="em-card em-card--pad">
              {STEPS.map((step, index) => (
                <div className="em-step" key={step}>
                  <span className="em-step__n em-mono">{index + 1}</span>
                  <span className="em-step__t">{step}</span>
                </div>
              ))}
            </div>
          </section>
          <section className="emd-cook__stepcard">
            <p className="emd-cook__steptext em-display">{STEPS[1]}</p>
            <p className="emd-cook__meta">
              <Icon name="utensils" size={16} /> Utstyr: stekebrett, bakepapir, målebeger
            </p>
            <p className="emd-cook__cue">
              <Icon name="info" size={14} /> Tegn på at det er klart: gylne kanter, og en kniv går
              lett gjennom stilken
            </p>
            <button type="button" className="emd-cook__timerbtn">
              <Icon name="clock" size={15} mono /> Start timer (25:00)
            </button>
          </section>
        </div>
        <aside className="emd-detail__rail">
          <section className="emd-section">
            <h2 className="em-display">Vurderinger</h2>
            <div className="em-card em-card--pad" style={{ display: "grid", gap: 16 }}>
              {SCORES.map((item) => (
                <ScoreRow key={item.dimension} dimension={item.dimension} score={item} />
              ))}
              <ScoreRow dimension="welfare" score={undefined} />
            </div>
          </section>
          <section className="emd-section">
            <h2 className="em-display">Næring per porsjon</h2>
            <div className="em-card em-card--pad">
              <NutritionPanel rows={NUTRITION} />
            </div>
          </section>
          <CaveatBox icon="info" title="Foreløpig. ">
            Vi mangler tall for røkt paprika og salvie, så summen er litt for lav.
          </CaveatBox>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="em-btn em-btn--primary">
              Start veiledning
            </button>
            <button type="button" className="em-btn em-btn--ghost em-btn--sm">
              Legg i handlelista
            </button>
            <button type="button" className="em-filterchip" aria-pressed="true">
              Frokost og lunsj <span className="count">12</span>
            </button>
            <Chip kind="danger">Melk</Chip>
            <Chip kind="data">Matvaretabellen 2026</Chip>
          </div>
        </aside>
      </div>
    </div>
  );
}
