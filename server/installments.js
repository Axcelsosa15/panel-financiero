// One monthly obligation. Dates are local calendar dates, amounts are USD.
export function validatePlan(
  plan,
  total,
  fail = (message) => {
    throw new Error(message);
  },
) {
  if (plan == null) return null;
  if (
    !Array.isArray(plan.parts) ||
    !plan.parts.length ||
    plan.parts.length > 31
  )
    return fail("Usa entre 1 y 31 fechas.");
  const parts = plan.parts
    .map((part) => {
      const date = part?.date;
      const amount = Number(part?.amount);
      if (
        typeof date !== "string" ||
        !/^\d{4}-\d\d-\d\d$/.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date
      )
        return fail("Revisa las fechas del plan.");
      if (
        !(amount > 0) ||
        !Number.isSafeInteger(Math.round(amount * 100)) ||
        Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6
      )
        return fail(
          "Cada cuota necesita un monto positivo con hasta dos decimales.",
        );
      return {
        date,
        amount,
        note: String(part.note ?? "")
          .trim()
          .slice(0, 120),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  if (parts.some((p) => p.date.slice(0, 7) !== parts[0].date.slice(0, 7)))
    return fail("Elige fechas del mismo mes.");
  if (
    parts.reduce((sum, p) => sum + Math.round(p.amount * 100), 0) !==
    Math.round(Number(total) * 100)
  )
    return fail(
      "Las cuotas deben sumar el total mensual. Ajusta el plan en Próximos.",
    );
  return { repeat: plan.repeat === true, parts };
}

export function partsFor(plan, month) {
  if (!plan) return null;
  const first = plan.parts[0].date.slice(0, 7);
  if (month < first || (!plan.repeat && month !== first)) return null;
  const [year, m] = month.split("-").map(Number);
  const last = new Date(year, m, 0).getDate();
  return plan.parts.map((p) => ({
    ...p,
    date:
      month +
      "-" +
      String(Math.min(last, Number(p.date.slice(-2)))).padStart(2, "0"),
  }));
}

// Allocate once per bill, then consume the credit in date order.
export function applyCredit(parts, paid) {
  let credit = Math.max(0, Math.round(paid * 100));
  return parts.map((part, index) => {
    const cents = Math.round(part.amount * 100);
    const used = Math.min(credit, cents);
    credit -= used;
    return {
      ...part,
      index,
      paid: used / 100,
      remaining: (cents - used) / 100,
    };
  });
}
