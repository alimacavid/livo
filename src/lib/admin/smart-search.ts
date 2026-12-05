import { plural } from "./plural.ts";
import { searchItems, highlightParts, type SearchItem } from "./search-model";
export type { SearchItem } from "./search-model";
let serial = 0;
export function appendHighlight(
  root: HTMLElement,
  text: string,
  query: string,
) {
  for (const part of highlightParts(text, query)) {
    const node = document.createElement(part.match ? "strong" : "span");
    node.textContent = part.text;
    root.append(node);
  }
}
export function searchDetail(item: SearchItem, query: string) {
  const visibleMatch = [item.label, item.detail || ""].some((text) =>
    highlightParts(text, query).some((part) => part.match),
  );
  const matchedField = !visibleMatch
    ? item.fields?.find(
        (field) => searchItems([{ id: "field", label: field }], query).length,
      )
    : undefined;
  return [matchedField, item.detail].filter(Boolean).join(" · ");
}
type Options = {
  items: () => SearchItem[] | Promise<SearchItem[]>;
  onSelect: (item: SearchItem) => void;
  onQuery?: (query: string, items: SearchItem[]) => void;
  onSeeAll?: (query: string, items: SearchItem[]) => void;
  label: string;
  grouped?: boolean;
};
export function attachSmartSearch(input: HTMLInputElement, options: Options) {
  const id = "smart-search-" + ++serial,
    popup = document.createElement("div"),
    status = document.createElement("span");
  popup.className = "smart-suggestions";
  popup.hidden = true;
  popup.id = id;
  popup.setAttribute("role", "listbox");
  popup.setAttribute("aria-label", options.label + " suggestions");
  status.className = "sr-only";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  (input.closest("dialog") || document.body).append(popup, status);
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", id);
  input.setAttribute("aria-expanded", "false");
  input.autocomplete = "off";
  let timer: ReturnType<typeof setTimeout>,
    version = 0,
    active = -1,
    matches: SearchItem[] = [],
    shown: SearchItem[] = [],
    expanded = false,
    query = "";
  const close = () => {
    popup.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  };
  const position = () => {
    const r = input.getBoundingClientRect(),
      mobile = innerWidth <= 600;
    popup.style.left =
      (mobile
        ? 12
        : Math.max(
            12,
            Math.min(r.left, innerWidth - Math.max(r.width, 320) - 12),
          )) + "px";
    popup.style.width =
      (mobile
        ? innerWidth - 24
        : Math.min(Math.max(r.width, 320), innerWidth - 24)) + "px";
    const space = innerHeight - r.bottom - 16,
      above = space < 180 && r.top > 240;
    popup.style.top = above ? "auto" : Math.max(8, r.bottom + 5) + "px";
    popup.style.bottom = above
      ? Math.max(8, innerHeight - r.top + 5) + "px"
      : "auto";
    popup.style.maxHeight =
      Math.max(140, Math.min(440, above ? r.top - 20 : space)) + "px";
  };
  const choose = (index: number) => {
    if (index === shown.length) {
      if (options.onSeeAll) {
        close();
        options.onSeeAll(query, matches);
      } else {
        expanded = true;
        render();
      }
      return;
    }
    const item = shown[index];
    if (!item) return;
    close();
    options.onSelect(item);
  };
  const setActive = (next: number) => {
    active = next;
    popup
      .querySelectorAll<HTMLElement>("[role=option]")
      .forEach((el, i) =>
        el.setAttribute("aria-selected", String(el.id === id + "-" + active)),
      );
    const selected = popup.querySelector<HTMLElement>("#" + id + "-" + active);
    if (selected) {
      input.setAttribute("aria-activedescendant", selected.id);
      selected.scrollIntoView({ block: "nearest" });
    }
  };
  const render = () => {
    popup.replaceChildren();
    active = -1;
    input.removeAttribute("aria-activedescendant");
    shown = expanded ? matches : matches.slice(0, 7);
    if (options.grouped && !expanded) {
      const groupOf = (item: SearchItem) =>
        item.archived ? "Archived bookings" : item.group || "Results";
      const groups = [...new Set([
        "Customers",
        "Bookings",
        "People",
        "Archived bookings",
        ...matches.map(groupOf),
      ])].map((name) => matches.filter((item) => groupOf(item) === name));
      const chosen: SearchItem[] = [];
      for (let round = 0; round < 7 && chosen.length < 7; round++)
        for (const group of groups)
          if (group[round] && chosen.length < 7) chosen.push(group[round]);
      shown = groups.flatMap((group) =>
        group.filter((item) => chosen.includes(item)),
      );
    }
    const body = document.createElement("div");
    body.className = "smart-options";
    body.setAttribute("role", "group");
    body.setAttribute("aria-label", "Search results");
    body.tabIndex = 0;
    popup.append(body);
    const groupNames = options.grouped
      ? [
          ...new Set(
            shown.map((item) =>
              item.archived ? "Archived bookings" : item.group || "Results",
            ),
          ),
        ]
      : ["Results"];
    for (const name of groupNames) {
      const group = document.createElement("div");
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", name);
      if (options.grouped) {
        const heading = document.createElement("div");
        heading.className = "smart-group-title";
        heading.textContent = name;
        group.append(heading);
      }
      shown.forEach((item, i) => {
        if (
          options.grouped &&
          (item.archived ? "Archived bookings" : item.group || "Results") !==
            name
        )
          return;
        const option = document.createElement("div");
        option.id = id + "-" + i;
        option.className =
          "smart-option" + (item.archived ? " smart-archived" : "");
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", "false");
        const title = document.createElement("div");
        title.className = "smart-result-title";
        appendHighlight(title, item.label, query);
        option.append(title);
        const detailText = searchDetail(item, query);
        if (detailText) {
          const detail = document.createElement("small");
          appendHighlight(detail, detailText, query);
          option.append(detail);
        }
        if (item.archived) {
          const tag = document.createElement("small");
          tag.textContent = "Archived";
          option.append(tag);
        }
        option.onpointerdown = (e) => e.preventDefault();
        option.onclick = () => choose(i);
        group.append(option);
      });
      body.append(group);
    }
    if (!matches.length) {
      const empty = document.createElement("div");
      empty.className = "smart-empty";
      empty.setAttribute("role", "option");
      empty.setAttribute("aria-disabled", "true");
      empty.textContent = "No matching results";
      body.append(empty);
    }
    if (matches.length) {
      const all = document.createElement("div");
      all.id = id + "-" + shown.length;
      all.setAttribute("role", "option");
      all.setAttribute("aria-selected", "false");
      all.className = "smart-option smart-see-all";
      all.textContent = matches.length === 1 ? "See 1 result" : `See all results (${matches.length})`;
      all.onpointerdown = (e) => e.preventDefault();
      all.onclick = () => choose(shown.length);
      popup.append(all);
    }
    popup.hidden = false;
    input.setAttribute("aria-expanded", "true");
    position();
    status.textContent =
      plural(matches.length, "result") + ". Use arrow keys and Enter to choose.";
  };
  const update = async (request: number) => {
    if (input.value.trim().length < 2) {
      query = "";
      matches = [];
      options.onQuery?.("", []);
      close();
      return;
    }
    try {
      const items = await options.items();
      if (request !== version || !input.isConnected) return;
      query = input.value.trim();
      matches = query.length >= 2 ? searchItems(items, query) : items;
      options.onQuery?.(query.length >= 2 ? query : "", matches);
      if (query.length >= 2 && document.activeElement === input) render();
      else close();
    } catch {
      if (request === version) {
        close();
        status.textContent = "Search unavailable. Try again.";
      }
    }
  };
  const onInput = () => {
    const request = ++version;
    clearTimeout(timer);
    expanded = false;
    close();
    timer = setTimeout(
      () => void update(request),
      input.value.trim().length < 2 ? 0 : 250,
    );
  };
  input.addEventListener("input", onInput);
  input.addEventListener("focus", () => {
    if (input.value.trim().length >= 2) onInput();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape" || event.key === "Tab") {
      if(event.key === "Escape")event.preventDefault();
      ++version;
      clearTimeout(timer);
      close();
      return;
    }
    if (popup.hidden) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const count = shown.length + (matches.length ? 1 : 0);
      if (count)
        setActive(
          event.key === "ArrowDown"
            ? (active + 1) % count
            : active <= 0
              ? count - 1
              : active - 1,
        );
    }
    if (event.key === "Enter") {
      event.preventDefault();
      choose(active < 0 ? 0 : active);
    }
  });
  input.addEventListener("blur", (event) => {
    if (
      event.relatedTarget instanceof Node &&
      popup.contains(event.relatedTarget)
    )
      return;
    ++version;
    clearTimeout(timer);
    close();
  });
  popup.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      input.focus();
      ++version;
      clearTimeout(timer);
      close();
    }
  });
  const outside = (event: PointerEvent) => {
    if (
      event.target instanceof Node &&
      event.target !== input &&
      !popup.contains(event.target)
    ) {
      ++version;
      clearTimeout(timer);
      close();
    }
  };
  document.addEventListener("pointerdown", outside);
  const reposition = () => {
    if (!popup.hidden) position();
  };
  window.addEventListener("resize", reposition);
  window.addEventListener("scroll", reposition, true);
  const observer = new MutationObserver(() => {
    if (!input.isConnected) {
      ++version;
      clearTimeout(timer);
      popup.remove();
      status.remove();
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      observer.disconnect();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return { refresh: onInput, close };
}
export function searchableSelect(select: HTMLSelectElement, label: string) {
  const input = document.createElement("input");
  input.type = "search";
  input.id = select.id + "-search";
  input.setAttribute("aria-label", label);
  const subject=label.replace(/^Find\s+/i, "").toLowerCase();
  input.placeholder = "Type to find " + subject;
  const required = select.required;
  select.required = false;
  input.required = required;
  select.before(input);
  select.hidden = true;
  const sync = () => {
    input.value = select.selectedOptions[0]?.value
      ? select.selectedOptions[0].textContent || ""
      : "";
    input.disabled =
      select.disabled ||
      ![...select.options].some((o) => o.value && !o.disabled);
    input.setCustomValidity(
      required && !select.value
        ? "Choose " + subject + " from the suggestions."
        : "",
    );
  };
  const options = () =>
    [...select.options]
      .filter((o) => o.value && !o.disabled)
      .map((o) => ({ id: o.value, label: o.textContent || o.value }));
  attachSmartSearch(input, {
    label,
    items: options,
    onSelect: (item) => {
      select.value = item.id;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      sync();
    },
  });
  input.addEventListener("input", () => {
    const typed = input.value;
    if (select.value) {
      select.value = "";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    input.value = typed;
    input.setCustomValidity(
      required
        ? "Choose " + subject + " from the suggestions."
        : "",
    );
  });
  select.addEventListener("change", sync);
  const observer = new MutationObserver(sync);
  observer.observe(select, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["disabled"],
  });
  sync();
  return input;
}
