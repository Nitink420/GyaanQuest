import { Type } from '@google/genai';
import { buildQuizGenerationPrompt } from './prompts';
import { generateAIJson, type AIProviderType } from './service';

export interface GeneratedQuestionItem {
  id: string;
  question: string;
  options: string[];
  correct_answer: string;
  hint: string;
  explanation: string;
}

export interface ValidatedQuizPayload {
  topic: string;
  difficulty: 'easy' | 'medium' | 'hard';
  language: 'en' | 'hi';
  provider: AIProviderType;
  model: string;
  isFallback: boolean;
  questions: GeneratedQuestionItem[];
}

interface RawAIQuizResponse {
  questions?: Array<{
    question?: string;
    options?: string[];
    correct_answer?: string;
    hint?: string;
    explanation?: string;
  }>;
}

const QUIZ_BANK_FALLBACK_EN: Record<string, GeneratedQuestionItem[]> = {
  Fractions: [
    {
      id: 'fb-frac-1',
      question: 'What is 1/2 + 1/2?',
      options: ['1', '2', '1/4', '2/4'],
      correct_answer: '1',
      hint: 'Two halves of a roti put together make how many whole rotis?',
      explanation: 'Two halves (1/2 + 1/2 = 2/2) make 1 whole.',
    },
    {
      id: 'fb-frac-2',
      question: 'Which fraction is equivalent to 2/4?',
      options: ['1/2', '3/4', '1/4', '2/3'],
      correct_answer: '1/2',
      hint: 'Divide both top and bottom of 2/4 by 2.',
      explanation: 'Dividing numerator and denominator of 2/4 by 2 gives 1/2.',
    },
    {
      id: 'fb-frac-3',
      question: 'A guava is cut into 6 equal pieces. If you share 2 pieces, what fraction remains?',
      options: ['4/6', '2/6', '3/6', '5/6'],
      correct_answer: '4/6',
      hint: 'Subtract 2 shared pieces from 6 total pieces.',
      explanation: '6 - 2 = 4 pieces left out of 6, which is 4/6.',
    },
    {
      id: 'fb-frac-4',
      question: 'What is 3/5 - 1/5?',
      options: ['2/5', '4/5', '2/10', '1/5'],
      correct_answer: '2/5',
      hint: 'Keep the denominator 5 the same and subtract the numerators.',
      explanation: '3/5 - 1/5 = (3 - 1)/5 = 2/5.',
    },
    {
      id: 'fb-frac-5',
      question: 'Which fraction is larger: 3/4 or 1/4?',
      options: ['3/4', '1/4', 'Both are equal', 'Cannot compare'],
      correct_answer: '3/4',
      hint: 'When denominators are equal, compare the numerators (3 vs 1).',
      explanation: '3 equal parts out of 4 is greater than 1 part out of 4.',
    },
  ],
  Decimals: [
    {
      id: 'fb-dec-1',
      question: 'How is 4 Rupees and 50 Paise written as a decimal?',
      options: ['₹4.50', '₹4.05', '₹45.0', '₹0.45'],
      correct_answer: '₹4.50',
      hint: '50 paise is half a rupee (50/100).',
      explanation: '4 whole rupees and 50 paise equals ₹4.50.',
    },
    {
      id: 'fb-dec-2',
      question: 'What is 1.5 + 2.5?',
      options: ['4.0', '3.10', '3.5', '4.5'],
      correct_answer: '4.0',
      hint: 'Add 0.5 + 0.5 first to make 1 whole.',
      explanation: '1.5 + 2.5 = 4.0.',
    },
    {
      id: 'fb-dec-3',
      question: 'Which decimal is the largest?',
      options: ['0.75', '0.57', '0.09', '0.7'],
      correct_answer: '0.75',
      hint: 'Compare tenths first, then hundredths (0.7 = 0.70).',
      explanation: '0.75 is greater than 0.70, 0.57, and 0.09.',
    },
    {
      id: 'fb-dec-4',
      question: 'What is 5.0 - 1.25?',
      options: ['3.75', '4.25', '3.25', '4.75'],
      correct_answer: '3.75',
      hint: 'Think of ₹5 minus ₹1 and 25 paise.',
      explanation: '5.00 - 1.25 = 3.75.',
    },
  ],
  'Plant Nutrition': [
    {
      id: 'fb-sci-1',
      question: 'Which pigment captures sunlight in green leaves?',
      options: ['Chlorophyll', 'Stomata', 'Glucose', 'Nitrogen'],
      correct_answer: 'Chlorophyll',
      hint: 'It is the pigment that gives leaves their green colour.',
      explanation: 'Chlorophyll absorbs solar energy to drive photosynthesis.',
    },
    {
      id: 'fb-sci-2',
      question: 'Through which tiny pores do leaves take in carbon dioxide?',
      options: ['Stomata', 'Roots', 'Seeds', 'Petals'],
      correct_answer: 'Stomata',
      hint: 'They are microscopic openings usually on the underside of leaves.',
      explanation: 'Stomata allow gases like CO2 and O2 to pass in and out.',
    },
    {
      id: 'fb-sci-3',
      question: 'What food do plants produce during photosynthesis?',
      options: ['Glucose', 'Salt', 'Carbon', 'Iron'],
      correct_answer: 'Glucose',
      hint: 'It is a simple sugar that gives the plant energy.',
      explanation: 'Plants convert sunlight, water, and CO2 into glucose (sugar) and oxygen.',
    },
    {
      id: 'fb-sci-4',
      question: 'Which gas is released by green plants during photosynthesis?',
      options: ['Oxygen', 'Nitrogen', 'Methane', 'Argon'],
      correct_answer: 'Oxygen',
      hint: 'It is the gas humans and animals breathe in.',
      explanation: 'Photosynthesis produces glucose for the plant and releases oxygen into the air.',
    },
  ],
  'Light & Optics': [
    {
      id: 'fb-light-1',
      question: 'How does light travel in a clear medium like air?',
      options: ['In a straight line', 'In zig-zag loops', 'Only sideways', 'In circles'],
      correct_answer: 'In a straight line',
      hint: 'Think of a narrow torch beam in the dark.',
      explanation: 'Light travels in straight lines, which is called rectilinear propagation.',
    },
    {
      id: 'fb-light-2',
      question: 'What happens when light hits a smooth shiny mirror?',
      options: ['It reflects back', 'It turns into sound', 'It disappears completely', 'It freezes'],
      correct_answer: 'It reflects back',
      hint: 'This is how you see your face in a mirror.',
      explanation: 'Smooth surfaces bounce light rays back, which is called reflection.',
    },
    {
      id: 'fb-light-3',
      question: 'How many colours make up white sunlight in a rainbow?',
      options: ['7', '3', '5', '12'],
      correct_answer: '7',
      hint: 'Remember VIBGYOR!',
      explanation: 'White light splits into 7 colours (Violet, Indigo, Blue, Green, Yellow, Orange, Red).',
    },
  ],
};

