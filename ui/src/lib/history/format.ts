const PARTS: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
};

/** `dd/mm/aaaa hh:mm` en la zona indicada (la del sistema si se omite). */
export function formatConversationDate(ms: number, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("es-ES", { ...PARTS, timeZone }).formatToParts(ms);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${value("day")}/${value("month")}/${value("year")} ${value("hour")}:${value("minute")}`;
}
