/**
 * Validates and separates browser-library character image references from
 * story-director text input. Image bytes are persisted by the Durable Object,
 * never included in the LLM prompt or ordinary job status response.
 */
export const MAX_CHARACTER_REFERENCE_COUNT = 30;
export const MAX_CHARACTER_REFERENCE_BYTES = 1_500_000;
export const MAX_TOTAL_CHARACTER_REFERENCE_BYTES = 8_000_000;

function fail(message, code = "INVALID_CHARACTER_REFERENCES") {
  const error = new Error(message);
  error.code = code;
  error.component = "character-reference-assets";
  error.retryable = false;
  return error;
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function decodeImageDataUrl(dataUrl) {
  if (typeof dataUrl !== "string") {
    throw fail("У персонажа отсутствует эталонное изображение.");
  }
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) {
    throw fail("Эталон персонажа должен быть изображением PNG, JPEG или WEBP.");
  }
  let binary;
  try {
    binary = atob(match[2]);
  } catch {
    throw fail("Не удалось прочитать эталонное изображение персонажа.");
  }
  const byteLength = binary.length;
  if (!byteLength) throw fail("Эталонное изображение персонажа пустое.");
  if (byteLength > MAX_CHARACTER_REFERENCE_BYTES) {
    throw fail("Эталонное изображение персонажа превышает лимит 1,5 МБ.", "CHARACTER_REFERENCE_TOO_LARGE");
  }
  return { mimeType: match[1], byteLength };
}

export function extractCharacterReferenceAssets(input) {
  if (!isObject(input) || !Array.isArray(input.characters) || !input.characters.length) {
    throw fail("Не передана библиотека выбранных персонажей.");
  }
  if (input.characters.length > MAX_CHARACTER_REFERENCE_COUNT) {
    throw fail("За один проект можно передать не более 30 персонажей.");
  }

  const selectedIds = Array.isArray(input.selectedCharacterIds)
    ? input.selectedCharacterIds.map(String)
    : input.characters.map(character => String(character?.id ?? ""));

  if (!selectedIds.length || selectedIds.some(id => !id.trim()) || new Set(selectedIds).size !== selectedIds.length) {
    throw fail("Список выбранных персонажей пуст или содержит повторяющиеся ID.");
  }

  const byId = new Map();
  for (const character of input.characters) {
    if (!isObject(character) || typeof character.id !== "string" || !character.id.trim()) {
      throw fail("У персонажа отсутствует корректный ID.");
    }
    if (byId.has(character.id)) throw fail("В библиотеке обнаружены повторяющиеся ID персонажей.");
    byId.set(character.id, character);
  }

  let totalBytes = 0;
  const references = [];
  for (const characterId of selectedIds) {
    const character = byId.get(characterId);
    if (!character) throw fail(`Выбранный персонаж не найден в переданной библиотеке: ${characterId}`);
    const assets = Array.isArray(character.referenceAssets) ? character.referenceAssets : [];
    const primary = assets.find(asset => isObject(asset) && (asset.assetId === "primary" || asset.primary === true))
      ?? assets.find(asset => isObject(asset) && typeof asset.dataUrl === "string");
    if (!primary) throw fail(`У персонажа «${character.name || characterId}» нет эталонного изображения.`);
    const decoded = decodeImageDataUrl(primary.dataUrl);
    totalBytes += decoded.byteLength;
    if (totalBytes > MAX_TOTAL_CHARACTER_REFERENCE_BYTES) {
      throw fail("Общий размер эталонных изображений превышает 8 МБ.", "CHARACTER_REFERENCES_TOTAL_TOO_LARGE");
    }
    references.push({
      characterId,
      characterName: String(character.name || characterId),
      assets: [{
        assetId: String(primary.assetId || "primary"),
        mimeType: decoded.mimeType,
        byteLength: decoded.byteLength,
        dataUrl: primary.dataUrl
      }]
    });
  }
  return references;
}

export function stripCharacterReferenceAssets(input) {
  return {
    ...input,
    characters: (input.characters || []).map(character => {
      const { referenceAssets, ...textOnlyCharacter } = character;
      return textOnlyCharacter;
    })
  };
}

export function summarizeCharacterReferenceAssets(references = []) {
  return references.map(reference => ({
    characterId: reference.characterId,
    characterName: reference.characterName,
    assets: reference.assets.map(asset => ({
      assetId: asset.assetId,
      mimeType: asset.mimeType,
      byteLength: asset.byteLength
    }))
  }));
}
