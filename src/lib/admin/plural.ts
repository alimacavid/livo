/** A count and its noun, including irregular plurals when supplied. */
export const plural = (count: number, singular: string, multiple = singular + 's') =>
  `${count} ${count === 1 ? singular : multiple}`;
