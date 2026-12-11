const LEARNER = ["Interested in learning","Listens attentively","Works well with other children","Works well independently","Keeps trying even when tasks are difficult","Presents work carefully and neatly","Follows instructions well"];
const SOCIAL_EMOTIONAL = ["Is happy at school","Behaves well in class","Mixes well with other children","Is sensitive to others' feelings","Behaves well in the playground","Manages and expresses own feelings well"];
const PE = ["Demonstrates skills in movement activities","Has gross motor skills/manipulative skills","Has stamina & agility","Participates willingly in physical activities","Understands and follows the rules of the games"];
const MUSIC = ["Has a correct ear for pitch","Interprets the basic principles of notation","Manipulates musical elements to communicate given ideas","Shows interest in learning music","Sings to correct rhythm"];
const ART = ["Analyzes elements of art within their creation","Demonstrates growth in artistic skills","Is able to select material and technique to communicate an idea","Shows interest in art activities"];
const SPANISH = ["Can count in the given language","Can read letters/words","Is good at basic communication"];
const NEWARI = ["Can answer basic questions in this language","Can read and write common words","Has basic Knowledge of Newari culture and tradition"];

// ---------------------------------------------------------------------------
// Grades 1–3: descriptive progress reports, exactly as the school's sample
// marksheets (Sample_Marksheet_Gr_I/II/III_Final.pdf, Dec 2026). Outcomes are
// listed in the same order as on the printed sheet. `layout` gives the two
// columns of page 1 and page 2.
// ---------------------------------------------------------------------------
const JR_LEARNER = ["Interested in learning","Listens attentively","Works well with other children","Works well independently","Keeps trying even when tasks are difficult","Presents work carefully and neatly","Follows instructions well"];
const JR_SOCIAL_EMOTIONAL = ["Is happy at school","Behaves well in class","Mixes well with other children","Is sensitive to others’ feelings","Behaves well in the playground","Manages and expresses own feelings well"];
const JR_PE = ["Participates willingly in physical activities","Understands and follows the rules of the games","Demonstrates skills in movement activities","Has gross motor skills/manipulative skills","Has stamina and agility"];
const JR_MUSIC = ["Shows interest in learning music","Has a correct ‘ear’ for pitch","Sings to correct rhythm","Interprets the basic principles of notation","Manipulates musical elements to communicate given ideas"];
const JR_THIRD = ["Is good at basic communication","Can read letters/words","Can count in the given language"];
const JR_NEWARI = ["Has basic knowledge of Newari culture and tradition","Can answer basic questions in this language","Can read and write common words"];
const JR_ECA = ["Willingly takes part in ECA activities","Understands and follows instructions well","Follows ECA codes of conduct","Strives to achieve goals"];
const JR_ICT_12 = ["Has a basic knowledge of computer","Uses MS paint and word","Knows input and output computer devices","Has a good computer etiquette"];

const NEPALI_GR1 = [
  "सरल शब्द भएका वाक्य पढ्न सक्छन् ।",
  "छलफलका माध्यमबाट आफ्नो मनका कुरा स्पष्टसँग उच्चारण गरी व्यक्त गर्न सक्छन् ।",
  "क–ज्ञ सम्म र अ–अः सम्म राम्रोसँग लेख्न, पढ्न र भन्न सक्छन् ।",
  "सरल प्रश्न–उत्तर लेख्न सक्छन् ।",
  "सरल वाक्यमा भनिएका कुरा सुनेर ठिक र बेठिक छुट्याउन सक्छन् ।",
  "वाक्यहरू बोल्दा सही चिन्ह, उचित मात्रा आदिको प्रयोग गरी नेपाली भाषा शुद्धसँग बोल्ने अभ्यास गर्छन् ।"
];
const NEPALI_GR2 = [
  "नेपाली भाषामा भनिएका सरल प्रकारका निर्देशनहरू सुनेर गर्न सक्छन् ।",
  "सरल शब्द र वाक्य भएका पाठ्यपुस्तक पढ्न सक्छन् ।",
  "सरल नेपाली भाषामा लेखिएका सूचना, समाचार, कथा, साहित्य आदि पढेर आशय बुझ्न सक्छन् ।",
  "मनका कुरा व्यक्त गर्न सक्छन् ।",
  "सरल प्रश्न उत्तर लेख्न सक्छन् ।",
  "नेपाली व्याकरण सम्बन्धी साधारण ज्ञान राख्छन् ।"
];
const NEPALI_GR3 = [
  "प्रश्न उत्तर तथा सम्बन्धित विषयमा विचार प्रस्तुत गर्न सक्छन् ।",
  "विभिन्न प्रकारका निर्देशनहरू सुनेर गर्न र गराउन सक्छन् ।",
  "सूचना, समाचार, कथा, साहित्य आदि पढेर आशय बुझ्न सक्छन् ।",
  "सरल नेपाली व्याकरण गर्न सक्छन् ।",
  "सरल विषय वस्तुका बारेमा छोटो लिखित रचना तयार पार्न सक्छन् ।",
  "शुद्धसँग नेपालीमा बोल्न सक्छन् ।",
  "मात्रा चिन्हको सही उच्चारण गर्दै सही हिज्जे मिलाएर पढ्न सक्छन् ।",
  "आफूले पढेका, सुनेका, देखेका कुराहरू स–विस्तार हस्त लेखन गर्न सक्छन् ।",
  "वाक्य रचना गर्दा शुद्ध नेपाली व्याकरण प्रयोग गर्न सक्छन् ।",
  "सूचना तथा प्रविधिको जानकारी राख्छन् ।"
];

