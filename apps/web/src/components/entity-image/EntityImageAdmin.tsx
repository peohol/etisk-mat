"use client";

import { useRef, useState } from "react";
import { CaveatBox, Icon } from "@etisk-mat/ui";
import { centerCropRect, scaledTargetSize } from "@/lib/image-format";
import { useActionLoading } from "@/components/NavigationLoader";
import { removeEntityImage, saveEntityImage } from "./actions";

/* Admin-modul for å legge inn/bytte/fjerne bildet til en oppskrift eller ingrediens (ADR 0150).
   EMBEDDES på selve den offentlige siden (samme mønster som «fyll hull»-modulen): admin ser siden
   slik brukerne ser den, og ordner bildet der det vises. Vises kun for admin (kalleren gater).

   Alt teknisk skjer automatisk: valgt bilde beskjæres til 3:2 fra midten og nedskaleres til maks
   1536×1024 i nettleseren (canvas → JPEG), så admin kan velge et hvilket som helst bilde fra
   maskinen uten å tenke på format eller størrelse. */

interface PickedImage {
  blob: Blob;
  width: number;
  height: number;
  previewUrl: string;
}

async function processImageFile(file: File): Promise<PickedImage | { error: string }> {
  try {
    const bitmap = await createImageBitmap(file);
    const crop = centerCropRect(bitmap.width, bitmap.height);
    const target = scaledTargetSize(crop.width, crop.height);
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return { error: "Nettleseren din støtter ikke bildebehandlingen. Prøv en annen nettleser." };
    }
    context.drawImage(
      bitmap,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      target.width,
      target.height,
    );
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    if (!blob) {
      return { error: "Klarte ikke å behandle bildet. Prøv et annet bilde." };
    }
    return {
      blob,
      width: target.width,
      height: target.height,
      previewUrl: URL.createObjectURL(blob),
    };
  } catch {
    return {
      error: "Klarte ikke å lese bildefilen. Prøv et vanlig bildeformat (JPEG, PNG eller WebP).",
    };
  }
}

export function EntityImageAdmin({
  entityType,
  entityId,
  slug,
  entityName,
  hasImage,
}: {
  entityType: "recipe" | "ingredient";
  entityId: string;
  slug: string;
  entityName: string;
  hasImage: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<PickedImage | null>(null);
  const [altText, setAltText] = useState("");
  const [pending, setPending] = useState(false);
  // Vis den delte lasteindikatoren mens bildet behandles og lagres/fjernes.
  useActionLoading(pending);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const resetPicked = () => {
    if (picked) URL.revokeObjectURL(picked.previewUrl);
    setPicked(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const onFileChosen = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setSaved(null);
    setPending(true);
    const result = await processImageFile(file);
    setPending(false);
    if ("error" in result) {
      setError(result.error);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    if (picked) URL.revokeObjectURL(picked.previewUrl);
    setPicked(result);
  };

  const onSave = async () => {
    if (!picked) return;
    setPending(true);
    setError(null);
    const formData = new FormData();
    formData.set("entityType", entityType);
    formData.set("entityId", entityId);
    formData.set("slug", slug);
    formData.set("altText", altText.trim());
    formData.set("width", String(picked.width));
    formData.set("height", String(picked.height));
    formData.set("file", new File([picked.blob], "bilde.jpg", { type: "image/jpeg" }));
    const result = await saveEntityImage(formData);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    resetPicked();
    setAltText("");
    setSaved("Bildet er lagret og vises nå på siden.");
  };

  const onRemove = async () => {
    if (!window.confirm(`Vil du fjerne bildet av «${entityName}»?`)) return;
    setPending(true);
    setError(null);
    setSaved(null);
    const result = await removeEntityImage({ entityType, entityId, slug });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSaved("Bildet er fjernet.");
  };

  return (
    <div
      style={{
        marginTop: 14,
        padding: "12px 14px",
        border: "1px dashed var(--em-line)",
        borderRadius: "var(--em-r)",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        maxWidth: 760,
      }}
    >
      <div className="em-eyebrow" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        <Icon name="camera" size={15} /> Bilde
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(event) => void onFileChosen(event.target.files?.[0])}
      />

      {picked ? (
        <>
          {/* Forhåndsvisning av det FERDIG beskårne bildet – det admin ser er det som lagres. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={picked.previewUrl}
            alt="Forhåndsvisning av det nye bildet"
            style={{ width: "100%", maxWidth: 420, borderRadius: "var(--em-r)", display: "block" }}
          />
          <p className="em-faint" style={{ fontSize: 12.5, margin: 0 }}>
            Bildet er automatisk tilpasset formatet som brukes på alle sidene. Slik vil det se ut.
          </p>
          <input
            type="text"
            value={altText}
            onChange={(event) => setAltText(event.target.value)}
            maxLength={200}
            placeholder="Kort beskrivelse av bildet (valgfritt – leses opp for blinde og svaksynte)"
            className="em-input"
          />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="em-btn em-btn--primary em-btn--sm"
              disabled={pending}
              onClick={() => void onSave()}
            >
              {pending ? "Lagrer …" : "Bruk dette bildet"}
            </button>
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              disabled={pending}
              onClick={resetPicked}
            >
              Avbryt
            </button>
          </div>
        </>
      ) : (
        <>
          {!hasImage ? (
            <p style={{ fontSize: 13.5, margin: 0 }}>
              {entityType === "recipe" ? "Oppskriften" : "Ingrediensen"} har ikke noe bilde ennå.
              Last opp et bilde nå.
            </p>
          ) : null}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="em-btn em-btn--primary em-btn--sm"
              disabled={pending}
              onClick={() => fileInputRef.current?.click()}
            >
              {pending ? "Leser bildet …" : hasImage ? "Bytt bilde …" : "Velg bilde …"}
            </button>
            {hasImage ? (
              <button
                type="button"
                className="em-btn em-btn--ghost em-btn--sm"
                disabled={pending}
                style={{ color: "#9a3b2e" }}
                onClick={() => void onRemove()}
              >
                Fjern bilde
              </button>
            ) : null}
          </div>
        </>
      )}

      {saved ? (
        <span
          className="em-chip"
          style={{
            alignSelf: "flex-start",
            background: "var(--em-data-bg, #eef2ff)",
            color: "var(--em-data-ink, #3730a3)",
          }}
        >
          {saved}
        </span>
      ) : null}
      {error ? <CaveatBox warn>{error}</CaveatBox> : null}
    </div>
  );
}
