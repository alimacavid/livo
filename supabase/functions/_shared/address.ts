export function formatAddress(value: {address?:string|null;city?:string|null;unit?:string|null}) {
  let address=value.address?.trim() || '';
  const city=value.city?.trim();
  if(city && !address.toLowerCase().split(',').slice(1).some(part=>part.trim()===city.toLowerCase() || part.trim().startsWith(city.toLowerCase()+' '))) address=[address,city].filter(Boolean).join(', ');
  const unit=value.unit?.trim();
  return unit ? `#${unit.replace(/^(?:(?:unit|suite|apt|apartment)\s*|#\s*)/i,'')} – ${address}` : address;
}
