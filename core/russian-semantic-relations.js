/**
 * Context-aware starter relations for Russian meanings and action concepts.
 * Relations are sense-scoped: synonymy is not global, and antonymy is not inferred
 * merely because two verbs describe different actions.
 */
export const RUSSIAN_SEMANTIC_RELATIONS_VERSION = "0.1.0";

const groups = [
  { id:"consumption.eat", concept:"consume_food", category:"consumption",
    synonyms:["есть","ест","ел","ела","ели","съесть","съел","съела","съели","кушать","кушает","кушал","кушала","умять","умял","умяла","уплести","уплел","уплёл","уплела","уплели","слопать","слопал","слопала","съедать","съедает","съедал","съедала"],
    opposites:[], frames:["agent consumes food; quantity and manner depend on context"] },
  { id:"contact.touch", concept:"make_physical_contact", category:"contact",
    synonyms:["трогать","трогал","трогала","трогали","трогает","потрогать","потрогал","коснуться","коснулся","коснулась","касаться","касается"],
    opposites:[], frames:["agent makes physical contact with an entity; figurative senses require context"] },
  { id:"posture.sit", concept:"assume_seated_position", category:"posture",
    synonyms:["сесть","сел","села","сели","садиться","садится","садился","садилась","присесть","присел","присела","присели"],
    opposites:["встать","подняться","встал","встала"], frames:["agent assumes a seated position"] },
  { id:"deception.pretend", concept:"pretend_or_feign", category:"deception",
    synonyms:["притвориться","притворился","притворилась","притворились","сделать вид","сделал вид","сделала вид","изобразить"],
    opposites:[], frames:["agent feigns a state or action; the embedded proposition is not asserted as fact"] },
  { id:"emotion.laugh", concept:"laugh", category:"emotion",
    synonyms:["смеяться","смеется","смеётся","смеялся","смеялась","смеялись","рассмеяться","рассмеялся","рассмеялась","рассмеялись","хохотать","хохотал"],
    opposites:[], frames:["experiencer produces laughter"] },
  { id:"cognition.think", concept:"think_or_believe", category:"cognition",
    synonyms:["думать","думает","думал","думала","думали","подумать","подумал","подумала","считать","считает","полагать","полагает"],
    opposites:[], frames:["experiencer holds a thought or belief; content may be expressed in a subordinate clause"] },
  { id:"physiology.choke", concept:"choke", category:"physiology",
    synonyms:["подавиться","подавился","подавилась","подавились","давиться","давится","поперхнуться","поперхнулся","поперхнулась"],
    opposites:[], frames:["experiencer has difficulty swallowing or breathing; near-miss modality must be preserved"] },
  { id:"concealment.hide", concept:"hide_or_conceal", category:"concealment",
    synonyms:["спрятаться","спрятался","спряталась","спрятались","спрятать","спрятал","спрятала","прятаться","прячется","прятался","укрыться","затаиться","юркнуть","юркнул","юркнула"],
    opposites:["показаться","обнаружиться","выйти из укрытия"], frames:["entity moves into or is placed in concealment; location comes from context"] },
  { id:"speech.mutter", concept:"mutter_or_mumble", category:"speech",
    synonyms:["буркнуть","буркнул","буркнула","буркнули","бормотать","бормочет","пробормотать","пробормотал","пробормотала","пробормотали","мямлить","мямлил"],
    opposites:["произнести громко","крикнуть"], frames:["speaker produces low or indistinct speech"] },
  { id:"deception.trick", concept:"deceive_or_scheme", category:"deception",
    synonyms:["хитрить","хитрит","хитрил","хитрила","хитрили","обмануть","обманул","обманула","обманывать","обманывает","обманывал","водить за нос","водил за нос","водила за нос"],
    opposites:[], frames:["agent deceives or schemes against another entity; target may be omitted"] },
  { id:"emotion.suppress_smile", concept:"suppress_smile", category:"emotion",
    synonyms:["сдержать улыбку","сдержал улыбку","сдержала улыбку","сдержали улыбку","удержать улыбку","еле сдержал улыбку"],
    opposites:[], frames:["experiencer deliberately suppresses a smile; this is not equivalent to laughing"] },
  { id:"movement.depart", concept:"move_away_from_current_place", category:"movement",
    synonyms:["уйти","уходить","отойти","отходить","удалиться","отдалиться","свалить","сваливать","сбежать","сбегать","убежать","убегать","убегает","убегал","убегала","убегают","убежал","убежала","убежали","сбежал","сбежала","сбежали","смывался","смывалась","смылся","смылась","умчаться","умчаться прочь","умчался прочь","умчалась прочь","дал деру","дал дёру","дала деру","дали деру","даёт дёру","дает деру","дать деру","дать дёру","смыться","ретироваться","слинять","слинял","слиняла","слиняли","пошел","пошёл","пошла","пошли"],
    opposites:["подойти","подходить","приблизиться","приближаться","прийти","приходить","вернуться","возвращаться"],
    direction:"away", frames:["agent moves away from a place or person"] },
  { id:"movement.approach", concept:"move_toward", category:"movement",
    synonyms:["подойти","подходить","приблизиться","приближаться","направиться к","подкрасться","подкрадываться","подкрадывается","подкрадывался","подкрадывалась","подкрадывались","подступить","подступать","подкрался","подкралась","подкрались"],
    opposites:["уйти","уходить","отойти","отходить","удалиться","убежать","сбежать"],
    direction:"toward", frames:["agent moves toward a target"] },
  { id:"transfer.take", concept:"acquire_or_remove_object", category:"transfer",
    synonyms:["взять","брать","забрать","забирать","поднять","подбирать","схватить","хватать","хватает","схватил","схватила","хватал","хватала","утащить","таскать","стащить","красть","крадет","крадёт","крал","крала","крали","украсть","украл","украла","украли","воровать","ворует","воровал","воровала","похитить","похитил","похитила","стащил","стащила","стащили","выхватить","выхватил","выхватила","выхватили"],
    opposites:["отдать","отдавать","вернуть","возвращать","положить","класть","оставить"],
    direction:"to_agent", frames:["agent obtains or removes an object; manner and ownership depend on context"] },
  { id:"transfer.give", concept:"transfer_object_away", category:"transfer",
    synonyms:["отдать","отдавать","отдал","отдала","отдали","отдаёт","отдает","передать","передавать","передал","передала","передали","передает","передаёт","вручить","вручил","вручила","возвратить","вернуть","возвращать","дал","дала","дали","даёт","дает","подарить","подарил","подарила","поделиться","поделись","поделился","поделилась","верни","держи","держите"],
    opposites:["взять","брать","забрать","забирать","утащить","украсть"],
    direction:"from_agent", frames:["agent transfers an object to another entity or restores it"] },
  { id:"motion.run", concept:"move_fast_on_foot", category:"motion",
    synonyms:["бежать","бегать","побежать","побегать","убежал","убежала","убежали","бежал","бежала","бежали","несся","неслась","нестись","мчаться","помчаться","ринуться","припустить","дать деру","удрать","драпать"],
    opposites:["стоять","остановиться","замереть"],
    manner:"fast", frames:["agent moves rapidly, usually on foot; exact path comes from context"] },
  { id:"motion.stop", concept:"cease_motion", category:"motion",
    synonyms:["остановиться","остановиться на месте","замереть","застыть","прекратить движение","стать"],
    opposites:["двинуться","пойти","побежать","продолжить движение"],
    manner:"still", frames:["agent ceases current movement"] },
  { id:"posture.raise", concept:"move_object_or_body_up", category:"spatial_change",
    synonyms:["поднять","поднимать","поднимает","поднял","подняла","подняли","приподнять","вздернуть","вознести","вскинуть"],
    opposites:["опустить","опускать","опустил","опустила","опустили","уронить","ронять","бросить вниз"],
    direction:"up", frames:["agent or object changes vertical position upward"] },
  { id:"posture.lower", concept:"move_object_or_body_down", category:"spatial_change",
    synonyms:["опустить","опускать","уронить","уронил","уронила","уронили","ронять","роняет","ронял","роняла","роняют","сбросить","бросить вниз"],
    opposites:["поднять","поднимать","поднял","подняла","подняли","приподнять","вознести"],
    direction:"down", frames:["agent or object changes vertical position downward"] },
  { id:"visibility.notice", concept:"become_aware_of", category:"perception",
    synonyms:["заметить","заметил","заметила","заметили","замечать","замечает","заметил","заметила","увидеть","увидел","увидела","увидели","увидать","разглядеть","разглядел","разглядела","подметить","обнаружить","обнаружил","обнаружила","приметить"],
    opposites:["не заметить","проглядеть","пропустить","не увидеть"],
    frames:["experiencer becomes aware of a person, object, or event"] },
  { id:"emotion.fear", concept:"experience_fear", category:"emotion",
    synonyms:["испугаться","испугался","испугалась","испугались","пугаться","пугается","пугаются","пугался","пугалась","струсить","перепугаться","оробеть","устрашиться"],
    opposites:["осмелеть","осмелиться","ободриться"],
    frames:["experiencer feels fear; do not infer a visible action unless stated"] },
  { id:"emotion.anger", concept:"experience_anger", category:"emotion",
    synonyms:["разозлиться","разозлился","разозлилась","рассердиться","рассердился","рассердилась","разгневаться","взбеситься","рассвирепеть"],
    opposites:["успокоиться","смягчиться","простить"],
    frames:["experiencer feels anger; intensity varies by context"] },
  { id:"speech.shout", concept:"speak_loudly", category:"speech",
    synonyms:["кричать","крикнуть","орать","заорать","вскрикнуть","гаркнуть","рявкнуть"],
    opposites:["шептать","прошептать","говорить тихо"],
    frames:["speaker produces loud speech or vocalization"] },
  { id:"speech.whisper", concept:"speak_quietly", category:"speech",
    synonyms:["шептать","прошептать","шепнуть","говорить тихо","проговорить вполголоса"],
    opposites:["кричать","крикнуть","орать","заорать"],
    frames:["speaker produces quiet speech"] },
  { id:"contact.push", concept:"apply_force_away", category:"physical_action",
    synonyms:["толкнуть","толкать","оттолкнуть","отталкивать","пихнуть","пихать"],
    opposites:["притянуть","подтянуть","потянуть к себе"],
    frames:["agent applies force to move an entity away"] },
  { id:"contact.pull", concept:"apply_force_toward", category:"physical_action",
    synonyms:["потянуть","тянуть","притянуть","подтянуть","тащить к себе"],
    opposites:["оттолкнуть","отталкивать","отпустить"],
    frames:["agent applies force to move an entity toward self or a target"] }
];

