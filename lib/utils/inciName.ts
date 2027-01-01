/** Un nom d'étiquette, lisible : « SODIUM LAURETH SULFATE » → « Sodium Laureth Sulfate ». */
export const inciName = (name: string): string => name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
