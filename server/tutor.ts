import { buildTutorSystemInstruction, type StudentTutorContext, type TutorMode } from './ai/prompts';
import { generateAIText, isUnsafeEducationalPrompt, type AIProviderType } from './ai/service';
import { db } from './db';

export interface TutorMessageInput {
  studentId: string;
  studentName: string;
  grade: number;
  language: 'en' | 'hi';
  mode?: TutorMode;
  subjectContext?: string;
  chapterContext?: string;
  lessonContext?: string;
  lessonId?: string;
  model?: string;
  question: string;
  history: Array<{ role: 'user' | 'assistant'; message: string }>;
}

export interface TutorResponse {
  reply: string;
  provider: AIProviderType;
  model: string;
  isFallback: boolean;
  mode: TutorMode;
  suggestedFollowUps: string[];
  contextUsed: {
    grade: number;
    subjectContext: string;
    chapterContext?: string;
    lessonContext?: string;
    weakTopics: string[];
    averageAccuracy: number;
  };
}

const VALID_MODES: TutorMode[] = ['explain', 'hint', 'practice', 'mistake', 'revision', 'challenge'];

export function normalizeTutorMode(mode: unknown): TutorMode {
  return VALID_MODES.includes(mode as TutorMode) ? (mode as TutorMode) : 'explain';
}

function assembleStudentContext(input: TutorMessageInput, mode: TutorMode): StudentTutorContext {
  const progressRows = db
    .prepare('SELECT topic_key, status, best_accuracy FROM learning_progress WHERE student_id = ?')
    .all(input.studentId) as Array<{ topic_key: string; status: string; best_accuracy: number }>;

  const recs = db
    .prepare('SELECT topic_key, accuracy_snapshot FROM recommendations WHERE student_id = ?')
    .all(input.studentId) as Array<{ topic_key: string; accuracy_snapshot: number }>;

  const completedLessonsCount = progressRows.filter((r) => r.status === 'completed').length;
  const avgAcc =
    progressRows.length > 0
      ? Math.round(progressRows.reduce((acc, r) => acc + r.best_accuracy, 0) / progressRows.length)
      : 0;

  const weakSet = new Set<string>();
  const strongSet = new Set<string>();

  for (const r of recs) {
    if (r.accuracy_snapshot < 65) weakSet.add(r.topic_key);
    else if (r.accuracy_snapshot >= 78) strongSet.add(r.topic_key);
  }
  for (const p of progressRows) {
    if (p.best_accuracy > 0 && p.best_accuracy < 65) weakSet.add(p.topic_key);
    else if (p.best_accuracy >= 80) strongSet.add(p.topic_key);
  }

  let subjectContext = input.subjectContext;
  let chapterContext = input.chapterContext;
  let lessonContext = input.lessonContext;

  if (input.lessonId) {
    const lessonMeta = db
      .prepare(
        `SELECT l.title_en, l.topic_key, c.title_en as chapter_title, s.name_en as subject_name
         FROM lessons l
         JOIN chapters c ON c.id = l.chapter_id
         JOIN subjects s ON s.id = l.subject_id
         WHERE l.id = ?`
      )
      .get(input.lessonId) as
      | { title_en: string; topic_key: string; chapter_title: string; subject_name: string }
      | undefined;
    if (lessonMeta) {
      subjectContext = subjectContext || lessonMeta.subject_name;
      chapterContext = chapterContext || lessonMeta.chapter_title;
      lessonContext = lessonContext || `${lessonMeta.title_en} (${lessonMeta.topic_key})`;
    }
  }

  return {
    studentName: input.studentName,
    grade: input.grade,
    language: input.language,
    subjectContext: subjectContext || 'General Studies',
    chapterContext,
    lessonContext,
    weakTopics: Array.from(weakSet),
    strongTopics: Array.from(strongSet),
    averageAccuracy: avgAcc,
    completedLessonsCount,
    mode,
  };
}