const GRADE1 = {
  type: "descriptive",
  roman: "I",
  subjects: [
    { name: "ENGLISH/LANGUAGE ARTS", outcomes: ["Contributes to discussions and interactions","Expresses ideas clearly when speaking/writing","Listens with understanding","Displays positive attitude towards books and reading","Can read phonetically by sounding out each letter","Retains sight vocabulary","Reads and understands basic stories","Reads with fluency and expression","Is able to print/write letters","Penmanship is neat and legible","Spells phonetically grade level appropriate words","Writes in complete sentences","Expresses ideas clearly in writing","Has a good phonetic awareness","Distinguishes long and short vowel/consonant sounds","Reads common sight words","Uses punctuation marks correctly"] },
    { name: "SCIENCE", outcomes: ["Shows interest in nature and animals","Demonstrates curiosity","Observes carefully","Participates in experiments and projects","Can recall class experiments and projects","Understands basic concepts","Has a good understanding of plants, animals and birds","Can describe the Solar System","Is aware of health, safety, diseases and environment"] },
    { name: "SOCIAL STUDIES", outcomes: ["Has an understanding of themselves and their surroundings","Demonstrates interest in learning about people, places and time","Has a general understanding about their place in the community","Participates in group discussions","Compares between societies in the past and now","Has a sense of Nepalese history","Explains and follows socially acceptable behaviours","Has knowledge of various places and landforms of Nepal"] },
    { name: "MATHEMATICS", outcomes: ["Counts, reads and writes whole numbers from 0 to 1000","Compares and orders whole numbers to 100","Counts and groups objects into ones, tens, hundreds, thousands","Demonstrates understanding of addition and subtraction with borrowing and carrying over","Identifies the idea of >more or <less than a given number","Knows time table of 2's, 5's, 10's and 100's","Tells time to the nearest hour/ half an hour/ quarter of an hour","Identifies, describes and compares different shapes","Classifies objects by common attributes","Understands the concept of graphing","Has an understanding of basic fractions","Can measure in centimeters and meters","Knows the differences between odd and even numbers"] },
    { name: "नेपाली", outcomes: NEPALI_GR1 },
    { name: "ICT SKILLS/COMPUTER", outcomes: JR_ICT_12 },
    { name: "MUSIC & SINGING", outcomes: JR_MUSIC },
    { name: "THIRD LANGUAGE", label: "THIRD LANGUAGE:", outcomes: JR_THIRD },
    { name: "NEWARI", outcomes: JR_NEWARI },
    { name: "PHYSICAL EDUCATION", outcomes: JR_PE },
    { name: "ECA I", label: "ECA I:", outcomes: JR_ECA },
    { name: "ECA II", label: "ECA II:", outcomes: JR_ECA },
    { name: "YOUR CHILD AS A LEARNER", outcomes: JR_LEARNER },
    { name: "YOUR CHILD'S SOCIAL AND EMOTIONAL DEVELOPMENT", outcomes: JR_SOCIAL_EMOTIONAL }
  ],
  layout: {
    p1: [["ENGLISH/LANGUAGE ARTS", "SCIENCE", "SOCIAL STUDIES"], ["MATHEMATICS", "नेपाली", "ICT SKILLS/COMPUTER", "MUSIC & SINGING", "THIRD LANGUAGE", "NEWARI"]],
    p2: [["PHYSICAL EDUCATION", "ECA I", "ECA II"], ["YOUR CHILD AS A LEARNER", "YOUR CHILD'S SOCIAL AND EMOTIONAL DEVELOPMENT"]]
  }
};

