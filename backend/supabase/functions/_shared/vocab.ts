/**
 * Names and words speech-to-text gets wrong for Pakistani speakers ("Pilal" for Bilal), so every
 * transcription step is told how they are usually spelled. Built in, nothing for the user to set up:
 * common Pakistani names, cities and universities, plus the people Ezo has already heard this owner
 * talk about most.
 */
export const PAKISTANI_NAMES = [
  // men
  'Muhammad', 'Ahmed', 'Ali', 'Bilal', 'Usman', 'Umar', 'Hamza', 'Hassan', 'Hussain', 'Hasnain', 'Abdullah',
  'Abdul Rehman', 'Zain', 'Zeeshan', 'Faisal', 'Fahad', 'Imran', 'Kamran', 'Asad', 'Saad', 'Saim', 'Sarim',
  'Talha', 'Taha', 'Haris', 'Danish', 'Waqas', 'Waleed', 'Junaid', 'Shoaib', 'Shahid', 'Shahzad', 'Shehroz',
  'Adeel', 'Adnan', 'Arslan', 'Awais', 'Ayaan', 'Babar', 'Farhan', 'Furqan', 'Ghulam', 'Haider', 'Hammad',
  'Ibrahim', 'Irfan', 'Jawad', 'Khalid', 'Mohsin', 'Moiz', 'Mubashir', 'Nabeel', 'Naveed', 'Noman', 'Owais',
  'Qasim', 'Rehan', 'Rizwan', 'Salman', 'Sohail', 'Sufyan', 'Tahir', 'Tariq', 'Uzair', 'Yasir', 'Zubair',
  'Zohaib', 'Muneeb', 'Mustafa', 'Raza', 'Aamir', 'Anas', 'Huzaifa', 'Hashir', 'Rafay', 'Shayan', 'Saif',
  // women
  'Ayesha', 'Fatima', 'Zainab', 'Maryam', 'Hina', 'Sana', 'Sara', 'Amna', 'Aiman', 'Alishba', 'Anum',
  'Areeba', 'Asma', 'Bushra', 'Eman', 'Esha', 'Farah', 'Hafsa', 'Hira', 'Iqra', 'Javeria', 'Khadija',
  'Laiba', 'Mahnoor', 'Maham', 'Mehwish', 'Minahil', 'Nimra', 'Noor', 'Rabia', 'Saba', 'Sadia', 'Samina',
  'Sidra', 'Sobia', 'Tooba', 'Urooj', 'Zara', 'Zoya', 'Kinza', 'Mahrukh', 'Rida', 'Hareem', 'Anaya',
];
export const PAKISTANI_PLACES = [
  'Lahore', 'Karachi', 'Islamabad', 'Rawalpindi', 'Peshawar', 'Quetta', 'Multan', 'Faisalabad', 'Sialkot',
  'Gujranwala', 'Hyderabad', 'DHA', 'Gulberg', 'Bahria Town', 'Clifton', 'Saddar', 'Blue Area',
  'NUST', 'LUMS', 'FAST', 'COMSATS', 'IBA', 'UET', 'GIKI', 'NED', 'PU', 'Aga Khan', 'Ezo',
];

/** Work words founders and students mix into Urdu that speech-to-text mangles ("biztek" for pitch deck). */
export const WORK_WORDS = [
  'pitch deck', 'investor', 'startup', 'MVP', 'prototype', 'demo', 'deadline', 'meeting', 'follow-up',
  'client', 'proposal', 'invoice', 'budget', 'funding', 'seed round', 'incubator', 'NIC', 'hackathon',
  'presentation', 'assignment', 'quiz', 'midterm', 'final', 'semester', 'lab', 'viva', 'FYP', 'GPA',
  'enclosure', 'test print', '3D print', 'PCB', 'Arduino', 'ESP32', 'XIAO', 'Raspberry Pi', 'sensor',
  'firmware', 'app', 'backend', 'frontend', 'API', 'server', 'database', 'GitHub', 'Figma', 'Canva',
  'WhatsApp', 'Zoom', 'Google Meet', 'Excel', 'PowerPoint', 'LinkedIn', 'Instagram', 'Huawei',
];

const MAX_HEARD = 30;
const ROLES = /^(teacher|speaker\b.*|someone|unknown|me|you|everyone|friend|boss|client|mom|dad|ammi|abbu)$/i;

/** People this owner has been heard talking about, most frequent first, roles and duplicates dropped. */
export function topPeople(peopleHeard: string[]): string[] {
  const counts = new Map<string, { name: string; n: number }>();
  for (const raw of peopleHeard) {
    const p = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
    if (!p || p.length > 40 || ROLES.test(p)) continue;
    const k = p.toLowerCase();
    const c = counts.get(k);
    if (c) c.n++;
    else counts.set(k, { name: p, n: 1 });
  }
  return [...counts.values()].sort((a, b) => b.n - a.n).slice(0, MAX_HEARD).map((c) => c.name);
}

/** Short list for Whisper's prompt (it only reads ~224 tokens): this owner's people, then a few places. */
export function whisperNames(people: string[]): string {
  const words = [...people, 'Ezo', 'NUST', 'LUMS', 'Lahore', 'Karachi', 'Islamabad', 'pitch deck', 'prototype', 'deadline'];
  return [...new Set(words)].join(', ');
}

/** Full spelling guide for the language-model steps (they can read the whole list). */
export function vocabHint(people: string[]): string {
  const known = people.length ? `People this person talks about: ${people.join(', ')}. ` : '';
  return `${known}Pakistani names and places, spelled the usual way: ${[...PAKISTANI_NAMES, ...PAKISTANI_PLACES].join(', ')}. ` +
    'When a name or place sounds like one of these, use that spelling (e.g. "Pilal" is Bilal). ' +
    `Work words people mix into Urdu: ${WORK_WORDS.join(', ')}. When a word sounds like one of these, write it in English ` +
    '(e.g. "biztek" is pitch deck, "Zia" or "shiao" next to boards is XIAO).';
}
