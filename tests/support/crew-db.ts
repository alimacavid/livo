export let client: any;
export function setClient(value: any) {
  client = value;
}
export function createClient(..._args: any[]) {
  return client;
}
