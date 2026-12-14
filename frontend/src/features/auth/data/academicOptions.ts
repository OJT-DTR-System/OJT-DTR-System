// ponytail: Static lookup lists for OJT registration (Misamis Oriental / Region X).
// If DSWD admins later need to manage schools/courses at runtime, replace these exports with a GET lookup API.

export type SchoolEntry = {
  name: string;
  location: string;
};

export const MISAMIS_ORIENTAL_SCHOOLS: readonly SchoolEntry[] = [
  {
    name: "AMA Computer College-Cagayan de Oro",
    location: "Cagayan de Oro City",
  },
  {
    name: "Blessed Mother College",
    location: "Cagayan de Oro City",
  },
  {
    name: "Bukidnon State University - MOGCHS External Studies Center",
    location: "Cagayan de Oro City",
  },
  {
    name: "Bukidnon State University-Alubijid ESC",
    location: "Alubijid",
  },
  {
    name: "Bukidnon State University-Sugbongcogon ESC",
    location: "Sugbongcogon",
  },
  {
    name: "Bukidnon State University-Talisayan ESC",
    location: "Talisayan",
  },
  {
    name: "Cagayan De Oro College",
    location: "Cagayan de Oro City",
  },
  {
    name: "Capitol University",
    location: "Cagayan de Oro City",
  },
  {
    name: "Christ the King College",
    location: "Gingoog City",
  },
  {
    name: "City College of Cagayan de Oro",
    location: "Cagayan de Oro City",
  },
  {
    name: "City College of El Salvador",
    location: "El Salvador City",
  },
  {
    name: "Colegio De Santo Niño De Jasaan",
    location: "Jasaan",
  },
  {
    name: "Community College of Gingoog City",
    location: "Gingoog City",
  },
  {
    name: "Gingoog Christian College",
    location: "Gingoog City",
  },
  {
    name: "Gingoog City College",
    location: "Gingoog City",
  },
  {
    name: "Golden Heritage Polytechnic College",
    location: "Cagayan de Oro City",
  },
  {
    name: "Initao College",
    location: "Initao",
  },
  {
    name: "Liceo De Cagayan University",
    location: "Cagayan de Oro City",
  },
  {
    name: "Lourdes College",
    location: "Cagayan de Oro City",
  },
  {
    name: "Magsaysay College",
    location: "Magsaysay",
  },
  {
    name: "Mindanao State University at Naawan",
    location: "Naawan",
  },
  {
    name: "Misamis Oriental Institute of Science and Technology",
    location: "Balingasag",
  },
  {
    name: "Opol Community College",
    location: "Opol",
  },
  {
    name: "Oro Bible College",
    location: "Cagayan de Oro City",
  },
  {
    name: "Pilgrim Christian College",
    location: "Cagayan de Oro City",
  },
  {
    name: "Salay Community College",
    location: "Salay",
  },
  {
    name: "St. John Vianney Theological Seminary",
    location: "Cagayan de Oro City",
  },
  {
    name: "St. Peter's College of Misamis Oriental",
    location: "Balingasag",
  },
  {
    name: "St. Rita's College of Balingasag",
    location: "Balingasag",
  },
  {
    name: "STI College-Cagayan De Oro",
    location: "Cagayan de Oro City",
  },
  {
    name: "Tagoloan Community College",
    location: "Tagoloan",
  },
  {
    name: "The New El Salvador Colleges, Inc.",
    location: "El Salvador City",
  },
  {
    name: "University of Science and Technology of Southern Philippines",
    location: "Cagayan de Oro City",
  },
  {
    name: "University of Science and Technology of Southern Philippines - Alubijid",
    location: "Alubijid",
  },
  {
    name: "University of Science and Technology of Southern Philippines - Balubal",
    location: "Cagayan de Oro City",
  },
  {
    name: "University of Science and Technology of Southern Philippines - Claveria",
    location: "Claveria",
  },
  {
    name: "University of Science and Technology of Southern Philippines - Jasaan",
    location: "Jasaan",
  },
  {
    name: "University of Science and Technology of Southern Philippines - Villanueva",
    location: "Villanueva",
  },
  {
    name: "Vineyard International Polytechnic College",
    location: "Cagayan de Oro City",
  },
  {
    name: "Xavier University (Ateneo de Cagayan)",
    location: "Cagayan de Oro City",
  },
];

export const SCHOOL_OPTIONS = MISAMIS_ORIENTAL_SCHOOLS.map((school) => ({
  value: school.name,
  description: school.location,
}));

export const COURSE_OPTIONS: readonly string[] = [
  "AB Communication",
  "AB Political Science",
  "AB Psychology",
  "Bachelor of Public Administration (BPA)",
  "Bachelor of Science in Accountancy (BSA)",
  "Bachelor of Science in Accounting Information System (BSAIS)",
  "Bachelor of Science in Business Administration (BSBA)",
  "Bachelor of Science in Computer Engineering (BSCpE)",
  "Bachelor of Science in Computer Science (BSCS)",
  "Bachelor of Science in Criminology (BSCrim)",
  "Bachelor of Science in Hospitality Management (BSHM)",
  "Bachelor of Science in Information Systems (BSIS)",
  "Bachelor of Science in Information Technology (BSIT)",
  "Bachelor of Science in Nursing (BSN)",
  "Bachelor of Science in Office Administration (BSOA)",
  "Bachelor of Science in Psychology (BS Psych)",
  "Bachelor of Science in Social Work (BSSW)",
  "Bachelor of Science in Tourism Management (BSTM)",
  "Bachelor of Secondary Education (BSED)",
  "Diploma in Information Technology (DIT)",
];
