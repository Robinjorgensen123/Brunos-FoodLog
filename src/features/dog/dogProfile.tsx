import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
  type SubmitEvent,
} from "react";
import { supabase } from "../../lib/supabase";
import { prepareImageForUpload } from "../../lib/prepareImageForUpload";
import "./dogProfile.css";

interface Dog {
  id: string;
  name: string;
  birth_date: string;
  breed: string | null;
  weight_kg: number | null;
  photo_path: string | null;
}

interface DogProfileProps {
  children: (dog: Dog) => ReactNode;
}

const allowedImageTypes = ["image/jpeg", "image/png", "image/webp"];
const maxImageSize = 5 * 1024 * 1024;
const bucketName = "dog-photos";

export const DogProfile = ({ children }: DogProfileProps) => {
  const [dog, setDog] = useState<Dog | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [birthDateDraft, setBirthDateDraft] = useState("");
  const [breedDraft, setBreedDraft] = useState("");
  const [weightDraft, setWeightDraft] = useState("");
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isSavingPhoto, setIsSavingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [photoResult, setPhotoResult] = useState<{
    path: string;
    url: string | null;
    error: string | null;
  } | null>(null);
  const maxBirthDate = getDateInputValue(new Date());

  useEffect(() => {
    let isMounted = true;

    const loadDog = async () => {
      setIsLoading(true);
      setLoadError(null);

      try {
        const { data, error } = await supabase
          .from("dogs")
          .select("id, name, birth_date, breed, weight_kg, photo_path")
          .maybeSingle();

        if (error) {
          throw new Error(error.message);
        }

        if (isMounted) {
          setDog(data);
        }
      } catch (error: unknown) {
        if (isMounted) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Kunde inte läsa hundprofilen.",
          );
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadDog();

    return () => {
      isMounted = false;
    };
  }, [retryCount]);

  const photoPath = dog?.photo_path ?? null;

  useEffect(() => {
    if (!photoPath) return;
    let isMounted = true;

    const loadPhoto = async () => {
      try {
        const { data, error } = await supabase.storage
          .from(bucketName)
          .createSignedUrl(photoPath, 60 * 60);

        if (error) {
          throw new Error(error.message);
        }

        if (isMounted) {
          setPhotoResult({
            path: photoPath,
            url: data.signedUrl,
            error: null,
          });
        }
      } catch (error: unknown) {
        if (isMounted) {
          setPhotoResult({
            path: photoPath,
            url: null,
            error:
              error instanceof Error
                ? error.message
                : "Kunde inte läsa hundens bild.",
          });
        }
      }
    };

    void loadPhoto();

    return () => {
      isMounted = false;
    };
  }, [photoPath]);

  if (isLoading) {
    return <p>Hämtar hundprofil...</p>;
  }

  if (loadError) {
    return (
      <section className="dog-message">
        <p role="alert">Kunde inte hämta hundprofilen: {loadError}</p>
        <button type="button" onClick={() => setRetryCount((count) => count + 1)}>
          Försök igen
        </button>
      </section>
    );
  }

  if (!dog) {
    return <DogRegistration onRegistered={setDog} />;
  }

  const currentPhotoResult =
    photoResult?.path === dog.photo_path ? photoResult : null;

  const handleDetailsSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = nameDraft.trim();
    const birthDate = birthDateDraft.trim();
    const breed = breedDraft.trim();
    const parsedWeight = weightDraft.trim() ? Number(weightDraft) : null;

    if (!name) {
      setDetailsError("Skriv hundens namn.");
      return;
    }

    if (!birthDate || birthDate > maxBirthDate) {
      setDetailsError(
        "Ange ett giltigt födelsedatum som inte ligger i framtiden.",
      );
      return;
    }

    if (!breed) {
      setDetailsError("Skriv hundens ras.");
      return;
    }

    if (
      parsedWeight !== null &&
      (!Number.isFinite(parsedWeight) || parsedWeight <= 0)
    ) {
      setDetailsError("Ange en vikt som är större än noll.");
      return;
    }

    setDetailsError(null);
    setIsSavingDetails(true);

    try {
      const { data, error } = await supabase
        .from("dogs")
        .update({
          name,
          birth_date: birthDate,
          breed,
          weight_kg: parsedWeight,
        })
        .eq("id", dog.id)
        .select("id, name, birth_date, breed, weight_kg, photo_path")
        .single();

      if (error) {
        throw new Error(error.message);
      }

      setDog(data);
      setIsEditingDetails(false);
    } catch (error: unknown) {
      setDetailsError(
        error instanceof Error ? error.message : "Kunde inte spara uppgifterna.",
      );
    } finally {
      setIsSavingDetails(false);
    }
  };

  const handleProfilePhotoChange = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const input = event.currentTarget;
    const photo = input.files?.[0] ?? null;
    input.value = "";

    if (!photo) return;

    setPhotoError(null);
    setIsSavingPhoto(true);
    let uploadedPhotoPath: string | null = null;

    try {
      const uploadPhoto = await prepareImageForUpload(photo);
      if (!allowedImageTypes.includes(uploadPhoto.type)) {
        throw new Error(
          "Bilden måste vara JPG, PNG, WebP eller en HEIC/HEIF-bild som går att konvertera.",
        );
      }

      if (uploadPhoto.size > maxImageSize) {
        throw new Error("Bilden får vara högst 5 MB.");
      }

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
      uploadedPhotoPath = `${user.id}/${crypto.randomUUID()}.${extensionByType[uploadPhoto.type]}`;

      const { error: uploadError } = await supabase.storage
        .from(bucketName)
        .upload(uploadedPhotoPath, uploadPhoto, {
          cacheControl: "3600",
          contentType: uploadPhoto.type,
          upsert: false,
        });

      if (uploadError) {
        throw new Error(uploadError.message);
      }

      const { data, error: updateError } = await supabase
        .from("dogs")
        .update({ photo_path: uploadedPhotoPath })
        .eq("id", dog.id)
        .select("id, name, birth_date, breed, weight_kg, photo_path")
        .single();

      if (updateError) {
        throw new Error(updateError.message);
      }

      const previousPhotoPath = dog.photo_path;
      uploadedPhotoPath = null;
      setDog(data);

      if (previousPhotoPath) {
        try {
          const { error: removeError } = await supabase.storage
            .from(bucketName)
            .remove([previousPhotoPath]);

          if (removeError) {
            setPhotoError(
              `Profilbilden byttes, men den gamla bilden kunde inte tas bort: ${removeError.message}`,
            );
          }
        } catch (error: unknown) {
          setPhotoError(
            `Profilbilden byttes, men den gamla bilden kunde inte tas bort: ${
              error instanceof Error ? error.message : "okänt fel"
            }`,
          );
        }
      }
    } catch (error: unknown) {
      let message =
        error instanceof Error
          ? error.message
          : "Kunde inte spara hundens profilbild.";

      if (uploadedPhotoPath) {
        try {
          const { error: cleanupError } = await supabase.storage
            .from(bucketName)
            .remove([uploadedPhotoPath]);

          if (cleanupError) {
            message += ` Den uppladdade bilden kunde inte städas bort: ${cleanupError.message}`;
          }
        } catch (cleanupError: unknown) {
          message += ` Den uppladdade bilden kunde inte städas bort: ${
            cleanupError instanceof Error
              ? cleanupError.message
              : "okänt fel"
          }`;
        }
      }

      setPhotoError(message);
    } finally {
      setIsSavingPhoto(false);
    }
  };

  return (
    <>
      <section className="dog-profile-card" aria-label="Hundprofil">
        {currentPhotoResult?.url ? (
          <img
            className="dog-profile-photo"
            src={currentPhotoResult.url}
            alt={dog.name}
          />
        ) : (
          <div className="dog-profile-photo dog-profile-photo-placeholder">
            {currentPhotoResult?.error ? "Bilden kunde inte laddas" : "Ingen bild"}
          </div>
        )}
        <div>
          <h1>{dog.name}</h1>
          <p>Född {formatBirthDate(dog.birth_date)}</p>
          <p>Ras: {dog.breed || "Inte angiven"}</p>
          <p>
            Vikt: {dog.weight_kg ? `${dog.weight_kg} kg` : "Inte angiven"}
          </p>
          <input
            ref={photoInputRef}
            className="dog-photo-input"
            type="file"
            accept="image/*"
            aria-label="Välj hundens profilbild"
            onChange={(event) => void handleProfilePhotoChange(event)}
          />
          <button
            type="button"
            className="dog-photo-button"
            onClick={() => photoInputRef.current?.click()}
            disabled={isSavingPhoto}
          >
            {isSavingPhoto
              ? "Sparar bild..."
              : dog.photo_path
                ? "Byt profilbild"
                : "Lägg till profilbild"}
          </button>
          {photoError && (
            <p className="dog-photo-error" role="alert">
              {photoError}
            </p>
          )}
          {isEditingDetails ? (
            <form className="dog-breed-form" onSubmit={handleDetailsSubmit}>
              <label htmlFor="dog-existing-name">Hundens namn</label>
              <input
                id="dog-existing-name"
                type="text"
                maxLength={100}
                value={nameDraft}
                required
                onChange={(event) => setNameDraft(event.target.value)}
              />
              <label htmlFor="dog-existing-birth-date">
                Födelsedatum (ändra detta för att justera åldern)
              </label>
              <input
                id="dog-existing-birth-date"
                type="date"
                max={maxBirthDate}
                value={birthDateDraft}
                required
                onChange={(event) => setBirthDateDraft(event.target.value)}
              />
              <label htmlFor="dog-existing-breed">Ras</label>
              <input
                id="dog-existing-breed"
                value={breedDraft}
                maxLength={100}
                required
                onChange={(event) => setBreedDraft(event.target.value)}
              />
              <label htmlFor="dog-existing-weight">Vikt i kg (valfritt)</label>
              <input
                id="dog-existing-weight"
                type="number"
                min="0.1"
                step="0.1"
                value={weightDraft}
                onChange={(event) => setWeightDraft(event.target.value)}
              />
              {detailsError && <p role="alert">{detailsError}</p>}
              <button type="submit" disabled={isSavingDetails}>
                {isSavingDetails ? "Sparar..." : "Spara uppgifter"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setNameDraft(dog.name);
                  setBirthDateDraft(dog.birth_date);
                  setBreedDraft(dog.breed ?? "");
                  setWeightDraft(dog.weight_kg?.toString() ?? "");
                  setIsEditingDetails(false);
                  setDetailsError(null);
                }}
              >
                Avbryt
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="dog-edit-details-button"
              onClick={() => {
                setNameDraft(dog.name);
                setBirthDateDraft(dog.birth_date);
                setBreedDraft(dog.breed ?? "");
                setWeightDraft(dog.weight_kg?.toString() ?? "");
                setIsEditingDetails(true);
              }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                className="dog-edit-details-icon"
              >
                <path
                  d="m12.8 3.2 4 4M3 17l3.8-.8L16.5 6.5a1.8 1.8 0 0 0-2.5-2.5L4.3 13.2 3 17Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              Ändra hunduppgifter
            </button>
          )}
          {currentPhotoResult?.error && (
            <p role="alert">{currentPhotoResult.error}</p>
          )}
        </div>
      </section>
      {children(dog)}
    </>
  );
};

