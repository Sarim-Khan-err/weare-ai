/**
 * The words worth searching for in a question, as a Postgres to_tsquery string
 * ("what did Ahmed say about the NUST hackathon?" -> "ahmed:* | nust:* | hackathon:*").
 * Drops question words, filler and time words in English and Roman Urdu. Pure, unit-tested.
 */
const STOP = new Set(`
a an the and or but if of to in on at for from by with about as is are was were be been am do does did done
have has had i me my mine we our you your he she they them their it its this that these those there here
what when where who whom which why how can could would should will shall may might must not no yes any all
some tell show give say said says ask asked anything something everything get got make made want need let
please just also really very more most much many only than then so too up out over into again
today yesterday tomorrow week weeks month months year days day ago last past this next previous
kya kia kab kahan kaun kon kis kisne kisko kyun kyon kaise kaisa kaisi hai hain tha thi the ho hua hui hue
ka ki ke ko se ne mein me main mai mujhe mera meri mere hum hamara tum tumhara aap aapka woh wo yeh ye
aur ya bhi to toh par pe tak liye wala wali wale raha rahi rahe karna karo kiya kiye kar baat bataao batao
bata kuch sab aaj kal parson pichle pichhle hafte hafta mahine mahina din pehle abhi
baare bare kaha kahi kahaa bola boli bole happen happened happening
`.split(/\s+/).filter(Boolean));

export function searchWords(question: string, max = 6): string | null {
  const words = question.toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/);
  const keep: string[] = [];
  for (const w of words) {
    if (w.length < 3 || STOP.has(w) || /^\d+$/.test(w) || keep.includes(w)) continue;
    keep.push(w);
    if (keep.length >= max) break;
  }
  return keep.length ? keep.map((w) => `${w}:*`).join(' | ') : null;
}
