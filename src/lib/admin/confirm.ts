// Native modal dialog provides focus containment and makes the page inert.
export function confirmBooking(deleting = false): Promise<boolean> {
  return new Promise((resolve) => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.createElement("dialog");
    dialog.className = "booking-confirm";
    dialog.setAttribute("aria-labelledby", "confirm-title");
    dialog.setAttribute("aria-describedby", "confirm-description");
    dialog.innerHTML = `<form method="dialog"><h2 id="confirm-title">${deleting ? "Delete permanently?" : "Are you sure?"}</h2><p id="confirm-description">${deleting ? "This permanently deletes the cancelled booking. This cannot be undone." : "This will cancel this booking. No SMS or email will be sent."}</p>${deleting ? '<label class="field">Type DELETE to confirm<input name="confirmation" autocomplete="off" spellcheck="false"/></label>' : ""}<div class="actions"><button type="submit" value="back" autofocus>Go back</button><button type="submit" class="danger" value="confirm" ${deleting ? "disabled" : ""}>${deleting ? "Delete permanently" : "Cancel booking"}</button></div></form>`;
    document.body.append(dialog);
    if (deleting)
      dialog.querySelector("input")!.oninput = (event) => {
        dialog.querySelector<HTMLButtonElement>('[value="confirm"]')!.disabled =
          (event.target as HTMLInputElement).value !== "DELETE";
      };
    dialog.addEventListener("submit", (event) => {
      const submitter = (event as SubmitEvent)
        .submitter as HTMLButtonElement | null;
      // Enter in the text field is never enough to delete.
      if (submitter?.value !== "confirm") return;
      if (deleting && dialog.querySelector("input")!.value !== "DELETE")
        event.preventDefault();
    });
    dialog.addEventListener(
      "close",
      () => {
        const confirmed = dialog.returnValue === "confirm";
        dialog.remove();
        if (previous?.isConnected) previous.focus();
        resolve(confirmed);
      },
      { once: true },
    );
    dialog.showModal();
  });
}
