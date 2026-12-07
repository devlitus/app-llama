import type { TokenStatus } from "../hf/types";
import type { RuntimeStatus } from "../runtime/types";

export type SettingsSectionId = "runtime" | "huggingface" | "storage" | "about";

export interface SettingsSection {
  id: SettingsSectionId;
  label: string;
  description: string;
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: "runtime", label: "llama.cpp", description: "Motor que ejecuta los modelos en tu equipo." },
  {
    id: "huggingface",
    label: "Hugging Face",
    description: "Token de acceso para descargar modelos restringidos.",
  },
  {
    id: "storage",
    label: "Almacenamiento",
    description: "Carpeta donde se guardan los modelos descargados.",
  },
  { id: "about", label: "Acerca de", description: "Versión e información de la aplicación." },
];

export const INITIAL_SETTINGS_SECTION: SettingsSectionId = "runtime";

export type StatusTone = "success" | "warning" | "danger" | "neutral";

export interface StatusDot {
  tone: StatusTone;
  label: string;
}

const NO_DATA: StatusDot = { tone: "neutral", label: "Sin datos" };

export function runtimeDot(status: RuntimeStatus | null): StatusDot {
  if (status === null) return NO_DATA;
  if (status === "NotInstalled") return { tone: "warning", label: "No instalado" };
  if ("Broken" in status) return { tone: "danger", label: "Binario no encontrado" };
  return { tone: "success", label: "Instalado" };
}

export function tokenDot(status: TokenStatus | null): StatusDot {
  if (status === null) return NO_DATA;
  if (!status.present) return { tone: "neutral", label: "Sin token" };
  if (status.invalid) return { tone: "danger", label: "Token no válido" };
  if (status.user !== null) return { tone: "success", label: "Conectado" };
  return { tone: "warning", label: "Sin verificar" };
}
