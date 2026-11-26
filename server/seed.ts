import crypto from 'crypto';
import { hashPassword } from './auth';
import { db } from './db';
import { updateRecommendationsForTopic } from './gamification';

export function seedDatabase(): void {
  const existingUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (existingUsers > 0) {
    return;
  }

  const runSeed = db.transaction(() => {
    // 1. School & Classes (6-10)
    const schoolId = 'school-saraswati';
    db.prepare('INSERT INTO schools (id, name, district, state) VALUES (?, ?, ?, ?)').run(
      schoolId,
      'Saraswati Gramin Vidyalaya',
      'Sitapur',
      'Uttar Pradesh'
    );

    for (const grade of [6, 7, 8, 9, 10]) {
      db.prepare('INSERT INTO classes (id, school_id, grade, section, name) VALUES (?, ?, ?, ?, ?)').run(
        `class-${grade}a`,
        schoolId,
        grade,
        'A',
        `Class ${grade} - Section A`
      );
    }

    // 2. Subjects (5 Learning World islands)
    const subjects = [
      {
        id: 'sub-math',
        slug: 'mathematics',
        name_en: 'Mathematics',
        name_hi: 'गणित',
        description_en: 'Explore fractions, decimals, integers, and everyday problem solving.',
        description_hi: 'भिन्न, दशमलव, पूर्णांक और रोज़मर्रा के गणित को खेल-खेल में सीखें।',
        color_hex: '#5146E5',
        image_url: '/src/assets/images/island_mathematics_1795416849903.jpg',
        sort_order: 1,
      },
      {
        id: 'sub-science',
        slug: 'science',
        name_en: 'Science',
        name_hi: 'विज्ञान',
        description_en: 'Discover how plants make food, light travels, and nature works.',
        description_hi: 'पौधे भोजन कैसे बनाते हैं, प्रकाश और प्रकृति के रहस्य जानें।',
        color_hex: '#36B879',
        image_url: '/src/assets/images/island_science_1795416848759.jpg',
        sort_order: 2,
      },
      {
        id: 'sub-english',
        slug: 'english',
        name_en: 'English',
        name_hi: 'अंग्रेज़ी',
        description_en: 'Build strong reading, grammar, and storytelling confidence.',
        description_hi: 'पढ़ने, व्याकरण और कहानी कहने का आत्मविश्वास बढ़ाएँ।',
        color_hex: '#8065F5',
        image_url: '/src/assets/images/hero_learning_adventure_1795416849901.jpg',
        sort_order: 3,
      },
      {
        id: 'sub-social',
        slug: 'social-science',
        name_en: 'Social Science',
        name_hi: 'सामाजिक विज्ञान',
        description_en: 'Understand Panchayati Raj, Indian heritage, and our environment.',
        description_hi: 'पंचायती राज, भारतीय इतिहास और हमारे पर्यावरण को समझें।',
        color_hex: '#E08E26',
        image_url: '/src/assets/images/hero_learning_adventure_1795416849901.jpg',
        sort_order: 4,
      },
      {
        id: 'sub-hindi',
        slug: 'hindi',
        name_en: 'Hindi',
        name_hi: 'हिन्दी',
        description_en: 'Master Hindi grammar, idioms, and expressive writing.',
        description_hi: 'हिन्दी व्याकरण, मुहावरे और सुंदर लेखन में निपुण बनें।',
        color_hex: '#D95D39',
        image_url: '/src/assets/images/mascot_gyaanmitra_1795416849468.jpg',
        sort_order: 5,
      },
    ];

    const insertSubject = db.prepare(
      'INSERT INTO subjects (id, slug, name_en, name_hi, description_en, description_hi, color_hex, image_url, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const s of subjects) {
      insertSubject.run(
        s.id,
        s.slug,
        s.name_en,
        s.name_hi,
        s.description_en,
        s.description_hi,
        s.color_hex,
        s.image_url,
        s.sort_order
      );
    }

    // 3. Badges
    const badges = [
      {
        id: 'badge-first-quest',
        slug: 'first-quest',
        name_en: 'First Quest',
        name_hi: 'पहला अभियान',
        description_en: 'Completed your very first interactive lesson.',
        description_hi: 'अपना पहला इंटरैक्टिव पाठ पूरा किया।',
        icon_name: 'Compass',
      },
      {
        id: 'badge-quiz-starter',
        slug: 'quiz-starter',
        name_en: 'Quiz Starter',
        name_hi: 'क्विज़ शुरुआत',
        description_en: 'Finished your first knowledge quiz.',
        description_hi: 'अपनी पहली ज्ञान प्रश्नोत्तरी पूरी की।',
        icon_name: 'Sparkles',
      },
      {
        id: 'badge-math-explorer',
        slug: 'math-explorer',
        name_en: 'Math Explorer',
        name_hi: 'गणित अन्वेषक',
        description_en: 'Completed two or more Mathematics lessons.',
        description_hi: 'गणित के दो या अधिक पाठ पूरे किए।',
        icon_name: 'Calculator',
      },
      {
        id: 'badge-7-day-warrior',
        slug: '7-day-warrior',
        name_en: '7-Day Warrior',
        name_hi: '7-दिन योद्धा',
        description_en: 'Maintained a 7-day learning streak.',
        description_hi: 'लगातार 7 दिनों तक सीखने की लकीर बनाए रखी।',
        icon_name: 'Flame',
      },
      {
        id: 'badge-science-master',
        slug: 'science-master',
        name_en: 'Science Master',
        name_hi: 'विज्ञान गुरु',
        description_en: 'Scored 80%+ on a Science quiz.',
        description_hi: 'विज्ञान क्विज़ में 80% से अधिक अंक प्राप्त किए।',
        icon_name: 'FlaskConical',
      },
      {
        id: 'badge-reading-champion',
        slug: 'reading-champion',
        name_en: 'Reading Champion',
        name_hi: 'पठन चैंपियन',
        description_en: 'Completed a Hindi or English language lesson.',
        description_hi: 'हिन्दी या अंग्रेज़ी का पाठ पूरा किया।',
        icon_name: 'BookOpen',
      },
      {
        id: 'badge-30-day-legend',
        slug: '30-day-legend',
        name_en: '30-Day Legend',
        name_hi: '30-दिन महानायक',
        description_en: 'Unstoppable 30-day learning streak!',
        description_hi: 'लगातार 30 दिनों की अद्भुत सीखने की लकीर!',
        icon_name: 'Crown',
      },
    ];

    const insertBadge = db.prepare(
      'INSERT INTO badges (id, slug, name_en, name_hi, description_en, description_hi, icon_name) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const b of badges) {
      insertBadge.run(b.id, b.slug, b.name_en, b.name_hi, b.description_en, b.description_hi, b.icon_name);
    }

    // 4. Chapters & Lessons (Rich Class 7 + cross-grade nodes 6, 8, 9, 10)
    const chapters = [
      {
        id: 'ch-math-fractions',
        subject_id: 'sub-math',
        grade: 7,
        title_en: 'Fractions',
        title_hi: 'भिन्न (Fractions)',
        description_en: 'Share rotis, compare parts, and master fraction arithmetic.',
        description_hi: 'रोटी के टुकड़ों से भिन्न की समझ और जोड़-घटाव सीखें।',
        sort_order: 1,
      },
      {
        id: 'ch-math-decimals',
        subject_id: 'sub-math',
        grade: 7,
        title_en: 'Decimals',
        title_hi: 'दशमलव (Decimals)',
        description_en: 'Master decimal place value using rupees, paise, and weights.',
        description_hi: 'रुपये-पैसे और माप-तौल से दशमलव का अभ्यास करें।',
        sort_order: 2,
      },
      {
        id: 'ch-math-integers',
        subject_id: 'sub-math',
        grade: 7,
        title_en: 'Integers',
        title_hi: 'पूर्णांक (Integers)',
        description_en: 'Navigate positive and negative numbers on the number line.',
        description_hi: 'संख्या रेखा पर धनात्मक और ऋणात्मक संख्याओं को समझें।',
        sort_order: 3,
      },
      {
        id: 'ch-sci-plants',
        subject_id: 'sub-science',
        grade: 7,
        title_en: 'Nutrition in Plants',
        title_hi: 'पादपों में पोषण',
        description_en: 'Explore how green leaves cook food using sunlight.',
        description_hi: 'जानें कि हरी पत्तियाँ सूर्य के प्रकाश से भोजन कैसे बनाती हैं।',
        sort_order: 1,
      },
      {
        id: 'ch-sci-light',
        subject_id: 'sub-science',
        grade: 7,
        title_en: 'Light & Mirrors',
        title_hi: 'प्रकाश और दर्पण',
        description_en: 'Understand reflection, shadows, and rainbow prisms.',
        description_hi: 'परावर्तन, छाया और इंद्रधनुष के रंगों को समझें।',
        sort_order: 2,
      },
      {
        id: 'ch-eng-story',
        subject_id: 'sub-english',
        grade: 7,
        title_en: 'Grammar & Comprehension',
        title_hi: 'अंग्रेज़ी व्याकरण और समझ',
        description_en: 'Read stories from rural India and build sentence skills.',
        description_hi: 'कहानियों के माध्यम से वाक्य रचना और शब्द ज्ञान बढ़ाएँ।',
        sort_order: 1,
      },
      {
        id: 'ch-soc-panchayat',
        subject_id: 'sub-social',
        grade: 7,
        title_en: 'Our Democracy & Panchayats',
        title_hi: 'हमारा लोकतंत्र और पंचायत',
        description_en: 'Learn how Gram Sabha and village governance empower communities.',
        description_hi: 'ग्राम सभा और स्थानीय शासन की भूमिका को समझें।',
        sort_order: 1,
      },
      {
        id: 'ch-hin-vyakaran',
        subject_id: 'sub-hindi',
        grade: 7,
        title_en: 'शब्द विचार और मुहावरे',
        title_hi: 'शब्द विचार और मुहावरे',
        description_en: 'Explore Hindi idioms, synonyms, and expressive sentences.',
        description_hi: 'रोचक मुहावरों और पर्यायवाची शब्दों से भाषा को सुंदर बनाएँ।',
        sort_order: 1,
      },
    ];

    const insertChapter = db.prepare(
      'INSERT INTO chapters (id, subject_id, grade, title_en, title_hi, description_en, description_hi, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const c of chapters) {
      insertChapter.run(c.id, c.subject_id, c.grade, c.title_en, c.title_hi, c.description_en, c.description_hi, c.sort_order);
    }

    const lessons = [
      {
        id: 'les-math-frac-1',
        chapter_id: 'ch-math-fractions',
        subject_id: 'sub-math',
        grade: 7,
        title_en: 'Understanding Fractions',
        title_hi: 'भिन्न को समझना (रोटी के उदाहरण से)',
        topic_key: 'Fractions',
        difficulty: 'foundational',
        duration_min: 8,
        xp_reward: 20,
        sort_order: 1,
        content: {
          image: '/src/assets/images/lesson_roti_fractions_1795416849705.jpg',
          simulationType: 'roti-fractions',
          sections: [
            {
              heading_en: 'What is a Fraction?',
              heading_hi: 'भिन्न क्या होता है?',
              body_en:
                'A fraction shows equal parts of a whole object. Imagine your mother makes 1 round wheat roti and divides it into 4 equal pieces.',
              body_hi:
                'भिन्न किसी पूरी चीज़ के बराबर हिस्सों को दिखाता है। कल्पना कीजिए कि घर में 1 गोल रोटी बनी है और उसे 4 बराबर टुकड़ों में बाँटा गया है।',
              example_en: 'If you eat 1 out of 4 equal pieces, you ate 1/4 of the roti. The remaining 3 pieces are 3/4.',
              example_hi: 'अगर आप 4 बराबर टुकड़ों में से 1 टुकड़ा खाते हैं, तो आपने 1/4 रोटी खाई। बचे हुए 3 टुकड़े 3/4 हैं।',
            },
            {
              heading_en: 'Numerator & Denominator',
              heading_hi: 'अंश (Numerator) और हर (Denominator)',
              body_en:
                'Every fraction has two numbers separated by a line: the top number (Numerator) tells how many parts are chosen, and the bottom number (Denominator) tells the total equal parts in one whole.',
              body_hi:
                'हर भिन्न में दो संख्याएँ होती हैं: ऊपर की संख्या (अंश) बताती है कि कितने हिस्से लिए गए, और नीचे की संख्या (हर) बताती है कि कुल कितने बराबर हिस्से हैं।',
              example_en: 'In 3/5 of a mango barfi tray, 5 is total equal pieces and 3 is pieces shared with friends.',
              example_hi: 'यदि आम की बर्फी की ट्रे में 5 बराबर टुकड़े हैं और आपने 3 दोस्तों को दिए, तो भिन्न 3/5 होगा।',
            },
          ],
          checkpoint: {
            question_en: 'A watermelon is cut into 8 equal slices. Ravi shares 3 slices. What fraction is left?',
            question_hi: 'एक तरबूज़ को 8 बराबर टुकड़ों में काटा गया। रवि ने 3 टुकड़े बाँटे। कितना हिस्सा बचा?',
            options_en: ['3/8', '5/8', '8/3', '1/2'],
            options_hi: ['3/8', '5/8', '8/3', '1/2'],
            correctIndex: 1,
            hint_en: 'Total slices = 8. Shared = 3. Subtract 3 from 8 for the remaining numerator.',
            hint_hi: 'कुल टुकड़े = 8, बाँटे गए = 3। बचे हुए टुकड़ों के लिए 8 में से 3 घटाएँ।',
          },
        },
      },
      {
        id: 'les-math-frac-2',
        chapter_id: 'ch-math-fractions',
        subject_id: 'sub-math',
        grade: 7,
        title_en: 'Equivalent & Adding Fractions',
        title_hi: 'तुल्य भिन्न और भिन्न का जोड़',
        topic_key: 'Fractions',
        difficulty: 'practice',
        duration_min: 10,
        xp_reward: 20,
        sort_order: 2,
        content: {
          image: '/src/assets/images/island_mathematics_1795416849903.jpg',
          simulationType: 'roti-fractions',
          sections: [
            {
              heading_en: 'Same Size, Different Cuts',
              heading_hi: 'बराबर हिस्सा, अलग टुकड़े (तुल्य भिन्न)',
              body_en:
                '1/2 of a roti is the exact same amount as 2/4 of a roti or 4/8 of a roti! Multiplying both top and bottom by the same number gives an equivalent fraction.',
              body_hi:
                'एक रोटी का 1/2 हिस्सा उतना ही होता है जितना 2/4 या 4/8 हिस्सा! अंश और हर को एक ही संख्या से गुणा करने पर तुल्य भिन्न मिलता है।',
              example_en: 'At a village fair, 1/2 litre of lassi equals 2/4 litre.',
              example_hi: 'मेले में 1/2 लीटर लस्सी बिल्कुल 2/4 लीटर लस्सी के बराबर होती है।',
            },
            {
              heading_en: 'Adding Like Fractions',
              heading_hi: 'समान हर वाले भिन्न जोड़ना',
              body_en:
                'When denominators are the same, simply add the numerators and keep the denominator unchanged.',
              body_hi:
                'जब हर (नीचे की संख्या) बराबर हों, तो बस अंश (ऊपर की संख्या) को जोड़ दें और हर को वही रखें।',
              example_en: '2/7 + 3/7 = (2 + 3)/7 = 5/7.',
              example_hi: '2/7 + 3/7 = (2 + 3)/7 = 5/7।',
            },
          ],
          checkpoint: {
            question_en: 'Which fraction is equivalent to 2/3?',
            question_hi: '2/3 के बराबर (तुल्य) भिन्न कौन सा है?',
            options_en: ['4/6', '3/4', '2/6', '5/6'],
            options_hi: ['4/6', '3/4', '2/6', '5/6'],
            correctIndex: 0,
            hint_en: 'Multiply both numerator and denominator of 2/3 by 2.',
            hint_hi: '2/3 के अंश और हर दोनों को 2 से गुणा करके देखें।',
          },
        },
      },
      {
        id: 'les-math-frac-3',
        chapter_id: 'ch-math-fractions',
        subject_id: 'sub-math',
        grade: 7,
        title_en: 'Multiplying Fractions Challenge',
        title_hi: 'भिन्न का गुणा (उच्च अभ्यास)',
        topic_key: 'Fractions',
        difficulty: 'advanced',
        duration_min: 12,
        xp_reward: 20,
        sort_order: 3,
        content: {
          image: '/src/assets/images/island_mathematics_1795416849903.jpg',
          simulationType: 'roti-fractions',
          sections: [
            {
              heading_en: 'Fraction of a Fraction',
              heading_hi: 'भिन्न का भिन्न निकालना',
              body_en:
                'Finding 1/2 of 3/4 means multiplying (1 × 3) / (2 × 4) = 3/8. Multiply numerators together and denominators together!',
              body_hi:
                '3/4 का 1/2 निकालने का अर्थ है (1 × 3) / (2 × 4) = 3/8। ऊपर की संख्याओं को आपस में और नीचे की संख्याओं को आपस में गुणा करें।',
              example_en: 'A farmer waters 2/3 of a field, and plants wheat on 3/4 of that watered area: (2/3) × (3/4) = 6/12 = 1/2 of the whole field!',
              example_hi: 'एक किसान खेत के 2/3 हिस्से में पानी देता है और उसके 3/4 हिस्से में गेहूँ बोता है: (2/3) × (3/4) = 6/12 = 1/2 खेत!',
            },
          ],
          checkpoint: {
            question_en: 'What is (3/5) × (2/3) in simplest form?',
            question_hi: '(3/5) × (2/3) का सरलतम रूप क्या है?',
            options_en: ['2/5', '6/8', '5/8', '1/5'],
            options_hi: ['2/5', '6/8', '5/8', '1/5'],
            correctIndex: 0,
            hint_en: '6/15 divides cleanly by 3 on top and bottom.',
            hint_hi: '6/15 के अंश और हर दोनों को 3 से भाग दें।',
          },
        },
      },
      {
        id: 'les-math-dec-1',
        chapter_id: 'ch-math-decimals',
        subject_id: 'sub-math',
        grade: 7,
        title_en: 'Decimals in Everyday Rupees',
        title_hi: 'रुपये-पैसे से दशमलव की समझ',
        topic_key: 'Decimals',
        difficulty: 'practice',
        duration_min: 9,
        xp_reward: 20,
        sort_order: 4,
        content: {
          image: '/src/assets/images/island_mathematics_1795416849903.jpg',
          simulationType: 'decimal-rupees',
          sections: [
            {
              heading_en: 'The Decimal Point',
              heading_hi: 'दशमलव बिंदु का महत्व',
              body_en:
                'Numbers to the left of the decimal point are whole units (like whole Rupees). Numbers to the right represent tenths (1/10) and hundredths (1/100), just like Paise!',
              body_hi:
                'दशमलव बिंदु के बाईं ओर पूरे अंक (जैसे पूरे रुपये) होते हैं और दाईं ओर दसवाँ (1/10) तथा सौवाँ (1/100) हिस्सा, जैसे पैसे!',
              example_en: '₹12.50 means 12 whole rupees and 50 paise (50/100 of a rupee).',
              example_hi: '₹12.50 का अर्थ है 12 पूरे रुपये और 50 पैसे।',
            },
          ],
          checkpoint: {
            question_en: 'How do you write 7 Rupees and 5 Paise in decimals?',
            question_hi: '7 रुपये 5 पैसे को दशमलव में कैसे लिखेंगे?',
            options_en: ['7.50', '7.05', '75.0', '0.75'],
            options_hi: ['7.50', '7.05', '75.0', '0.75'],
            correctIndex: 1,
            hint_en: '5 paise = 5/100, so 5 goes in the hundredths place.',
            hint_hi: '5 पैसे = 5/100, इसलिए 5 सौवें स्थान पर आएगा (7.05)।',
          },
        },
      },
      {
        id: 'les-math-int-1',
        chapter_id: 'ch-math-integers',
        subject_id: 'sub-math',
        grade: 7,
        title_en: 'Exploring Integers & Number Lines',
        title_hi: 'पूर्णांक और संख्या रेखा',
        topic_key: 'Integers',
        difficulty: 'practice',
        duration_min: 9,
        xp_reward: 20,
        sort_order: 5,
        content: {
          image: '/src/assets/images/island_mathematics_1795416849903.jpg',
          simulationType: 'number-line-integers',
          sections: [
            {
              heading_en: 'Positive, Zero & Negative',
              heading_hi: 'धनात्मक, शून्य और ऋणात्मक',
              body_en:
                'Integers include all positive counting numbers, zero, and negative numbers. Think of temperatures in Shimla (-4°C in winter) vs Jaipur (+32°C)!',
              body_hi:
                'पूर्णांकों में धनात्मक संख्याएँ, शून्य और ऋणात्मक संख्याएँ आती हैं। जैसे शिमला का तापमान (-4°C) और जयपुर का तापमान (+32°C)!',
              example_en: 'Moving right on a number line increases value; moving left decreases value. So -2 is greater than -7.',
              example_hi: 'संख्या रेखा पर दाईं ओर जाने पर मान बढ़ता है। इसलिए -2, -7 से बड़ा है।',
            },
          ],
          checkpoint: {
            question_en: 'Which integer is greater: -3 or -9?',
            question_hi: '-3 और -9 में कौन बड़ा है?',
            options_en: ['-9', '-3', 'Both are equal', '0 is smaller'],
            options_hi: ['-9', '-3', 'दोनों बराबर हैं', '0 छोटा है'],
            correctIndex: 1,
            hint_en: '-3 is closer to 0 (to the right of -9) on the number line.',
            hint_hi: 'संख्या रेखा पर -3, शून्य के अधिक पास (दाईं ओर) है।',
          },
        },
      },
      {
        id: 'les-sci-plants-1',
        chapter_id: 'ch-sci-plants',
        subject_id: 'sub-science',
        grade: 7,
        title_en: 'How Plants Make Food (Photosynthesis)',
        title_hi: 'पौधे भोजन कैसे बनाते हैं (प्रकाश संश्लेषण)',
        topic_key: 'Plant Nutrition',
        difficulty: 'foundational',
        duration_min: 10,
        xp_reward: 20,
        sort_order: 1,
        content: {
          image: '/src/assets/images/island_science_1795416848759.jpg',
          simulationType: 'plant-photosynthesis',
          sections: [
            {
              heading_en: 'Leaves: Nature’s Solar Kitchen',
              heading_hi: 'पत्तियाँ: प्रकृति की सौर रसोई',
              body_en:
                'Green plants are autotrophs—they prepare their own food inside leaves using sunlight, water from roots, and carbon dioxide from air through tiny pores called stomata.',
              body_hi:
                'हरे पौधे स्वपोषी होते हैं। वे सूर्य के प्रकाश, जड़ों से मिले पानी और हवा से कार्बन डाइऑक्साइड लेकर पत्तियों के रंध्रों (Stomata) द्वारा भोजन बनाते हैं।',
              example_en: 'Just like solar panels on a village school roof capture sunlight to make electricity, chlorophyll captures sunlight to make glucose!',
              example_hi: 'जैसे स्कूल की छत पर लगा सोलर पैनल धूप से बिजली बनाता है, वैसे ही क्लोरोफिल धूप से भोजन बनाता है!',
            },
          ],
          checkpoint: {
            question_en: 'Which gas do plants release during photosynthesis?',
            question_hi: 'प्रकाश संश्लेषण के दौरान पौधे कौन सी गैस छोड़ते हैं?',
            options_en: ['Nitrogen', 'Oxygen', 'Carbon Monoxide', 'Argon'],
            options_hi: ['नाइट्रोजन', 'ऑक्सीजन', 'कार्बन मोनोऑक्साइड', 'आर्गन'],
            correctIndex: 1,
            hint_en: 'Humans and animals breathe this gas in to stay alive.',
            hint_hi: 'मनुष्य और जीव-जंतु इसी गैस से साँस लेते हैं।',
          },
        },
      },
      {
        id: 'les-sci-light-1',
        chapter_id: 'ch-sci-light',
        subject_id: 'sub-science',
        grade: 7,
        title_en: 'Light, Reflection & Shadows',
        title_hi: 'प्रकाश, परावर्तन और छाया',
        topic_key: 'Light',
        difficulty: 'practice',
        duration_min: 9,
        xp_reward: 20,
        sort_order: 2,
        content: {
          image: '/src/assets/images/island_science_1795416848759.jpg',
          simulationType: 'light-reflection',
          sections: [
            {
              heading_en: 'Light Travels in Straight Lines',
              heading_hi: 'प्रकाश सीधी रेखा में चलता है',
              body_en:
                'When sunlight shines through a small gap in a tiled roof, you see a crisp straight beam. When light hits a shiny steel plate or mirror, it bounces back—this is reflection.',
              body_hi:
                'जब धूप किसी छोटे छेद से अंदर आती है, तो वह सीधी रेखा में दिखती है। जब प्रकाश किसी चमकदार थाली या दर्पण से टकराकर लौटता है, तो उसे परावर्तन कहते हैं।',
              example_en: 'Ambulances write "AMBULANCE" mirrored so drivers ahead can read it properly in their rear-view mirror.',
              example_hi: 'एम्बुलेंस पर नाम उल्टा लिखा होता है ताकि आगे चल रही गाड़ी के दर्पण में वह सीधा दिखे।',
            },
          ],
          checkpoint: {
            question_en: 'How many colours make up white sunlight in a rainbow?',
            question_hi: 'सफेद सूर्य के प्रकाश (इंद्रधनुष) में कितने रंग होते हैं?',
            options_en: ['5', '7', '9', '3'],
            options_hi: ['5', '7', '9', '3'],
            correctIndex: 1,
            hint_en: 'Remember VIBGYOR!',
            hint_hi: 'VIBGYOR (बैजानीहपीनाला) याद कीजिए!',
          },
        },
      },
      {
        id: 'les-eng-1',
        chapter_id: 'ch-eng-story',
        subject_id: 'sub-english',
        grade: 7,
        title_en: 'Active Voice & Everyday Storytelling',
        title_hi: 'अंग्रेज़ी वाक्य और कहानी लेखन',
        topic_key: 'Grammar',
        difficulty: 'foundational',
        duration_min: 8,
        xp_reward: 20,
        sort_order: 1,
        content: {
          image: '/src/assets/images/hero_learning_adventure_1795416849901.jpg',
          simulationType: 'concept-cards',
          sections: [
            {
              heading_en: 'Clear Subject-Verb-Object Sentences',
              heading_hi: 'सही वाक्य रचना (Subject-Verb-Object)',
              body_en:
                'Strong English sentences put the doer first, then the action, then the receiver: "Asha planted a mango sapling."',
              body_hi:
                'सरल अंग्रेज़ी वाक्यों में पहले कर्ता (Subject), फिर क्रिया (Verb), और फिर कर्म (Object) आता है।',
              example_en: 'Subject: Ravi | Verb: solved | Object: the puzzle -> "Ravi solved the puzzle."',
              example_hi: 'उदाहरण: "Ravi solved the puzzle." (रवि ने पहेली सुलझाई।)',
            },
          ],
          checkpoint: {
            question_en: 'Choose the correct past tense verb: "Yesterday, Meera ____ a letter to her friend."',
            question_hi: 'सही भूतकाल (Past Tense) चुनें: "Yesterday, Meera ____ a letter to her friend."',
            options_en: ['writes', 'wrote', 'writing', 'write'],
            options_hi: ['writes', 'wrote', 'writing', 'write'],
            correctIndex: 1,
            hint_en: '"Yesterday" shows the action already happened.',
            hint_hi: '"Yesterday" का मतलब है काम कल हो चुका है।',
          },
        },
      },
      {
        id: 'les-soc-1',
        chapter_id: 'ch-soc-panchayat',
        subject_id: 'sub-social',
        grade: 7,
        title_en: 'How Gram Sabha Works',
        title_hi: 'ग्राम सभा और पंचायत कैसे काम करती है',
        topic_key: 'Panchayati Raj',
        difficulty: 'foundational',
        duration_min: 8,
        xp_reward: 20,
        sort_order: 1,
        content: {
          image: '/src/assets/images/hero_learning_adventure_1795416849901.jpg',
          simulationType: 'concept-cards',
          sections: [
            {
              heading_en: 'Local Voices, Real Decisions',
              heading_hi: 'गाँव के लोगों की सीधी भागीदारी',
              body_en:
                'Every adult citizen (18+ years) in a village is a member of the Gram Sabha. Together they discuss water supply, school repairs, village roads, and elect the Gram Panchayat.',
              body_hi:
                'गाँव का हर 18 वर्ष या उससे अधिक आयु का नागरिक ग्राम सभा का सदस्य होता है। सब मिलकर पानी, स्कूल, सड़कों पर चर्चा करते हैं और ग्राम पंचायत चुनते हैं।',
              example_en: 'The Sarpanch leads the Gram Panchayat and works with Ward Panchs to implement community plans.',
              example_hi: 'सरपंच ग्राम पंचायत के प्रमुख होते हैं और वार्ड पंचों के साथ मिलकर विकास कार्य करते हैं।',
            },
          ],
          checkpoint: {
            question_en: 'What is the minimum age to participate and vote in a Gram Sabha?',
            question_hi: 'ग्राम सभा में भाग लेने और वोट देने की न्यूनतम आयु क्या है?',
            options_en: ['15 years', '18 years', '21 years', '25 years'],
            options_hi: ['15 वर्ष', '18 वर्ष', '21 वर्ष', '25 वर्ष'],
            correctIndex: 1,
            hint_en: 'It is the same legal voting age across India.',
            hint_hi: 'यह पूरे भारत में मतदान की समान आयु है।',
          },
        },
      },
      {
        id: 'les-hin-1',
        chapter_id: 'ch-hin-vyakaran',
        subject_id: 'sub-hindi',
        grade: 7,
        title_en: 'मुहावरे और उनका सही प्रयोग',
        title_hi: 'मुहावरे और उनका सही प्रयोग',
        topic_key: 'Idioms',
        difficulty: 'foundational',
        duration_min: 7,
        xp_reward: 20,
        sort_order: 1,
        content: {
          image: '/src/assets/images/mascot_gyaanmitra_1795416849468.jpg',
          simulationType: 'concept-cards',
          sections: [
            {
              heading_en: 'मुहावरों का जादू',
              heading_hi: 'मुहावरों का जादू',
              body_en:
                'जब कोई वाक्यांश अपने सामान्य अर्थ को छोड़कर कोई विशेष अर्थ देता है, तो उसे मुहावरा कहते हैं। जैसे "आँखों का तारा" का अर्थ है बहुत प्यारा होना।',
              body_hi:
                'जब कोई वाक्यांश अपने सामान्य अर्थ को छोड़कर कोई विशेष अर्थ देता है, तो उसे मुहावरा कहते हैं। जैसे "आँखों का तारा" का अर्थ है बहुत प्यारा होना।',
              example_en: 'रवि अपनी मेहनत से कक्षा में अव्वल आकर सबकी आँखों का तारा बन गया।',
              example_hi: 'रवि अपनी मेहनत से कक्षा में अव्वल आकर सबकी आँखों का तारा बन गया।',
            },
          ],
          checkpoint: {
            question_en: '"नौ दो ग्यारह होना" मुहावरे का सही अर्थ क्या है?',
            question_hi: '"नौ दो ग्यारह होना" मुहावरे का सही अर्थ क्या है?',
            options_en: ['गिनती सीखना', 'भाग जाना', 'सो जाना', 'दोस्ती करना'],
            options_hi: ['गिनती सीखना', 'भाग जाना', 'सो जाना', 'दोस्ती करना'],
            correctIndex: 1,
            hint_en: 'जब बिल्ली को देखकर चूहे तेज़ी से गायब हो जाते हैं!',
            hint_hi: 'जब बिल्ली को देखकर चूहे तेज़ी से गायब हो जाते हैं!',
          },
        },
      },
    ];

    const insertLesson = db.prepare(
      'INSERT INTO lessons (id, chapter_id, subject_id, grade, title_en, title_hi, topic_key, difficulty, duration_min, xp_reward, sort_order, content_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const l of lessons) {
      insertLesson.run(
        l.id,
        l.chapter_id,
        l.subject_id,
        l.grade,
        l.title_en,
        l.title_hi,
        l.topic_key,
        l.difficulty,
        l.duration_min,
        l.xp_reward,
        l.sort_order,
        JSON.stringify(l.content)
      );
    }

    // 5. Quiz Questions (all 4 types: mcq, true_false, fill_blank, match)
    const questions = [
      // Fractions lesson 1 (4 questions covering all 4 types!)
      {
        id: 'q-frac1-1',
        lesson_id: 'les-math-frac-1',
        q_type: 'mcq',
        prompt_en: 'One roti is cut into 4 equal pieces. Ravi eats 1 piece. What fraction of the roti did he eat?',
        prompt_hi: 'एक रोटी को 4 बराबर टुकड़ों में काटा गया। रवि ने 1 टुकड़ा खाया। उसने रोटी का कितना भिन्न खाया?',
        options: ['1/4', '3/4', '4/1', '1/2'],
        correct_answer: '1/4',
        explanation_en: '1 piece eaten out of 4 equal pieces is written as 1/4.',
        explanation_hi: '4 बराबर टुकड़ों में से 1 टुकड़ा खाने को 1/4 लिखा जाता है।',
        sort_order: 1,
      },
      {
        id: 'q-frac1-2',
        lesson_id: 'les-math-frac-1',
        q_type: 'true_false',
        prompt_en: 'True or False: In the fraction 3/7, the number 7 is called the numerator.',
        prompt_hi: 'सही या गलत: भिन्न 3/7 में संख्या 7 को अंश (Numerator) कहते हैं।',
        options: ['True', 'False'],
        correct_answer: 'False',
        explanation_en: 'False! 3 is the numerator (top) and 7 is the denominator (bottom).',
        explanation_hi: 'गलत! ऊपर की संख्या 3 अंश (Numerator) है और नीचे की संख्या 7 हर (Denominator) है।',
        sort_order: 2,
      },
      {
        id: 'q-frac1-3',
        lesson_id: 'les-math-frac-1',
        q_type: 'fill_blank',
        prompt_en: 'If a chocolate bar has 6 equal squares and you share 5 squares, the fraction shared is ___/6.',
        prompt_hi: 'यदि एक चॉकलेट में 6 बराबर हिस्से हैं और आप 5 हिस्से बाँटते हैं, तो बाँटा गया भिन्न ___/6 होगा।',
        options: [],
        correct_answer: '5',
        explanation_en: '5 chosen parts out of 6 total equal parts gives 5/6, so the missing numerator is 5.',
        explanation_hi: '6 बराबर हिस्सों में से 5 हिस्से लेने पर भिन्न 5/6 बनता है, इसलिए खाली स्थान में 5 आएगा।',
        sort_order: 3,
      },
      {
        id: 'q-frac1-4',
        lesson_id: 'les-math-frac-1',
        q_type: 'match',
        prompt_en: 'Match each everyday situation to its correct fraction:',
        prompt_hi: 'प्रत्येक स्थिति को उसके सही भिन्न से मिलाएँ:',
        options: {
          left: ['Half a glass of milk', '1 slice of a 4-slice paratha', '3 days out of 7 days'],
          right: ['1/4', '3/7', '1/2'],
        },
        correct_answer: {
          'Half a glass of milk': '1/2',
          '1 slice of a 4-slice paratha': '1/4',
          '3 days out of 7 days': '3/7',
        },
        explanation_en: 'Half = 1/2, 1 out of 4 = 1/4, and 3 out of 7 = 3/7.',
        explanation_hi: 'आधा = 1/2, 4 में से 1 = 1/4, और 7 में से 3 = 3/7।',
        sort_order: 4,
      },

      // Fractions lesson 2
      {
        id: 'q-frac2-1',
        lesson_id: 'les-math-frac-2',
        q_type: 'mcq',
        prompt_en: 'What is 2/5 + 1/5?',
        prompt_hi: '2/5 + 1/5 का मान क्या होगा?',
        options: ['3/10', '3/5', '2/5', '1/5'],
        correct_answer: '3/5',
        explanation_en: 'Since denominators are the same (5), add numerators: (2 + 1)/5 = 3/5.',
        explanation_hi: 'दोनों का हर 5 है, इसलिए अंश जोड़ें: (2 + 1)/5 = 3/5।',
        sort_order: 1,
      },
      {
        id: 'q-frac2-2',
        lesson_id: 'les-math-frac-2',
        q_type: 'true_false',
        prompt_en: 'True or False: 1/2 and 4/8 represent the exact same amount.',
        prompt_hi: 'सही या गलत: 1/2 और 4/8 बिल्कुल बराबर मात्रा दर्शाते हैं।',
        options: ['True', 'False'],
        correct_answer: 'True',
        explanation_en: 'Yes! Multiplying top and bottom of 1/2 by 4 gives 4/8.',
        explanation_hi: 'सही! 1/2 के अंश और हर को 4 से गुणा करने पर 4/8 ही मिलता है।',
        sort_order: 2,
      },
      {
        id: 'q-frac2-3',
        lesson_id: 'les-math-frac-2',
        q_type: 'fill_blank',
        prompt_en: '5/9 - 2/9 = ___/9.',
        prompt_hi: '5/9 - 2/9 = ___/9.',
        options: [],
        correct_answer: '3',
        explanation_en: 'Subtract numerators: 5 - 2 = 3, keeping denominator 9.',
        explanation_hi: '5 में से 2 घटाने पर 3 मिलता है।',
        sort_order: 3,
      },

      // Fractions lesson 3
      {
        id: 'q-frac3-1',
        lesson_id: 'les-math-frac-3',
        q_type: 'mcq',
        prompt_en: 'What is (1/2) × (4/5)?',
        prompt_hi: '(1/2) × (4/5) का उत्तर क्या होगा?',
        options: ['2/5', '4/7', '5/10', '1/5'],
        correct_answer: '2/5',
        explanation_en: '4/10 simplifies to 2/5 when divided by 2.',
        explanation_hi: '4/10 को 2 से सरल करने पर 2/5 मिलता है।',
        sort_order: 1,
      },
      {
        id: 'q-frac3-2',
        lesson_id: 'les-math-frac-3',
        q_type: 'fill_blank',
        prompt_en: 'One third of 12 mangoes is ___ mangoes.',
        prompt_hi: '12 आमों का एक-तिहाई (1/3) ___ आम होता है।',
        options: [],
        correct_answer: '4',
        explanation_en: '12 × (1/3) = 12 ÷ 3 = 4 mangoes.',
        explanation_hi: '12 को 3 से भाग देने पर 4 आम आते हैं।',
        sort_order: 2,
      },

      // Decimals
      {
        id: 'q-dec1-1',
        lesson_id: 'les-math-dec-1',
        q_type: 'mcq',
        prompt_en: 'Ravi buys a notebook for ₹15.50 and a pencil for ₹4.50. What is the total cost?',
        prompt_hi: 'रवि ₹15.50 की कॉपी और ₹4.50 की पेंसिल खरीदता है। कुल कीमत कितनी हुई?',
        options: ['₹19.00', '₹20.00', '₹20.50', '₹19.90'],
        correct_answer: '₹20.00',
        explanation_en: '15.50 + 4.50 = 20.00.',
        explanation_hi: '15.50 + 4.50 = ₹20.00।',
        sort_order: 1,
      },
      {
        id: 'q-dec1-2',
        lesson_id: 'les-math-dec-1',
        q_type: 'true_false',
        prompt_en: 'True or False: 0.5 is larger than 0.25.',
        prompt_hi: 'सही या गलत: 0.5 संख्या 0.25 से बड़ी है।',
        options: ['True', 'False'],
        correct_answer: 'True',
        explanation_en: '0.5 equals 0.50, which is double 0.25!',
        explanation_hi: 'सही! 0.5 को 0.50 लिख सकते हैं जो 0.25 से बड़ा है।',
        sort_order: 2,
      },

      // Integers
      {
        id: 'q-int1-1',
        lesson_id: 'les-math-int-1',
        q_type: 'mcq',
        prompt_en: 'What is (-5) + 8?',
        prompt_hi: '(-5) + 8 का मान क्या है?',
        options: ['-3', '3', '13', '-13'],
        correct_answer: '3',
        explanation_en: 'Starting at -5 and moving 8 steps right lands on +3.',
        explanation_hi: '-5 से 8 कदम दाईं ओर बढ़ने पर +3 मिलता है।',
        sort_order: 1,
      },
      {
        id: 'q-int1-2',
        lesson_id: 'les-math-int-1',
        q_type: 'fill_blank',
        prompt_en: 'The temperature was -2°C and rose by 6°C. The new temperature is ___°C.',
        prompt_hi: 'तापमान -2°C था और 6°C बढ़ गया। नया तापमान ___°C होगा।',
        options: [],
        correct_answer: '4',
        explanation_en: '-2 + 6 = 4°C.',
        explanation_hi: '-2 + 6 = 4°C।',
        sort_order: 2,
      },

      // Science: Plants
      {
        id: 'q-sci1-1',
        lesson_id: 'les-sci-plants-1',
        q_type: 'mcq',
        prompt_en: 'What green pigment helps leaves capture sunlight?',
        prompt_hi: 'पत्तियों में सूर्य का प्रकाश पकड़ने वाला हरा पदार्थ क्या कहलाता है?',
        options: ['Stomata', 'Chlorophyll', 'Root hair', 'Starch'],
        correct_answer: 'Chlorophyll',
        explanation_en: 'Chlorophyll gives leaves their green colour and traps solar energy.',
        explanation_hi: 'क्लोरोफिल पत्तियों को हरा रंग देता है और धूप की ऊर्जा सोखता है।',
        sort_order: 1,
      },
      {
        id: 'q-sci1-2',
        lesson_id: 'les-sci-plants-1',
        q_type: 'true_false',
        prompt_en: 'True or False: Plants take in Carbon Dioxide through tiny pores called stomata.',
        prompt_hi: 'सही या गलत: पौधे रंध्रों (Stomata) द्वारा कार्बन डाइऑक्साइड अंदर लेते हैं।',
        options: ['True', 'False'],
        correct_answer: 'True',
        explanation_en: 'Yes, stomata on the underside of leaves exchange gases.',
        explanation_hi: 'सही! पत्तियों के निचले हिस्से के रंध्र गैसों का आदान-प्रदान करते हैं।',
        sort_order: 2,
      },

      // Science: Light
      {
        id: 'q-sci2-1',
        lesson_id: 'les-sci-light-1',
        q_type: 'mcq',
        prompt_en: 'Bouncing back of light from a polished mirror is called:',
        prompt_hi: 'दर्पण से प्रकाश के टकराकर लौटने को क्या कहते हैं?',
        options: ['Absorption', 'Reflection', 'Shadow', 'Evaporation'],
        correct_answer: 'Reflection',
        explanation_en: 'Reflection is the bouncing back of light from a smooth surface.',
        explanation_hi: 'चमकदार सतह से प्रकाश का वापस लौटना परावर्तन (Reflection) कहलाता है।',
        sort_order: 1,
      },

      // English
      {
        id: 'q-eng1-1',
        lesson_id: 'les-eng-1',
        q_type: 'mcq',
        prompt_en: 'Identify the verb in: "The farmer watered the fields early."',
        prompt_hi: '"The farmer watered the fields early." वाक्य में क्रिया (Verb) कौन सी है?',
        options: ['farmer', 'watered', 'fields', 'early'],
        correct_answer: 'watered',
        explanation_en: '"Watered" describes the action done by the farmer.',
        explanation_hi: '"watered" काम (क्रिया) को दर्शाता है।',
        sort_order: 1,
      },

      // Social Science
      {
        id: 'q-soc1-1',
        lesson_id: 'les-soc-1',
        q_type: 'mcq',
        prompt_en: 'Who elects the Sarpanch and Ward Panchs in a village?',
        prompt_hi: 'गाँव में सरपंच और वार्ड पंचों का चुनाव कौन करता है?',
        options: ['District Collector', 'Gram Sabha', 'State Governor', 'Police'],
        correct_answer: 'Gram Sabha',
        explanation_en: 'All adult members of the Gram Sabha vote to elect their Gram Panchayat.',
        explanation_hi: 'ग्राम सभा के सभी वयस्क सदस्य ग्राम पंचायत का चुनाव करते हैं।',
        sort_order: 1,
      },

      // Hindi
      {
        id: 'q-hin1-1',
        lesson_id: 'les-hin-1',
        q_type: 'mcq',
        prompt_en: '"आँखों का तारा" मुहावरे का अर्थ है:',
        prompt_hi: '"आँखों का तारा" मुहावरे का अर्थ है:',
        options: ['बहुत गुस्सा होना', 'बहुत प्यारा होना', 'सो जाना', 'तेज़ दौड़ना'],
        correct_answer: 'बहुत प्यारा होना',
        explanation_en: '"आँखों का तारा" का अर्थ है अत्यंत प्रिय या प्यारा होना।',
        explanation_hi: '"आँखों का तारा" का अर्थ है अत्यंत प्रिय या प्यारा होना।',
        sort_order: 1,
      },
    ];

    const insertQ = db.prepare(
      'INSERT INTO questions (id, lesson_id, q_type, prompt_en, prompt_hi, options_json, correct_answer_json, explanation_en, explanation_hi, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const q of questions) {
      insertQ.run(
        q.id,
        q.lesson_id,
        q.q_type,
        q.prompt_en,
        q.prompt_hi,
        JSON.stringify(q.options),
        JSON.stringify(q.correct_answer),
        q.explanation_en,
        q.explanation_hi,
        q.sort_order
      );
    }

    // 6. Demo Users (all roles)
    const demoPassHash = hashPassword('gyaan123');
    const insertUser = db.prepare(
      'INSERT INTO users (id, email, password_hash, full_name, role, school_id, preferred_language, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );

    // Demo Student: Ravi Kumar (Class 7, Hindi, Math/Fractions, XP 420, Coins 120, Streak 5)
    const raviId = 'user-ravi';
    insertUser.run(raviId, 'ravi@gyaanquest.in', demoPassHash, 'Ravi Kumar', 'student', schoolId, 'hi', 1);
    db.prepare(
      'INSERT INTO student_profiles (user_id, class_id, grade, xp, coins, streak_days, interests_json, onboarding_completed, assessment_score, avatar_seed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(raviId, 'class-7a', 7, 420, 120, 5, JSON.stringify(['Mathematics', 'Science']), 1, 72, 'ravi');

    // Classmates for Leaderboard
    const classmates = [
      { id: 'user-ananya', email: 'ananya@gyaanquest.in', name: 'Ananya Verma', xp: 580, coins: 165, streak: 7 },
      { id: 'user-kabir', email: 'kabir@gyaanquest.in', name: 'Kabir Singh', xp: 495, coins: 140, streak: 6 },
      { id: 'user-priya', email: 'priya@gyaanquest.in', name: 'Priya Patel', xp: 390, coins: 95, streak: 4 },
      { id: 'user-aman', email: 'aman@gyaanquest.in', name: 'Aman Yadav', xp: 310, coins: 80, streak: 3 },
    ];
    for (const c of classmates) {
      insertUser.run(c.id, c.email, demoPassHash, c.name, 'student', schoolId, 'en', 1);
      db.prepare(
        'INSERT INTO student_profiles (user_id, class_id, grade, xp, coins, streak_days, interests_json, onboarding_completed, assessment_score, avatar_seed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(c.id, 'class-7a', 7, c.xp, c.coins, c.streak, JSON.stringify(['Mathematics', 'English']), 1, 78, c.id);
    }

    // Demo Teacher: Meena Sharma
    const teacherId = 'user-teacher';
    insertUser.run(teacherId, 'meena@gyaanquest.in', demoPassHash, 'Meena Sharma', 'teacher', schoolId, 'en', 1);
    db.prepare('INSERT INTO teacher_profiles (user_id, assigned_class_ids_json, subject_specialty) VALUES (?, ?, ?)').run(
      teacherId,
      JSON.stringify(['class-7a', 'class-8a']),
      'Mathematics & Science'
    );

    // Demo Parent: Suresh Kumar (linked to Ravi Kumar)
    const parentId = 'user-parent';
    insertUser.run(parentId, 'suresh@gyaanquest.in', demoPassHash, 'Suresh Kumar', 'parent', schoolId, 'hi', 1);
    db.prepare('INSERT INTO parent_profiles (user_id, linked_student_ids_json, phone) VALUES (?, ?, ?)').run(
      parentId,
      JSON.stringify([raviId]),
      '+91 98765 43210'
    );

    // Demo Admin: Dr. Arvind Verma
    const adminId = 'user-admin';
    insertUser.run(adminId, 'admin@gyaanquest.in', demoPassHash, 'Dr. Arvind Verma', 'admin', schoolId, 'en', 1);

    // 7. Ravi's Seed Progress & Quiz Attempts (Fractions 55%, Decimals 85%, Integers 78%, Plants 80%)
    const insertProg = db.prepare(
      'INSERT INTO learning_progress (id, student_id, lesson_id, subject_id, topic_key, status, best_accuracy, attempts_count, time_spent_sec, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\', ?))'
    );
    insertProg.run('prog-ravi-1', raviId, 'les-math-frac-1', 'sub-math', 'Fractions', 'completed', 55, 2, 460, '-2 days');
    insertProg.run('prog-ravi-2', raviId, 'les-math-dec-1', 'sub-math', 'Decimals', 'completed', 85, 1, 390, '-1 days');
    insertProg.run('prog-ravi-3', raviId, 'les-math-int-1', 'sub-math', 'Integers', 'completed', 78, 1, 420, '-3 days');
    insertProg.run('prog-ravi-4', raviId, 'les-sci-plants-1', 'sub-science', 'Plant Nutrition', 'completed', 80, 1, 350, '-1 days');

    // Classmates progress so Teacher analytics look real
    insertProg.run('prog-ananya-1', 'user-ananya', 'les-math-frac-1', 'sub-math', 'Fractions', 'completed', 92, 1, 340, '-1 days');
    insertProg.run('prog-ananya-2', 'user-ananya', 'les-math-dec-1', 'sub-math', 'Decimals', 'completed', 88, 1, 310, '-1 days');
    insertProg.run('prog-kabir-1', 'user-kabir', 'les-math-frac-1', 'sub-math', 'Fractions', 'completed', 65, 2, 480, '-2 days');
    insertProg.run('prog-priya-1', 'user-priya', 'les-math-frac-1', 'sub-math', 'Fractions', 'completed', 50, 2, 510, '-2 days');

    // Ravi earned badges
    db.prepare('INSERT INTO student_badges (id, student_id, badge_id) VALUES (?, ?, ?)').run(
      'sb-ravi-1',
      raviId,
      'badge-first-quest'
    );
    db.prepare('INSERT INTO student_badges (id, student_id, badge_id) VALUES (?, ?, ?)').run(
      'sb-ravi-2',
      raviId,
      'badge-quiz-starter'
    );
    db.prepare('INSERT INTO student_badges (id, student_id, badge_id) VALUES (?, ?, ?)').run(
      'sb-ravi-3',
      raviId,
      'badge-math-explorer'
    );

    // XP history for Ravi
    const insertXp = db.prepare(
      'INSERT INTO xp_transactions (id, student_id, amount, source_type, source_id, description, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime(\'now\', ?))'
    );
    insertXp.run('xp-ravi-1', raviId, 120, 'seed', 'initial-onboarding', 'Welcome & Initial Assessment', '-5 days');
    insertXp.run('xp-ravi-2', raviId, 100, 'seed', 'streak-bonus', '5-Day Learning Streak Milestone', '-3 days');
    insertXp.run('xp-ravi-3', raviId, 100, 'seed', 'decimals-mastery', 'Decimals Lesson + Quiz Mastery', '-2 days');
    insertXp.run('xp-ravi-4', raviId, 100, 'seed', 'science-explorer', 'Plant Nutrition Exploration', '-1 days');

    // Recommendations for Ravi based on exact rule engine
    updateRecommendationsForTopic({ studentId: raviId, subjectId: 'sub-math', topicKey: 'Fractions', accuracy: 55, grade: 7 });
    updateRecommendationsForTopic({ studentId: raviId, subjectId: 'sub-math', topicKey: 'Decimals', accuracy: 85, grade: 7 });
    updateRecommendationsForTopic({ studentId: raviId, subjectId: 'sub-math', topicKey: 'Integers', accuracy: 78, grade: 7 });

    // Teacher assignment for Class 7
    db.prepare(
      'INSERT INTO assignments (id, teacher_id, class_id, lesson_id, title, due_date) VALUES (?, ?, ?, ?, ?, date(\'now\', \'+3 days\'))'
    ).run('assign-1', teacherId, 'class-7a', 'les-math-frac-2', 'Equivalent Fractions Practice Quest');
    db.prepare(
      'INSERT INTO assignments (id, teacher_id, class_id, lesson_id, title, due_date) VALUES (?, ?, ?, ?, ?, date(\'now\', \'+5 days\'))'
    ).run('assign-2', teacherId, 'class-7a', 'les-sci-light-1', 'Light & Reflection Lab Quiz');
  });

  runSeed();
}
