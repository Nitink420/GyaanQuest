import assert from 'node:assert/strict';
import { generateParentWeeklyReport, generateTeacherClassInsights } from '../server/ai/insights';
import { generateAdaptiveQuiz, validateAIQuestions } from '../server/ai/quizGenerator';
import { AVAILABLE_GEMINI_MODELS, getConfiguredAIProvider, resolveGeminiModel } from '../server/ai/service';
import {
  hashPassword,
  passwordHashFingerprint,
  signPasswordResetToken,
  signToken,
  verifyPassword,
  verifyPasswordResetToken,
  verifyToken,
} from '../server/auth';
import { db, initSchema } from '../server/db';
import {
  awardXPAndCoins,
  buildPersonalizedLearningProfile,
  calculateLevel,
  getOrCreateSmartChallenges,
  updateRecommendationsForTopic,
} from '../server/gamification';
import { seedDatabase } from '../server/seed';
import {
  getSupabaseConfig,
  issueLocalPreviewOtp,
  issueOtpCode,
  verifyLocalPreviewOtp,
  verifyOtpCode,
} from '../server/supabaseAuth';
import { askGyaanMitra } from '../server/tutor';
import {
  clearConversationState,
  loadConversationState,
  mergeServerConversationHistory,
  saveConversationState,
} from '../src/lib/conversation';

