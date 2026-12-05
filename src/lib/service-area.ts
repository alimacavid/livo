const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-CA');
export function serviceArea(city: string, noFeeCities: string[], otherCities: string[], travelFee: number) {
  const match = [...noFeeCities, ...otherCities].find(value => normalize(value) === normalize(city));
  return {
    city: match || city.trim(),
    supported: !!match,
    travel: match && !noFeeCities.includes(match) ? travelFee : 0,
  };
}