const GRADE2 = {
  type: "descriptive",
  roman: "II",
  subjects: [
    { name: "ENGLISH/LANGUAGE ARTS", outcomes: ["Contributes to discussions and interactions","Expresses ideas clearly when speaking/writing","Listens with understanding","Displays a positive attitude towards books and reading","Can read phonetically by sounding out each letter","Retains sight vocabulary","Reads and understands basic stories","Reads with fluency and expression","Is able to print/write letters","Penmanship is neat and legible","Spells phonetically grade level appropriate words","Writes in complete sentences","Expresses ideas clearly in writing","Has phonetic awareness","Distinguishes long and short vowel/consonant sounds","Reads common sight words","Uses punctuation marks correctly"] },
    { name: "SCIENCE", outcomes: ["Shows an interest in nature and animals","Demonstrates curiosity","Participates in experiments and projects","Can recall class experiments and projects","Understands basic concepts","Knows about the Human Body","Has a good understanding of plants, animals and birds","Can describe the Solar System","Is aware of health, safety, disease and environment"] },
    { name: "SOCIAL STUDIES", outcomes: ["Has an understanding of themselves and the surroundings","Demonstrates interest in learning about people, places and times","Has a general understanding about their place in the community","Participates in group discussions and interactions","Compares between societies in the past & now","Has a basic knowledge of Nepalese history and historical places","Explains and follows socially acceptable behaviour","Has knowledge of various places and landforms of Nepal"] },
    { name: "MATHEMATICS", outcomes: ["Counts, reads and writes whole numbers from 0 to 1000","Compares and orders whole numbers to 100","Counts and groups objects into ones, tens, hundreds, thousands","Demonstrates understanding of addition and subtraction with borrowing and carrying over","Identifies the idea of >more or <less than a given number","Knows time table of 2's, 3's, 5's, 10's and 100's","Tells time to the nearest hour/ half an hour/ quarter of an hour","Identifies, describes and compares different shapes","Classifies objects by common attributes","Understands the concept of graphing","Has an understanding of basic fractions","Can measure in centimeters and meters","Knows the difference between odd and even numbers"] },
    { name: "नेपाली", outcomes: NEPALI_GR2 },
    { name: "ICT SKILLS/COMPUTER", outcomes: JR_ICT_12 },
    { name: "MUSIC & SINGING", outcomes: JR_MUSIC },
    { name: "THIRD LANGUAGE", outcomes: JR_THIRD },
    { name: "NEWARI", outcomes: JR_NEWARI },
    { name: "PHYSICAL EDUCATION", outcomes: JR_PE },
    { name: "ECA I", label: "ECA I:", outcomes: JR_ECA },
    { name: "ECA II", label: "ECA II:", outcomes: JR_ECA },
    { name: "YOUR CHILD AS A LEARNER", outcomes: JR_LEARNER },
    { name: "YOUR CHILD'S SOCIAL AND EMOTIONAL DEVELOPMENT", outcomes: JR_SOCIAL_EMOTIONAL }
  ],
  layout: {
    p1: [["ENGLISH/LANGUAGE ARTS", "SCIENCE", "SOCIAL STUDIES"], ["MATHEMATICS", "नेपाली", "ICT SKILLS/COMPUTER", "MUSIC & SINGING", "THIRD LANGUAGE"]],
    p2: [["NEWARI", "PHYSICAL EDUCATION", "ECA I", "ECA II"], ["YOUR CHILD AS A LEARNER", "YOUR CHILD'S SOCIAL AND EMOTIONAL DEVELOPMENT"]]
  }
};

