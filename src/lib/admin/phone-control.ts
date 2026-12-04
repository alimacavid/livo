import {phone} from './model';
const esc=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function phoneDevice(){return /iPhone|iPod|Android.*Mobile/i.test(navigator.userAgent)||(navigator.maxTouchPoints>0&&matchMedia('(max-width:760px) and (pointer:coarse)').matches);}
export function phoneControl(value:unknown,label=''){
 const number=String(value??'').trim();if(!number)return '<span class="muted">No phone</span>';
 const call=phoneDevice(),dial=phone(number);return `<span class="admin-phone" data-admin-phone>${call&&/^\+[1-9]\d{7,14}$/.test(dial)?`<a class="admin-phone-call" href="tel:${esc(dial)}" aria-label="Call ${esc(label||number)}">${esc(number)}</a>`:`<span class="admin-phone-number">${esc(number)}</span><button type="button" class="admin-copy-phone" data-copy-phone="${esc(number)}" aria-label="Copy phone number ${esc(number)}">Copy</button>`}<span class="sr-only" role="status" data-phone-status></span></span>`;
}
let installed=false;
export function installPhoneControls(){if(installed)return;installed=true;
 document.addEventListener('click',async event=>{const element=event.target instanceof Element?event.target.closest<HTMLElement>('[data-admin-phone]'):null;if(!element)return;event.stopPropagation();const button=event.target instanceof Element?event.target.closest<HTMLButtonElement>('[data-copy-phone]'):null;if(!button)return;event.preventDefault();const number=button.dataset.copyPhone!,status=element.querySelector<HTMLElement>('[data-phone-status]')!;button.disabled=true;
 try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(number);else{const input=document.createElement('textarea');input.value=number;input.readOnly=true;input.style.cssText='position:fixed;left:-10000px;top:0';document.body.append(input);input.select();const copied=document.execCommand('copy');input.remove();button.focus({preventScroll:true});if(!copied)throw new Error('Clipboard unavailable');}button.textContent='Copied';button.setAttribute('aria-label','Copied phone number '+number);status.textContent='Phone number copied.';setTimeout(()=>{if(button.isConnected){button.textContent='Copy';button.setAttribute('aria-label','Copy phone number '+number);}},2000);}catch{button.textContent='Copy failed';button.setAttribute('aria-label','Copy failed for phone number '+number);status.classList.remove('sr-only');status.textContent='Select the number to copy it.';}finally{button.disabled=false;}
 });
}