interface DogRegistrationProps {
  onRegistered: (dog: Dog) => void;
}

const DogRegistration = ({ onRegistered }: DogRegistrationProps) => {
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [breed, setBreed] = useState("");
  const [weight, setWeight] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const now = new Date();
  const maxBirthDate = getDateInputValue(now);

  useEffect(
    () => () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    },
    [previewUrl],
  );

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedName = name.trim();
    const trimmedBreed = breed.trim();
    if (!trimmedName) {
      setErrorMessage("Skriv hundens namn.");
      return;
    }

    if (!trimmedBreed) {
      setErrorMessage("Skriv hundens ras.");
      return;
    }

    const parsedWeight = weight.trim() ? Number(weight) : null;
    if (
      parsedWeight !== null &&
      (!Number.isFinite(parsedWeight) || parsedWeight <= 0)
    ) {
      setErrorMessage("Ange en vikt som är större än noll.");
      return;
    }

    if (!birthDate || birthDate > maxBirthDate) {
      setErrorMessage("Ange ett giltigt födelsedatum som inte ligger i framtiden.");
      return;
    }

    setIsSubmitting(true);
    let uploadedPhotoPath: string | null = null;

    try {
      const uploadPhoto = photo ? await prepareImageForUpload(photo) : null;
      if (uploadPhoto && !allowedImageTypes.includes(uploadPhoto.type)) {
        throw new Error(
          "Bilden måste vara JPG, PNG, WebP eller en HEIC/HEIF-bild som går att konvertera.",
        );
      }

      if (uploadPhoto && uploadPhoto.size > maxImageSize) {
        throw new Error("Bilden får vara högst 5 MB.");
      }

      if (uploadPhoto) {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) {
          throw new Error(userError.message);
        }

        if (!user) {
          throw new Error("Du måste vara inloggad för att registrera en hund.");
        }

        const extensionByType: Record<string, string> = {
          "image/jpeg": "jpg",
          "image/png": "png",
          "image/webp": "webp",
        };
        uploadedPhotoPath = `${user.id}/${crypto.randomUUID()}.${extensionByType[uploadPhoto.type]}`;

        const { error: uploadError } = await supabase.storage
          .from(bucketName)
          .upload(uploadedPhotoPath, uploadPhoto, {
            cacheControl: "3600",
            contentType: uploadPhoto.type,
            upsert: false,
          });

        if (uploadError) {
          throw new Error(uploadError.message);
        }
      }

      const { data, error } = await supabase
        .from("dogs")
        .insert({
          name: trimmedName,
          birth_date: birthDate,
          breed: trimmedBreed,
          weight_kg: parsedWeight,
          photo_path: uploadedPhotoPath,
        })
        .select("id, name, birth_date, breed, weight_kg, photo_path")
        .single();

      if (error) {
        let message = error.message;

        if (uploadedPhotoPath) {
          const { error: cleanupError } = await supabase.storage
            .from(bucketName)
            .remove([uploadedPhotoPath]);

          if (cleanupError) {
            message += ` Bilden kunde inte städas bort: ${cleanupError.message}`;
          }
        }

        setErrorMessage(message);
        return;
      }

      onRegistered(data);
    } catch (error: unknown) {
      let message =
        error instanceof Error
          ? error.message
          : "Kunde inte registrera hunden.";

      if (uploadedPhotoPath) {
        try {
          const { error: cleanupError } = await supabase.storage
            .from(bucketName)
            .remove([uploadedPhotoPath]);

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

      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedPhoto = event.target.files?.[0] ?? null;
    setPhoto(selectedPhoto);
    setPreviewUrl(
      selectedPhoto ? URL.createObjectURL(selectedPhoto) : null,
    );
  };

  return (
    <section className="dog-registration-page">
      <form className="dog-registration-card" onSubmit={handleSubmit}>
        <p className="dog-registration-eyebrow">Brunos matlogg</p>
        <h1>Registrera din hund</h1>
        <p>Fyll i uppgifterna för att komma igång.</p>

        <label htmlFor="dog-name">Hundens namn</label>
        <input
          id="dog-name"
          name="name"
          type="text"
          autoComplete="off"
          maxLength={100}
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />

        <label htmlFor="dog-breed">Ras</label>
        <input
          id="dog-breed"
          name="breed"
          type="text"
          autoComplete="off"
          maxLength={100}
          required
          value={breed}
          onChange={(event) => setBreed(event.target.value)}
        />

        <label htmlFor="dog-weight">Vikt i kg (valfritt)</label>
        <input
          id="dog-weight"
          name="weight"
          type="number"
          min="0.1"
          step="0.1"
          placeholder="Exempel: 12,5"
          value={weight}
          onChange={(event) => setWeight(event.target.value)}
        />

        <label htmlFor="dog-birth-date">Födelsedatum</label>
        <input
          id="dog-birth-date"
          name="birthDate"
          type="date"
          max={maxBirthDate}
          required
          value={birthDate}
          onChange={(event) => setBirthDate(event.target.value)}
        />

        <label htmlFor="dog-photo">Bild (valfritt, max 5 MB)</label>
        <input
          id="dog-photo"
          name="photo"
          type="file"
          accept="image/*"
          onChange={handlePhotoChange}
        />
        {previewUrl && (
          <img className="dog-photo-preview" src={previewUrl} alt="Förhandsvisning" />
        )}

        {errorMessage && (
          <p className="dog-registration-error" role="alert">
            {errorMessage}
          </p>
        )}

        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Sparar..." : "Spara hundprofil"}
        </button>
      </form>
    </section>
  );
};

const formatBirthDate = (birthDate: string) =>
  new Date(`${birthDate}T00:00:00`).toLocaleDateString("sv-SE", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

const getDateInputValue = (date: Date) => {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
};
