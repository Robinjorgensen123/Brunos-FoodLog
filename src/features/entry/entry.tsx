import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type SubmitEvent,
} from "react";
import type { LogEntry, LogType } from "../../interface/interface";
import { supabase } from "../../lib/supabase";
import { prepareImageForUpload } from "../../lib/prepareImageForUpload";
import {
  findPotentialPatterns,
  isDigestiveIssue,
} from "./analyzePatterns";
import { dogLogSelection, useDogLogs } from "./useDogLogs";
import "./entry.css";

interface EntryProps {
  dogId: string;
}

interface LogDay {
  dateKey: string;
  logs: LogEntry[];
}

interface SavedProduct {
  key: string;
  eventType: "meal" | "treat";
  brand: string | null;
  name: string;
  photoPath: string | null;
  amount: number | null;
  amountUnit: string | null;
}

const logTypes: { value: LogType; label: string }[] = [
  { value: "meal", label: "Måltid" },
  { value: "treat", label: "Godis eller ben" },
  { value: "stool", label: "Bajs" },
  { value: "ingestion", label: "Hittat och ätit ute" },
  { value: "behavior", label: "Beteende" },
  { value: "symptom", label: "Magbesvär" },
];

const stoolConsistencyOptions = [
  "Normal",
  "Lös",
  "Vattnig",
  "Fast",
  "Hård",
  "Slem",
  "Annat",
];

const stoolColorOptions = [
  "Brun",
  "Ljusbrun",
  "Gul",
  "Grön",
  "Svart",
  "Röd",
  "Grå",
  "Annat",
];

const pageStartedAt = Date.now();

