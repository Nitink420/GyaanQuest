export interface GameQuestItem {
  id: string;
  subjectEn: string;
  subjectHi: string;
  promptEn: string;
  promptHi: string;
  optionsEn: string[];
  optionsHi: string[];
  correctIndex: number;
  hintEn: string;
  hintHi: string;
}

export const GAME_QUEST_BANK: GameQuestItem[] = [
  {
    id: 'gq-1',
    subjectEn: 'Mathematics',
    subjectHi: 'गणित',
    promptEn: 'What is 1/2 + 1/4?',
    promptHi: '1/2 + 1/4 कितना होता है?',
    optionsEn: ['3/4', '2/6', '1/6', '2/4'],
    optionsHi: ['3/4', '2/6', '1/6', '2/4'],
    correctIndex: 0,
    hintEn: 'Think of half a roti plus a quarter roti: 2/4 + 1/4.',
    hintHi: 'आधी रोटी (2/4) में चौथाई रोटी (1/4) जोड़ें।',
  },
  {
    id: 'gq-2',
    subjectEn: 'Science',
    subjectHi: 'विज्ञान',
    promptEn: 'Which gas do green plants take in for photosynthesis?',
    promptHi: 'प्रकाश संश्लेषण के लिए पौधे कौन-सी गैस लेते हैं?',
    optionsEn: ['Oxygen', 'Carbon Dioxide', 'Nitrogen', 'Helium'],
    optionsHi: ['ऑक्सीजन', 'कार्बन डाइऑक्साइड', 'नाइट्रोजन', 'हीलियम'],
    correctIndex: 1,
    hintEn: 'Leaves absorb CO₂ through tiny pores called stomata.',
    hintHi: 'पत्तियाँ रंध्र (stomata) से CO₂ सोखती हैं।',
  },
  {
    id: 'gq-3',
    subjectEn: 'Mathematics',
    subjectHi: 'गणित',
    promptEn: '₹5 and 25 Paise written as a decimal is:',
    promptHi: '₹5 और 25 पैसे को दशमलव में कैसे लिखेंगे?',
    optionsEn: ['₹5.025', '₹5.25', '₹52.5', '₹0.525'],
    optionsHi: ['₹5.025', '₹5.25', '₹52.5', '₹0.525'],
    correctIndex: 1,
    hintEn: '100 paise = 1 rupee, so 25 paise = 0.25 rupee.',
    hintHi: '100 पैसे = 1 रुपया, इसलिए 25 पैसे = 0.25 रुपये।',
  },
  {
    id: 'gq-4',
    subjectEn: 'Science',
    subjectHi: 'विज्ञान',
    promptEn: 'What is the SI unit of Force?',
    promptHi: 'बल (Force) का SI मात्रक क्या है?',
    optionsEn: ['Watt', 'Joule', 'Newton', 'Volt'],
    optionsHi: ['वाट', 'जूल', 'न्यूटन', 'वोल्ट'],
    correctIndex: 2,
    hintEn: 'Named after Sir Isaac Newton.',
    hintHi: 'यह सर आइजैक न्यूटन के नाम पर रखा गया है।',
  },
  {
    id: 'gq-5',
    subjectEn: 'English',
    subjectHi: 'अंग्रेज़ी',
    promptEn: 'Choose the past tense of "write":',
    promptHi: '"Write" का भूतकाल (Past Tense) चुनें:',
    optionsEn: ['Writed', 'Wrote', 'Writing', 'Writes'],
    optionsHi: ['Writed', 'Wrote', 'Writing', 'Writes'],
    correctIndex: 1,
    hintEn: 'Yesterday, Ravi ___ a letter to his friend.',
    hintHi: 'Yesterday, Ravi ___ a letter.',
  },
  {
    id: 'gq-6',
    subjectEn: 'Mathematics',
    subjectHi: 'गणित',
    promptEn: 'If 3x = 18, what is the value of x?',
    promptHi: 'यदि 3x = 18 है, तो x का मान क्या होगा?',
    optionsEn: ['5', '6', '9', '15'],
    optionsHi: ['5', '6', '9', '15'],
    correctIndex: 1,
    hintEn: 'Divide both sides by 3: 18 ÷ 3.',
    hintHi: 'दोनों तरफ 3 से भाग दें: 18 ÷ 3।',
  },
  {
    id: 'gq-7',
    subjectEn: 'Social Science',
    subjectHi: 'सामाजिक विज्ञान',
    promptEn: 'Which river is the longest river flowing entirely in India?',
    promptHi: 'भारत में बहने वाली सबसे लंबी नदी कौन-सी है?',
    optionsEn: ['Ganga', 'Yamuna', 'Kaveri', 'Narmada'],
    optionsHi: ['गंगा', 'यमुना', 'कावेरी', 'नर्मदा'],
    correctIndex: 0,
    hintEn: 'It originates from Gangotri glacier in Uttarakhand.',
    hintHi: 'यह उत्तराखंड के गंगोत्री ग्लेशियर से निकलती है।',
  },
  {
    id: 'gq-8',
    subjectEn: 'Science',
    subjectHi: 'विज्ञान',
    promptEn: 'Which planet is closest to the Sun?',
    promptHi: 'सूर्य के सबसे निकट कौन-सा ग्रह है?',
    optionsEn: ['Venus', 'Mars', 'Mercury', 'Earth'],
    optionsHi: ['शुक्र', 'मंगल', 'बुध', 'पृथ्वी'],
    correctIndex: 2,
    hintEn: 'In Hindi it is called Budh (बुध).',
    hintHi: 'यह सौरमंडल का सबसे छोटा और पहला ग्रह है।',
  },
  {
    id: 'gq-9',
    subjectEn: 'Mathematics',
    subjectHi: 'गणित',
    promptEn: 'What is the perimeter of a square of side 7 cm?',
    promptHi: '7 सेमी भुजा वाले वर्ग का परिमाप कितना होगा?',
    optionsEn: ['14 cm', '21 cm', '28 cm', '49 cm'],
    optionsHi: ['14 सेमी', '21 सेमी', '28 सेमी', '49 सेमी'],
    correctIndex: 2,
    hintEn: 'Perimeter of a square = 4 × side.',
    hintHi: 'वर्ग का परिमाप = 4 × भुजा।',
  },
  {
    id: 'gq-10',
    subjectEn: 'Science',
    subjectHi: 'विज्ञान',
    promptEn: 'Water freezes into ice at what temperature (°C)?',
    promptHi: 'पानी कितने डिग्री सेल्सियस (°C) पर बर्फ बनता है?',
    optionsEn: ['100°C', '37°C', '0°C', '10°C'],
    optionsHi: ['100°C', '37°C', '0°C', '10°C'],
    correctIndex: 2,
    hintEn: '100°C is boiling point; freezing point is at zero.',
    hintHi: '100°C पर पानी उबलता है और शून्य पर जमता है।',
  },
];

export function pickQuestRun(count = 5): GameQuestItem[] {
  const pool = [...GAME_QUEST_BANK];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}
