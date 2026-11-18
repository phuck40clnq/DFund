// CI readiness check. Does not create, stop or reset any services/data.
const deadline = Date.now() + 180_000;
let ready = false;
while (Date.now() < deadline) {
  try {
    const [api, web] = await Promise.all([
      fetch("http://127.0.0.1:3001/health", { signal: AbortSignal.timeout(2000) }),
      fetch("http://127.0.0.1:5173", { signal: AbortSignal.timeout(2000) }),
    ]);
    if (api.ok && web.ok) {
      ready = true;
      break;
    }
  } catch {
    // Services may still be compiling/starting.
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
if (!ready) {
  console.error("Demo did not become ready; inspect the CI demo log.");
  process.exitCode = 1;
}
