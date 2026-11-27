export type Zone = "inside_dhaka" | "sub_dhaka" | "outside_dhaka";

// The 64 districts with common English/Banglish spellings and Bangla names.
const DISTRICTS: Array<[string, string[]]> = [
  ["Dhaka", ["dhaka", "ঢাকা"]],
  ["Faridpur", ["faridpur", "ফরিদপুর"]],
  ["Gazipur", ["gazipur", "গাজীপুর", "গাজিপুর"]],
  ["Gopalganj", ["gopalganj", "গোপালগঞ্জ"]],
  ["Kishoreganj", ["kishoreganj", "kishorganj", "কিশোরগঞ্জ"]],
  ["Madaripur", ["madaripur", "মাদারীপুর"]],
  ["Manikganj", ["manikganj", "মানিকগঞ্জ"]],
  ["Munshiganj", ["munshiganj", "মুন্সীগঞ্জ", "মুন্সিগঞ্জ"]],
  ["Narayanganj", ["narayanganj", "narayangonj", "নারায়ণগঞ্জ", "নারায়ণগঞ্জ"]],
  ["Narsingdi", ["narsingdi", "norshingdi", "নরসিংদী"]],
  ["Rajbari", ["rajbari", "রাজবাড়ী"]],
  ["Shariatpur", ["shariatpur", "শরীয়তপুর", "শরীয়তপুর"]],
  ["Tangail", ["tangail", "টাঙ্গাইল"]],
  ["Bandarban", ["bandarban", "বান্দরবান"]],
  ["Brahmanbaria", ["brahmanbaria", "b.baria", "ব্রাহ্মণবাড়িয়া"]],
  ["Chandpur", ["chandpur", "চাঁদপুর"]],
  ["Chattogram", ["chattogram", "chittagong", "ctg", "চট্টগ্রাম"]],
  ["Cumilla", ["cumilla", "comilla", "kumilla", "কুমিল্লা"]],
  ["Cox's Bazar", ["cox's bazar", "coxs bazar", "cox bazar", "coxsbazar", "কক্সবাজার"]],
  ["Feni", ["feni", "ফেনী"]],
  ["Khagrachhari", ["khagrachhari", "khagrachari", "খাগড়াছড়ি"]],
  ["Lakshmipur", ["lakshmipur", "laxmipur", "লক্ষ্মীপুর"]],
  ["Noakhali", ["noakhali", "নোয়াখালী", "নোয়াখালী"]],
  ["Rangamati", ["rangamati", "রাঙ্গামাটি", "রাঙামাটি"]],
  ["Bagerhat", ["bagerhat", "বাগেরহাট"]],
  ["Chuadanga", ["chuadanga", "চুয়াডাঙ্গা"]],
  ["Jashore", ["jashore", "jessore", "যশোর"]],
  ["Jhenaidah", ["jhenaidah", "jhenaidaha", "ঝিনাইদহ"]],
  ["Khulna", ["khulna", "খুলনা"]],
  ["Kushtia", ["kushtia", "কুষ্টিয়া"]],
  ["Magura", ["magura", "মাগুরা"]],
  ["Meherpur", ["meherpur", "মেহেরপুর"]],
  ["Narail", ["narail", "নড়াইল"]],
  ["Satkhira", ["satkhira", "সাতক্ষীরা"]],
  ["Bogura", ["bogura", "bogra", "বগুড়া"]],
  ["Joypurhat", ["joypurhat", "জয়পুরহাট"]],
  ["Naogaon", ["naogaon", "নওগাঁ"]],
  ["Natore", ["natore", "নাটোর"]],
  ["Chapai Nawabganj", ["chapai nawabganj", "chapainawabganj", "nawabganj", "চাঁপাইনবাবগঞ্জ"]],
  ["Pabna", ["pabna", "পাবনা"]],
  ["Rajshahi", ["rajshahi", "রাজশাহী"]],
  ["Sirajganj", ["sirajganj", "সিরাজগঞ্জ"]],
  ["Dinajpur", ["dinajpur", "দিনাজপুর"]],
  ["Gaibandha", ["gaibandha", "গাইবান্ধা"]],
  ["Kurigram", ["kurigram", "কুড়িগ্রাম"]],
  ["Lalmonirhat", ["lalmonirhat", "লালমনিরহাট"]],
  ["Nilphamari", ["nilphamari", "নীলফামারী"]],
  ["Panchagarh", ["panchagarh", "পঞ্চগড়"]],
  ["Rangpur", ["rangpur", "রংপুর"]],
  ["Thakurgaon", ["thakurgaon", "ঠাকুরগাঁও"]],
  ["Habiganj", ["habiganj", "হবিগঞ্জ"]],
  ["Moulvibazar", ["moulvibazar", "moulvi bazar", "মৌলভীবাজার"]],
  ["Sunamganj", ["sunamganj", "সুনামগঞ্জ"]],
  ["Sylhet", ["sylhet", "সিলেট"]],
  ["Barguna", ["barguna", "বরগুনা"]],
  ["Barishal", ["barishal", "barisal", "বরিশাল"]],
  ["Bhola", ["bhola", "ভোলা"]],
  ["Jhalokathi", ["jhalokathi", "jhalokati", "ঝালকাঠি"]],
  ["Patuakhali", ["patuakhali", "পটুয়াখালী"]],
  ["Pirojpur", ["pirojpur", "পিরোজপুর"]],
  ["Jamalpur", ["jamalpur", "জামালপুর"]],
  ["Mymensingh", ["mymensingh", "moymonsingh", "ময়মনসিংহ"]],
  ["Netrokona", ["netrokona", "netrakona", "নেত্রকোনা"]],
  ["Sherpur", ["sherpur", "শেরপুর"]],
];