const GRADE3 = {
  type: "descriptive",
  roman: "III",
  accent: true,
  subjects: [
    { name: "ENGLISH/LANGUAGE ARTS", outcomes: ["Contributes to discussions and interactions","Expresses ideas clearly when speaking/writing","Listens with understanding","Displays positive attitude towards books and reading","Can read phonetically by sounding out each letter","Retains sight vocabulary","Reads and understands basic stories","Reads with fluency and expression","Expresses ideas clearly in writing","Is able to understand and answer comprehensive passages","Penmanship is neat and legible","Spells phonetically grade level appropriate words","Writes in complete sentences","Has a good phonetic awareness","Distinguishes long and short vowel/consonant sounds","Reads common sight words","Uses punctuation appropriately","Is able to print/write letters"] },
    { name: "SCIENCE", outcomes: ["Demonstrates curiosity","Shows interest in nature and animals","Observes carefully","Participates in experiments and projects","Can recall class experiments and projects","Understands basic concepts of Science","Has a good understanding of the Human body","Can talk about energy, forms and matter","Can describe the Solar System and the Universe","Is aware of health, safety, diseases and environment"] },
    { name: "SOCIAL STUDIES", outcomes: ["Has a general understanding about their place in the community","Demonstrates interest in learning about people, places and time","Has an understanding of themselves and their surroundings","Participates in group discussions","Has basic awareness on business, economy and employment","Has tolerance and respect for multi-cultures and ethnic groups","Is aware of historical places and events of Nepal","Participates in social work with a feeling of citizenship","Has a good sense of the country and its community","Has a good sense of land forms, continents and countries"] },
    { name: "MATHEMATICS", outcomes: ["Counts, reads and writes whole numbers from 0 to 10,000","Compares and orders whole numbers from 100 to 10,000","Compares and groups objects into ones, tens, hundreds, thousands, ten thousands, Lakhs","Understands the concept of division","Understands the basic concept of area, perimeter, etc.","Knows the multiplication tables","Understands the concept of multiplication","Tells time to the nearest hour/half an hour/quarter of an hour","Identifies, describes and compares 2D, 3D shapes","Understands the concept of graphing","Has an understanding of basic fractions","Can measure in inches, centimeters and meters","Adds with carrying over/ Subtracts with borrowing","Is able to solve word problems"] },
    { name: "नेपाली", outcomes: NEPALI_GR3 },
    { name: "ICT SKILLS/COMPUTER", outcomes: ["Has a strong fundamental knowledge of computer","Uses MS paint and word","Describes processing function of computer","Has a good computer etiquette"] },
    { name: "MUSIC & SINGING", outcomes: JR_MUSIC },
    { name: "THIRD LANGUAGE", label: "THIRD LANGUAGE:", outcomes: JR_THIRD },
    { name: "NEWARI", outcomes: JR_NEWARI },
    { name: "PHYSICAL EDUCATION", outcomes: JR_PE },
    { name: "ECA I", label: "ECA I:", outcomes: JR_ECA },
    { name: "ECA II", label: "ECA II:", outcomes: JR_ECA },
    { name: "YOUR CHILD AS A LEARNER", outcomes: JR_LEARNER },
    { name: "YOUR CHILD'S SOCIAL AND EMOTIONAL DEVELOPMENT", outcomes: JR_SOCIAL_EMOTIONAL }
  ],
  layout: {
    p1: [["ENGLISH/LANGUAGE ARTS", "SCIENCE", "SOCIAL STUDIES"], ["MATHEMATICS", "नेपाली", "ICT SKILLS/COMPUTER", "MUSIC & SINGING"]],
    p2: [["THIRD LANGUAGE", "NEWARI", "PHYSICAL EDUCATION", "ECA I"], ["ECA II", "YOUR CHILD AS A LEARNER", "YOUR CHILD'S SOCIAL AND EMOTIONAL DEVELOPMENT"]]
  }
};

