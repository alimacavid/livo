import type {Service} from './roster-model.ts';
export function lockScopeServices(scope:string,catalog:Service[]) {
 return scope.startsWith('division:')?catalog.filter(s=>s.division===scope.slice(9)).map(s=>s.id):scope?[scope]:[];
}
export function lockScopeIncludes(scope:string,service:string|null|undefined,catalog:Service[]) {
 return !service || !scope || lockScopeServices(scope,catalog).includes(service);
}
