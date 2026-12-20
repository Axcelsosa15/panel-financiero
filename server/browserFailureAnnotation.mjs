/**
 * Si una suite de navegador falla en CI, deja el motivo como anotación del
 * job (`::error::`). Sin esto, el único rastro visible sin iniciar sesión en
 * GitHub es «verify failed»: el log completo pide sesión y no se sabe ni qué
 * suite fue. En local no cambia nada: el error se imprime igual y sale 1.
 */
const suite = process.argv[1]?.split("/").pop() || "browser";

const report = (error) => {
  if (process.env.GITHUB_ACTIONS) {
    const message = String(error?.message || error).replace(/\r?\n/g, "%0A").slice(0, 900);
    console.log(`::error title=${suite}::${message}`);
  }
  console.error(error);
  process.exit(1);
};

process.on("uncaughtException", report);
process.on("unhandledRejection", report);
