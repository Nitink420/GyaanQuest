import { buildParentReportPrompt, buildTeacherInsightsPrompt } from './prompts';
import { generateAIText, type AIProviderType } from './service';

export interface TeacherInsightsMetrics {
  classNames: string[];
  totalStudents: number;
  averageAccuracy: number;
  weakTopics: Array<{ topic: string; avgAccuracy: number; studentsCount: number }>;
  strugglingStudents: Array<{ name: string; avgAccuracy: number }>;
}

export interface ParentReportMetrics {
  studentName: string;
  grade: number;
  language: 'en' | 'hi';
  xp: number;
  streakDays: number;
  completedLessons: number;
  averageAccuracy: number;
  strongTopics: string[];
  weakTopics: string[];
}

export async function generateTeacherClassInsights(metrics: TeacherInsightsMetrics): Promise<{
  summary: string;
  provider: AIProviderType;
  model: string;
  isFallback: boolean;
}> {
  const weakList = metrics.weakTopics.length
    ? metrics.weakTopics.map((w) => `${w.topic} (${w.avgAccuracy}% avg)`).join(', ')
    : 'none identified yet';
  const strugglingList = metrics.strugglingStudents.length
    ? metrics.strugglingStudents.map((s) => `${s.name} (${s.avgAccuracy}%)`).join(', ')
    : 'none currently below 65%';

  const fallbackText =
    `Class Summary (${metrics.classNames.join(', ') || 'Assigned Classes'}): Across ${metrics.totalStudents} student(s), average quiz accuracy is ${metrics.averageAccuracy}%. Topics needing attention: ${weakList}.\n\n` +
    `Suggested Teaching Interventions:\n` +
    `1. Start the next session with a 10-minute visual recap of ${metrics.weakTopics[0]?.topic || 'core foundational topics'} using everyday examples.\n` +
    `2. Assign a foundational practice quest and check in individually with: ${strugglingList}.\n` +
    `3. Pair peer learners for guided quiz revision before moving to advanced problems.`;

  const res = await generateAIText({
    systemInstruction:
      'You are an educational analytics assistant for school teachers in India. Only cite facts present in the verified metrics JSON.',
    prompt: buildTeacherInsightsPrompt(metrics),
    fallbackText,
  });

  return {
    summary: res.text,
    provider: res.provider,
    model: res.model,
    isFallback: res.isFallback,
  };
}

export async function generateParentWeeklyReport(metrics: ParentReportMetrics): Promise<{
  report: string;
  provider: AIProviderType;
  model: string;
  isFallback: boolean;
}> {
  const isHi = metrics.language === 'hi';
  const strongText = metrics.strongTopics.length
    ? metrics.strongTopics.join(', ')
    : isHi
      ? 'नई नींव बन रही है'
      : 'building steady foundations';
  const weakText = metrics.weakTopics.length
    ? metrics.weakTopics.join(', ')
    : isHi
      ? 'सभी विषय संतुलित हैं'
      : 'all active topics are on track';

  const fallbackText = isHi
    ? `${metrics.studentName} (कक्षा ${metrics.grade}) ने अब तक ${metrics.completedLessons} पाठ पूरे किए हैं और ${metrics.xp} XP के साथ ${metrics.streakDays} दिन की सीखने की लकीर बनाई है। औसत सटीकता ${metrics.averageAccuracy}% रही है। मज़बूत विषय: ${strongText}। अगले सप्ताह ${weakText} पर छोटे अभ्यास करने से आत्मविश्वास और बढ़ेगा!`
    : `${metrics.studentName} (Class ${metrics.grade}) has completed ${metrics.completedLessons} lesson(s) with ${metrics.xp} XP and a ${metrics.streakDays}-day learning streak, averaging ${metrics.averageAccuracy}% in quizzes. Strong areas include ${strongText}. Spending 10 minutes practicing ${weakText} next week will help build even stronger confidence!`;

  const res = await generateAIText({
    systemInstruction:
      'You are writing a warm, simple, factual weekly learning update for a parent in India. Never invent numbers or subjects not provided in the verified data.',
    prompt: buildParentReportPrompt(metrics),
    fallbackText,
  });

  return {
    report: res.text,
    provider: res.provider,
    model: res.model,
    isFallback: res.isFallback,
  };
}
