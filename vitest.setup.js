// Node 25 and later have their own localStorage/sessionStorage, which are
// empty stand-ins unless Node is started with --localstorage-file. They hide
// jsdom's, so the PMS session and draft tests fail on a newer Node than CI's
// (Node 24). Put jsdom's real ones back.
const dom = globalThis.jsdom;
for (const name of ["localStorage", "sessionStorage"]) {
  const current = globalThis[name];
  if (dom && (!current || typeof current.clear !== "function")) {
    Object.defineProperty(globalThis, name, { value: dom.window[name], configurable: true, writable: true });
  }
}
