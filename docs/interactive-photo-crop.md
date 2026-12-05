# PR #41 — interactive avatar crop

People and Careers share `src/lib/photo-crop.ts` and `src/styles/photo-crop.css`. The admin import remains compatible through `src/lib/admin/photo-crop.ts`.

After selection, the photo can be dragged within a circular frame. Zoom supports slider, mouse wheel and two-finger pinch. A 90-degree rotation button handles sideways photos. Arrow buttons and keyboard arrows offer an alternative to dragging. The live round preview uses the same transform as the 600×600 JPG export. Positions clamp to the photo edges so the crop has no blank borders. Pointer capture and touch-action:none prevent page scrolling while dragging inside the crop window.

Use photo commits the local crop; Choose another opens the picker; Cancel retains the last accepted photo. Neither form uploads a pending or cancelled raw photo. Careers keeps the existing 5 MB input limit and sends the cropped JPG to the unchanged backend. People uploads only on Save person.

No SQL changes, Edge Function changes/deployments, backend configuration changes or merge. Backend source stays at reviewed 3803ccc.

Verification: desktop and phone browser tests exercise drag, native touch/pinch, wheel/slider zoom, rotation, keyboard/nudge controls, choosing another, cancel, pending-crop blocking and JPEG output dimensions/framing. All backend requests in these tests are blocked or fulfilled with fixtures. axe WCAG 2.2 AA + overflow checks run on both forms. Build and existing tests also run.
