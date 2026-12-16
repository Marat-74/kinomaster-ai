/**
 * Reviewed starter vocabulary for contemporary Russian youth / internet slang.
 *
 * This is intentionally versioned data, not a claim to be exhaustive or
 * permanently current. Meanings are contextual hypotheses; unknown slang must
 * remain available for contextual interpretation by the language model.
 */
export const RUSSIAN_YOUTH_SLANG_VERSION = "2026.12.0";

export const RUSSIAN_YOUTH_SLANG = [
  {
    id: "slang_cringe",
    term: "кринж",
    triggers: ["кринж", "кринжово", "кринжовый", "кринжануть"],
    meanings: [
      { meaning: "неловкость или стыд за чужое либо своё поведение", cues: ["стыдно", "неловко", "поступок", "сказал", "сделал"] },
      { meaning: "что-то неприятное, неудачное или вызывающее отторжение", cues: ["фу", "ужас", "не нравится", "отстой"] }
    ],
    pragmatic: "negative_evaluation",
    register: "youth_internet",
    status: "widely_used_but_context_dependent",
    notes: "Не трактовать как буквальное физическое действие."
  },
  {
    id: "slang_vibe",
    term: "вайб",
    triggers: ["вайб", "вайбовый", "вайбово", "поймать вайб"],
    meanings: [{ meaning: "общее настроение, атмосфера или ощущение от человека, места, музыки или ситуации", cues: ["атмосфера", "музыка", "место", "человек", "настроение"] }],
    pragmatic: "mood_or_atmosphere",
    register: "youth_internet",
    status: "widely_used"
  },
  {
    id: "slang_imba",
    term: "имба",
    triggers: ["имба", "имбовый", "имбово"],
    meanings: [{ meaning: "необычно сильная, удачная или очень хорошая вещь; первоначально игровой жаргон", cues: ["игра", "персонаж", "вещь", "круто", "сильно"] }],
    pragmatic: "strong_positive_evaluation",
    register: "youth_gaming_internet",
    status: "widely_used"
  },
  {
    id: "slang_rofl",
    term: "рофл",
    triggers: ["рофл", "рофлить", "рофлит", "рофлил", "рофлишь", "по рофлу"],
    meanings: [
      { meaning: "шутка, прикол или действие несерьёзно, ради смеха", cues: ["шутка", "смешно", "прикол", "несерьёзно"] },
      { meaning: "смеяться или подшучивать", cues: ["смеётся", "хохочет", "издевается"] }
    ],
    pragmatic: "humor_or_teasing",
    register: "youth_internet",
    status: "widely_used"
  },
  {
    id: "slang_chill",
    term: "чиллить",
    triggers: ["чиллить", "чиллю", "чиллим", "чиллит", "чиллишь", "чиллил", "чиллила", "чиллили", "почиллить"],
    meanings: [{ meaning: "спокойно отдыхать, расслабляться, ничего срочного не делать", cues: ["дома", "отдых", "диван", "выходной", "спокойно"] }],
    pragmatic: "rest_or_relaxation",
    register: "youth_internet",
    status: "widely_used"
  },
  {
    id: "slang_toxic",
    term: "токсик",
    triggers: ["токсик", "токсика", "токсичный", "токсичная", "токсично", "токсичить"],
    meanings: [{ meaning: "человек или поведение, которое систематически отравляет общение, унижает или давит", cues: ["общение", "отношения", "оскорбляет", "давит", "обижается"] }],
    pragmatic: "social_negative_evaluation",
    register: "youth_internet",
    status: "widely_used"
  },
  {
    id: "slang_base",
    term: "база",
    triggers: ["база", "базировано", "базированный", "это база"],
    meanings: [{ meaning: "одобрение высказывания как правильного, здравого или смелого", cues: ["согласен", "правильно", "точно", "сказал"] }],
    pragmatic: "approval_or_agreement",
    register: "youth_internet",
    status: "widely_used",
    notes: "Слово имеет и обычное буквальное значение места хранения или основы."
  },
  {
    id: "slang_zhiza",
    term: "жиза",
    triggers: ["жиза", "жизненно", "жизненно прям", "это жиза"],
    meanings: [{ meaning: "узнаваемая жизненная ситуация, с которой говорящий сталкивался сам", cues: ["у меня", "тоже", "бывает", "знакомо"] }],
    pragmatic: "relatability",
    register: "youth_internet",
    status: "widely_used"
  },
  {
    id: "slang_skuf",
    term: "скуф",
    triggers: ["скуф", "скуфский", "скуфом"],
    meanings: [{ meaning: "ироничный интернет-ярлык для мужчины, которого описывают как запустившего себя, бытового или немодного", cues: ["внешность", "одежда", "возраст", "мем", "ирония"] }],
    pragmatic: "teasing_or_stereotype",
    register: "youth_internet",
    status: "context_sensitive",
    notes: "Может быть самоиронией или оскорблением; не приписывать персонажу черты без контекста."
  },
  {
    id: "slang_sigma",
    term: "сигма",
    triggers: ["сигма", "сигма-бой", "сигма бой", "сигма-мужчина"],
    meanings: [{ meaning: "мемный образ независимого, самоуверенного одиночки, который действует по своим правилам", cues: ["одиночка", "сам", "независимый", "мем", "крутой"] }],
    pragmatic: "meme_archetype_or_praise",
    register: "youth_internet",
    status: "meme_driven"
  },
  {
    id: "slang_slay",
    term: "слэй",
    triggers: ["слэй", "слей", "слэйно", "слэй queen"],
    meanings: [{ meaning: "восхищённая похвала за эффектный образ, выступление или удачное действие", cues: ["образ", "выступление", "красиво", "получилось"] }],
    pragmatic: "enthusiastic_praise",
    register: "youth_internet",
    status: "context_sensitive"
  },
  {
    id: "slang_delulu",
    term: "делулу",
    triggers: ["делулу", "делюлю", "делулу-режим"],
    meanings: [{ meaning: "ироничное обозначение самообмана, чрезмерных фантазий или нереалистичных ожиданий", cues: ["мечтает", "фантазирует", "надеется", "реальность"] }],
    pragmatic: "ironic_self_deception",
    register: "youth_internet",
    status: "emerging_or_meme_driven"
  },
  {
    id: "slang_krash",
    term: "краш",
    triggers: ["краш", "мой краш", "крашиться"],
    meanings: [{ meaning: "человек, который очень нравится или в которого влюблены; иногда сильная симпатия", cues: ["нравится", "влюбился", "симпатия", "смотрит"] }],
    pragmatic: "attraction",
    register: "youth_internet",
    status: "widely_used"
  },
  {
    id: "slang_chad",
    term: "чад",
    triggers: ["чад", "чед", "чадовый"],
    meanings: [{ meaning: "мемный образ уверенного, сильного или эффектного мужчины", cues: ["уверенный", "сильный", "мем", "противопоставление"] }],
    pragmatic: "meme_archetype",
    register: "youth_internet",
    status: "meme_driven"
  },
  {
    id: "slang_norm",
    term: "норм",
    triggers: ["норм", "нормас", "нормально", "всё норм"],
    meanings: [{ meaning: "приемлемо, хорошо или без проблем; оценка может быть сдержанной или равнодушной", cues: ["как дела", "качество", "ответ", "всё хорошо"] }],
    pragmatic: "mild_approval_or_reassurance",
    register: "colloquial",
    status: "longstanding"
  },
  {
    id: "slang_kek",
    term: "кек",
    triggers: ["кек", "кекнул", "кекать"],
    meanings: [{ meaning: "интернет-реакция на смешное, нелепое или ироничное событие", cues: ["смешно", "мем", "ирония", "ответ"] }],
    pragmatic: "ironic_laughter",
    register: "youth_gaming_internet",
    status: "context_sensitive"
  },
  {
    id: "slang_pov",
    term: "пов",
    triggers: ["пов", "pov", "пов: "],
    meanings: [{ meaning: "обозначение точки зрения или ситуации, в которую мысленно помещают зрителя", cues: ["представь", "ты", "ситуация", "видео", "сцена"] }],
    pragmatic: "point_of_view_format",
    register: "social_media",
    status: "widely_used"
  },
  {
    id: "slang_flex",
    term: "флекс",
    triggers: ["флекс", "флексить", "флексю", "флексишь", "флексит", "флексил", "флексила", "флексили", "зафлексить", "зафлексил", "зафлексила", "зафлексили"],
    meanings: [
      { meaning: "демонстративно хвастаться вещами, успехом или возможностями", cues: ["деньги", "одежда", "машина", "покупка", "похвастался"] },
      { meaning: "танцевать или двигаться под музыку", cues: ["танец", "музыка", "движения", "клуб"] }
    ],
    pragmatic: "showing_off_or_dancing",
    register: "youth_internet",
    status: "context_dependent"
  },
  {
    id: "slang_hype",
    term: "хайп",
    triggers: ["хайп", "хайповый", "хайпить", "хайпануть"],
    meanings: [{ meaning: "резкий всплеск внимания и обсуждения; иногда попытка привлечь внимание любой ценой", cues: ["популярность", "обсуждают", "вирусный", "скандал"] }],
    pragmatic: "attention_or_popularity",
    register: "internet",
    status: "widely_used"
  },
  {
    id: "slang_gaslight",
    term: "газлайтинг",
    triggers: ["газлайтинг", "газлайтить", "газлайтит", "газлайтер"],
    meanings: [{ meaning: "манипуляция, при которой человека заставляют сомневаться в собственной памяти или восприятии", cues: ["ты придумал", "этого не было", "память", "сомневаться"] }],
    pragmatic: "manipulation",
    register: "internet_psychology",
    status: "context_sensitive",
    notes: "Не использовать как синоним любой ссоры или несогласия."
  },
  {
    id: "slang_kringe_dead",
    term: "кринге",
    triggers: ["кринге", "кринжанул"],
    meanings: [{ meaning: "вариант разговорного образования от «кринж», обычно о неловкости или стыде", cues: ["стыдно", "неловко", "поступок"] }],
    pragmatic: "negative_evaluation",
    register: "youth_internet",
    status: "variant_or_morphological_form"
  },
  {
    id: "slang_del",
    term: "изи",
    triggers: ["изи", "изи катка", "изи-пизи"],
    meanings: [{ meaning: "легко, без труда; иногда насмешливо о слишком простой победе", cues: ["победа", "игра", "задача", "легко"] }],
    pragmatic: "ease_or_boast",
    register: "gaming_internet",
    status: "widely_used"
  },
  {
    id: "slang_rage",
    term: "рейдж",
    triggers: ["рейдж", "рейджить", "рейджит", "зарейджил"],
    meanings: [{ meaning: "сильная вспышка злости или эмоциональный срыв, часто в игре или споре", cues: ["злится", "игра", "проиграл", "кричит"] }],
    pragmatic: "anger_outburst",
    register: "gaming_internet",
    status: "context_sensitive"
  },
  {
    id: "slang_ghost",
    term: "игнорить",
    triggers: ["игнорить", "игнорю", "игнорит", "заигнорил", "заигнорила"],
    meanings: [{ meaning: "намеренно не отвечать или не замечать человека или сообщение", cues: ["сообщение", "звонок", "ответ", "переписка"] }],
    pragmatic: "social_avoidance",
    register: "colloquial_internet",
    status: "widely_used"
  },
  {
    id: "slang_cancel",
    term: "отменить",
    triggers: ["отменили", "отменяют", "кэнсел", "кэнселить"],
    meanings: [{ meaning: "публично осудить человека или бренд и призвать отказаться от поддержки", cues: ["скандал", "публично", "бойкот", "соцсети"] }],
    pragmatic: "public_disapproval",
    register: "social_media",
    status: "context_sensitive",
    notes: "Обычное значение глагола «отменить» сохраняется; сленговое значение определяется контекстом."
  },
  {"id":"slang_chill_derived","term":"зачиллить","triggers":["зачиллить","зачиллил","зачиллила","зачиллили"],"meanings":[{"meaning":"спокойно отдохнуть или расслабиться","cues":["лавочка","дом","отдых","спокойно","вечер"]}],"pragmatic":"rest_or_relaxation","register":"youth_internet","status":"widely_used"},
  {"id":"slang_scam","term":"скам","triggers":["скам","заскамить","заскамил","заскамила","заскамили","скамить"],"meanings":[{"meaning":"обмануть или провести ради выгоды","cues":["деньги","пирожки","сосед","сделка","обман"]}],"pragmatic":"deception","register":"internet","status":"widely_used"},
  {"id":"slang_dvizh","term":"движ","triggers":["движ","движуха","движняк"],"meanings":[{"meaning":"активность, событие, компания или происходящая ситуация","cues":["вечеринка","событие","компания","ситуация","не зашел"]}],"pragmatic":"activity_or_scene","register":"youth_internet","status":"widely_used"},
  {"id":"slang_fail","term":"фейл","triggers":["фейл","фейлить","зафейлил","зафейлила"],"meanings":[{"meaning":"неудача, провал или ошибка","cues":["план","результат","ошибка","не получилось"]}],"pragmatic":"failure","register":"internet","status":"widely_used"},
  {"id":"slang_leave_game","term":"ливнуть","triggers":["ливнуть","ливнул","ливнула","ливнули","ливануть"],"meanings":[{"meaning":"уйти или покинуть место, разговор, игру или группу","cues":["двор","игра","чат","до прихода","свалить"]}],"pragmatic":"departure","register":"gaming_internet","status":"widely_used"},
  {"id":"slang_approve","term":"апрув","triggers":["апрув","апрувить","заапрувить","заапрувил","заапрувила","заапрувили"],"meanings":[{"meaning":"одобрить, согласовать или подтвердить","cues":["идея","план","согласовать","решение"]}],"pragmatic":"approval","register":"work_internet","status":"widely_used"},
  {"id":"slang_test","term":"затестить","triggers":["затестить","затестил","затестила","затестили","тестануть"],"meanings":[{"meaning":"проверить или опробовать на практике","cues":["способ","новый","проверить","попробовать"]}],"pragmatic":"testing","register":"internet","status":"widely_used"},
  {"id":"slang_ruin","term":"заруинить","triggers":["заруинить","заруинил","заруинила","заруинили","руинить","руинит"],"meanings":[{"meaning":"испортить, сорвать или разрушить план/результат","cues":["план","катка","результат","гогот"]}],"pragmatic":"sabotage_or_failure","register":"gaming_internet","status":"widely_used"},
  {"id":"slang_top","term":"топ","triggers":["топ","топовый","топчик"],"meanings":[{"meaning":"очень хороший, качественный или высоко оценённый","cues":["результат","идея","план","качество"]}],"pragmatic":"positive_evaluation","register":"internet","status":"widely_used","notes":"Слово может обозначать верхнюю часть/позицию; оценочный смысл зависит от контекста."},
  {"id":"slang_bait","term":"закинуть удочку","triggers":["закинуть удочку","закинул удочку","закинула удочку"],"meanings":[{"meaning":"осторожно намекнуть или прощупать интерес к предложению","cues":["насчет","насчёт","вторая порция","предложение"]}],"pragmatic":"probe_interest","register":"colloquial_internet","status":"contextual_idiom"},
  {"id":"slang_ban","term":"бан","triggers":["бан","словить бан","словил бан","словила бан","получить бан"],"meanings":[{"meaning":"запрет или блокировка доступа/участия","cues":["чат","игра","сосед","доступ","запрет"]}],"pragmatic":"restriction","register":"internet","status":"widely_used"},
  {"id":"slang_feature","term":"фича","triggers":["фича","это не баг а фича","не баг а фича"],"meanings":[{"meaning":"особенность или функция, иногда иронично представленная вместо недостатка","cues":["баг","особенность","функция"]}],"pragmatic":"reframing","register":"internet","status":"widely_used"},
  {"id":"slang_dushnit","term":"душнить","triggers":["душнить","душнит","душнил","душнила","душнили"],"meanings":[{"meaning":"занудно спорить, придираться или чрезмерно подробно поучать","cues":["комменты","комментарии","спор","придирается"]}],"pragmatic":"pedantry","register":"youth_internet","status":"widely_used"},
  {"id":"slang_ap","term":"апнуть","triggers":["апнуть","апнул","апнула","апнули","апает"],"meanings":[{"meaning":"повысить, улучшить или усилить показатель/состояние","cues":["настроение","уровень","скилл","результат"]}],"pragmatic":"increase_or_improve","register":"gaming_internet","status":"widely_used"},
  {"id":"slang_force","term":"форсить","triggers":["форсить","форсит","форсил","форсила","форсили","зафорсить"],"meanings":[{"meaning":"активно и навязчиво продвигать, повторять или распространять тему","cues":["история","мем","тема","комментарии","хватит"]}],"pragmatic":"repeated_promotion","register":"social_media","status":"widely_used"},
  {"id":"slang_send_photo","term":"закинуть фотку","triggers":["закинуть фотку","закинул фотку","закинула фотку","скинуть фотку","скинул фотку"],"meanings":[{"meaning":"неформально отправить фотографию в чат или адресату","cues":["чат","сообщение","пирожки"]}],"pragmatic":"send_media","register":"colloquial_internet","status":"widely_used"},
  {"id":"slang_chill_derived","term":"зачиллить","triggers":["зачиллить","зачиллил","зачиллила","зачиллили"],"meanings":[{"meaning":"спокойно отдохнуть или расслабиться","cues":["лавочка","дом","отдых","спокойно","вечер"]}],"pragmatic":"rest_or_relaxation","register":"youth_internet","status":"widely_used"},
  {"id":"slang_scam","term":"скам","triggers":["скам","заскамить","заскамил","заскамила","заскамили","скамить"],"meanings":[{"meaning":"обмануть или провести ради выгоды","cues":["деньги","пирожки","сосед","сделка","обман"]}],"pragmatic":"deception","register":"internet","status":"widely_used"},
  {"id":"slang_dvizh","term":"движ","triggers":["движ","движуха","движняк"],"meanings":[{"meaning":"активность, событие, компания или происходящая ситуация","cues":["вечеринка","событие","компания","ситуация","не зашел"]}],"pragmatic":"activity_or_scene","register":"youth_internet","status":"widely_used"},
  {"id":"slang_fail","term":"фейл","triggers":["фейл","фейлить","зафейлил","зафейлила"],"meanings":[{"meaning":"неудача, провал или ошибка","cues":["план","результат","ошибка","не получилось"]}],"pragmatic":"failure","register":"internet","status":"widely_used"},
  {"id":"slang_leave_game","term":"ливнуть","triggers":["ливнуть","ливнул","ливнула","ливнули","ливануть"],"meanings":[{"meaning":"уйти или покинуть место, разговор, игру или группу","cues":["двор","игра","чат","до прихода","свалить"]}],"pragmatic":"departure","register":"gaming_internet","status":"widely_used"},
  {"id":"slang_approve","term":"апрув","triggers":["апрув","апрувить","заапрувить","заапрувил","заапрувила","заапрувили"],"meanings":[{"meaning":"одобрить, согласовать или подтвердить","cues":["идея","план","согласовать","решение"]}],"pragmatic":"approval","register":"work_internet","status":"widely_used"},
  {"id":"slang_test","term":"затестить","triggers":["затестить","затестил","затестила","затестили","тестануть"],"meanings":[{"meaning":"проверить или опробовать на практике","cues":["способ","новый","проверить","попробовать"]}],"pragmatic":"testing","register":"internet","status":"widely_used"},
  {"id":"slang_ruin","term":"заруинить","triggers":["заруинить","заруинил","заруинила","заруинили","руинить","руинит"],"meanings":[{"meaning":"испортить, сорвать или разрушить план/результат","cues":["план","катка","результат","гогот"]}],"pragmatic":"sabotage_or_failure","register":"gaming_internet","status":"widely_used"},
  {"id":"slang_top","term":"топ","triggers":["топ","топовый","топчик"],"meanings":[{"meaning":"очень хороший, качественный или высоко оценённый","cues":["результат","идея","план","качество"]}],"pragmatic":"positive_evaluation","register":"internet","status":"widely_used","notes":"Слово может обозначать верхнюю часть/позицию; оценочный смысл зависит от контекста."},
  {"id":"slang_bait","term":"закинуть удочку","triggers":["закинуть удочку","закинул удочку","закинула удочку"],"meanings":[{"meaning":"осторожно намекнуть или прощупать интерес к предложению","cues":["насчет","насчёт","вторая порция","предложение"]}],"pragmatic":"probe_interest","register":"colloquial_internet","status":"contextual_idiom"},
  {"id":"slang_ban","term":"бан","triggers":["бан","словить бан","словил бан","словила бан","получить бан"],"meanings":[{"meaning":"запрет или блокировка доступа/участия","cues":["чат","игра","сосед","доступ","запрет"]}],"pragmatic":"restriction","register":"internet","status":"widely_used"},
  {"id":"slang_feature","term":"фича","triggers":["фича","это не баг а фича","не баг а фича"],"meanings":[{"meaning":"особенность или функция, иногда иронично представленная вместо недостатка","cues":["баг","особенность","функция"]}],"pragmatic":"reframing","register":"internet","status":"widely_used"},
  {"id":"slang_dushnit","term":"душнить","triggers":["душнить","душнит","душнил","душнила","душнили"],"meanings":[{"meaning":"занудно спорить, придираться или чрезмерно подробно поучать","cues":["комменты","комментарии","спор","придирается"]}],"pragmatic":"pedantry","register":"youth_internet","status":"widely_used"},
  {"id":"slang_ap","term":"апнуть","triggers":["апнуть","апнул","апнула","апнули","апает"],"meanings":[{"meaning":"повысить, улучшить или усилить показатель/состояние","cues":["настроение","уровень","скилл","результат"]}],"pragmatic":"increase_or_improve","register":"gaming_internet","status":"widely_used"},
  {"id":"slang_force","term":"форсить","triggers":["форсить","форсит","форсил","форсила","форсили","зафорсить"],"meanings":[{"meaning":"активно и навязчиво продвигать, повторять или распространять тему","cues":["история","мем","тема","комментарии","хватит"]}],"pragmatic":"repeated_promotion","register":"social_media","status":"widely_used"},
  {"id":"slang_send_photo","term":"закинуть фотку","triggers":["закинуть фотку","закинул фотку","закинула фотку","скинуть фотку","скинул фотку"],"meanings":[{"meaning":"неформально отправить фотографию в чат или адресату","cues":["чат","сообщение","пирожки"]}],"pragmatic":"send_media","register":"colloquial_internet","status":"widely_used"}
];

export function getRussianYouthSlangStats() {
  const byRegister = {};
  const byStatus = {};
  for (const entry of RUSSIAN_YOUTH_SLANG) {
    byRegister[entry.register] = (byRegister[entry.register] || 0) + 1;
    byStatus[entry.status] = (byStatus[entry.status] || 0) + 1;
  }
  return {
    version: RUSSIAN_YOUTH_SLANG_VERSION,
    entryCount: RUSSIAN_YOUTH_SLANG.length,
    byRegister,
    byStatus
  };
}