const SENIOR = {
  type: "gpa",
  totalAfter: "SPANISH/CHINESE",
  subjects: [
    { name: "ENGLISH", credit: 5 },
    { name: "NEPALI/ELECTIVE ENGLISH", credit: 5 },
    { name: "C. MATHEMATICS", credit: 5 },
    { name: "SCIENCE AND TECHNOLOGY", credit: 5 },
    { name: "SOCIAL STUDIES AND HUMAN VALUE EDUCATION", credit: 5 },
    { name: "OPT I: OPTIONAL MATHEMATICS/ENVIRONMENT EDUCATION", credit: "" },
    { name: "OPT II: COMPUTER/ICT SKILLS", credit: "" },
    { name: "HEALTH, PHYSICAL EDUCATION & CREATIVE ARTS", credit: 3 },
    { name: "NEWARI/OPTIONAL ENGLISH", credit: 4 },
    { name: "SPANISH/CHINESE", credit: "" },
    { name: "ART & CRAFT", credit: 4 },
    { name: "PHYSICAL EDUCATION", credit: 4 },
    { name: "MUSIC & SINGING", credit: 4 }
  ],
  learningSkills: [
    { name: "Creativity", desc: "The child expresses in original style while trying to do new things or adopt new styles as opposed to merely copying others." },
    { name: "Self-regulation", desc: "The child has a strong sense of responsibility and follows all procedures and policies at school without having to be reminded. He/She also displays socially acceptable behavior while appearing positive, responsible, empathetic and respectful." },
    { name: "Confidence", desc: "The child trusts in self and attempts to take challenges with an attitude to learn from mistakes rather than fearing them." },
    { name: "Social and leadership qualities", desc: "The child can easily work with others making them feel compatible. He/She takes/assigns others appropriate roles and demonstrates the ability to give direction in team at all times." },
    { name: "Critical thinking", desc: "The child can segregate facts from fiction and opinions while analyzing the strength of any argument. He/She can ask right questions before jumping into a conclusion." },
    { name: "Curiosity", desc: "The child takes an interest in ongoing experience, keeps exploring and finds all subjects/topics fascinating as a result of which he/she gets a sheer satisfaction when able to master a new skill or knowledge." }
  ],
  curricular: ["THIRD LANGUAGE", "SPORTING ACTIVITY", "NON-SPORTING ACTIVITY"]
};

const GRADE_SCALE = [
  { grade: "A+", score: "90-100", point: 4.0, indication: "Outstanding", desc: "Consistently and successfully achieves or exceeds this outcome." },
  { grade: "A", score: "80-90", point: 3.6, indication: "Highly Competent", desc: "Demonstration of exemplary performance." },
  { grade: "B+", score: "70-80", point: 3.2, indication: "Excellent", desc: "Usually achieves this outcome independently." },
  { grade: "B", score: "60-70", point: 2.8, indication: "Proficient", desc: "Very good evidence of understanding" },
  { grade: "C+", score: "50-60", point: 2.4, indication: "Competent", desc: "Usually achieves this outcome with minimal support." },
  { grade: "C", score: "40-50", point: 2.0, indication: "Developing", desc: "Some support and guidance is still needed." },
  { grade: "D", score: "35-40", point: 1.6, indication: "Not Yet Evident", desc: "Significant support and guidance is a must." },
  { grade: "NG", score: "Below 35", point: 0, indication: "Not Graded", desc: "" },
  { grade: "NA", score: "", point: null, indication: "Not Applicable", desc: "" }
];

const ACHIEVEMENT_LEVELS = [
  { text: "Outstanding Consistently and successfully achieves or exceeds this outcome", grade: "A+" },
  { text: "Highly Competent Achieves this outcome independently and consistently", grade: "A" },
  { text: "Excellent Usually achieves this outcome independently", grade: "B+" },
  { text: "Proficient Very good evidence of understanding", grade: "B" },
  { text: "Competent Usually achieves this outcome with minimal support", grade: "C+" },
  { text: "Developing Some support and guidance is still needed", grade: "C" },
  { text: "Not Yet Evident Significant support and guidance is a must", grade: "D" },
  { text: "Not Graded", grade: "NG" }
];

const NON_ACADEMIC = ["LIBRARY", "MUSIC", "PHYSICAL EDUCATION (PE)", "ART & CRAFT"];

function buildCurriculum() {
  const c = {};
  c[1] = GRADE1;
  c[2] = GRADE2;
  c[3] = GRADE3;
  for (let g = 4; g <= 10; g++) c[g] = JSON.parse(JSON.stringify(SENIOR));
  for (let g = 4; g <= 10; g++) c[g].nonAcademic = NON_ACADEMIC.slice(); // not on the Grade 1–3 sheets
  return c;
}

module.exports = { JUNIOR_GRADES: [1, 2, 3], buildCurriculum, GRADE_SCALE, ACHIEVEMENT_LEVELS, NON_ACADEMIC };
