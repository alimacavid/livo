import { bookingServiceName, type Booking } from "./model";
// Native modal dialog provides focus containment and makes the page inert.
export function confirmBooking(
  booking: Booking | null,
  deleting = false,
  count = 1,
): Promise<{ notifyCustomer: boolean } | null> {
  return new Promise((resolve) => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.createElement("dialog");
    dialog.className = "booking-confirm";
    dialog.setAttribute("aria-labelledby", "confirm-title");
    dialog.setAttribute(
      "aria-describedby",
      "confirm-booking confirm-description",
    );
    dialog.innerHTML = `<form method="dialog"><h2 id="confirm-title">${deleting ? "Remove permanently?" : "Cancel this booking?"}</h2><p id="confirm-booking"></p><p id="confirm-description">${deleting ? "Only for test bookings. Real jobs should be archived (keep 6 years). This can't be undone." : "This will cancel this booking."}</p>${deleting ? '<label class="field">Type DELETE to confirm<input name="confirmation" autocomplete="off" spellcheck="false"/></label>' : '<label class="login-remember"><input type="checkbox" name="notify_customer" checked/>Text + email the customer</label>'}<div class="actions"><button type="submit" value="back" autofocus>Keep booking</button><button type="submit" class="danger" value="confirm" ${deleting ? "disabled" : ""}>${deleting ? "Delete permanently" : "Yes, cancel"}</button></div></form>`;
    dialog.querySelector("#confirm-booking")!.textContent = booking
      ? `${booking.customer_name} · ${bookingServiceName(booking)} · ${booking.visit_date}`
      : `${count} booking${count === 1 ? "" : "s"} selected`;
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
        const notifyCustomer =
          !deleting &&
          !!dialog.querySelector<HTMLInputElement>('[name="notify_customer"]')
            ?.checked;
        dialog.remove();
        if (previous?.isConnected) previous.focus();
        resolve(confirmed ? { notifyCustomer } : null);
      },
      { once: true },
    );
    dialog.showModal();
  });
}

export function confirmRemoval(count: number) {
  return confirmBooking(null, true, count);
}