export const Entry = ({ dogId }: EntryProps) => {
  const { logs, setLogs, isLoading, loadError, retry } = useDogLogs(dogId, null);
  const [selectedType, setSelectedType] = useState<LogType>("meal");
  const [eventAt, setEventAt] = useState(toLocalDateTime(new Date()));
  const [maxEventAt, setMaxEventAt] = useState(() =>
    toLocalDateTime(new Date()),
  );
  const [selectedLogDate, setSelectedLogDate] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [quickFillProduct, setQuickFillProduct] =
    useState<SavedProduct | null>(null);
  const [deletingLogId, setDeletingLogId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const updateMaxEventAt = () => setMaxEventAt(toLocalDateTime(new Date()));
    const intervalId = window.setInterval(updateMaxEventAt, 30_000);

    return () => window.clearInterval(intervalId);
  }, []);

  const logDays = useMemo(() => groupLogsByDate(logs), [logs]);
  const savedProducts = useMemo(() => getSavedProducts(logs), [logs]);
  const selectedLogDay = logDays.find(
    (day) => day.dateKey === selectedLogDate,
  );
  const quickFillForSelectedType =
    quickFillProduct?.eventType === selectedType ? quickFillProduct : null;
  const latestMeal = logs.find((log) => log.event_type === "meal");
  const latestTreat = logs.find((log) => log.event_type === "treat");
  const recentLogs = useMemo(
    () =>
      logs.filter(
        (log) =>
          new Date(log.event_at).getTime() >=
          pageStartedAt - 365 * 24 * 60 * 60 * 1000,
      ),
    [logs],
  );
  const digestiveIssues = useMemo(
    () => recentLogs.filter(isDigestiveIssue),
    [recentLogs],
  );
  const automaticSignals = useMemo(
    () =>
      findPotentialPatterns(recentLogs, digestiveIssues)
        .filter((pattern) => pattern.hasSignal)
        .slice(0, 3),
    [recentLogs, digestiveIssues],
  );

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaveError(null);

    const form = event.currentTarget;
    const formData = new FormData(form);
    const parsedDate = new Date(eventAt);
    if (!eventAt || Number.isNaN(parsedDate.getTime())) {
      setSaveError("Ange ett giltigt datum och klockslag.");
      return;
    }

    const amountValue = formData.get("amount");
    const amount =
      amountValue && String(amountValue).trim()
        ? Number(amountValue)
        : null;
    if (
      (selectedType === "meal" || selectedType === "treat") &&
      (amount === null || !Number.isFinite(amount) || amount <= 0)
    ) {
      setSaveError("Ange en mängd som är större än noll.");
      return;
    }

    const value = (name: string) => {
      const field = formData.get(name);
      return typeof field === "string" && field.trim() ? field.trim() : null;
    };
    const severityValue =
      selectedType === "symptom" ? value("symptom_severity") : null;
    const symptomSeverity = severityValue ? Number(severityValue) : null;
    const isProductEvent =
      selectedType === "meal" || selectedType === "treat";
    const productName = isProductEvent
      ? value(selectedType === "meal" ? "food_name" : "description")
      : null;
    const productBrand = isProductEvent ? value("product_brand") : null;
    const photoField = formData.get("product_photo");
    const productPhoto =
      photoField instanceof File && photoField.size > 0 ? photoField : null;

    const newLog = {
      dog_id: dogId,
      event_type: selectedType,
      event_at: parsedDate.toISOString(),
      food_name: selectedType === "meal" ? productName : null,
      product_brand: isProductEvent ? productBrand : null,
      amount:
        selectedType === "meal" || selectedType === "treat" ? amount : null,
      amount_unit:
        selectedType === "meal" || selectedType === "treat"
          ? value("amount_unit")
          : null,
      accessories: selectedType === "meal" ? value("accessories") : null,
      stool_consistency:
        selectedType === "stool" ? value("stool_consistency") : null,
      stool_color: selectedType === "stool" ? value("stool_color") : null,
      symptom_severity: symptomSeverity,
      description:
        selectedType === "treat"
          ? productName
          : selectedType === "ingestion" ||
        selectedType === "behavior" ||
        selectedType === "symptom"
            ? value("description")
            : null,
      notes: value("notes"),
    };

    setIsSaving(true);
    let uploadedProductPhotoPath: string | null = null;

    try {
      const savedProduct =
        productName && isProductEvent
          ? findSavedProduct(
              savedProducts,
              selectedType,
              productBrand,
              productName,
            )
          : null;
      let productPhotoPath = savedProduct?.photoPath ?? null;
      const uploadProductPhoto = productPhoto
        ? await prepareImageForUpload(productPhoto)
        : null;

      if (
        uploadProductPhoto &&
        !["image/jpeg", "image/png", "image/webp"].includes(
            uploadProductPhoto.type,
        )
      ) {
        throw new Error("Bilden måste vara JPG, PNG, WebP eller HEIC/HEIF.");
      }

      if (uploadProductPhoto && uploadProductPhoto.size > 5 * 1024 * 1024) {
        throw new Error("Förpackningsbilden får vara högst 5 MB.");
      }

      if (uploadProductPhoto) {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) {
          throw new Error(userError.message);
        }

        if (!user) {
          throw new Error("Du måste vara inloggad för att spara en bild.");
        }

        const extensionByType: Record<string, string> = {
          "image/jpeg": "jpg",
          "image/png": "png",
          "image/webp": "webp",
        };
        const imagePath = `${user.id}/${crypto.randomUUID()}.${extensionByType[uploadProductPhoto.type]}`;
        const { error: uploadError } = await supabase.storage
          .from("dog-photos")
          .upload(imagePath, uploadProductPhoto, {
            cacheControl: "3600",
            contentType: uploadProductPhoto.type,
            upsert: false,
          });

        if (uploadError) {
          throw new Error(uploadError.message);
        }

        uploadedProductPhotoPath = imagePath;
        productPhotoPath = imagePath;
      }

      const { data, error } = await supabase
        .from("dog_logs")
        .insert({ ...newLog, product_photo_path: productPhotoPath })
        .select(dogLogSelection)
        .single();

      if (error) {
        throw new Error(error.message);
      }

      uploadedProductPhotoPath = null;
      setLogs((currentLogs) =>
        [data, ...currentLogs].sort(
          (first, second) =>
            new Date(second.event_at).getTime() -
            new Date(first.event_at).getTime(),
        ),
      );
      setQuickFillProduct(null);
      form.reset();
      setFormKey((key) => key + 1);
      setEventAt(toLocalDateTime(new Date()));
    } catch (error: unknown) {
      let message =
        error instanceof Error ? error.message : "Kunde inte spara händelsen.";

      if (uploadedProductPhotoPath) {
        try {
          const { error: cleanupError } = await supabase.storage
            .from("dog-photos")
            .remove([uploadedProductPhotoPath]);

          if (cleanupError) {
            message += ` Bilden kunde inte städas bort: ${cleanupError.message}`;
          }
        } catch (cleanupError: unknown) {
          message += ` Bilden kunde inte städas bort: ${
            cleanupError instanceof Error
              ? cleanupError.message
              : "okänt fel"
          }`;
        }
      }

      setSaveError(message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickFill = (product: SavedProduct) => {
    setSaveError(null);
    setQuickFillProduct(product);
    setFormKey((key) => key + 1);
  };

  const handleDeleteLog = async (log: LogEntry) => {
    const confirmed = window.confirm(
      `Ta bort loggen från ${new Date(log.event_at).toLocaleString("sv-SE")}?\n\n${getLogLabel(log)}\n\nDet går inte att ångra.`,
    );
    if (!confirmed) return;

    setDeleteError(null);
    setDeletingLogId(log.id);
    setLogs((currentLogs) =>
      currentLogs.filter((currentLog) => currentLog.id !== log.id),
    );

    try {
      const { error } = await supabase
        .from("dog_logs")
        .delete()
        .eq("id", log.id)
        .eq("dog_id", dogId)
        .select("id")
        .single();

      if (error) {
        if (error.code === "42501") {
          throw new Error(
            "Raderingsbehörighet saknas. Kör den senaste Supabase-migreringen.",
          );
        }
        throw new Error(error.message);
      }
    } catch (error: unknown) {
      setLogs((currentLogs) => {
        if (currentLogs.some((currentLog) => currentLog.id === log.id)) {
          return currentLogs;
        }

        return [...currentLogs, log].sort(
          (first, second) =>
            new Date(second.event_at).getTime() -
            new Date(first.event_at).getTime(),
        );
      });
      setDeleteError(
        error instanceof Error ? error.message : "Kunde inte ta bort loggen.",
      );
    } finally {
      setDeletingLogId(null);
    }
  };

  return (
    <div className="entry">
      {digestiveIssues.length > 0 && (
        <aside
          className="entry-auto-alert"
          role="status"
          aria-live="polite"
        >
          {automaticSignals.length > 0 ? (
            <>
              <strong>Automatiskt flaggat: möjliga samband</strong>
              <ul>
                {automaticSignals.map((pattern) => (
                  <li key={pattern.key}>
                    {pattern.label} ({pattern.type}) följdes av magbesvär{" "}
                    {pattern.followed}/{pattern.occurrences} gånger.{" "}
                    {pattern.comparisonOccurrences >= 3
                      ? `Efter andra loggar av samma typ var det ${pattern.comparisonFollowed}/${pattern.comparisonOccurrences} gånger (${pattern.comparisonRate}%).`
                      : "Jämförelsegruppen är ännu för liten för en säkrare bedömning."}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <strong>Magbesvär eller avvikande avföring loggad</strong>
              <span>
                Samband visas automatiskt när det finns tillräckligt många
                upprepade loggar att jämföra.
              </span>
            </>
          )}
        </aside>
      )}

      <section className="entry-panel" aria-labelledby="new-entry-heading">
        <p className="entry-eyebrow">Dagbok · tiden är ifylld automatiskt</p>
        <h2 id="new-entry-heading">Snabbregistrering</h2>
        <p className="entry-form-hint">
          Senaste mat och godis fylls i som förslag – kontrollera uppgifterna.
        </p>
        <div className="entry-type-picker" role="group" aria-label="Välj händelse">
          {logTypes.map((type) => (
            <button
              key={type.value}
              type="button"
              aria-pressed={selectedType === type.value}
              className={selectedType === type.value ? "is-selected" : ""}
              onClick={() => {
                if (selectedType !== type.value) {
                  setSelectedType(type.value);
                  setQuickFillProduct(null);
                }
                setSaveError(null);
              }}
            >
              {type.label}
            </button>
          ))}
        </div>
        <form key={formKey} className="entry-form" onSubmit={handleSubmit}>
          {(selectedType === "meal" || selectedType === "treat") &&
            savedProducts.some(
              (product) => product.eventType === selectedType,
            ) && (
              <section
                className="entry-quick-save"
                aria-label="Fyll i från tidigare produkter"
              >
                <p className="entry-quick-save-label">
                  Välj en tidigare{" "}
                  {selectedType === "meal" ? "måltid" : "godis"} för att fylla
                  i formuläret
                </p>
                <div className="entry-quick-save-buttons">
                  {savedProducts
                    .filter((product) => product.eventType === selectedType)
                    .map((product) => (
                      <button
                        key={product.key}
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleQuickFill(product)}
                      >
                        {product.brand ? `${product.brand} · ` : ""}
                        {product.name}
                        {product.amount
                          ? ` · ${product.amount} ${product.amountUnit ?? "g"}`
                          : ""}
                      </button>
                    ))}
                </div>
              </section>
            )}
          <label htmlFor="log-time">Datum och klockslag</label>
          <input
            id="log-time"
            name="event_at"
            type="datetime-local"
            max={maxEventAt}
            required
            value={eventAt}
            onChange={(event) => setEventAt(event.target.value)}
          />

          {selectedType === "meal" && (
            <>
              <ProductFields
                key={`${formKey}-${selectedType}`}
                eventType="meal"
                savedProducts={savedProducts}
                latestLog={latestMeal}
                initialProduct={quickFillForSelectedType}
              />
              <AmountFields
                defaultAmount={
                  quickFillForSelectedType
                    ? quickFillForSelectedType.amount
                    : latestMeal?.amount
                }
                defaultUnit={
                  quickFillForSelectedType
                    ? quickFillForSelectedType.amountUnit
                    : latestMeal?.amount_unit
                }
              />
              <label htmlFor="meal-accessories">
                Tillbehör, medicin eller tillskott (valfritt)
              </label>
              <input
                id="meal-accessories"
                name="accessories"
                type="text"
                maxLength={500}
                placeholder="Exempel: medicin eller laxolja"
                defaultValue={latestMeal?.accessories ?? ""}
              />
            </>
          )}

          {selectedType === "treat" && (
            <>
              <ProductFields
                key={`${formKey}-${selectedType}`}
                eventType="treat"
                savedProducts={savedProducts}
                latestLog={latestTreat}
                initialProduct={quickFillForSelectedType}
              />
              <AmountFields
                defaultAmount={
                  quickFillForSelectedType
                    ? quickFillForSelectedType.amount
                    : latestTreat?.amount
                }
                defaultUnit={
                  quickFillForSelectedType
                    ? quickFillForSelectedType.amountUnit
                    : latestTreat?.amount_unit
                }
              />
            </>
          )}

          {selectedType === "stool" && (
            <>
              <label htmlFor="stool-consistency">Konsistens</label>
              <select
                id="stool-consistency"
                name="stool_consistency"
                defaultValue=""
                required
              >
                <option value="" disabled>
                  Välj konsistens
                </option>
                {stoolConsistencyOptions.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
              <label htmlFor="stool-color">Färg</label>
              <select
                id="stool-color"
                name="stool_color"
                defaultValue=""
                required
              >
                <option value="" disabled>
                  Välj färg
                </option>
                {stoolColorOptions.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </>
          )}

          {selectedType === "ingestion" && (
            <>
              <label htmlFor="ingestion-description">
                Vad hittade och åt hunden?
              </label>
              <input
                id="ingestion-description"
                name="description"
                type="text"
                maxLength={500}
                placeholder="Exempel: matrester ute"
                required
              />
            </>
          )}

          {selectedType === "behavior" && (
            <>
              <label htmlFor="behavior-description">Beteende</label>
              <input
                id="behavior-description"
                name="description"
                type="text"
                maxLength={500}
                placeholder="Exempel: mycket sniffande, misstänkt löp"
                required
              />
            </>
          )}

          {selectedType === "symptom" && (
            <>
              <label htmlFor="symptom-description">Vilket magbesvär?</label>
              <select id="symptom-description" name="description" required>
                <option value="" disabled>
                  Välj magbesvär
                </option>
                <option>Kräkning</option>
                <option>Diarré</option>
                <option>Illamående</option>
                <option>Gasig / uppblåst</option>
                <option>Nedsatt aptit</option>
                <option>Ont i magen</option>
                <option>Annat</option>
              </select>
              <label htmlFor="symptom-severity">Styrka (valfritt)</label>
              <select
                id="symptom-severity"
                name="symptom_severity"
                defaultValue=""
              >
                <option value="">Ej angiven</option>
                <option value="1">1 – lindrig</option>
                <option value="2">2</option>
                <option value="3">3</option>
                <option value="4">4</option>
                <option value="5">5 – kraftig</option>
              </select>
            </>
          )}

          <label htmlFor="log-notes">Anteckning (valfritt)</label>
          <textarea id="log-notes" name="notes" rows={3} maxLength={1000} />

          {saveError && (
            <p className="entry-error" role="alert">
              Kunde inte spara: {saveError}
            </p>
          )}
          <button type="submit" disabled={isSaving}>
            {isSaving ? "Sparar..." : "Spara händelse"}
          </button>
        </form>
      </section>

      <section className="entry-panel" aria-labelledby="history-heading">
        <h2 id="history-heading">Logghistorik</h2>
        {isLoading ? (
          <p>Hämtar loggar...</p>
        ) : loadError ? (
          <div role="alert" className="entry-error">
            <p>Kunde inte hämta loggen: {loadError}</p>
            <button type="button" onClick={retry}>
              Försök igen
            </button>
          </div>
        ) : logDays.length ? (
          <div className="entry-history-layout">
            <div className="entry-date-list" role="group" aria-label="Välj datum">
              {logDays.map((day) => (
                <button
                  key={day.dateKey}
                  type="button"
                  aria-pressed={selectedLogDay?.dateKey === day.dateKey}
                  onClick={() => setSelectedLogDate(day.dateKey)}
                >
                  <span>{formatDateKey(day.dateKey)}</span>
                  <small>
                    {day.logs.length}{" "}
                    {day.logs.length === 1 ? "logg" : "loggar"}
                  </small>
                </button>
              ))}
            </div>
            {selectedLogDay && (
              <article className="entry-day-card">
                <h3>{formatDateKey(selectedLogDay.dateKey)}</h3>
                {deleteError && (
                  <p className="entry-error" role="alert">
                    Kunde inte ta bort loggen: {deleteError}
                  </p>
                )}
                <ul className="entry-history">
                  {selectedLogDay.logs.map((log) => (
                    <li key={log.id}>
                      <time dateTime={log.event_at}>
                        {new Date(log.event_at).toLocaleString("sv-SE", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </time>
                      <strong>{getLogLabel(log)}</strong>
                      {log.notes && <span>{log.notes}</span>}
                      {log.product_photo_path && (
                        <ProductPhoto
                          path={log.product_photo_path}
                          alt={
                            log.event_type === "meal"
                              ? "Bild på matförpackningen"
                              : "Bild på godisförpackningen"
                          }
                        />
                      )}
                      <button
                        type="button"
                        className="entry-history-delete"
                        aria-label={`Ta bort logg: ${getLogLabel(log)}`}
                        disabled={deletingLogId !== null}
                        onClick={() => void handleDeleteLog(log)}
                      >
                        {deletingLogId === log.id ? "Tar bort..." : "Ta bort"}
                      </button>
                    </li>
                  ))}
                </ul>
              </article>
            )}
          </div>
        ) : (
          <p>Inga loggar sparade ännu.</p>
        )}
      </section>
    </div>
  );
};

const ProductFields = ({
  eventType,
  savedProducts,
  latestLog,
  initialProduct,
}: {
  eventType: "meal" | "treat";
  savedProducts: SavedProduct[];
  latestLog: LogEntry | undefined;
  initialProduct: SavedProduct | null;
}) => {
  const [productName, setProductName] = useState(
    initialProduct?.name ??
      (eventType === "meal"
        ? latestLog?.food_name ?? ""
        : latestLog?.description ?? ""),
  );
  const [productBrand, setProductBrand] = useState(
    initialProduct?.brand ?? latestLog?.product_brand ?? "",
  );
  const [selectedProductKey, setSelectedProductKey] = useState(
    initialProduct?.key ?? "",
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const productNameField = eventType === "meal" ? "food_name" : "description";
  const savedBrands = getSavedBrands(savedProducts);
  const matchedProduct = findSavedProduct(
    savedProducts,
    eventType,
    productBrand,
    productName,
  );

  useEffect(
    () => () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    },
    [previewUrl],
  );

  const handleImageChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setPreviewUrl(file ? URL.createObjectURL(file) : null);
  };

  return (
    <>
      <label htmlFor={`${eventType}-saved-product`}>
        Tidigare sparad {eventType === "meal" ? "mat" : "godis"} (valfritt)
      </label>
      <select
        id={`${eventType}-saved-product`}
        value={selectedProductKey}
        onChange={(event) => {
          const product = savedProducts.find(
            (saved) => saved.key === event.target.value,
          );
          setSelectedProductKey(product?.key ?? "");
          if (product) {
            setProductName(product.name);
            setProductBrand(product.brand ?? "");
            setPreviewUrl(null);
            if (imageInput.current) {
              imageInput.current.value = "";
            }
          }
        }}
      >
        <option value="">Välj från tidigare loggar</option>
        {savedProducts
          .filter((product) => product.eventType === eventType)
          .map((product) => (
            <option key={product.key} value={product.key}>
              {product.brand ? `${product.brand} · ` : ""}
              {product.name}
            </option>
          ))}
      </select>

      <label htmlFor={`${eventType}-product-name`}>Produktnamn</label>
      <input
        id={`${eventType}-product-name`}
        name={productNameField}
        type="text"
        maxLength={200}
        placeholder={
          eventType === "meal"
            ? "Exempel: Sensitive torrfoder"
            : "Exempel: tuggben"
        }
        required
        value={productName}
        onChange={(event) => {
          setProductName(event.target.value);
          setSelectedProductKey("");
        }}
      />
      <label htmlFor={`${eventType}-saved-brand`}>
        Tidigare använda märken (valfritt)
      </label>
      <select
        id={`${eventType}-saved-brand`}
        value={
          savedBrands.find(
            (brand) => brand.toLowerCase() === productBrand.trim().toLowerCase(),
          ) ?? ""
        }
        onChange={(event) => {
          setProductBrand(event.target.value);
          setSelectedProductKey("");
        }}
      >
        <option value="">Välj tidigare märke</option>
        {savedBrands.map((brand) => (
          <option key={brand} value={brand}>
            {brand}
          </option>
        ))}
      </select>
      <label htmlFor={`${eventType}-product-brand`}>Märke (valfritt)</label>
      <input
        id={`${eventType}-product-brand`}
        name="product_brand"
        type="text"
        maxLength={200}
        placeholder="Exempel: ett märke"
        value={productBrand}
        onChange={(event) => {
          setProductBrand(event.target.value);
          setSelectedProductKey("");
        }}
      />
      <label htmlFor={`${eventType}-product-photo`}>
        Bild på förpackningen (valfritt, max 5 MB)
      </label>
      <input
        id={`${eventType}-product-photo`}
        ref={imageInput}
        name="product_photo"
        type="file"
        accept="image/*"
        onChange={handleImageChange}
      />
      {previewUrl ? (
        <img
          className="entry-product-photo"
          src={previewUrl}
          alt="Förhandsvisning av förpackningen"
        />
      ) : (
        matchedProduct?.photoPath && (
          <ProductPhoto
            path={matchedProduct.photoPath}
            alt="Bild på förpackningen"
          />
        )
      )}
    </>
  );
};

const ProductPhoto = ({ path, alt }: { path: string; alt: string }) => {
  const [result, setResult] = useState<{
    path: string;
    url: string | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    let isMounted = true;

    const loadPhoto = async () => {
      try {
        const { data, error } = await supabase.storage
          .from("dog-photos")
          .createSignedUrl(path, 60 * 60);

        if (error) {
          throw new Error(error.message);
        }

        if (isMounted) {
          setResult({ path, url: data.signedUrl, error: null });
        }
      } catch (error: unknown) {
        if (isMounted) {
          setResult({
            path,
            url: null,
            error:
              error instanceof Error
                ? error.message
                : "Kunde inte läsa förpackningsbilden.",
          });
        }
      }
    };

    void loadPhoto();
    return () => {
      isMounted = false;
    };
  }, [path]);

  if (result?.path !== path) return null;
  if (result.error) {
    return (
      <span className="entry-product-photo-error" role="alert">
        Kunde inte läsa förpackningsbilden: {result.error}
      </span>
    );
  }

  return result.url ? (
    <img className="entry-product-photo" src={result.url} alt={alt} />
  ) : null;
};

const AmountFields = ({
  defaultAmount,
  defaultUnit,
}: {
  defaultAmount: number | null | undefined;
  defaultUnit: string | null | undefined;
}) => (
  <div className="entry-amount-fields">
    <label htmlFor="log-amount">Mängd</label>
    <div>
      <input
        id="log-amount"
        name="amount"
        type="number"
        min="0.01"
        step="any"
        defaultValue={defaultAmount ?? ""}
        required
      />
      <select
        name="amount_unit"
        aria-label="Mängdenhet"
        defaultValue={defaultUnit ?? "g"}
      >
        <option value="g">gram</option>
        <option value="ml">ml</option>
        <option value="st">stycken</option>
        <option value="portion">portioner</option>
      </select>
    </div>
  </div>
);

const getLogLabel = (log: LogEntry) => {
  const typeLabel = logTypes.find((type) => type.value === log.event_type)?.label;
  const productBrand = log.product_brand ? `${log.product_brand} · ` : "";
  const details =
    log.event_type === "meal"
      ? `${productBrand}${log.food_name ?? ""}${log.amount ? ` · ${log.amount} ${log.amount_unit ?? ""}` : ""}${log.accessories ? ` · ${log.accessories}` : ""}`
      : log.event_type === "treat"
        ? `${productBrand}${log.description ?? ""}${log.amount ? ` · ${log.amount} ${log.amount_unit ?? ""}` : ""}`
        : log.event_type === "stool"
          ? `${log.stool_consistency ?? ""} · ${log.stool_color ?? ""}`
            : log.event_type === "symptom"
              ? `${log.description ?? ""}${log.symptom_severity ? ` · styrka ${log.symptom_severity}/5` : ""}`
              : log.description ?? "";

  return `${typeLabel}: ${details}`;
};

const getSavedProducts = (logs: LogEntry[]): SavedProduct[] => {
  const products = new Map<string, SavedProduct>();

  logs.forEach((log) => {
    if (log.event_type !== "meal" && log.event_type !== "treat") return;

    const name =
      log.event_type === "meal" ? log.food_name?.trim() : log.description?.trim();
    if (!name) return;

    const brand = log.product_brand?.trim() || null;
    const key = JSON.stringify([
      log.event_type,
      brand?.toLowerCase() ?? "",
      name.toLowerCase(),
    ]);
    const existing = products.get(key);

    if (!existing) {
      products.set(key, {
        key,
        eventType: log.event_type,
        brand,
        name,
        photoPath: log.product_photo_path,
        amount: log.amount,
        amountUnit: log.amount_unit,
      });
    } else if (!existing.photoPath && log.product_photo_path) {
      existing.photoPath = log.product_photo_path;
    }
  });

  return Array.from(products.values());
};

const findSavedProduct = (
  products: SavedProduct[],
  eventType: "meal" | "treat",
  brand: string | null,
  name: string,
) => {
  const normalize = (value: string | null) => value?.trim().toLowerCase() ?? "";
  return products.find(
    (product) =>
      product.eventType === eventType &&
      normalize(product.brand) === normalize(brand) &&
      normalize(product.name) === normalize(name),
  );
};

const getSavedBrands = (products: SavedProduct[]) => {
  const brands = new Map<string, string>();
  products.forEach((product) => {
    const brand = product.brand?.trim();
    if (brand && !brands.has(brand.toLowerCase())) {
      brands.set(brand.toLowerCase(), brand);
    }
  });
  return Array.from(brands.values());
};

const toLocalDateTime = (date: Date) => {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 16);
};

const groupLogsByDate = (logs: LogEntry[]): LogDay[] => {
  const groups = new Map<string, LogEntry[]>();
  logs.forEach((log) => {
    const dateKey = getLocalDateKey(new Date(log.event_at));
    const dayLogs = groups.get(dateKey) ?? [];
    dayLogs.push(log);
    groups.set(dateKey, dayLogs);
  });

  return Array.from(groups.entries())
    .map(([dateKey, dayLogs]) => ({
      dateKey,
      logs: dayLogs.sort(
        (first, second) =>
          new Date(second.event_at).getTime() -
          new Date(first.event_at).getTime(),
      ),
    }))
    .sort((first, second) => second.dateKey.localeCompare(first.dateKey));
};

const getLocalDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const formatDateKey = (dateKey: string) =>
  new Date(`${dateKey}T12:00:00`).toLocaleDateString("sv-SE", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
