export function adminReturnPath(value: string | null): string {
  if (!value || /[\\\r\n]/.test(value)) return "/admin";
  try {
    const url = new URL(value, "https://admin.invalid");
    if (
      url.origin !== "https://admin.invalid" ||
      !/^\/admin(?:\/|$)/.test(url.pathname) ||
      /^\/admin\/(?:login|reset)(?:\/|$)/.test(url.pathname)
    )
      return "/admin";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/admin";
  }
}
export function adminLoginPath(path: string) {
  return "/admin/login?next=" + encodeURIComponent(adminReturnPath(path));
}
