export const EMAIL_DOMAINS = ['gmail.com','hotmail.com','outlook.com','yahoo.com','icloud.com','shaw.ca','telus.net'];
export function validEmail(value:string) {return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());}
const TYPOS:Record<string,string>={gmial:'gmail',gmal:'gmail',gamil:'gmail',gmai:'gmail',gmaill:'gmail',gnail:'gmail',gmaul:'gmail',hotmial:'hotmail',hotmal:'hotmail',hotmil:'hotmail',hotmai:'hotmail',yahooo:'yahoo',yaho:'yahoo',outlok:'outlook',outllook:'outlook',outloook:'outlook',oulook:'outlook',otlook:'outlook',icould:'icloud',iclod:'icloud'};
export function completeEmail(value:string,domain:string) {
  const local=value.trim().split('@')[0];
  return local && EMAIL_DOMAINS.includes(domain)?`${local}@${domain}`:value;
}
export function suggestedEmail(value:string) {
  const email=value.trim(),at=email.lastIndexOf('@');
  if(at<1 || email.slice(0,at).includes('@'))return '';
  const domain=email.slice(at+1).toLowerCase(),parts=domain.split('.');
  const fixed=TYPOS[parts[0]] || (EMAIL_DOMAINS.includes(parts[0]+'.com') && ['con','cmo','co'].includes(parts[1])?parts[0]:'');
  return fixed && parts.length===2 && ['com','con','cmo','co'].includes(parts[1])?email.slice(0,at)+'@'+fixed+'.com':'';
}
export function attachEmailShortcuts(input:HTMLInputElement,domains:HTMLElement,typo:HTMLElement,error?:HTMLElement) {
  let touched=false;
  const validate=()=>{const invalid=!!input.value.trim() && !validEmail(input.value);input.setCustomValidity(invalid?'Check the email address':'');input.setAttribute('aria-invalid',String(invalid && touched));if(error){error.hidden=!(invalid && touched);error.textContent=invalid?'Check the email address':'';}};
  const hideTypo=()=>{typo.replaceChildren();typo.hidden=true;};
  const choose=(email:string)=>{input.value=email;input.dispatchEvent(new Event('input',{bubbles:true}));domains.hidden=true;hideTypo();input.focus();};
  const refresh=()=>{
    hideTypo();domains.replaceChildren();
    const value=input.value.trim();
    validate();
    domains.hidden=value.length<2 || !value.split('@')[0] || validEmail(value);
    if(domains.hidden)return;
    for(const domain of EMAIL_DOMAINS){const button=document.createElement('button');button.type='button';button.onmousedown=e=>e.preventDefault();button.textContent=domain;button.onclick=()=>choose(completeEmail(input.value,domain));domains.append(button);}
  };
  input.addEventListener('input',refresh);
  input.addEventListener('invalid',()=>{touched=true;validate();});
  input.addEventListener('blur',()=>{touched=true;validate();const suggestion=suggestedEmail(input.value);hideTypo();if(!suggestion)return;typo.hidden=false;const text=document.createElement('span');text.textContent=`Did you mean ${suggestion}? `;const button=document.createElement('button');button.type='button';button.textContent='Use '+suggestion;button.onclick=()=>choose(suggestion);typo.append(text,button);});
  refresh();
}