const QUIZ_BANK_FALLBACK_HI: Record<string, GeneratedQuestionItem[]> = {
  Fractions: [
    {
      id: 'fb-hi-frac-1',
      question: '1/2 + 1/2 का मान क्या होगा?',
      options: ['1', '2', '1/4', '2/4'],
      correct_answer: '1',
      hint: 'दो आधी रोटियाँ मिलकर कितनी पूरी रोटी बनाती हैं?',
      explanation: 'दो आधे हिस्से मिलकर 1 पूरा हिस्सा (2/2 = 1) बनाते हैं।',
    },
    {
      id: 'fb-hi-frac-2',
      question: 'इनमें से कौन सा भिन्न 2/4 के बराबर (समतुल्य) है?',
      options: ['1/2', '3/4', '1/4', '2/3'],
      correct_answer: '1/2',
      hint: 'अंश और हर दोनों को 2 से भाग देकर देखें।',
      explanation: '2/4 को 2 से सरल करने पर 1/2 प्राप्त होता है।',
    },
    {
      id: 'fb-hi-frac-3',
      question: 'एक अमरूद के 6 बराबर टुकड़े हैं। यदि आप 2 टुकड़े बाँट दें, तो कितना हिस्सा बचेगा?',
      options: ['4/6', '2/6', '3/6', '5/6'],
      correct_answer: '4/6',
      hint: 'कुल 6 टुकड़ों में से 2 टुकड़े घटाएँ।',
      explanation: '6 में से 2 बाँटने पर 4 टुकड़े बचे, यानी 4/6।',
    },
    {
      id: 'fb-hi-frac-4',
      question: '3/5 - 1/5 का उत्तर क्या है?',
      options: ['2/5', '4/5', '2/10', '1/5'],
      correct_answer: '2/5',
      hint: 'हर (5) को वही रखें और ऊपर की संख्याएँ घटाएँ।',
      explanation: '3/5 - 1/5 = (3 - 1)/5 = 2/5।',
    },
  ],
  Decimals: [
    {
      id: 'fb-hi-dec-1',
      question: '4 रुपये 50 पैसे को दशमलव में कैसे लिखेंगे?',
      options: ['₹4.50', '₹4.05', '₹45.0', '₹0.45'],
      correct_answer: '₹4.50',
      hint: '50 पैसे आधा रुपया (50/100) होता है।',
      explanation: '4 पूरे रुपये और 50 पैसे मिलकर ₹4.50 होते हैं।',
    },
    {
      id: 'fb-hi-dec-2',
      question: '1.5 + 2.5 कितना होता है?',
      options: ['4.0', '3.10', '3.5', '4.5'],
      correct_answer: '4.0',
      hint: 'पहले 0.5 + 0.5 जोड़कर 1 बना लें।',
      explanation: '1.5 + 2.5 = 4.0 होता है।',
    },
    {
      id: 'fb-hi-dec-3',
      question: 'इनमें से सबसे बड़ा दशमलव कौन सा है?',
      options: ['0.75', '0.57', '0.09', '0.7'],
      correct_answer: '0.75',
      hint: '0.7 को 0.70 मानकर तुलना करें।',
      explanation: '0.75, 0.70 और बाकी सभी से बड़ा है।',
    },
  ],
  'Plant Nutrition': [
    {
      id: 'fb-hi-sci-1',
      question: 'हरी पत्तियों में सूरज की रोशनी कौन सा वर्णक सोखता है?',
      options: ['क्लोरोफिल', 'रंध्र (Stomata)', 'ग्लूकोज़', 'नाइट्रोजन'],
      correct_answer: 'क्लोरोफिल',
      hint: 'इसी के कारण पत्तियों का रंग हरा होता है।',
      explanation: 'क्लोरोफिल सौर ऊर्जा को अवशोषित कर प्रकाश संश्लेषण में मदद करता है।',
    },
    {
      id: 'fb-hi-sci-2',
      question: 'पत्तियाँ हवा से कार्बन डाइऑक्साइड किन सूक्ष्म छिद्रों से लेती हैं?',
      options: ['रंध्र (Stomata)', 'जड़ें', 'बीज', 'पंखुड़ियाँ'],
      correct_answer: 'रंध्र (Stomata)',
      hint: 'ये पत्तियों की सतह पर बहुत छोटे छिद्र होते हैं।',
      explanation: 'रंध्रों के द्वारा गैसों का आदान-प्रदान होता है।',
    },
    {
      id: 'fb-hi-sci-3',
      question: 'प्रकाश संश्लेषण में पौधे कौन सी गैस बाहर छोड़ते हैं?',
      options: ['ऑक्सीजन', 'नाइट्रोजन', 'मीथेन', 'हीलियम'],
      correct_answer: 'ऑक्सीजन',
      hint: 'इसी गैस से हम साँस लेते हैं।',
      explanation: 'पौधे भोजन (ग्लूकोज़) बनाते समय ऑक्सीजन गैस छोड़ते हैं।',
    },
  ],
};