function buildFallbackResponse(input: TutorMessageInput, ctx: StudentTutorContext): TutorResponse {
  const q = input.question.toLowerCase();
  const isHi = input.language === 'hi';
  const mode = ctx.mode;

  const baseMeta = {
    provider: 'fallback' as const,
    model: 'gyaanquest-rule-fallback',
    isFallback: true,
    mode,
    contextUsed: {
      grade: ctx.grade,
      subjectContext: ctx.subjectContext || 'General Studies',
      chapterContext: ctx.chapterContext,
      lessonContext: ctx.lessonContext,
      weakTopics: ctx.weakTopics,
      averageAccuracy: ctx.averageAccuracy,
    },
  };

  if (isUnsafeEducationalPrompt(q)) {
    return {
      ...baseMeta,
      reply: isHi
        ? 'मैं केवल आपकी पढ़ाई और स्कूल के विषयों में मदद कर सकता हूँ। आइए गणित, विज्ञान, हिंदी या अंग्रेज़ी से जुड़ा कोई सवाल पूछें!'
        : 'I am here to help you with school subjects like Mathematics, Science, English, Social Science, and Hindi. Ask me any study question!',
      suggestedFollowUps: isHi
        ? ['भिन्न (Fractions) कैसे समझें?', 'दशमलव क्या होते हैं?']
        : ['Explain fractions with roti', 'Give me a Class 7 practice question'],
    };
  }

  const topicBlob = `${q} ${(ctx.subjectContext || '').toLowerCase()} ${(ctx.lessonContext || '').toLowerCase()}`;
  const isFraction = topicBlob.includes('fraction') || topicBlob.includes('भिन्न') || topicBlob.includes('roti');
  const isDecimal = topicBlob.includes('decimal') || topicBlob.includes('दशमलव') || topicBlob.includes('paise');
  const isPlant = topicBlob.includes('photosynthesis') || topicBlob.includes('plant') || topicBlob.includes('प्रकाश');

  if (mode === 'hint') {
    const reply = isHi
      ? `${input.studentName}, चलिए सीधे उत्तर नहीं देखते—एक छोटा हिंट आज़माएँ: प्रश्न को छोटे टुकड़ों में बाँटें। पहले देखें कि कुल हिस्से कितने हैं और आपसे कितने हिस्से पूछे गए हैं। अपना पहला कदम लिखकर बताइए!`
      : `Here is a quick hint, ${input.studentName}: break the problem into two tiny steps. First identify the total whole quantity, then check what part is being asked. Tell me what first step you would try!`;
    return {
      ...baseMeta,
      reply,
      suggestedFollowUps: isHi ? ['दूसरा छोटा हिंट दो', 'इसे उदाहरण से समझाओ'] : ['Give me one more hint', 'Explain with an example'],
    };
  }

  if (mode === 'practice') {
    const reply = isFraction
      ? isHi
        ? `अभ्यास प्रश्न (कक्षा ${ctx.grade}): यदि एक रोटी के 8 बराबर टुकड़े किए जाएँ और आप 3 टुकड़े खा लें, तो बची हुई रोटी का भिन्न क्या होगा?\nA) 3/8  B) 5/8  C) 8/3  D) 5/3\nअपना उत्तर लिखें!`
        : `Practice Question (Class ${ctx.grade}): A paratha is cut into 8 equal slices and you eat 3 slices. What fraction is left?\nA) 3/8  B) 5/8  C) 8/3  D) 5/3\nReply with A, B, C, or D!`
      : isHi
        ? `अभ्यास प्रश्न (कक्षा ${ctx.grade}): ₹5 में से ₹2.50 खर्च करने पर कितने रुपये बचेंगे?\nA) ₹2.50  B) ₹3.50  C) ₹2.05  D) ₹1.50\nअपना उत्तर बताएँ!`
        : `Practice Question (Class ${ctx.grade}): You have ₹5.00 and buy a pen for ₹2.50. How much change is left?\nA) ₹2.50  B) ₹3.50  C) ₹2.05  D) ₹1.50\nReply with your choice!`;
    return {
      ...baseMeta,
      reply,
      suggestedFollowUps: isHi ? ['मेरा उत्तर जाँचो', 'एक और प्रश्न पूछो'] : ['Check my answer', 'Give me a harder question'],
    };
  }

  if (mode === 'mistake') {
    const reply = isHi
      ? `कोई बात नहीं ${input.studentName}! गलती से ही सबसे अच्छी सीख मिलती है। अक्सर भ्रम तब होता है जब हम अंश (ऊपर) और हर (नीचे) को आपस में मिला देते हैं। नीचे की संख्या हमेशा कुल बराबर हिस्से बताती है—उसे बिना बदले ऊपर के हिस्सों की तुलना करें। आप कौन सा उत्तर चुने थे?`
      : `No worries, ${input.studentName}—mistakes help our brain grow! A common mix-up happens when we compare numerators and denominators at the same time. Remember: the bottom number (or unit place) stays fixed while we count equal parts. Share what answer you picked and we will spot the exact step together!`;
    return {
      ...baseMeta,
      reply,
      suggestedFollowUps: isHi ? ['सही तरीका कदम-दर-कदम बताओ', 'ऐसा ही एक आसान सवाल दो'] : ['Walk me through step by step', 'Give me a similar practice question'],
    };
  }

  if (mode === 'revision') {
    const reply = isHi
      ? `त्वरित दोहराव (${ctx.subjectContext}):\n• मुख्य नियम को रोज़मर्रा के उदाहरण (रोटी या रुपये-पैसे) से जोड़ें।\n• समान इकाइयों या हर (Denominator) को बराबर रखें।\n• हर कदम के बाद उत्तर की व्यावहारिक जाँच करें।\nयाददाश्त जाँच: 2/4 का सरल रूप क्या होगा?`
      : `Quick 3-Point Revision (${ctx.subjectContext}):\n• Always picture the whole item first (1 roti, ₹1, or 1 leaf).\n• Keep units or denominators matching before adding or comparing.\n• Double-check if your answer makes everyday sense.\nMemory check: What is 2/4 in simplest form?`;
    return {
      ...baseMeta,
      reply,
      suggestedFollowUps: isHi ? ['1/2 सही है क्या?', 'इस पाठ का क्विज़ पूछो'] : ['Is it 1/2?', 'Quiz me on this chapter'],
    };
  }

  if (mode === 'challenge') {
    const reply = isHi
      ? `चुनौती प्रश्न (कक्षा ${ctx.grade}): मीरा के पास 12 आम हैं। उसने 1/3 आम अपनी दादी को और 1/4 आम अपने भाई को दिए। अब मीरा के पास कितने आम बचे? सोचकर अपना तरीका बताएँ!`
      : `Challenge Quest (Class ${ctx.grade}): Meera picked 12 mangoes from the orchard. She gave 1/3 of them to her grandmother and 1/4 of them to her brother. How many mangoes does Meera have left? Show your steps!`;
    return {
      ...baseMeta,
      reply,
      suggestedFollowUps: isHi ? ['पहला हिंट दो', 'क्या उत्तर 5 आम है?'] : ['Give me a small hint', 'Is the answer 5 mangoes?'],
    };
  }

  if (isFraction) {
    return {
      ...baseMeta,
      reply: isHi
        ? `नमस्ते ${input.studentName}! मान लीजिए आपके पास एक गोल रोटी है। आप उसे 4 बराबर टुकड़ों में काटते हैं। अगर आपने 1 टुकड़ा खाया, तो आपने 1/4 रोटी खाई! ऊपर की संख्या (1) को अंश (Numerator) और नीचे की संख्या (4) को हर (Denominator) कहते हैं।\n\nअब आप सोचकर बताइए: अगर आप 4 में से 3 टुकड़े खाएँ, तो भिन्न क्या होगा?`
        : `Great question, ${input.studentName}! Imagine you have 1 fresh roti. You cut it into 4 equal pieces. If you eat 1 piece, you ate 1/4 of the roti! The top number (1) is the numerator, and the bottom number (4) is the denominator (total equal pieces).\n\nQuick check: If you share 2 of those 4 pieces with your friend, what fraction did your friend get?`,
      suggestedFollowUps: isHi
        ? ['2/4 और 1/2 बराबर क्यों हैं?', 'भिन्न जोड़ने का एक सवाल दो']
        : ['Why is 2/4 equal to 1/2?', 'Give me a fraction practice problem'],
    };
  }

  if (isDecimal) {
    return {
      ...baseMeta,
      reply: isHi
        ? `दशमलव को पैसों से समझना बहुत आसान है! 1 रुपये में 100 पैसे होते हैं। तो 50 पैसे = ₹0.50, यानी आधा रुपया। दशमलव बिंदु (.) पूरे हिस्से और छोटे हिस्से को अलग करता है।\n\nसोचकर बताइए: 2 रुपये 75 पैसे को दशमलव में कैसे लिखेंगे?`
        : `Think of decimals like Rupees and Paise! 1 Rupee = 100 Paise. So 50 paise is ₹0.50 (half a rupee), and 25 paise is ₹0.25.\n\nTry this check: How would you write 3 Rupees and 50 Paise as a decimal?`,
      suggestedFollowUps: isHi
        ? ['0.5 और 0.05 में क्या अंतर है?', 'एक अभ्यास प्रश्न पूछो']
        : ['What is the difference between 0.5 and 0.05?', 'Give me a decimal quiz question'],
    };
  }

  if (isPlant) {
    return {
      ...baseMeta,
      reply: isHi
        ? `पौधे अपना खाना खुद बनाते हैं, बिल्कुल किसी छोटी रसोई की तरह! पत्तियाँ सूरज की रोशनी, हवा से कार्बन डाइऑक्साइड और जड़ों से पानी लेकर भोजन (ग्लूकोज़) और ऑक्सीजन बनाती हैं। इसे प्रकाश संश्लेषण (Photosynthesis) कहते हैं।\n\nबताइए: पत्तियों का हरा रंग किस वजह से होता है?`
        : `Leaves are like tiny solar kitchens for plants! Using sunlight, water from roots, and carbon dioxide from the air, leaves make food (glucose) and release oxygen. That process is called photosynthesis.\n\nQuick check: What green pigment inside leaves catches sunlight?`,
      suggestedFollowUps: isHi
        ? ['क्लोरोफिल क्या करता है?', 'विज्ञान का एक सवाल पूछो']
        : ['What does chlorophyll do?', 'Test me on plant nutrition'],
    };
  }

  return {
    ...baseMeta,
    reply: isHi
      ? `अच्छा सवाल है, ${input.studentName} (कक्षा ${ctx.grade})! ${ctx.weakTopics.length > 0 ? `मैं देख रहा हूँ कि आप ${ctx.weakTopics[0]} पर भी मेहनत कर रहे हैं। ` : ''}चलिए इसे छोटे कदमों में समझते हैं: पहले सोचें कि यह बात हमारे रोज़मर्रा के जीवन—जैसे बाज़ार, खेत, या रसोई—में कहाँ दिखती है। आप किस खास हिस्से पर अटके हैं?`
      : `Good thinking, ${input.studentName} (Class ${ctx.grade})! ${ctx.weakTopics.length > 0 ? `I also see you are strengthening ${ctx.weakTopics[0]}. ` : ''}Let's break "${input.question}" down step by step using an everyday example—like sharing rotis or counting change at a shop. Which part feels confusing so I can guide you?`,
    suggestedFollowUps: isHi
      ? ['इसे एक उदाहरण से समझाओ', 'मुझसे एक आसान सवाल पूछो']
      : ['Explain with a real-life Indian example', 'Give me a practice question'],
  };
}

