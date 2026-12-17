/**
 * Resolves the exact saved character-library images needed by one screenplay shot.
 * The full library may contain many characters; FLUX.2 Klein accepts up to four
 * reference images for a single keyframe request.
 */
export const MAX_SHOT_REFERENCE_IMAGES = 4;

function fail(message) {
  const error = new Error(message);
  error.code = "SHOT_REFERENCE_RESOLUTION_FAILED";
  error.component = "character-shot-reference-resolver";
  error.retryable = false;
  return error;
}

export function createCharacterShotReferenceResolver(savedReferences, options = {}) {
  if (!Array.isArray(savedReferences)) {
    throw fail("Сохранённые эталонные изображения персонажей не переданы.");
  }

  const maxReferences = options.maxReferences ?? MAX_SHOT_REFERENCE_IMAGES;
  if (!Number.isInteger(maxReferences) || maxReferences < 1 || maxReferences > MAX_SHOT_REFERENCE_IMAGES) {
    throw fail("Для одного кадра можно использовать от 1 до 4 эталонных изображений.");
  }

  const byId = new Map();
  for (const reference of savedReferences) {
    if (!reference || typeof reference.characterId !== "string" || !reference.characterId.trim()) {
      throw fail("В хранилище найден эталон без ID персонажа.");
    }
    if (byId.has(reference.characterId)) {
      throw fail(`В хранилище повторяется ID персонажа: ${reference.characterId}`);
    }
    const asset = Array.isArray(reference.assets)
      ? reference.assets.find(item => item && typeof item.dataUrl === "string")
      : null;
    if (!asset || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(asset.dataUrl)) {
      throw fail(`Для персонажа ${reference.characterId} не найдено корректное сохранённое изображение.`);
    }
    byId.set(reference.characterId, {
      characterId: reference.characterId,
      characterName: String(reference.characterName || reference.characterId),
      dataUrl: asset.dataUrl,
      assetId: String(asset.assetId || "primary")
    });
  }

  return async ({ characterIds, shot, signal }) => {
    if (signal?.aborted) {
      const error = new Error("Shot reference resolution was cancelled");
      error.name = "AbortError";
      throw error;
    }
    if (!Array.isArray(characterIds) || characterIds.length === 0) {
      throw fail(`В кадре ${shot?.id || "без ID"} не указаны персонажи; нельзя подставлять случайный референс.`);
    }
    if (characterIds.length > maxReferences) {
      throw fail(`В кадре ${shot?.id || "без ID"} указано ${characterIds.length} персонажей, но модель принимает не более ${maxReferences} референсов за один кадр.`);
    }

    const referenceImages = characterIds.map(characterId => {
      const reference = byId.get(characterId);
      if (!reference) {
        throw fail(`Для персонажа ${characterId} отсутствует сохранённый референс; генерация кадра остановлена.`);
      }
      return { ...reference };
    });

    return {
      referenceImages,
      identityPrompt: referenceImages.map((item, index) =>
        `Образец изображения ${index}: персонаж «${item.characterName}» (ID ${item.characterId}); сохранить именно его узнаваемую внешность.`
      ).join("\n")
    };
  };
}