export function validateAIQuestions(raw: RawAIQuizResponse | null): GeneratedQuestionItem[] {
  if (!raw || !Array.isArray(raw.questions)) return [];
  const valid: GeneratedQuestionItem[] = [];

  for (let i = 0; i < raw.questions.length; i++) {
    const q = raw.questions[i];
    if (!q || typeof q.question !== 'string' || q.question.trim().length < 8) continue;
    if (!Array.isArray(q.options)) continue;

    const cleanOptions = Array.from(
      new Set(q.options.map((o) => String(o ?? '').trim()).filter((o) => o.length > 0))
    );
    if (cleanOptions.length !== 4) continue;

    const answer = String(q.correct_answer ?? '').trim();
    if (!cleanOptions.includes(answer)) continue;

    const explanation = String(q.explanation ?? '').trim();
    if (explanation.length < 6) continue;

    valid.push({
      id: `aiq-${Date.now()}-${i}`,
      question: q.question.trim(),
      options: cleanOptions,
      correct_answer: answer,
      hint: String(q.hint ?? 'Break the problem into small steps.').trim(),
      explanation,
    });
  }

  return valid;
}

export async function generateAdaptiveQuiz(params: {
  topic: string;
  subjectName: string;
  grade: number;
  difficulty: 'easy' | 'medium' | 'hard';
  count: number;
  language: 'en' | 'hi';
  model?: string;
}): Promise<ValidatedQuizPayload> {
  const safeCount = Math.min(5, Math.max(3, params.count));
  const prompt = buildQuizGenerationPrompt({ ...params, count: safeCount });

  const aiResult = await generateAIJson<RawAIQuizResponse>({
    systemInstruction: `You are an expert Indian NCERT curriculum quiz author for Class ${params.grade}. Always produce accurate, student-friendly questions with unambiguous answer keys.`,
    prompt,
    preferredModel: params.model,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        questions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              question: { type: Type.STRING },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              correct_answer: { type: Type.STRING },
              hint: { type: Type.STRING },
              explanation: { type: Type.STRING },
            },
          },
        },
      },
    },
  });

  const validated = validateAIQuestions(aiResult.data);
  if (validated.length >= 3) {
    return {
      topic: params.topic,
      difficulty: params.difficulty,
      language: params.language,
      provider: aiResult.provider,
      model: aiResult.model,
      isFallback: aiResult.isFallback,
      questions: validated.slice(0, safeCount),
    };
  }

  const langBank = params.language === 'hi' ? QUIZ_BANK_FALLBACK_HI : QUIZ_BANK_FALLBACK_EN;
  const matchedKey = Object.keys(langBank).find(
    (k) => k.toLowerCase() === params.topic.toLowerCase() || params.topic.toLowerCase().includes(k.toLowerCase())
  );
  const bank = (matchedKey ? langBank[matchedKey] : null) || langBank.Fractions;
  const fallbackQuestions = bank.slice(0, safeCount).map((item, idx) => ({
    ...item,
    id: `fb-${Date.now()}-${idx}`,
  }));

  return {
    topic: params.topic,
    difficulty: params.difficulty,
    language: params.language,
    provider: 'fallback',
    model: 'gyaanquest-rule-fallback',
    isFallback: true,
    questions: fallbackQuestions,
  };
}
