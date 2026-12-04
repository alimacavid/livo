import '../styles/livo-confirm.css';

/** In-page confirmation. Native dialog makes the underlying page/modal inert. */
export function livoConfirm(options: {title:string;message:string;action:string}):Promise<boolean>{
  return new Promise(resolve=>{
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const dialog=document.createElement('dialog');
    const id='livo-confirm-'+crypto.randomUUID();
    dialog.className='livo-confirm';
    dialog.setAttribute('aria-labelledby',id+'-title');
    dialog.setAttribute('aria-describedby',id+'-message');
    dialog.innerHTML=`<form method="dialog"><h2 id="${id}-title"></h2><p id="${id}-message"></p><div class="livo-confirm-actions"><button type="submit" value="cancel" autofocus>Cancel</button><button type="submit" value="accept" class="livo-confirm-danger"></button></div></form>`;
    dialog.querySelector('h2')!.textContent=options.title;
    dialog.querySelector('p')!.textContent=options.message;
    dialog.querySelector('[value=accept]')!.textContent=options.action;
    dialog.addEventListener('keydown',event=>{
      if(event.key!=='Tab')return;
      const buttons=[...dialog.querySelectorAll<HTMLButtonElement>('button')];
      const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
      if(event.shiftKey&&index<=0){event.preventDefault();buttons.at(-1)!.focus();}
      else if(!event.shiftKey&&(index===buttons.length-1||index<0)){event.preventDefault();buttons[0].focus();}
    });
    dialog.addEventListener('close',()=>{
      const accepted=dialog.returnValue==='accept';
      dialog.remove();
      if(previous?.isConnected)previous.focus({preventScroll:true});
      resolve(accepted);
    },{once:true});
    document.body.append(dialog);
    dialog.showModal();
  });
}