// Areas that imply a district and override the zone (city vs. outskirts).
const AREAS: Array<[string[], string, Zone]> = [
  [["mirpur", "মিরপুর", "uttara", "উত্তরা", "dhanmondi", "ধানমন্ডি", "gulshan", "গুলশান", "banani", "বনানী",
    "mohammadpur", "মোহাম্মদপুর", "motijheel", "মতিঝিল", "badda", "বাড্ডা", "rampura", "রামপুরা",
    "bashundhara", "বসুন্ধরা", "khilgaon", "খিলগাঁও", "jatrabari", "যাত্রাবাড়ী", "tejgaon", "তেজগাঁও",
    "farmgate", "ফার্মগেট", "malibagh", "মালিবাগ", "mogbazar", "moghbazar", "মগবাজার", "shyamoli", "শ্যামলী",
    "lalbagh", "লালবাগ", "wari", "ওয়ারী", "baridhara", "বারিধারা", "khilkhet", "খিলক্ষেত", "pallabi", "পল্লবী",
    "azimpur", "আজিমপুর", "basabo", "বাসাবো", "shantinagar", "শান্তিনগর", "old dhaka", "puran dhaka"],
   "Dhaka", "inside_dhaka"],
  [["savar", "সাভার", "ashulia", "আশুলিয়া", "keraniganj", "কেরানীগঞ্জ", "dohar", "nawabganj dhaka"], "Dhaka", "sub_dhaka"],
  [["tongi", "টঙ্গী"], "Gazipur", "sub_dhaka"],
  [["fatullah", "ফতুল্লা", "siddhirganj"], "Narayanganj", "sub_dhaka"],
];

export const ALL_DISTRICTS = DISTRICTS.map(([d]) => d);

function containsWord(hay: string, needle: string): boolean {
  if (/[ঀ-৿]/.test(needle)) return hay.includes(needle);
  const esc = needle.replace(/[.*+?^${}()|[\]\\']/g, "\\$&");
  return new RegExp(`(^|[^a-z])${esc}([^a-z]|$)`).test(hay);
}

export function zoneForDistrict(district: string): Zone {
  if (district === "Dhaka") return "inside_dhaka";
  if (district === "Gazipur" || district === "Narayanganj") return "sub_dhaka";
  return "outside_dhaka";
}

/** Detects district + delivery zone from free text. Areas win over the bare district name. */
export function detectDistrict(text: string): { district: string; zone: Zone; matched: string } | null {
  const t = text.toLowerCase();
  for (const [aliases, district, zone] of AREAS) {
    for (const a of aliases) if (containsWord(t, a)) return { district, zone, matched: a };
  }
  for (const [district, aliases] of DISTRICTS) {
    for (const a of aliases) if (containsWord(t, a)) return { district, zone: zoneForDistrict(district), matched: a };
  }
  return null;
}

export function isKnownDistrict(d: string | null | undefined): boolean {
  return !!d && ALL_DISTRICTS.includes(d);
}
