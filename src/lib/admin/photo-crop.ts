export function attachPhotoCrop(root: HTMLElement, initial?: string) {
  root.innerHTML =
    `<div class="photo-editor"><img class="person-photo-preview" alt="Person photo preview" ${
      initial ? "" : "hidden"
    }/><label class="field">Choose photo<input type="file" data-photo-file accept="image/jpeg,image/png,image/webp"/></label><label class="field">Take photo<input type="file" data-photo-camera accept="image/*" capture="user"/></label><div data-crop-controls hidden><canvas width="320" height="320" role="img" aria-label="Square photo crop preview"></canvas><label class="field">Zoom<input type="range" data-photo-zoom min="1" max="3" step="0.05" value="1"/></label><label class="field">Horizontal position<input type="range" data-photo-x min="-1" max="1" step="0.02" value="0"/></label><label class="field">Vertical position<input type="range" data-photo-y min="-1" max="1" step="0.02" value="0"/></label><button type="button" data-use-photo>Use square photo</button></div><div class="actions"><button type="button" data-replace-photo>Replace photo</button><button type="button" data-remove-photo>Remove photo</button></div><p class="photo-status" role="status">Private photo. Crop to a square before saving.</p></div>`;
  const preview = root.querySelector<HTMLImageElement>(
      ".person-photo-preview",
    )!,
    canvas = root.querySelector("canvas")!,
    controls = root.querySelector<HTMLElement>("[data-crop-controls]")!,
    status = root.querySelector<HTMLElement>(".photo-status")!,
    zoom = root.querySelector<HTMLInputElement>("[data-photo-zoom]")!,
    x = root.querySelector<HTMLInputElement>("[data-photo-x]")!,
    y = root.querySelector<HTMLInputElement>("[data-photo-y]")!;
  if (initial) preview.src = initial;
  let image: HTMLImageElement | undefined,
    objectUrl: string | undefined,
    selected: File | undefined,
    removed = false,
    pending = false;
  const draw = (target = canvas) => {
    if (!image) return;
    const size = target.width,
      scale = Math.max(size / image.naturalWidth, size / image.naturalHeight) *
        Number(zoom.value),
      w = image.naturalWidth * scale,
      h = image.naturalHeight * scale;
    const context = target.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, size, size);
    context.drawImage(
      image,
      (size - w) / 2 + Number(x.value) * (w - size) / 2,
      (size - h) / 2 + Number(y.value) * (h - size) / 2,
      w,
      h,
    );
  };
  const load = async (file?: File) => {
    if (!file) return;
    if (
      !file.type.startsWith("image/") || file.type === "image/svg+xml" ||
      file.size > 20 * 1024 * 1024
    ) {
      status.textContent =
        "Choose a photo up to 20 MB. It will be saved as a smaller square JPEG.";
      return;
    }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    image = new Image();
    image.onload = () => {
      zoom.value = "1";
      x.value = y.value = "0";
      controls.hidden = false;
      pending = true;
      draw();
      status.textContent =
        "Move the photo or use the sliders, then choose Use square photo.";
    };
    image.onerror = () => {
      status.textContent =
        "This photo format could not be opened. Choose JPG, PNG or WebP.";
      pending = false;
    };
    image.src = objectUrl;
  };
  root.querySelectorAll<HTMLInputElement>("input[type=file]").forEach((input) =>
    input.onchange = () => {
      void load(input.files?.[0]);
      input.value = "";
    }
  );
  [zoom, x, y].forEach((input) =>
    input.oninput = () => {
      pending = true;
      draw();
    }
  );
  let start: { x: number; y: number; px: number; py: number } | undefined;
  canvas.onpointerdown = (e) => {
    start = {
      x: e.clientX,
      y: e.clientY,
      px: Number(x.value),
      py: Number(y.value),
    };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!start) return;
    x.value = String(
      Math.max(-1, Math.min(1, start.px + (e.clientX - start.x) / 160)),
    );
    y.value = String(
      Math.max(-1, Math.min(1, start.py + (e.clientY - start.y) / 160)),
    );
    pending = true;
    draw();
  };
  canvas.onpointerup = () => {
    start = undefined;
  };
  root.querySelector<HTMLButtonElement>("[data-use-photo]")!.onclick = () => {
    const output = document.createElement("canvas");
    output.width = output.height = 512;
    draw(output);
    output.toBlob(
      (blob) => {
        if (!blob) {
          status.textContent = "Could not crop this photo.";
          return;
        }
        selected = new File([blob], "person.jpg", { type: "image/jpeg" });
        if (preview.dataset.localUrl) {
          URL.revokeObjectURL(
            preview.dataset.localUrl,
          );
        }
        preview.dataset.localUrl = URL.createObjectURL(blob);
        preview.src = preview.dataset.localUrl;
        preview.hidden = false;
        removed = false;
        pending = false;
        controls.hidden = true;
        status.textContent =
          "Square photo ready. Save person to upload it privately.";
      },
      "image/jpeg",
      0.86,
    );
  };
  root.querySelector<HTMLButtonElement>("[data-replace-photo]")!.onclick = () =>
    root.querySelector<HTMLInputElement>("[data-photo-file]")!.click();
  root.querySelector<HTMLButtonElement>("[data-remove-photo]")!.onclick =
    () => {
      selected = undefined;
      removed = true;
      pending = false;
      preview.hidden = true;
      controls.hidden = true;
      status.textContent = "Photo will be removed when you save this person.";
    };
  const dispose = () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    if (preview.dataset.localUrl) URL.revokeObjectURL(preview.dataset.localUrl);
  };
  return {
    get file() {
      if (pending) throw new Error("Choose Use square photo before saving.");
      return selected;
    },
    get removed() {
      return removed;
    },
    dispose,
  };
}
