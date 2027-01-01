/** Première lettre en majuscule, le reste tel quel : « ina » devient « Ina ». */
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)
