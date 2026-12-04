import { MAX_UPLOAD_BYTES } from "./team-schema.ts";
export function uploadExtension(
  file: { name: string; type: string; size: number },
  kind: "resume" | "photo",
) {
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    throw new Error(
      `${kind === "resume" ? "Resume" : "Photo"} must be 5 MB or smaller.`,
    );
  }
  const ext = file.name.toLowerCase().split(".").at(-1) || "";
  const types: Record<string, string[]> = kind === "resume"
    ? {
      pdf: ["application/pdf", "application/octet-stream"],
      doc: ["application/msword", "application/octet-stream"],
      docx: [
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/zip",
        "application/octet-stream",
      ],
    }
    : {
      jpg: ["image/jpeg"],
      jpeg: ["image/jpeg"],
      png: ["image/png"],
      webp: ["image/webp"],
    };
  if ((!types[ext] || (file.type !== "" && !types[ext].includes(file.type)))) {
    throw new Error(
      kind === "resume"
        ? "Choose a PDF or Word (.doc/.docx) resume."
        : "Choose a JPG, PNG or WebP photo.",
    );
  }
  return ext === "jpeg" ? "jpg" : ext;
}
export function validateMagic(data: Uint8Array, extension: string) {
  const prefix = (bytes: number[]) =>
    bytes.every((value, i) => data[i] === value);
  const text = new TextDecoder("latin1").decode(data);
  const valid = extension === "pdf"
    ? prefix([37, 80, 68, 70, 45])
    : extension === "doc"
    ? prefix([208, 207, 17, 224, 161, 177, 26, 225])
    : extension === "docx"
    ? prefix([80, 75, 3, 4]) && text.includes("[Content_Types].xml") &&
      text.includes("word/document.xml")
    : extension === "jpg"
    ? prefix([255, 216, 255])
    : extension === "png"
    ? prefix([137, 80, 78, 71, 13, 10, 26, 10])
    : extension === "webp"
    ? text.startsWith("RIFF") && text.slice(8, 12) === "WEBP"
    : false;
  if (!valid) {
    throw new Error("The uploaded file does not match its file type.");
  }
}
