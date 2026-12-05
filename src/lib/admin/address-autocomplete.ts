import { plural } from "./plural.ts";
type Component = {longText: string; shortText?: string; types: string[]};
type Place = {formattedAddress?: string; addressComponents?: Component[]; fetchFields(options:{fields:string[]}):Promise<unknown>};
type Prediction = {text:{toString():string}; toPlace():Place};
type PlacesLibrary = {
  AutocompleteSessionToken: new()=>unknown;
  AutocompleteSuggestion:{fetchAutocompleteSuggestions(request:Record<string,unknown>):Promise<{suggestions:{placePrediction?:Prediction}[]}>};
};
let library: Promise<PlacesLibrary> | undefined;
function loadPlaces(key: string): Promise<PlacesLibrary> {
  if (library) return library;
  const win=window as any;
  if (win.google?.maps?.importLibrary) return library=win.google.maps.importLibrary('places');
  library=new Promise<PlacesLibrary>((resolve,reject)=>{
    const script=document.createElement('script');
    const timer=window.setTimeout(()=>reject(new Error('Address suggestions unavailable')),8000);
    win.__livoAdminPlacesReady=()=>{clearTimeout(timer);void win.google.maps.importLibrary('places').then(resolve,reject);};
    script.onerror=()=>{clearTimeout(timer);reject(new Error('Address suggestions unavailable'));};
    script.src='https://maps.googleapis.com/maps/api/js?'+new URLSearchParams({key,libraries:'places',loading:'async',callback:'__livoAdminPlacesReady',v:'weekly',region:'CA',language:'en'});
    script.async=true;document.head.append(script);
  });
  return library;
}
export function addressParts(place:{formattedAddress?:string;addressComponents?:Component[]}) {
  const get=(type:string)=>place.addressComponents?.find(c=>c.types.includes(type));
  const street=[get('street_number')?.longText,get('route')?.shortText||get('route')?.longText].filter(Boolean).join(' ');
  return {unit:get('subpremise')?.longText||'',address:street||place.formattedAddress?.split(',')[0]?.trim()||'',city:get('locality')?.longText||get('postal_town')?.longText||get('sublocality_level_1')?.longText||get('administrative_area_level_3')?.longText||'',postal_code:get('postal_code')?.longText||'',country:get('country')?.shortText||''};
}
export function attachAddressAutocomplete(options:{input:HTMLInputElement;city:HTMLInputElement;postal:HTMLInputElement;unit?:HTMLInputElement;container:HTMLElement;status:HTMLElement;changed:()=>void;key?:string}) {
  const {input,city,postal,container,status,changed}=options;
  const key=(options.key ?? import.meta.env.PUBLIC_GOOGLE_PLACES_KEY ?? '').trim();
  let version=0,timer=0,token:unknown,results:Prediction[]=[],active=-1,unitFromGoogle=false;
  options.unit?.addEventListener('input',()=>{unitFromGoogle=false;});
  const close=()=>{container.replaceChildren();container.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');results=[];active=-1;};
  input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-expanded','false');input.setAttribute('aria-controls','admin-address-options');
  const manual=()=>{close();status.textContent='Suggestions unavailable. Enter address, city and postal code manually.';};
  const select=async(index:number)=>{
    const prediction=results[index];if(!prediction)return;
    const request=++version;token=undefined;clearTimeout(timer);close();status.textContent='Loading address…';
    try{
      const place=prediction.toPlace();await place.fetchFields({fields:['formattedAddress','addressComponents']});
      if(request!==version || !input.isConnected)return;
      const parts=addressParts(place);
      if(parts.country!=='CA' || !parts.address)throw new Error('Choose a Canadian address');
      input.value=parts.address;city.value=parts.city;postal.value=parts.postal_code;
      if(options.unit && parts.unit){options.unit.value=parts.unit;unitFromGoogle=true;}
      else if(options.unit && unitFromGoogle){options.unit.value='';unitFromGoogle=false;}
      status.textContent=parts.unit.length>20?'Unit / Suite must be 20 characters or fewer. Edit it before saving.':parts.city?'Address selected. You can edit the address details.':'Enter the city manually to calculate travel.';
      changed();
    }catch{if(request===version)manual();}
  };
  const highlight=()=>{
    container.querySelectorAll<HTMLElement>('[role=option]').forEach((el,i)=>el.setAttribute('aria-selected',String(i===active)));
    const el=container.querySelector<HTMLElement>(`#admin-address-option-${active}`);
    if(el){input.setAttribute('aria-activedescendant',el.id);el.scrollIntoView({block:'nearest'});}
  };
  const search=async(query:string,request:number)=>{
    try{
      const api=await loadPlaces(key);if(request!==version || !input.isConnected)return;
      token ||= new api.AutocompleteSessionToken();
      const response=await api.AutocompleteSuggestion.fetchAutocompleteSuggestions({input:query,sessionToken:token,includedRegionCodes:['ca'],locationBias:{south:49.0,west:-123.5,north:49.6,east:-122.2},region:'ca',language:'en'});
      if(request!==version || input.value.trim()!==query || !input.isConnected)return;
      results=response.suggestions.flatMap(s=>s.placePrediction?[s.placePrediction]:[]).slice(0,5);
      container.replaceChildren();active=-1;
      const list=document.createElement('ul');list.id='admin-address-options';list.setAttribute('role','listbox');list.setAttribute('aria-label','Canadian address suggestions');
      results.forEach((prediction,i)=>{const option=document.createElement('li');option.id=`admin-address-option-${i}`;option.setAttribute('role','option');option.setAttribute('aria-selected','false');option.textContent=prediction.text.toString();option.onpointerdown=e=>e.preventDefault();option.onclick=()=>void select(i);list.append(option);});
      container.append(list);
      if(results.length){const logo=document.createElement('img');logo.src='https://maps.gstatic.com/mapfiles/api-3/images/powered-by-google-on-white3.png';logo.alt='Powered by Google';logo.width=120;logo.height=14;container.append(logo);}
      container.hidden=!results.length;input.setAttribute('aria-expanded',String(!!results.length));
      status.textContent=results.length?`${plural(results.length, "address suggestion")}. Use arrow keys and Enter to choose.`:'No suggestions. You can enter the address details manually.';
    }catch{if(request===version)manual();}
  };
  input.addEventListener('input',()=>{
    const request=++version;clearTimeout(timer);close();city.value='';postal.value='';
    if(options.unit && unitFromGoogle){options.unit.value='';unitFromGoogle=false;}
    changed();
    const query=input.value.trim();
    if(!key || query.length<3){status.textContent='Enter address, city and postal code. Suggestions appear after 3 characters when available.';if(!query)token=undefined;return;}
    input.removeAttribute('list');input.autocomplete='off';status.textContent='Looking for addresses…';timer=window.setTimeout(()=>void search(query,request),250);
  });
  input.addEventListener('keydown',e=>{
    if(e.key==='Escape'){++version;clearTimeout(timer);close();return;}
    if(e.key==='Tab'){++version;clearTimeout(timer);close();return;}
    if(!results.length)return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();active=e.key==='ArrowDown'?(active+1)%results.length:active<=0?results.length-1:active-1;highlight();}
    if(e.key==='Enter'){e.preventDefault();void select(active<0?0:active);}
  });
  input.addEventListener('blur',()=>{++version;clearTimeout(timer);close();});
  close();
}
