// Model constants: default settings, meal definitions, chip mapping, nutrition references.
export const DEFAULT_SETTINGS = {
  buddyWhatsapp: "", buddyEmail: "", customDishes: [], onboarded: false,
  supplementStrengths: {}, // { supplementId: strength } user-edited label strengths
  customSupplements: [],   // user-added supplements (src/models/supplements.js)
  supplementSchedule: null, // null -> generic example schedule; [] = user cleared it
  dishCorrections: [],     // photo/manual dish corrections learned locally (never shared)
  milestoneNotifications: true, // Muse reads this to offer milestone check-ins
  includeMeasurementsInSummary: false, // consent: measurements in buddy summary ONLY if ticked
  includeRunsInSummary: false, // legacy consent flag; migrates to the Run opt-in below
  includeActivitiesInSummary: { run: false, walk: false, cycling: false }, // per-activity buddy-summary opt-in, ALL default off; route never sent
  autoClearMealPhotosDaily: false, // opt-in: previous days' meal photos deleted on app open/new day (7-day auto-delete always applies)
  measurementUnit: "cm", // "cm" | "inches" — display only; stored in cm
  goals: { stepsGoal: 5000, hotWaterGoal: 2, breaksGoal: 10, targetWeightKg: null, reference: "male" },
};

export const MEALS = [
  { id: "breakfast", label: "Breakfast", defaultTime: "08:00",
    chips: ["Oats porridge", "Oats upma", "Cut fruits", "Coffee / tea with Sugarfree Gold", "Protein shake"] },
  { id: "middaySnack", label: "Midday snack", defaultTime: "11:00", optional: true,
    chips: ["Fruit", "Buttermilk", "Roasted chana", "Coffee / tea with Sugarfree Gold", "Protein shake"] },
  { id: "lunch", label: "Lunch", defaultTime: "13:30",
    chips: ["Sautéed vegetables", "Jowar roti + coconut chutney", "Jowar roti + sabzi", "Curd rice (sautéed)", "Protein shake"] },
  { id: "eveningSnack", label: "Evening snack", defaultTime: "17:00", optional: true,
    chips: ["Sprouts", "Roasted makhana", "Coffee / tea with Sugarfree Gold", "Protein shake"] },
  { id: "dinner", label: "Dinner", defaultTime: "20:00",
    chips: ["Akki roti + coconut chutney", "Akki roti + sabzi", "Tomato soup", "Protein shake"] },
];

// Quick chips mapped to dish-database entries for nutrition estimates.
export const CHIP_DISHES = {
  "Oats porridge": [["Oats porridge", 1]], "Oats upma": [["Oats upma", 1]],
  "Cut fruits": [["Cut fruits", 1]], "Fruit": [["Cut fruits", 1]],
  "Coffee / tea with Sugarfree Gold": [["Coffee with milk (sugar-free)", 1]],
  "Protein shake": [["Protein shake", 1]], "Buttermilk": [["Buttermilk", 1]],
  "Roasted chana": [["Roasted chana", 1]], "Sprouts": [["Sprouts salad", 1]],
  "Roasted makhana": [["Roasted makhana", 1]], "Tomato soup": [["Tomato soup", 1]],
  "Jowar roti + coconut chutney": [["Coconut chutney", 1]],
  "Jowar roti + sabzi": [["Sabzi (generic)", 1]],
  "Curd rice (sautéed)": [["Curd rice (sautéed)", 1]],
  "Sautéed vegetables": [["Sautéed vegetables", 1]],
  "Akki roti + coconut chutney": [["Coconut chutney", 1]],
  "Akki roti + sabzi": [["Sabzi (generic)", 1]],
};

// RDA-ish daily references (ICMR-style, rounded) for the Analyse bars.
// Labelled in the UI as rough references, not personal targets or advice.
// vitD IU, vitK2 mcg (vitamin K reference, approximate for K2), magnesium/zinc/
// potassium/sodium mg, folate/vitA mcg, vitE mg, epaDha mg (combined guide).
export const REFERENCES = {
  male:   { kcal: 2100, protein: 60, carbs: 300, fat: 65, fibre: 30, iron: 19, calcium: 1000, vitC: 80, b12: 2.2, b6: 1.9, caffeine: 400, glLimit: 100,
            vitD: 600, vitK2: 55, magnesium: 340, zinc: 17, potassium: 3500, sodium: 2000, folate: 300, vitA: 1000, vitE: 15, epaDha: 250 },
  female: { kcal: 1700, protein: 55, carbs: 240, fat: 55, fibre: 25, iron: 29, calcium: 1000, vitC: 65, b12: 2.2, b6: 1.9, caffeine: 400, glLimit: 80,
            vitD: 600, vitK2: 55, magnesium: 310, zinc: 13, potassium: 3500, sodium: 2000, folate: 300, vitA: 840, vitE: 15, epaDha: 250 },
};

