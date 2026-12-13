export type Gender = "M" | "F";

export interface ClimbingScore {
  diff: number;
  age: number;
  gender: Gender;
  ageBonus: number;
  genderBonus: number;
  score: number;
}

export function calculateClimbingScore(difficulty: number, age: number, gender: Gender): ClimbingScore {
  const diff = Math.min(9, Math.max(1, Math.trunc(difficulty) || 1));
  const normalizedAge = Math.min(99, Math.max(0, Math.trunc(age) || 0));
  const normalizedGender: Gender = gender === "F" ? "F" : "M";
  const ageBonus = Math.floor(normalizedAge / 10);
  const genderBonus = normalizedGender === "F" ? 1 : 0;
  return { diff, age: normalizedAge, gender: normalizedGender, ageBonus, genderBonus, score: diff + ageBonus + genderBonus };
}