async function runTests() {
  // Initialize and seed test database state
  initSchema();
  seedDatabase();

  // 1. Test password hashing & token verification
  const hash = hashPassword('secret123');
  assert.equal(verifyPassword('secret123', hash), true, 'Valid password should verify');
  assert.equal(verifyPassword('wrongpass', hash), false, 'Wrong password should fail');

  const token = signToken('user-ravi', 'student');
  const verified = verifyToken(token);
  assert.ok(verified, 'Signed token should verify');
  assert.equal(verified?.sub, 'user-ravi');
  assert.equal(verified?.role, 'student');

  // 2. Test level calculation tiers
  assert.equal(calculateLevel(0).name, 'Beginner');
  assert.equal(calculateLevel(420).name, 'Beginner');
  assert.equal(calculateLevel(650).name, 'Explorer');
  assert.equal(calculateLevel(1500).name, 'Scholar');
  assert.equal(calculateLevel(2500).name, 'Master');
  assert.equal(calculateLevel(4000).name, 'Champion');

  // 3. Test duplicate reward prevention
  const txKey = `test-unit-${Date.now()}`;
  const first = awardXPAndCoins({
    studentId: 'user-ravi',
    xpAmount: 20,
    coinsAmount: 10,
    sourceType: 'unit_test',
    sourceId: txKey,
    description: 'Unit test award',
  });
  assert.equal(first.duplicate, false);
  assert.equal(first.awardedXp, 20);

  const second = awardXPAndCoins({
    studentId: 'user-ravi',
    xpAmount: 20,
    coinsAmount: 10,
    sourceType: 'unit_test',
    sourceId: txKey,
    description: 'Duplicate attempt',
  });
  assert.equal(second.duplicate, true);
  assert.equal(second.awardedXp, 0);

  // Clean up test transaction & restore Ravi's baseline XP
  db.prepare('DELETE FROM xp_transactions WHERE source_type = ? AND source_id = ?').run('unit_test', txKey);
  db.prepare('DELETE FROM coins_transactions WHERE source_type = ? AND source_id = ?').run('unit_test', txKey);
  db.prepare('UPDATE student_profiles SET xp = xp - 20, coins = coins - 10 WHERE user_id = ?').run('user-ravi');

  // 4. Test rule-based recommendation engine tiers
  updateRecommendationsForTopic({
    studentId: 'user-ravi',
    subjectId: 'sub-math',
    topicKey: 'Fractions',
    accuracy: 55,
    grade: 7,
  });
  const recLow = db
    .prepare('SELECT tier FROM recommendations WHERE student_id = ? AND topic_key = ?')
    .get('user-ravi', 'Fractions') as { tier: string };
  assert.equal(recLow.tier, 'foundational');

  // 5. Test deterministic Personalized Learning Profile & Smart Challenges
  const learningProfile = buildPersonalizedLearningProfile('user-ravi');
  assert.ok(['Foundational', 'Intermediate', 'Advanced'].includes(learningProfile.difficultyLevel));
  assert.ok(Array.isArray(learningProfile.learningGaps));
  assert.ok(Array.isArray(learningProfile.progressTrends));

  const smartChallenges = getOrCreateSmartChallenges('user-ravi');
  assert.equal(smartChallenges.challenges.length, 3, 'Should create 3 smart daily challenges');

  // 6. Test AI question validation rejects malformed AI JSON outputs
  const invalidValidated = validateAIQuestions({
    questions: [
      {
        question: 'Bad question with only 2 options',
        options: ['A', 'B'],
        correct_answer: 'A',
        explanation: 'Should be rejected.',
      },
      {
        question: 'Mismatched answer key question',
        options: ['1', '2', '3', '4'],
        correct_answer: '5',
        explanation: 'Answer not in options should be rejected.',
      },
      {
        question: 'Valid math question: What is 2 + 2?',
        options: ['3', '4', '5', '6'],
        correct_answer: '4',
        hint: 'Add two pairs.',
        explanation: '2 + 2 equals 4.',
      },
    ],
  });
  assert.equal(invalidValidated.length, 1, 'Only strictly valid 4-option question should pass');

  // 7. Test adaptive quiz generator (live or fallback cleanly)
  const adaptiveQuiz = await generateAdaptiveQuiz({
    topic: 'Fractions',
    subjectName: 'Mathematics',
    grade: 7,
    difficulty: 'medium',
    count: 3,
    language: 'hi',
  });
  assert.equal(adaptiveQuiz.questions.length, 3);
  assert.ok(
    adaptiveQuiz.questions.every((q) => q.options.length === 4 && q.options.includes(q.correct_answer)),
    'All generated quiz questions must have 4 options and valid answer key'
  );

  // 8. Test GyaanMitra contextual modes + safety guard
  const tutorRes = await askGyaanMitra({
    studentId: 'user-ravi',
    studentName: 'Ravi',
    grade: 7,
    language: 'en',
    mode: 'hint',
    subjectContext: 'Mathematics',
    question: 'Help me solve 1/2 + 1/4',
    history: [],
  });
  assert.ok(tutorRes.reply.length > 15);
  assert.equal(tutorRes.mode, 'hint');
  assert.equal(tutorRes.contextUsed.grade, 7);

  // 9. Test Teacher & Parent AI insights
  const teacherInsight = await generateTeacherClassInsights({
    classNames: ['Class 7A'],
    totalStudents: 2,
    averageAccuracy: 72,
    weakTopics: [{ topic: 'Fractions', avgAccuracy: 55, studentsCount: 1 }],
    strugglingStudents: [{ name: 'Ravi Kumar', avgAccuracy: 58 }],
  });
  assert.ok(teacherInsight.summary.includes('Fractions'));

  const parentReport = await generateParentWeeklyReport({
    studentName: 'Ravi Kumar',
    grade: 7,
    language: 'hi',
    xp: 420,
    streakDays: 5,
    completedLessons: 2,
    averageAccuracy: 74,
    strongTopics: ['Science (88%)'],
    weakTopics: ['Fractions (55%)'],
  });
  assert.ok(parentReport.report.includes('Ravi'));

  // 10. Test conversation localStorage persistence & multi-mode history merge
  const memoryStore = new Map<string, string>();
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (k: string) => memoryStore.get(k) ?? null,
      setItem: (k: string, v: string) => {
        memoryStore.set(k, v);
      },
      removeItem: (k: string) => {
        memoryStore.delete(k);
      },
    },
  };

  saveConversationState({
    version: 1,
    studentId: 'user-ravi',
    activeMode: 'challenge',
    subjectContext: 'Science',
    draftInput: 'Photosynthesis?',
    autoSpeak: true,
    messages: [
      {
        id: 'local-1',
        role: 'user',
        message: 'Explain chlorophyll',
        mode: 'challenge',
        language: 'en',
        subjectContext: 'Science',
        createdAt: new Date().toISOString(),
      },
    ],
    followUps: ['Give me a hint'],
    updatedAt: new Date().toISOString(),
  });

  const loaded = loadConversationState('user-ravi', 'en');
  assert.equal(loaded.activeMode, 'challenge');
  assert.equal(loaded.subjectContext, 'Science');
  assert.equal(loaded.autoSpeak, true);
  assert.equal(loaded.messages.length, 1);

  const merged = mergeServerConversationHistory(
    loaded.messages,
    [
      {
        id: 'srv-1',
        role: 'user',
        message: 'Explain chlorophyll',
        language: 'en',
        subject_context: 'Science',
      },
      {
        id: 'srv-2',
        role: 'assistant',
        message: 'Chlorophyll captures sunlight inside green leaves!',
        language: 'en',
        subject_context: 'Science',
      },
    ],
    'explain',
    'en'
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[0].mode, 'challenge', 'Matched server message should preserve local mode');

  clearConversationState('user-ravi');
  const afterClear = loadConversationState('user-ravi', 'en');
  assert.equal(afterClear.messages.length, 0);

  // 11. Test Supabase config detection & single-use cryptographic Email OTP flow
  const supaCfg = getSupabaseConfig();
  assert.equal(typeof supaCfg.configured, 'boolean');

  const testOtpEmail = `otp-test-${Date.now()}@gyaanquest.in`;
  const issued = issueLocalPreviewOtp(testOtpEmail);
  assert.match(issued.code, /^\d{6}$/, 'OTP must be 6 digits');

  const wrongCheck = verifyLocalPreviewOtp(testOtpEmail, '000000');
  if (issued.code !== '000000') {
    assert.equal(wrongCheck.ok, false, 'Wrong OTP code must be rejected');
  }

  const validCheck = verifyLocalPreviewOtp(testOtpEmail, issued.code);
  assert.equal(validCheck.ok, true, 'Correct OTP must verify');

  const replayCheck = verifyLocalPreviewOtp(testOtpEmail, issued.code);
  assert.equal(replayCheck.ok, false, 'Consumed OTP must not be reusable');

  db.prepare('DELETE FROM email_otps WHERE email = ?').run(testOtpEmail);

  // 12. Test GoogleGenAI / Gemini model allowlist & safe resolution
  const modelIds = AVAILABLE_GEMINI_MODELS.map((m) => m.id);
  assert.ok(modelIds.includes('gemini-4-hydrogen'), 'Should expose gemini-4-hydrogen');
  assert.ok(modelIds.includes('gemini-3.1-flash-lite'), 'Should expose gemini-3.1-flash-lite');
  assert.equal(resolveGeminiModel('gemini-3.1-flash-lite'), 'gemini-3.1-flash-lite');
  assert.equal(resolveGeminiModel('gemini-4-hydrogen'), 'gemini-4-hydrogen');
  assert.equal(resolveGeminiModel('gemini-1.5-flash'), 'gemini-4-hydrogen', 'Deprecated model must fall back safely');
  const aiProviderStatus = getConfiguredAIProvider();
  assert.ok(Array.isArray(aiProviderStatus.availableModels) && aiProviderStatus.availableModels.length >= 2);

  // 13. Test purpose-scoped OTP isolation & single-use password reset token
  const scopedEmail = `scoped-otp-${Date.now()}@gyaanquest.in`;
  const signupOtp = issueOtpCode(scopedEmail, 'signup');
  const crossPurpose = verifyOtpCode(scopedEmail, signupOtp.code, 'reset_password');
  assert.equal(crossPurpose.ok, false, 'Signup OTP must never verify for reset_password');
  const validSignupOtp = verifyOtpCode(scopedEmail, signupOtp.code, 'signup');
  assert.equal(validSignupOtp.ok, true, 'Signup OTP should verify for signup purpose');

  const initialPwHash = hashPassword('oldPass123');
  const resetTok = signPasswordResetToken('user-reset-test', scopedEmail, initialPwHash);
  const parsedReset = verifyPasswordResetToken(resetTok);
  assert.ok(parsedReset, 'Reset token should verify before password changes');
  assert.equal(parsedReset?.fp, passwordHashFingerprint(initialPwHash));

  const updatedPwHash = hashPassword('newPass456');
  assert.notEqual(
    passwordHashFingerprint(updatedPwHash),
    parsedReset?.fp,
    'Reset token fingerprint must no longer match after password change'
  );

  db.prepare('DELETE FROM email_otps WHERE email = ?').run(scopedEmail);

  console.log('All GyaanQuest backend & AI business logic tests passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
