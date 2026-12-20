export class PortableProjectArchiveError extends Error {
  constructor(message) {
    super(message);
    this.name = "PortableProjectArchiveError";
    this.component = "portable-project-archive";
  }
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function assertJsonSafe(value, label) {
  try {
    const encoded = JSON.stringify(value);
    if (typeof encoded !== "string") throw new Error("not serializable");
  } catch {
    throw new PortableProjectArchiveError(label + " содержит неподдерживаемые данные.");
  }
}

function collectScreenplayBeatIds(screenplay) {
  const ids = new Set();
  for (const scene of Array.isArray(screenplay?.scenes) ? screenplay.scenes : []) {
    for (const beat of Array.isArray(scene?.beats) ? scene.beats : []) {
      if (typeof beat?.id === "string" && beat.id.trim()) ids.add(beat.id);
    }
  }
  return ids;
}

export function validateProjectSnapshots(archive) {
  if (!isPlainObject(archive)) {
    throw new PortableProjectArchiveError("Архив должен быть JSON-объектом.");
  }
  if (archive.projects == null) return [];
  if (!Array.isArray(archive.projects) || archive.projects.length > 200) {
    throw new PortableProjectArchiveError("Некорректный список сценариев в архиве.");
  }

  const seen = new Set();
  for (const snapshot of archive.projects) {
    if (!isPlainObject(snapshot) || typeof snapshot.jobId !== "string" || !snapshot.jobId.trim()) {
      throw new PortableProjectArchiveError("В архиве найден сценарий без ID задания.");
    }
    if (seen.has(snapshot.jobId)) {
      throw new PortableProjectArchiveError("В архиве повторяется ID сценария.");
    }
    seen.add(snapshot.jobId);
    if (typeof snapshot.sourceStory !== "string" || !snapshot.sourceStory.trim() ||
        !isPlainObject(snapshot.projectSettings) ||
        !isPlainObject(snapshot.project) ||
        !isPlainObject(snapshot.screenplay) ||
        !isPlainObject(snapshot.productionPlan) ||
        !Array.isArray(snapshot.productionPlan.scenes) ||
        snapshot.productionPlan.scenes.length > 200) {
      throw new PortableProjectArchiveError("Сценарий " + snapshot.jobId + " не содержит полного производственного плана.");
    }
    if (snapshot.semanticAnalysis != null && !isPlainObject(snapshot.semanticAnalysis)) {
      throw new PortableProjectArchiveError("Некорректный семантический анализ сценария.");
    }
    if (snapshot.directorNotes != null && !Array.isArray(snapshot.directorNotes)) {
      throw new PortableProjectArchiveError("Некорректные режиссёрские заметки сценария.");
    }

    const screenplayBeatIds = collectScreenplayBeatIds(snapshot.screenplay);
    for (const scene of snapshot.productionPlan.scenes) {
      if (!isPlainObject(scene) || !Array.isArray(scene.shots) || scene.shots.length > 500) {
        throw new PortableProjectArchiveError("В производственном плане повреждена сцена или список кадров.");
      }
      for (const shot of scene.shots) {
        if (!isPlainObject(shot)) {
          throw new PortableProjectArchiveError("В производственном плане найден повреждённый кадр.");
        }
        if (shot.sourceBeatId != null) {
          if (typeof shot.sourceBeatId !== "string" || !shot.sourceBeatId.trim()) {
            throw new PortableProjectArchiveError("В кадре указан некорректный ID исходного события сценария.");
          }
          if (screenplayBeatIds.size && !screenplayBeatIds.has(shot.sourceBeatId)) {
            throw new PortableProjectArchiveError("Кадр ссылается на отсутствующее событие сценария: " + shot.sourceBeatId);
          }
        }
      }
    }
    assertJsonSafe(snapshot, "Сценарий");
  }
  return archive.projects;
}

export function mergeProjectSnapshots(existing, incoming) {
  if (!Array.isArray(existing) || !Array.isArray(incoming)) {
    throw new PortableProjectArchiveError("Для объединения нужны два списка сценариев.");
  }
  const merged = existing.slice();
  const known = new Set(existing.map(item => String(item.jobId)));
  let imported = 0;
  let skipped = 0;
  for (const snapshot of incoming) {
    if (known.has(String(snapshot.jobId))) {
      skipped += 1;
      continue;
    }
    merged.push(snapshot);
    known.add(String(snapshot.jobId));
    imported += 1;
  }
  return { projects: merged, imported, skipped };
}