export async function askGyaanMitra(input: TutorMessageInput): Promise<TutorResponse> {
  const mode = normalizeTutorMode(input.mode);
  const ctx = assembleStudentContext(input, mode);
  const fallback = buildFallbackResponse(input, ctx);

  if (isUnsafeEducationalPrompt(input.question)) {
    return fallback;
  }

  const systemInstruction = buildTutorSystemInstruction(ctx);
  const recentHistory = input.history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Student' : 'GyaanMitra'}: ${m.message}`)
    .join('\n');

  const prompt = recentHistory
    ? `Recent conversation:\n${recentHistory}\n\nStudent (${input.studentName}, Class ${input.grade}): ${input.question}`
    : `Student (${input.studentName}, Class ${input.grade}): ${input.question}`;

  const aiResult = await generateAIText({
    systemInstruction,
    prompt,
    fallbackText: fallback.reply,
    preferredModel: input.model,
  });

  if (aiResult.isFallback) {
    return fallback;
  }

  const followUpsByMode: Record<TutorMode, { en: string[]; hi: string[] }> = {
    explain: {
      en: ['Give me a practice question', 'Show another Indian example', 'Give me a quick revision'],
      hi: ['अभ्यास के लिए 1 प्रश्न पूछो', 'एक और भारतीय उदाहरण दो', 'त्वरित दोहराव कराओ'],
    },
    hint: {
      en: ['Give me one more hint', 'Check my answer', 'Explain the full concept'],
      hi: ['एक और छोटा हिंट दो', 'मेरा उत्तर जाँचो', 'पूरा नियम समझाओ'],
    },
    practice: {
      en: ['Check my answer', 'Give me a hint first', 'Challenge me with a harder one'],
      hi: ['मेरा उत्तर जाँचो', 'पहले छोटा हिंट दो', 'एक कठिन चुनौती दो'],
    },
    mistake: {
      en: ['Give me a similar practice question', 'Quick 3-point revision', 'Thank you, I get it!'],
      hi: ['ऐसा ही एक अभ्यास प्रश्न दो', '3 बिंदुओं में दोहराव कराओ', 'अब समझ आ गया!'],
    },
    revision: {
      en: ['Test me with a practice question', 'Challenge me!', 'Explain one weak point'],
      hi: ['अभ्यास प्रश्न पूछो', 'चुनौती प्रश्न दो!', 'एक कठिन हिस्सा समझाओ'],
    },
    challenge: {
      en: ['Give me a small hint', 'Check my solution', 'Explain the trick'],
      hi: ['एक छोटा हिंट दो', 'मेरा हल जाँचो', 'सही तरीका समझाओ'],
    },
  };

  return {
    reply: aiResult.text,
    provider: aiResult.provider,
    model: aiResult.model,
    isFallback: false,
    mode,
    suggestedFollowUps: followUpsByMode[mode][input.language],
    contextUsed: fallback.contextUsed,
  };
}