export const RUSSIAN_SEMANTIC_GROUPS = Object.freeze(groups.map(group => Object.freeze({
  ...group,
  synonyms:Object.freeze([...group.synonyms]),
  opposites:Object.freeze([...group.opposites]),
  frames:Object.freeze([...group.frames])
})));

export function normalizeSemanticPhrase(value) {
  return String(value ?? "").normalize("NFC").toLocaleLowerCase("ru")
    .replace(/ё/gu,"е").replace(/[—–]/gu,"-").replace(/\s+/gu," ").trim();
}

function occurs(text, phrase) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  return new RegExp("(^|[^а-яa-z0-9])"+escaped+"($|[^а-яa-z0-9])","u").test(text);
}

export function analyzeRussianSemanticRelations(value) {
  const text = normalizeSemanticPhrase(value);
  const matches = [];
  for (const group of RUSSIAN_SEMANTIC_GROUPS) {
    const matchedSynonyms = group.synonyms.filter(term => occurs(text, normalizeSemanticPhrase(term)));
    const matchedOpposites = group.opposites.filter(term => occurs(text, normalizeSemanticPhrase(term)));
    if (matchedSynonyms.length || matchedOpposites.length) {
      matches.push({
        id:group.id, concept:group.concept, category:group.category,
        matchedSynonyms, matchedOpposites, oppositeTerms:[...group.opposites], direction:group.direction || null,
        manner:group.manner || null, frames:[...group.frames]
      });
    }
  }
  return {
    version:RUSSIAN_SEMANTIC_RELATIONS_VERSION,
    matches,
    interpretationRules:[
      "Treat synonym lists as sense-scoped candidates, not universal substitutions.",
      "Use sentence grammar, arguments, negation, aspect, tense, and story context to select the intended sense.",
      "Opposite relations are explicit contrast signals; never replace one action with its opposite.",
      "Preserve the actor, affected entity, direction, path, manner, result, and event order.",
      "A recognized synonym may support event coverage, but it does not prove that every detail of the event was preserved.",
      "If a phrase is ambiguous, keep competing interpretations until context resolves them; do not invent missing facts."
    ]
  };
}

export function getRussianActionConcepts() {
  return RUSSIAN_SEMANTIC_GROUPS.map(({id,concept,category,direction,manner,frames}) => ({
    id, concept, category, direction:direction || null, manner:manner || null, frames:[...frames]
  }));
}
