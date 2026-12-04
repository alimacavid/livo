import {attachSmartSearch, searchableSelect} from "./smart-search";
import {customerSearchItems} from "./search-records";
import {loadRoster} from "./roster-data";
import {SESSIONS,mappedSession,type Roster} from "./roster-model";
import {bookingSessionState} from "./new-booking-sessions";
import { attachEmailShortcuts } from "./email-shortcuts";
import { attachAddressAutocomplete } from "./address-autocomplete";
import { createBooking, adminHref, load } from "./data";
import {
  buildNewBooking,
  defaultBookingDate,
  validateBookingDate,
  suggestedPrice,
  type AdminCatalog,
  type NewBookingInput,
} from "./new-booking";
import {
  customerRows,
  city,
  cityTravelFee,
  history,
  localParts,
  money,
  phone,
  type Data,
} from "./model";

export function renderNewBooking(
  data: Data,
  helpers: {
    escape: (value: unknown) => string;
    link: (path: string, label: string, cls?: string) => string;
    fromVancouver: (value: string) => string;
  },
) {
  const esc = helpers.escape,
    content = document.getElementById("content")!,
    feedback = document.getElementById("feedback")!;
  const catalog = JSON.parse(
    document.getElementById("admin-service-catalog")!.textContent!,
  ) as AdminCatalog;
  const requestedDate = new URLSearchParams(location.search).get('date') || '';
  const visitDate = defaultBookingDate(requestedDate);
  const customerPhone = new URLSearchParams(location.search).get("customer");
  const customer = customerPhone
    ? customerRows(data).find((c) => c.phone === phone(customerPhone))
    : undefined;
  const savedPlace = customer?.id
    ? data.places.find((p) => p.customer_id === customer.id)
    : undefined;
  const previous = customer
    ? history(data, customer.phone, customer.id)[0]
    : undefined;
  const back = customer
    ? `/admin/customers/detail?phone=${encodeURIComponent(customer.phone)}`
    : "/admin/bookings";
  content.innerHTML = `<div class="section-head"><p>${helpers.link(back, customer ? "← Customer" : "← Bookings")}</p></div><form id="new-booking-form"><div class="split new-booking-grid"><section class="panel"><h2><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg>Customer</h2><label class="field">Find customer (optional)<input id="new-customer-search" type="search" placeholder="Name, phone, email or address"/></label><h3 class="booking-section-label">Contact</h3><label class="field">Name<input name="customer_name" autocomplete="name" required maxlength="120" value="${esc(customer?.name)}"/></label><label class="field">Phone<input name="customer_phone" type="tel" autocomplete="tel" required maxlength="30" value="${esc(customer?.phone)}"/></label><label class="field">Email (optional)<input name="customer_email" type="email" autocomplete="email" maxlength="200" value="${esc(customer?.email)}"/></label><p id="email-error" class="error" role="alert" hidden></p><div id="email-domains" class="email-domains" role="group" aria-label="Email domain shortcuts" hidden></div><div id="email-typo" class="email-typo" role="status" hidden></div><h3 class="booking-section-label">Address</h3><div class="address-unit-row"><div class="admin-address-field"><label class="field">Address<input name="address" autocomplete="street-address" required maxlength="300" list="customer-addresses" value="${esc(savedPlace?.address || previous?.address)}" aria-describedby="address-status"/></label><div id="admin-address-suggestions" class="address-suggestions" hidden></div></div><label class="field unit-field">Unit / Suite<span class="unit-input"><span aria-hidden="true">#</span><input name="unit" autocomplete="address-line2" maxlength="20" value="${esc(previous?.address === savedPlace?.address || !savedPlace ? previous?.unit : "")}"/></span></label></div><p id="address-status" class="form-hint" role="status">Enter address, city and postal code. Suggestions appear after 3 characters when available.</p><div class="booking-field-row city-postal-row"><label class="field">City<input name="city" autocomplete="address-level2" required maxlength="120" value="${esc(previous?.address === savedPlace?.address || !savedPlace ? previous?.city || city(savedPlace?.address || previous?.address) : city(savedPlace.address))}"/></label><label class="field">Postal code (optional)<input name="postal_code" autocomplete="postal-code" maxlength="20" value="${esc(previous?.address === savedPlace?.address || !savedPlace ? previous?.postal_code : "")}"/></label></div><p id="travel-status" class="form-hint" role="status"></p><datalist id="customer-addresses">${
    customer
      ? data.places
          .filter((p) => p.customer_id === customer.id)
          .map(
            (p) => `<option value="${esc(p.address)}">${esc(p.label)}</option>`,
          )
          .join("")
      : ""
  }</datalist></section><section class="panel"><h2><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18M8 15h3M8 18h6"/></svg>Booking</h2><h3 class="booking-section-label">Service</h3><div class="booking-field-row service-option-row"><label class="field">Service<select name="service" id="new-service" required><option value="">Choose a service</option>${catalog.services.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</select></label><label class="field">Service option<select name="tier" id="new-tier" required><option value="">Choose a service first</option></select></label></div><fieldset class="addon-fieldset"><legend>Add-ons</legend><div id="new-addons"><p class="muted">Choose a service to see available add-ons.</p></div></fieldset><h3 class="booking-section-label">Price</h3><div class="booking-total-summary"><div class="booking-total-heading"><span>Total · CAD</span><button type="button" id="edit-booking-price" aria-expanded="false" aria-controls="booking-price-editor">Edit price</button></div><output id="booking-total" aria-live="polite">—</output><p id="booking-price-breakdown"></p><div id="booking-price-editor" hidden><label class="field">Total price (CAD)<span class="price-input"><span aria-hidden="true">$</span><input name="price" type="number" min="0" max="2147483647" step="1" required inputmode="numeric"/></span></label><p class="form-hint">Editable whole-dollar total.</p></div><p id="price-suggestion" class="form-hint" aria-live="polite"></p></div><h3 class="booking-section-label">Schedule</h3><div class="booking-field-row date-session-row"><label class="field">Date<input name="visit_date" type="date" min="${localParts().date}" disabled required value="${visitDate}"/></label><fieldset class="addon-fieldset"><legend>Session</legend><input name="visit_time" type="hidden"/><div id="booking-sessions" class="booking-sessions"></div><p id="session-status" class="form-hint" role="status"></p></fieldset></div><h3 class="booking-section-label">Notes</h3><label class="field booking-notes"><span class="sr-only">Notes</span><textarea name="notes" maxlength="10000" placeholder="Access details or anything the team should know"></textarea></label><p class="booking-team-hint">Team: assigned in Team-up · <a id="new-team-link" href="${adminHref("/admin/team-up?date="+visitDate)}">Open Team-up</a></p></section></div><section class="panel create-booking-footer"><div class="save-bar-total"><span>Total · CAD</span><strong id="save-bar-total">—</strong></div><p>Saved as <strong>Confirmed</strong> and <strong>Unpaid</strong>. No SMS or email will be sent.</p><div class="actions"><button class="button new-booking" type="submit">Save booking</button></div></section></form>`;
  const form = document.getElementById("new-booking-form") as HTMLFormElement;
  const field = <
    T extends HTMLInputElement | HTMLSelectElement = HTMLInputElement,
  >(
    name: string,
  ) => form.elements.namedItem(name) as T;
  const serviceSelect = field<HTMLSelectElement>("service"),
    tierSelect = field<HTMLSelectElement>("tier"),
    price = field("price");
  const selected = () =>
    catalog.services.find((s) => s.id === serviceSelect.value);
  const quantities = () =>
    Object.fromEntries(
      (selected()?.addons || []).map((a, i) => {
        const el = document.getElementById(
          `new-addon-${i}`,
        ) as HTMLInputElement;
        return [a.id, a.qty ? Number(el.value) : el.checked ? 1 : 0];
      }),
    );
  let roster:Roster|undefined;
  let jobs=data.bookings;
  let availabilityError=false;
  const hours:Record<string,string>={Morning:"8:00–10:30",Midday:"11:00–2:00",Afternoon:"2:30–5:00"};
  const refreshSessions=()=>{
    const service=selected(),date=field("visit_date").value;
    (document.getElementById("new-team-link") as HTMLAnchorElement).href=adminHref("/admin/team-up?date="+encodeURIComponent(date));
    const options=service?.division==='airbnb-cleaning'?service.times:SESSIONS.map(id=>({id,sub:hours[id]}));
    const container=document.getElementById("booking-sessions")!;
    container.replaceChildren();
    let selectedAvailable=false;
    for(const option of options){
      const session=mappedSession(option.id);
      const state:{available:boolean;label:string;note?:string}=roster && service && date && session?bookingSessionState(roster,jobs,date,service.id,session):{available:false,label:''};
      const button=document.createElement('button');button.type='button';button.dataset.bookingSession=option.id;
      button.disabled=!state.available;button.setAttribute('aria-pressed',String(field("visit_time").value===option.id));
      const name=document.createElement('span');name.textContent=option.id;const detail=document.createElement('small');detail.textContent=option.sub+(state.label?' · '+state.label:'');button.append(name,detail);if(state.note){const note=document.createElement('span');note.className='admin-lock-note';note.textContent='Private note: '+state.note;button.append(note);}
      if(state.available && field("visit_time").value===option.id)selectedAvailable=true;
      button.onclick=()=>{field("visit_time").value=option.id;refreshSessions();};container.append(button);
    }
    if(!selectedAvailable)field("visit_time").value='';
    document.getElementById("session-status")!.textContent=availabilityError?'Availability could not be checked. Try again before saving.':!service?'Choose a service to see available sessions.':!date?'Choose a date to see available sessions.':!roster?'Checking availability…':'Vancouver time. Midday includes the crew lunch.';
  };
  const dateField=field("visit_date");
  const refreshDateMinimum=()=>{dateField.min=localParts().date;};
  dateField.addEventListener("focus",refreshDateMinimum);
  dateField.addEventListener("input",()=>dateField.setCustomValidity(""));
  dateField.addEventListener("invalid",()=>{
    refreshDateMinimum();
    try {validateBookingDate(dateField.value);}
    catch(error){dateField.setCustomValidity((error as Error).message);feedback.className="error";feedback.textContent=(error as Error).message;}
  });
  field("visit_date").addEventListener('change',refreshSessions);
  refreshSessions();
  loadRoster().then(value=>{roster=value;refreshSessions();}).catch(()=>{availabilityError=true;refreshSessions();});
  let overridden = false,
    working = false;
  const requestId = crypto.randomUUID();
  const refreshPrice = () => {
    const s = selected();
    const fee=cityTravelFee(field("city").value);
    document.getElementById("travel-status")!.textContent=fee===null?"Enter the city to calculate travel.":fee===35?`Travel fee: +${money(catalog.travelFee)}`:"No travel fee for this city.";
    if (!s) {document.getElementById("booking-total")!.textContent="—";document.getElementById("save-bar-total")!.textContent="—";return;}
    const total = suggestedPrice(
      s,
      tierSelect.value,
      quantities(),
      field("address").value,
      catalog.travelFee,
      field("city").value,
    );
    if (!overridden) price.value = total === null ? "" : String(total);
    const formatted=price.value ? money(Number(price.value)) : "—";
    document.getElementById("booking-total")!.textContent=formatted;
    document.getElementById("save-bar-total")!.textContent=formatted;
    const extras=s.addons.reduce((sum,a)=>sum+a.price*(quantities()[a.id]||0),0);
    const travel=fee===35?catalog.travelFee:0;
    const base=s.tiers.find(t=>t.id===tierSelect.value)?.price;
    const baseAmount=base ?? Math.max(0,Number(price.value)-extras-travel);
    const adjustment=price.value?Number(price.value)-baseAmount-extras-travel:0;
    document.getElementById("booking-price-breakdown")!.textContent=
      (base===null && !price.value?"Base: agreed price":"Base "+money(baseAmount))+" + add-ons "+money(extras)+" + travel "+money(travel)+(adjustment?" · adjustment "+money(adjustment):"");
    if(total===null){document.getElementById("booking-price-editor")!.hidden=false;document.getElementById("edit-booking-price")!.setAttribute("aria-expanded","true");}

    document.getElementById("price-suggestion")!.textContent =
      total === null
        ? "Quote-based service: enter the agreed final total."
        : `Catalogue suggestion: $${total.toLocaleString("en-CA")}${overridden ? " · Your entered total is retained." : ""}`;
  };
  serviceSelect.onchange = () => {
    const s = selected();
    overridden = false;
    field("visit_date").disabled=!s;
    tierSelect.innerHTML = s
      ? s.tiers
          .map(
            (t) =>
              `<option value="${esc(t.id)}">${esc(t.name)}${t.price === null ? " · Agreed price" : ` · ${money(t.price)}`}</option>`,
          )
          .join("")
      : '<option value="">Choose a service first</option>';
    document.getElementById("new-addons")!.innerHTML = s?.addons.length
      ? s.addons
          .map(
            (a, i) =>
              `<label class="addon-choice" for="new-addon-${i}"><span>${esc(a.name)}<small>${money(a.price)} · ${esc(a.unit)}</small></span><input id="new-addon-${i}" aria-label="${esc(a.name)}${a.qty ? " quantity" : ""}" type="${a.qty ? "number" : "checkbox"}" ${a.qty ? 'min="0" max="99" step="1" value="0" inputmode="numeric"' : ""}/></label>`,
          )
          .join("")
      : '<p class="muted">No add-ons for this service.</p>';
    refreshSessions();
    document
      .querySelectorAll("#new-addons input")
      .forEach((el) => el.addEventListener("input", refreshPrice));
    refreshPrice();
  };
  tierSelect.onchange = refreshPrice;
  field("city").addEventListener("input",refreshPrice);
  attachEmailShortcuts(field("customer_email"),document.getElementById("email-domains")!,document.getElementById("email-typo")!,document.getElementById("email-error")!);
  attachAddressAutocomplete({input:field("address"),unit:field("unit"),city:field("city"),postal:field("postal_code"),container:document.getElementById("admin-address-suggestions")!,status:document.getElementById("address-status")!,changed:refreshPrice});
  attachSmartSearch(document.getElementById("new-customer-search") as HTMLInputElement,{
    label:"Customers",items:()=>customerSearchItems(data,true),onSelect:item=>{
      const contacts=customerRows({...data,bookings:data.bookings.map(b=>({...b,archived_at:null}))});
      const chosen=contacts.find(c=>c.phone===item.id);if(!chosen)return;
      const jobs=data.bookings.filter(b=>(chosen.id&&b.customer_id===chosen.id)||phone(b.customer_phone)===chosen.phone).sort((a,b)=>b.created_at.localeCompare(a.created_at));
      const previous=jobs[0],place=chosen.id?data.places.find(p=>p.customer_id===chosen.id):undefined,address=place?.address||previous?.address||"",same=!place||previous?.address===place.address;
      field("customer_name").value=chosen.name;field("customer_phone").value=chosen.phone;field("customer_email").value=chosen.email;
      field("address").value=address;field("unit").value=same?previous?.unit||"":"";field("city").value=same?previous?.city||city(address)||"":city(address)||"";field("postal_code").value=same?previous?.postal_code||"":"";
      (document.getElementById("new-customer-search") as HTMLInputElement).value=chosen.name;
      field("customer_email").dispatchEvent(new Event("input",{bubbles:true}));refreshPrice();
    }
  });
  searchableSelect(serviceSelect,"Find service");searchableSelect(tierSelect,"Find service option");
  refreshPrice();
  document.getElementById("edit-booking-price")!.onclick=()=>{
    const editor=document.getElementById("booking-price-editor")!;
    editor.hidden=!editor.hidden;
    document.getElementById("edit-booking-price")!.setAttribute("aria-expanded",String(!editor.hidden));
    if(!editor.hidden)price.focus();
  };
  price.addEventListener("invalid",()=>{
    document.getElementById("booking-price-editor")!.hidden=false;
    document.getElementById("edit-booking-price")!.setAttribute("aria-expanded","true");
  });
  price.addEventListener("input", () => {
    overridden = true;
    refreshPrice();
  });
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (working) return;
    const button = form.querySelector<HTMLButtonElement>(
      "button[type=submit]",
    )!;
    try {
      refreshDateMinimum();
      validateBookingDate(dateField.value);
      const input: NewBookingInput = {
        name: field("customer_name").value,
        phone: field("customer_phone").value,
        email: field("customer_email").value,
        address: field("address").value,
        city: field("city").value,
        postal_code: field("postal_code").value,
        unit: field("unit").value,
        service: serviceSelect.value,
        tier: tierSelect.value,
        addons: quantities(),
        date: field("visit_date").value,
        time: field("visit_time").value.trim(),
        price: price.value,
        crew: "",
        notes: field("notes").value,
      };
      const linked = customerRows(data).find(
        (c) => c.phone === phone(input.phone),
      );
      const place = linked?.id
        ? data.places.find(
            (p) =>
              p.customer_id === linked.id &&
              p.address.trim().toLowerCase() ===
                input.address.trim().toLowerCase(),
          )
        : undefined;
      if(!input.time)throw new Error("Choose an available session.");
      working=true;
      button.disabled=true;
      const [freshRoster,freshData]=await Promise.all([loadRoster(),load()]);
      const session=mappedSession(input.time);
      if(!session || !bookingSessionState(freshRoster,freshData.bookings,input.date,input.service,session).available)
        throw new Error("That time is no longer available, please pick another.");
      const payload = buildNewBooking(input, catalog, {
        serviceLengths: freshRoster.service_lengths,
        activeCrewIds: data.staff.filter((s) => s.active).map((s) => s.id),
        customerId: linked?.id,
        placeId: place?.id,
      });
      working = true;
      button.disabled = true;
      button.textContent = "Saving…";
      feedback.className = "";
      feedback.textContent = "Saving booking…";
      const id = await createBooking(requestId, payload);
      location.assign(
        adminHref("/admin/bookings/detail?id=" + encodeURIComponent(id)),
      );
    } catch (error) {
      working = false;
      button.disabled = false;
      button.textContent = "Save booking";
      feedback.className = "error";
      feedback.textContent = (error as Error).message;
      feedback.scrollIntoView({ block: "nearest" });
    }
  };
}
