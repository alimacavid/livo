import "../styles/photo-crop.css";
/** Shared local-only cropper. No upload occurs until the enclosing form is saved. */
export function attachPhotoCrop(
  root: HTMLElement,
  initial?: string,
  options: {
    maxBytes?: number;
    onStateChange?: () => void;
    onChange?: () => void;
    allowAdjust?: boolean;
  } = {},
) {
  const helpId = "crop-help-" + crypto.randomUUID();
  root.innerHTML =
    `<div class="photo-editor avatar-editor"><img class="person-photo-preview" alt="Selected round avatar" ${
      initial ? "" : "hidden"
    }/><div data-photo-choices><label class="field">Choose photo<input type="file" data-photo-file accept="image/jpeg,image/png,image/webp"/></label><label class="field">Take photo<input type="file" data-photo-camera accept="image/*" capture="user"/></label></div><section data-crop-controls hidden aria-label="Crop your photo"><h3>Choose your avatar</h3><p id="${helpId}" class="avatar-crop-help">Drag the photo inside the circle. Scroll or pinch to zoom. You can also use the arrows to move it.</p><div class="avatar-crop-workspace"><div class="avatar-crop-stage"><canvas data-photo-canvas width="600" height="600" tabindex="0" role="img" aria-label="Move photo inside the circle; arrow keys move the photo" aria-describedby="${helpId}"></canvas><span class="avatar-crop-mask" aria-hidden="true"></span></div><div class="avatar-crop-preview"><canvas data-avatar-preview width="120" height="120" role="img" aria-label="Live round avatar preview"></canvas><span>Live preview</span></div></div><label class="field avatar-zoom-label">Zoom<span class="avatar-zoom-row"><span aria-hidden="true">−</span><input type="range" data-photo-zoom min="1" max="5" step="0.01" value="1"/><span aria-hidden="true">+</span></span></label><div class="avatar-crop-tools"><button type="button" data-photo-rotate>Rotate 90°</button><div class="avatar-nudge" role="group" aria-label="Move photo"><button type="button" data-photo-move="-1,0" aria-label="Move photo left">←</button><button type="button" data-photo-move="0,-1" aria-label="Move photo up">↑</button><button type="button" data-photo-move="0,1" aria-label="Move photo down">↓</button><button type="button" data-photo-move="1,0" aria-label="Move photo right">→</button></div></div><div class="avatar-crop-actions"><button type="button" data-use-photo>Use photo</button><button type="button" data-choose-another>Choose another</button><button type="button" data-cancel-photo>Cancel</button></div></section><div class="avatar-saved-actions" data-photo-saved-actions><button type="button" data-replace-photo>${options.allowAdjust?"Change photo":"Replace photo"}</button>${options.allowAdjust?'<button type="button" data-adjust-photo>Adjust position</button>':""}<button type="button" data-remove-photo>Remove photo</button></div><p class="photo-status" role="status">Your photo stays on this device until you save the form.</p></div>`;
  const preview = root.querySelector<HTMLImageElement>(
      ".person-photo-preview",
    )!,
    canvas = root.querySelector<HTMLCanvasElement>("[data-photo-canvas]")!,
    small = root.querySelector<HTMLCanvasElement>("[data-avatar-preview]")!,
    controls = root.querySelector<HTMLElement>("[data-crop-controls]")!,
    choices = root.querySelector<HTMLElement>("[data-photo-choices]")!,
    savedActions = root.querySelector<HTMLElement>(
      "[data-photo-saved-actions]",
    )!,
    status = root.querySelector<HTMLElement>(".photo-status")!,
    zoom = root.querySelector<HTMLInputElement>("[data-photo-zoom]")!,
    use = root.querySelector<HTMLButtonElement>("[data-use-photo]")!;
  if (initial) preview.src = initial;
  let image: HTMLImageElement | undefined,
    objectUrl = "",
    localPreview = "",
    selected: File | undefined,
    removed = false,
    pending = false,
    version = 0,
    disposed = false,
    rotation = 0,
    z = 1,
    dx = 0,
    dy = 0;
  const points = new Map<number, { x: number; y: number }>();
  let gesture: {
    points: { x: number; y: number }[];
    z: number;
    dx: number;
    dy: number;
  } | undefined;
  const bounds = () => {
    const odd = rotation % 180 !== 0,
      w = odd ? image!.naturalHeight : image!.naturalWidth,
      h = odd ? image!.naturalWidth : image!.naturalHeight,
      scale = Math.max(1 / w, 1 / h) * z;
    return { w: w * scale, h: h * scale, scale };
  };
  const clamp = () => {
    const b = bounds();
    dx = Math.max(-(b.w - 1) / 2, Math.min((b.w - 1) / 2, dx));
    dy = Math.max(-(b.h - 1) / 2, Math.min((b.h - 1) / 2, dy));
  };
  const paint = (target: HTMLCanvasElement) => {
    if (!image) return;
    const size = target.width, ctx = target.getContext("2d")!, b = bounds();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size, size);
    ctx.translate(size * (.5 + dx), size * (.5 + dy));
    ctx.rotate(rotation * Math.PI / 180);
    ctx.scale(size * b.scale, size * b.scale);
    ctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };
  const draw = () => {
    if (!image) return;
    clamp();
    paint(canvas);
    paint(small);
    zoom.value = String(z);
  };
  let updateAdjust=()=>{};
  const showPending = (value: boolean) => {
    pending = value;
    controls.hidden = !value;
    choices.hidden = value;
    savedActions.hidden = value;
    preview.hidden = value || !(selected || initial && !removed);
    updateAdjust();
    options.onStateChange?.();
  };
  const releaseSource = () => {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = "";
    }
    points.clear();
    gesture = undefined;
  };
  const load = (file?: File) => {
    if (!file) return;
    const limit = options.maxBytes || 20 * 1024 * 1024;
    if (
      !file.type.startsWith("image/") || file.type === "image/svg+xml" ||
      !file.size || file.size > limit
    ) {
      status.textContent = `Choose a JPG, PNG or WebP photo up to ${
        limit / 1024 / 1024
      } MB.`;
      return;
    }
    const attempt = ++version;
    releaseSource();
    image = undefined;
    use.disabled = true;
    objectUrl = URL.createObjectURL(file);
    const next = new Image();
    showPending(true);
    status.textContent = "Opening photo…";
    next.onload = () => {
      if (disposed || attempt !== version) return;
      image = next;
      rotation = 0;
      z = 1;
      dx = dy = 0;
      draw();
      use.disabled = false;
      status.textContent =
        "Move, zoom or rotate until your face fits the circle. Then choose Use photo.";
      controls.scrollIntoView({ block: "nearest", behavior: "instant" });
      canvas.focus({ preventScroll: true });
    };
    next.onerror = () => {
      if (disposed || attempt !== version) return;
      showPending(false);
      releaseSource();
      status.textContent =
        "This photo could not be opened. Choose JPG, PNG or WebP.";
    };
    next.src = objectUrl;
  };
  root.querySelectorAll<HTMLInputElement>("input[type=file]").forEach((input) =>
    input.onchange = () => {
      load(input.files?.[0]);
      input.value = "";
    }
  );
  const pick = () =>
    root.querySelector<HTMLInputElement>("[data-photo-file]")!.click();
  root.querySelector<HTMLButtonElement>("[data-choose-another]")!.onclick =
    pick;
  root.querySelector<HTMLButtonElement>("[data-replace-photo]")!.onclick = pick;
  const adjust=root.querySelector<HTMLButtonElement>('[data-adjust-photo]');
  if(adjust){
    const update=()=>{adjust.disabled=!(selected||initial&&!removed);};updateAdjust=update;update();
    root.addEventListener('click',()=>queueMicrotask(update));
    adjust.onclick=async()=>{const src=selected?localPreview:initial;if(!src||removed)return;adjust.disabled=true;try{const response=await fetch(src);if(!response.ok)throw new Error();const blob=await response.blob();load(new File([blob],'current-photo.jpg',{type:blob.type||'image/jpeg'}));}catch{status.textContent='Could not open the current photo. Close and reopen this person to refresh the photo link.';}finally{update();}};
  }
  const coords = (event: { clientX: number; clientY: number }) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
    };
  };
  const resetGesture = () => {
    gesture = { points: [...points.values()], z, dx, dy };
  };
  canvas.onpointerdown = (e) => {
    if (!image || !pending || (e.pointerType === "mouse" && e.button !== 0)) {
      return;
    }
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    points.set(e.pointerId, coords(e));
    resetGesture();
    canvas.classList.add("is-dragging");
  };
  canvas.onpointermove = (e) => {
    if (!points.has(e.pointerId) || !gesture || !image) return;
    e.preventDefault();
    points.set(e.pointerId, coords(e));
    const current = [...points.values()], start = gesture.points;
    if (current.length >= 2 && start.length >= 2) {
      const distance = (p: { x: number; y: number }[]) =>
          Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y),
        oldDistance = distance(start);
      if (oldDistance < .001) return;
      z = Math.max(1, Math.min(5, gesture.z * distance(current) / oldDistance));
      const ratio = z / gesture.z;
      dx = (current[0].x + current[1].x) / 2 - .5 -
        ((start[0].x + start[1].x) / 2 - .5 - gesture.dx) * ratio;
      dy = (current[0].y + current[1].y) / 2 - .5 -
        ((start[0].y + start[1].y) / 2 - .5 - gesture.dy) * ratio;
    } else {
      dx = gesture.dx + current[0].x - start[0].x;
      dy = gesture.dy + current[0].y - start[0].y;
    }
    draw();
  };
  const endPointer = (event: PointerEvent) => {
    points.delete(event.pointerId);
    resetGesture();
    if (!points.size) canvas.classList.remove("is-dragging");
  };
  canvas.onpointerup = endPointer;
  canvas.onpointercancel = endPointer;
  canvas.onlostpointercapture = endPointer;
  const setZoom = (value: number, anchor = { x: .5, y: .5 }) => {
    if (!image) return;
    const next = Math.max(1, Math.min(5, value)), ratio = next / z;
    dx = anchor.x - .5 - (anchor.x - .5 - dx) * ratio;
    dy = anchor.y - .5 - (anchor.y - .5 - dy) * ratio;
    z = next;
    draw();
    resetGesture();
  };
  zoom.oninput = () => setZoom(Number(zoom.value));
  const wheel = (e: WheelEvent) => {
    if (!image || !pending) return;
    e.preventDefault();
    setZoom(
      z * Math.exp(-e.deltaY * (e.deltaMode === 1 ? .035 : .002)),
      coords(e),
    );
  };
  canvas.addEventListener("wheel", wheel, { passive: false });
  const move = (x: number, y: number) => {
    if (!image) return;
    dx += x * .05;
    dy += y * .05;
    draw();
    resetGesture();
  };
  canvas.onkeydown = (e) => {
    const direction: Record<string, number[]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    if (direction[e.key]) {
      e.preventDefault();
      move(...direction[e.key] as [number, number]);
    }
  };
  root.querySelectorAll<HTMLButtonElement>("[data-photo-move]").forEach(
    (button) =>
      button.onclick = () => {
        const [x, y] = button.dataset.photoMove!.split(",").map(Number);
        move(x, y);
      },
  );
  root.querySelector<HTMLButtonElement>("[data-photo-rotate]")!.onclick =
    () => {
      if (!image) return;
      rotation = (rotation + 90) % 360;
      [dx, dy] = [-dy, dx];
      draw();
      resetGesture();
    };
  root.querySelector<HTMLButtonElement>("[data-cancel-photo]")!.onclick =
    () => {
      version++;
      releaseSource();
      image = undefined;
      showPending(false);
      status.textContent = selected || initial && !removed
        ? "Previous photo kept."
        : "Photo selection cancelled.";
    };
  use.onclick = () => {
    if (!image || !pending) return;
    const attempt = version, output = document.createElement("canvas");
    output.width = output.height = 600;
    paint(output);
    use.disabled = true;
    output.toBlob(
      (blob) => {
        if (disposed || attempt !== version) return;
        use.disabled = false;
        if (!blob) {
          status.textContent = "Could not crop this photo. Please try again.";
          return;
        }
        selected = new File([blob], "avatar.jpg", { type: "image/jpeg" });
        if (localPreview) URL.revokeObjectURL(localPreview);
        localPreview = URL.createObjectURL(blob);
        preview.src = localPreview;
        removed = false;
        showPending(false);
        releaseSource();
        status.textContent =
          "Your avatar is ready. Save the form to upload it privately.";
        options.onChange?.();
      },
      "image/jpeg",
      .9,
    );
  };
  root.querySelector<HTMLButtonElement>("[data-remove-photo]")!.onclick =
    () => {
      version++;
      selected = undefined;
      removed = true;
      showPending(false);
      preview.hidden = true;
      releaseSource();
      status.textContent = "Photo removed from this form. Save to confirm.";
      options.onChange?.();
    };
  const dispose = () => {
    disposed = true;
    version++;
    releaseSource();
    if (localPreview) URL.revokeObjectURL(localPreview);
    canvas.removeEventListener("wheel", wheel);
  };
  return {
    choose: load,
    get isPending() {
      return pending;
    },
    get file() {
      if (pending) {
        throw new Error(
          "Choose Use photo or Cancel to finish cropping first.",
        );
      }
      return selected;
    },
    get removed() {
      return removed;
    },
    dispose,
  };
}
