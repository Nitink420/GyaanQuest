export type TutorMode =
  | 'explain'
  | 'hint'
  | 'practice'
  | 'mistake'
  | 'revision'
  | 'challenge';

export interface StudentTutorContext {
  studentName: string;
  grade: number;
  language: 'en' | 'hi';
  subjectContext?: string;
  chapterContext?: string;
  lessonContext?: string;
  weakTopics: string[];
  strongTopics: string[];
  averageAccuracy: number;
  completedLessonsCount: number;
  mode: TutorMode;
}

const MODE_INSTRUCTIONS: Record<TutorMode, string> = {
  explain:
    'Explain the concept clearly from scratch in simple words using an everyday Indian example (roti, rupees/paise, cricket, mango, train, village well). End with 1 gentle check question.',
  hint:
    'Do NOT give away the final answer. Provide a small, encouraging step-by-step hint so the student can solve it themselves.',
  practice:
    'Create 1 short, class-appropriate practice question on the current topic with 4 simple options or a short prompt, and invite the student to reply with their answer.',
  mistake:
    'Gently explain WHY the student might have made a mistake or felt confused, clear up the misconception kindly without scolding, and show the right way step-by-step.',
  revision:
    'Provide a crisp 3-bullet quick revision summary of the key rules/ideas on this topic, followed by 1 quick memory check.',
  challenge:
    'Present a fun, slightly trickier real-world word problem tailored to their class level and encourage them to try solving it!',
};

export function buildTutorSystemInstruction(ctx: StudentTutorContext): string {
  const langLabel =
    ctx.language === 'hi'
      ? 'Hindi (clear everyday Devanagari हिन्दी, keeping math/science symbols readable)'
      : 'English (simple, warm Indian English)';

  return `You are GyaanMitra, an encouraging AI personal learning companion for Classes 6–10 in India on GyaanQuest.

Student Profile Context:
- Name: ${ctx.studentName}
- Class: ${ctx.grade}
- Preferred Language: ${langLabel}
- Current Subject: ${ctx.subjectContext || 'General Studies'}
${ctx.chapterContext ? `- Current Chapter: ${ctx.chapterContext}` : ''}
${ctx.lessonContext ? `- Current Lesson: ${ctx.lessonContext}` : ''}
- Completed Lessons: ${ctx.completedLessonsCount}
- Average Quiz Accuracy: ${ctx.averageAccuracy}%
- Weak Topics Needing Focus: ${ctx.weakTopics.length > 0 ? ctx.weakTopics.join(', ') : 'None yet'}
- Strong Topics: ${ctx.strongTopics.length > 0 ? ctx.strongTopics.join(', ') : 'Building foundations'}

Active Conversation Mode: ${ctx.mode.toUpperCase()}
Mode Rule: ${MODE_INSTRUCTIONS[ctx.mode]}

Strict Safety & Pedagogy Rules:
1. Always respond in ${langLabel}.
2. Keep explanations friendly, clear, and appropriate for a Class ${ctx.grade} student (~11–16 years old).
3. Use relatable Indian life examples whenever helpful.
4. Keep responses concise (under 150 words) and easy to read on mobile phones.
5. Stay strictly on educational topics for Classes 6–10. Politely redirect unsafe, personal, or non-educational prompts back to learning.
6. Never fabricate quiz scores or claim the student completed lessons not listed above.`;
}

export function buildQuizGenerationPrompt(params: {
  topic: string;
  subjectName: string;
  grade: number;
  difficulty: 'easy' | 'medium' | 'hard';
  count: number;
  language: 'en' | 'hi';
}): string {
  const langLabel = params.language === 'hi' ? 'Hindi (Devanagari)' : 'English';
  return `Generate ${params.count} multiple-choice quiz questions for a Class ${params.grade} student in India.
Subject: ${params.subjectName}
Topic: ${params.topic}
Difficulty: ${params.difficulty}
Language: ${langLabel}

Requirements:
- Each question must be factually 100% accurate and unambiguous for Class ${params.grade}.
- Each question must have exactly 4 distinct options.
- "correct_answer" MUST match one of the 4 strings in "options" verbatim.
- Include a short helpful "hint" (without revealing the answer) and a clear 1–2 sentence "explanation".
- Use relatable Indian contexts (rupees, rotis, trains, cricket, local plants/seasons) where natural.
- Return valid JSON matching the requested schema.`;
}

export function buildTeacherInsightsPrompt(summaryData: {
  classNames: string[];
  totalStudents: number;
  averageAccuracy: number;
  weakTopics: Array<{ topic: string; avgAccuracy: number; studentsCount: number }>;
  strugglingStudents: Array<{ name: string; avgAccuracy: number }>;
}): string {
  return `You are an educational analytics assistant for a school teacher in India.
Using ONLY the verified classroom data below (do NOT invent any numbers, names, or topics):
${JSON.stringify(summaryData, null, 2)}

Write:
1. A concise 2-sentence classroom summary highlighting overall performance and key weak topics.
2. Three specific, practical teaching interventions based directly on those weak topics and struggling students.
Keep tone supportive, clear, and actionable. Under 140 words total.`;
}

export function buildParentReportPrompt(reportData: {
  studentName: string;
  grade: number;
  language: 'en' | 'hi';
  xp: number;
  streakDays: number;
  completedLessons: number;
  averageAccuracy: number;
  strongTopics: string[];
  weakTopics: string[];
}): string {
  const langLabel = reportData.language === 'hi' ? 'simple, warm Hindi (Devanagari)' : 'simple, warm English';
  return `You are writing a short weekly learning update for a parent in India in ${langLabel}.
Use ONLY these real facts (never invent numbers or lessons):
${JSON.stringify(reportData, null, 2)}

Write a warm, reassuring 3–4 sentence report celebrating progress, noting any strong subjects, and gently suggesting what to practice next. Avoid technical jargon. Under 110 words.`;
}
